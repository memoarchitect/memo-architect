// Every browser test gets its own Architect, serving a fresh read-only copy of
// memo's infusion-system-ibd example, so no test sees another test's edits.
// The server stops when the test ends, and its copy is deleted with it.
import { test as base, expect } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const serverScript = resolve(dirname(fileURLToPath(import.meta.url)), 'server.mjs');

function freePort(): Promise<number> {
    return new Promise((done, fail) => {
        const probe = createServer();
        probe.once('error', fail);
        probe.listen(0, '127.0.0.1', () => {
            const { port } = probe.address() as { port: number };
            probe.close(() => done(port));
        });
    });
}

async function waitUntilServing(url: string, child: ChildProcess, timeoutMs: number) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        if (child.exitCode !== null) throw new Error(`Architect exited with code ${child.exitCode} before serving ${url}`);
        if (await fetch(url).then(response => response.ok, () => false)) return;
        await new Promise(wait => setTimeout(wait, 250));
    }
    throw new Error(`Architect did not serve ${url} within ${timeoutMs / 1000} s`);
}

function stop(child: ChildProcess): Promise<void> {
    if (child.exitCode !== null) return Promise.resolve();
    return new Promise(done => {
        const force = setTimeout(() => child.kill('SIGKILL'), 10_000);
        child.once('exit', () => { clearTimeout(force); done(); });
        child.kill('SIGTERM');
    });
}

export const test = base.extend<{ architect: string }>({
    architect: async ({}, use) => {
        const port = await freePort();
        const url = `http://127.0.0.1:${port}`;
        const child = spawn(process.execPath, [serverScript, String(port)], { stdio: ['ignore', 'ignore', 'inherit'] });
        try {
            await waitUntilServing(url, child, 120_000);
            await use(url);
        } finally {
            await stop(child);
        }
    },
    baseURL: async ({ architect }, use) => { await use(architect); },
});

export { expect };
export type { Page } from '@playwright/test';
