import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { MemoElement, MemoRelationship } from '@memoarchitect/tools';
import type { QueryContext } from '../engine/index.js';
import { evaluateReplQuery, exportStaticRepl, startReplServer } from '../commands/repl.js';
import { renderStaticSiteHtml } from '../commands/site.js';

function makeFakeContext(): QueryContext {
    const elements: MemoElement[] = [
        { id: 'REQ-001', name: 'FlowRateAccuracy', kind: 'Requirement', layer: 'requirements', doc: 'Deliver within 2%.' } as MemoElement,
        { id: 'HAZ-001', name: 'OverInfusion', kind: 'Hazard', layer: 'risk', doc: 'Excessive infusion rate.' } as MemoElement,
        { id: 'COMP-001', name: 'FlowController', kind: 'LogicalComponent', layer: 'logical', doc: 'Regulates flow.' } as MemoElement,
    ];
    const relationships: MemoRelationship[] = [
        { id: 'REL-1', type: 'Mitigates', sourceId: 'REQ-001', targetId: 'HAZ-001' } as MemoRelationship,
        { id: 'REL-2', type: 'Satisfies', sourceId: 'COMP-001', targetId: 'REQ-001' } as MemoRelationship,
    ];
    const byId = new Map(elements.map(e => [e.id, e]));
    return {
        modelName: 'InfusionPumpSystem',
        allElements: () => elements,
        elementsByKind: kind => elements.filter(e => e.kind.toLowerCase() === kind.toLowerCase()),
        elementsByKinds: kinds => elements.filter(e => kinds.some(k => k.toLowerCase() === e.kind.toLowerCase())),
        elementsByLayer: layer => elements.filter(e => e.layer.toLowerCase() === layer.toLowerCase()),
        element: id => byId.get(id),
        elementName: id => byId.get(id)?.name ?? id,
        allRelationships: () => relationships,
        relationshipsByType: type => relationships.filter(r => r.type.toLowerCase() === type.toLowerCase()),
        related: (id, relType, dir) => relationships.filter(r =>
            r.type.toLowerCase() === relType.toLowerCase()
            && (dir === 'outgoing' ? r.sourceId === id : r.targetId === id),
        ),
        outgoing: id => relationships.filter(r => r.sourceId === id),
        incoming: id => relationships.filter(r => r.targetId === id),
        violationsFor: () => [],
        violationsBySeverity: () => [],
        unmitigatedCount: () => 0,
        untracedRequirements: () => [],
        errorCount: () => 0,
        warningCount: () => 0,
        totalElements: () => elements.length,
        totalRelationships: () => relationships.length,
        layerCount: () => 3,
        overallCompleteness: () => 100,
        layerSummary: () => [
            { id: 'requirements', label: 'Requirements', count: 1, completeness: 100, color: '#4338ca' },
            { id: 'risk', label: 'Risk', count: 1, completeness: 100, color: '#dc2626' },
            { id: 'logical', label: 'Logical', count: 1, completeness: 100, color: '#1d4ed8' },
        ],
        traceChain: id => (id === 'REQ-001'
            ? [{ depth: 1, direction: 'downstream' as const, relationship: relationships[0], element: elements[1] }]
            : []),
    };
}

describe('evaluateReplQuery', () => {
    it('evaluates slash commands (/summary, /kinds, /find, /show, /trace)', () => {
        const ctx = makeFakeContext();

        const summary = evaluateReplQuery('/summary', ctx);
        expect(summary.ok).toBe(true);
        expect(summary.mode).toBe('command');
        expect((summary.data as { elements: number }).elements).toBe(3);

        const kinds = evaluateReplQuery('/kinds', ctx);
        expect(kinds.ok).toBe(true);
        expect(kinds.data).toHaveLength(3);

        const found = evaluateReplQuery('/find OverInfusion', ctx);
        expect(found.ok).toBe(true);
        expect((found.data as Array<{ id: string }>)[0].id).toBe('HAZ-001');

        const shown = evaluateReplQuery('/show REQ-001', ctx);
        expect(shown.ok).toBe(true);
        expect((shown.data as { outgoing: unknown[] }).outgoing).toHaveLength(1);

        const traced = evaluateReplQuery('/trace REQ-001 downstream', ctx);
        expect(traced.ok).toBe(true);
        expect((traced.data as Array<{ id: string }>)[0].id).toBe('HAZ-001');

        const unknown = evaluateReplQuery('/nope', ctx);
        expect(unknown.ok).toBe(false);
    });

    it('evaluates MEMO Query DSL and sandboxed JS expressions', () => {
        const ctx = makeFakeContext();

        const dsl = evaluateReplQuery('kind: Hazard', ctx);
        expect(dsl.ok).toBe(true);
        expect(dsl.mode).toBe('memo-query');
        expect((dsl.data as Array<{ id: string }>)[0].id).toBe('HAZ-001');

        const js = evaluateReplQuery("byLayer('logical').map(e => e.name)", ctx);
        expect(js.ok).toBe(true);
        expect(js.mode).toBe('js');
        expect(js.data).toEqual(['FlowController']);
    });
});

