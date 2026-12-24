// ─── The ports of a model as a network ──────────────────────────────────────
//
// Which ports are joined, and by what: an interface or connection between two ports, a binding, a flow. A link end
// in a model names a part and a port on it (`gatewayA` and `lan`), and the port is often declared once, on the part's
// definition. Two gateways of one definition are two places in the network, so a node here is a PLACE: the port as
// reached through the parts that hold it, not the element that declares it.
//
// A join a definition states (the flow through a gateway, the binding of a connector to the chip behind it) holds in
// every part of that definition.
// ─────────────────────────────────────────────────────────────────────────────

import type { MemoElement, MemoModelDTO, MemoRelationship } from '@memoarchitect/tools/browser';

export const simpleName = (element: MemoElement) => element.shortName ?? element.id.split('::').pop()!;

/** One use of a part or port. The key is the id of the part at the top and the names down from it. */
export interface Place {
    key: string;
    element: MemoElement;
    /** What holds it; undefined for a part written at the top of a package. */
    above?: Place;
}

/** Two port places a relationship joins. */
export interface Join { relationship: MemoRelationship; from: Place; to: Place }

export interface PortNetwork {
    /** The uses of an element: one, or as many as the parts whose definition declares it. */
    placesOf: (elementId: string) => readonly Place[];
    /** Interfaces and connections between two ports. */
    links: Join[];
    /** Bindings between two ports: two names of one port. */
    bindings: Join[];
    /** Flows from one port to another. */
    flows: Join[];
}

/** The part a port place is on, past the connector a pin is nested in. */
export function partOf(place: Place): Place {
    let at = place;
    while (at.element.construct === 'port' && at.above) at = at.above;
    return at;
}

export const isWithin = (place: Place, key: string) => place.key === key || place.key.startsWith(`${key}::`);

const cache = new WeakMap<MemoModelDTO, PortNetwork>();

export function portNetwork(model: MemoModelDTO, definitionsOf: (element: MemoElement) => MemoElement[]): PortNetwork {
    const cached = cache.get(model);
    if (cached) return cached;

    const childrenOf = new Map<string, string[]>();
    for (const { id, owner, construct, isDefinition } of Object.values(model.elements)) {
        if (!owner || isDefinition || (construct !== 'part' && construct !== 'port')) continue;
        const list = childrenOf.get(owner);
        if (list) list.push(id); else childrenOf.set(owner, [id]);
    }
    const sourcesOf = (element: MemoElement) => [element, ...(element.isDefinition ? [] : definitionsOf(element))];

    /** The definition an element is declared in, however deep, and the names down from it. */
    const declaredIn = (id: string): { definition: string; names: string[] } | undefined => {
        const names: string[] = [];
        for (let at = model.elements[id]; at; at = model.elements[at.owner ?? '']) {
            if (at.isDefinition) return { definition: at.id, names };
            names.unshift(simpleName(at));
        }
        return undefined;
    };

    const places = new Map<string, Place>();
    const byElement = new Map<string, Place[]>();
    /** The places a definition's features stand in: every part of it. */
    const byDefinition = new Map<string, Place[]>();
    const push = (map: Map<string, Place[]>, id: string, place: Place) => {
        const list = map.get(id);
        if (list) list.push(place); else map.set(id, [place]);
    };
    const visit = (element: MemoElement, key: string, above: Place | undefined, within: ReadonlySet<string>): void => {
        if (places.has(key)) return;
        const place: Place = { key, element, ...(above ? { above } : {}) };
        places.set(key, place);
        push(byElement, element.id, place);
        const sources = sourcesOf(element);
        for (const source of sources) if (source.isDefinition) push(byDefinition, source.id, place);
        // A definition that holds a part of its own kind would nest without end.
        if (sources.some(source => within.has(source.id))) return;
        const inside = new Set([...within, ...sources.map(source => source.id)]);
        // Nearest first: a feature written again on the usage stands for the one it redefines.
        for (const source of sources) for (const child of childrenOf.get(source.id) ?? []) visit(model.elements[child], `${key}::${simpleName(model.elements[child])}`, place, inside);
    };
    const isStart = (element: MemoElement) => {
        const owner = model.elements[element.owner ?? ''];
        return owner?.construct !== 'part' && owner?.construct !== 'port';
    };
    const parts = Object.values(model.elements).filter(e => e.construct === 'part' || e.construct === 'port');
    for (const element of parts) if (!element.isDefinition && isStart(element)) visit(element, element.id, undefined, new Set());
    // A definition nothing uses yet can still be asked about.
    for (const element of parts) if (element.isDefinition && !byDefinition.has(element.id)) visit(element, element.id, undefined, new Set());

    /** Follows names down from a place, as far as they name parts and ports. */
    const follow = (start: Place | undefined, names: readonly string[]): Place | undefined => {
        let at = start;
        for (const name of names) {
            const next = at && places.get(`${at.key}::${name}`);
            if (!next) break;
            at = next;
        }
        return at;
    };
    const endOf = (elementId: string, end: string | undefined, definition: string | undefined, context: Place | undefined): Place | undefined => {
        const declared = definition === undefined ? undefined : declaredIn(elementId);
        const start = context && declared && declared.definition === definition ? follow(context, declared.names) : byElement.get(elementId)?.[0];
        const at = follow(start, (end ?? '').split('.').filter(Boolean));
        return at?.element.construct === 'port' ? at : undefined;
    };
    const joins = (types: readonly string[]): Join[] => {
        const found: Join[] = [];
        for (const relationship of model.relationships) {
            if (!types.includes(relationship.type)) continue;
            const { sourceId, sourceEnd, sourcePortId, targetId, targetEnd, targetPortId } = relationship;
            const definition = (declaredIn(sourceId) ?? declaredIn(targetId))?.definition;
            for (const context of definition === undefined ? [undefined] : byDefinition.get(definition) ?? []) {
                const from = endOf(sourceId, sourceEnd, definition, context) ?? endOf(sourcePortId ?? '', undefined, definition, context);
                const to = endOf(targetId, targetEnd, definition, context) ?? endOf(targetPortId ?? '', undefined, definition, context);
                if (from && to && from !== to) found.push({ relationship, from, to });
            }
        }
        return found;
    };

    const network: PortNetwork = {
        placesOf: id => byElement.get(id) ?? byDefinition.get(id) ?? [],
        links: joins(['interface', 'connect']),
        bindings: joins(['bind']),
        flows: joins(['flow']),
    };
    cache.set(model, network);
    return network;
}
