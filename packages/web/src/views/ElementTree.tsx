// ─── The trees on an element's page ──────────────────────────────────────────
//
// An element's functions, and what it is made of in one branch (Logical, Hardware, Software), as a tree that takes new
// children. Any page can show one: give it the element. Where the model cannot be written the same tree only reads.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo } from 'react';
import type { MemoModelDTO } from '@engine/browser';
import { GrowingTree } from '../components/ui/DecompositionTree';
import { breakdownGrowth, breakdownNodes, readBreakdown, type BreakdownBranch } from '../lib/breakdown';
import { functionGrowth, functionNodes } from '../lib/function-growth';
import type { ExploreFunctionTreeNode } from '../lib/hierarchy-explore';
import { useGuideEvaluation } from '../lib/use-guide';
import { useModelStore } from '../store/model-store';

const useWritable = () => useModelStore(state => state.connected && !state.pinned);

export function FunctionTree({ model, id, name, workspace, isFunction = false, functions, parent, filtered = false, onSelect }: {
    model: MemoModelDTO; id: string; name: string;
    /** The system the functions belong to; without one the tree only reads. */
    workspace?: string;
    /** The element is itself a function, so what is added is part of it. */
    isFunction?: boolean;
    functions: readonly ExploreFunctionTreeNode[];
    parent?: { id: string; label: string } | null;
    filtered?: boolean;
    onSelect: (id: string) => void;
}) {
    const writable = useWritable();
    const guide = useModelStore(state => state.guide);
    // The method says what a function may be allocated to, so it is read before anything can be added.
    useGuideEvaluation();
    const branches = useMemo(() => functionNodes(functions), [functions]);
    const growth = useMemo(() => writable && workspace ? functionGrowth(model, id, workspace, isFunction) : undefined, [writable, guide, model, id, workspace, isFunction]); // eslint-disable-line react-hooks/exhaustive-deps
    return <GrowingTree key={id} rootLabel={name} parent={parent} branches={branches} growth={growth} openAll={filtered} onSelect={onSelect}
        empty={filtered ? 'No function matches.' : isFunction ? 'No subfunctions yet.' : 'No functions yet.'} />;
}

export function PartTree({ model, id, name, branch, parent, onSelect }: { model: MemoModelDTO; id: string; name: string; branch: BreakdownBranch; parent?: { id: string; label: string } | null; onSelect: (id: string) => void }) {
    const writable = useWritable();
    const breakdown = useMemo(() => readBreakdown(model, id, branch), [model, id, branch]);
    const branches = useMemo(() => breakdownNodes(breakdown), [breakdown]);
    const growth = useMemo(() => writable ? breakdownGrowth(model, id, branch, breakdown) : undefined, [writable, model, id, branch, breakdown]);
    return <GrowingTree key={`${id}:${branch}`} rootLabel={name} parent={parent} branches={branches} growth={growth} onSelect={onSelect} empty="No parts yet." />;
}
