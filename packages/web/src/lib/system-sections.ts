// ─── Everything lists system by system, the same way ─────────────────────────
//
// In a project with several systems each explorer reads: the system of systems, then each system by name, then
// what has no system. This is the one place that arranges items so; the panels draw what it returns
// (components/SystemSectionRow). Which system a thing is listed under is its home, which Architect's engine
// computes (engine/model/system-home.ts: `home` beside the workspace membership, `homeOfView` for a view). Nothing here resolves a system on its own.
//
// Membership is the other question, "what does this system need?", and has many answers: a shared element is in
// every system that uses it. It scopes a workspace. A home has one answer, so a thing is listed once.
// ─────────────────────────────────────────────────────────────────────────────

import type { WorkspaceMembershipDTO } from '@engine/browser';
import type { WorkspaceScope } from './workspace-scope';

/** What a section for things with no system is called, unless the caller has a truer word for it. */
export const UNCATEGORIZED = 'Uncategorized';

export interface SystemSection<T> {
    /** Stable per section: `ws:<root>`, or `uncategorized`. */
    key: string;
    /** The system's root; absent for what has no system. */
    root?: string;
    label: string;
    scope?: WorkspaceScope;
    items: T[];
}

/** Whether the model has several systems to list by. A model of one system has no system level at all. */
export function listsBySystem(membership: WorkspaceMembershipDTO | undefined): membership is WorkspaceMembershipDTO {
    return Boolean(membership?.home && !membership.missingSystem
        && membership.workspaces.filter(workspace => workspace.scope !== 'virtual').length > 1);
}

/** Where a section stands: systems of systems, systems, virtual systems, a system the model no longer has, then none. */
export function sectionRank(root: string | undefined, membership: WorkspaceMembershipDTO | undefined): number {
    if (!root) return 4;
    const scope = membership?.workspaces.find(workspace => workspace.root === root)?.scope;
    return scope === 'sos' ? 0 : scope === 'system' ? 1 : scope === 'virtual' ? 2 : 3;
}

/**
 * Items under the system each names, in the order given. A root the model does not have keeps a section under its
 * own id, so what a removed system leaves behind stays in sight.
 */
export function systemSections<T>(
    items: readonly T[], rootOf: (item: T) => string | undefined, membership: WorkspaceMembershipDTO | undefined,
    restLabel: string = UNCATEGORIZED,
    /** The name of a root that is no workspace, such as a part a document is about. */
    nameOf: (root: string) => string | undefined = () => undefined,
): SystemSection<T>[] {
    const workspaces = new Map((membership?.workspaces ?? []).map(workspace => [workspace.root, workspace]));
    const sections = new Map<string, SystemSection<T>>();
    for (const item of items) {
        const root = rootOf(item) || undefined;
        const key = root ? `ws:${root}` : 'uncategorized';
        let section = sections.get(key);
        if (!section) {
            const workspace = root ? workspaces.get(root) : undefined;
            section = { key, root, label: root ? workspace?.name ?? (nameOf(root) || root) : restLabel, scope: workspace?.scope, items: [] };
            sections.set(key, section);
        }
        section.items.push(item);
    }
    return [...sections.values()].sort((a, b) =>
        sectionRank(a.root, membership) - sectionRank(b.root, membership) || a.label.localeCompare(b.label));
}
