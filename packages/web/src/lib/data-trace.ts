import { relationshipsOfType, indexKinds, kindConformsTo, type MemoElement, type MemoModelDTO } from '@engine/browser';
import { dependencyLayers } from './dependency-layers';
import { allocationIndex } from './functional-allocation';
import { flowPayloads, itemDefinitions } from './flow-payload';
import { typeLabel } from './ontology-labels';

interface Transfer {
    id: string;
    type: string;
    label: string;
    family: string;
    terms: string;
    topic?: string;
}
interface Step {
    action: MemoElement;
    nodes: MemoElement[];
    inputs: Transfer[];
    outputs: Transfer[];
}
export type TraceRole = 'Source' | 'Process' | 'Sink';

/** Index typed action-to-action transfers throughout the workspace, including
 * transfers internal to a component. Topic membership alone proves no processing. */
export function dataTraceIndex(model: MemoModelDTO) {
    const definitions = itemDefinitions(model);
    const allocations = allocationIndex(model);
    const registry = indexKinds(model.registries?.kinds ?? []);
    const topics = new Map<string, string>();
    const payloads = flowPayloads(model);
    for (const rel of model.relationships) {
        for (const item of payloads.get(rel.id)?.items ?? []) {
            if (rel.attributes?.label) topics.set(item.id, rel.attributes.label);
        }
    }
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
        const transfer = { type, label, family, id: r.id, terms: [...names].join(' ').toLowerCase(), topic: topics.get(r.id) };
        edges.push({ source: from.id, target: to.id });
        step(from).outputs.push(transfer);
        step(to).inputs.push(transfer);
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
        const topics = [...new Set([...inputs, ...outputs].flatMap(item => item.topic ? [item.topic] : []))];
        const labels = (items: Transfer[]) => items.map(item => item.label).join(' + ');
        const path = [labels(inputs), labels(outputs)].filter(Boolean).join(' → ');
        return [{ action: step.action, nodes, status, path, companion: labels(others), topics }];
    });
    return { rows, nodes: new Set(rows.flatMap(row => row.nodes.map(node => node.id))).size };
}
