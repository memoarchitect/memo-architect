// ─── An element's relationships, as the Relations tab and the Properties panel show them ───────────────────────
//
// Links are filed by the TYPE OF THE ITEM at the other end (software requirements, hazards, tests…), not by the
// relationship, because that is how a person reads "what is this connected to". Each link names its relationship and
// which way it points. Every item is read by its ids: the one the model shows (an authored providedId wins, per the
// display id) and, where it differs, the generated short id (SYS-1073), so a search by either finds it.
//
// One search covers both jobs: it narrows the links the element has, and lists the elements that could be linked,
// each with the relationships the ontology allows between the two. Legality is memo-tools' (`legalRelationshipTypes`);
// this file only arranges. The component renders what it returns.
import {
    findRelationshipDefinition, isAuthorableRelationship, legalRelationshipTypes,
    type LegalRelationshipOption, type MemoElement, type MemoModelDTO, type MemoRelationship,
    type OntologyRegistriesDTO, type RelationshipDirection,
} from '@memoarchitect/tools/browser';
import { elementRef } from './trace-labels';
import { ontologyKindOf } from './element-presentation';

/** The ids an element is read and found by. */
export interface ItemIds {
    /** What the model shows: the authored providedId or reference when there is one, else the short id. */
    primary?: string;
    /** The generated short id, when it differs from `primary`. */
    secondary?: string;
}

export interface LinkRow {
    relationshipId: string;
    otherId: string;
    name: string;
    ids: ItemIds;
    relationship: string;
    relationshipLabel: string;
    direction: RelationshipDirection;
    relationshipRef: MemoRelationship;
}

export interface LinkCard {
    /** The other end's kind; '' when the element is not in the model. */
    kind: string;
    rows: LinkRow[];
}

export interface AddCandidate {
    element: MemoElement;
    ids: ItemIds;
    /**
     * The relationships offered as buttons: those whose ends the ontology types to fit these two, and those this
     * element already uses, not already there between the two.
     */
    options: LegalRelationshipOption[];
    /** The other relationships allowed: the general ones any two elements can take, offered behind "More". */
    more: LegalRelationshipOption[];
    /** The links already between the two; filled only when the search asks for linked items. */
    linked: MemoRelationship[];
}

export function itemIds(element: (Pick<MemoElement, 'displayId' | 'shortId'> & { attributes?: Record<string, unknown> }) | undefined): ItemIds {
    if (!element) return {};
    const primary = elementRef(element) ?? element.shortId;
    const secondary = element.shortId && element.shortId !== primary ? element.shortId : undefined;
    return { primary, secondary };
}

/** Lower-cased words of what an item is found by: its name, its ids and the authored providedId. */
function searchText(element: MemoElement | undefined, ids: ItemIds, extra: string[] = []): string {
    const providedId = element?.attributes?.providedId;
    return [element?.name, element?.id, ids.primary, ids.secondary, typeof providedId === 'string' ? providedId : undefined, ...extra]
        .filter(Boolean).join(' ').toLowerCase();
}

const wordsOf = (query: string) => query.trim().toLowerCase().split(/\s+/).filter(Boolean);

/**
 * The element's links, one card per STEREOTYPE at the other end (the ontology kind, past the project's definitions: the
 * pump and its docking station are both «System»), the biggest card first; rows by id.
 */
export function linkCards(
    element: Pick<MemoElement, 'id'>,
    relationships: readonly MemoRelationship[],
    model: Pick<MemoModelDTO, 'elements'>,
    registries: OntologyRegistriesDTO,
): LinkCard[] {
    const byKind = new Map<string, LinkRow[]>();
    for (const relationship of relationships) {
        const direction: RelationshipDirection | undefined = relationship.sourceId === element.id ? 'outgoing'
            : relationship.targetId === element.id ? 'incoming' : undefined;
        if (!direction) continue;
        const otherId = direction === 'outgoing' ? relationship.targetId : relationship.sourceId;
        const other = model.elements[otherId];
        const row: LinkRow = {
            relationshipId: relationship.id, otherId, name: other?.name ?? otherId, ids: itemIds(other),
            relationship: relationship.type,
            relationshipLabel: findRelationshipDefinition(relationship.type, registries)?.label ?? relationship.type,
            direction, relationshipRef: relationship,
        };
        const kind = other ? ontologyKindOf(model, registries, other.kind) : '';
        const rows = byKind.get(kind);
        if (rows) rows.push(row); else byKind.set(kind, [row]);
    }
    const byId = (a: LinkRow, b: LinkRow) => (a.ids.primary ?? a.name).localeCompare(b.ids.primary ?? b.name, undefined, { numeric: true });
    return [...byKind].map(([kind, rows]) => ({ kind, rows: rows.sort(byId) }))
        .sort((a, b) => b.rows.length - a.rows.length || a.kind.localeCompare(b.kind));
}

