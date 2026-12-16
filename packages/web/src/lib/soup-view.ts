// ─── SOUP: the list, its versions, and the product releases that ship them ───
//
// A SOUP item is held once, with what does not change from version to version. A version is a release
// record of that item, a product release contains the versions it ships, and software points at the item
// it uses, never at a version. So "which version does this software use" is answered per product release.
//
// The kinds are matched through the kind registry, so a project's own specialization counts, and the attributes
// it adds are shown.
// ─────────────────────────────────────────────────────────────────────────────

import { idsInWorkspace, indexKinds, kindConformsTo, relationshipsOfType, type MemoModelDTO, type ValidationResult } from '@engine/browser';
import { attributeLabel } from './ontology-labels';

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
    /** The name people read. */
    name: string;
    /** The name code imports it by. */
    libraryName?: string;
    /** What it is made of, to any depth. A component is versioned with the item unless it has versions of its own. */
    components: (SoupLink & { libraryName?: string })[];
    facts: SoupFact[];
    versions: SoupVersionRow[];
    /** Software linked by `dependsOnSoup` to it or a component of it. */
    software: SoupLink[];
    /** Source modules with a plain dependency on it or a component of it. */
    modules: SoupLink[];
    findings: SoupFinding[];
}
const nameOf = (model: MemoModelDTO, id: string): string => model.elements[id]?.name || id.slice(id.lastIndexOf('::') + 2);
const byName = (a: SoupLink, b: SoupLink) => a.name.localeCompare(b.name);
const numeric = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

/** Attributes the page already shows another way: the name, the type, and the ones named in `shown`. */
const NOT_FACTS = ['label', 'usageType', 'providedId', 'libraryName'];

/** Facts a reader looks for first. The rest keep the order the model gives them. */
const LEADING = ['supplier', 'licenseExpression'];
const rank = (key: string) => LEADING.includes(key) ? LEADING.indexOf(key) : LEADING.length;

/** `SomeKind::separateProcess` → `separate process`; a Boolean as yes or no. */
export function valueText(value: string): string {
    if (value === 'true' || value === 'false') return value === 'true' ? 'yes' : 'no';
    return /^\w+Kind::/.test(value) ? value.replace(/^\w+Kind::/, '').replace(/([a-z])([A-Z])/g, (_, a: string, b: string) => `${a} ${b.toLowerCase()}`) : value;
}

/** `endOfSupport` → `End of support`, with the value in words. */
export function facts(model: MemoModelDTO, id: string, shown: readonly string[] = []): SoupFact[] {
    return Object.entries(model.elements[id]?.attributes ?? {})
        .filter(([key, value]) => value && !NOT_FACTS.includes(key) && !shown.includes(key))
        .sort(([a], [b]) => rank(a) - rank(b))
        .map(([key, value]) => ({ label: attributeLabel(key), value: valueText(value) }));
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
    const sources = (type: string, ...ids: string[]) => [...new Set(relationshipsOfType(model, type).filter(r => ids.includes(r.targetId)).map(r => r.sourceId))];
    const library = (id: string) => model.elements[id]?.attributes?.libraryName || undefined;
    const held = relationshipsOfType(model, 'composes').filter(r => isKind(r.sourceId, SOUP_KIND) && isKind(r.targetId, SOUP_KIND));
    const componentIds = new Set(held.map(r => r.targetId));
    const within = (id: string): string[] => held.filter(r => r.sourceId === id).flatMap(r => [r.targetId, ...within(r.targetId)]);
    const links = (ids: string[]): SoupLink[] => ids.map(id => ({ id, name: nameOf(model, id) })).sort(byName);
    const findings = (id: string): SoupFinding[] => (validation?.violations ?? []).filter(v => v.elementId === id)
        .map(v => ({ ruleId: v.ruleId, description: v.description, severity: v.severity }));
    return elements
        .filter(e => isKind(e.id, SOUP_KIND) && !componentIds.has(e.id) && !(e.isDefinition && usedAsType.has(e.shortName ?? e.name)))
        .map(e => ({ element: e, parts: within(e.id) }))
        .map(({ element: e, parts }) => ({
            id: e.id, name: nameOf(model, e.id), libraryName: library(e.id),
            components: parts.map(id => ({ id, name: nameOf(model, id), libraryName: library(id) })).sort(byName),
            facts: facts(model, e.id), findings: findings(e.id),
            software: links(sources('dependsOnSoup', e.id, ...parts)),
            modules: links(sources('dependency', e.id, ...parts).filter(id => isKind(id, MODULE_KIND))),
            versions: sources('releaseOf', e.id).map(id => ({
                id, revision: model.elements[id]?.attributes?.revision || nameOf(model, id),
                status: (model.elements[id]?.attributes?.status ?? '').replace(/^.*::/, ''),
                facts: facts(model, id, ['revision', 'status']),
                releases: links(sources('contains', id)), findings: findings(id),
            })).sort((a, b) => numeric(a.revision, b.revision)),
        }))
        .sort(byName);
}

export interface ReleaseSoupRow {
    item: SoupItemRow;
    /** The versions of it the release contains: one, or none when the release does not say which. */
    versions: SoupVersionRow[];
    /** Software and modules that use it and that no system holds, so whether this release ships them is not known. */
    unplaced: { software: SoupLink[]; modules: SoupLink[] };
}

/**
 * The SOUP of one release of `systemId`: what it contains, and what its software uses without the release naming a
 * version. The list of items serves every product, so what another system uses is left out.
 */
export function soupOfRelease(model: MemoModelDTO, items: readonly SoupItemRow[], releaseId: string, systemId: string | undefined): ReleaseSoupRow[] {
    const membership = model.workspaceMembership;
    const inSystem = idsInWorkspace(membership, systemId ?? null);
    const unassigned = new Set(membership?.unassigned ?? []);
    const own = (links: SoupLink[]) => inSystem ? links.filter(link => inSystem.has(link.id)) : links;
    const unplaced = (links: SoupLink[]) => inSystem ? links.filter(link => !inSystem.has(link.id) && unassigned.has(link.id)) : [];
    return items.map(item => ({
        item: { ...item, software: own(item.software), modules: own(item.modules) },
        versions: item.versions.filter(v => v.releases.some(r => r.id === releaseId)),
        unplaced: { software: unplaced(item.software), modules: unplaced(item.modules) },
    })).filter(row => row.versions.length > 0 || row.item.software.length > 0);
}
