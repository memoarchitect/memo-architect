import { EventEmitter } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import {
    DashboardController,
    LAUNCHER_URL_ENV,
    projectLauncher,
    startDashboardServer,
    type DashboardActionResult,
    type DashboardSpawnedProcess,
} from '../commands/dashboard.js';

class FakeChild extends EventEmitter implements DashboardSpawnedProcess {
    pid = 4242;
    stdout = new PassThrough();
    stderr = new PassThrough();
    killedWith: NodeJS.Signals | undefined;

    kill(signal: NodeJS.Signals = 'SIGTERM'): boolean {
        this.killedWith = signal;
        this.emit('exit', 0, signal);
        return true;
    }
}

const tempDirs: string[] = [];

function makeTempProject(name = 'InfusionPumpSystem'): string {
    const dir = mkdtempSync(join(tmpdir(), 'memo-dashboard-test-'));
    tempDirs.push(dir);
    writeFileSync(join(dir, 'memo.config.yaml'), `modelName: ${name}\n`, 'utf-8');
    return dir;
}

afterEach(() => {
    while (tempDirs.length) {
        const dir = tempDirs.pop()!;
        rmSync(dir, { recursive: true, force: true });
    }
});

describe('DashboardController', () => {
    it('launches dev, read-only, viewer, pinned SHA, and jupyter with expected arguments', async () => {
        const root = makeTempProject('TestDeviceModel');
        const spawned: Array<{ args: string[]; child: FakeChild }> = [];
        let nextPort = 4100;
        let jupyterStopped = false;

        const controller = new DashboardController({
            projectRoot: root,
            cliEntry: '/fake/memo-architect.js',
            toolchainArgv: ['--toolchain.compiler', 'sysml-toolkit'],
            experimental: true,
            findPort: async () => nextPort++,
            spawnChild: args => {
                const child = new FakeChild();
                spawned.push({ args, child });
                return child;
            },
            probeReady: async () => true,
            createJupyter: () => ({
                start: async () => ({
                    state: 'ready' as const,
                    url: 'http://127.0.0.1:8899',
                    token: 'abc123',
                    owned: true,
                }),
                stop: async () => { jupyterStopped = true; },
                stopSync: () => { jupyterStopped = true; },
            }),
        });

        const dev = await controller.launch('dev');
        expect(dev.port).toBe(4100);
        expect(dev.url).toBe('http://127.0.0.1:4100');
        expect(spawned[0].args).toEqual([
            'dev', '--port', '4100', '--no-open', '--keep-alive',
            '--toolchain.compiler', 'sysml-toolkit', '--experimental',
        ]);

        // Re-launching dev while active reuses the same session.
        const devAgain = await controller.launch('dev');
        expect(devAgain.id).toBe(dev.id);
        expect(spawned).toHaveLength(1);

        const ro = await controller.launch('read-only');
        expect(ro.port).toBe(4101);
        expect(spawned[1].args).toEqual([
            'dev', '--read-only', '--port', '4101', '--no-open', '--keep-alive',
            '--toolchain.compiler', 'sysml-toolkit', '--experimental',
        ]);

        const viewer = await controller.launch('viewer');
        expect(viewer.port).toBe(4102);
        expect(spawned[2].args).toEqual(['view', '--port', '4102', '--no-open']);

        const pinnedA = await controller.launch('pinned', 'v1.0.0');
        const pinnedB = await controller.launch('pinned', 'abc1234');
        expect(pinnedA.id).not.toBe(pinnedB.id);
        expect(spawned[3].args).toContain('--at');
        expect(spawned[3].args).toContain('v1.0.0');
        expect(spawned[4].args).toContain('abc1234');

        const jupyter = await controller.launch('jupyter');
        expect(jupyter.status).toBe('running');
        expect(jupyter.url).toBe('http://127.0.0.1:8899/lab?token=abc123');

        await controller.stopAll();
        expect(jupyterStopped).toBe(true);
        expect(spawned.every(s => s.child.killedWith === 'SIGTERM')).toBe(true);
    });

    it('rejects pinned launch when no git ref is provided', async () => {
        const root = makeTempProject();
        const controller = new DashboardController({
            projectRoot: root,
            cliEntry: '/fake/memo-architect.js',
        });
        await expect(controller.launch('pinned', '   ')).rejects.toThrow(/git SHA, tag, or branch/i);
    });

    it('runs validate and builds combined static site with landing page', async () => {
        const root = makeTempProject('CombinedModel');
        const calls: string[][] = [];
        const controller = new DashboardController({
            projectRoot: root,
            cliEntry: '/fake/memo-architect.js',
            toolchainArgv: ['--toolchain.compiler', 'sysml-toolkit'],
            runCli: async (args): Promise<DashboardActionResult> => {
                calls.push(args);
                return { ok: true, exitCode: 0, output: `ok: ${args[0]}` };
            },
        });

        const val = await controller.runValidate();
        expect(val.ok).toBe(true);
        expect(calls[0]).toEqual(['validate', '--toolchain.compiler', 'sysml-toolkit']);

        const site = await controller.runBuildCombinedSite('_site');
        expect(site.ok).toBe(true);
        expect(calls[1][0]).toBe('build');
        expect(calls[1]).toContain('--standalone');
        expect(calls[2][0]).toBe('view');
        const indexPath = join(root, '_site', 'index.html');
        expect(existsSync(indexPath)).toBe(true);
        const html = readFileSync(indexPath, 'utf-8');
        expect(html).toContain('CombinedModel');
        expect(html).toContain('href="architect/"');
        expect(html).toContain('href="viewer/"');
    });
});

