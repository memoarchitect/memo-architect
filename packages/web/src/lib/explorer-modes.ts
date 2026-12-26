// ─── How the Model explorer groups its roots ─────────────────────────────────
//
// Five readings of one model (plan A6). The tree below a group is the explorer's own (kind, then
// package, then composition); a mode only decides the groups at the top.
//
//   layer             the ontology's domains, then element types. Whether a system holds an
//                     element is a filter the person turns on (`allocationFilter`), never a group.
//   system            the system of systems, then each system by name, then Uncategorized. An element is
//                     listed once, at its home: one that several systems use is the system of
//                     systems', with the Shared badge (lib/system-sections.ts).
//   definitionUsage   two groups, flat: a definition and a usage are different things.
//   package           one group per top-level package.
//   navigator         not a grouping: the SoS -> system -> subsystem -> component drill-down.
//
// Which workspaces hold an element is memo-tools' answer and its one home the engine's, both on `workspaceMembership`. Nothing here resolves
// a system on its own.
// ─────────────────────────────────────────────────────────────────────────────

import { itemColor } from './item-colors';
import type { MemoElement, WorkspaceMembershipDTO } from '@engine/browser';
import { listsBySystem, sectionRank, UNCATEGORIZED } from './system-sections';

export type ExplorerMode = 'layer' | 'system' | 'definitionUsage' | 'package' | 'navigator';

export const EXPLORER_MODES: { id: ExplorerMode; label: string }[] = [
    { id: 'layer', label: 'By layer' },
    { id: 'system', label: 'By system' },
    { id: 'definitionUsage', label: 'Definitions vs usages' },
    { id: 'package', label: 'By package' },
    { id: 'navigator', label: 'System navigator' },
];

export interface ExplorerPartition {
    id: string;
    label: string;
    color: string;
    /** Below 900 the group leads; at or above, it follows the ontology's domains. */
    rank: number;
}

const NO_SYSTEM: ExplorerPartition = { id: 'uncategorized', label: UNCATEGORIZED, color: '#F59E0B', rank: 1000 };

/** The grouping a model opens with, until the person picks one: by system when it has several, else by layer. */
export const defaultExplorerMode = (membership: WorkspaceMembershipDTO | undefined): ExplorerMode =>
    (listsBySystem(membership) ? 'system' : 'layer');

export interface ExplorerModeOptions {
    mode: ExplorerMode;
    membership: WorkspaceMembershipDTO | undefined;
}

/** The elements held by more than one system, for the Shared badge (shown in every mode). */
export function sharedIds(membership: WorkspaceMembershipDTO | undefined): ReadonlySet<string> {
    return new Set(membership?.shared ?? []);
}

/**
 * The group an element is listed under, or undefined to leave it to the ontology's domains.
 */
export function partitionOf(el: MemoElement, options: ExplorerModeOptions): ExplorerPartition | undefined {
    const { mode, membership } = options;
    switch (mode) {
        case 'system': {
            if (!listsBySystem(membership)) return undefined;
            const root = membership.home?.[el.id];
            const home = membership.workspaces.find(candidate => candidate.root === root);
            return home ? {
                id: `ws:${home.root}`, label: home.name, color: itemColor('explore-home'), rank: sectionRank(root, membership),
            } : NO_SYSTEM;
        }
        case 'definitionUsage':
            return el.isDefinition
                ? { id: 'definitions', label: 'Definitions', color: '#6B7280', rank: 0 }
                : { id: 'usages', label: 'Usages', color: '#8B5CF6', rank: 1 };
        case 'package': {
            const top = (el.package ?? '').split('::')[0];
            return top ? { id: `pkg:${top}`, label: top, color: '#6B7280', rank: 0 } : { id: 'pkg:', label: '(no package)', color: '#9CA3AF', rank: 2 };
        }
        default:
            return undefined;
    }
}

/** Whether a mode lists definitions and usages as separate rows rather than folding one under the other. */
export const isFlatMode = (mode: ExplorerMode): boolean => mode === 'definitionUsage';

/**
 * The attributes a person can split folders by: enum-valued attributes with between two and eight distinct
 * values. Read from the elements, so a project's own enum attribute is offered the same as an ontology one.
 */
export function groupableAttributes(elements: readonly MemoElement[]): string[] {
    const names = new Map<string, Set<string>>();
    for (const element of elements) {
        for (const [name, value] of Object.entries(element.attributes ?? {})) {
            if (typeof value === 'string' && /^\w+::\w+$/.test(value)) {
                names.set(name, (names.get(name) ?? new Set()).add(value));
            }
        }
    }
    // A few values make a split a reader can use; dozens make a list.
    return [...names].filter(([, values]) => values.size > 1 && values.size <= 8).map(([name]) => name).sort();
}

// ─── Allocated to a system, or not ──────────────────────────────────────────

/** Which elements the Architecture explorer lists: all of them, those a system holds, or those none does. */
export type AllocationFilter = 'all' | 'allocated' | 'unallocated';

/** The order a click steps through, starting from showing everything. */
export const ALLOCATION_FILTERS: readonly AllocationFilter[] = ['all', 'allocated', 'unallocated'];

export const ALLOCATION_LABELS: Record<AllocationFilter, string> = {
    all: 'Showing all elements',
    allocated: 'Showing only elements allocated to a system',
    unallocated: 'Showing only elements allocated to no system',
};

/** The next state of the toggle. */
export const nextAllocationFilter = (current: AllocationFilter): AllocationFilter =>
    ALLOCATION_FILTERS[(ALLOCATION_FILTERS.indexOf(current) + 1) % ALLOCATION_FILTERS.length];

/**
 * Whether an element is listed under this filter. "Allocated" is held by a system's or the system of systems'
 * workspace (memo-tools `workspaceMembership`); "not allocated" is what memo-tools reports as held by none.
 * A model with no membership has nothing to filter by, so everything is listed.
 */
export function allocationFilter(id: string, membership: WorkspaceMembershipDTO | undefined, filter: AllocationFilter): boolean {
    if (filter === 'all' || !membership) return true;
    if (filter === 'allocated') return (membership.membership[id] ?? []).length > 0;
    return unassignedOf(membership).has(id);
}

const unassignedSets = new WeakMap<WorkspaceMembershipDTO, ReadonlySet<string>>();
const unassignedOf = (membership: WorkspaceMembershipDTO): ReadonlySet<string> => {
    let set = unassignedSets.get(membership);
    if (!set) unassignedSets.set(membership, set = new Set(membership.unassigned));
    return set;
};
