import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ARCHITECT_BIN, ARCHITECT_ROOT, TOOLS_ROOT } from './helpers/cli.js';

// `memo` as a person has it after installing both packages side by side, and `memo-architect` beside it.

let root: string;
let memo: string;
beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'memo-both-'));
    const scope = join(root, 'node_modules/@memoarchitect');
    mkdirSync(scope, { recursive: true });
    symlinkSync(TOOLS_ROOT, join(scope, 'tools'));
    symlinkSync(ARCHITECT_ROOT, join(scope, 'architect'));
    memo = join(scope, 'tools/lib/bin/memo.js');
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

const run = (bin: string, ...args: string[]) => execFileSync('node', [bin, ...args], { cwd: root, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } });
const commandsOf = (help: string) => [...help.slice(help.indexOf('Commands:')).matchAll(/^ {2}([a-z][a-z-]*)/gm)].map(match => match[1]).sort();

describe('one command line', () => {
    it('offers the same commands as `memo` and as `memo-architect`, those of MEMO Tools included', () => {
        const commands = commandsOf(run(memo, '--help'));
        expect(commands).toEqual(expect.arrayContaining(['compile', 'validate', 'toolchain', 'prune', 'ship-library', 'dev', 'view', 'export', 'dhf']));
        expect(new Set(commands).size).toBe(commands.length);
        expect(commandsOf(run(ARCHITECT_BIN, '--help'))).toEqual(commands);
        expect(run(ARCHITECT_BIN, 'dhf', '--help')).toMatch(/^Usage: memo dhf/);
    });

    it('fails on a command that does not exist', () => {
        const { status, stderr } = spawnSync('node', [memo, 'nosuch'], { cwd: root, encoding: 'utf8' });
        expect(status).toBe(1);
        expect(stderr).toContain("unknown command 'nosuch'");
    });
});
