import { describe, expect, it } from 'vitest';
import { headerHeight, nodeSize, placePorts } from '../block-metrics';
import { absoluteBoxes, labelPoint, labelPoints, markPath, routeEdges, type RoutePoint } from '../EdgeRouter';
import type { CoreBox, CoreGraph, CoreLayout, CoreNode } from '../graph';
import { layoutGraph } from '../LayoutEngine';

const node = (id: string, extra: Partial<CoreNode> = {}): CoreNode => ({ id, label: id, ...extra });
const edge = (source: string, target: string, extra = {}) => ({ id: `${source}-${target}`, source, target, ...extra });
const box = (x: number, y: number, width = 100, height = 60): CoreBox => ({ x, y, width, height });
const overlap = (a: CoreBox, b: CoreBox) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const squareOn = (points: RoutePoint[]) => points.slice(1).every((point, at) => point.x === points[at].x || point.y === points[at].y);

describe('sizes', () => {
    it('gives a block the room its name, lists and ports need', () => {
        const plain = nodeSize(node('a'));
        expect(nodeSize(node('a', { label: 'A considerably longer name than the other' })).width).toBeGreaterThan(plain.width);
        expect(nodeSize(node('a', { sections: [{ title: 'parts', entries: ['x', 'y'] }] })).height).toBeGreaterThan(plain.height);
        expect(nodeSize(node('a', { ports: [{ id: 'p', label: 'p' }, { id: 'q', label: 'q' }] })).height).toBeGreaterThan(plain.height);
        const [near, far] = ['a name of some length', 'another of that kind'];
        expect(nodeSize(node('a', { ports: [{ id: 'p', label: near, direction: 'in' }, { id: 'q', label: far, direction: 'out' }] })).width).toBeGreaterThan((near.length + far.length) * 6);
        expect(nodeSize(node('a', { width: 400, height: 90 }))).toEqual({ width: 400, height: 90 });
    });

    it('puts ports on the wall their direction gives, a nested one right after its parent on the same wall', () => {
        const ports = placePorts(node('a', { ports: [
            { id: 'in', label: 'in', direction: 'in' }, { id: 'out', label: 'out', direction: 'out' },
            { id: 'second', label: 'second', direction: 'in' }, { id: 'pin', label: 'pin', direction: 'out', parentId: 'in' }, { id: 'top', label: 'top', side: 'top' },
        ] }), { width: 200, height: 200 });
        expect(ports.map(at => [at.port.id, at.side])).toEqual([['in', 'left'], ['pin', 'left'], ['second', 'left'], ['out', 'right'], ['top', 'top']]);
        const [first, pin, second, out] = ports;
        expect(first.y < pin.y && pin.y < second.y).toBe(true);
        expect(pin.size).toBeLessThan(first.size);
        expect([first.x, out.x]).toEqual([0, 200]);
    });

    it('keeps the side ports of a block below its lists, and on a box that is too low for them', () => {
        const tall = node('a', { sections: [{ title: 'parts', entries: ['one', 'two', 'three', 'four'] }], ports: [{ id: 'p', label: 'p', direction: 'in' }] });
        const size = nodeSize(tall), [port] = placePorts(tall, size);
        expect(port.y - port.size / 2).toBeGreaterThanOrEqual(headerHeight(tall, size.width));
        expect(port.y + port.size / 2).toBeLessThanOrEqual(size.height);
        expect(placePorts(tall, { width: 100, height: 30 })[0].y).toBeLessThan(30);
    });

    it('stands ports nested in each other in a circle without running for ever', () => {
        expect(placePorts(node('a', { ports: [{ id: 'p', label: 'p', parentId: 'q' }, { id: 'q', label: 'q', parentId: 'p' }] }), { width: 100, height: 100 })).toHaveLength(2);
    });
});

