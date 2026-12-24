import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { updateViewExpose, writeViewDeclaration } from '../server/view-writer.js';
import type { OutlineSource } from '../authoring/outline-source.js';

// A view that needs a file of its own is written in one piece. Writing the package first and the view into it
// after cost a compile to outline the half-written file and a second rebuild for every client watching.

const roots: string[] = [];
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });

function project() {
    const root = mkdtempSync(join(tmpdir(), 'view-writer-'));
    roots.push(root);
    mkdirSync(join(root, 'model/views'), { recursive: true });
    writeFileSync(join(root, 'model/views/overview.sysml'), [
        'package plant_views_overview {',
        '    private import memo::*;',
        '    view overview : MemoDiagramView;',
        '}',
        '',
    ].join('\n'));
    const model = {
        elements: {
            'plant_views_overview::overview': {
                id: 'plant_views_overview::overview', name: 'overview', kind: 'View',
                file: 'model/views/overview.sysml', package: 'plant_views_overview', attributes: {},
            },
        },
        diagrams: [{
            id: 'overview', name: 'Overview', diagramType: 'bdd', viewKind: 'general', viewpointId: '__model', auto: false,
            sourceFile: 'model/views/overview.sysml', elementId: 'plant_views_overview::overview',
        }],
        packages: [],
    } as any;
    return { root, model };
}

function countingOutlines() {
    const calls = { outline: 0, verify: 0 };
    const outlines: OutlineSource = {
        async outline() { calls.outline++; throw new Error('a new file needs no outline'); },
        async verify() { calls.verify++; return undefined; },
    };
    return { calls, outlines };
}

