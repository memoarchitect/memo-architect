import { describe, expect, it } from 'vitest';
import type { MemoModelDTO } from '@engine/browser';
import { nestedParts, placedParts, placementRule, placements } from '../lib/part-map';

type Element = MemoModelDTO['elements'][string];
const kinds = [
    ['MemoPart'], ['LogicalComponent', 'MemoPart'], ['System', 'LogicalComponent'], ['PhysicalElement', 'MemoPart'], ['SoftwareElement', 'MemoPart'],
    ['SoftwareDeploymentUnit', 'MemoPart'], ['ProcessingNode', 'MemoPart'],
].map(([name, superType]) => ({ name, label: name, construct: 'part def', superType }));
const relation = (name: string, source: string, target: string) => ({ name, label: name, layer: '', nativeKeyword: 'allocate', sourceEnd: { name: 's', type: source }, targetEnd: { name: 't', type: target } });
const element = (id: string, kind: string, extra: object = {}) => ({ id, name: id.split('::').pop(), kind, construct: 'part', attributes: {}, ...extra }) as unknown as Element;
const link = (type: string, sourceId: string, targetId: string) => ({ id: `${type}:${sourceId}:${targetId}`, type, sourceId, targetId });

const elements = [
    element('Pump', 'System', { isDefinition: true }), element('pump', 'System'), element('Pump::control', 'LogicalComponent', { owner: 'Pump' }),
    element('Software', 'SoftwareElement', { isDefinition: true }), element('software', 'SoftwareElement'), element('Software::alarm', 'SoftwareElement', { owner: 'Software' }),
    element('board', 'PhysicalElement'), element('image', 'SoftwareDeploymentUnit'), element('cpu', 'ProcessingNode'), element('spare', 'ProcessingNode'),
    element('run', 'SystemFunction', { construct: 'action' }),
];
const model = {
    elements: Object.fromEntries(elements.map(item => [item.id, item])),
    relationships: [
        link('composes', 'Pump', 'Pump::control'), link('composes', 'Software', 'Software::alarm'),
        link('realizedBy', 'pump', 'software'), link('realizedBy', 'pump', 'board'), link('realizedBy', 'Pump::control', 'software'),
        link('allocatedTo', 'run', 'pump'), link('allocatedTo', 'run', 'Pump::control'),
        link('packagedIn', 'Software::alarm', 'image'), link('deployedOn', 'image', 'cpu'),
    ],
    registries: { kinds, relationships: [relation('packagedIn', 'SoftwareElement', 'SoftwareDeploymentUnit'), relation('deployedOn', 'SoftwareDeploymentUnit', 'ProcessingNode'), relation('hostedBy', 'MemoPart', 'MemoPart')] },
    workspaceMembership: { workspaces: [{ root: 'Pump' }], definitionOf: { pump: 'Pump', software: 'Software' }, membership: { 'Pump::control': ['Pump'] }, unassigned: [] },
} as unknown as MemoModelDTO;
const logicalLayer = { label: 'Logical', kinds: ['LogicalComponent'] };
const builtLayer = { label: 'Implementation', treeKinds: ['PhysicalElement', 'SoftwareElement'], kinds: ['PhysicalElement', 'SoftwareElement'] };
const placedBy = ['hostedBy', 'deployedOn', 'packagedIn']; const placedKinds = ['SoftwareDeploymentUnit', 'ProcessingNode'];

describe('the parts a layer page shows', () => {
    it('starts from a definition but links to its usage', () => {
        const logical = nestedParts(model, logicalLayer, 'Pump');
        expect(logical.parts.map(part => part.id)).toEqual(['Pump', 'Pump::control']);
        expect(logical.anchor('Pump')).toBe('pump');
        const given = placements(model, logical, ['allocatedTo'], id => model.elements[id]);
        expect(given.into.get('Pump::control')?.map(item => item.element.id)).toEqual(['run']);
        expect(given.at.get('run')?.map(item => item.element.id)).toEqual(['Pump', 'Pump::control']);
    });

    it('gives each hardware or software group its own tree, found by the usage a link names', () => {
        const built = nestedParts(model, builtLayer, 'Pump');
        expect(built.map.areas.map(area => area.id)).toEqual(['board', 'Software']);
        expect(built.nodeOf('software')).toBe('Software');
        expect(built.map.trail('Software::alarm')).toBe('Software');
    });

    it('shows what is put together from the outside in, and what nothing is linked to yet', () => {
        const placed = placedParts(model, { placedBy, kinds: placedKinds }, [logicalLayer, builtLayer], 'Pump');
        expect(placed.map.areas.map(area => area.id)).toEqual(['cpu', 'spare']);
        expect(placed.map.within('cpu').map(row => row.element.id)).toEqual(['cpu', 'image', 'Software::alarm']);
    });

    it('shows the board that contains a processing node via ContainsPart', () => {
        const withBoard: MemoModelDTO = {
            ...model,
            relationships: [
                ...model.relationships,
                { id: 'c1', type: 'containsPart', sourceId: 'board', targetId: 'cpu' },
            ],
        } as unknown as MemoModelDTO;
        const placed = placedParts(withBoard, { placedBy: ['deployedOn', 'packagedIn'], kinds: placedKinds }, [logicalLayer, builtLayer], 'Pump');
        expect(placed.map.areas.map(area => area.id)).toEqual(['board', 'spare']);
        expect(placed.map.within('board').map(row => row.element.id)).toEqual(['board', 'cpu', 'image', 'Software::alarm']);
    });

    it('takes the relation from the ends the ontology names, and a relation open to any part only where those stop', () => {
        const { gives, relationFor } = placementRule(model, placedBy, placedKinds, undefined);
        const between = (source: string, target: string) => relationFor(model.elements[source], model.elements[target])?.name;
        expect([between('Software::alarm', 'image'), between('image', 'cpu'), between('cpu', 'board')]).toEqual(['packagedIn', 'deployedOn', 'hostedBy']);
        // Legal by the open ends alone, but not what the chain means.
        expect([between('image', 'board'), between('Software::alarm', 'cpu'), between('board', 'cpu'), between('cpu', 'image')]).toEqual([undefined, undefined, undefined, undefined]);
        expect(['SoftwareElement', 'SoftwareDeploymentUnit', 'ProcessingNode', 'PhysicalElement'].map(gives)).toEqual([true, true, true, false]);
    });
});
