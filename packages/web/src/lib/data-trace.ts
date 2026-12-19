import { relationshipsOfType, indexKinds, kindConformsTo, dataFlow, dtoToModel, linksBetween, type MemoElement, type MemoModelDTO } from '@engine/browser';
import { dependencyLayers } from './dependency-layers';
import { allocationIndex } from './functional-allocation';
import { itemDefinitions } from './flow-payload';
import { carrierIndex, topicLabel, topicOfLink, type Carrier } from './item-carriers';
import { typeLabel } from './ontology-labels';

interface Transfer {
    id: string;
    type: string;
    label: string;
    family: string;
    terms: string;
    /** The item's parts, by what a reader calls each: an item is found by a part it carries. */
    parts: { label: string; terms: string }[];
    /** The data that holds the item as a part, at any depth: an item is found by the data it is a part of. */
    holders: { label: string; terms: string }[];
    /** What the transfer is allocated to, and the topic each of those links names. */
    carriers: Carrier[];
    /** Each carrying topic as a reader names it, with the message type it is declared with. */
    carried: string[];
    /** Set once both steps are known: the two steps run on different parts and nothing carries the transfer. */
    open?: boolean;
    /** Worked out from the two functions' parameter types: no flow is written for it. */
    derived?: boolean;
    /** The part of the sender's output it is, as a path (`sample.trackingData`), when it is a part. */
    via?: string;
}
interface Step {
    action: MemoElement;
    nodes: MemoElement[];
    inputs: Transfer[];
    outputs: Transfer[];
}
export type TraceRole = 'Source' | 'Process' | 'Sink';

/** Index typed action-to-action transfers throughout the workspace, including
 * transfers internal to a component. Topic membership alone proves no processing.
 * A transfer's topic is read from the link it is allocated to, never from a label. */