describe('declaring a view in a new file', () => {
    it('writes the package, its imports and the view at once, with one compile', async () => {
        const { root, model } = project();
        const { calls, outlines } = countingOutlines();
        const result = await writeViewDeclaration(root, model, {
            name: 'Needs to requirements', diagramType: 'alloc', viewKind: 'grid', viewpointId: '__unassigned',
            viewDefinition: 'MemoTraceabilityMatrixView', matrix: { rowAxis: { query: 'kind: Need' } },
        } as any, outlines);

        expect(result).toMatchObject({ success: true, created: true, qualifiedName: 'plant_views_needs_to_requirements::needsToRequirements' });
        expect(calls).toEqual({ outline: 0, verify: 1 });
        const text = readFileSync(join(root, (result as any).filePath), 'utf8');
        expect(text).toContain('package plant_views_needs_to_requirements {\n    private import memo::*;\n    view needsToRequirements : MemoTraceabilityMatrixView {');
        expect(text).toContain('        attribute :>> query = "kind: Need";');
        expect(text.trimEnd().endsWith('    }\n}')).toBe(true);
    });

    it('anchors the first view to a selected project element and declares a palette from the method', async () => {
        const { root, model } = project();
        model.diagrams = [];
        mkdirSync(join(root, 'model/catalog'), { recursive: true });
        writeFileSync(join(root, 'model/catalog/system.sysml'), 'package plant { private import memo::*; part def SystemA; }');
        model.elements['plant::SystemA'] = { id: 'plant::SystemA', name: 'System A', kind: 'System', package: 'plant', file: 'model/catalog/system.sysml', attributes: {} };
        const { calls, outlines } = countingOutlines();
        const result = await writeViewDeclaration(root, model, {
            name: 'System A architecture', diagramType: 'bdd', viewKind: 'general',
            viewpointId: 'memo_viewpoints_catalog::vpLogicalArchitecture', elementIds: ['plant::SystemA'], elementKinds: ['LogicalComponent', 'LogicalPort'], properties: { autoPopulate: 'false' },
        }, outlines);
        expect(result).toMatchObject({ success: true, created: true });
        expect(calls).toEqual({ outline: 0, verify: 1 });
        const text = readFileSync(join(root, result.filePath!), 'utf8');
        expect(text).toContain('private import memo_viewpoints_definitions::*;');
        expect(text).toContain('expose plant::SystemA;');
        expect(text).toContain('attribute :>> autoPopulate = false;');
        expect(text).not.toContain('expose plant::*;');
        expect(text).toContain('ref :>> viewpointDefinition = memo_viewpoints_catalog::vpLogicalArchitecture;');
        expect(text).toContain('includeElementKinds = ("LogicalComponent", "LogicalPort")');
        expect(text).not.toContain('providedId');
    });

    it('leaves a view declared inside another as it is, and what it shows to it', async () => {
        const { root, model } = project();
        const file = 'model/views/outer.sysml', viewId = 'plant_views::outer';
        const inner = '        view detail : MemoDiagramView {\n            expose plant::selected;\n        }\n';
        writeFileSync(join(root, file), `package plant_views {\n    view outer : MemoDiagramView {\n        expose plant::host;\n${inner}    }\n}\n`);
        model.elements[viewId] = { id: viewId, file, package: 'plant_views', attributes: { autoPopulate: 'false' } };
        for (const name of ['host', 'selected', 'third']) model.elements[`plant::${name}`] = { id: `plant::${name}`, name, kind: 'LogicalComponent', package: 'plant', attributes: {} };
        const outlines: OutlineSource = {
            async outline(at, text) {
                const span = (from: string, to: string) => ({ start: text.indexOf(from), end: text.indexOf(to, text.indexOf(from)) + to.length, fields: [], role: 'declaration' as const, metaclass: 'ViewUsage' });
                return { file: at, text, roots: [{ key: viewId, ...span('view outer', '\n    }'), members: [{ key: `${viewId}::detail`, ...span('view detail', '\n        }'), members: [] }] }] };
            },
            async verify() { return undefined; },
        };
        const diagram = { id: 'outer', elementId: viewId, elementIds: ['plant::host', 'plant::selected'], containedElementIds: ['plant::selected'] } as any;
        expect((await updateViewExpose(root, model, diagram, ['plant::host', 'plant::selected', 'plant::third'], outlines)).success).toBe(true);
        const written = readFileSync(join(root, file), 'utf8');
        expect(written).toContain(inner);
        expect(written.match(/expose plant::\w+/g)).toEqual(['expose plant::host', 'expose plant::third', 'expose plant::selected']);
        expect(await updateViewExpose(root, model, diagram, ['plant::host'], outlines))
            .toEqual({ success: false, reason: '"selected" is shown by a view inside this one; change that view' });
    });

    it('keeps manual membership exact when adding and removing elements', async () => {
        const { root, model } = project();
        const file = 'model/views/manual.sysml';
        const viewId = 'plant_views::manual';
        writeFileSync(join(root, file), 'package plant_views {\n    view manual : MemoDiagramView {\n        expose plant::host;\n        attribute :>> autoPopulate = false;\n    }\n}\n');
        model.elements[viewId] = { id: viewId, file, package: 'plant_views', attributes: { autoPopulate: 'false' } };
        for (const name of ['host', 'selected', 'unrelated']) model.elements[`plant::${name}`] = { id: `plant::${name}`, name, kind: 'LogicalComponent', package: 'plant', attributes: {} };
        const outlines: OutlineSource = {
            async outline(file, text) { return { file, text, roots: [{ key: viewId, metaclass: 'ViewUsage', role: 'declaration', start: text.indexOf('view manual'), end: text.indexOf('    }') + 5, members: [], fields: [] }] }; },
            async verify() { return undefined; },
        };
        const diagram = { id: 'manual', elementId: viewId } as any;
        expect((await updateViewExpose(root, model, diagram, ['plant::host', 'plant::selected'], outlines)).success).toBe(true);
        const selected = readFileSync(join(root, file), 'utf8');
        expect(selected).toContain('expose plant::selected;');
        expect(selected).not.toContain('plant::*');
        expect(selected).not.toContain('plant::unrelated');
        expect((await updateViewExpose(root, model, diagram, [], outlines)).success).toBe(true);
        expect(readFileSync(join(root, file), 'utf8')).not.toContain('expose ');
    });

    it('writes nothing when the compiler refuses the file', async () => {
        const { root, model } = project();
        const outlines: OutlineSource = {
            async outline() { throw new Error('unused'); },
            async verify() { throw new Error('no such definition'); },
        };
        const result = await writeViewDeclaration(root, model, {
            name: 'Refused', diagramType: 'alloc', viewKind: 'grid', viewpointId: '__unassigned',
            viewDefinition: 'MemoTraceabilityMatrixView', matrix: {},
        } as any, outlines);
        expect(result.success).toBe(false);
        expect(() => readFileSync(join(root, 'model/views/view_refused.sysml'), 'utf8')).toThrow();
    });
});

it('writes only a declared context boundary and its explicitly typed interactions', async () => {
    const { root, model } = project();
    const { outlines, calls } = countingOutlines();
    const draft = { name: 'Boundary', viewpointId: 'contextViewpoint', diagramType: 'context', elementIds: ['plant::unit'] };
    model.elements['plant::unit'] = { id: 'plant::unit', construct: 'part', package: 'plant', file: 'model/catalog/system.sysml' };
    model.elements['plant::user'] = { id: 'plant::user', construct: 'part', package: 'plant' };
    model.relationships = [{ type: 'interactsInContext', sourceId: 'plant::user', targetId: 'plant::unit', attributes: { contextSide: 'actor' } }];
    for (const invalid of [{ viewDefinition: 'MemoGeneralView' }, { diagramType: 'bdd' }, { relationshipTypes: ['Connection'] }, { elementIds: [] }]) {
        expect(await writeViewDeclaration(root, model, { ...draft, ...invalid }, outlines)).toMatchObject({ success: false });
    }
    expect(calls.verify).toBe(0);
    const written = await writeViewDeclaration(root, model, draft, outlines);
    expect(written).toMatchObject({ success: true });
    const source = readFileSync(join(root, written.filePath!), 'utf8');
    expect(source).toContain('view boundary : MemoContextView');
    expect(source).toContain('ref :>> subjectElement = plant::unit;');
    expect(source).toContain('expose plant::user;');
    expect(source).toContain('includeRelationshipKinds = ("InteractsInContext")');
    expect(source).not.toContain('diagramType =');
});
