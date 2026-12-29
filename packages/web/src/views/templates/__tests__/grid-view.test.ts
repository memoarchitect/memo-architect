// ─── Grid template tests (KK-7 data preparation) ────────────────────────────

import { describe, it, expect } from 'vitest';
import type { MemoElement, MemoRelationship } from '@engine/browser';
import { buildGridTable, buildGridMatrix, sortSection, pickColumns } from '../grid-view';

function el(id: string, overrides: Partial<MemoElement> = {}): MemoElement {
    return {
        id,
        name: id,
        kind: 'FailureMode',
        construct: 'part',
        layer: 'analysis',
        file: 'test.sysml',
        attributes: {},
        ...overrides,
    };
}

function rel(type: string, sourceId: string, targetId: string): MemoRelationship {
    return {
        id: `r-${type}-${sourceId}-${targetId}`,
        type, sourceId, targetId,
        sourceEnd: '', targetEnd: '', file: 'test.sysml',
    };
}

const fm = (id: string, rpn: number, crit: string) => el(id, {
    attributes: {
        severityRating: '10', rpn: String(rpn),
        criticality: `CriticalityKind::${crit}`,
        description: 'long prose that must not become a column',
    },
});

describe('buildGridTable', () => {
    it('groups rows into per-kind sections, dominant kind first', () => {
        const sections = buildGridTable([
            fm('fm1', 60, 'catastrophic'),
            fm('fm2', 120, 'high'),
            el('ws', { kind: 'FMEAWorksheet', attributes: { scope: 'GPCA' } }),
        ]);
        expect(sections.map(s => s.kind)).toEqual(['FailureMode', 'FMEAWorksheet']);
        expect(sections[0].rows).toHaveLength(2);
    });

    it('shows the value itself where a row takes it from another element', () => {
        const item = el('item', { attributes: { use: 'UseKind::codeImport' } });
        const version = el('version', { attributes: { use: 'item.use', other: 'gone.use', open: 'item.safety' } });
        const [section] = buildGridTable([version], {
            relationships: [], element: () => undefined, named: name => (name === 'item' ? item : undefined),
        });
        expect(section.rows[0].values[section.columns.indexOf('use')]).toBe('codeImport');
        expect(section.rows[0].values[section.columns.indexOf('other')]).toBe('gone.use');
        expect(section.rows[0].values[section.columns.indexOf('open')]).toBeUndefined();
    });

    it('derives columns from attributes, skipping prose, and unqualifies enums', () => {
        const sections = buildGridTable([fm('fm1', 60, 'catastrophic')]);
        const s = sections[0];
        expect(s.columns).toContain('rpn');
        expect(s.columns).toContain('criticality');
        expect(s.columns).not.toContain('description');
        const critIdx = s.columns.indexOf('criticality');
        expect(s.rows[0].values[critIdx]).toBe('catastrophic');
    });

    it('marks numeric columns for numeric-aware sorting', () => {
        const s = buildGridTable([fm('a', 60, 'x'), fm('b', 112, 'y')])[0];
        const rpnIdx = s.columns.indexOf('rpn');
        const critIdx = s.columns.indexOf('criticality');
        expect(s.numeric[rpnIdx]).toBe(true);
        expect(s.numeric[critIdx]).toBe(false);
        // 112 > 60 numerically but '112' < '60' lexically — numeric wins
        const sorted = sortSection(s, rpnIdx, 'desc');
        expect(sorted.map(r => r.element.id)).toEqual(['b', 'a']);
    });

    it('sorts by element name for column -1 and sinks empty cells', () => {
        const s = buildGridTable([
            el('b', { attributes: { rpn: '5' } }),
            el('a', { attributes: {} }),
        ])[0];
        expect(sortSection(s, -1, 'asc').map(r => r.element.id)).toEqual(['a', 'b']);
        const rpnIdx = s.columns.indexOf('rpn');
        expect(sortSection(s, rpnIdx, 'asc').map(r => r.element.id)).toEqual(['b', 'a']);
    });
});