export function dataTraceIndex(model: MemoModelDTO) {
    const definitions = itemDefinitions(model);
    const allocations = allocationIndex(model);
    const registry = indexKinds(model.registries?.kinds ?? []);
    const carriers = carrierIndex(model);
    // The parts each item definition declares: item usages it owns, read by name, label and type.
    const partsOf = new Map<string, { label: string; terms: string }[]>();
    for (const el of Object.values(model.elements)) {
        if (el.construct !== 'item' || el.isDefinition || !el.owner || model.elements[el.owner]?.construct !== 'item') continue;
        const type = definitions.get(el.kind);
        const label = el.attributes.label || el.name;
        const terms = [el.name, label, type?.attributes.label, type?.name].filter(Boolean).join(' ').toLowerCase();
        partsOf.set(el.owner, [...(partsOf.get(el.owner) ?? []), { label: type?.attributes.label || label, terms }]);
    }
    const semantic = dtoToModel(model);
    const flow = dataFlow(semantic);
    const steps = new Map<string, Step>();
    const edges: { source: string; target: string }[] = [];
    const families = new Map<string, number>();
    function step(action: MemoElement): Step {
        const previous = steps.get(action.id);
        if (previous) return previous;
        const nodes = (allocations.get(action.id) ?? []).map(id => model.elements[id])
            .filter(el => el.construct === 'part' && !el.isDefinition);
        const next = { action, nodes, inputs: [], outputs: [] };
        steps.set(action.id, next);
        return next;
    }
    // The definition a definition specializes: its project supertype, else its MEMO kind.
    const parentOf = (def: MemoElement) => definitions.get(def.specializes?.[0] ?? '') ?? definitions.get(def.kind);
    // The data definitions that hold a type as a part, at any depth, cached by type.
    const itemDefs = Object.values(model.elements).filter(el => el.isDefinition && el.construct === 'item');
    const holdersCache = new Map<string, Transfer['holders']>();
    const holdersOf = (type: string): Transfer['holders'] => {
        const known = holdersCache.get(type);
        if (known) return known;
        // The type and every definition it is a form of: data that holds TrackingData holds its raw form too.
        const wanted = flow.resolve(type);
        const lineage = itemDefs.filter(def => flow.conforms(wanted, def.id)).map(def => def.id);
        const out = itemDefs.filter(def => !lineage.includes(def.id)
            && lineage.some(form => flow.pathsTo(def.id, form).some(path => path.length > 0)))
            .map(def => {
                const label = def.attributes.label || def.name;
                return { label, terms: [def.name, label, def.shortName].filter(Boolean).join(' ').toLowerCase() };
            });
        holdersCache.set(type, out);
        return out;
    };
    function transfer(id: string, type: string, carried: Carrier[]): Transfer {
        const label = definitions.get(type)?.attributes.label || typeLabel(model, type);
        const names = new Set([type, label]);
        let family = label;
        const seen = new Set<string>();
        const parts: Transfer['parts'] = [];
        for (let def = definitions.get(type); def && !seen.has(def.id); def = parentOf(def)) {
            seen.add(def.id);
            parts.push(...(partsOf.get(def.id) ?? []));
            family = def.attributes.label || def.name;
            names.add(family);
            names.add(def.shortName ?? def.id);
        }
        const out: Transfer = { type, label, family, id, terms: [...names].join(' ').toLowerCase(), parts, holders: holdersOf(type), carriers: carried, carried: [] };
        // The topic, and the message type it is declared with: the carrier and the wire format, never the meaning.
        out.carried = carried.flatMap(c => c.topic
            ? [`${topicLabel(c.topic)} · ${definitions.get(c.topic.kind)?.attributes.label || typeLabel(model, c.topic.kind)}`] : []);
        return out;
    }
    function connect(from: MemoElement, to: MemoElement, item: Transfer) {
        edges.push({ source: from.id, target: to.id });
        const sender = step(from), receiver = step(to);
        sender.outputs.push(item);
        receiver.inputs.push(item);
        const apart = sender.nodes.length > 0 && receiver.nodes.length > 0
            && !sender.nodes.some(node => receiver.nodes.some(other => other.id === node.id));
        item.open = apart && !item.carriers.length;
        families.set(item.family, (families.get(item.family) ?? 0) + 1);
    }
    // A written flow of a part (`tracking.tipLocation`) travels inside the data the receiving function takes: it is
    // listed as that data, with the part it takes, so a search for the data finds it.
    const writtenInto = new Map(flow.links.flatMap(link => link.relationship ? [[link.relationship, link.target] as const] : []));
    for (const r of relationshipsOfType(model, 'flow')) {
        const into = writtenInto.get(r.id);
        const type = into ? (into.path.length ? into.parameterType : r.flowItem ?? into.type) : r.flowItem;
        if (!type) continue;
        const from = model.elements[r.sourceId], to = model.elements[r.targetId];
        if (from?.construct !== 'action' || to?.construct !== 'action') continue;
        const item = transfer(r.id, type, carriers.get(r.id) ?? []);
        const path = r.sourceEnd?.split('.').filter(Boolean) ?? [];
        if (path.length > 1) item.via = path.join('.');
        connect(from, to, item);
    }
    // The links no flow is written for: an output whose type, or a part of it, is what an input takes. What carries
    // one between two parts is any interface between them; the trace names its topic, the rules judge it.
    const wires = wiresByMapping(semantic, flow);
    for (const link of flow.links) {
        if (link.relationship) continue;
        const from = model.elements[link.source.function], to = model.elements[link.target.function];
        if (!from || !to) continue;
        const nodesOf = (el: MemoElement) => step(el).nodes.map(node => node.id);
        const between = nodesOf(from).flatMap(a => nodesOf(to).flatMap(b => a === b ? [] : linksBetween(semantic, a, b)))
            .map(rel => ({ link: rel, topic: topicOfLink(model, rel) }));
        // Of the topics between the two nodes, those whose message type a DataMapping says carries this data, or a
        // part of it. With no mapping for the data, or none that fits, every topic between them is shown.
        const wireTypes = wires(link.target.type);
        const fitting = wireTypes.length ? between.filter(c => c.topic && wireTypes.some(w => flow.conforms(c.topic!.typedBy ?? c.topic!.kind, w))) : [];
        const carried = fitting.length ? fitting : between;
        const item = transfer(`derived:${from.id}.${link.source.parameter}->${to.id}.${link.target.parameter}`, link.target.type, carried);
        item.derived = true;
        if (link.source.path.length) item.via = [link.source.parameter, ...link.source.path].join('.');
        connect(from, to, item);
    }
    const ordered = dependencyLayers([...steps.keys()], edges).flat().map(id => steps.get(id)!);
    const ros = (node: MemoElement) => node.kind === 'RosNode' || kindConformsTo(node.kind, 'RosNode', registry);
    const hasNodes = ordered.some(s => s.nodes.some(ros));
    const choices = [...families.keys()].sort((a, b) => families.get(b)! - families.get(a)!);
    return { steps: ordered, choices, hasNodes, ros };
}

