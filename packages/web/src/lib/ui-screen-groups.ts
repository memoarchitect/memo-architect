// ─── UI Screens, filed by the software that draws them ───────────────────────
//
// A UIElement is software (IEC 62304 software item), so a root screen is composed by the software system or
// subsystem it belongs to: `Composes parent ::> workstationSoftware to child ::> elImsLoginScreen`. The UI Screens
// page lists screens under that owner, as the model holds it, and never guesses one from an id prefix or a name.
// A screen nothing composes is listed under "Uncategorized": that it is unlinked is a finding about the model.
//
// The owner is the nearest element above the screen on the Composes tree that is not itself a UIElement, so a
// screen nested in a panel files under the software that owns the panel.
//
// Arrangement only: the page renders what this returns and decides nothing about grouping itself.
import { relationshipsOfType, type MemoElement, type MemoModelDTO } from '@engine/browser';

export interface UiScreenGroup<T> {
    /** The software system or subsystem that composes these screens. */
    owner: MemoElement;
    items: T[];
}

export interface UiScreenGroups<T> {
    /** One group per owning software element, by owner name. */
    groups: UiScreenGroup<T>[];
    /** Screens nothing composes, in the order given. */
    uncategorized: T[];
}

/** The note shown under "Uncategorized", in the words the part picker uses. */
export const UNCATEGORIZED_SCREENS_NOTE =
    'No software system composes these screens. Link each to its software system or subsystem with Composes; they are listed here, not guessed into one.';

function parentsOf(model: MemoModelDTO): Map<string, string> {
    const parentOf = new Map<string, string>();
    for (const relationship of relationshipsOfType(model, 'composes')) {
        if (!parentOf.has(relationship.targetId)) parentOf.set(relationship.targetId, relationship.sourceId);
    }
    return parentOf;
}

/** The software element that owns a screen: the nearest non-UI element above it on the Composes tree. */
function ownerFrom(model: MemoModelDTO, parentOf: ReadonlyMap<string, string>, screenId: string, isItem: (element: MemoElement) => boolean): MemoElement | undefined {
    const seen = new Set<string>([screenId]);
    let at = parentOf.get(screenId);
    while (at && !seen.has(at)) {
        seen.add(at);
        const element = model.elements[at];
        if (!element) return undefined;
        if (!isItem(element)) return element;
        at = parentOf.get(at);
    }
    return undefined;
}

/**
 * File screens under the software that composes them. `screenOf` reads the screen element from each item, so the
 * page can pass its own rows (a layout paired with its screen) and get them back grouped, in the order given.
 * `isItem` says what is passed over on the way up, for a list of something other than screens.
 */
export function groupScreensBySoftware<T>(
    model: MemoModelDTO,
    items: readonly T[],
    screenOf: (item: T) => MemoElement,
    isItem: (element: MemoElement) => boolean = element => element.kind === 'UIElement',
): UiScreenGroups<T> {
    const parentOf = parentsOf(model);
    const byOwner = new Map<string, UiScreenGroup<T>>();
    const uncategorized: T[] = [];
    for (const item of items) {
        const owner = ownerFrom(model, parentOf, screenOf(item).id, isItem);
        if (!owner) { uncategorized.push(item); continue; }
        const group = byOwner.get(owner.id);
        if (group) group.items.push(item); else byOwner.set(owner.id, { owner, items: [item] });
    }
    const groups = [...byOwner.values()].sort((a, b) => a.owner.name.localeCompare(b.owner.name));
    return { groups, uncategorized };
}

/** The value the system filter uses for screens no software composes. */
export const UNCATEGORIZED_SYSTEM = '__uncategorized__';

export interface UiScreenFilter {
    /** Owner ids to keep (UNCATEGORIZED_SYSTEM for Uncategorized); none keeps every system. */
    systems?: readonly string[];
    /** Words that must all appear in a screen's name or id, in any case; empty keeps every screen. */
    query?: string;
}

/** The text a screen is found by: what the list shows (its id and name). */
const searchText = (screen: MemoElement) => {
    const e = screen as MemoElement & { displayId?: string; __displayId?: string };
    return [e.__displayId, e.displayId, e.shortId, e.name, e.attributes?.label].filter(Boolean).join(' ').toLowerCase();
};

/**
 * Keep the systems and screens the filter asks for. A group the filter empties is dropped, so the list never shows
 * a heading with nothing under it; groups keep their order and screens theirs.
 */
export function filterScreenGroups<T>(
    grouped: UiScreenGroups<T>,
    screenOf: (item: T) => MemoElement,
    filter: UiScreenFilter,
): UiScreenGroups<T> {
    const systems = filter.systems?.length ? new Set(filter.systems) : undefined;
    const terms = (filter.query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    const keep = (items: T[]) => terms.length
        ? items.filter(item => { const text = searchText(screenOf(item)); return terms.every(term => text.includes(term)); })
        : items;
    const groups = grouped.groups
        .filter(group => !systems || systems.has(group.owner.id))
        .map(group => ({ owner: group.owner, items: keep(group.items) }))
        .filter(group => group.items.length > 0);
    const uncategorized = !systems || systems.has(UNCATEGORIZED_SYSTEM) ? keep(grouped.uncategorized) : [];
    return { groups, uncategorized };
}

/** The system filter's choices: each owning system with its screen count, then Uncategorized when any. */
export function screenSystemOptions<T>(grouped: UiScreenGroups<T>): { value: string; label: string; count: number }[] {
    const options = grouped.groups.map(group => {
        const e = group.owner as MemoElement & { displayId?: string; __displayId?: string };
        const id = e.__displayId ?? e.displayId ?? e.shortId;
        return { value: group.owner.id, label: id ? `[${id}] ${group.owner.name}` : group.owner.name, count: group.items.length };
    });
    if (grouped.uncategorized.length) {
        options.push({ value: UNCATEGORIZED_SYSTEM, label: 'Uncategorized', count: grouped.uncategorized.length });
    }
    return options;
}
