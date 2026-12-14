// ─── Switching off a whole standard, by one policy ───────────────────────────
//
// `memo-architect rules tailor` writes one policy that reaches every rule
// enforcing a clause of the standard; `rules tailoring` records it as one
// decision; `memo validate --rules` still lists every rule, switched off. With
// a compiler configured (`MEMO_SYSIDE_PYTHON`; `OPENSYSML_BINARY`).
// ─────────────────────────────────────────────────────────────────────────────

import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ARCHITECT_BIN, clisBuilt, MEMO_BIN } from './helpers/cli.js';
import { EXAMPLES, openSysMLFlags, openSysMLUnderTest } from '@memoarchitect/tools/testing';

const example = join(EXAMPLES, 'temperature-alarm');
const python = process.env.MEMO_SYSIDE_PYTHON;
const opensysml = openSysMLUnderTest;

function run(root: string, args: string[], flags: string[]): string {
    try {
        // `rules list .` is `memo validate --rules`; `rules tailor|tailoring` are memo-architect's.
        const [group, command, ...rest] = args;
        const argv = group === 'rules' && command === 'list'
            ? [MEMO_BIN, 'validate', '--rules', ...rest.filter(a => a !== '.')]
            : [ARCHITECT_BIN, ...args];
        return execFileSync(process.execPath, [...argv, ...flags], { cwd: root, encoding: 'utf8', env: process.env });
    } catch (error) {
        // validate exits 1 on this example's other findings; its report is what is read.
        return String((error as { stdout?: string }).stdout ?? '');
    }
}

function tailorStandard(name: string, flags: string[]): void {
    describe(`a policy that disables a standard, through ${name}`, () => {
        it('is written once, reaches every rule that enforces a clause of it, and is recorded as one decision', () => {
            const root = realpathSync(mkdtempSync(join(tmpdir(), 'memo-rules-tailor-')));
            try {
                cpSync(example, root, { recursive: true, filter: source => !source.includes(`${example}/.memo`) });
                const before = JSON.parse(run(root, ['rules', 'list', '.', '--format', 'json'], flags)) as { tailorable: unknown[] };
                const written = run(root, ['rules', 'tailor', '.', '--standard', 'ISO 14971', '--disable',
                    '--rationale', 'test', '--authority', 'QA', '--approval', 'T-1', '--file', 'model/methodology/project.sysml'], flags);
                expect(written).toContain('Wrote the policy');

                const record = JSON.parse(run(root, ['rules', 'tailoring', '.', '--format', 'json'], flags)) as {
                    decisions: { policy: string; ruleIds: string[] }[]; tailored: { ruleId: string; disposition: string }[];
                };
                expect(record.decisions).toHaveLength(1);
                expect(record.decisions[0].ruleIds).toContain('CR-MED-001');
                expect(record.tailored.every(t => t.disposition === 'disabled')).toBe(true);
                expect(record.tailored.map(t => t.ruleId).sort()).toEqual([...record.decisions[0].ruleIds].sort());

                // The rules stay in the set, switched off: nothing disappears from the list.
                const after = JSON.parse(run(root, ['rules', 'list', '.', '--format', 'json'], flags)) as { tailorable: unknown[] };
                expect(after.tailorable.length).toBe(before.tailorable.length);
            } finally {
                rmSync(root, { recursive: true, force: true });
            }
        }, 240_000);
    });
}

const sysmlToolkit = process.env.MEMO_TEST_COMPILER === 'sysml-toolkit' || Boolean(process.env.MEMO_SYSML_TOOLKIT_WASM);
if (clisBuilt && python && existsSync(example)) tailorStandard('SysIDE', ['--toolchain.compiler=syside', `--toolchain.syside.python=${python}`]);
if (clisBuilt && opensysml && existsSync(example)) {
    tailorStandard('OpenSysML', openSysMLFlags(opensysml));
}
if (clisBuilt && !python && !opensysml && sysmlToolkit && existsSync(example)) {
    tailorStandard('sysml-toolkit', ['--toolchain.compiler=sysml-toolkit']);
}
