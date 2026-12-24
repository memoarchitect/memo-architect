// ─── What a page shows of one system ─────────────────────────────────────────
//
// A page about a system lists what is at home in it, and what it uses of nobody's or of what the systems share. What is
// at home in another system is never listed, even when this one uses it: a reader would take it for this system's own.
// Home and use are the engine's (`workspaceMembership.home` and `membership`); this only reads them.
//
// A scope says which systems a page offers:
//   concrete-system   each System, and never the system of systems (requirements, risks)
//   sos-and-system    the system of systems too, for what belongs to all of them (architecture)
//   software          the software that is composed of the things shown (screens)
// `hooks/useSystemScopedElements.ts` joins it to the store.
// ─────────────────────────────────────────────────────────────────────────────

import type { MemoElement, MemoModelDTO } from '@engine/browser';
import type { SystemSelectLine } from '../components/ui/SystemSelect';
import { readModel } from '../diagram/adapters/reading';
import { groupScreensBySoftware } from './ui-screen-groups';

export type ElementScope = 'concrete-system' | 'sos-and-system' | 'software';

export interface ScopeRequest {
    scope?: ElementScope;
    /** The ontology kinds wanted, each with what specialises it; every element when left out. */
    kinds?: readonly string[];
    /** Also the SOUP requirements the systems share, where this system uses them. */
    includeSharedSoup?: boolean;
    /** Also everything the systems share, where this system uses it. */
    includeShared?: boolean;
    /** Start on the system with the most of these; else on the first one offered. */
    defaultToMostPopulated?: boolean;
}

export interface ScopedElements {
    /** The systems to choose from, as `SystemSelect` takes them. */
    choices: SystemSelectLine[];
    /** The system shown; none in a model that has none, which shows everything. */
    systemId?: string;
    system?: MemoElement;
    /** What is wanted of that system, by its id. */
    elements: MemoElement[];
    /** What is wanted and in no system: a finding about the model, never guessed into one. */
    unplaced: MemoElement[];
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { numeric: true });
export const byShortId = (a: MemoElement, b: MemoElement) => (a.shortId ?? a.name).localeCompare(b.shortId ?? b.name, undefined, { numeric: true });

/** Whether a requirement is on software of unknown provenance: by its type, its kind, the folder it is kept in, or its id. */
export function isSoupRequirement(element: MemoElement): boolean {
    const { attributes, kind, file, shortId, name } = element;
    return attributes?.requirementType?.split('::').pop()?.toLowerCase() === 'soup'
        || kind.toLowerCase().includes('soup')
        || (file ?? '').replace(/\\/g, '/').toLowerCase().includes('/soup/')
        || /^SOUP-?REQ/i.test(shortId ?? attributes?.providedId ?? name);
}

/** The elements of these kinds, definitions left out, whatever system they are in. */
function wantedElements(model: MemoModelDTO, kinds: readonly string[] | undefined): MemoElement[] {
    const read = readModel(model);
    return read.elements.filter(element => !element.isDefinition && (!kinds || kinds.some(kind => read.is(element, kind)))).sort(byShortId);
}

/** The roots a scope offers, in the order they are listed. Only a model with no System falls back to what it has. */
function offeredRoots(model: MemoModelDTO, scope: 'concrete-system' | 'sos-and-system') {
    const roots = (model.workspaceMembership?.workspaces ?? []).filter(({ root }) => model.elements[root]).sort(byName);
    const systems = roots.filter(root => root.scope === 'system');
    if (systems.length === 0) return roots;
    return scope === 'concrete-system' ? systems : [...roots.filter(root => root.scope === 'sos'), ...systems];
}

