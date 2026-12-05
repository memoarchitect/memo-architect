// ─── Which part of the model a workspace shows ───────────────────────────────
//
// A workspace is the system of systems, or one system. It is not declared: memo-tools computes
// it from the links (`workspaceMembership` on the model, plan T2) and this file only reads that
// answer. Choosing one narrows what the pages list to the elements it holds; choosing none shows
// the whole model.
//
//   - a system's workspace holds what the system holds, shared elements included (a part two
//     systems use is in both);
//   - the system of systems' workspace also holds the Unassigned group: elements that no system
//     or system of systems holds. They are shown where the whole picture is, not hidden, because
//     an element nothing links is a finding.
//
// A relationship is kept when both of its ends are.
// ─────────────────────────────────────────────────────────────────────────────

import { functionalDisplayIds, operationalWorkLevel, type MemoModelDTO, type ValidationResult, type WorkspaceMembershipDTO } from '@memoarchitect/tools/browser';

/** What a workspace is rooted at: a system, a system of systems, or a virtual system (a boundary around systems). */
export type WorkspaceScope = 'system' | 'sos' | 'virtual';

export interface WorkspaceOption {
    root: string;
    name: string;
    scope: WorkspaceScope;
    /** What holds this one, as memo-tools found it: the system of systems it is part of, and the virtual systems that name it. */
    parents?: readonly string[];
}

