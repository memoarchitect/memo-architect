// ─── SOUP: the list, its versions, and the product releases that ship them ───
//
// A SOUP item is held once, with what does not change from version to version. A version is a release
// record of that item, a product release contains the versions it ships, and software points at the item
// it uses, never at a version. So "which version does this software use" is answered per product release.
//
// `isSoupVersion` is the one test that tells such a record from a release of the product's own items: a
// supplier's release has no commit to open and is not a system-of-systems version. The kinds are matched
// through the kind registry, so a project's own specialization counts, and its added attributes are shown.
// ─────────────────────────────────────────────────────────────────────────────

import { indexKinds, kindConformsTo, relationshipsOfType, type MemoModelDTO, type ValidationResult } from '@engine/browser';

export const SOUP_KIND = 'SOUPSoftwareModule';
const MODULE_KIND = 'SoftwareModule';

export interface SoupFinding { ruleId: string; description: string; severity: string }
export interface SoupLink { id: string; name: string }
export interface SoupFact { label: string; value: string }

export interface SoupVersionRow {
    id: string;
    revision: string;
    status: string;
    facts: SoupFact[];
    /** Product releases that contain it. */
    releases: SoupLink[];
    findings: SoupFinding[];
}
export interface SoupItemRow {
    id: string;
    name: string;
    facts: SoupFact[];
    versions: SoupVersionRow[];
    /** Software linked to it by `dependsOnSoup`. */
    software: SoupLink[];
    /** Source modules with a plain dependency on it. */
    modules: SoupLink[];
    findings: SoupFinding[];
}
export interface SoupReleaseColumn extends SoupLink {
    /** SOUP item id → the revisions of it this release contains. */
    revisions: Map<string, string[]>;
}

const nameOf = (model: MemoModelDTO, id: string): string => model.elements[id]?.name || id.slice(id.lastIndexOf('::') + 2);
const byName = (a: SoupLink, b: SoupLink) => a.name.localeCompare(b.name);
const numeric = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

/** Tells whether a release record is a version of a SOUP item. */
export function soupVersionTest(model: MemoModelDTO): (recordId: string) => boolean {
    const kinds = indexKinds(model.registries?.kinds ?? []);
    const versions = new Set(relationshipsOfType(model, 'releaseOf')
        .filter(r => { const kind = model.elements[r.targetId]?.kind; return kind !== undefined && kindConformsTo(kind, SOUP_KIND, kinds); })
        .map(r => r.sourceId));
    return id => versions.has(id);
}

/** Attributes the page already shows another way: the name, the type, and the ones named in `shown`. */
const NOT_FACTS = ['label', 'usageType', 'providedId'];

/** `endOfSupport` → `End of support`; an enumeration value without its enumeration. */
function facts(model: MemoModelDTO, id: string, shown: readonly string[] = []): SoupFact[] {
    return Object.entries(model.elements[id]?.attributes ?? {})
        .filter(([key, value]) => value && !NOT_FACTS.includes(key) && !shown.includes(key))
        .map(([key, value]) => {
            const words = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
            return { label: words.charAt(0).toUpperCase() + words.slice(1), value: value.replace(/^\w+Kind::/, '') };
        });
}

/** Every SOUP item the model lists, by name. The list is the project's, so a workspace does not narrow it. */
export function soupItems(model: MemoModelDTO, validation: ValidationResult | null): SoupItemRow[] {
    const kinds = indexKinds(model.registries?.kinds ?? []);
    const isKind = (id: string, kind: string) => {
        const actual = model.elements[id]?.kind;
        return actual !== undefined && kindConformsTo(actual, kind, kinds);
    };
    const elements = Object.values(model.elements);
    // A definition other elements are typed by is a project's own kind of SOUP, not a SOUP item.
    const usedAsType = new Set(elements.map(e => e.attributes?.usageType).filter(Boolean));
    const sources = (type: string, id: string) => [...new Set(relationshipsOfType(model, type).filter(r => r.targetId === id).map(r => r.sourceId))];
    const links = (ids: string[]): SoupLink[] => ids.map(id => ({ id, name: nameOf(model, id) })).sort(byName);
    const findings = (id: string): SoupFinding[] => (validation?.violations ?? []).filter(v => v.elementId === id)
        .map(v => ({ ruleId: v.ruleId, description: v.description, severity: v.severity }));
    return elements
        .filter(e => isKind(e.id, SOUP_KIND) && !(e.isDefinition && usedAsType.has(e.shortName ?? e.name)))
        .map(e => ({
            id: e.id, name: nameOf(model, e.id), facts: facts(model, e.id), findings: findings(e.id),
            software: links(sources('dependsOnSoup', e.id)),
            modules: links(sources('dependency', e.id).filter(id => isKind(id, MODULE_KIND))),
            versions: sources('releaseOf', e.id).map(id => ({
                id, revision: model.elements[id]?.attributes?.revision || nameOf(model, id),
                status: (model.elements[id]?.attributes?.status ?? '').replace(/^.*::/, ''),
                facts: facts(model, id, ['revision', 'status']),
                releases: links(sources('contains', id)), findings: findings(id),
            })).sort((a, b) => numeric(a.revision, b.revision)),
        }))
        .sort(byName);
}

/** The product releases that contain a SOUP version, each with the versions it ships. */
export function soupByRelease(items: readonly SoupItemRow[]): SoupReleaseColumn[] {
    const columns = new Map<string, SoupReleaseColumn>();
    for (const item of items) for (const version of item.versions) for (const release of version.releases) {
        const column = columns.get(release.id) ?? { ...release, revisions: new Map<string, string[]>() };
        column.revisions.set(item.id, [...(column.revisions.get(item.id) ?? []), version.revision]);
        columns.set(release.id, column);
    }
    return [...columns.values()].sort((a, b) => numeric(a.name, b.name));
}