/** The cards narrowed to the links whose item matches every word (name, ids, providedId, relationship). */
export function filterLinkCards(cards: readonly LinkCard[], model: Pick<MemoModelDTO, 'elements'>, query: string): LinkCard[] {
    const words = wordsOf(query);
    if (!words.length) return [...cards];
    return cards
        .map(card => ({
            kind: card.kind,
            rows: card.rows.filter(row => {
                const text = searchText(model.elements[row.otherId], row.ids, [row.relationshipLabel, row.relationship]);
                return words.every(word => text.includes(word));
            }),
        }))
        .filter(card => card.rows.length > 0);
}

/** Below this many characters the search only narrows the links; it does not look across the model. */
export const ADD_SEARCH_MIN = 2;

/** How a search for items to link is narrowed. */
export interface LinkSearchOptions {
    /** Only items of these stereotypes (ontology kinds, as `linkTypes` names them); empty or absent, every one. */
    kinds?: ReadonlySet<string>;
    /** At most this many; default 20. */
    limit?: number;
    /** Also list items already linked (with `linked` set), for a picker that shows and removes links too. */
    includeLinked?: boolean;
    /** List only the items already linked: what a picker shows before anything is typed or ticked. */
    linkedOnly?: boolean;
    /** A caller's narrower rule for which relationships, to which items, it offers. */
    allow?: (option: LegalRelationshipOption, other: MemoElement) => boolean;
}

/** One stereotype the element can link to, and how many items of it there are. */
export interface LinkType {
    kind: string;
    count: number;
    /**
     * Reached by a relationship that types this end to something specific (`derivesFrom` to a requirement, not
     * `governs` to any part), or already linked from this element: the types a picker shows first. The rest are reached
     * only by relationships the ontology declares between anything (`AllocatedTo` is `* -> *`), and wait behind
     * "More types".
     */
    suggested: boolean;
}

/** An end type is SPECIFIC when it covers at most this share of the ontology's kinds (MemoPart covers most; Requirement few). */
const SPECIFIC_SHARE = 0.25;

/** For each kind, how many of the ontology's kinds conform to it (itself and everything below it). */
function kindCoverage(registries: OntologyRegistriesDTO): Map<string, number> {
    const kinds = new Map((registries.kinds ?? []).map(kind => [kind.name, kind]));
    const coverage = new Map<string, number>();
    for (const kind of kinds.values()) {
        for (let name: string | undefined = kind.name, seen = new Set<string>(); name && !seen.has(name); name = kinds.get(name)?.superType?.split('::').pop()) {
            seen.add(name);
            coverage.set(name, (coverage.get(name) ?? 0) + 1);
        }
    }
    return coverage;
}

/** Whether an option types the OTHER element's end to something specific, by the ontology's own kind tree. */
function specificEnd(registries: OntologyRegistriesDTO): (option: LegalRelationshipOption) => boolean {
    const coverage = kindCoverage(registries);
    const limit = Math.max(1, (registries.kinds?.length ?? 0) * SPECIFIC_SHARE);
    return option => {
        const type = option.direction === 'outgoing' ? option.definition.targetEnd.type : option.definition.sourceEnd.type;
        return !!type && (coverage.get(type.split('::').pop()!) ?? 0) <= limit;
    };
}

/** A usage links to usages: a definition is a type, and the ontology allocates and traces its usages, not it. */
const linkable = (element: Pick<MemoElement, 'id' | 'isDefinition'>, other: MemoElement) =>
    other.id !== element.id && (element.isDefinition || !other.isDefinition);

/**
 * The stereotypes the ontology lets `element` link to, each with how many items it has and whether it is suggested:
 * what a picker's type checkboxes offer. Legality is by kind, so one item of each kind stands for the rest.
 */
