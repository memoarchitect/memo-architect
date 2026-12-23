import type { MemoElement, MemoModelDTO } from '@engine/browser';
import { ExplorerCountBadge } from '../ExplorerCountBadge';
import { COLOR } from '../../styles/tokens';
import './decomposition-tree.css';

export interface DecompositionNode {
    id: string;
    label: string;
    meta?: string[];
    /** How many of something it has, as a number in the corner; `title` says of what. */
    count?: { value: number; title: string };
    children?: DecompositionNode[];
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
 * Scales across Systems, Functions, Clinical procedures, Scenarios, and Element profiles.
 */
export function DecompositionTree({ parent, rootLabel, rootId, rootMeta, branches, onSelect, addAction, fit = false }: DecompositionTreeProps) {
    if (!parent && branches.length === 0 && !addAction) return null;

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
                {rootId && onSelect
                    ? <button type="button" className="dt-root dt-root--open" onClick={() => onSelect(rootId)}><strong>{rootLabel}</strong>{rootMeta && <small>{rootMeta}</small>}</button>
                    : <div className="dt-root">
                        <strong>{rootLabel}</strong>
                        {rootMeta && <small>{rootMeta}</small>}
                    </div>}
                {(branches.length > 0 || addAction) && (
                    <>
                        <div className="dt-stem" aria-hidden="true" />
                        <div className="dt-branches">
                            {branches.map(branch => (
                                <div key={branch.id} className="dt-branch">
                                    <button
                                        type="button"
                                        className="dt-card dt-card--top"
                                        onClick={() => onSelect?.(branch.id)}
                                        disabled={!onSelect}
                                    >
                                        <strong>{branch.label}</strong>
                                        {branch.meta && branch.meta.length > 0 && (
                                            <span className="dt-meta">{branch.meta.join(' · ')}</span>
                                        )}
                                        {branch.count && <span className="dt-count" role="img" aria-label={branch.count.title}><ExplorerCountBadge count={branch.count.value} color={COLOR.muted} title={branch.count.title} /></span>}
                                    </button>
                                    {branch.children && branch.children.length > 0 && (
                                        <div className="dt-children" role="group">
                                            {branch.children.map(child => (
                                                <button
                                                    type="button"
                                                    key={child.id}
                                                    className="dt-card"
                                                    onClick={() => onSelect?.(child.id)}
                                                    disabled={!onSelect}
                                                >
                                                    <span>{child.label}</span>
                                                    {child.meta && child.meta.length > 0 && (
                                                        <span className="dt-meta">{child.meta.join(' · ')}</span>
                                                    )}
                                                </button>
                                            ))}
                                        </div>
                                    )}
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