/** The workspaces the model offers: the system(s) of systems first, then the systems, by name. */
export function workspaceOptions(membership: WorkspaceMembershipDTO | undefined): WorkspaceOption[] {
    if (!membership) return [];
    const rank = (option: WorkspaceOption) => (option.scope === 'sos' ? 0 : 1);
    return [...membership.workspaces].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

/** A workspace in the tree: who builds it, when the model says, and the workspaces it holds. */
export interface WorkspaceNode extends WorkspaceOption {
    origin?: 'internal' | 'external';
    children: WorkspaceNode[];
}

/**
 * The workspaces as the model holds them: a system of systems holds its constituent systems, and a virtual system
 * (a group, which owns nothing) names its systems, to any depth. A system named by a group and part of a system of
 * systems is under both, the same node in each place. Who builds a system is a fact about it, not a place: a
 * catheter group names your own catheters and the compatible ones others make alike. Siblings are listed systems
 * of systems first, then systems, then virtual systems, each by name. The parents are memo-tools' (`parents` on
 * each workspace); nothing here works them out again.
 */
export function workspaceTree(options: readonly WorkspaceOption[], originOf: (root: string) => string | undefined): WorkspaceNode[] {
    const rank = { sos: 0, system: 1, virtual: 2 } as const;
    const nodes = new Map<string, WorkspaceNode>(options.map(option => {
        const origin = originOf(option.root)?.split('::').pop();
        return [option.root, { ...option, origin: origin === 'internal' || origin === 'external' ? origin : undefined, children: [] }];
    }));
    const order = (list: WorkspaceNode[]) => list.sort((a, b) => rank[a.scope] - rank[b.scope] || a.name.localeCompare(b.name));
    const roots: WorkspaceNode[] = [];
    for (const node of nodes.values()) {
        const parents = (node.parents ?? []).filter(parent => parent !== node.root && nodes.has(parent));
        if (parents.length === 0) roots.push(node);
        for (const parent of parents) nodes.get(parent)!.children.push(node);
    }
    for (const node of nodes.values()) order(node.children);
    return order(roots);
}

/** One line of a system picker: the workspace, how deep it sits, and a word on what it is when that matters. */
export interface SystemChoice {
    /** Unique per line: a system under two parents is two lines with the same `value`. */
    key: string;
    value: string;
    label: string;
    depth: number;
    /** "virtual" for a virtual system, "external" for a system others build. */
    tag?: string;
}

/** The tree as picker lines, depth first. `labelOf` may add a short id to a name. */
export function systemChoices(nodes: readonly WorkspaceNode[], labelOf: (node: WorkspaceNode) => string = node => node.name): SystemChoice[] {
    const lines: SystemChoice[] = [];
    const walk = (list: readonly WorkspaceNode[], depth: number, path: readonly string[]) => {
        for (const node of list) {
            if (path.includes(node.root)) continue;
            const tag = node.scope === 'virtual' ? 'virtual' : node.origin === 'external' ? 'external' : undefined;
            const at = [...path, node.root];
            lines.push({ key: at.join('>'), value: node.root, label: labelOf(node), depth, ...(tag ? { tag } : {}) });
            walk(node.children, depth + 1, at);
        }
    };
    walk(nodes, 0, []);
    return lines;
}

/**
 * The name to ask the server's Guide for, or null for the whole model. A saved choice for a system the
 * model no longer has is the whole model, as `scopeModel` treats it, rather than a request the server refuses.
 */
export function guideWorkspaceName(model: MemoModelDTO | null | undefined, workspace: string | null): string | null {
    if (!workspace || !model?.workspaceMembership?.workspaces.some(candidate => candidate.root === workspace)) return null;
    return model.elements[workspace]?.name ?? workspace;
}

/** The set of element ids a workspace shows, or undefined when the whole model is shown. */
export function idsInWorkspace(membership: WorkspaceMembershipDTO | undefined, workspace: string | null): Set<string> | undefined {
    if (!workspace || !membership) return undefined;
    const chosen = membership.workspaces.find(candidate => candidate.root === workspace);
    if (!chosen) return undefined;
    const ids = new Set<string>();
    for (const [id, roots] of Object.entries(membership.membership)) {
        if (roots.includes(workspace)) ids.add(id);
    }
    if (chosen.scope === 'sos') for (const id of membership.unassigned) ids.add(id);
    return ids;
}

const cache = new WeakMap<MemoModelDTO, Map<string, MemoModelDTO>>();
const sourceOf = new WeakMap<MemoModelDTO, MemoModelDTO>();

/**
 * The model as a workspace shows it. The same object when no workspace is chosen, or the chosen
 * one is not in the model (a saved choice for a system that was since removed), so the pages
 * never go empty because of a stale preference.
 */
export function scopeModel(model: MemoModelDTO, workspace: string | null): MemoModelDTO {
    model = sourceOf.get(model) ?? model;
    const rawIds = idsInWorkspace(model.workspaceMembership, workspace);
    if (!rawIds || !workspace) return model;
    const ids = functionalDisplayIds(model, workspace, rawIds);
    let byWorkspace = cache.get(model);
    if (!byWorkspace) cache.set(model, byWorkspace = new Map());
    const cached = byWorkspace.get(workspace);
    if (cached) return cached;
    const elements = Object.fromEntries(Object.entries(model.elements).filter(([id]) => ids.has(id)));
    const scoped: MemoModelDTO = {
        ...model,
        elements,
        relationships: model.relationships.filter(relationship => ids.has(relationship.sourceId) && ids.has(relationship.targetId)),
    };
    sourceOf.set(scoped, model);
    byWorkspace.set(workspace, scoped);
    return scoped;
}

/**
 * The validation result for a workspace: the one memo-tools computed for it, or the whole result
 * when none is chosen or none was sent. Never a client-side filter of the whole result by element;
 * see `useScopedValidation`.
 */
export function validationForWorkspace<T extends Pick<ValidationResult, 'byWorkspace'>>(validation: T | null, workspace: string | null): T | null {
    return ((workspace && validation?.byWorkspace?.[workspace]) as T | undefined) || validation;
}

/**
 * Whether use-case work shows for the chosen system: clinical work belongs to no system and always shows; the rest
 * shows when `scoped` (the model as the system and domain show it) holds it. Guided Pathways' use-case pages and the
 * Use Cases explorer both list by this, so they list the same things.
 */
export function inWorkScope(full: MemoModelDTO, scoped: MemoModelDTO, id: string): boolean {
    return id in scoped.elements || operationalWorkLevel(full, id) === 'clinical';
}
