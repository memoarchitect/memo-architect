// ─── The SOUP page ───────────────────────────────────────────────────────────
//
// What the page's four lists show, read from links alone:
//
//   Master list            each SOUP item, the versions linked to it and the releases that contain them
//   Systems                each system, the SOUP its software uses and the version its release contains
//   SOUP to requirements   each item, the requirements it satisfies (itself, by a component or by a function
//                          allocated to it), their tests and the runs that are their evidence
//   Requirements to SOUP   the same links from the requirement
//
// An item is one row: its components are in its properties. The list is the project's, so the chosen workspace does not
// narrow it; the page's own system filter does.
// ─────────────────────────────────────────────────────────────────────────────

import { relationshipsOfType, systemUse, type MemoModelDTO } from '@engine/browser';
import { soupItems, valueText, type SoupLink } from './soup-view';
import { NO_SYSTEM } from './system-filter';

export interface SoupEvidence extends SoupLink { verdict: string; version?: string }
export interface SoupTest extends SoupLink { evidence: SoupEvidence[] }
export interface SoupRequirement extends SoupLink { ref?: string; text?: string; tests: SoupTest[]; soup: SoupLink[] }
export interface SoupEntryVersion { id: string; revision: string; releases: SoupLink[]; systems: string[] }
export interface SoupEntry extends SoupLink {
    libraryName?: string;
    description?: string;
    /** The values of the attributes the list has a column for, in their order. */
    values: string[];
    versions: SoupEntryVersion[];
    /** The systems that use it, each with its software that does. */
    systems: (SoupLink & { software: SoupLink[] })[];
    requirements: SoupRequirement[];
}
export interface SoupOfSystem extends SoupLink { soup: { entry: SoupEntry; versions: SoupEntryVersion[]; software: SoupLink[] }[] }
export interface SoupPage { entries: SoupEntry[]; systems: SoupOfSystem[]; requirements: SoupRequirement[] }

/** The columns of the master list where a project names none (`preferences.soupColumns`). */
export const DEFAULT_SOUP_COLUMNS: readonly string[] = ['supplier', 'licenseExpression'];

const byName = (a: SoupLink, b: SoupLink) => a.name.localeCompare(b.name);
const last = (value: string) => value.slice(value.lastIndexOf('::') + (value.includes('::') ? 2 : 0));

export function soupPage(model: MemoModelDTO, columns: readonly string[]): SoupPage {
    const use = systemUse(model);
    const link = (id: string): SoupLink => ({ id, name: model.elements[id]?.name || last(id) });
    const ends = (type: string) => {
        const from = new Map<string, string[]>(), to = new Map<string, string[]>();
        for (const { sourceId, targetId } of relationshipsOfType(model, type)) {
            from.set(sourceId, [...(from.get(sourceId) ?? []), targetId]);
            to.set(targetId, [...(to.get(targetId) ?? []), sourceId]);
        }
        return { from, to };
    };
    const allocated = ends('allocatedTo').to, satisfying = ends('satisfiedBy').to, tests = ends('verifiedBy').from, evidence = ends('producesEvidence').from;
    const follow = (map: Map<string, string[]>, ids: string[]) => [...new Set(ids.flatMap(id => map.get(id) ?? []))];
    const systemNames = new Map((model.workspaceMembership?.workspaces ?? []).filter(w => w.scope === 'system').map(w => [w.root, w.name]));

    const requirements = new Map<string, SoupRequirement>();
    const requirement = (id: string): SoupRequirement => {
        const element = model.elements[id];
        if (!requirements.has(id)) requirements.set(id, {
            ...link(id), ref: element?.displayId ?? element?.shortId, text: element?.doc, soup: [],
            tests: follow(tests, [id]).map(test => ({
                ...link(test), evidence: follow(evidence, [test]).map(run => {
                    const attributes = model.elements[run]?.attributes ?? {};
                    return { ...link(run), verdict: last(attributes.verdict ?? ''), version: attributes.softwareVersion || undefined };
                }).sort(byName),
            })).sort(byName),
        });
        return requirements.get(id)!;
    };

    const entries = soupItems(model, null).map((item): SoupEntry => {
        const parts = [item.id, ...item.components.map(part => part.id)];
        const versions = item.versions.map(({ id, revision, releases }) => ({ id, revision, releases, systems: [...(use.get(id) ?? [])] }));
        const systems = new Set([...parts.flatMap(id => [...(use.get(id) ?? [])]), ...versions.flatMap(version => version.systems)]);
        const element = model.elements[item.id];
        const own = follow(satisfying, [...parts, ...follow(allocated, parts)]).map(requirement).sort(byName);
        for (const one of own) one.soup.push(link(item.id));
        return {
            id: item.id, name: item.name, libraryName: item.libraryName, description: element?.doc,
            values: columns.map(key => valueText(element?.attributes?.[key] ?? '')),
            versions, requirements: own,
            systems: [...systems].filter(id => systemNames.has(id))
                .map(id => ({ id, name: systemNames.get(id)!, software: item.software.filter(user => use.get(user.id)?.has(id)) })).sort(byName),
        };
    });
    const systems = [...new Set(entries.flatMap(entry => entry.systems.map(system => system.id)))].map((id): SoupOfSystem => ({
        id, name: systemNames.get(id)!,
        soup: entries.flatMap(entry => {
            const used = entry.systems.find(system => system.id === id);
            return used ? [{ entry, software: used.software, versions: entry.versions.filter(version => version.systems.includes(id)) }] : [];
        }),
    })).sort(byName);
    return { entries, systems, requirements: [...requirements.values()].sort(byName) };
}

/** The page for one system (or for what no system uses), and the rows a search finds in each list. */
export function filterSoupPage(page: SoupPage, system: string | null, search: string): SoupPage {
    const term = search.trim().toLowerCase();
    const has = (...texts: (string | undefined)[]) => !term || texts.some(text => text?.toLowerCase().includes(term));
    const inSystem = (entry: SoupEntry) => !system || (system === NO_SYSTEM ? entry.systems.length === 0 : entry.systems.some(one => one.id === system));
    const found = (entry: SoupEntry) => has(entry.name, entry.libraryName, entry.description, ...entry.values, ...entry.versions.map(version => version.revision));
    const wanted = (one: SoupRequirement) => has(one.name, one.ref, one.text, ...one.tests.map(test => test.name));
    const kept = page.entries.filter(inSystem);
    const ids = new Set(kept.map(entry => entry.id));
    return {
        // A requirement that matches keeps its SOUP, with the matching requirements alone.
        entries: kept.map(entry => (found(entry) ? entry : { ...entry, requirements: term ? entry.requirements.filter(wanted) : entry.requirements }))
            .filter(entry => found(entry) || entry.requirements.length > 0),
        systems: page.systems.filter(one => !system || one.id === system)
            .map(one => ({ ...one, soup: has(one.name) ? one.soup : one.soup.filter(({ entry }) => found(entry)) })).filter(one => one.soup.length > 0),
        requirements: page.requirements.map(one => ({ ...one, soup: one.soup.filter(soup => ids.has(soup.id)) }))
            .filter(one => one.soup.length > 0 && (wanted(one) || has(...one.soup.map(soup => soup.name)))),
    };
}