/** Whether an element is one of a system's: at home there, or used there and at home in no other system. */
export function inSystem(model: MemoModelDTO, systemId: string, { includeSharedSoup, includeShared }: ScopeRequest = {}): (element: MemoElement) => boolean {
    const { home = {}, membership = {}, workspaces = [] } = model.workspaceMembership ?? {};
    // Every System of the model, not only those a page offers: a leak is a leak whatever the page lists.
    const systems = new Set(workspaces.filter(({ scope }) => scope === 'system').map(({ root }) => root));
    return element => {
        const at = home[element.id];
        if (at === systemId) return true;
        if (at && systems.has(at)) return false;
        if (!membership[element.id]?.includes(systemId)) return false;
        return !at || !!includeShared || (!!includeSharedSoup && isSoupRequirement(element));
    };
}

export function scopeElements(model: MemoModelDTO, request: ScopeRequest = {}, wantedSystem?: string, workspace?: string | null): ScopedElements {
    const { scope = 'concrete-system', kinds, defaultToMostPopulated = true } = request;
    const wanted = wantedElements(model, kinds);
    const home = model.workspaceMembership?.home ?? {};

    let choices: SystemSelectLine[], held: (systemId: string) => MemoElement[], owned: (systemId: string) => number, unplaced: MemoElement[];
    /** Where the app is set to a system, the choice that stands for it. */
    let standsFor: (systemId: string) => string | undefined;
    if (scope === 'software') {
        const items = new Set(wanted.map(({ id }) => id));
        const read = readModel(model), known = model.registries?.kinds.some(({ name }) => name === 'SoftwareElement');
        const filed = groupScreensBySoftware(model, wanted, element => element, element => items.has(element.id));
        // What something other than software holds is in no software.
        const groups = filed.groups.filter(({ owner }) => !known || read.is(owner, 'SoftwareElement'));
        const systems = new Set((model.workspaceMembership?.workspaces ?? []).filter(root => root.scope === 'system').map(({ root }) => root));
        const at = new Map(groups.map(({ owner, items: own }) => [owner.id, own.filter(({ id }) => {
            const itemHome = home[id], softwareHome = home[owner.id];
            return !itemHome || !systems.has(itemHome) || itemHome === softwareHome || !softwareHome;
        })]));
        choices = groups.map(({ owner }) => ({ key: owner.id, value: owner.id, label: owner.name, depth: 0 }));
        held = id => at.get(id) ?? [];
        owned = id => held(id).length;
        unplaced = [...filed.uncategorized, ...filed.groups.filter(group => !groups.includes(group)).flatMap(group => group.items)];
        standsFor = system => choices.filter(({ value }) => home[value] === system).reduce<string | undefined>((top, { value }) => top !== undefined && owned(top) >= owned(value) ? top : value, undefined);
    } else {
        const roots = offeredRoots(model, scope), hasSos = roots.some(root => root.scope === 'sos') && roots.some(root => root.scope === 'system');
        const counts = new Map<string, number>();
        for (const { id } of wanted) if (home[id]) counts.set(home[id], (counts.get(home[id]) ?? 0) + 1);
        choices = roots.map(({ root, name, scope: is }) => ({ key: root, value: root, label: name, depth: hasSos && is === 'system' ? 1 : 0 }));
        held = id => wanted.filter(inSystem(model, id, request));
        owned = id => counts.get(id) ?? 0;
        unplaced = wanted.filter(({ id }) => !home[id] && !model.workspaceMembership?.membership[id]?.length);
        standsFor = system => choices.some(({ value }) => value === system) ? system : undefined;
    }

    const most = () => choices.reduce<string | undefined>((top, { value }) => top !== undefined && owned(top) >= owned(value) ? top : value, undefined);
    const systemId = choices.some(({ value }) => value === wantedSystem) ? wantedSystem
        : (workspace ? standsFor(workspace) : undefined) ?? (defaultToMostPopulated ? most() : choices[0]?.value);
    return {
        choices, systemId, system: systemId === undefined ? undefined : model.elements[systemId],
        elements: systemId === undefined ? wanted : held(systemId), unplaced,
    };
}
