// The inside of a system, one level at a time: its parts, their ports and what runs between them, and the way down into
// each, from the system of systems to a board or a module. `DrillDownCanvas` draws and navigates it, `structureTree`
// says what holds what, and the internal block diagram's adapter reads the ports and the lines.

import { useCallback, useMemo, type ReactNode } from 'react';
import type { MemoElement } from '@engine/browser';
import { ibdGraph } from '../../diagram/adapters';
import type { BreakdownBranch } from '../../lib/breakdown';
import { structureTree } from '../../lib/structure-tree';
import { useModelStore } from '../../store/model-store';
import { DrillDownCanvas, type DrillDownCanvasProps } from '../ui-core';

export interface ModelDrillDownCanvasProps extends Pick<DrillDownCanvasProps<MemoElement>, 'path' | 'onPath' | 'selectedId' | 'onSelectEdge' | 'layout' | 'route' | 'tools'> {
    label?: string;
    /** The outermost level: a system of systems, a system, or any part. */
    rootId: string;
    /** Only the logical parts, or the hardware or software that realizes them. */
    branch?: BreakdownBranch;
    /** The relationship types drawn as lines; every one that ends at a port, and every connector, when left out. */
    connectors?: readonly string[];
    onSelect?: (element: MemoElement) => void;
    empty?: ReactNode;
}

const idOf = (element: MemoElement) => element.id;
const labelOf = (element: MemoElement) => element.name;

export function ModelDrillDownCanvas({ label = 'Structure', rootId, branch, connectors, onSelect, empty = 'This element is not in the model.', ...canvas }: ModelDrillDownCanvasProps) {
    const model = useModelStore(state => state.model);
    const tree = useMemo(() => model ? structureTree(model, branch) : undefined, [model, branch]);
    const childrenOf = useCallback((element: MemoElement) => tree?.childrenOf(element.id) ?? [], [tree]);
    // Types listed inline are compared by what they say, so the drawing is not laid out again on every render.
    const wanted = connectors?.join('\n');
    const graphOf = useCallback((element: MemoElement) => ibdGraph(model!, { focus: element.id, depth: 1, tree, connectors: wanted?.split('\n') }), [model, tree, wanted]);
    // One hardware or software system realizes a system: it is the outermost level, not a part of the system.
    const tops = tree?.topsOf(rootId) ?? [];
    const root = tree?.elements.get(tops.length === 1 ? tops[0] : rootId);
    if (!model || !root) return <p className="uc-empty" role="status">{empty}</p>;
    // Another root or family starts at its top.
    return <DrillDownCanvas key={`${rootId} ${branch ?? ''}`} {...canvas} label={label} root={root} idOf={idOf} labelOf={labelOf} childrenOf={childrenOf} graphOf={graphOf}
        onSelect={onSelect && (id => { const element = model.elements[id]; if (element) onSelect(element); })} />;
}
