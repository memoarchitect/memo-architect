import { describe, it, expect } from 'vitest';
import type { InterfaceParts } from '@memoarchitect/tools/browser';
import { GROUP_OVER, defaultLayer, keysToReveal, pathOf, pickerTree, searchParts, type PickerNode } from '../interface-picker';
import type { WorkspaceNode } from '../workspace-scope';

const part = (id: string, layer: string, extra: Partial<InterfaceParts['parts'][string]> = {}) =>
    ({ id, name: id, kind: 'Part', layer, children: [], families: ['PhysicalPort'], ports: 1, systems: [], ...extra, portTypes: extra.portTypes ?? extra.families ?? ['PhysicalPort'] });

/** A system of systems over two systems; logical parts in them; implementation parts no system holds. */
const index: InterfaceParts = {
    parts: {
        sos: part('sos', 'logical', { children: ['gen', 'pump'], systems: ['SoS'] }),
        gen: part('gen', 'logical', { parent: 'sos', children: ['rf'], systems: ['SoS', 'Gen'] }),
        rf: part('rf', 'logical', { parent: 'gen', systems: ['SoS', 'Gen'], families: ['LogicalPort'] }),
        pump: part('pump', 'logical', { parent: 'sos', systems: ['SoS', 'Pump'] }),
        box: part('box', 'implementation', { children: ['board'], families: ['PhysicalPort', 'SoftwarePort'] }),
        board: part('board', 'implementation', { parent: 'box' }),
        node: part('node', 'implementation', { families: ['SoftwarePort'] }),
    },
    layers: [{ layer: 'logical', roots: ['sos'] }, { layer: 'implementation', roots: ['box', 'node'] }],
    families: [], portTypes: [],
};
const workspaces: WorkspaceNode[] = [{
    root: 'SoS', name: 'System of systems', scope: 'sos', children: [
        { root: 'Gen', name: 'Generator', scope: 'system', children: [] },
        { root: 'Pump', name: 'Pump', scope: 'system', children: [] },
    ],
}];

const outline = (nodes: readonly PickerNode[], depth = 0): string[] => nodes.flatMap(node => [
    `${'  '.repeat(depth)}${node.type === 'part' ? node.id : node.type === 'system' ? `[${node.label}]` : node.type === 'package' ? `{${node.label}}` : node.type === 'kind' ? `<${node.kind}>` : '[unlinked]'}`,
    ...outline(node.children, depth + 1),
]);

describe('the part picker tree', () => {
    it('lists each part under the narrowest system that holds it, nested as the model nests it', () => {
        expect(outline(pickerTree(index, workspaces, { layer: 'logical' }))).toEqual([
            '[System of systems]',
            '  [Generator]',
            '    <Part>',
            '      gen',
            '        rf',
            '  [Pump]',
            '    <Part>',
            '      pump',
            '  <Part>',
            '    sos',
        ]);
    });
    it('puts the parts no system holds under one group, and drops systems with nothing in the layer', () => {
        expect(outline(pickerTree(index, workspaces, { layer: 'implementation' }))).toEqual(['[unlinked]', '  <Part>', '    box', '      board', '    node']);
    });
    it('keeps only parts holding a port of the family asked for', () => {
        expect(outline(pickerTree(index, workspaces, { layer: 'implementation', types: ['SoftwarePort'] }))).toEqual(['[unlinked]', '  <Part>', '    box', '    node']);
        expect(pickerTree(index, workspaces, { layer: 'logical', types: ['SoftwarePort'] })).toEqual([]);
    });
    it('finds a part by name in the layer, with the parts above it', () => {
        expect(searchParts(index, { layer: 'logical' }, 'RF')).toEqual({ hits: [{ id: 'rf', path: ['sos', 'gen'] }], total: 1 });
        expect(pathOf(index, 'board')).toEqual(['box']);
    });
    it('ranks names that start with the search first, matches a short id, and says how many it left out', () => {
        const many: InterfaceParts = {
            parts: {
                cable: part('Generator cable', 'logical'),
                gen: part('RF Generator', 'logical', { code: 'SYS-7' }),
                genie: part('Generator', 'logical'),
            },
            layers: [], families: [], portTypes: [],
        };
        expect(searchParts(many, { layer: 'logical' }, 'generator').hits.map(h => h.id)).toEqual(['Generator', 'Generator cable', 'RF Generator']);
        expect(searchParts(many, { layer: 'logical' }, 'sys-7').hits.map(h => h.id)).toEqual(['RF Generator']);
        expect(searchParts(many, { layer: 'logical' }, 'rf gen').hits.map(h => h.id)).toEqual(['RF Generator']);
        expect(searchParts(many, { layer: 'logical' }, 'gen', 1)).toMatchObject({ total: 3, hits: [{ id: 'Generator' }] });
    });
    it('groups a level too long to read by the package each part is declared in, and leaves a short one alone', () => {
        const parts = Object.fromEntries(Array.from({ length: GROUP_OVER + 2 }, (_, n) => {
            const id = `p${String(n).padStart(2, '0')}`;
            return [id, part(id, 'implementation', { package: n % 2 ? 'model::cables' : 'model::boards' })];
        }));
        const tree = pickerTree({ parts, layers: [], families: [], portTypes: [] }, [], { layer: 'implementation' });
        const groups = tree[0].children[0].children;
        expect(groups.map(g => g.type === 'package' && g.label)).toEqual(['boards', 'cables']);
        expect(groups.map(g => g.count)).toEqual([21, 21]);
        expect(outline(pickerTree(index, workspaces, { layer: 'implementation' }))).not.toContain('{');
    });
    it('files a system\'s top-level parts by type, in the ontology\'s order, and leaves what a part decomposes into as is', () => {
        const typed: InterfaceParts = {
            parts: {
                cable: part('cable', 'implementation', { kind: 'Cable' }),
                board: part('board', 'implementation', { kind: 'Board', children: ['chip'] }),
                chip: part('chip', 'implementation', { kind: 'Chip', parent: 'board' }),
                odd: part('odd', 'implementation', { kind: 'ProjectThing' }),
            },
            layers: [], families: [], portTypes: [],
        };
        expect(outline(pickerTree(typed, [], { layer: 'implementation' }, ['Board', 'Cable', 'Chip']))).toEqual([
            '[unlinked]', '  <Board>', '    board', '      chip', '  <Cable>', '    cable', '  <ProjectThing>', '    odd',
        ]);
    });
    it('opens on the chosen part\'s layer, else the fullest, and reveals the way to a part', () => {
        expect(defaultLayer(index, 'board')).toBe('implementation');
        expect(defaultLayer(index)).toBe('logical');
        const tree = pickerTree(index, workspaces, { layer: 'logical' });
        expect([...keysToReveal(tree, { part: 'rf' })]).toEqual(['SoS', 'SoS/Gen', 'SoS/Gen/kind:Part', 'SoS/Gen/gen']);
    });
});
