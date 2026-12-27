import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { promisify } from 'node:util';
import { setUserSetting, startProjectServer, userSetting, type PinnedInfo } from '../engine/index.js';
import { injectFeatureGrants, type FeatureGrants } from '../feature-grants.js';
import { MCP_SERVER_ENTRY } from './project/mcp.js';
import { JupyterManager } from '../jupyter.js';
import {
    injectJupyterControl, JUPYTER_CONTROL_ENV, startJupyterControl, type JupyterControlInfo,
} from '../jupyter-control.js';
import { projectLauncher } from './dashboard.js';

const DEV_HEAP_LIMIT_MB = 4096;

/** Ensure the supervised dev runtime child has enough heap for large-model saves, unless the caller set one. */
export function withDevHeapLimit(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
    const existing = env.NODE_OPTIONS ?? '';
    if (/--max-old-space-size(?:=|\s)/.test(existing)) return env;
    return {
        ...env,
        NODE_OPTIONS: existing ? `${existing} --max-old-space-size=${DEV_HEAP_LIMIT_MB}` : `--max-old-space-size=${DEV_HEAP_LIMIT_MB}`,
    };
}

const execFileAsync = promisify(execFile);

type ProjectProcessRunner = (
    file: string,
    args: string[],
) => Promise<{ stdout: string; stderr: string }>;

const runProjectProcess: ProjectProcessRunner = (file, args) => execFileAsync(file, args);

export interface RunningArchitect {
    pid: number;
    command: string;
}

/**
 * Best-effort duplicate detection. A dev server has a supervisor and a runtime
 * child, so callers treat this as an advisory rather than a process count.
 */
export async function runningArchitectsForProject(
    projectDir: string,
    run: ProjectProcessRunner = runProjectProcess,
): Promise<RunningArchitect[]> {
    try {
        const { stdout } = await run('ps', ['-axo', 'pid=,command=']);
        const candidates = stdout.split('\n').flatMap(line => {
            const match = line.trim().match(/^(\d+)\s+(.+)$/);
            // The program itself or node running it, never a shell whose command text names it.
            return match && /^(?:\S*node\s+(?:-\S+\s+)*)?(?:.*\/)?memo(?:-architect)?(?:\.js)?\s+dev\b/.test(match[2])
                && !/^\S*\b(?:ba|z|da|k|fi)?sh\s/.test(match[2])
                && Number(match[1]) !== process.pid
                ? [{ pid: Number(match[1]), command: match[2] }]
                : [];
        });
        const matching = await Promise.all(candidates.map(async candidate => {
            try {
                const { stdout } = await run('lsof', ['-a', '-p', String(candidate.pid), '-d', 'cwd', '-Fn']);
                const cwd = stdout.split('\n').find(line => line.startsWith('n'))?.slice(1);
                return cwd === projectDir ? candidate : undefined;
            } catch {
                return undefined;
            }
        }));
        return matching.filter((candidate): candidate is RunningArchitect => candidate !== undefined);
    } catch {
        return [];
    }
}

function architectPackageRoot(): string {
    return resolve(dirname(fileURLToPath(import.meta.url)), '../..');
}

export function resolveArchitectClientRoot(root: string, production: boolean): string {
    if (production) {
        if (!existsSync(resolve(root, 'dist', 'index.html'))) throw new Error('The Architect client is not built. Run pnpm build before starting a production preview.');
        return root;
    }
    const sourceRoot = resolve(root, 'packages', 'web');
    return existsSync(resolve(sourceRoot, 'index.html')) ? sourceRoot : root;
}

function clientRoot(): string {
    return resolveArchitectClientRoot(architectPackageRoot(), process.env.NODE_ENV === 'production');
}

