import { describe, expect, it } from 'vitest';
import type { MemoElement, MemoModelDTO, ValidationResult } from '@memoarchitect/tools/browser';
import { layerOpenItems, layerTree, layerTrees, openItemKinds, placementForest, placementTarget, type PlacementNode } from '../layer-read-view';
import { shownBoxOf, summarizeConnectors } from '../../views/templates/interconnection-view';

const kinds = [
    { name: 'MemoPart', label: 'Part', layer: 'core', construct: 'part def' },
    { name: 'LogicalComponent', label: 'Logical component', layer: 'logical', construct: 'part def', superType: 'MemoPart' },
    { name: 'System', label: 'System', layer: 'logical', construct: 'part def', superType: 'LogicalComponent' },
    { name: 'PhysicalElement', label: 'Physical element', layer: 'implementation', construct: 'part def', superType: 'MemoPart' },
    { name: 'HardwareComponent', label: 'Hardware component', layer: 'implementation', construct: 'part def', superType: 'PhysicalElement' },
    { name: 'SoftwareElement', label: 'Software element', layer: 'implementation', construct: 'part def', superType: 'MemoPart' },
];
const element = (id: string, kind: string, extra: Partial<MemoElement> = {}): MemoElement =>
    ({ id, name: id.split('::').pop()!, kind, construct: 'part', layer: 'logical', file: 'm.sysml', package: 'p', attributes: {}, ...extra });
const composes = (parent: string, child: string) => ({ id: `c:${child}`, type: 'composes', sourceId: parent, targetId: child });

/** A system usage typed by a definition that owns the parts, as a model declares it. */
function model(): MemoModelDTO {
    const elements = [
        element('p::PumpSystem', 'System', { isDefinition: true }),
        element('p::pump', 'System', { attributes: { usageType: 'PumpSystem' } }),
        element('p::PumpSystem::safety', 'LogicalComponent', { owner: 'p::PumpSystem' }),
        element('p::PumpSystem::safety::arbiter', 'LogicalComponent', { owner: 'p::PumpSystem::safety' }),
        element('p::PumpSystem::safety::port', 'DataPort', { construct: 'port', owner: 'p::PumpSystem::safety' }),
        element('p::PumpSystem::delivery', 'LogicalComponent', { owner: 'p::PumpSystem' }),
        element('p::PumpSystem::board', 'HardwareComponent', { owner: 'p::PumpSystem' }),
        element('p::loose', 'LogicalComponent'),
    ];
    return {
        elements: Object.fromEntries(elements.map(item => [item.id, item])),
        relationships: [
            composes('p::PumpSystem', 'p::PumpSystem::safety'), composes('p::PumpSystem::safety', 'p::PumpSystem::safety::arbiter'),
            composes('p::PumpSystem', 'p::PumpSystem::delivery'), composes('p::PumpSystem', 'p::PumpSystem::board'),
        ],
        registries: { kinds, relationships: [{ name: 'composes' }] },
        workspaceMembership: {
            workspaces: [{ root: 'p::pump', scope: 'system' }], definitionOf: { 'p::pump': 'p::PumpSystem' },
            membership: Object.fromEntries(elements.filter(item => item.id !== 'p::loose').map(item => [item.id, ['p::pump']])), unassigned: [],
        },
    } as unknown as MemoModelDTO;
}

