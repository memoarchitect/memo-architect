// ─── Filtering a shared table by system ──────────────────────────────────────
//
// A table of the whole model, or of the system of systems, holds what every system uses. This is the choice it offers:
// each system that uses something in the table, and what no system uses yet. Which system uses what is the engine's
// (`systemUse`). A table of one system has no such choice.
// ─────────────────────────────────────────────────────────────────────────────

import { systemUse, type MemoElement, type MemoModelDTO } from '@engine/browser';

/** The choice that shows what no system uses. */
export const NO_SYSTEM = '(none)';

export interface SystemChoice { value: string; label: string; count: number }

const cache = new WeakMap<MemoModelDTO, Map<string, Set<string>>>();
function useOf(model: MemoModelDTO): Map<string, Set<string>> {
    let use = cache.get(model);
    if (!use) cache.set(model, use = systemUse(model));
    return use;
}

export function usedBy(model: MemoModelDTO, id: string, system: string): boolean {
    const systems = useOf(model).get(id);
    return system === NO_SYSTEM ? !systems?.size : systems?.has(system) ?? false;
}

/** The choices for these rows; none where one system is open, or where no system uses any of them. */
export function systemChoices(model: MemoModelDTO | null, workspace: string | null, rows: readonly MemoElement[], chosen: string | null): SystemChoice[] {
    const workspaces = model?.workspaceMembership?.workspaces ?? [];
    if (!model || (workspace && workspaces.find(candidate => candidate.root === workspace)?.scope !== 'sos')) return [];
    const count = (value: string) => rows.filter(row => usedBy(model, row.id, value)).length;
    const systems = workspaces.filter(candidate => candidate.scope === 'system')
        .map(({ root, name }) => ({ value: root, label: name, count: count(root) }))
        // The system chosen on another table stays, so it can be seen to use nothing here.
        .filter(choice => choice.count > 0 || choice.value === chosen)
        .sort((a, b) => a.label.localeCompare(b.label));
    if (systems.length === 0) return [];
    const none = { value: NO_SYSTEM, label: 'Not used by a system', count: count(NO_SYSTEM) };
    return none.count > 0 || chosen === NO_SYSTEM ? [...systems, none] : systems;
}
