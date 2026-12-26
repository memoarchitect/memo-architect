// How the lines of a placed graph run, and the line itself. Each line leaves its port or wall square on and turns at
// right angles (`views/orthogonal-router.ts`), and one that would run through a box goes round it. The tidy
// route plans every line against the others; it is slower, so it is asked for.

import { BaseEdge, type EdgeProps } from '@xyflow/react';
import { COLOR, EDGE } from '../../styles/tokens';
import {
    routeDirectOrthogonalEdges, routeOrthogonalEdges, segmentIntersectsRect, type OrthogonalRouteRequest, type RouteObstacle, type RoutePoint,
} from '../../views/orthogonal-router';
import { placePorts } from './block-metrics';
import { ancestorsOf, dashOf, parentsOf, type CoreBox, type CoreEdge, type CoreEndMark, type CoreGraph, type CoreLayout, type CoreSide } from './graph';

export type { RoutePoint } from '../../views/orthogonal-router';
export interface RouteOptions { /** Plan every line against the others, not only those with a box in their way. */ tidy?: boolean }

const OPPOSITE: Record<CoreSide, CoreSide> = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' };

/** Every node's place measured from the drawing's corner. */
export function absoluteBoxes(graph: Pick<CoreGraph, 'nodes'>, layout: CoreLayout): Map<string, CoreBox> {
    const parents = parentsOf(graph.nodes);
    return new Map(graph.nodes.flatMap(({ id }) => {
        const box = layout.get(id);
        if (!box) return [];
        const held = ancestorsOf(id, parents).map(parent => layout.get(parent));
        return [[id, { ...box, x: held.reduce((sum, at) => sum + (at?.x ?? 0), box.x), y: held.reduce((sum, at) => sum + (at?.y ?? 0), box.y) }] as const];
    }));
}

const centre = (box: CoreBox) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

/** The wall of `from` that faces `to`: across where they stand side by side, else up or down. */
function facing(from: CoreBox, to: CoreBox, down: boolean): CoreSide {
    const across = Math.max(to.x - (from.x + from.width), from.x - (to.x + to.width));
    const along = Math.max(to.y - (from.y + from.height), from.y - (to.y + to.height));
    const vertical = along > 0 && (down || across <= 0);
    const a = centre(from), b = centre(to);
    return vertical ? (b.y >= a.y ? 'bottom' : 'top') : (b.x >= a.x ? 'right' : 'left');
}

interface End { edge: CoreEdge; node: string; other: string; side: CoreSide; point?: RoutePoint; key: 'source' | 'target' }

/** The points each line runs through, by the line's id. A line whose node is not placed has none. */
export function routeEdges(graph: CoreGraph, layout: CoreLayout, { tidy = false }: RouteOptions = {}): Map<string, RoutePoint[]> {
    const boxes = absoluteBoxes(graph, layout), parents = parentsOf(graph.nodes);
    const ports = new Map(graph.nodes.map(node => {
        const box = boxes.get(node.id);
        return [node.id, new Map((box ? placePorts(node, box) : []).map(placed => [placed.port.id, placed]))];
    }));
    const holds = (outer: string, inner: string) => ancestorsOf(inner, parents).includes(outer);
    const edges = graph.edges.filter(edge => boxes.has(edge.source) && boxes.has(edge.target));
    const looped = (edge: CoreEdge) => edge.source === edge.target;

    const end = (edge: CoreEdge, key: 'source' | 'target'): End => {
        const node = edge[key], other = edge[key === 'source' ? 'target' : 'source'];
        const box = boxes.get(node)!, opposite = boxes.get(other)!;
        const portId = key === 'source' ? edge.sourcePort : edge.targetPort;
        const placed = portId === undefined ? undefined : ports.get(node)?.get(portId);
        if (placed) {
            // A line into what the node holds leaves its wall inwards.
            return { edge, key, node, other, side: holds(node, other) ? OPPOSITE[placed.side] : placed.side, point: { x: box.x + placed.x, y: box.y + placed.y } };
        }
        if (holds(node, other)) return { edge, key, node, other, side: 'right', point: { x: box.x, y: centre(opposite).y } };
        return { edge, key, node, other, side: holds(other, node) ? 'left' : facing(box, opposite, graph.direction === 'down') };
    };
    const ends = edges.filter(edge => !looped(edge)).flatMap(edge => [end(edge, 'source'), end(edge, 'target')]);

    // Lines that share a wall are spread along it, in the order of where they go, so they do not cross at the box.
    const walls = new Map<string, End[]>();
    for (const at of ends) if (!at.point) walls.set(`${at.node} ${at.side}`, [...(walls.get(`${at.node} ${at.side}`) ?? []), at]);
    for (const wall of walls.values()) {
        const box = boxes.get(wall[0].node)!, side = wall[0].side, vertical = side === 'left' || side === 'right';
        const goes = (at: End) => { const to = centre(boxes.get(at.other)!); return vertical ? to.y : to.x; };
        [...wall].sort((a, b) => goes(a) - goes(b)).forEach((at, index) => {
            const share = (index + 1) / (wall.length + 1);
            at.point = vertical ? { x: side === 'left' ? box.x : box.x + box.width, y: box.y + box.height * share }
                : { x: box.x + box.width * share, y: side === 'top' ? box.y : box.y + box.height };
        });
    }

    const byEdge = new Map<string, Partial<Record<'source' | 'target', End>>>();
    for (const at of ends) byEdge.set(at.edge.id, { ...byEdge.get(at.edge.id), [at.key]: at });
    const requests: OrthogonalRouteRequest[] = [...byEdge].map(([id, { source, target }]) => ({
        id, source: source!.point!, target: target!.point!, sourceNodeId: source!.node, targetNodeId: target!.node,
        sourceAncestorIds: ancestorsOf(source!.node, parents), targetAncestorIds: ancestorsOf(target!.node, parents),
        sourceSide: source!.side, targetSide: target!.side,
    }));
    const obstacles = [...boxes].map(([id, box]) => ({ id, ...box }));
    const routes = tidy ? routeOrthogonalEdges(requests, obstacles) : clearRoutes(requests, obstacles);
    for (const edge of edges.filter(looped)) routes.set(edge.id, loopRoute(boxes.get(edge.source)!));
    return routes;
}