describe('dashboard HTTP server', () => {
    it('serves UI, enforces CSRF token on POST, and launches/stops sessions', async () => {
        const root = makeTempProject('ServerModel');
        const children: FakeChild[] = [];
        const started = await startDashboardServer({
            projectRoot: root,
            cliEntry: '/fake/memo-architect.js',
            port: 0,
            findPort: async () => 4555,
            spawnChild: () => {
                const c = new FakeChild();
                children.push(c);
                return c;
            },
            probeReady: async () => true,
        });

        try {
            const page = await fetch(started.url);
            expect(page.status).toBe(200);
            const html = await page.text();
            expect(html).toContain('MEMO Architect');
            expect(html).toContain(started.token);

            const stateRes = await fetch(`${started.url}/api/state`);
            expect(stateRes.status).toBe(200);
            const stateJson = await stateRes.json() as { project: { name: string }; sessions: unknown[] };
            expect(stateJson.project.name).toBe('ServerModel');
            expect(stateJson.sessions).toEqual([]);

            // POST without token must be rejected.
            const forbidden = await fetch(`${started.url}/api/sessions/launch`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ kind: 'viewer' }),
            });
            expect(forbidden.status).toBe(403);

            // POST with valid token launches the viewer.
            const launched = await fetch(`${started.url}/api/sessions/launch`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-Dashboard-Token': started.token,
                },
                body: JSON.stringify({ kind: 'viewer' }),
            });
            expect(launched.status).toBe(200);
            const { session } = await launched.json() as { session: { id: string; port: number } };
            expect(session.port).toBe(4555);

            // Stop the session via API.
            const stopped = await fetch(`${started.url}/api/sessions/${encodeURIComponent(session.id)}/stop`, {
                method: 'POST',
                headers: { 'X-Dashboard-Token': started.token },
            });
            expect(stopped.status).toBe(200);
            expect(children[0].killedWith).toBe('SIGTERM');

            // Directory browser endpoint lists project root cleanly.
            const dirsRes = await fetch(`${started.url}/api/fs/dirs?path=${encodeURIComponent(root)}`);
            expect(dirsRes.status).toBe(200);
            const dirsJson = await dirsRes.json() as { path: string; folders: string[] };
            expect(dirsJson.path).toBe(root);
            expect(Array.isArray(dirsJson.folders)).toBe(true);
        } finally {
            await started.close();
        }
    });

    it('returns relative path when picked export folder is inside the project', async () => {
        const root = makeTempProject('PickerModel');
        const controller = new DashboardController({
            projectRoot: root,
            cliEntry: '/fake/memo-architect.js',
            pickFolder: async () => join(root, 'exports', 'review'),
        });
        const picked = await controller.pickExportFolder('_site');
        expect(picked.cancelled).toBe(false);
        expect(picked.display).toBe(join('exports', 'review'));
    });
});