describe('REPL HTTP server', () => {
    it('serves UI, enforces CSRF token, evaluates queries, and reloads', async () => {
        let loads = 0;
        const started = await startReplServer({
            port: 0,
            loadContext: async () => { loads++; return makeFakeContext(); },
        });
        try {
            const page = await fetch(started.url);
            expect(page.status).toBe(200);
            expect(await page.text()).toContain('MEMO SysML');

            const info = await fetch(`${started.url}/api/info`).then(r => r.json()) as { elements: number };
            expect(info.elements).toBe(3);

            const denied = await fetch(`${started.url}/api/eval`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ input: '/summary' }),
            });
            expect(denied.status).toBe(403);

            const evalRes = await fetch(`${started.url}/api/eval`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-Repl-Token': started.token },
                body: JSON.stringify({ input: 'elements.length' }),
            }).then(r => r.json()) as { ok: boolean; data: number };
            expect(evalRes.ok).toBe(true);
            expect(evalRes.data).toBe(3);

            const reloadRes = await fetch(`${started.url}/api/reload`, {
                method: 'POST',
                headers: { 'X-Repl-Token': started.token },
            });
            expect(reloadRes.status).toBe(200);
            expect(loads).toBe(2);
        } finally {
            await started.close();
        }
    });
});

describe('static REPL export and site dashboard renderer', () => {
    it('exports a self-contained static REPL HTML with embedded model data', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'memo-static-repl-'));
        try {
            const res = await exportStaticRepl({
                outputDir: dir,
                loadContext: async () => makeFakeContext(),
            });
            expect(res.elements).toBe(3);
            expect(res.relationships).toBe(2);
            expect(existsSync(res.outputPath)).toBe(true);
            const html = readFileSync(res.outputPath, 'utf-8');
            expect(html).toContain('window.__MEMO_REPL_DATA__=');
            expect(html).toContain('InfusionPumpSystem');
            expect(html).toContain('Static snapshot');
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    it('renders single-model and multi-model static MEMO site dashboards', () => {
        const single = renderStaticSiteHtml({
            title: 'InfusionPumpSystem',
            subtitle: 'Reference model',
            version: '0.26.4',
            models: [{
                slug: 'pump',
                name: 'InfusionPumpSystem',
                description: 'Reference pump',
                elements: 10,
                relationships: 12,
                errors: 0,
                warnings: 1,
                overallCompleteness: 95,
                architectHref: 'architect/',
                viewerHref: 'viewer/',
                replHref: 'repl/',
            }],
        });
        expect(single).toContain('href="architect/"');
        expect(single).toContain('href="viewer/"');
        expect(single).toContain('href="repl/"');

        const multi = renderStaticSiteHtml({
            title: 'MEMO Built-in Examples',
            subtitle: 'All bundled examples',
            version: '0.26.4',
            models: [
                { slug: 'ex-a', name: 'Example A', description: 'A', elements: 4, relationships: 2, errors: 0, warnings: 0, overallCompleteness: 100, architectHref: 'models/ex-a/architect/', viewerHref: 'viewer/', replHref: 'models/ex-a/repl/' },
                { slug: 'ex-b', name: 'Example B', description: 'B', elements: 6, relationships: 3, errors: 0, warnings: 0, overallCompleteness: 100, architectHref: 'models/ex-b/architect/', viewerHref: 'viewer/', replHref: 'models/ex-b/repl/' },
            ],
        });
        expect(multi).toContain('models/ex-a/architect/');
        expect(multi).toContain('models/ex-b/repl/');
        expect(multi).toContain('Models (2)');
    });
});