describe('a layer read view', () => {
    it('draws the system inside its definition, nests by ownership, and never nests another layer', () => {
        const tree = layerTree(model(), 'p::pump', ['LogicalComponent'])!;
        expect(tree.frameId).toBe('p::PumpSystem');
        expect(tree.parts.map(part => part.name)).toEqual(['PumpSystem', 'safety', 'arbiter', 'delivery']);
        // The hardware board is owned by the system but is another layer's: allocation, not nesting.
        expect(tree.elementIds).not.toContain('p::PumpSystem::board');
        // Ports come along so connectors to them land on their owner's box.
        expect(tree.elementIds).toContain('p::PumpSystem::safety::port');
    });

    it('lists a loose component on every system page, with its rule status from the whole model, and offers its placement', () => {
        const violation = (elementId: string, ruleId = 'R-PLACE') => ({ ruleId, description: 'Place it. More detail.', severity: 'error' as const, elementId, elementKind: 'LogicalComponent', elementName: elementId, layer: 'logical' });
        const validation = {
            violations: [violation('p::loose')], rulesEvaluated: 1, rulesPassed: 0, rulesVacuous: 0, timestamp: 0,
            ruleResults: { 'R-PLACE': { subjects: 4, failed: 1 } },
            byWorkspace: { 'p::pump': { violations: [violation('p::PumpSystem::delivery', 'R-LINK')], rulesEvaluated: 1, rulesPassed: 0, rulesVacuous: 0, timestamp: 0, ruleResults: { 'R-PLACE': { subjects: 3, failed: 0 } } } },
        } as ValidationResult;
        const rules = layerOpenItems(model(), validation, 'p::pump', ['LogicalComponent']);
        expect(rules.map(rule => rule.ruleId)).toEqual(['R-LINK', 'R-PLACE']);
        const place = rules.find(rule => rule.ruleId === 'R-PLACE')!;
        expect(place.status).toBe('partly');
        expect(place.items.map(item => [item.violation.elementId, item.unplaced])).toEqual([['p::loose', true]]);
        // A placed element is fixed some other way.
        expect(rules.find(rule => rule.ruleId === 'R-LINK')!.items[0].unplaced).toBe(false);
    });

    it('places under the definition when the system usage holds no parts of its own', () => {
        const source = model();
        expect(placementTarget(source, source.elements['p::pump'])).toBe('p::PumpSystem');
        expect(placementTarget(source, source.elements['p::PumpSystem::safety'])).toBe('p::PumpSystem::safety');
    });
});

describe('links between folded boxes', () => {
    const children = new Map([['frame', ['a', 'b']], ['a', ['a1', 'a2']], ['b', ['b1']]]);
    it('land on the outermost folded box, and never fold the frame away', () => {
        const shown = shownBoxOf(children, new Set(['a', 'frame']), new Set(['frame']));
        expect(shown('a1')).toBe('a');
        expect(shown('b1')).toBe('b1');
        expect(shown('a')).toBe('a');
    });
    it('bundle into one line per pair of boxes shown, with a count', () => {
        const shown = shownBoxOf(children, new Set(['a', 'b']), new Set(['frame']));
        const link = (id: string, sourceId: string, targetId: string) => ({ id, type: 'connect', sourceId, targetId, attributes: {} }) as never;
        const bundled = summarizeConnectors([link('1', 'a1', 'b1'), link('2', 'a2', 'b1')], shown);
        expect(bundled).toHaveLength(1);
        expect(bundled[0].attributes?.bundleCount).toBe('2');
    });
});

describe('a layer nested per family', () => {
    it('reads each family as its own tree, from the parts of that family that realize the system', () => {
        const base = model();
        const add = (...items: MemoElement[]) => { for (const item of items) base.elements[item.id] = item; };
        add(element('p::device', 'HardwareComponent'), element('p::device::motor', 'HardwareComponent', { owner: 'p::device' }),
            element('p::device::firmware', 'SoftwareElement', { owner: 'p::device' }), element('p::spare', 'HardwareComponent'));
        const realizedBy = (target: string) => ({ id: `r:${target}`, type: 'realizedBy', sourceId: 'p::pump', targetId: target });
        base.relationships.push(...[composes('p::device', 'p::device::motor'), composes('p::device', 'p::device::firmware'),
            realizedBy('p::device'), realizedBy('p::PumpSystem::safety')] as unknown as MemoModelDTO['relationships']);
        const layer = { label: 'Implementation', treeKinds: ['PhysicalElement', 'SoftwareElement'] };
        // A system's workspace is rooted at its definition; the realization is drawn from its usage.
        const [hardware, software] = layerTrees(base, layer, 'p::PumpSystem', ['PhysicalElement', 'SoftwareElement']);
        expect(hardware).toMatchObject({ kind: 'PhysicalElement', label: 'Physical element', roots: ['p::device'], kinds: ['PhysicalElement'] });
        // Walked within its family only: the firmware it owns is software's, and a part realizing nothing is no root.
        expect(hardware.tree!.parts.map(part => part.name)).toEqual(['device', 'motor']);
        expect(software).toMatchObject({ roots: [], tree: undefined });
    });

    it('is one tree, the system tree, when the layer nests no family apart', () => {
        const [only] = layerTrees(model(), { label: 'Logical' }, 'p::pump', ['LogicalComponent']);
        expect(only.kind).toBeUndefined();
        expect(only).toMatchObject({ label: 'Logical', roots: ['p::pump'] });
        expect(only.tree!.frameId).toBe('p::PumpSystem');
    });
});

