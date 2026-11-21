import { describe, expect, it } from 'vitest';
import type { MemoElement, MemoModelDTO, ValidationResult } from '@memoarchitect/tools/browser';
import { layerOpenItems, layerTree, placementTarget } from '../layer-read-view';
import { shownBoxOf, summarizeConnectors } from '../../views/templates/interconnection-view';

const kinds = [
    { name: 'MemoPart', label: 'Part', layer: 'core', construct: 'part def' },
    { name: 'LogicalComponent', label: 'Logical component', layer: 'logical', construct: 'part def', superType: 'MemoPart' },
    { name: 'System', label: 'System', layer: 'logical', construct: 'part def', superType: 'LogicalComponent' },
    { name: 'HardwareComponent', label: 'Hardware component', layer: 'implementation', construct: 'part def', superType: 'MemoPart' },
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
