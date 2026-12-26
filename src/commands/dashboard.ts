// `memo-architect dashboard`: local web launcher for a MEMO project.
//
// Starts a small loopback-only HTTP server with a dashboard that lets you
// launch, open, inspect logs for, and stop:
//   - Architect (Dev / Edit)               `memo-architect dev`
//   - Architect (Read-only, live)          `memo-architect dev --read-only`
//   - Dedicated Viewer (book view)         `memo-architect view`
//   - JupyterLab (analysis notebooks)      `memo-architect jupyter`
//   - Architect at a Git SHA / tag / ref   `memo-architect dev --at <ref>`
//   - A MEMO example, in a disposable copy `memo-architect --example <id> --read-only`
// as well as run model validation and export static bundles (Architect,
// Viewer, or a combined site with a landing page for both).

import { execFile, execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createConnection, createServer as createNetServer } from 'node:net';
import { basename, dirname, relative, resolve } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { defaultRegistry, loadProjectSettings, userSettingReports } from '../engine/index.js';
import { refuseForeign } from '../engine/server/request-origin.js';
import { JupyterManager, type JupyterStatus } from '../jupyter.js';
import { renderDashboardHtml } from './dashboard-ui.js';
import { listExamples, type ArchitectExample } from './example.js';

/** Carries the launcher's address to the apps it starts, so each can open it again. */
export const LAUNCHER_URL_ENV = 'MEMO_ARCHITECT_LAUNCHER_URL';

export type DashboardSessionKind = 'dev' | 'read-only' | 'viewer' | 'repl' | 'jupyter' | 'pinned' | 'example';
export type DashboardSessionStatus = 'starting' | 'running' | 'stopped' | 'error';

export interface DashboardSession {
    id: string;
    kind: DashboardSessionKind;
    label: string;
    ref?: string;
    status: DashboardSessionStatus;
    url?: string;
    port?: number;
    pid?: number;
    startedAt: string;
    logs: string[];
    error?: string;
}

export interface GitCommitSummary {
    sha: string;
    shortSha: string;
    subject: string;
    date?: string;
    author?: string;
}

export interface DashboardProjectInfo {
    name: string;
    root: string;
    hasAnalysisDir: boolean;
    compiler?: string;
    git: {
        isRepo: boolean;
        branch?: string;
        headSha?: string;
        tags: string[];
        branches: string[];
        commits: GitCommitSummary[];
    };
}

export interface DashboardActionResult {
    ok: boolean;
    exitCode: number;
    output: string;
}

export interface DashboardSpawnedProcess {
    pid?: number;
    stdout?: NodeJS.ReadableStream | null;
    stderr?: NodeJS.ReadableStream | null;
    kill(signal?: NodeJS.Signals): boolean;
    on(event: 'exit', listener: (code: number | null, signal: NodeJS.Signals | null) => void): unknown;
    on(event: 'error', listener: (err: Error) => void): unknown;
}

export interface DashboardControllerOptions {
    projectRoot: string;
    cliEntry: string;
    toolchainArgv?: string[];
    experimental?: boolean;
    env?: NodeJS.ProcessEnv;
    /** Injectable hooks for unit testing. */
    findPort?: () => Promise<number>;
    spawnChild?: (args: string[], cwd: string, env: NodeJS.ProcessEnv) => DashboardSpawnedProcess;
    probeReady?: (port: number, signal: AbortSignal) => Promise<boolean>;
    createJupyter?: (root: string, env: NodeJS.ProcessEnv) => {
        start(): Promise<JupyterStatus>;
        stop(): Promise<void>;
        stopSync(): void;
    };
    runCli?: (args: string[], cwd: string, env: NodeJS.ProcessEnv) => Promise<DashboardActionResult>;
    pickFolder?: (initialDir: string) => Promise<string | undefined>;
    /** The examples `--example` opens; MEMO's own are offered. */
    listExamples?: () => ArchitectExample[];
}

const MAX_LOG_LINES = 80;
const READY_TIMEOUT_MS = 60_000;
const READY_POLL_MS = 250;

