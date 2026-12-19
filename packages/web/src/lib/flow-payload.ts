import { relationshipsOfType, type MemoElement, type MemoModelDTO, type MemoRelationship } from '@engine/browser';
import { elementUrl } from '../router';
import { typeLabel } from './ontology-labels';
import { topicOfLink } from './item-carriers';

export interface PayloadDefinition {
    name: string;
    href: string;
    description?: string;
    constraints: {
        id: string;
        owner: string;
        name: string;
        href: string;
        description?: string;
        expression?: string;
        inputs?: Record<string, string>;
    }[];
}

interface MessageFields {
    definition?: PayloadDefinition;
    message: string;
    fields: string[];
}

export interface FlowPayload extends MessageFields {
    items: { id: string; label: string; type: string; definition?: PayloadDefinition; member?: MessageFields & { name: string } }[];
}

/** Index declared item types. An ambiguous short name cannot identify a wire schema. */
export function itemDefinitions(model: MemoModelDTO) {
    const definitions = new Map<string, MemoElement | undefined>();
    for (const el of Object.values(model.elements)) {
        if (!el.isDefinition || el.construct !== 'item') continue;
        const name = el.shortName ?? el.id.split('::').pop()!;
        definitions.set(name, definitions.has(name) ? undefined : el);
        if (el.id !== name) definitions.set(el.id, el);
        const wire = el.attributes.rosTypeName;
        if (wire) definitions.set(wire, definitions.has(wire) ? undefined : el);
    }
    return definitions;
}

/** Resolve the logical transfers allocated to a transport flow or its interface.
 * Only use an endpoint match when it identifies one interface and one transport.
 * Field names belong to the message, never to the list of logical transfers. */
