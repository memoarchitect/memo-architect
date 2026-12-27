import { describe, it, expect } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unexpectedExit, runningArchitectsForProject, resolveArchitectClientRoot, supervisedChildArgs } from '../commands/dev.js';

// ─── Supervised child argv ──────────────────────────────────────────────────
//
// The supervisor rebuilds argv rather than forwarding it, so every flag the
// session was started with has to be restated. A dropped flag is invisible:
// the server starts, serves, and simply behaves as though the user never
// passed it — which is how `--experimental dev` came to serve a client with
// no Traceability, Ontology, Import or AI surfaces.

const ENTRY = '/usr/local/bin/memo-architect.js';

describe('supervisedChildArgs', () => {
    it('carries the experimental grant to the child that serves the client', () => {
        const args = supervisedChildArgs(ENTRY, { featureGrants: { experimental: true } }, true);
        expect(args).toContain('--experimental');
    });

    it('does not invent a grant the session was started without', () => {
        expect(supervisedChildArgs(ENTRY, { featureGrants: { experimental: false } }, true))
            .not.toContain('--experimental');
        expect(supervisedChildArgs(ENTRY, {}, true)).not.toContain('--experimental');
    });

    it('keeps the toolchain selection across a relaunch', () => {
        const args = supervisedChildArgs(
            ENTRY,
            { toolchainArgv: ['--toolchain.validator=syside'] },
            false,
        );
        expect(args).toContain('--toolchain.validator=syside');
    });

    it('opens a browser once, and never again on a relaunch', () => {
        expect(supervisedChildArgs(ENTRY, { open: true }, true)).not.toContain('--no-open');
        expect(supervisedChildArgs(ENTRY, { open: true }, false)).toContain('--no-open');
        expect(supervisedChildArgs(ENTRY, { open: false }, true)).toContain('--no-open');
    });

    it('passes the resolved port, defaulting to 3000', () => {
        expect(supervisedChildArgs(ENTRY, { port: 4100 }, true)).toEqual(
            [ENTRY, 'dev', '--port', '4100'],
        );
        expect(supervisedChildArgs(ENTRY, {}, true)).toContain('3000');
    });
});

describe('runningArchitectsForProject', () => {
    it('reports only Architect servers whose cwd is the requested project', async () => {
        const run = async (file: string, args: string[]) => {
            if (file === 'ps') {
                return {
                    stdout: [
                        '100 node /workspace/pump/node_modules/.bin/memo dev --port 3111',
                        '150 /bin/bash -c cd /workspace/pump && node node_modules/@memoarchitect/architect/lib/bin/memo-architect.js dev --port 3111',
                        '160 node /workspace/pump/node_modules/.bin/memo-architect dev --port 3113',
                        '200 node /workspace/other/node_modules/.bin/memo dev --port 3112',
                    ].join('\n'),
                    stderr: '',
                };
            }
            expect(file).toBe('lsof');
            return { stdout: args[2] !== '200' ? 'pcwd\nn/workspace/pump\n' : 'pcwd\nn/workspace/other\n', stderr: '' };
        };

        await expect(runningArchitectsForProject('/workspace/pump', run)).resolves.toEqual([
            { pid: 100, command: 'node /workspace/pump/node_modules/.bin/memo dev --port 3111' },
            { pid: 160, command: 'node /workspace/pump/node_modules/.bin/memo-architect dev --port 3113' },
        ]);
    });
});


describe('a runtime that stops by itself', () => {
    it('says so, also when it was killed and has no exit code', () => {
        expect(unexpectedExit(null, 'SIGKILL')).toContain('ended by SIGKILL, which is what running out of memory looks like');
        expect(unexpectedExit(1, null)).toContain('exited with code 1');
        expect(unexpectedExit(0, null)).toBeUndefined();
    });
});

describe('stable production previews', () => {
    it('serves the built client even when development sources exist', () => {
        const root = mkdtempSync(join(tmpdir(), 'architect-client-'));
        try {
            mkdirSync(join(root, 'packages/web'), { recursive: true });
            writeFileSync(join(root, 'packages/web/index.html'), 'source');
            expect(resolveArchitectClientRoot(root, false)).toBe(join(root, 'packages/web'));
            expect(() => resolveArchitectClientRoot(root, true)).toThrow('not built');
            mkdirSync(join(root, 'dist'));
            writeFileSync(join(root, 'dist/index.html'), 'built');
            expect(resolveArchitectClientRoot(root, true)).toBe(root);
        } finally { rmSync(root, { recursive: true, force: true }); }
    });
});