function readProjectName(projectRoot: string): string {
    for (const file of ['memo.config.yaml', 'memo.package.yaml']) {
        const full = resolve(projectRoot, file);
        if (!existsSync(full)) continue;
        try {
            const parsed = parseYaml(readFileSync(full, 'utf-8')) as Record<string, unknown> | null;
            const candidate = parsed?.modelName ?? parsed?.name;
            if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
        } catch {
            // Fall through to folder basename.
        }
    }
    return basename(projectRoot);
}

function readEffectiveCompiler(projectRoot: string, env: NodeJS.ProcessEnv): string | undefined {
    try {
        const project = loadProjectSettings(projectRoot).projectToolchain ?? {};
        const reports = userSettingReports(defaultRegistry, {}, env, project, false);
        const compiler = reports.find(r => r.path === 'compiler');
        if (compiler?.value) return `${compiler.value}${compiler.layer ? ` (${compiler.layer})` : ''}`;
    } catch {
        // Non-project folder or unreadable settings.
    }
    return undefined;
}

function runGit(projectRoot: string, args: string[]): string | undefined {
    try {
        return execFileSync('git', args, {
            cwd: projectRoot,
            encoding: 'utf-8',
            stdio: ['ignore', 'pipe', 'ignore'],
        }).trim();
    } catch {
        return undefined;
    }
}

export function collectProjectInfo(projectRoot: string, env: NodeJS.ProcessEnv = process.env): DashboardProjectInfo {
    const isRepo = runGit(projectRoot, ['rev-parse', '--is-inside-work-tree']) === 'true';
    let branch: string | undefined;
    let headSha: string | undefined;
    let tags: string[] = [];
    let branches: string[] = [];
    let commits: GitCommitSummary[] = [];

    if (isRepo) {
        branch = runGit(projectRoot, ['rev-parse', '--abbrev-ref', 'HEAD']) || undefined;
        headSha = runGit(projectRoot, ['rev-parse', '--short', 'HEAD']) || undefined;
        const rawTags = runGit(projectRoot, ['tag', '--sort=-creatordate']);
        tags = rawTags ? rawTags.split(/\r?\n/).filter(Boolean).slice(0, 20) : [];
        const rawBranches = runGit(projectRoot, ['for-each-ref', '--sort=-committerdate', '--format=%(refname:short)', 'refs/heads']);
        branches = rawBranches ? rawBranches.split(/\r?\n/).filter(Boolean).slice(0, 20) : [];
        const rawCommits = runGit(projectRoot, ['log', '-n', '15', '--format=%H%x1f%h%x1f%s%x1f%cr%x1f%an']);
        commits = rawCommits
            ? rawCommits.split(/\r?\n/).filter(Boolean).map(line => {
                const [sha = '', shortSha = '', subject = '', date = '', author = ''] = line.split('\x1f');
                return { sha, shortSha, subject, date: date || undefined, author: author || undefined };
            }).filter(c => c.sha)
            : [];
    }

    return {
        name: readProjectName(projectRoot),
        root: projectRoot,
        hasAnalysisDir: existsSync(resolve(projectRoot, 'analysis')),
        compiler: readEffectiveCompiler(projectRoot, env),
        git: { isRepo, branch, headSha, tags, branches, commits },
    };
}

/** Find an unused loopback TCP port on 127.0.0.1. */
export function findFreePort(): Promise<number> {
    return new Promise((resolvePort, reject) => {
        const srv = createNetServer();
        srv.once('error', reject);
        srv.listen(0, '127.0.0.1', () => {
            const addr = srv.address();
            const port = typeof addr === 'object' && addr ? addr.port : 0;
            srv.close(err => (err ? reject(err) : resolvePort(port)));
        });
    });
}