export interface ArchitectDevOptions {
    port?: number; open?: boolean; featureGrants?: FeatureGrants; keepAlive?: boolean;
    /** Parsed `--toolchain.*` options, passed straight through to MEMO Tools. */
    toolchainOptions?: Record<string, unknown>;
    /** The same flags as argv, so the supervised child runs the same toolchain. */
    toolchainArgv?: string[];
    /**
     * Serve a pinned release or ref, read-only. `dir` is the checked-out or assembled directory,
     * made by MEMO Tools (`pinnedTarget`); `preferencesRoot` is the working project, where the
     * person's role and workspace live. A pinned server is never supervised: it has no watcher to
     * ask for a relaunch, and a parent that opened it owns its life.
     */
    pinned?: { dir: string; info: PinnedInfo; preferencesRoot: string;
        /** Keep watching `dir` and rebuild on change: the working tree served read-only, not a pinned commit. */
        live?: boolean };
}

/**
 * The argv the supervised child is launched with.
 *
 * The child, not this process, serves the client shell and holds the model
 * runtime — so anything the session was started with has to be restated here
 * or it is silently lost. That has bitten grants (the browser lost every
 * experimental surface) and would bite the toolchain the same way, which is
 * why this is one reviewable function rather than a line in a loop.
 */
export function supervisedChildArgs(
    entry: string,
    options: ArchitectDevOptions,
    firstStart: boolean,
): string[] {
    const args = [entry, 'dev', '--port', String(options.port ?? 3000)];
    if (!firstStart || options.open === false) args.push('--no-open');
    if (options.keepAlive) args.push('--keep-alive');
    if (options.featureGrants?.experimental === true) args.push('--experimental');
    args.push(...(options.toolchainArgv ?? []));
    return args;
}

/**
 * The client HTML rewrite: Architect's feature grants, and the Jupyter control
 * endpoint when the supervisor passed one down. Both are spliced in before the
 * bundle so the first paint already knows them.
 */
function clientHtmlTransform(options: ArchitectDevOptions): ((html: string) => string) | undefined {
    let control: JupyterControlInfo | undefined;
    try {
        control = process.env[JUPYTER_CONTROL_ENV]
            ? JSON.parse(process.env[JUPYTER_CONTROL_ENV]!) as JupyterControlInfo : undefined;
    } catch { /* a malformed value means no Jupyter control, not a failed start */ }
    if (!options.featureGrants && !control) return undefined;
    return html => {
        const granted = options.featureGrants ? injectFeatureGrants(html, options.featureGrants) : html;
        return control ? injectJupyterControl(granted, control) : granted;
    };
}

/** What to say when the runtime ended without being asked to: a killed one has a signal and no code. */
export function unexpectedExit(code: number | null, signal: NodeJS.Signals | null, at = new Date()): string | undefined {
    if (code === 0) return undefined;
    const how = signal
        ? `was ended by ${signal}${signal === 'SIGKILL' || signal === 'SIGABRT' ? ', which is what running out of memory looks like' : ''}`
        : `exited with code ${code}`;
    return `✗ MEMO Architect stopped at ${at.toLocaleString()}: its runtime ${how}. Start it again to continue.\n`;
}

