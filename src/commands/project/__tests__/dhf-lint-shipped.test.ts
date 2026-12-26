import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { dhfLintCommand } from '../dhf-lint.js';
import {
    createQueryContext, executeQuery, lintTemplates, loadTemplate, parseMemoQuery, processMemoQueryBlocks, renderQueryResult, templateVocabulary, type MemoQuerySpec,
} from '../../../engine/index.js';
import { loadStandardsLibrary } from '@memoarchitect/tools';
import { compilerConfigured, examplesPresent, withExample } from '@memoarchitect/tools/testing';

// ─── The shipped DHF templates agree with the ontology they query ────────────
//
// A template that names a kind the ontology does not declare renders an empty table, which reads like a clean
// audit. `memo-architect dhf lint` finds that, but nothing ran it: `UserTask` and `TaskStep` (merged into
// `OperativeAction`) and the abstract `Interface` went unnoticed.
// ─────────────────────────────────────────────────────────────────────────────

describe.runIf(compilerConfigured && examplesPresent)('the shipped DHF templates against the ontology', () => {
    it('name only kinds the ontology declares, and none that is abstract', async () => {
        await withExample({}, project => {
            const registry = project.registries!.kindRegistry!;
            const vocabulary = templateVocabulary(project.api);
            expect([...vocabulary.disciplines]).toContain('disciplineCybersecurity');
            expect([...vocabulary.documentKinds]).toContain('threatModel');
            const report = lintTemplates({
                standards: loadStandardsLibrary(),
                vocabulary,
                kindRegistry: registry, relationshipRegistry: project.registries!.relationshipRegistry ?? undefined,
                knownLayers: new Set(registry.entries().map(e => e.layer).filter((l): l is string => Boolean(l) && l !== 'unknown')),
            });
            expect(report.ontologyAware).toBe(true);
            expect(report.findings.map(f => `${f.template}: ${f.rule}: ${f.message}`)).toEqual([]);
        });
    }, 300_000);
});

describe.runIf(compilerConfigured && examplesPresent)('a query over the compiled model', () => {
    it('reads the ports of every type through MemoPort, once each, and the element a reference names', async () => {
        const model = `package lint_rows {
    private import memo::*;
    port def DockPort :> Usb2Port;
    part sideA : IsolationBoundary { @MemoIdentity { :>> providedId = "X-IB-1"; :>> label = "Side A"; } }
    part controller : LogicalComponent {
        @MemoIdentity { :>> providedId = "X-LC-1"; :>> label = "Controller"; }
        ref :>> safetyPartition = sideA;
    }
    part board : HardwareComponent {
        @MemoIdentity { :>> providedId = "X-HC-1"; :>> label = "Board"; }
        port link : Usb2Port { @MemoIdentity { :>> providedId = "X-P-1"; :>> label = "Link"; } }
        port supply : DcSupplyPort { @MemoIdentity { :>> providedId = "X-P-2"; :>> label = "Supply"; } }
        port dock : DockPort { @MemoIdentity { :>> providedId = "X-P-4"; :>> label = "Dock"; } }
    }
    part task : SoftwareComponent {
        @MemoIdentity { :>> providedId = "X-SC-1"; :>> label = "Task"; }
        port feed : SoftwareDataPort { @MemoIdentity { :>> providedId = "X-P-3"; :>> label = "Feed"; } }
    }
}`;
        await withExample({ 'model/catalog/lint_rows.sysml': model }, project => {
            const ctx = createQueryContext(project.model, { violations: [] } as never, {} as never, {} as never, undefined, undefined, project.registries!.kindRegistry!);
            const mine = ['Link', 'Supply', 'Feed', 'Dock'];
            const ports = (spec: MemoQuerySpec) => executeQuery(spec, ctx).map(row => (row as { name: string }).name).filter(name => mine.includes(name)).sort();
            expect(ports({ kind: ['MemoPort', 'Usb2Port'] })).toEqual(['Dock', 'Feed', 'Link', 'Supply']);
            // A kind reads the kinds that specialize it, the project's own `DockPort` included, in each way of asking.
            const physical = ['Dock', 'Link', 'Supply'];
            expect(ports({ kind: 'PhysicalPort' })).toEqual(physical);
            expect(ports({ where: 'kind is PhysicalPort' })).toEqual(physical);
            const graph = processMemoQueryBlocks('```memo-query\nquery: MATCH (p:PhysicalPort) RETURN p.name AS Name\n```', ctx);
            expect(mine.filter(name => graph.includes(`| ${name} |`)).sort()).toEqual(physical);
            // `except:` leaves out a kind and the project's kinds under it.
            expect(ports({ kind: 'PhysicalPort', except: 'Usb2Port' })).toEqual(['Supply']);
            expect(ports({ where: 'kind is PhysicalPort', except: ['Usb2Port', 'PowerPort'] })).toEqual([]);
            const boundary = loadTemplate('iec-62366/task-analysis')!.body.split('Operator-Facing Boundary Elements')[1].match(/```memo-query\n([\s\S]*?)```/)![1];
            expect(ports(parseMemoQuery(boundary)!)).toEqual(physical);
            const spec = { kind: 'LogicalComponent', columns: ['name', 'safetyPartition'], display: 'table' } as never;
            expect(renderQueryResult(spec, executeQuery(spec, ctx), ctx)).toMatch(/Controller.*\| sideA \|/);
        });
    }, 300_000);
});

describe('dhf lint in a directory that is not a project', () => {
    it('checks structure only and says so, instead of calling every kind unknown', async () => {
        const empty = realpathSync(mkdtempSync(join(tmpdir(), 'memo-lint-')));
        const original = process.cwd();
        const lines: string[] = [];
        const log = vi.spyOn(console, 'log').mockImplementation((...args) => { lines.push(args.join(' ')); });
        try {
            process.chdir(empty);
            await dhfLintCommand({ json: true });
        } finally {
            process.chdir(original);
            log.mockRestore();
            rmSync(empty, { recursive: true, force: true });
            process.exitCode = undefined;
        }
        const report = JSON.parse(lines.join('\n'));
        expect(report.ontologyAware).toBe(false);
        expect(report.findings.filter((f: { rule: string }) => f.rule === 'unknown-kind')).toEqual([]);
    });
});
