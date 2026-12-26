// Where the nodes of a graph go. Layered, by the layout providers the app already has (`diagram/layout-providers.ts`),
// or a plain grid for nodes with nothing between them. The answer is places only; drawing them is the shell's.

import { DEFAULT_LAYOUT_PROVIDER_ID, type LayoutGraphNode } from '../layout-provider';
import { runLayoutProvider } from '../layout-providers';
import { headerHeight, nodeSize } from './block-metrics';
import { ancestorsOf, childrenByParent, parentsOf, type CoreBox, type CoreGraph, type CoreLayout, type CoreNode } from './graph';

export type LayoutMode = 'layered' | 'grid';
export interface LayoutOptions {
    /** Left out: a grid when no line joins two nodes, else layered. */
    mode?: LayoutMode;
    /** One of the registered layout providers, for the layered mode. */
    providerId?: string;
    signal?: AbortSignal;
}

const GAP = 40;
/** The width of one letter of a line's label, and the most room a long label is given. */
const LABEL_CHAR = 7, LABEL_ROOM = 220;
/** Room between a node's walls and what it holds: more where it has ports, whose names are written there. */
const insetOf = (node: CoreNode) => node.ports?.length ? 76 : 36;

/** Places every node of the graph. A node that holds others is grown around them, below its own header. */
export async function layoutGraph(graph: CoreGraph, options: LayoutOptions = {}): Promise<CoreLayout> {
    if (graph.nodes.length === 0) return new Map();
    const mode = options.mode ?? (graph.edges.some(edge => edge.source !== edge.target) ? 'layered' : 'grid');
    return mode === 'grid' ? gridLayout(graph) : layeredLayout(graph, options);
}

/** Rows of nodes, as near square as they go, inside each node that holds some. */
export function gridLayout(graph: CoreGraph): CoreLayout {
    const children = childrenByParent(graph.nodes);
    const placed = new Map<string, CoreBox>();
    const pack = (nodes: readonly CoreNode[], left: number, top: number): { right: number; bottom: number } => {
        const columns = Math.ceil(Math.sqrt(nodes.length));
        let y = top, right = left;
        for (let start = 0; start < nodes.length; start += columns) {
            let x = left, tallest = 0;
            for (const node of nodes.slice(start, start + columns)) {
                const size = sizeWith(node);
                placed.set(node.id, { x, y, ...size });
                x += size.width + GAP;
                tallest = Math.max(tallest, size.height);
            }
            right = Math.max(right, x - GAP);
            y += tallest + GAP;
        }
        return { right, bottom: y - GAP };
    };
    const sizeWith = (node: CoreNode) => {
        const own = nodeSize(node), held = children.get(node.id), inset = insetOf(node);
        if (!held) return own;
        const inner = pack(held, inset, headerHeight(node, own.width) + GAP / 2);
        return { width: Math.max(own.width, inner.right + inset), height: Math.max(own.height, inner.bottom + inset) };
    };
    pack(children.get(undefined) ?? [], 0, 0);
    return placed;
}

async function layeredLayout(graph: CoreGraph, { providerId = DEFAULT_LAYOUT_PROVIDER_ID, signal }: LayoutOptions): Promise<CoreLayout> {
    const children = childrenByParent(graph.nodes), parents = parentsOf(graph.nodes);
    // A line between a node and one inside it says nothing about where either goes.
    const inside = (outer: string, inner: string) => ancestorsOf(inner, parents).includes(outer);
    const edges = graph.edges.filter(edge => edge.source !== edge.target && parents.has(edge.source) && parents.has(edge.target)
        && !inside(edge.source, edge.target) && !inside(edge.target, edge.source));
    // ELK 0.9.3 throws when it is to keep the listed order and a line crosses the wall of a block.
    const listed = edges.every(edge => parents.get(edge.source) === parents.get(edge.target));
    // Between columns a label is written along the line, so the gap has room for the longest and a stretch of line either side.
    const longest = graph.direction === 'down' ? 0 : Math.max(0, ...edges.map(edge => edge.label?.length ?? 0));
    const between = Math.max(GAP * 2, Math.min(longest * LABEL_CHAR, LABEL_ROOM) + GAP * 1.5);
    const rules: Record<string, string> = {
        'elk.algorithm': 'layered',
        'elk.direction': graph.direction === 'down' ? 'DOWN' : 'RIGHT',
        'elk.spacing.nodeNode': String(GAP),
        'elk.layered.spacing.nodeNodeBetweenLayers': String(between),
        ...(listed ? { 'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES' } : {}),
        ...(listed && graph.ordered ? { 'elk.layered.crossingMinimization.forceNodeModelOrder': 'true' } : {}),
    };
    const toGraph = (node: CoreNode): LayoutGraphNode => {
        const size = nodeSize(node), held = children.get(node.id), inset = insetOf(node);
        if (!held) return { id: node.id, ...size };
        return {
            id: node.id, children: held.map(toGraph),
            layoutOptions: {
                ...rules,
                'elk.padding': `[top=${headerHeight(node, size.width) + GAP / 2},left=${inset},bottom=36,right=${inset}]`,
                'elk.nodeSize.constraints': 'MINIMUM_SIZE', 'elk.nodeSize.minimum': `(${size.width},${size.height})`,
            },
        };
    };
    const result = await runLayoutProvider({
        id: '__graph', children: (children.get(undefined) ?? []).map(toGraph),
        edges: edges.map(edge => ({ id: edge.id, sources: [edge.source], targets: [edge.target] })),
        layoutOptions: { ...rules, 'elk.hierarchyHandling': 'INCLUDE_CHILDREN' },
    }, { providerId, signal });
    const placed = new Map<string, CoreBox>();
    const read = (node: LayoutGraphNode) => {
        placed.set(node.id, { x: node.x ?? 0, y: node.y ?? 0, width: node.width ?? 0, height: node.height ?? 0 });
        node.children?.forEach(read);
    };
    result.children?.forEach(read);
    return placed;
}