describe('a layer placed by allocation', () => {
    const placing = ['hostedBy', 'deploysTo', 'buildsInto'];
    const deployment = () => {
        const base = model();
        const extra = [
            element('p::PumpSystem::swModule', 'SoftwareModule', { owner: 'p::PumpSystem' }),
            element('p::otherModule', 'SoftwareModule'),
            element('p::image', 'SoftwareDeploymentUnit'),
            element('p::strayImage', 'SoftwareDeploymentUnit'),
            element('p::mcu', 'ProcessingNode'),
            element('p::controllerBoard', 'HardwareComponent'),
        ];
        const link = (type: string, sourceId: string, targetId: string) => ({ id: `${type}:${sourceId}`, type, sourceId, targetId });
        return {
            ...base,
            elements: { ...base.elements, ...Object.fromEntries(extra.map(item => [item.id, item])) },
            relationships: [...base.relationships,
                link('buildsInto', 'p::PumpSystem::swModule', 'p::image'), link('buildsInto', 'p::otherModule', 'p::image'),
                link('deploysTo', 'p::image', 'p::mcu'), link('hostedBy', 'p::mcu', 'p::controllerBoard')],
            registries: {
                kinds: [...kinds,
                    { name: 'SoftwareModule', label: 'Software module', layer: 'implementation', construct: 'part def', superType: 'SoftwareElement' },
                    { name: 'SoftwareDeploymentUnit', label: 'Software deployment unit', layer: 'realization', construct: 'part def', superType: 'MemoPart' },
                    { name: 'ProcessingNode', label: 'Processing node', layer: 'realization', construct: 'part def', superType: 'PhysicalElement' }],
                relationships: [{ name: 'composes' },
                    { name: 'buildsInto', label: 'Builds into', sourceEnd: { type: 'SoftwareModule' }, targetEnd: { type: 'SoftwareDeploymentUnit' } },
                    { name: 'deploysTo', label: 'Deploys to', sourceEnd: { type: 'SoftwareDeploymentUnit' }, targetEnd: { type: 'ProcessingNode' } },
                    { name: 'hostedBy', label: 'Hosted by', sourceEnd: { type: 'MemoPart' }, targetEnd: { type: 'MemoPart' } }],
            },
        } as unknown as MemoModelDTO;
    };
    const outline = (node: PlacementNode): unknown => node.children.length
        ? { [`${node.relationship ?? 'root'} ${node.element.name}`]: node.children.map(outline) } : `${node.relationship} ${node.element.name}`;

    it('holds each target\'s sources, reached from the system\'s own parts, with the loose board as the root', () => {
        const forest = placementForest(deployment(), new Set(['p::pump', 'p::PumpSystem::swModule']), placing, ['SoftwareDeploymentUnit', 'ProcessingNode']);
        // What else is built into the image is in it, so it is shown; an image no part of the system reaches is not.
        expect(forest.map(outline)).toEqual([{ 'root controllerBoard': [{ 'hostedBy mcu': [{ 'deploysTo image': ['buildsInto otherModule', 'buildsInto swModule'] }] }] }]);
    });

    it('reaches nothing from a system none of whose parts is deployed or built', () => {
        expect(placementForest(deployment(), new Set(['p::pump']), placing, ['SoftwareDeploymentUnit', 'ProcessingNode'])).toEqual([]);
    });

    it('reports open items about what it places, but not about a base of its own kinds', () => {
        expect(openItemKinds(deployment(), ['SoftwareDeploymentUnit', 'ProcessingNode'], placing))
            .toEqual(['SoftwareDeploymentUnit', 'ProcessingNode', 'SoftwareModule']);
        expect(openItemKinds(deployment(), ['LogicalComponent'])).toEqual(['LogicalComponent']);
    });
});
