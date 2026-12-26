// ─── What the diagram core draws ─────────────────────────────────────────────
//
// Plain boxes, ports and lines. Nothing here knows what a diagram is of: an adapter (`diagram/adapters/`) reads a
// model and answers with a `CoreGraph`, and everything in this folder draws one. Colours, words and marks are the
// adapter's to decide; the core only draws what it is told.
// ─────────────────────────────────────────────────────────────────────────────

export type CoreSide = 'left' | 'right' | 'top' | 'bottom';
export type CoreLine = 'solid' | 'dashed' | 'dotted';

const DASH: Record<CoreLine, string | undefined> = { solid: undefined, dashed: '7 5', dotted: '2 4' };
/** The dash pattern a line style is drawn with, on every diagram and in its key. */
export const dashOf = (line: CoreLine = 'solid') => DASH[line];
/** What an end of a line carries: a filled arrowhead, an open one, a filled diamond (a whole and its part), or nothing. */
export type CoreEndMark = 'none' | 'arrow' | 'open' | 'diamond';

/**
 * How a node is drawn. `block` and `rounded` are boxes that can hold ports, compartments and other nodes
 * (`BlockNode`); the rest are the symbols of a flow (`FlowNode`).
 */
export type CoreShape = 'block' | 'rounded' | 'step' | 'signalIn' | 'signalOut' | 'diamond' | 'bar' | 'start' | 'end' | 'stop';

/** A short tag on a node. */
export interface CoreBadge { label: string; color?: string; title?: string }

/** A titled list inside a block. */
export interface CoreSection { title: string; entries: readonly string[] }

export interface CorePort {
    id: string;
    label: string;
    /** The wall it sits on. Left out, an `in` port sits on the left and any other on the right. */
    side?: CoreSide;
    direction?: 'in' | 'out' | 'inout';
    color?: string;
    /** The port this one is nested in: drawn smaller, right after it on the same wall. */
    parentId?: string;
}

export interface CoreNode {
    id: string;
    label: string;
    shape?: CoreShape;
    /** The line over the name. */
    caption?: string;
    /** The symbol before the name. */
    glyph?: string;
    color?: string;
    title?: string;
    /** The node this one is drawn inside. */
    parentId?: string;
    ports?: readonly CorePort[];
    badges?: readonly CoreBadge[];
    sections?: readonly CoreSection[];
    /** There is something to open inside it. */
    drillable?: boolean;
    /** Its size, when the content should not decide it. */
    width?: number;
    height?: number;
}

export interface CoreEdge {
    id: string;
    source: string;
    target: string;
    sourcePort?: string;
    targetPort?: string;
    label?: string;
    title?: string;
    color?: string;
    line?: CoreLine;
    sourceMark?: CoreEndMark;
    /** An arrowhead unless said otherwise. */
    targetMark?: CoreEndMark;
}

export interface CoreLegendEntry {
    /** What is chosen when the entry is. */
    value: string;
    label: string;
    color: string;
    /** Drawn as a filled box unless said otherwise. */
    mark?: 'box' | 'line';
    line?: CoreLine;
    description?: string;
}
export interface CoreLegend { title?: string; entries: readonly CoreLegendEntry[] }

export interface CoreGraph {
    nodes: readonly CoreNode[];
    edges: readonly CoreEdge[];
    legend?: CoreLegend;
    /** Which way the drawing reads. */
    direction?: 'right' | 'down';
    /** The order siblings are listed in means something: keep it when they are placed. */
    ordered?: boolean;
}

/** A node's place, measured from the node that holds it (from the drawing's corner when none does). */
export interface CoreBox { x: number; y: number; width: number; height: number }
export type CoreLayout = ReadonlyMap<string, CoreBox>;

/** Whether a node is drawn as a block (which can hold things) rather than a flow symbol. */
export const isBlockShape = (shape: CoreShape | undefined): boolean => shape === undefined || shape === 'block' || shape === 'rounded';

/** The nodes inside each node, in the order they are listed; `undefined` holds those inside nothing on the drawing. */
export function childrenByParent(nodes: readonly CoreNode[]): Map<string | undefined, CoreNode[]> {
    const ids = new Set(nodes.map(node => node.id));
    const map = new Map<string | undefined, CoreNode[]>();
    for (const node of nodes) {
        const parent = node.parentId !== undefined && ids.has(node.parentId) && node.parentId !== node.id ? node.parentId : undefined;
        const held = map.get(parent);
        if (held) held.push(node); else map.set(parent, [node]);
    }
    return map;
}

/** The nodes a node sits inside, nearest first. */
export function ancestorsOf(id: string, parentOf: ReadonlyMap<string, string | undefined>): string[] {
    const path: string[] = [];
    for (let at = parentOf.get(id); at !== undefined && !path.includes(at); at = parentOf.get(at)) path.push(at);
    return path;
}

export const parentsOf = (nodes: readonly CoreNode[]): Map<string, string | undefined> => {
    const ids = new Set(nodes.map(node => node.id));
    return new Map(nodes.map(node => [node.id, node.parentId !== undefined && ids.has(node.parentId) ? node.parentId : undefined]));
};
