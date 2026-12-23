// ─── What carries a transfer, read from links ─────────────────────────────────
//
// A transfer between two functions is carried by what it is allocated to: an interface between the two parts that
// perform them (`allocate transfer to link`), or a flow inside one. A messaging interface reaches its topic through
// its ports: every publisher and subscriber names the same topic usage (`ref :>> topic = cameraTopic`). Nothing here
// reads a label, a name pattern or a message schema, so a model whose messages carry no field list still shows what
// carries each transfer, and a label that changes changes nothing.

import { relationshipsOfType, resolveName, type MemoElement, type MemoModelDTO, type MemoRelationship } from '@engine/browser';

export interface Carrier {
    /** The interface (or the flow inside one) the transfer is allocated to. */
    link: MemoRelationship;
    /** The topic usage the link's ports name, when they name one. */
    topic?: MemoElement;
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
    const links = new Map(relationshipsOfType(model, 'interface', 'connect', 'flow').map(r => [r.id, r]));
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
