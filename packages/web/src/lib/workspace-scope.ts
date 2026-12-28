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
// A relationship is kept when both of its ends are. A view is kept by what it shows (`viewInWorkspace`).
// ─────────────────────────────────────────────────────────────────────────────

import { homeOfView, idsInWorkspace, validationForWorkspace, workspaceElementIds, type DiagramDTO, type MemoModelDTO, type WorkspaceMembershipDTO } from '@engine/browser';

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
 * systems is under both, the same node in each place, unless that system of systems holds the group: then it is
 * listed once, in the group. Who builds a system is a fact about it, not a place: a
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
    const above = (node: WorkspaceNode) => (node.parents ?? []).filter(parent => parent !== node.root && nodes.has(parent));
    const holds = (parent: string, group: string, seen = new Set<string>()): boolean => {
        if (seen.has(group)) return false;
        seen.add(group);
        return above(nodes.get(group)!).some(at => at === parent || (nodes.get(at)!.scope === 'virtual' && holds(parent, at, seen)));
    };
    for (const node of nodes.values()) {
        const all = above(node);
        const groups = all.filter(parent => nodes.get(parent)!.scope === 'virtual');
        const parents = all.filter(parent => !groups.some(group => group !== parent && holds(parent, group)));
        if (parents.length === 0) roots.push(node);
        for (const parent of parents) nodes.get(parent)!.children.push(node);
    }
    for (const node of nodes.values()) order(node.children);
    return order(roots);
}

/** Whether an element is a group: a virtual system, which owns nothing and names systems. */
export const isGroup = (model: MemoModelDTO, id: string): boolean => {
    const root = model.workspaceMembership?.definitionOf?.[id] ?? id;
    return model.workspaceMembership?.workspaces.some(workspace => workspace.root === root && workspace.scope === 'virtual') ?? false;
};

/** Those of `parts` a group names. */
export function namedByGroup(model: MemoModelDTO, group: string, parts: readonly string[]): string[] {
    const definitionOf = model.workspaceMembership?.definitionOf ?? {};
    const root = definitionOf[group] ?? group;
    const parentsOf = new Map((model.workspaceMembership?.workspaces ?? []).map(workspace => [workspace.root, workspace.parents]));
    return parts.filter(id => id !== group && parentsOf.get(definitionOf[id] ?? id)?.includes(root));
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

/** The set of element ids a workspace shows, or undefined when the whole model is shown: memo-tools' (model-health). */
export { idsInWorkspace };

/**
 * Whether a workspace lists a view. Its own views, those the system of systems has that show something of it, and
 * any view that shows nothing yet: one just made must not vanish from the panel it was made in. Sharing an element
 * is not enough, or every system that uses a common part would list every other system's views of it.
 */
export function viewInWorkspace(
    view: Pick<DiagramDTO, 'package' | 'elementIds' | 'matrix'>, workspace: string, ids: ReadonlySet<string>, membership: WorkspaceMembershipDTO | undefined,
): boolean {
    const shown = view.elementIds ?? [];
    const home = homeOfView(view, membership);
    if (home === workspace) return true;
    if (!home && shown.length === 0) return true;
    const scopeOf = (root: string | undefined) => membership?.workspaces.find(candidate => candidate.root === root)?.scope;
    // Without a home to go by, and for a virtual system, which is nobody's home, what it holds decides.
    if (!home || scopeOf(workspace) === 'virtual') return shown.some(id => ids.has(id));
    return scopeOf(home) === 'sos' && shown.some(id => membership?.home?.[id] === workspace);
}

const cache = new WeakMap<MemoModelDTO, Map<string, MemoModelDTO>>();
const sourceOf = new WeakMap<MemoModelDTO, MemoModelDTO>();

/**
 * All element ids a workspace shows: the elements MEMO Tools reached by links,
 * plus any element whose home (`systemPackages` / `systemLayers`) is that workspace.
 */
export function workspaceIdsWithPackages(model: MemoModelDTO, workspace: string | null): Set<string> | undefined {
    const linked = workspaceElementIds(model, workspace);
    if (!linked || !workspace) return undefined;
    const home = model.workspaceMembership?.home;
    if (!home) return new Set(linked);
    const merged = new Set(linked);
    for (const [id, root] of Object.entries(home)) {
        if (root === workspace && model.elements[id]) merged.add(id);
    }
    return merged;
}

/**
 * Elements declared inside a workspace's packages (`home[id] === workspace`) that are
 * not yet linked to the system by a model relationship. Used to prompt or link them.
 */
export function unlinkedPackageElements(model: MemoModelDTO | null | undefined, workspace: string | null): string[] {
    if (!model || !workspace) return [];
    const linked = workspaceElementIds(model, workspace);
    const home = model.workspaceMembership?.home;
    if (!linked || !home) return [];
    return Object.entries(home)
        .filter(([id, root]) => root === workspace && !linked.has(id) && Boolean(model.elements[id]))
        .map(([id]) => id)
        .sort();
}

/**
 * The model as a workspace shows it. The same object when no workspace is chosen, or the chosen
 * one is not in the model (a saved choice for a system that was since removed), so the pages
 * never go empty because of a stale preference.
 */
export function scopeModel(model: MemoModelDTO, workspace: string | null): MemoModelDTO {
    model = sourceOf.get(model) ?? model;
    const ids = workspaceIdsWithPackages(model, workspace);
    if (!ids || !workspace) return model;
    let byWorkspace = cache.get(model);
    if (!byWorkspace) cache.set(model, byWorkspace = new Map());
    const cached = byWorkspace.get(workspace);
    if (cached) return cached;
    const elements = Object.fromEntries(Object.entries(model.elements).filter(([id]) => ids.has(id)));
    const scoped: MemoModelDTO = {
        ...model,
        elements,
        relationships: model.relationships.filter(relationship => ids.has(relationship.sourceId) && ids.has(relationship.targetId)),
        ...(model.diagrams ? { diagrams: model.diagrams.filter(view => viewInWorkspace(view, workspace, ids, model.workspaceMembership)) } : {}),
    };
    sourceOf.set(scoped, model);
    byWorkspace.set(workspace, scoped);
    return scoped;
}

/** The validation result for a workspace: memo-tools' (model-health), never a client-side filter; see `useScopedValidation`. */
export { validationForWorkspace };
