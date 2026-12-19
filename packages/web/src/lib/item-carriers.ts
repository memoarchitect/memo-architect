// ─── What carries a transfer, read from links ─────────────────────────────────
//
// A transfer between two functions is carried by what it is allocated to: an interface between the two parts that
// perform them (`allocate transfer to link`), or a flow inside one. A messaging interface reaches its topic through
// its ports: every publisher and subscriber names the same topic usage (`ref :>> topic = cameraTopic`). Nothing here
// reads a label, a name pattern or a message schema, so a model whose messages carry no field list still shows what
// carries each transfer, and a label that changes changes nothing.

import { relationshipsOfType, type MemoElement, type MemoModelDTO, type MemoRelationship } from '@engine/browser';

export interface Carrier {
    /** The interface (or the flow inside one) the transfer is allocated to. */
    link: MemoRelationship;
    /** The topic usage the link's ports name, when they name one. */
    topic?: MemoElement;
}

const names = new WeakMap<MemoModelDTO, Map<string, MemoElement[]>>();
/** Declared name → the elements declaring it, built once per model. */
function byDeclaredName(model: MemoModelDTO) {
    let index = names.get(model);
    if (!index) {
        index = new Map();
        for (const el of Object.values(model.elements)) {
            const name = el.shortName ?? el.id.split('::').pop()!;
            const list = index.get(name);
            if (list) list.push(el); else index.set(name, [el]);
        }
        names.set(model, index);
    }
    return index;
}

const commonPrefix =(a: string, b: string) => {
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    return i;
};

/**
 * The element an authored name refers to, seen from `from`: the one with that qualified id, else the one whose
 * declared name it is. Of several declared with that name, the one declared nearest `from` (the longest shared
 * qualified prefix), which is how SysML resolves a name against the enclosing namespaces.
 */
export function resolveName(model: MemoModelDTO, name: string | undefined, from: string, accept: (el: MemoElement) => boolean): MemoElement | undefined {
    if (!name) return undefined;
    const exact = model.elements[name];
    if (exact && accept(exact)) return exact;
    const last = name.split('::').pop()!;
    const suffix = `::${name}`;
    let best: MemoElement | undefined;
    let bestScore = -1;
    let tied = false;
    for (const el of byDeclaredName(model).get(last) ?? []) {
        if (name !== last && !el.id.endsWith(suffix)) continue;
        if (!accept(el)) continue;
        const score = commonPrefix(el.id, from);
        if (score > bestScore) { best = el; bestScore = score; tied = false; }
        else if (score === bestScore) tied = true;
    }
    // Two declarations equally near: the name does not say which, so it resolves to neither.
    return tied ? undefined : best;
}

const isTopicUsage = (el: MemoElement) => el.construct === 'item' && !el.isDefinition;

/** The topic usage a port names (`ref :>> topic = …`), if any. */
export function topicOfPort(model: MemoModelDTO, portId: string | undefined): MemoElement | undefined {
    const port = portId ? model.elements[portId] : undefined;
    return resolveName(model, port?.attributes?.topic, port?.id ?? '', isTopicUsage);
}

/** The topic a link joins: the one its ports name. A link whose two ends name different topics names none. */
export function topicOfLink(model: MemoModelDTO, link: MemoRelationship): MemoElement | undefined {
    const ends = [link.sourcePortId ?? link.sourceId, link.targetPortId ?? link.targetId];
    const topics = ends.map(id => topicOfPort(model, id)).filter((t): t is MemoElement => !!t);
    return topics.length && topics.every(t => t.id === topics[0].id) ? topics[0] : undefined;
}

/** Every transfer allocated to a link, with the link and its topic. One transfer may be carried by several links. */
export function carrierIndex(model: MemoModelDTO): Map<string, Carrier[]> {
    const links = new Map(relationshipsOfType(model, 'interface', 'connection', 'flow').map(r => [r.id, r]));
    const index = new Map<string, Carrier[]>();
    for (const rel of relationshipsOfType(model, 'allocatedTo')) {
        const link = links.get(rel.targetId);
        if (!link || !links.has(rel.sourceId)) continue;
        const list = index.get(rel.sourceId) ?? [];
        list.push({ link, topic: topicOfLink(model, link) });
        index.set(rel.sourceId, list);
    }
    return index;
}

/** The label a reader knows a topic by: its authored label, else its declared name. */
export const topicLabel = (topic: MemoElement) => topic.attributes?.label || topic.shortName || topic.name;
