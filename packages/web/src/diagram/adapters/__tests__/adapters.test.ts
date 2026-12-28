// Each adapter on the patrol cart: what of the model is drawn, and what joins it. `fixtures/patrol-cart.sysml` is the
// source and says what each part of it is there to test.

import type { MemoModelDTO } from '@engine/browser';
import { describe, expect, it } from 'vitest';
import type { CoreGraph } from '../../core/graph';
import { absoluteBoxes, routeEdges } from '../../core/EdgeRouter';
import { layoutGraph } from '../../core/LayoutEngine';
import { activityGraph, bddGraph, behaviorTreeGraph, contextGraph, ibdGraph, riskGraph, stateMachineGraph } from '../index';
import cartJson from './fixtures/patrol-cart.json';

const cart = cartJson as unknown as MemoModelDTO;
const at = (path: string) => `patrol_cart::${path}`;
const node = (graph: CoreGraph, path: string) => graph.nodes.find(({ id }) => id === at(path))!;
const names = (graph: CoreGraph) => graph.nodes.map(({ label }) => label);
/** Every line as "from > to: what is written on it", by the names a reader sees. */
const lines = (graph: CoreGraph) => {
    const name = new Map(graph.nodes.map(({ id, label }) => [id, label]));
    return graph.edges.map(({ source, target, label }) => `${name.get(source)} > ${name.get(target)}${label ? `: ${label}` : ''}`);
};

describe('bddGraph', () => {
    it('draws the definitions a project makes, by label, and what each is made of', () => {
        const graph = bddGraph(cart);
        expect(names(graph)).toEqual(['Wheel set', 'Rubber tyre']);
        expect(lines(graph)).toEqual(['Wheel set > Rubber tyre']);
        expect(graph.edges[0]).toMatchObject({ sourceMark: 'diamond', targetMark: 'none' });
    });
    it('draws the parts as they are used when asked, with their ports as a list', () => {
        const graph = bddGraph(cart, { usages: true, include: element => element.kind === 'LogicalComponent' && element.id.startsWith(at('cart')) });
        expect(lines(graph)).toEqual(['Patrol cart > Battery pack', 'Patrol cart > Drive unit', 'Drive unit > Motor']);
        expect(node(graph, 'cart::battery').sections!.find(({ title }) => title === 'ports')!.entries.map(entry => entry.split(' : ')[0])).toEqual(['cellIn', 'powerOut']);
    });
    it('does not repeat a block\'s name and kind among its values, and leaves the lists out when plain', () => {
        const values = node(bddGraph(cart), 'WheelSet').sections!.find(({ title }) => title === 'values')!.entries;
        expect(values.filter(entry => !entry.startsWith('id = '))).toEqual([]);
        expect(node(bddGraph(cart, { plain: true }), 'WheelSet').sections).toEqual([]);
    });
});

describe('ibdGraph', () => {
    it('nests parts, puts ports on their walls, and runs flows and bindings between ports', () => {
        const graph = ibdGraph(cart, { focus: at('cart') });
        expect(graph.nodes.map(({ label, parentId }) => [label, parentId])).toEqual([
            ['Patrol cart', undefined], ['Battery pack', at('cart')], ['Drive unit', at('cart')], ['Motor', at('cart::drive')],
        ]);
        expect(node(graph, 'cart::battery').ports!.map(({ label, direction }) => [label, direction])).toEqual([['cellIn', 'in'], ['powerOut', 'out']]);
        expect(graph.edges.find(({ line }) => line !== 'dashed')).toMatchObject({ sourcePort: at('cart::battery::powerOut'), targetPort: at('cart::drive::powerIn') });
        expect(graph.edges.find(({ line }) => line === 'dashed')).toMatchObject({ sourcePort: at('cart::chargeIn'), targetPort: at('cart::battery::cellIn'), targetMark: 'none' });
        expect(graph.legend!.entries.map(({ label }) => label)).toEqual(['Logical component', 'Data', 'Binding']);
    });
    it('folds what is deeper than asked, and ends its lines on the part that hides it', () => {
        const one = ibdGraph(cart, { focus: at('cart'), depth: 1 });
        expect(names(one)).toEqual(['Patrol cart', 'Battery pack', 'Drive unit']);
        expect(node(one, 'cart::drive').drillable).toBe(true);
        expect(node(one, 'cart::battery').drillable).toBe(false);
        const none = ibdGraph(cart, { focus: at('cart'), depth: 0 });
        expect([names(none), none.edges]).toEqual([['Patrol cart'], []]);
        const outside = structuredClone(cart);
        outside.relationships.push({ ...outside.relationships.find(rel => rel.type === 'flow')!, id: 'in-to-spare', sourceId: at('cart::battery::powerOut'), targetId: at('spareWheels') });
        expect(ibdGraph(outside, { depth: 0 }).edges).toMatchObject([{ source: at('cart'), target: at('spareWheels'), sourcePort: undefined }]);
    });
    it('draws a connector between two parts that have no ports there, when the ontology says the type is one', () => {
        const joined = structuredClone(cart), flow = cart.relationships.find(rel => rel.type === 'flow')!;
        joined.relationships.push({ ...flow, id: 'exchange', type: 'exchange', sourceId: at('cart::battery'), targetId: at('cart::drive') });
        const drawn = () => ibdGraph(joined, { focus: at('cart') }).edges.filter(({ id }) => id === 'exchange');
        expect(drawn()).toEqual([]);
        joined.registries!.relationships.push({ name: 'exchange', isConnector: true } as never);
        expect(drawn()).toMatchObject([{ source: at('cart::battery'), target: at('cart::drive') }]);
    });
    it('draws only the connector types it is given', () => {
        expect(ibdGraph(cart, { connectors: ['bind'] }).edges).toHaveLength(1);
    });
});