function defaultProbeReady(port: number, signal: AbortSignal): Promise<boolean> {
    return new Promise(resolveReady => {
        const deadline = Date.now() + READY_TIMEOUT_MS;
        let timer: NodeJS.Timeout | undefined;
        const done = (ok: boolean) => {
            if (timer) clearTimeout(timer);
            signal.removeEventListener('abort', onAbort);
            resolveReady(ok);
        };
        const onAbort = () => done(false);
        if (signal.aborted) { done(false); return; }
        signal.addEventListener('abort', onAbort, { once: true });

        const attempt = () => {
            if (signal.aborted || Date.now() > deadline) { done(false); return; }
            const socket = createConnection({ host: '127.0.0.1', port });
            socket.once('connect', () => { socket.destroy(); done(true); });
            socket.once('error', () => {
                socket.destroy();
                if (!signal.aborted) timer = setTimeout(attempt, READY_POLL_MS);
            });
        };
        attempt();
    });
}

function defaultSpawnChild(cliEntry: string, args: string[], cwd: string, env: NodeJS.ProcessEnv): ChildProcess {
    return spawn(process.execPath, [cliEntry, ...args], {
        cwd,
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
    });
}

function defaultPickFolder(initialDir: string): Promise<{ path?: string; unavailable?: boolean }> {
    const startDir = existsSync(initialDir) ? initialDir : process.cwd();
    return new Promise(resolvePick => {
        if (process.platform === 'darwin') {
            const script = `POSIX path of (choose folder with prompt "Choose export folder" default location (POSIX file ${JSON.stringify(startDir)}))`;
            execFile('osascript', ['-e', script], { encoding: 'utf-8' }, (err, stdout, stderr) => {
                if (err) {
                    const userCancelled = /cancel/i.test(stderr || err.message);
                    resolvePick(userCancelled ? {} : { unavailable: true });
                    return;
                }
                const picked = stdout.trim().replace(/\/+$/, '');
                resolvePick(picked ? { path: picked } : {});
            });
            return;
        }
        if (process.platform === 'win32') {
            const ps = [
                'Add-Type -AssemblyName System.Windows.Forms;',
                '$d = New-Object System.Windows.Forms.FolderBrowserDialog;',
                `$d.SelectedPath = ${JSON.stringify(startDir)};`,
                'if ($d.ShowDialog() -eq "OK") { Write-Output $d.SelectedPath }',
            ].join(' ');
            execFile('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf-8' }, (err, stdout) => {
                if (err) { resolvePick({ unavailable: true }); return; }
                const picked = stdout.trim();
                resolvePick(picked ? { path: picked } : {});
            });
            return;
        }
        execFile('zenity', ['--file-selection', '--directory', `--filename=${startDir}/`], { encoding: 'utf-8' }, (err, stdout) => {
            if (err) {
                const code = (err as NodeJS.ErrnoException).code;
                resolvePick(code === 'ENOENT' ? { unavailable: true } : {});
                return;
            }
            const picked = stdout.trim();
            resolvePick(picked ? { path: picked } : {});
        });
    });
}

export function listDirectories(dirPath: string): { path: string; parent?: string; folders: string[] } {
    const resolved = resolve(dirPath);
    const parentDir = dirname(resolved);
    const parent = parentDir !== resolved ? parentDir : undefined;
    let folders: string[] = [];
    try {
        folders = readdirSync(resolved, { withFileTypes: true })
            .filter(entry => entry.isDirectory() && !entry.name.startsWith('.'))
            .map(entry => entry.name)
            .sort((a, b) => a.localeCompare(b));
    } catch {
        folders = [];
    }
    return { path: resolved, parent, folders };
}

function defaultRunCli(cliEntry: string, args: string[], cwd: string, env: NodeJS.ProcessEnv): Promise<DashboardActionResult> {
    return new Promise(resolveResult => {
        const child = spawn(process.execPath, [cliEntry, ...args], {
            cwd,
            env,
            stdio: ['ignore', 'pipe', 'pipe'],
        });
        let output = '';
        const append = (chunk: Buffer | string) => { output += chunk.toString(); };
        child.stdout?.on('data', append);
        child.stderr?.on('data', append);
        child.on('error', err => {
            resolveResult({ ok: false, exitCode: 1, output: `${output}\n${err.message}`.trim() });
        });
        child.on('exit', code => {
            const exitCode = code ?? 1;
            resolveResult({ ok: exitCode === 0, exitCode, output: output.trim() });
        });
    });
}

