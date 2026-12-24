// The symbols of a flow: a step, a signal received or sent, a choice, a bar where branches part or meet, and where the
// flow starts and stops. A small symbol has its name beside it.

import { chooseProps, NodeBadges, nodeColors, OpenButton, type CoreNodeProps } from './BlockNode';
import type { CoreShape } from './graph';
import './diagram-core.css';

/** The outline of a shape in a box of this size, for the shapes that are not a plain rounded box. */
export function flowOutline(shape: CoreShape | undefined, width: number, height: number): string | undefined {
    const w = width - 1, h = height - 1, notch = Math.min(18, h / 2);
    if (shape === 'diamond') return `M${width / 2},1 L${w},${height / 2} L${width / 2},${h} L1,${height / 2} Z`;
    if (shape === 'signalIn') return `M1,1 H${w} V${h} H1 L${1 + notch},${height / 2} Z`;
    if (shape === 'signalOut') return `M1,1 H${w - notch} L${w},${height / 2} L${w - notch},${h} H1 Z`;
    return undefined;
}

const SMALL: ReadonlySet<CoreShape> = new Set(['diamond', 'bar', 'start', 'end', 'stop']);

export function FlowNode({ node, box: { width, height }, selected = false, onSelect, onOpen }: CoreNodeProps) {
    const shape = node.shape ?? 'step', outline = flowOutline(shape, width, height), small = SMALL.has(shape);
    const name = <><strong>{node.glyph && <span aria-hidden="true" className="dc-glyph">{node.glyph}</span>}{node.label}</strong></>;
    return <div className="dc-flow" data-shape={shape} data-selected={selected} title={node.title ?? (small ? node.label : undefined)}
        style={{ ...nodeColors(node.color), width, height }}>
        <div className="dc-flow-face" {...chooseProps(node.id, node.label, selected, onSelect)}>
            {outline && <svg className="dc-flow-outline" width={width} height={height} aria-hidden="true"><path d={outline} /></svg>}
            {shape === 'stop' && <svg className="dc-flow-outline" width={width} height={height} aria-hidden="true">
                <circle cx={width / 2} cy={height / 2} r={width / 2 - 1} /><path d={`M${width * 0.28},${height * 0.28} L${width * 0.72},${height * 0.72} M${width * 0.72},${height * 0.28} L${width * 0.28},${height * 0.72}`} />
            </svg>}
            {!small && <span className="dc-flow-text">{node.caption && <span className="dc-caption">{node.caption}</span>}{name}<NodeBadges node={node} /></span>}
        </div>
        {shape === 'diamond' && <span className="dc-flow-aside">{name}</span>}
        <OpenButton node={node} onOpen={onOpen} />
    </div>;
}