describe('activityGraph', () => {
    const graph = activityGraph(cart, { action: at('patrol'), lanes: false });
    it('draws the steps in their UML shapes, from the start to the end', () => {
        expect(graph.nodes.map(({ label, shape }) => [label, shape])).toEqual([
            ['Start', 'start'], ['Plan route', 'step'], ['clear', 'diamond'], ['Move', 'step'], ['Wait', 'step'], ['Done', 'end'],
        ]);
    });
    it('writes the guard on each branch, and dashes what passes between steps', () => {
        expect(lines(graph)).toEqual(expect.arrayContaining(['Start > Plan route', 'clear > Move: [true]', 'clear > Wait: [false]', 'Move > Done']));
        expect(graph.edges.filter(({ line }) => line === 'dashed')).toMatchObject([{ source: at('patrol::plan'), target: at('patrol::move') }]);
    });
    it('gives each responsible part a lane, and a decision the lane of the step before it', () => {
        const laned = activityGraph(cart, { action: at('patrol') });
        const laneOf = (path: string) => laned.nodes.find(({ id }) => id === node(laned, path).parentId)?.label;
        expect([laneOf('patrol::plan'), laneOf('patrol::clear'), laneOf('patrol::move'), laneOf('patrol::wait')]).toEqual(['Patrol cart', 'Patrol cart', 'Drive unit', 'Unallocated']);
    });
    it('takes what passes between steps round the decision between them', async () => {
        for (const drawn of [graph, activityGraph(cart, { action: at('patrol') })]) {
            const layout = await layoutGraph(drawn), { x, y, width, height } = absoluteBoxes(drawn, layout).get(at('patrol::clear'))!;
            const points = routeEdges(drawn, layout).get(drawn.edges.find(({ line }) => line === 'dashed')!.id)!;
            const through = points.slice(1).some((point, index) => {
                const from = points[index];
                return Math.max(from.x, point.x) > x && Math.min(from.x, point.x) < x + width && Math.max(from.y, point.y) > y && Math.min(from.y, point.y) < y + height;
            });
            expect(through).toBe(false);
        }
    });
    it('draws nothing for an action without steps', () => {
        expect(activityGraph(cart, { action: at('patrol::wait') })).toMatchObject({ nodes: [], edges: [] });
    });
});

describe('stateMachineGraph', () => {
    it('joins the states a transition names, each machine its own when two share a name', () => {
        expect(lines(stateMachineGraph(cart)).sort()).toEqual(['Docked > Active: patrolDue', 'Door latched > Door open: handlePulled', 'Driving > Holding: obstacleSeen']);
    });
    it('nests states, folds them, and draws one machine alone', () => {
        const whole = stateMachineGraph(cart);
        expect(node(whole, 'cartModes::active::driving').parentId).toBe(at('cartModes::active'));
        const folded = stateMachineGraph(cart, { focus: at('cartModes'), folded: new Set([at('cartModes::active')]) });
        expect(names(folded)).toEqual(['Docked', 'Active']);
        expect(node(folded, 'cartModes::active')).toMatchObject({ drillable: true, badges: [{ label: '2 inside' }] });
        expect(lines(folded)).toEqual(['Docked > Active: patrolDue']);
    });
});

