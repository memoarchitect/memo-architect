import { CONTEXT_CAPTION_WIDTH } from './templates/layout-rules';
import { memo } from 'react';
import { BaseEdge, EdgeLabelRenderer, type EdgeProps } from '@xyflow/react';
import { useConnectorHighlighted, useConnectorHoverActive } from './connector-hover';

type Point = { x: number; y: number };

function orthogonalPath(points: Point[], radius = 0): string {
    if (points.length < 2) return '';
    if (radius === 0 || points.length === 2) return `M ${points.map(point => `${point.x},${point.y}`).join(' L ')}`;
    let path = `M ${points[0].x},${points[0].y}`;
    for (let index = 1; index < points.length - 1; index++) {
        const previous = points[index - 1], point = points[index], next = points[index + 1];
        const before = Math.min(radius, Math.abs(point.x - previous.x) / 2 + Math.abs(point.y - previous.y) / 2);
        const after = Math.min(radius, Math.abs(next.x - point.x) / 2 + Math.abs(next.y - point.y) / 2);
        const entry = { x: point.x + Math.sign(previous.x - point.x) * before, y: point.y + Math.sign(previous.y - point.y) * before };
        const exit = { x: point.x + Math.sign(next.x - point.x) * after, y: point.y + Math.sign(next.y - point.y) * after };
        path += ` L ${entry.x},${entry.y} Q ${point.x},${point.y} ${exit.x},${exit.y}`;
    }
    const last = points[points.length - 1];
    return `${path} L ${last.x},${last.y}`;
}

/** Hollow triangle arrowhead for UML generalization edges. */
function GeneralizationArrowhead({ id, stroke, strokeWidth }: { id: string; stroke: string; strokeWidth: number }) {
    const markerId = `gen-arrow-${id}`;
    return <defs>
        <marker id={markerId} viewBox="0 0 14 14" refX="13" refY="7"
            markerWidth="14" markerHeight="14" orient="auto-start-reverse"
            markerUnits="userSpaceOnUse">
            <path d="M 1,1 L 13,7 L 1,13 Z" fill="white" stroke={stroke} strokeWidth={strokeWidth} />
        </marker>
    </defs>;
}

export const UseCaseEdge = memo(function UseCaseEdge(props: EdgeProps) {
    // Unrelated associations are dimmed by ConnectorHoverStyles; this edge adds
    // the ornament for the one being traced.
    const highlighted = useConnectorHighlighted(props.id, [props.source, props.target]);
    const labelDimmed = useConnectorHoverActive() && !highlighted;
    const routing = (props.data?.routing as string | undefined) ?? 'rounded';
    const relType = (props.data?.relType as string | undefined) ?? '';
    const isSpecialization = relType === 'specialization';
    const routed = Array.isArray(props.data?.points) ? props.data.points as Point[] : [];
    const points = routed.length >= 2 ? routed : [{ x: props.sourceX, y: props.sourceY }, { x: props.targetX, y: props.targetY }];
    const cornerRadius = routing === 'elbow' ? 0 : routing === 'rounded' ? 16 : routing === 'curved' ? 30 : 42;
    // Straight means ONE SEGMENT between the routed endpoints — not a line
    // between React Flow's handle centres. A template that computed where a
    // connector meets each box (a context spoke lands on the hull, not on a
    // handle) had that work thrown away here, and the line jumped to whichever
    // handle React Flow picked.
    const path = routing === 'straight'
        ? `M ${points[0].x},${points[0].y} L ${points[points.length - 1].x},${points[points.length - 1].y}`
        : orthogonalPath(points, cornerRadius);
    // A template that placed all its labels together supplies the point; a lone
    // edge falls back to its own midpoint.
    const last = points[points.length - 1];
    const middle = (props.data?.labelPoint as Point | undefined)
        ?? (routing === 'straight' ? { x: (points[0].x + last.x) / 2, y: (points[0].y + last.y) / 2 } : undefined)
        ?? points[Math.floor(points.length / 2)]
        ?? { x: (props.sourceX + props.targetX) / 2, y: (props.sourceY + props.targetY) / 2 };
    const stroke = String(props.style?.stroke ?? '#64748B');
    const baseWidth = Number(props.style?.strokeWidth ?? 1.5);
    const markerId = isSpecialization ? `gen-arrow-${props.id}` : undefined;
    return <>
        {isSpecialization && <GeneralizationArrowhead id={props.id} stroke={stroke} strokeWidth={baseWidth} />}
        {highlighted && (
            <path
                d={path}
                fill="none"
                stroke={stroke}
                strokeOpacity={0.22}
                strokeWidth={baseWidth + 9}
                strokeLinecap="round"
                pointerEvents="none"
            />
        )}
        <BaseEdge
            path={path}
            markerEnd={markerId ? `url(#${markerId})` : undefined}
            style={highlighted ? { ...props.style, strokeWidth: baseWidth + 1.4 } : props.style}
        />
        {props.label && <EdgeLabelRenderer>
            <div className={props.data?.contextInteraction ? 'nodrag nopan memo-context-edge-label' : 'nodrag nopan'} style={{
                position: 'absolute', transform: `translate(-50%, -50%) translate(${middle.x}px,${middle.y}px)`,
                ...(props.data?.contextInteraction ? {
                    maxWidth: CONTEXT_CAPTION_WIDTH, whiteSpace: 'normal', textAlign: 'center', overflowWrap: 'anywhere',
                } as const : {}),
                background: '#FFFFFF', padding: '2px 5px', borderRadius: 3,
                color: highlighted ? '#0F172A' : '#334155', fontSize: 12, pointerEvents: 'all',
                fontWeight: highlighted ? 700 : undefined,
                // The label renders through a portal, out of reach of the
                // shared dimming rule.
                opacity: labelDimmed ? 0.25 : 1,
            }}>{props.label as string}</div>
        </EdgeLabelRenderer>}
    </>;
});