/** How many lines are taken round boxes in one drawing; past it the rest run straight, so a crowded drawing still opens at once. */
const DETOURS = 40;

/**
 * Each line straight to where it goes, and round the boxes where one is in the way: first the lines another box blocks,
 * then the ones that run back through a box they join, so those do not push a line that goes forward off its way.
 */
function clearRoutes(requests: OrthogonalRouteRequest[], obstacles: RouteObstacle[]): Map<string, RoutePoint[]> {
    const routes = routeDirectOrthogonalEdges(requests);
    const blocked = (request: OrthogonalRouteRequest, points: readonly RoutePoint[], joinedToo: boolean) => {
        // What holds an end holds the line too.
        const free = new Set([...request.sourceAncestorIds ?? [], ...request.targetAncestorIds ?? [], ...joinedToo ? [] : [request.sourceNodeId, request.targetNodeId]]);
        return obstacles.some(box => !free.has(box.id) && points.slice(1).some((point, at) => segmentIntersectsRect(points[at], point, box, -1)));
    };
    let left = DETOURS;
    for (const joinedToo of [false, true]) {
        const detours = requests.filter(request => blocked(request, routes.get(request.id)!, joinedToo)).slice(0, left);
        if (detours.length === 0) continue;
        left -= detours.length;
        const moving = new Set(detours.map(({ id }) => id));
        const planned = routeOrthogonalEdges(requests, obstacles, undefined, undefined, { fixedRoutes: new Map([...routes].filter(([id]) => !moving.has(id))) });
        for (const request of detours) {
            const round = planned.get(request.id);
            if (round && !blocked(request, round, joinedToo)) routes.set(request.id, round);
        }
    }
    return routes;
}

/** Out of the right wall, round the corner and back in at the top. */
function loopRoute({ x, y, width, height }: CoreBox): RoutePoint[] {
    const right = x + width, out = 28;
    return [{ x: right, y: y + height / 3 }, { x: right + out, y: y + height / 3 }, { x: right + out, y: y - out }, { x: right - width / 4, y: y - out }, { x: right - width / 4, y }];
}

