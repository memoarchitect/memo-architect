import { memo } from 'react';
import { Handle, NodeResizer, Position, type NodeProps } from '@xyflow/react';
import { ControlIcon } from '../components/TraceControls';
import { PersonGlyph } from './PersonGlyph';
import { COLOR } from '../styles/tokens';
import { inkColor, kindColor } from '../lib/element-colors';

interface ContextNodeData extends Record<string, unknown> {
    label: string;
    kind?: string;
    category?: 'person' | 'system' | 'environment' | 'constraint';
    minWidth?: number;
    minHeight?: number;
}

/** A box in the colour of its element's kind: the outline, a pale ground, and words that read on it. */
const boxColors = (kind: string | undefined) => {
    const color = kindColor(kind);
    return { border: color, fill: `color-mix(in srgb, ${color} 10%, #FFFFFF)`, ink: inkColor(color) };
};

const hiddenHandle = { opacity: 0, width: 1, height: 1 };

/**
 * Resize affordance shared by the two semantic context nodes, matching the
 * handles used on interconnection parts so resizing feels the same wherever a
 * block can be resized. The boundary marker is deliberately excluded: it is a
 * drawn scope, not an element, and has nothing to size against.
 */
function ContextResizer({ nodeId, selected, data }: {
    nodeId: string;
    selected: boolean;
    data: ContextNodeData;
}) {
    return <NodeResizer
        nodeId={nodeId}
        isVisible={selected}
        minWidth={data.minWidth ?? 140}
        minHeight={data.minHeight ?? 64}
        color={kindColor(data.kind)}
        lineStyle={{ borderWidth: 1 }}
        handleStyle={{ width: 10, height: 10, borderRadius: 2 }}
    />;
}

function Handles() {
    return <>
        <Handle type="target" position={Position.Left} style={hiddenHandle} />
        <Handle type="source" position={Position.Right} style={hiddenHandle} />
        <Handle type="target" position={Position.Top} style={hiddenHandle} />
        <Handle type="source" position={Position.Bottom} style={hiddenHandle} />
    </>;
}

/** The system-of-interest is deliberately a black box in a context diagram. */
export const ContextSystemNode = memo(function ContextSystemNode({ id, data, selected }: NodeProps) {
    const d = data as ContextNodeData;
    const { border, fill, ink } = boxColors(d.kind);
    return <div className="memo-context-system-node" style={{
        width: '100%', height: '100%', boxSizing: 'border-box', display: 'grid', placeItems: 'center',
        padding: '14px 18px', textAlign: 'center', border: `2px solid ${border}`, borderRadius: 10,
        background: fill, color: COLOR.primary, fontSize: 15, fontWeight: 700, lineHeight: 1.25,
        boxShadow: '0 2px 7px rgba(15, 23, 42, 0.12)',
    }}>
        <ContextResizer nodeId={id} selected={Boolean(selected)} data={d} />
        <span className="memo-context-system-content"><span className="memo-context-node-icon" aria-hidden="true">{ControlIcon.system}</span><span><small style={{ display: 'block', marginBottom: 5, color: ink, fontSize: 10, letterSpacing: '.08em' }}>SYSTEM OF INTEREST</small>{d.label}</span></span>
        <Handles />
    </div>;
});

/** An entity deliberately outside the system boundary. */
export const ContextExternalNode = memo(function ContextExternalNode({ id, data, selected }: NodeProps) {
    const d = data as ContextNodeData;
    const { border, fill, ink } = boxColors(d.kind);
    const tag = { environment: 'ENVIRONMENT', person: 'ACTOR', constraint: 'CONSTRAINT', system: 'EXTERNAL SYSTEM' }[d.category ?? 'system'];
    return <div className={`memo-context-external-node memo-context-external-node--${d.category ?? 'system'}`} style={{
        width: '100%', height: '100%', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3,
        padding: '10px 14px', textAlign: 'center', border: `1.5px solid ${border}`, borderRadius: 10,
        background: fill, color: COLOR.primary, fontSize: 13, fontWeight: 650, lineHeight: 1.25,
    }}>
        <ContextResizer nodeId={id} selected={Boolean(selected)} data={d} />
        {d.category === 'person' ? <PersonGlyph size={25} color={ink} /> : <span className="memo-context-node-icon" aria-hidden="true">
            {d.category === 'environment' ? ControlIcon.location : ControlIcon.system}
        </span>}
        <span><small style={{ display: 'block', marginBottom: 4, color: ink, fontSize: 9, letterSpacing: '.07em' }}>{tag}</small>{d.label}</span>
        <Handles />
    </div>;
});

/** A visual scope marker, not a semantic element and therefore non-interactive. */
export const ContextBoundaryNode = memo(function ContextBoundaryNode({ id, data, selected }: NodeProps) {
    const d = data as ContextNodeData;
    const { border, ink } = boxColors(d.kind);
    return <div className="memo-context-boundary-node" style={{
        width: '100%', height: '100%', boxSizing: 'border-box', border: `2px var(--context-frame-style, solid) ${border}`, borderRadius: 12,
        background: `color-mix(in srgb, ${border} 4%, transparent)`, padding: '12px 16px', color: ink, fontSize: 12,
        fontWeight: 750, letterSpacing: '.04em',
    }}>
        {/* The scope is drawn, not modeled, but it is still the frame everything
            in the diagram is read against, so it is sized and placed like any
            other block. Its floor is the system of interest plus the padding
            the template lays out around it — shrinking past that would clip the
            black box it exists to contain. */}
        <NodeResizer
            nodeId={id}
            isVisible={Boolean(selected)}
            minWidth={d.minWidth ?? 240}
            minHeight={d.minHeight ?? 140}
            color={border}
            lineStyle={{ borderWidth: 1 }}
            handleStyle={{ width: 10, height: 10, borderRadius: 2 }}
        />
        <span style={{ display: 'block', marginLeft: '54%', whiteSpace: 'nowrap' }}>{d.label}</span>
    </div>;
});
