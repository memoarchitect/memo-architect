// ─── Writing a rule of one's own, through the command line ──────────────────
//
// With a compiler configured (`MEMO_SYSIDE_PYTHON`; `OPENSYSML_BINARY`) a rule is
// written into a copy of temperature-alarm with `memo-architect new rule`,
// listed by `memo validate --rules`, and flags the hazard. The checks, the
// rendering and the clause lookup are MEMO Tools' and tested there.
// ─────────────────────────────────────────────────────────────────────────────

import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ARCHITECT_BIN, clisBuilt, MEMO_BIN } from './helpers/cli.js';
import { EXAMPLES, openSysMLFlags, openSysMLUnderTest } from '@memoarchitect/tools/testing';

const example = join(EXAMPLES, 'temperature-alarm');
const python = process.env.MEMO_SYSIDE_PYTHON;
const opensysml = openSysMLUnderTest;

function integration(name: string, flags: string[]): void {
    describe(`a rule written through ${name}`, () => {
        it('is previewed, written, listed with its clause, and flags the hazard', () => {
            const root = mkdtempSync(join(tmpdir(), 'memo-rule-writer-'));
            const run = (args: string[]): string => {
                const argv = args[0] === 'rules' && args[1] === 'list'
                    ? [MEMO_BIN, 'validate', '--rules', ...args.slice(2).filter(a => a !== '.').map(a => (a === '--domain' ? '--rules-domain' : a))]
                    : args[0] === 'new' ? [ARCHITECT_BIN, ...args] : [MEMO_BIN, ...args];
                return execFileSync(process.execPath, [...argv, ...flags], { cwd: root, encoding: 'utf8', env: process.env });
            };
            try {
                cpSync(example, root, { recursive: true, filter: source => !source.includes(`${example}/.memo`) });
                const file = 'model/catalog/temperature_alarm.sysml';
                const base = ['new', 'rule', '.', '--id', 'ORG-001', '--type', 'TwoControls', '--applies-to', 'Hazard',
                    '--predicate', 'mitigates->size() >= 2', '--rationale', 'Our SOP 4.1 wants two independent controls',
                    '--enforces', '14971 §7', '--file', file];
                const before = readFileSync(join(root, file), 'utf8');

                expect(run([...base, '--dry-run'])).toContain('would flag 1 of 1 Hazard');
                expect(readFileSync(join(root, file), 'utf8')).toBe(before);

                expect(run(base)).toContain('Wrote ORG-001');
                const listed = JSON.parse(run(['rules', 'list', '.', '--format', 'json', '--domain', 'organisation'])) as {
                    tailorable: { sourceRuleId: string; clauses: { label: string }[] }[];
                };
                expect(listed.tailorable.map(r => r.sourceRuleId)).toEqual(['ORG-001']);
                expect(listed.tailorable[0].clauses[0].label).toBe('ISO 14971:2019 §7');
                // The example carries other findings, so validate exits 1; its report is what is read.
                let report = '';
                try { report = run(['validate', '.']); } catch (error) { report = String((error as { stdout?: string }).stdout ?? ''); }
                expect(report).toContain('[ORG-001] Hazard/Undetected temperature deviation');

                // The same id again is refused and the file is left alone.
                const after = readFileSync(join(root, file), 'utf8');
                expect(() => run(base)).toThrow();
                expect(readFileSync(join(root, file), 'utf8')).toBe(after);
            } finally {
                rmSync(root, { recursive: true, force: true });
            }
        }, 240_000);
    });
}

const sysmlToolkit = process.env.MEMO_TEST_COMPILER === 'sysml-toolkit' || Boolean(process.env.MEMO_SYSML_TOOLKIT_WASM);
if (clisBuilt && python && existsSync(example)) integration('SysIDE', ['--toolchain.compiler=syside', `--toolchain.syside.python=${python}`]);
if (clisBuilt && opensysml && existsSync(example)) {
    integration('OpenSysML', openSysMLFlags(opensysml));
}
if (clisBuilt && !python && !opensysml && sysmlToolkit && existsSync(example)) {
    integration('sysml-toolkit', ['--toolchain.compiler=sysml-toolkit']);
}