describe('layoutGraph', () => {
    it('places a chain in reading order, across or down', async () => {
        const graph: CoreGraph = { nodes: [node('a'), node('b'), node('c')], edges: [edge('a', 'b'), edge('b', 'c')] };
        const across = await layoutGraph(graph), down = await layoutGraph({ ...graph, direction: 'down' });
        expect(across.get('a')!.x < across.get('b')!.x && across.get('b')!.x < across.get('c')!.x).toBe(true);
        expect(down.get('a')!.y < down.get('b')!.y && down.get('b')!.y < down.get('c')!.y).toBe(true);
    });

    it.each(['layered', 'grid'] as const)('keeps what a block holds inside it, below its name (%s)', async mode => {
        const graph: CoreGraph = { nodes: [node('outer'), node('a', { parentId: 'outer' }), node('b', { parentId: 'outer' }), node('deep', { parentId: 'b' }), node('beside')], edges: [edge('a', 'deep'), edge('outer', 'a')] };
        const layout = await layoutGraph(graph, { mode });
        expect([...layout.keys()].sort()).toEqual(['a', 'b', 'beside', 'deep', 'outer']);
        for (const [id, parent] of [['a', 'outer'], ['b', 'outer'], ['deep', 'b']]) {
            const inner = layout.get(id)!, outer = layout.get(parent)!;
            expect(inner.x).toBeGreaterThan(0);
            expect(inner.y).toBeGreaterThan(30);
            expect(inner.x + inner.width).toBeLessThan(outer.width);
            expect(inner.y + inner.height).toBeLessThan(outer.height);
        }
        expect(overlap(layout.get('a')!, layout.get('b')!)).toBe(false);
        expect(overlap(layout.get('outer')!, layout.get('beside')!)).toBe(false);
    });

    it('keeps the order siblings are listed in when that order means something', async () => {
        const leaves = ['third', 'first', 'fourth', 'second'];
        const layout = await layoutGraph({ direction: 'down', ordered: true, nodes: [node('root'), ...leaves.map(id => node(id)), node('under')],
            edges: [...leaves.map(id => edge('root', id)), edge('first', 'under')] });
        expect([...leaves].sort((a, b) => layout.get(a)!.x - layout.get(b)!.x)).toEqual(leaves);
    });

    it('lays nodes with nothing between them out in a grid', async () => {
        const layout = await layoutGraph({ nodes: ['a', 'b', 'c', 'd'].map(id => node(id)), edges: [] });
        expect(new Set([...layout.values()].map(at => at.x)).size).toBe(2);
        expect(new Set([...layout.values()].map(at => at.y)).size).toBe(2);
    });

    it('answers an empty graph, a line to nowhere and a node said to be inside a missing one', async () => {
        expect((await layoutGraph({ nodes: [], edges: [] })).size).toBe(0);
        expect((await layoutGraph({ nodes: [node('a', { parentId: 'gone' })], edges: [edge('a', 'gone')] })).size).toBe(1);
    });
});

describe('routeEdges', () => {
    const route = (graph: CoreGraph, layout: [string, CoreBox][], tidy = false) => routeEdges(graph, new Map(layout) as CoreLayout, { tidy });

    it('ends each line on its port, square on', () => {
        const graph: CoreGraph = {
            nodes: [node('a', { ports: [{ id: 'o', label: 'o', direction: 'out' }] }), node('b', { ports: [{ id: 'i', label: 'i', direction: 'in' }] })],
            edges: [edge('a', 'b', { sourcePort: 'o', targetPort: 'i' })],
        };
        const points = route(graph, [['a', box(0, 0)], ['b', box(300, 200)]]).get('a-b')!;
        const port = placePorts(graph.nodes[1], box(0, 0))[0];
        expect(points[0].x).toBe(100);
        expect(points.at(-1)).toEqual({ x: 300 + port.x, y: 200 + port.y });
        expect(squareOn(points)).toBe(true);
    });

    it('runs inwards from the port of a block to what the block holds', () => {
        const graph: CoreGraph = {
            nodes: [node('outer', { ports: [{ id: 'i', label: 'i', direction: 'in' }] }), node('inner', { parentId: 'outer', ports: [{ id: 'j', label: 'j', direction: 'in' }] })],
            edges: [edge('outer', 'inner', { sourcePort: 'i', targetPort: 'j' })],
        };
        const points = route(graph, [['outer', box(50, 0, 400, 300)], ['inner', box(100, 100)]]).get('outer-inner')!;
        expect(points[0].x).toBe(50);
        expect(points.at(-1)!.x).toBe(150);
        expect(points.every(point => point.x >= 50 && point.x <= 150)).toBe(true);
    });

    it('measures a nested node from the corner of the drawing', () => {
        const boxes = absoluteBoxes({ nodes: [node('a'), node('b', { parentId: 'a' }), node('c', { parentId: 'b' })] }, new Map([['a', box(10, 20)], ['b', box(5, 5)], ['c', box(1, 2)]]));
        expect(boxes.get('c')).toMatchObject({ x: 16, y: 27 });
    });

    it('spreads the lines that share a wall in the order of where they go', () => {
        const graph: CoreGraph = { nodes: ['a', 'low', 'high'].map(id => node(id)), edges: [edge('a', 'low'), edge('a', 'high')] };
        const routes = route(graph, [['a', box(0, 100)], ['low', box(300, 300)], ['high', box(300, 0)]]);
        expect(routes.get('a-high')![0].y).toBeLessThan(routes.get('a-low')![0].y);
    });

    it('leaves downwards when the drawing reads down', () => {
        const graph: CoreGraph = { direction: 'down', nodes: [node('a'), node('b')], edges: [edge('a', 'b')] };
        const points = route(graph, [['a', box(0, 0)], ['b', box(200, 200)]]).get('a-b')!;
        expect([points[0].y, points.at(-1)!.y]).toEqual([60, 200]);
    });

    it('goes round a box in the way, asked to be tidy or not', () => {
        const graph: CoreGraph = { nodes: ['a', 'wall', 'b'].map(id => node(id)), edges: [edge('a', 'b')] };
        const places: [string, CoreBox][] = [['a', box(0, 100)], ['wall', box(200, 60, 100, 140)], ['b', box(400, 100)]];
        const through = (points: RoutePoint[]) => points.slice(1).some((point, at) => {
            const from = points[at];
            return Math.max(point.x, from.x) > 200 && Math.min(point.x, from.x) < 300 && Math.max(point.y, from.y) > 60 && Math.min(point.y, from.y) < 200;
        });
        expect(through(route(graph, places).get('a-b')!)).toBe(false);
        expect(through(route(graph, places, true).get('a-b')!)).toBe(false);
    });

    it('goes round the two boxes it joins when it runs back to an earlier one', () => {
        const later = node('later', { ports: [{ id: 'out', label: 'feedback', direction: 'out' }] });
        const earlier = node('earlier', { ports: [{ id: 'in', label: 'feedback', direction: 'in' }] });
        const boxes: [string, CoreBox][] = [['earlier', box(0, 0, 200, 100)], ['later', box(400, 0, 200, 100)]];
        const points = route({ nodes: [earlier, later], edges: [edge('later', 'earlier', { sourcePort: 'out', targetPort: 'in' })] }, boxes).get('later-earlier')!;
        expect(squareOn(points)).toBe(true);
        for (const [, { x, y, width, height }] of boxes) {
            for (let at = 1; at < points.length; at++) {
                const [a, b] = [points[at - 1], points[at]];
                const inside = Math.max(a.x, b.x) > x + 1 && Math.min(a.x, b.x) < x + width - 1 && Math.max(a.y, b.y) > y + 1 && Math.min(a.y, b.y) < y + height - 1;
                expect(inside).toBe(false);
            }
        }
    });

    it('leaves a line that goes round another box where it is when a line back is added', () => {
        const nodes = ['a', 'b', 'c'].map(id => node(id, { ports: [{ id: 'in', label: 'in', direction: 'in' }, { id: 'out', label: 'out', direction: 'out' }] }));
        const boxes: [string, CoreBox][] = [['a', box(0, 0, 200, 100)], ['b', box(400, 0, 200, 100)], ['c', box(800, 0, 200, 100)]];
        const wired = (source: string, target: string) => edge(source, target, { sourcePort: 'out', targetPort: 'in' });
        const alone = route({ nodes, edges: [wired('a', 'c')] }, boxes).get('a-c');
        expect(route({ nodes, edges: [wired('c', 'b'), wired('c', 'a'), wired('a', 'c')] }, boxes).get('a-c')).toEqual(alone);
    });

    it('draws a line from a node to itself round its corner, and none to a node that is not placed', () => {
        const routes = route({ nodes: [node('a'), node('b')], edges: [edge('a', 'a'), edge('a', 'b')] }, [['a', box(0, 0)]]);
        expect([...routes.keys()]).toEqual(['a-a']);
        const loop = routes.get('a-a')!;
        expect(squareOn(loop)).toBe(true);
        expect([loop[0].x, loop.at(-1)!.y]).toEqual([100, 0]);
    });
});