export function linkTypes(
    element: Pick<MemoElement, 'id' | 'kind' | 'isDefinition'>,
    relationships: readonly MemoRelationship[],
    model: Pick<MemoModelDTO, 'elements'>,
    registries: OntologyRegistriesDTO,
    allow?: LinkSearchOptions['allow'],
): LinkType[] {
    const linkedTo = new Set(relationships.map(r => model.elements[r.sourceId === element.id ? r.targetId : r.sourceId])
        .filter((other): other is MemoElement => !!other)
        .map(other => ontologyKindOf(model, registries, other.kind)));
    const byKind = new Map<string, MemoElement[]>();
    for (const other of Object.values(model.elements)) {
        if (!linkable(element, other)) continue;
        const members = byKind.get(other.kind);
        if (members) members.push(other); else byKind.set(other.kind, [other]);
    }
    const specific = specificEnd(registries);
    const types = new Map<string, LinkType>();
    for (const [, members] of byKind) {
        const usable = legalRelationshipTypes(element, members[0], registries)
            .filter(option => isAuthorableRelationship(option.definition))
            .filter(option => !allow || members.some(member => allow(option, member)));
        if (!usable.length) continue;
        const kind = ontologyKindOf(model, registries, members[0].kind);
        const typed = usable.some(specific);
        const type = types.get(kind) ?? { kind, count: 0, suggested: linkedTo.has(kind) };
        type.count += members.length;
        type.suggested ||= typed;
        types.set(kind, type);
    }
    return [...types.values()].sort((a, b) => a.kind.localeCompare(b.kind));
}

/**
 * Elements the search finds that could be linked to `element`, each with the relationships the ontology allows
 * between the two and that are not already there. An exact id match comes first, then ids that start with the
 * search, then the rest by id. With no stereotype chosen the search needs `ADD_SEARCH_MIN` characters; with one, an
 * empty search lists that stereotype's items.
 */
export function addCandidates(
    element: Pick<MemoElement, 'id' | 'kind' | 'isDefinition'>,
    relationships: readonly MemoRelationship[],
    model: Pick<MemoModelDTO, 'elements'>,
    registries: OntologyRegistriesDTO,
    query: string,
    options: number | LinkSearchOptions = {},
): AddCandidate[] {
    const { kinds, limit = 20, includeLinked = false, linkedOnly = false, allow }: LinkSearchOptions = typeof options === 'number' ? { limit: options } : options;
    const words = wordsOf(query);
    const narrowed = !!kinds && kinds.size > 0;
    if (!narrowed && !linkedOnly && (query.trim().length < ADD_SEARCH_MIN || !words.length)) return [];
    const existing = new Set(relationships.map(r => `${r.type}|${r.sourceId}|${r.targetId}`));
    const between = new Map<string, MemoRelationship[]>();
    for (const r of relationships) {
        const otherId = r.sourceId === element.id ? r.targetId : r.targetId === element.id ? r.sourceId : undefined;
        if (otherId) between.set(otherId, [...(between.get(otherId) ?? []), r]);
    }
    // The relationships this element already takes part in, each way round, so a general one it uses (AllocatedTo →)
    // is a button too; the rest of the general ones wait behind "More".
    const usedKey = (type: string, direction: RelationshipDirection) => `${type.toLowerCase()}|${direction}`;
    const used = new Set(relationships.map(r => usedKey(r.type, r.sourceId === element.id ? 'outgoing' : 'incoming')));
    const specific = specificEnd(registries);
    const whole = query.trim().toLowerCase();
    const scored: { candidate: AddCandidate; score: number; key: string }[] = [];
    for (const other of Object.values(model.elements)) {
        if (!linkable(element, other)) continue;
        if (linkedOnly && !between.has(other.id)) continue;
        if (narrowed && !kinds!.has(ontologyKindOf(model, registries, other.kind))) continue;
        const ids = itemIds(other);
        if (words.length && !words.every(word => searchText(other, ids).includes(word))) continue;
        const allowed = legalRelationshipTypes(element, other, registries)
            .filter(option => isAuthorableRelationship(option.definition))
            .filter(option => !allow || allow(option, other))
            .filter(option => !existing.has(`${option.definition.name}|${option.sourceId}|${option.targetId}`));
        const linked = includeLinked || linkedOnly ? between.get(other.id) ?? [] : [];
        if (!allowed.length && !linked.length) continue;
        const primary = (option: LegalRelationshipOption) =>
            specific(option) || used.has(usedKey(option.definition.name, option.direction));
        const idList = [ids.primary, ids.secondary].filter(Boolean).map(id => id!.toLowerCase());
        const score = !whole ? (linked.length ? 0 : 1)
            : idList.includes(whole) ? 0 : idList.some(id => id.startsWith(whole)) ? 1 : 2;
        scored.push({
            candidate: { element: other, ids, options: allowed.filter(primary), more: allowed.filter(option => !primary(option)), linked },
            score, key: ids.primary ?? other.name,
        });
    }
    return scored
        .sort((a, b) => a.score - b.score || a.key.localeCompare(b.key, undefined, { numeric: true }))
        .slice(0, limit)
        .map(entry => entry.candidate);
}
