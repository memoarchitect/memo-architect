import { relationshipsOfType, indexKinds, kindConformsTo, type MemoElement, type MemoModelDTO } from '@engine/browser';
import { dependencyLayers } from './dependency-layers';
import { allocationIndex } from './functional-allocation';
import { itemDefinitions } from './flow-payload';
import { carrierIndex, topicLabel, type Carrier } from './item-carriers';
import { typeLabel } from './ontology-labels';

interface Transfer {
    id: string;
    type: string;
    label: string;
    family: string;
    terms: string;
    /** What the transfer is allocated to, and the topic each of those links names. */
    carriers: Carrier[];
    /** Each carrying topic as a reader names it, with the message type it is declared with. */
    carried: string[];
    /** Set once both steps are known: the two steps run on different parts and nothing carries the transfer. */
    open?: boolean;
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
    for (const r of relationshipsOfType(model, 'flow')) {
        if (!r.flowItem) continue;
        const from = model.elements[r.sourceId], to = model.elements[r.targetId];
        if (from?.construct !== 'action' || to?.construct !== 'action') continue;
        const type = r.flowItem;
        const label = definitions.get(type)?.attributes.label || typeLabel(model, type);
        const names = new Set([type, label]);
        let family = label;
        const seen = new Set<string>();
        for (let def = definitions.get(type); def && !seen.has(def.id); def = definitions.get(def.kind)) {
            seen.add(def.id);
            family = def.attributes.label || def.name;
            names.add(family);
            names.add(def.shortName ?? def.id);
        }
        const transfer: Transfer = { type, label, family, id: r.id, terms: [...names].join(' ').toLowerCase(), carriers: carriers.get(r.id) ?? [], carried: [] as string[] };
        // The topic, and the message type it is declared with: the carrier and the wire format, never the meaning.
        transfer.carried = transfer.carriers.flatMap(c => c.topic
            ? [`${topicLabel(c.topic)} · ${definitions.get(c.topic.kind)?.attributes.label || typeLabel(model, c.topic.kind)}`] : []);
        edges.push({ source: from.id, target: to.id });
        const sender = step(from), receiver = step(to);
        sender.outputs.push(transfer);
        receiver.inputs.push(transfer);
        const apart = sender.nodes.length > 0 && receiver.nodes.length > 0
            && !sender.nodes.some(node => receiver.nodes.some(other => other.id === node.id));
        transfer.open = apart && !transfer.carriers.length;
        families.set(family, (families.get(family) ?? 0) + 1);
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
    const matches = (item: Transfer) => words.every(word => item.terms.includes(word));
    const rows = index.steps.flatMap(step => {
        const inputs = step.inputs.filter(matches), outputs = step.outputs.filter(matches);
        if (!inputs.length && !outputs.length) return [];
        const status: TraceRole = !inputs.length ? 'Source' : !outputs.length ? 'Sink' : 'Process';
        if (role !== 'All' && status !== role) return [];
        const nodes = rosOnly ? step.nodes.filter(index.ros) : step.nodes;
        if (rosOnly && !nodes.length) return [];
        const others = step.inputs.filter(item => !matches(item));
        const topics = [...new Set([...inputs, ...outputs].flatMap(item => item.carried))];
        // Received over no link from a step on another part: the path is not closed here.
        const open = [...new Set(inputs.filter(item => item.open).map(item => item.label))];
        const labels = (items: Transfer[]) => items.map(item => item.label).join(' + ');
        const path = [labels(inputs), labels(outputs)].filter(Boolean).join(' → ');
        return [{ action: step.action, nodes, status, path, companion: labels(others), topics, open }];
    });
    return { rows, nodes: new Set(rows.flatMap(row => row.nodes.map(node => node.id))).size };
}