/** The middle of the longest stretch: where a line's name has the most room. */
export function labelPoint(points: readonly RoutePoint[]): RoutePoint {
    let best = { x: points[0]?.x ?? 0, y: points[0]?.y ?? 0 }, longest = -1;
    for (let at = 1; at < points.length; at++) {
        const a = points[at - 1], b = points[at], length = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
        if (length > longest) { longest = length; best = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
    }
    return best;
}

/** Where each line's name goes, by the line's id: on its longest stretch, or further along where another name or a box is there. */
export function labelPoints(graph: CoreGraph, layout: CoreLayout, routes: ReadonlyMap<string, readonly RoutePoint[]>): Map<string, RoutePoint> {
    const holders = new Set(graph.nodes.map(({ parentId }) => parentId));
    const taken: CoreBox[] = [...absoluteBoxes(graph, layout)].filter(([id]) => !holders.has(id)).map(([, box]) => box);
    const [padX, padY] = EDGE.labelBgPadding;
    const found = new Map<string, RoutePoint>();
    for (const { id, label } of graph.edges) {
        const points = routes.get(id);
        if (!label || !points || points.length < 2) continue;
        const width = label.length * LABEL_CHAR + 2 * padX, height = LABEL_LINE + 2 * padY;
        const boxAt = ({ x, y }: RoutePoint): CoreBox => ({ x: x - width / 2, y: y - height / 2, width, height });
        const free = (at: RoutePoint) => { const box = boxAt(at); return !taken.some(other => overlap(box, other)); };
        const stretches = points.slice(1).map((to, at) => ({ from: points[at], to })).sort((a, b) => lengthOf(b) - lengthOf(a));
        const along = stretches.flatMap(({ from, to }) => [0.5, 0.3, 0.7, 0.15, 0.85].map(share => ({ x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share })));
        const at = along.find(free) ?? labelPoint(points);
        found.set(id, at);
        taken.push(boxAt(at));
    }
    return found;
}
/** Roughly how wide a character of a line's name is, and how tall the name. */
const LABEL_CHAR = 6.4, LABEL_LINE = 14;
const lengthOf = ({ from, to }: { from: RoutePoint; to: RoutePoint }) => Math.abs(from.x - to.x) + Math.abs(from.y - to.y);
const overlap = (a: CoreBox, b: CoreBox) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** The outline of a mark whose tip is at `tip`, on a line that comes from `from`. */
export function markPath(mark: CoreEndMark, tip: RoutePoint, from: RoutePoint): string {
    if (mark === 'none') return '';
    const length = Math.hypot(tip.x - from.x, tip.y - from.y) || 1;
    const ux = (from.x - tip.x) / length, uy = (from.y - tip.y) / length;
    const at = (back: number, aside: number) => `${round(tip.x + ux * back - uy * aside)},${round(tip.y + uy * back + ux * aside)}`;
    if (mark === 'diamond') return `M${at(0, 0)} L${at(8, 5)} L${at(16, 0)} L${at(8, -5)} Z`;
    return `M${at(10, 5)} L${at(0, 0)} L${at(10, -5)}${mark === 'arrow' ? ' Z' : ''}`;
}
const round = (value: number) => Math.round(value * 100) / 100;

export interface EdgeLineProps { edge: CoreEdge; points: readonly RoutePoint[]; /** Where its name goes; the middle of its longest stretch when left out. */ labelAt?: RoutePoint; selected?: boolean }

/** One line with its marks and its name. */
export function EdgeLine({ edge, points, labelAt, selected = false }: EdgeLineProps) {
    if (points.length < 2) return null;
    const color = edge.color ?? COLOR.muted, at = labelAt ?? labelPoint(points);
    const mark = (kind: CoreEndMark, tip: RoutePoint, from: RoutePoint) => kind !== 'none'
        && <path d={markPath(kind, tip, from)} fill={kind === 'open' ? 'none' : color} stroke={color} strokeWidth={1.5} strokeLinejoin="round" />;
    return <g>
        {edge.title && <title>{edge.title}</title>}
        <BaseEdge path={points.map((point, index) => `${index ? 'L' : 'M'}${point.x},${point.y}`).join(' ')}
            style={{ stroke: color, strokeWidth: selected ? EDGE.hoverWidth : EDGE.defaultWidth, strokeDasharray: dashOf(edge.line) }}
            label={edge.label} labelX={at.x} labelY={at.y} labelShowBg labelBgPadding={EDGE.labelBgPadding} labelBgBorderRadius={EDGE.labelBgRadius}
            labelBgStyle={EDGE.labelBgStyle} labelStyle={{ fill: COLOR.secondary, fontSize: 12 }} />
        {mark(edge.sourceMark ?? 'none', points[0], points[1])}
        {mark(edge.targetMark ?? 'arrow', points[points.length - 1], points[points.length - 2])}
    </g>;
}

/** `EdgeLine` as React Flow draws an edge: the line and its route come in the edge's data. */
export function RoutedEdge({ data, selected }: EdgeProps) {
    const { edge, points, labelAt } = data as unknown as EdgeLineProps;
    return <EdgeLine edge={edge} points={points} labelAt={labelAt} selected={selected} />;
}