function buildCombinedLandingHtml(projectName: string): string {
    const escaped = projectName.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] ?? c));
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escaped} — MEMO Model</title>
<style>
body{margin:0;font:16px/1.55 Inter,system-ui,sans-serif;color:#0f172a;background:#f8fafc}
main{max-width:720px;margin:0 auto;padding:56px 24px}
h1{font-size:30px;line-height:1.2;margin:0 0 12px}
p{margin:0 0 16px;color:#334155}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px;margin:32px 0}
a.card{display:block;padding:20px;border:1px solid #e2e8f0;border-radius:12px;background:#fff;color:inherit;text-decoration:none}
a.card:hover{border-color:#0d9488}
a.card b{display:block;font-size:18px;margin-bottom:6px}
a.card span{color:#475569}
</style>
</head>
<body>
<main>
<h1>${escaped}</h1>
<p>Static MEMO model site with both the read-only Architect workbench and the companion book viewer.</p>
<div class="cards">
<a class="card" href="architect/"><b>Open in MEMO Architect</b><span>The full workbench, read-only: diagrams, traceability, matrices, and documents.</span></a>
<a class="card" href="viewer/"><b>Read in the viewer</b><span>The model as a book: chapters from viewpoints, pages, and diagrams.</span></a>
</div>
</main>
</body>
</html>
`;
}

interface ManagedRuntime {
    session: DashboardSession;
    child?: DashboardSpawnedProcess;
    jupyter?: { stop(): Promise<void>; stopSync(): void };
    abortReady?: AbortController;
}

export class DashboardController {
    private readonly options: DashboardControllerOptions;
    private readonly runtimes = new Map<string, ManagedRuntime>();
    private nextSeq = 1;
    /** This launcher's own address, once it listens. */
    launcherUrl?: string;

    constructor(options: DashboardControllerOptions) {
        this.options = options;
    }

    private examples?: ArchitectExample[];

    /** MEMO's own examples, each opened in a disposable copy. */
    getExamples(): ArchitectExample[] {
        this.examples ??= (this.options.listExamples ?? listExamples)().filter(example => example.source === 'memo');
        return this.examples;
    }

    getProjectInfo(): DashboardProjectInfo {
        return collectProjectInfo(this.options.projectRoot, this.options.env ?? process.env);
    }

    listSessions(): DashboardSession[] {
        return Array.from(this.runtimes.values())
            .map(r => ({ ...r.session, logs: [...r.session.logs] }))
            .reverse();
    }

    /** Launch a mode, reusing an already-running session for the same target. */
    async launch(kind: DashboardSessionKind, ref?: string): Promise<DashboardSession> {
        const cleanRef = ref?.trim();
        if (kind === 'pinned' && !cleanRef) {
            throw new Error('A git SHA, tag, or branch is required to launch a pinned session.');
        }
        if (kind === 'example' && !this.getExamples().some(example => example.id === cleanRef)) {
            throw new Error(`Unknown example "${cleanRef ?? ''}".`);
        }

        // Reuse an active session of the same kind (and same ref if pinned or an example).
        for (const rt of this.runtimes.values()) {
            const sameTarget = rt.session.kind === kind && ((kind !== 'pinned' && kind !== 'example') || rt.session.ref === cleanRef);
            if (sameTarget && (rt.session.status === 'running' || rt.session.status === 'starting')) {
                return { ...rt.session, logs: [...rt.session.logs] };
            }
        }

        if (kind === 'jupyter') {
            return this.launchJupyter();
        }
        return this.launchCliSession(kind, cleanRef);
    }

    private appendLog(session: DashboardSession, text: string): void {
        const lines = text.split(/\r?\n/).filter(l => l.length > 0);
        if (!lines.length) return;
        session.logs.push(...lines);
        if (session.logs.length > MAX_LOG_LINES) {
            session.logs.splice(0, session.logs.length - MAX_LOG_LINES);
        }
    }

    private async launchJupyter(): Promise<DashboardSession> {
        const id = `jupyter-${this.nextSeq++}`;
        const analysisRoot = resolve(this.options.projectRoot, 'analysis');
        const env = this.options.env ?? process.env;
        const manager = this.options.createJupyter
            ? this.options.createJupyter(analysisRoot, env)
            : new JupyterManager({ root: analysisRoot, env });

        const session: DashboardSession = {
            id,
            kind: 'jupyter',
            label: 'JupyterLab',
            status: 'starting',
            startedAt: new Date().toISOString(),
            logs: [`Starting JupyterLab for ${analysisRoot}`],
        };
        const runtime: ManagedRuntime = { session, jupyter: manager };
        this.runtimes.set(id, runtime);

        const status = await manager.start();
        if (status.state === 'ready') {
            session.status = 'running';
            session.url = `${status.url}/lab?token=${status.token}`;
            const parsed = new URL(status.url);
            session.port = parsed.port ? Number.parseInt(parsed.port, 10) : undefined;
            this.appendLog(session, `JupyterLab ready at ${session.url}`);
        } else {
            session.status = 'error';
            session.error = status.message;
            this.appendLog(session, status.message);
        }
        return { ...session, logs: [...session.logs] };
    }

    private async launchCliSession(kind: Exclude<DashboardSessionKind, 'jupyter'>, ref?: string): Promise<DashboardSession> {
        const port = await (this.options.findPort ?? findFreePort)();
        const id = `${kind}-${this.nextSeq++}`;
        const label = kind === 'dev' ? 'Architect (Dev)'
            : kind === 'read-only' ? 'Architect (Read-only)'
                : kind === 'viewer' ? 'Dedicated Viewer'
                    : kind === 'repl' ? 'SysML Query REPL'
                        : kind === 'example' ? `Example: ${this.getExamples().find(example => example.id === ref)?.title ?? ref}`
                            : `Architect @ ${ref}`;

        const extra = [
            ...(this.options.toolchainArgv ?? []),
            ...(this.options.experimental ? ['--experimental'] : []),
        ];
        const args = kind === 'dev'
            ? ['dev', '--port', String(port), '--no-open', '--keep-alive', ...extra]
            : kind === 'read-only'
                ? ['dev', '--read-only', '--port', String(port), '--no-open', '--keep-alive', ...extra]
                : kind === 'viewer'
                    ? ['view', '--port', String(port), '--no-open']
                    : kind === 'repl'
                        ? ['repl', '--port', String(port), '--no-open', ...(this.options.toolchainArgv ?? [])]
                        // A disposable copy: an example is MEMO's, never edited in place.
                        : kind === 'example'
                            ? ['--example', ref!, '--read-only', '--port', String(port), '--no-open', '--keep-alive', ...(this.options.experimental ? ['--experimental'] : [])]
                            : ['dev', '--at', ref!, '--port', String(port), '--no-open', '--keep-alive', ...extra];

        const session: DashboardSession = {
            id,
            kind,
            label,
            ...(ref ? { ref } : {}),
            status: 'starting',
            url: `http://127.0.0.1:${port}`,
            port,
            startedAt: new Date().toISOString(),
            logs: [`$ memo-architect ${args.join(' ')}`],
        };

        const baseEnv = this.options.env ?? process.env;
        const env = this.launcherUrl ? { ...baseEnv, [LAUNCHER_URL_ENV]: this.launcherUrl } : baseEnv;
        const child = this.options.spawnChild
            ? this.options.spawnChild(args, this.options.projectRoot, env)
            : defaultSpawnChild(this.options.cliEntry, args, this.options.projectRoot, env);
        session.pid = child.pid;

        const abortReady = new AbortController();
        const runtime: ManagedRuntime = { session, child, abortReady };
        this.runtimes.set(id, runtime);

        child.stdout?.on('data', (chunk: Buffer | string) => this.appendLog(session, chunk.toString()));
        child.stderr?.on('data', (chunk: Buffer | string) => this.appendLog(session, chunk.toString()));
        child.on('error', err => {
            abortReady.abort();
            session.status = 'error';
            session.error = err.message;
            this.appendLog(session, err.message);
        });
        child.on('exit', code => {
            abortReady.abort();
            if (session.status !== 'stopped') {
                session.status = code && code !== 0 ? 'error' : 'stopped';
                if (code && code !== 0) {
                    session.error = `Exited with code ${code}`;
                }
            }
            this.appendLog(session, `Process exited (code ${code ?? 'null'})`);
        });

        const probe = this.options.probeReady ?? defaultProbeReady;
        void probe(port, abortReady.signal).then(ready => {
            if (ready && session.status === 'starting') {
                session.status = 'running';
            }
        });

        return { ...session, logs: [...session.logs] };
    }

    async stop(id: string): Promise<DashboardSession> {
        const runtime = this.runtimes.get(id);
        if (!runtime) throw new Error(`Unknown session "${id}".`);
        runtime.abortReady?.abort();
        runtime.session.status = 'stopped';
        if (runtime.jupyter) {
            await runtime.jupyter.stop();
        } else if (runtime.child) {
            runtime.child.kill('SIGTERM');
        }
        return { ...runtime.session, logs: [...runtime.session.logs] };
    }

    async stopAll(): Promise<void> {
        const stops: Promise<unknown>[] = [];
        for (const rt of this.runtimes.values()) {
            rt.abortReady?.abort();
            if (rt.session.status === 'running' || rt.session.status === 'starting') {
                rt.session.status = 'stopped';
                if (rt.jupyter) stops.push(rt.jupyter.stop());
                else if (rt.child) rt.child.kill('SIGTERM');
            }
        }
        await Promise.allSettled(stops);
    }

    stopAllSync(): void {
        for (const rt of this.runtimes.values()) {
            rt.abortReady?.abort();
            if (rt.session.status === 'running' || rt.session.status === 'starting') {
                rt.session.status = 'stopped';
                if (rt.jupyter) rt.jupyter.stopSync();
                else if (rt.child) rt.child.kill('SIGTERM');
            }
        }
    }

    private execCli(args: string[]): Promise<DashboardActionResult> {
        const env = this.options.env ?? process.env;
        return this.options.runCli
            ? this.options.runCli(args, this.options.projectRoot, env)
            : defaultRunCli(this.options.cliEntry, args, this.options.projectRoot, env);
    }

    async runValidate(): Promise<DashboardActionResult> {
        return this.execCli(['validate', ...(this.options.toolchainArgv ?? [])]);
    }

    private resolveSafeOutputDir(raw?: string): string {
        const cleaned = (raw ?? '_site').trim() || '_site';
        const target = resolve(this.options.projectRoot, cleaned);
        if (target === this.options.projectRoot) {
            throw new Error('Output folder cannot be the project root itself.');
        }
        return target;
    }

    async runBuildArchitect(outputDir?: string): Promise<DashboardActionResult> {
        const out = this.resolveSafeOutputDir(outputDir || 'dist');
        return this.execCli([
            'build', '--standalone', '--output', out,
            ...(this.options.experimental ? ['--experimental'] : []),
        ]);
    }

    async runBuildViewer(outputDir?: string): Promise<DashboardActionResult> {
        const out = this.resolveSafeOutputDir(outputDir || 'review-book');
        return this.execCli(['view', '--output', out, this.options.projectRoot]);
    }

    async runBuildCombinedSite(outputDir?: string): Promise<DashboardActionResult> {
        const out = this.resolveSafeOutputDir(outputDir || '_site');
        mkdirSync(out, { recursive: true });
        const arch = await this.execCli([
            'build', '--standalone', '--output', resolve(out, 'architect'),
            ...(this.options.experimental ? ['--experimental'] : []),
        ]);
        if (!arch.ok) return arch;
        const viewer = await this.execCli(['view', '--output', resolve(out, 'viewer'), this.options.projectRoot]);
        if (!viewer.ok) {
            return { ok: false, exitCode: viewer.exitCode, output: `${arch.output}\n${viewer.output}`.trim() };
        }
        const indexPath = resolve(out, 'index.html');
        writeFileSync(indexPath, buildCombinedLandingHtml(readProjectName(this.options.projectRoot)), 'utf-8');
        return {
            ok: true,
            exitCode: 0,
            output: [arch.output, viewer.output, `Combined site written to ${out} (index.html, architect/, viewer/)`].filter(Boolean).join('\n'),
        };
    }

    async pickExportFolder(current?: string): Promise<{ path?: string; display?: string; cancelled: boolean; unavailable?: boolean }> {
        const initial = current?.trim() ? resolve(this.options.projectRoot, current.trim()) : this.options.projectRoot;
        const startDir = existsSync(initial) ? initial : this.options.projectRoot;
        const result = this.options.pickFolder
            ? { path: await this.options.pickFolder(startDir) }
            : await defaultPickFolder(startDir);
        if (result.unavailable) return { cancelled: true, unavailable: true };
        if (!result.path) return { cancelled: true };
        const rel = relative(this.options.projectRoot, result.path);
        const insideProject = rel && !rel.startsWith('..') && !rel.startsWith('/');
        return {
            path: result.path,
            display: insideProject ? rel : result.path,
            cancelled: false,
        };
    }
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
    res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
    });
    res.end(JSON.stringify(body));
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
    return new Promise((resolveBody, reject) => {
        let raw = '';
        req.on('data', chunk => {
            raw += chunk.toString();
            if (raw.length > 64 * 1024) reject(new Error('Request body too large.'));
        });
        req.on('end', () => {
            if (!raw.trim()) { resolveBody({}); return; }
            try {
                resolveBody(JSON.parse(raw) as Record<string, unknown>);
            } catch {
                reject(new Error('Invalid JSON body.'));
            }
        });
        req.on('error', reject);
    });
}