export function flowPayloads(model: MemoModelDTO): Map<string, FlowPayload> {
    const result = new Map<string, FlowPayload>();
    const allocated = new Map<string, Set<string>>();
    const flows = new Map<string, MemoRelationship>();
    const interfaces = new Map<string, string | null>();
    const pair = (r: MemoRelationship) => JSON.stringify([r.sourceId, r.targetId]);
    for (const rel of relationshipsOfType(model, 'allocatedTo', 'flow', 'interface')) {
        if (rel.type === 'allocatedTo') {
            const ids = allocated.get(rel.targetId) ?? new Set();
            ids.add(rel.sourceId);
            allocated.set(rel.targetId, ids);
        }
        if (rel.type === 'flow' && rel.flowItem) flows.set(rel.id, rel);
        if (rel.type === 'interface') {
            const key = pair(rel);
            interfaces.set(key, interfaces.has(key) ? null : rel.id);
        }
    }
    if (!allocated.size || !flows.size) return result;
    const definitions = itemDefinitions(model);
    // Bindings on the sending or receiving end identify the wire member,
    // even when several members share the same type or names differ.
    const members = new Map<string, Set<string>>();
    const endKey = (id: string, end: string, port: string, payload: string) => JSON.stringify([id, end, port, payload]);
    function record(id: string, end: string, port: string, path: string) {
        const [payload, field] = path.split('.');
        if (!field) return;
        const key = endKey(id, end.split('.')[0], port, payload);
        const names = members.get(key) ?? new Set();
        names.add(field);
        members.set(key, names);
    }
    for (const r of relationshipsOfType(model, 'bind')) {
        if (!r.sourceEnd || !r.targetEnd) continue;
        record(r.sourceId, r.sourceEnd, r.targetId, r.targetEnd);
        record(r.targetId, r.targetEnd, r.sourceId, r.sourceEnd);
    }
    // Follow each definition independently. Sharing a wire format never makes
    // assertions on one logical item apply to the other items using that format.
    const assertions = new Map<string, MemoElement[]>();
    for (const el of Object.values(model.elements)) {
        if (el.construct !== 'constraint' || !el.owner || el.attributes.constraintRole !== 'assert') continue;
        const list = assertions.get(el.owner) ?? [];
        list.push(el);
        assertions.set(el.owner, list);
    }
    function lineage(type: string) {
        const chain: MemoElement[] = [];
        const seen = new Set<string>();
        for (let def = definitions.get(type); def && !seen.has(def.id); def = definitions.get(def.kind)) {
            seen.add(def.id);
            chain.push(def);
        }
        return chain;
    }
    function describe(chain: MemoElement[]): PayloadDefinition | undefined {
        const [first] = chain;
        if (!first) return;
        return {
            name: first.shortName ?? first.name,
            href: elementUrl(first),
            description: first.doc || first.attributes.description,
            constraints: chain.flatMap(owner => (assertions.get(owner.id) ?? []).map(usage => {
                const reference = usage.constraintDefinition;
                const definition = reference && model.elements[reference.id];
                const target = definition ?? usage;
                return {
                    id: usage.id, owner: owner.shortName ?? owner.name,
                    name: target.shortName ?? target.name, href: elementUrl(target),
                    description: usage.doc || definition?.doc,
                    expression: usage.attributes.expression ?? definition?.attributes.expression,
                    inputs: reference?.inputs,
                };
            })),
        };
    }
    function schemaOf(type: string) {
        let message = '', schema = '';
        const chain = lineage(type);
        for (const def of chain) {
            message ||= def.attributes.rosTypeName?.trim();
            schema ||= def.attributes.messageSchema?.trim();
        }
        return { definition: describe(chain), message: message || type, fields: (schema || '').split(/[,\n]/).map(field => field.trim()).filter(Boolean) };
    }
    const pairs = new Set<string>();
    for (const flow of flows.values()) {
        const key = pair(flow);
        if (pairs.has(key)) interfaces.set(key, null);
        pairs.add(key);
    }
    for (const flow of flows.values()) {
        const link = interfaces.get(pair(flow));
        const ids = allocated.get(flow.id) ?? (link ? allocated.get(link) : undefined);
        if (!ids) continue;
        const schema = schemaOf(flow.flowItem!);
        const items = [...ids].flatMap(id => {
            const transfer = flows.get(id);
            if (!transfer?.flowItem) return [];
            const type = transfer.flowItem;
            const label = definitions.get(type)?.attributes.label || typeLabel(model, type);
            const item = { id, label, type, definition: describe(lineage(type)) };
            const fields = new Set([
                ...members.get(endKey(transfer.sourceId, transfer.sourceEnd, flow.sourceId, flow.sourceEnd)) ?? [],
                ...members.get(endKey(transfer.targetId, transfer.targetEnd, flow.targetId, flow.targetEnd)) ?? [],
            ]);
            if (fields.size === 1) {
                const [name] = fields;
                const field = schema.fields.map(f => f.split(/\s+/)).find(parts => parts[1] === name);
                if (field) {
                    const nested = schemaOf(field[0]);
                    if (nested.fields.length) return [{ ...item, member: { name, ...nested } }];
                }
            }
            return [item];
        });
        if (!items.length) continue;
        // What a link carries does not depend on a field list: a message with no schema in the model still carries
        // the items allocated to it, and shows them with no fields.
        result.set(flow.id, { items, ...schema });
    }
    // A link with no flow inside it, as a generated publish/subscribe graph is drawn: the items allocated to the
    // link itself, in the message type of the topic its ports name.
    for (const link of relationshipsOfType(model, 'interface')) {
        // A flow between the same two ends is the link's own transport, and shows the items above.
        if (result.has(link.id) || pairs.has(pair(link))) continue;
        const ids = allocated.get(link.id);
        if (!ids) continue;
        const topic = topicOfLink(model, link);
        const schema = topic ? schemaOf(topic.kind) : { message: '', fields: [] as string[] };
        const items = [...ids].flatMap(id => {
            const transfer = flows.get(id);
            if (!transfer?.flowItem) return [];
            const type = transfer.flowItem;
            return [{ id, label: definitions.get(type)?.attributes.label || typeLabel(model, type), type, definition: describe(lineage(type)) }];
        });
        if (items.length) result.set(link.id, { items, ...schema });
    }
    return result;
}
