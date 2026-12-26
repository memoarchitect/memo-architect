import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { MemoElement, MemoModelDTO } from '@engine/browser';
import { ExplorerCountBadge } from '../ExplorerCountBadge';
import { COLOR } from '../../styles/tokens';
import { NewPart, type NewKind } from '../../views/PartDrawing';
import { ChevronIcon } from './ChevronIcon';
import './decomposition-tree.css';
import './growing-tree.css';

export interface DecompositionNode {
    id: string;
    label: string;
    meta?: string[];
    /** How many of something it has, as a number in the corner; `title` says of what. */
    count?: { value: number; title: string };
    children?: DecompositionNode[];
}

/** What a tree lets be added to it. The tree asks for the name; the caller writes it to the model. */
export interface TreeGrowth {
    /** What one thing in the tree is called: `function`, `part`. */
    one: string;
    /** What a new child may be, under a node or, with no id, under the root. Empty: it takes none. */
    kindsFor: (id: string | undefined) => readonly NewKind[];
    /** Writes the child and gives back its id once the rebuilt model holds it. */
    add: (name: string, parentId: string | undefined, kind?: string) => Promise<string | void>;
}

export interface DecompositionTreeProps {
    parent?: { id: string; label: string } | null;
    rootLabel: string;
    /** Opens the root too, where it has a page of its own. */
    rootId?: string;
    rootMeta?: string;
    branches: DecompositionNode[];
    onSelect?: (id: string) => void;
    addAction?: { label: string; onClick: () => void } | null;
    /** Share the page's width among the branches, rather than give each a fixed width that may run off the edge. */
    fit?: boolean;
}

const CONTROL_KINDS = new Set([
    'InitialNodeUsage', 'ActionFinalNodeUsage', 'ForkNode', 'JoinNode', 'DecisionNode', 'MergeNode',
]);

function directChildrenOf(model: MemoModelDTO, parentId: string): MemoElement[] {
    const parent = model.elements[parentId];
    if (!parent) return [];
    const seen = new Map<string, MemoElement>();

    // 1. Use case includes (`include use case`)
    if (parent.construct === 'use case' || parent.kind.includes('UseCase')) {
        for (const rel of model.relationships) {
            if (rel.type === 'includesStep' && rel.sourceId === parentId) {
                const target = model.elements[rel.targetId];
                if (target) seen.set(target.id, target);
            }
        }
    }

    // 2. Composes edges (structural / functional decomposition)
    for (const rel of model.relationships) {
        if (rel.type === 'composes' && rel.sourceId === parentId) {
            const target = model.elements[rel.targetId];
            if (target && !CONTROL_KINDS.has(target.kind)) seen.set(target.id, target);
        }
    }

    // 3. Direct owner / parentAction containment (excluding ports, attributes, control nodes)
    for (const el of Object.values(model.elements)) {
        if (el.id === parentId || el.isDefinition) continue;
        if (CONTROL_KINDS.has(el.kind)) continue;
        if (el.construct === 'port' || el.construct === 'attribute' || el.construct === 'connection') continue;
        if ((el.parentAction ?? el.owner) === parentId) {
            seen.set(el.id, el);
        }
    }

    return [...seen.values()];
}

function elementMeta(model: MemoModelDTO, el: MemoElement): string[] {
    const lines: string[] = [];
    const allocCount = model.relationships.filter(
        r => (r.type === 'allocatedTo' && (r.sourceId === el.id || r.targetId === el.id))
            || (r.type === 'performs' && r.sourceId === el.id),
    ).length;
    const traceCount = model.relationships.filter(
        r => (r.sourceId === el.id || r.targetId === el.id)
            && ['satisfies', 'verifies', 'derives', 'realizes', 'realizesUseCase', 'mitigates'].includes(r.type),
    ).length;
    if (allocCount > 0) lines.push(`${allocCount} ${allocCount === 1 ? 'allocation' : 'allocations'}`);
    if (traceCount > 0) lines.push(`${traceCount} ${traceCount === 1 ? 'trace' : 'traces'}`);
    return lines;
}