const VALID_KINDS: ReadonlySet<string> = new Set(['dev', 'read-only', 'viewer', 'repl', 'jupyter', 'pinned', 'example']);

export interface StartedDashboardServer {
    url: string;
    port: number;
    token: string;
    controller: DashboardController;
    close(): Promise<void>;
}

export async function startDashboardServer(options: DashboardControllerOptions & { port?: number }): Promise<StartedDashboardServer> {
    const controller = new DashboardController(options);
    const token = randomBytes(24).toString('hex');
    const html = renderDashboardHtml(token);

    const server = createServer(async (req, res) => {
        if (refuseForeign(req, res)) return;
        const url = new URL(req.url ?? '/', 'http://127.0.0.1');
        const method = req.method ?? 'GET';

        if (method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
            res.end(html);
            return;
        }

        if (method === 'GET' && url.pathname === '/api/state') {
            sendJson(res, 200, {
                project: controller.getProjectInfo(),
                examples: controller.getExamples(),
                sessions: controller.listSessions(),
            });
            return;
        }

        if (method === 'GET' && url.pathname === '/api/fs/dirs') {
            const target = url.searchParams.get('path') || options.projectRoot;
            sendJson(res, 200, listDirectories(target));
            return;
        }

        if (method === 'POST') {
            if (req.headers['x-dashboard-token'] !== token) {
                sendJson(res, 403, { error: 'Forbidden: missing or invalid dashboard token.' });
                return;
            }
            try {
                if (url.pathname === '/api/sessions/launch') {
                    const body = await readJsonBody(req);
                    const kind = String(body.kind ?? '');
                    if (!VALID_KINDS.has(kind)) {
                        sendJson(res, 400, { error: `Unknown launch mode "${kind}".` });
                        return;
                    }
                    const ref = typeof body.ref === 'string' ? body.ref : undefined;
                    const session = await controller.launch(kind as DashboardSessionKind, ref);
                    sendJson(res, 200, { session });
                    return;
                }

                const stopMatch = url.pathname.match(/^\/api\/sessions\/([^/]+)\/stop$/);
                if (stopMatch) {
                    const id = decodeURIComponent(stopMatch[1]);
                    const session = await controller.stop(id);
                    sendJson(res, 200, { session });
                    return;
                }

                if (url.pathname === '/api/actions/validate') {
                    sendJson(res, 200, await controller.runValidate());
                    return;
                }
                if (url.pathname === '/api/actions/build-site') {
                    const body = await readJsonBody(req);
                    sendJson(res, 200, await controller.runBuildCombinedSite(typeof body.outputDir === 'string' ? body.outputDir : undefined));
                    return;
                }
                if (url.pathname === '/api/actions/build-architect') {
                    const body = await readJsonBody(req);
                    sendJson(res, 200, await controller.runBuildArchitect(typeof body.outputDir === 'string' ? body.outputDir : undefined));
                    return;
                }
                if (url.pathname === '/api/actions/build-viewer') {
                    const body = await readJsonBody(req);
                    sendJson(res, 200, await controller.runBuildViewer(typeof body.outputDir === 'string' ? body.outputDir : undefined));
                    return;
                }
                if (url.pathname === '/api/dialog/pick-folder') {
                    const body = await readJsonBody(req);
                    sendJson(res, 200, await controller.pickExportFolder(typeof body.current === 'string' ? body.current : undefined));
                    return;
                }
            } catch (err) {
                sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
                return;
            }
        }

        sendJson(res, 404, { error: 'Not found.' });
    });

    const requestedPort = options.port ?? 3000;
    await new Promise<void>((resolveListen, reject) => {
        server.once('error', reject);
        server.listen(requestedPort, '127.0.0.1', () => resolveListen());
    });
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : requestedPort;
    const url = `http://127.0.0.1:${port}`;
    controller.launcherUrl = url;

    return {
        url,
        port,
        token,
        controller,
        async close() {
            await controller.stopAll();
            await new Promise<void>(resolveClose => server.close(() => resolveClose()));
        },
    };
}

