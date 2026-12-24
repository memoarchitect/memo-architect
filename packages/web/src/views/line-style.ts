// ─── Line style ──────────────────────────────────────────────────────────────
//
// How a view draws one connector's line: the colour, width and dashes a person
// saved for it, over what the diagram draws when nobody chose.
// ─────────────────────────────────────────────────────────────────────────────

import type { Edge } from '@xyflow/react';
import type { DiagramLayout } from '@engine/browser';
import { dashOf } from '../diagram/core/graph';

export type SavedLine = DiagramLayout['edges'][string];

/** The parts of an edge that its line style decides. */
export type DrawnLine = Pick<Edge, 'style' | 'markerEnd' | 'markerStart' | 'label'>;

export const lineOf = ({ style, markerEnd, markerStart, label }: DrawnLine): DrawnLine => ({ style, markerEnd, markerStart, label });

/** The edge with its saved line over the one it was drawn with. An arrowhead takes the colour of its line. */
export function withSavedLine(edge: Edge, saved: SavedLine | undefined): Edge {
    if (!saved) return edge;
    const { color, strokeWidth, style, labelVisible } = saved;
    const marker = (mark: Edge['markerEnd']) => color && typeof mark === 'object' ? { ...mark, color } : mark;
    return {
        ...edge,
        style: {
            ...edge.style,
            ...(color ? { stroke: color } : {}),
            ...(strokeWidth ? { strokeWidth } : {}),
            ...(style ? { strokeDasharray: dashOf(style) } : {}),
        },
        ...(edge.markerEnd ? { markerEnd: marker(edge.markerEnd) } : {}),
        ...(edge.markerStart ? { markerStart: marker(edge.markerStart) } : {}),
        // An interconnection line reads the choice itself, so that its label can be shown again at once.
        ...(labelVisible === false && edge.type !== 'interconnectionEdge' ? { label: undefined } : {}),
    };
}