/**
 * Builds a 2-level decomposition tree (root → branches → children) for ANY MEMO element type
 * (System, Subsystem, Component, Function, ClinicalUseCase, Scenario, Requirement, etc.).
 */
export function buildElementDecomposition(model: MemoModelDTO | null, elementId: string): DecompositionNode[] {
    if (!model) return [];
    const top = directChildrenOf(model, elementId);
    return top.map(branch => {
        const kids = directChildrenOf(model, branch.id);
        return {
            id: branch.id,
            label: branch.name,
            meta: elementMeta(model, branch),
            children: kids.map(child => ({
                id: child.id,
                label: child.name,
                meta: elementMeta(model, child),
            })),
        };
    });
}

/**
 * Reusable org-chart decomposition tree (root → horizontal branches → stacked child cards).
 * Collapsible at the root and at every node with children.
 * Scales across Systems, Functions, Clinical procedures, Scenarios, and Element profiles.
 */
export function DecompositionTree({ parent, rootLabel, rootId, rootMeta, branches, onSelect, addAction, fit = false }: DecompositionTreeProps) {
    const [rootOpen, setRootOpen] = useState(true);
    const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());

    if (!parent && branches.length === 0 && !addAction) return null;

    const toggle = (id: string) => setCollapsed(prev => {
        const next = new Set(prev);
        if (!next.delete(id)) next.add(id);
        return next;
    });

    const renderNode = (node: DecompositionNode, top: boolean): ReactNode => {
        const kids = node.children ?? [];
        const hasKids = kids.length > 0;
        const expanded = !collapsed.has(node.id);
        const card = (
            <button
                type="button"
                className={top ? 'dt-card dt-card--top' : 'dt-card'}
                onClick={() => onSelect?.(node.id)}
                disabled={!onSelect}
            >
                {top ? <strong>{node.label}</strong> : <span>{node.label}</span>}
                {node.meta && node.meta.length > 0 && (
                    <span className="dt-meta">{node.meta.join(' · ')}</span>
                )}
                {node.count && <span className="dt-count" role="img" aria-label={node.count.title}><ExplorerCountBadge count={node.count.value} color={COLOR.muted} title={node.count.title} /></span>}
            </button>
        );
        return (
            <>
                {hasKids ? (
                    <div className="dt-card-wrap" role="treeitem" aria-label={node.label} aria-expanded={expanded}>
                        {card}
                        <button
                            type="button"
                            className="dt-fold"
                            aria-label={`${expanded ? 'Hide' : 'Show'} the ${kids.length} under ${node.label}`}
                            onClick={() => toggle(node.id)}
                        >
                            <ChevronIcon expanded={expanded} />{kids.length}
                        </button>
                    </div>
                ) : card}
                {hasKids && expanded && (
                    <div className="dt-children" role="group">
                        {kids.map(child => (
                            <div key={child.id} className="dt-node">
                                {renderNode(child, false)}
                            </div>
                        ))}
                    </div>
                )}
            </>
        );
    };

    const rootBox = rootId && onSelect
        ? <button type="button" className="dt-root dt-root--open" onClick={() => onSelect(rootId)}><strong>{rootLabel}</strong>{rootMeta && <small>{rootMeta}</small>}</button>
        : <div className="dt-root"><strong>{rootLabel}</strong>{rootMeta && <small>{rootMeta}</small>}</div>;

    return (
        <div className={fit ? 'dt-wrap dt-wrap--fit' : 'dt-wrap'} role="tree" aria-label={`${rootLabel} decomposition`}>
            <div className="dt-canvas">
                {parent && (
                    <>
                        <button
                            type="button"
                            className="dt-parent"
                            onClick={() => onSelect?.(parent.id)}
                            disabled={!onSelect}
                        >
                            {parent.label}
                        </button>
                        <div className="dt-stem" aria-hidden="true" />
                    </>
                )}
                <div className="dt-root-wrap">
                    {rootBox}
                    {branches.length > 0 && (
                        <button
                            type="button"
                            className="dt-fold dt-fold--root"
                            aria-label={`${rootOpen ? 'Hide' : 'Show'} the ${branches.length} under ${rootLabel}`}
                            aria-expanded={rootOpen}
                            onClick={() => setRootOpen(open => !open)}
                        >
                            <ChevronIcon expanded={rootOpen} />{branches.length}
                        </button>
                    )}
                </div>
                {rootOpen && (branches.length > 0 || addAction) && (
                    <>
                        <div className="dt-stem" aria-hidden="true" />
                        <div className="dt-branches">
                            {branches.map(branch => (
                                <div key={branch.id} className="dt-branch">
                                    {renderNode(branch, true)}
                                </div>
                            ))}
                            {addAction && (
                                <div className="dt-branch dt-branch--add">
                                    <button type="button" className="dt-add" onClick={addAction.onClick}>
                                        {addAction.label}
                                    </button>
                                </div>
                            )}
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}

/** More nodes than this open folded to the first level: a system can have hundreds of functions. */
const DRAWN_OPEN = 30;
/** More branches than this continue on a second row, so the root and every branch stay on the page. */
const ONE_ROW = 5;
const sizeOf = (nodes: readonly DecompositionNode[]): number => nodes.reduce((sum, node) => sum + 1 + sizeOf(node.children ?? []), 0);
const pathTo = (nodes: readonly DecompositionNode[], id: string): string[] | undefined => {
    for (const node of nodes) {
        if (node.id === id) return [];
        const below = pathTo(node.children ?? [], id);
        if (below) return [node.id, ...below];
    }
    return undefined;
};
const withChildren = (nodes: readonly DecompositionNode[]): string[] => nodes.flatMap(node => node.children?.length ? [node.id, ...withChildren(node.children)] : []);

/**
 * The decomposition tree at any depth: each box folds what is under it and, with `growth`, takes a new child. A page
 * that lists an element's functions or parts uses this one; without `growth` it only reads.
 */
export function GrowingTree({ rootLabel, parent, branches, growth, openAll = false, empty, onSelect }: {
    rootLabel: string;
    parent?: { id: string; label: string } | null;
    branches: readonly DecompositionNode[];
    growth?: TreeGrowth;
    /** Show every level, as while a filter is on. */
    openAll?: boolean;
    /** What to say when there is nothing under the root. */
    empty?: string;
    onSelect: (id: string) => void;
}) {
    const [rootOpen, setRootOpen] = useState(true);
    const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(sizeOf(branches) <= DRAWN_OPEN ? withChildren(branches) : []));
    const [adding, setAdding] = useState<string | null>(null);
    const [saving, setSaving] = useState<{ at: string; name: string } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [added, setAdded] = useState<string | null>(null);
    const addedRef = useRef<HTMLDivElement>(null);
    // A new child is shown where the model put it, with everything above it open.
    const path = added ? pathTo(branches, added)?.join('\n') : undefined;
    useEffect(() => { if (path !== undefined) { setRootOpen(true); setOpen(previous => new Set([...previous, ...path.split('\n')])); } }, [path]);
    useEffect(() => { if (path !== undefined) addedRef.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); }, [path, open]);

    const save = async (at: string, name: string, kind?: string) => {
        if (!growth || saving) return;
        setSaving({ at, name }); setError(null);
        try { setAdded(await growth.add(name, at || undefined, kind) ?? null); }
        catch (problem) { setError(problem instanceof Error ? problem.message : String(problem)); }
        finally { setSaving(null); }
    };
    // The root is kept as '' here, since it need not be an element of the tree.
    const takes = (at: string) => (growth?.kindsFor(at || undefined).length ?? 0) > 0;
    const plus = (at: string, label: string) => growth && takes(at) && <button type="button" className="gt-add" disabled={!!saving}
        aria-label={`Add a ${growth.one} to ${label}`} title={`Add a ${growth.one}`} onClick={() => { setError(null); setAdding(at); if (at) setOpen(previous => new Set([...previous, at])); }}>+ {growth.one[0].toUpperCase() + growth.one.slice(1)}</button>;
    const form = (at: string, label: string): ReactNode => growth && (adding === at
        ? <div className="gt-form"><NewPart label={`New ${growth.one} in ${label}`} kinds={growth.kindsFor(at || undefined)} onSave={(name, kind) => void save(at, name, kind)} onDone={() => setAdding(null)} /></div>
        : saving?.at === at && <p className="gt-saving" role="status">Saving {saving.name}… A large model takes a minute or two.</p>);
    const box = (node: DecompositionNode, top: boolean): ReactNode => {
        const children = node.children ?? [], expanded = openAll || open.has(node.id);
        const below = form(node.id, node.label);
        const tools = children.length > 0 || takes(node.id);
        return <>
            <div ref={node.id === added ? addedRef : undefined} className={`gt-box${top ? ' gt-box--top' : ''}${node.id === added ? ' gt-box--added' : ''}`} role="treeitem" aria-label={node.label} aria-expanded={children.length ? expanded : undefined}>
                <button type="button" className="gt-name" onClick={() => onSelect(node.id)}>{node.label}</button>
                {tools && <span className="gt-tools">
                    {children.length > 0 && <button type="button" className="gt-fold" disabled={openAll} aria-label={`${expanded ? 'Hide' : 'Show'} the ${children.length} under ${node.label}`}
                        onClick={() => setOpen(previous => { const next = new Set(previous); if (!next.delete(node.id)) next.add(node.id); return next; })}><ChevronIcon expanded={expanded} />{children.length}</button>}
                    {plus(node.id, node.label)}
                </span>}
            </div>
            {((expanded && children.length > 0) || below) && <div className="dt-children" role="group">
                {below}
                {expanded && children.map(child => <div key={child.id} className="gt-node">{box(child, false)}</div>)}
            </div>}
        </>;
    };
    const rootExpanded = openAll || rootOpen;
    return <div className={`dt-wrap gt-wrap${branches.length > ONE_ROW ? ' gt-wrap--rows' : ''}`} role="tree" aria-label={`${rootLabel} decomposition`} aria-busy={!!saving} data-testid="growing-tree">
        {error && <p className="gt-error" role="alert">{error}</p>}
        <div className="dt-canvas">
            {parent && <><button type="button" className="dt-parent" onClick={() => onSelect(parent.id)}>{parent.label}</button><div className="dt-stem" aria-hidden="true" /></>}
            <div className="dt-root">
                <strong>{rootLabel}</strong>
                {(branches.length > 0 || takes('')) && <span className="gt-root-tools">
                    {branches.length > 0 && <button type="button" className="gt-fold" disabled={openAll} aria-label={`${rootExpanded ? 'Hide' : 'Show'} the ${branches.length} under ${rootLabel}`} aria-expanded={rootExpanded}
                        onClick={() => setRootOpen(prev => !prev)}><ChevronIcon expanded={rootExpanded} />{branches.length}</button>}
                    {plus('', rootLabel)}
                </span>}
            </div>
            {form('', rootLabel)}
            {branches.length > 0
                ? rootExpanded && <><div className="dt-stem" aria-hidden="true" /><div className="dt-branches">{branches.map(branch => <div key={branch.id} className="dt-branch">{box(branch, true)}</div>)}</div></>
                : empty && adding === null && !saving && <p className="gt-empty">{empty}</p>}
        </div>
    </div>;
}