/** Search the declared type and its supertypes. A processor both consumes
 * and emits matching data. Keep ancillary inputs visible but out of the match. */
export function queryDataTrace(index: ReturnType<typeof dataTraceIndex>, query: string, role: TraceRole | 'All', rosOnly: boolean) {
    const words = query.trim().toLowerCase().split(/\s+/);
    const whole = (item: Transfer) => words.every(word => item.terms.includes(word));
    // A question names the information, or one part of it: either finds the item that travels.
    const part = (item: Transfer) => item.parts.find(p => words.every(word => p.terms.includes(word)));
    // Or the data the item is a part of: a question about the whole finds each of its parts on its own path.
    const holder = (item: Transfer) => item.holders.find(h => words.every(word => h.terms.includes(word)));
    const matches = (item: Transfer) => whole(item) || part(item) !== undefined || holder(item) !== undefined;
    const rows = index.steps.flatMap(step => {
        const inputs = step.inputs.filter(matches), outputs = step.outputs.filter(matches);
        if (!inputs.length && !outputs.length) return [];
        const status: TraceRole = !inputs.length ? 'Source' : !outputs.length ? 'Sink' : 'Process';
        if (role !== 'All' && status !== role) return [];
        const nodes = rosOnly ? step.nodes.filter(index.ros) : step.nodes;
        if (rosOnly && !nodes.length) return [];
        const others = step.inputs.filter(item => !matches(item));
        const topics = [...new Set([...inputs, ...outputs].flatMap(item => item.carried))];
        // Found by a part: say which, so the row reads as the part travelling inside its item.
        const within = [...new Set([...inputs, ...outputs].filter(item => !whole(item) && part(item)).map(item => part(item)!.label))];
        // Found as a part of the data asked for: say of which.
        const partOf = [...new Set([...inputs, ...outputs].filter(item => !whole(item) && !part(item)).map(item => holder(item)!.label))];
        // Taken as a part of what the sender gives (`sample.trackingData`).
        const via = [...new Set(inputs.flatMap(item => item.via ? [item.via] : []))];
        // Worked out from the types: no flow is written for it.
        const derived = inputs.some(item => item.derived);
        // Received over no link from a step on another part: the path is not closed here.
        const open = [...new Set(inputs.filter(item => item.open).map(item => item.label))];
        const labels = (items: Transfer[]) => items.map(item => item.label).join(' + ');
        const path = [labels(inputs), labels(outputs)].filter(Boolean).join(' → ');
        return [{ action: step.action, nodes, status, path, companion: labels(others), topics, open, within, partOf, via, derived }];
    });
    return { rows, nodes: new Set(rows.flatMap(row => row.nodes.map(node => node.id))).size };
}

/**
 * The message types that carry a data type, from the DataMappings: a mapping's wire carries its data, every part of
 * that data, and any data that holds it as a part.
 */
function wiresByMapping(model: ReturnType<typeof dtoToModel>, flow: ReturnType<typeof dataFlow>): (type: string) => string[] {
    const isMapping = (el: MemoElement): boolean => {
        const seen = new Set<string>();
        const stack = [...(el.specializes ?? [])];
        while (stack.length) {
            const id = stack.pop()!;
            if (id.split('::').pop() === 'DataMapping') return true;
            if (seen.has(id)) continue;
            seen.add(id);
            stack.push(...(model.elements.get(id)?.specializes ?? []));
        }
        return false;
    };
    const pairs = [...model.elements.values()]
        .filter(el => el.isDefinition && el.attributes?.data && el.attributes?.wire && isMapping(el))
        .map(el => ({ data: flow.resolve(el.attributes.data, el.id), wire: flow.resolve(el.attributes.wire, el.id) }));
    return (type: string) => pairs.filter(pair => flow.conforms(type, pair.data)
        || flow.pathsTo(type, pair.data).length > 0 || flow.pathsTo(pair.data, type).length > 0).map(pair => pair.wire);
}