export async function architectDevCommand(options: ArchitectDevOptions): Promise<void> {
    if (options.pinned) {
        process.chdir(options.pinned.dir);
        await startProjectServer({
            port: options.port,
            open: options.open,
            clientRoot: clientRoot(),
            exitWhenIdle: !options.keepAlive,
            toolchainOptions: options.toolchainOptions,
            readOnly: true,
            watchReadOnly: options.pinned.live === true,
            pinned: options.pinned.info,
            preferencesRoot: options.pinned.preferencesRoot,
            transformClientHtml: options.featureGrants
                ? html => injectFeatureGrants(html, options.featureGrants!)
                : undefined,
        });
        return;
    }
    if (process.env.MEMO_ARCHITECT_RUNTIME_CHILD !== '1') {
        const port = options.port ?? 3000;
        const existing = await runningArchitectsForProject(process.cwd());
        if (existing.length > 0) {
            const pids = existing.map(({ pid }) => pid).join(', ');
            process.stderr.write(
                `⚠ MEMO Architect is already running for this project (PID${existing.length === 1 ? '' : 's'} ${pids}). `
                + `Starting another server on http://127.0.0.1:${port}.\n`,
            );
        }
        // The supervisor owns the session's life, so it owns Jupyter: a relaunch of the runtime
        // child (exit 75) must not restart it, and every way out of this function stops it.
        const appOrigins = [`http://127.0.0.1:${port}`, `http://localhost:${port}`];
        // Which `jupyter` runs is this machine's choice, kept in the user settings file and set in Settings.
        const jupyterSetting = {
            get: () => userSetting(['jupyter', 'bin']),
            set: (bin: string | undefined) => { setUserSetting(['jupyter', 'bin'], bin); },
        };
        const jupyter = new JupyterManager({ root: resolve(process.cwd(), 'analysis'), appOrigins, setting: jupyterSetting.get });
        // Tools › Launcher: the launcher that started this Architect, else one started on request.
        const launcher = projectLauncher({
            experimental: options.featureGrants?.experimental === true,
            toolchainArgv: options.toolchainArgv,
        });
        const jupyterControl = await startJupyterControl(jupyter, appOrigins, { setting: jupyterSetting, launcher });
        process.once('exit', () => { jupyter.stopSync(); launcher.closeSync(); });
        let stopping = false;
        let firstStart = true;
        let restartStartedAt: number | undefined;
        let child: ReturnType<typeof spawn> | undefined;
        const stop = () => {
            // A second signal means "now": the default action would skip the exit handler and
            // leave Jupyter, which has its own process group, running.
            if (stopping) { jupyter.stopSync(); launcher.closeSync(); process.exit(1); }
            stopping = true;
            child?.kill('SIGTERM');
        };
        process.on('SIGINT', stop);
        process.on('SIGTERM', stop);

        try {
            while (!stopping) {
                const args = supervisedChildArgs(process.argv[1], { ...options, port }, firstStart);
                child = spawn(process.execPath, args, {
                    cwd: process.cwd(), stdio: 'inherit',
                    env: withDevHeapLimit({
                        ...process.env,
                        MEMO_ARCHITECT_RUNTIME_CHILD: '1',
                        [JUPYTER_CONTROL_ENV]: JSON.stringify({ url: jupyterControl.url, token: jupyterControl.token }),
                        ...(restartStartedAt ? { MEMO_RUNTIME_RESTART_STARTED_AT: String(restartStartedAt) } : {}),
                    }),
                });
                firstStart = false;
                const [code, signal] = await once(child, 'exit') as [number | null, NodeJS.Signals | null];
                child = undefined;
                if (stopping || code !== 75) {
                    const message = stopping ? undefined : unexpectedExit(code, signal);
                    if (message) process.stderr.write(message);
                    if (code !== 0 && !stopping) process.exitCode = code ?? 1;
                    break;
                }
                restartStartedAt = Date.now();
                process.stderr.write('  Reusable semantics changed; relaunching model runtime...\n');
            }
        } finally {
            await jupyter.stop();
            await launcher.close();
            await jupyterControl.close();
        }
        return;
    }

    await startProjectServer({
        port: options.port,
        open: options.open,
        clientRoot: clientRoot(),
        exitWhenIdle: !options.keepAlive,
        supervisedRuntime: true,
        toolchainOptions: options.toolchainOptions,
        // A pinned view is another `dev` of this same program, so it looks like this one.
        versionChild: {
            entry: process.argv[1],
            args: [...(options.toolchainArgv ?? []), ...(options.featureGrants?.experimental === true ? ['--experimental'] : [])],
        },
        // Tools serves the shell; Architect decides what goes into it.
        transformClientHtml: clientHtmlTransform(options),
        // Settings › Jupyter and AI tools connects a tool to this program's `mcp` command.
        aiClientServer: MCP_SERVER_ENTRY,
    });
}