describe('relationship columns', () => {
    const elements = [el('v1', { kind: 'Version' }), el('v2', { kind: 'Version' }), el('lib', { kind: 'Library' }), el('r1', { kind: 'Release' }), el('p', { kind: 'Project' })];
    const relationships = [rel('releaseOf', 'v1', 'lib'), rel('releaseOf', 'v2', 'lib'), rel('contains', 'r1', 'v1'), rel('contains', 'p', 'r1')];
    const relations = (declared?: string[]) => ({ relationships, declared, element: (id: string) => elements.find(e => e.id === id) });

    it('adds one per declared relationship and direction, naming elements outside the view', () => {
        const [versions] = buildGridTable(elements.slice(0, 2), relations(['ReleaseOf', 'contains']));
        expect(versions.related).toEqual([{ type: 'releaseOf', direction: 'out', kind: undefined }, { type: 'contains', direction: 'in', kind: 'Release' }]);
        expect(versions.rows.map(r => r.values)).toEqual([['lib', 'r1'], ['lib', undefined]]);
        const [library] = buildGridTable([elements[2]], relations(['releaseOf', 'contains']));
        expect(library.related).toEqual([{ type: 'releaseOf', direction: 'in', kind: 'Version' }]);
        expect(library.rows[0].values).toEqual(['v1, v2']);
    });

    it('nests what a row is composed of, names a release by its revision there, and keeps the order by name', () => {
        const rows = [el('zlib', { kind: 'Library', attributes: { supplier: 'z', libraryName: 'z' } }), el('lib', { kind: 'Library' }), el('lib.b', { kind: 'Library' }), el('lib.a', { kind: 'Library' }), el('v1', { kind: 'Version', attributes: { revision: '1.10' } })];
        const links = [rel('composes', 'lib', 'lib.b'), rel('composes', 'lib', 'lib.a'), rel('releaseOf', 'v1', 'lib')];
        const [table] = buildGridTable(rows.slice(0, 4), { relationships: links, declared: ['Composes', 'ReleaseOf'], element: id => rows.find(e => e.id === id) });
        expect(table.columns).toEqual(['libraryName', 'supplier']);
        expect(table.related.map(c => c.type)).toEqual(['releaseOf']);
        expect(sortSection(table, -1, 'desc').map(r => [r.element.id, r.depth])).toEqual([['zlib', 0], ['lib', 0], ['lib.b', 1], ['lib.a', 1]]);
        expect(table.rows[1].values[2]).toBe('1.10');
    });

    it('keeps a row under the one that holds it when a project gave that one its own kind, and leaves the kind out', () => {
        const rows = [el('ProjectLibrary', { kind: 'Library', isDefinition: true }), el('lib', { kind: 'ProjectLibrary' }), el('lib.a', { kind: 'Library' })];
        const tables = buildGridTable(rows, { relationships: [rel('composes', 'lib', 'lib.a')], declared: ['Composes'], element: id => rows.find(e => e.id === id) });
        expect(tables.map(s => [s.kind, s.rows.map(r => [r.element.id, r.depth])])).toEqual([['ProjectLibrary', [['lib', 0], ['lib.a', 1]]]]);
    });

    it('adds none when the view declares no relationship', () => {
        expect(buildGridTable(elements, relations())[0].related).toEqual([]);
    });
});

describe('pickColumns', () => {
    it('caps at 7 frequency-ranked columns', () => {
        const attrs: Record<string, string> = {};
        for (let i = 0; i < 12; i++) attrs[`a${i}`] = 'v';
        expect(pickColumns([el('x', { attributes: attrs })])).toHaveLength(7);
    });
});

describe('buildGridMatrix', () => {
    const fn = el('fn1', { kind: 'LogicalFunction' });
    const sw = el('sw1', { kind: 'SoftwareComponent' });
    const hw = el('hw1', { kind: 'HardwareAssembly' });

    it('builds rows from sources and columns from targets', () => {
        const m = buildGridMatrix(
            [fn, sw, hw],
            [rel('allocatedTo', 'fn1', 'sw1'), rel('allocatedTo', 'fn1', 'hw1')],
        );
        expect(m).toBeDefined();
        expect(m!.rows.map(r => r.id)).toEqual(['fn1']);
        expect(m!.cols.map(c => c.id).sort()).toEqual(['hw1', 'sw1']);
        expect(m!.cells.get('fn1|sw1')).toEqual(['allocatedTo']);
        expect(m!.relTypes).toEqual(['allocatedTo']);
    });

    it('honors declared relationship types and drops external edges', () => {
        const m = buildGridMatrix(
            [fn, sw],
            [
                rel('allocatedTo', 'fn1', 'sw1'),
                rel('traceTo', 'fn1', 'sw1'),
                rel('allocatedTo', 'fn1', 'external'),
            ],
            ['AllocatedTo'],
        );
        expect(m!.cells.get('fn1|sw1')).toEqual(['allocatedTo']);
        expect(m!.relTypes).toEqual(['allocatedTo']);
    });

    it('returns undefined when nothing qualifies', () => {
        expect(buildGridMatrix([fn], [rel('allocatedTo', 'x', 'y')])).toBeUndefined();
    });
});