describe('Launcher from a running Architect', () => {
    it('tells the apps it starts where the launcher is', async () => {
        const root = makeTempProject();
        const envs: NodeJS.ProcessEnv[] = [];
        const server = await startDashboardServer({
            projectRoot: root,
            cliEntry: '/fake/memo-architect.js',
            port: 0,
            env: { PATH: process.env.PATH },
            findPort: async () => 4300,
            spawnChild: (_args, _cwd, env) => { envs.push(env); return new FakeChild(); },
            probeReady: async () => true,
        });
        try {
            await server.controller.launch('dev');
            expect(envs[0][LAUNCHER_URL_ENV]).toBe(server.url);
        } finally {
            await server.close();
        }
    });

    it('reuses the launcher that started it', async () => {
        const launcher = projectLauncher({ env: { [LAUNCHER_URL_ENV]: 'http://127.0.0.1:3999' } });
        expect(await launcher.open()).toBe('http://127.0.0.1:3999');
        await launcher.close();
    });

    it('otherwise starts one launcher on a free port and stops it on close', async () => {
        const root = makeTempProject('LaunchedHere');
        const launcher = projectLauncher({ projectRoot: root, cliEntry: '/fake/memo-architect.js', env: {} });
        const [first, second] = await Promise.all([launcher.open(), launcher.open()]);
        expect(first).toBe(second);
        expect(first).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
        expect(first).not.toBe('http://127.0.0.1:3000');
        const state = await (await fetch(`${first}/api/state`)).json() as { project: { name: string } };
        expect(state.project.name).toBe('LaunchedHere');
        await launcher.close();
        await expect(fetch(`${first}/api/state`)).rejects.toThrow();
    });
});

describe('Examples from MEMO', () => {
    const examples = [
        { id: 'infusion-system-ibd', title: 'Infusion system internal block diagram', summary: 'A dense IBD.', source: 'memo' as const },
        { id: 'gpca', title: 'GPCA', summary: 'Its own repository.', source: 'external' as const },
    ];

    it('offers MEMO\'s own examples and opens one in a disposable copy', async () => {
        const root = makeTempProject();
        const spawned: string[][] = [];
        const controller = new DashboardController({
            projectRoot: root,
            cliEntry: '/fake/memo-architect.js',
            experimental: true,
            listExamples: () => examples,
            findPort: async () => 4400,
            spawnChild: args => { spawned.push(args); return new FakeChild(); },
            probeReady: async () => true,
        });
        expect(controller.getExamples().map(example => example.id)).toEqual(['infusion-system-ibd']);

        const session = await controller.launch('example', 'infusion-system-ibd');
        expect(session.label).toBe('Example: Infusion system internal block diagram');
        expect(spawned[0]).toEqual([
            '--example', 'infusion-system-ibd', '--read-only', '--port', '4400', '--no-open', '--keep-alive', '--experimental',
        ]);
        // The same example again reuses its session.
        expect((await controller.launch('example', 'infusion-system-ibd')).id).toBe(session.id);
        expect(spawned).toHaveLength(1);

        await expect(controller.launch('example', 'gpca')).rejects.toThrow('Unknown example "gpca"');
        await expect(controller.launch('example')).rejects.toThrow('Unknown example');
        await controller.stopAll();
    });

    it('lists every MEMO example once, by its manifest key where it has one', async () => {
        const { listExamples } = await import('../commands/example.js');
        const ids = listExamples().filter(example => example.source === 'memo').map(example => example.id);
        expect(ids).toContain('infusion-system-ibd');
        expect(ids).toContain('standard-sysml-diagrams');
        expect(ids).not.toContain('sysml-diagram-samples');
        expect(new Set(ids).size).toBe(ids.length);
        const ibd = listExamples().find(example => example.id === 'infusion-system-ibd')!;
        expect(ibd.title).toBe('Infusion system internal block diagram');
        expect(ibd.summary).toMatch(/^A dense internal block diagram/);
    });
});
