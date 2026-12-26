// A block: its name, tags and lists, the ports on its walls, and room for the blocks it holds. Clicking it chooses it;
// a block with something inside also has a button that opens it.

import type { CSSProperties, KeyboardEvent } from 'react';
import { inkColor } from '../../lib/ink-color';
import { COLOR } from '../../styles/tokens';
import { headerHeight, placePorts, type PlacedPort } from './block-metrics';
import type { CoreBox, CoreNode } from './graph';
import './diagram-core.css';

export interface CoreNodeProps {
    node: CoreNode;
    box: Pick<CoreBox, 'width' | 'height'>;
    selected?: boolean;
    /** Other nodes are drawn inside it. */
    holds?: boolean;
    onSelect?: (id: string) => void;
    /** Open what is inside; offered on a node that is `drillable`. */
    onOpen?: (id: string) => void;
    onSelectPort?: (portId: string, nodeId: string) => void;
}

/** The colour a node is drawn in, as the CSS reads it. */
export const nodeColors = (color: string = COLOR.muted) => ({ '--node': color, '--node-ink': inkColor(color) }) as CSSProperties;

/** What makes a node a thing to choose, by pointer or by keyboard. */
export function chooseProps(id: string, label: string, selected: boolean, onSelect?: (id: string) => void) {
    if (!onSelect) return { role: 'group', 'aria-label': label };
    return {
        role: 'button', tabIndex: 0, 'aria-label': label, 'aria-pressed': selected,
        onClick: () => onSelect(id),
        onKeyDown: (event: KeyboardEvent) => {
            if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return;
            event.preventDefault();
            onSelect(id);
        },
    };
}

export function BlockNode({ node, box, selected = false, holds = false, onSelect, onOpen, onSelectPort }: CoreNodeProps) {
    return <div className="dc-block" data-shape={node.shape ?? 'block'} data-selected={selected} data-holds={holds} title={node.title}
        style={{ ...nodeColors(node.color), width: box.width, height: box.height }}>
        <div className="dc-block-face" {...chooseProps(node.id, node.label, selected, onSelect)}>
            <div className="dc-block-head" style={{ minHeight: holds ? headerHeight(node, box.width) : undefined }}>
                {node.caption && <span className="dc-caption">{node.caption}</span>}
                <strong>{node.glyph && <span aria-hidden="true" className="dc-glyph">{node.glyph}</span>}{node.label}</strong>
                <NodeBadges node={node} />
                {node.sections?.map(section => <div key={section.title} className="dc-section">
                    <span>{section.title}</span>
                    {section.entries.map((entry, at) => <div key={at} title={entry}>{entry}</div>)}
                </div>)}
            </div>
        </div>
        <OpenButton node={node} onOpen={onOpen} />
        {placePorts(node, box).map(placed => <Port key={placed.port.id} placed={placed} fallback={node.color}
            onSelect={onSelectPort && (() => onSelectPort(placed.port.id, node.id))} />)}
    </div>;
}

export function NodeBadges({ node }: { node: CoreNode }) {
    if (!node.badges?.length) return null;
    return <span className="dc-badges">{node.badges.map((badge, at) =>
        <span key={at} title={badge.title} style={badge.color ? nodeColors(badge.color) : undefined}>{badge.label}</span>)}</span>;
}

export function OpenButton({ node, onOpen }: Pick<CoreNodeProps, 'node' | 'onOpen'>) {
    if (!node.drillable || !onOpen) return null;
    return <button type="button" className="dc-open nodrag" aria-label={`Open ${node.label}`} title={`Open ${node.label}`} onClick={() => onOpen(node.id)}>
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" /></svg>
    </button>;
}

/** Which way a port's arrow points on each wall when things go in; out is the other way about. */
const INWARD = { left: 0, top: 90, right: 180, bottom: 270 } as const;

function Port({ placed: { port, side, x, y, size }, fallback, onSelect }: { placed: PlacedPort; fallback?: string; onSelect?: () => void }) {
    const turn = INWARD[side] + (port.direction === 'out' ? 180 : 0);
    const square = <svg width={size} height={size} viewBox="0 0 14 14" aria-hidden="true">
        <rect x="1" y="1" width="12" height="12" rx="2" className="dc-port-box" />
        {port.direction && <path d={port.direction === 'inout' ? 'M5 4 2.5 7 5 10M9 4l2.5 3L9 10' : 'M5 4l3.5 3L5 10'}
            transform={`rotate(${port.direction === 'inout' ? (side === 'left' || side === 'right' ? 0 : 90) : turn} 7 7)`} className="dc-port-way" />}
    </svg>;
    const place = { style: { ...nodeColors(port.color ?? fallback), left: x - size / 2, top: y - size / 2 }, title: port.label };
    return <span className="dc-port" data-side={side} {...place}>
        {onSelect ? <button type="button" className="nodrag" aria-label={`Port ${port.label}`} onClick={onSelect}>{square}</button> : square}
        <span className="dc-port-name">{port.label}</span>
    </span>;
}