describe('the line itself', () => {
    it('names itself on its longest stretch', () => {
        expect(labelPoint([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 100 }])).toEqual({ x: 10, y: 50 });
    });
    it('moves its name along when another name or a box is there', () => {
        const edges = ['e', 'f'].map(id => ({ id, source: 'a', target: 'b', label: 'carries' }));
        const line = [{ x: 0, y: 0 }, { x: 400, y: 0 }], routes = new Map([['e', line], ['f', line]]);
        expect([...labelPoints({ nodes: [], edges }, new Map(), routes).values()].map(({ x }) => x)).toEqual([200, 120]);
        const layout = new Map([['c', { x: 100, y: -20, width: 200, height: 40 }]]);
        expect(labelPoints({ nodes: [node('c')], edges: [edges[0]] }, layout, routes).get('e')!.x).toBe(60);
    });
    it('points its mark along the line', () => {
        expect(markPath('arrow', { x: 100, y: 0 }, { x: 0, y: 0 })).toBe('M90,-5 L100,0 L90,5 Z');
        expect(markPath('open', { x: 100, y: 0 }, { x: 0, y: 0 })).not.toContain('Z');
        expect(markPath('diamond', { x: 0, y: 0 }, { x: 0, y: 50 })).toContain('L0,16');
        expect(markPath('none', { x: 0, y: 0 }, { x: 1, y: 0 })).toBe('');
    });
});

describe('a label along a line', () => {
    it('has room between the two nodes it joins', async () => {
        const label = 'Leads to serious harm';
        const boxes = await layoutGraph({ nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], edges: [{ id: 'e', source: 'a', target: 'b', label }], direction: 'right' });
        const a = boxes.get('a')!, b = boxes.get('b')!;
        expect(b.x - a.x - a.width).toBeGreaterThanOrEqual(label.length * 7 + 40);
    });
});