export interface ProjectLauncher {
    /** The launcher's address: the one that started this Architect, else one started now. */
    open(): Promise<string>;
    /** Stops a launcher this one started, and the apps it started. */
    close(): Promise<void>;
    closeSync(): void;
}

/** The launcher a running Architect opens from its Tools menu. */
export function projectLauncher(options: Omit<DashboardControllerOptions, 'projectRoot' | 'cliEntry'> & { projectRoot?: string; cliEntry?: string } = {}): ProjectLauncher {
    const given = (options.env ?? process.env)[LAUNCHER_URL_ENV];
    let started: Promise<StartedDashboardServer> | undefined;
    let running: StartedDashboardServer | undefined;
    return {
        async open() {
            if (given) return given;
            started ??= startDashboardServer({
                ...options,
                projectRoot: options.projectRoot ?? process.cwd(),
                cliEntry: options.cliEntry ?? process.argv[1],
                port: 0,
            }).then(
                server => { running = server; return server; },
                error => { started = undefined; throw error; },
            );
            return (await started).url;
        },
        async close() {
            if (started) await (await started.catch(() => undefined))?.close();
        },
        closeSync() {
            running?.controller.stopAllSync();
        },
    };
}

function openInBrowser(url: string): void {
    const [command, args] = process.platform === 'darwin' ? ['open', [url]]
        : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
            : ['xdg-open', [url]];
    spawn(command, args, { stdio: 'ignore', detached: true }).on('error', () => {
        console.log(`Open ${url} in a browser.`);
    }).unref();
}

export interface ArchitectDashboardCommandOptions {
    port?: number;
    open?: boolean;
    experimental?: boolean;
    toolchainArgv?: string[];
}

export async function architectDashboardCommand(options: ArchitectDashboardCommandOptions = {}): Promise<void> {
    const started = await startDashboardServer({
        projectRoot: process.cwd(),
        cliEntry: process.argv[1],
        port: options.port ?? 3000,
        experimental: options.experimental,
        toolchainArgv: options.toolchainArgv,
    });

    process.once('exit', () => started.controller.stopAllSync());
    console.log(`\n  MEMO Architect Launcher Dashboard\n  ➜ ${started.url}\n  Press Ctrl-C to stop the dashboard and all launched sessions.\n`);
    if (options.open !== false) openInBrowser(started.url);

    await new Promise<void>(resolveStop => {
        for (const signal of ['SIGINT', 'SIGTERM'] as const) {
            process.once(signal, () => resolveStop());
        }
    });
    await started.close();
}