describe('behaviorTreeGraph', () => {
    const graph = behaviorTreeGraph(cart);
    it('keeps the children of a node in the order they are ticked', () => {
        expect(lines(graph).filter(line => line.startsWith('Choose'))).toEqual(['Choose a way to dock > Is docked', 'Choose a way to dock > Try again', 'Choose a way to dock > Ask for help']);
        expect(graph).toMatchObject({ ordered: true, direction: 'down' });
    });
    it('lays them out from left to right in that order', async () => {
        const boxes = await layoutGraph(graph);
        const x = (path: string) => boxes.get(at(`dockTree::chooseWay::${path}`))!.x;
        expect(x('isDocked')).toBeLessThan(x('tryAgain'));
        expect(x('tryAgain')).toBeLessThan(x('askForHelp'));
    });
    it('says what each node does, one of the project\'s own kind included', () => {
        expect(node(graph, 'dockTree::chooseWay')).toMatchObject({ glyph: '?', shape: 'block' });
        expect(node(graph, 'dockTree::chooseWay::tryAgain')).toMatchObject({ shape: 'rounded', badges: [{ label: 'numAttempts 3' }] });
        expect(node(graph, 'dockTree::chooseWay::tryAgain').caption).toContain('retryUntilSuccessful');
        expect(node(graph, 'dockTree::chooseWay::isDocked').shape).toBe('step');
    });
    it('shows the function a leaf invokes, unless told not to', () => {
        expect(lines(graph)).toContain('Approach the dock > Move');
        expect(names(behaviorTreeGraph(cart, { withoutFunctions: true }))).not.toContain('Move');
    });
    it('opens a subtree only when the model has the tree it names', () => {
        expect(node(graph, 'dockTree::chooseWay::askForHelp').drillable).toBe(false);
        const model = structuredClone(cart);
        model.elements[at('helpTree')] = { ...model.elements[at('dockTree')], id: at('helpTree'), shortName: 'helpTree', name: 'Help tree', attributes: { treeId: 'Help' } };
        const both = behaviorTreeGraph(model);
        expect(node(both, 'dockTree::chooseWay::askForHelp').drillable).toBe(true);
        expect(names(both)).toContain('Help tree');
        expect(names(behaviorTreeGraph(model, { tree: at('helpTree') }))).toEqual(['Help tree']);
    });
});

describe('contextGraph', () => {
    it('puts the system among who and what it deals with, and says what each does', () => {
        const graph = contextGraph(cart);
        expect(lines(graph)).toEqual(['Guard > Patrol cart system: Sets the patrol', 'Site gateway > Patrol cart system: Opens doors']);
        expect(node(graph, 'cartSystem').shape).toBe('block');
        expect(graph.edges.every(({ targetMark }) => targetMark === 'none')).toBe(true);
    });
    it('draws a subject nothing deals with alone, and nothing for a model with no context', () => {
        expect(names(contextGraph(cart, { subject: at('cart') }))).toEqual(['Patrol cart']);
        expect(contextGraph({ ...cart, relationships: [] }).nodes).toEqual([]);
    });
});

describe('riskGraph', () => {
    it('draws the chain from hazard to harm solid, and what is done about it dashed', () => {
        const graph = riskGraph(cart);
        expect(graph.edges.map(({ line }) => line)).toEqual(['solid', 'solid', 'dashed']);
        expect(lines(graph)).toEqual(['Cart does not stop > Cart moves among people: Traces risk', 'Cart moves among people > Impact injury: Leads to harm', 'Spring brake > Cart does not stop: Mitigates']);
    });
    it('keeps to the chain of the one in focus, from either end or from its control', () => {
        const model = structuredClone(cart);
        model.elements[at('other')] = { ...model.elements[at('hzRunaway')], id: at('other'), name: 'Battery fire' };
        const all = ['Cart does not stop', 'Cart moves among people', 'Impact injury', 'Spring brake'];
        for (const focus of ['hmImpact', 'hsCrowd', 'rcBrake']) expect(names(riskGraph(model, { focus: at(focus) })).sort()).toEqual(all);
        expect(names(riskGraph(model))).toContain('Battery fire');
        expect(names(riskGraph(model, { focus: at('other') }))).toEqual(['Battery fire']);
    });
});

describe('every adapter', () => {
    const graphs = { bdd: bddGraph(cart), ibd: ibdGraph(cart), activity: activityGraph(cart, { action: at('patrol') }), states: stateMachineGraph(cart), tree: behaviorTreeGraph(cart), context: contextGraph(cart), risk: riskGraph(cart) };
    it.each(Object.entries(graphs))('%s joins only what it draws, names a kind of the ontology for each block, and can be laid out', async (_name, graph) => {
        const ids = new Set(graph.nodes.map(({ id }) => id));
        expect(ids.size).toBe(graph.nodes.length);
        for (const { source, target } of graph.edges) expect(ids.has(source) && ids.has(target)).toBe(true);
        for (const { parentId } of graph.nodes) if (parentId) expect(ids.has(parentId)).toBe(true);
        expect(graph.nodes.map(({ caption }) => caption ?? '').join()).not.toMatch(/Usage|Unknown/);
        expect((await layoutGraph(graph)).size).toBe(graph.nodes.length);
    });
});
