// A nested drawing read one level at a time: what the thing in focus holds, how it is joined, and the way down into
// each part and back up. The drawing is `diagram/core`'s canvas; which things there are, and the graph of a level, are
// the caller's.

import { useMemo, useState, type ReactNode } from 'react';
import { CanvasShell, type CanvasShellProps, type CoreGraph } from '../../diagram/core';
import './ui-core.css';

export interface DrillDownCanvasProps<N> extends Pick<CanvasShellProps, 'selectedId' | 'onSelectEdge' | 'layout' | 'route' | 'tools'> {
    label: string;
    /** The outermost level. */
    root: N;
    idOf: (node: N) => string;
    labelOf: (node: N) => string;
    childrenOf: (node: N) => readonly N[];
    /** The drawing of one level. */
    graphOf: (focus: N) => CoreGraph;
    /** The ids from below the root down to the level shown, when the caller keeps them (in the address, say). */
    path?: readonly string[];
    onPath?: (path: readonly string[]) => void;
    onSelect?: (id: string) => void;
    empty?: ReactNode;
}

/** The nodes a path leads through, the root first; it stops at the first step the tree does not have. */
export function followPath<N>(root: N, path: readonly string[], idOf: (node: N) => string, childrenOf: (node: N) => readonly N[]): N[] {
    const trail = [root];
    for (const id of path) {
        const next = childrenOf(trail[trail.length - 1]).find(child => idOf(child) === id);
        if (next === undefined) break;
        trail.push(next);
    }
    return trail;
}

export function DrillDownCanvas<N>({ label, root, idOf, labelOf, childrenOf, graphOf, path, onPath, onSelect, empty = 'It holds nothing to draw.', tools, ...canvas }: DrillDownCanvasProps<N>) {
    const [own, setOwn] = useState<readonly string[]>([]);
    const trail = followPath(root, path ?? own, idOf, childrenOf);
    const steps = trail.slice(1).map(idOf);
    const focus = trail[trail.length - 1];
    const go = (next: readonly string[]) => { if (path === undefined) setOwn(next); onPath?.(next); };

    const graph = useMemo((): CoreGraph => {
        const opens = new Set(childrenOf(focus).filter(child => childrenOf(child).length > 0).map(idOf));
        const drawn = graphOf(focus);
        return { ...drawn, nodes: drawn.nodes.map(node => opens.has(node.id) ? { ...node, drillable: true } : node) };
    }, [focus, graphOf, childrenOf, idOf]);

    return <CanvasShell {...canvas} graph={graph} label={`${label}: ${labelOf(focus)}`} onSelect={onSelect} empty={empty} onOpen={id => go([...steps, id])}
        path={trail.map(node => ({ id: idOf(node), label: labelOf(node) }))} onCrumb={id => go(steps.slice(0, trail.findIndex(node => idOf(node) === id)))}
        tools={<div className="uc-drill-tools">
            {steps.length > 0 && <button type="button" className="ui-pill" onClick={() => go(steps.slice(0, -1))}>Up one level</button>}
            {tools}
        </div>} />;
}
