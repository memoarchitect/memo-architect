import { describe, expect, it } from 'vitest';
import type { MemoElement, MemoModelDTO } from '@engine/browser';
import { withConstraintBindings } from '../parametric';
import { computeInterconnectionLayout } from '../interconnection-view';

const el = (id: string, rest: Partial<MemoElement>): MemoElement =>
    ({ id, name: id.split('::').pop()!, kind: 'LogicalComponent', construct: 'part', layer: 'logical', file: 'a.sysml', attributes: {}, ...rest });
const guard = el('p::guard', { attributes: { sensingTime: '40 [ms]', allowedTime: '200 [ms]' } });
const definition = el('p::Budget', { construct: 'constraint', isDefinition: true, attributes: { expression: 'sensing + acting <= limit' } });
const budget = el('p::guard::budget', {
    construct: 'constraint', kind: 'AssertConstraintUsage', owner: 'p::guard',
    constraintDefinition: { id: 'p::Budget', inputs: { sensing: 'sensingTime', acting: 'sensingTime', limit: 'allowedTime' } },
});
const model = { elements: Object.fromEntries([guard, definition, budget].map(e => [e.id, e])), relationships: [], errors: [] } as unknown as MemoModelDTO;

describe('parametric diagram', () => {
    it('gives a constraint a pin for each parameter, bound to a box for each value', () => {
        const drawn = withConstraintBindings(model, [guard, budget]);
        const binds = drawn.model.relationships.filter(r => r.type === 'bind').map(r => [r.sourceId, r.targetId]);
        expect(binds).toEqual([
            ['p::guard::sensingTime', 'p::guard::budget::sensing'],
            ['p::guard::sensingTime', 'p::guard::budget::acting'],
            ['p::guard::allowedTime', 'p::guard::budget::limit'],
        ]);
        expect(drawn.model.elements['p::guard::allowedTime'].name).toBe('allowedTime = 200 [ms]');
        expect(drawn.model.elements['p::guard::budget'].name).toBe('budget { sensing + acting <= limit }');
        expect(model.relationships).toEqual([]);
    });

    it('draws the constraint and its values inside the part, with a line for each binding', async () => {
        const { nodes, edges } = await computeInterconnectionLayout(model, {
            diagramType: 'par', relationshipTypes: ['Composes', 'bind'], viewpointFilter: (e: MemoElement) => e.id.startsWith('p::guard'),
        } as never);
        expect(nodes.filter(node => node.parentId === 'p::guard').map(node => node.id).sort())
            .toEqual(['p::guard::allowedTime', 'p::guard::budget', 'p::guard::sensingTime']);
        expect(edges).toHaveLength(3);
    });
});
