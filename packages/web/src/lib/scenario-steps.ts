// The steps of a scenario, in the order they run: its own and the shared ones it performs. The reading pages, the
// editor and the next-step questions all count and list a scenario's steps here.

import { functionalFlowSteps, operationalConforms, type MemoElement, type MemoModelDTO } from '@engine/browser';

const flowsRead = new WeakMap<MemoModelDTO, Map<string, ReturnType<typeof functionalFlowSteps>>>();
/** The steps a path or flow declares itself, in order. Reading one looks through the whole model, so each is read once per model. */
export function stepsOf(model: MemoModelDTO, id: string): ReturnType<typeof functionalFlowSteps> {
    const known = flowsRead.get(model) ?? new Map(); flowsRead.set(model, known);
    if (!known.has(id)) known.set(id, functionalFlowSteps(model, id));
    return known.get(id);
}

interface Edge { from: string; to: string; when?: string }

/**
 * A path in the order it runs, through its decisions. Going back to an earlier step does not change the order; it is
 * reported with the condition that sends the work back.
 */
function runOrder(model: MemoModelDTO, steps: MemoElement[], next: (id: string) => Edge[]) {
    const ids = new Set(steps.map(item => item.id));
    const isControl = (id: string) => /Decision|Merge|Fork|Join/.test(model.elements[id]?.kind ?? '');
    /** The steps that follow one, reading through the control nodes between them. */
    const after = (id: string) => {
        const found: Edge[] = [], seen = new Set<string>();
        const walk = (at: string, when?: string) => {
            for (const edge of next(at)) {
                const condition = edge.when ?? when;
                if (ids.has(edge.to)) { if (edge.to !== id) found.push({ from: id, to: edge.to, when: condition }); }
                else if (isControl(edge.to) && !seen.has(edge.to)) { seen.add(edge.to); walk(edge.to, condition); }
            }
        };
        walk(id);
        return found;
    };
    const follows = new Map(steps.map(item => [item.id, after(item.id)]));
    const entered = new Set([...follows.values()].flat().map(edge => edge.to));
    const state = new Map<string, 'open' | 'done'>();
    const reversed: string[] = [], back: Edge[] = [], reached = new Set<string>();
    const visit = (id: string) => {
        state.set(id, 'open');
        for (const edge of [...follows.get(id) ?? []].reverse()) {
            if (state.get(edge.to) === 'open') { back.push(edge); continue; }
            reached.add(edge.to);
            if (!state.has(edge.to)) visit(edge.to);
        }
        state.set(id, 'done'); reversed.push(id);
    };
    const starts = steps.filter(item => !entered.has(item.id));
    for (const item of [...(starts.length ? starts : steps.slice(0, 1)), ...steps].reverse()) if (!state.has(item.id) && (starts.includes(item) || !starts.length)) visit(item.id);
    for (const item of steps) if (!state.has(item.id)) visit(item.id);
    const position = new Map(reversed.reverse().map((id, index) => [id, index]));
    const ordered = steps.length > 1 && steps.filter(item => !reached.has(item.id)).length === 1;
    return {
        ordered: ordered || steps.length === 1,
        steps: ordered ? [...steps].sort((a, b) => position.get(a.id)! - position.get(b.id)!) : steps,
        /** Where each step can send the work back to, and when. */
        back: (id: string) => back.filter(edge => edge.from === id),
    };
}

/** The condition written on a succession, as `[not endpointMet]`. */
const condition = (edge: MemoModelDTO['relationships'][number]) => /^\[(.+)\]$/.exec(edge.sourceEnd ?? '')?.[1];

interface Index { successions: Map<string, Edge[]>; performed: Map<string, MemoElement[]>; parallel: Set<string>; read: Map<string, ScenarioSteps> }
const indexes = new WeakMap<MemoModelDTO, Index>();
function indexOf(model: MemoModelDTO): Index {
    const known = indexes.get(model); if (known) return known;
    const index: Index = { successions: new Map(), performed: new Map(), parallel: new Set(), read: new Map() };
    for (const edge of model.relationships) {
        if (edge.type === 'succession') index.successions.set(edge.sourceId, [...index.successions.get(edge.sourceId) ?? [], { from: edge.sourceId, to: edge.targetId, when: condition(edge) }]);
        else if (edge.type === 'performs' && model.elements[edge.targetId] && operationalConforms(model, edge.sourceId, 'OperativeScenario') && operationalConforms(model, edge.targetId, 'OperativeAction'))
            index.performed.set(edge.sourceId, [...index.performed.get(edge.sourceId) ?? [], model.elements[edge.targetId]]);
    }
    for (const item of Object.values(model.elements)) if (/Fork|Join/.test(item.kind)) { const owner = item.parentAction ?? item.owner; if (owner) index.parallel.add(owner); }
    indexes.set(model, index); return index;
}

export interface ScenarioSteps {
    steps: MemoElement[];
    /** The steps written in another workflow, which this scenario performs. */
    shared: MemoElement[];
    /** What the scenario performs inside a step: the technique or the alternative it uses there. */
    chosen: (stepId: string) => MemoElement[];
    /** Where a step can send the work back to, and when. */
    back: (stepId: string) => Edge[];
    /** The decision, merge, fork and join nodes between the steps. */
    controls: MemoElement[];
    ordered: boolean;
    branching: boolean;
}

/**
 * The steps of a scenario: its own and the shared ones it performs. A scenario that performs a step and something
 * inside that step has chosen it there: which technique, which alternative.
 */
export function scenarioSteps(model: MemoModelDTO, id: string): ScenarioSteps {
    const { successions, performed, parallel, read } = indexOf(model);
    const known = read.get(id); if (known) return known;
    const flow = stepsOf(model, id);
    const own = flow.steps.map(item => model.elements[item.step.id]);
    const all = [...new Map([...own, ...performed.get(id) ?? []].filter(Boolean).map(item => [item.id, item] as const)).values()];
    const ids = new Set(all.map(item => item.id));
    const within = (step: MemoElement) => {
        const seen = new Set<string>();
        for (let at = step.parentAction ?? step.owner; at && !seen.has(at); at = model.elements[at]?.parentAction ?? model.elements[at]?.owner) { if (ids.has(at)) return true; seen.add(at); }
        return false;
    };
    const activities = all.filter(step => !within(step));
    const run = runOrder(model, activities, step => successions.get(step) ?? []);
    const controls = [...new Set(activities.flatMap(step => (successions.get(step.id) ?? []).map(edge => edge.to)))]
        .flatMap(at => /Decision|Merge|Fork|Join/.test(model.elements[at]?.kind ?? '') ? [model.elements[at]] : []);
    const result: ScenarioSteps = {
        steps: run.steps, shared: run.steps.filter(step => !own.includes(step)), controls, back: run.back,
        chosen: stepId => all.filter(item => item.id !== stepId && within(item) && item.id.startsWith(`${stepId}::`)),
        ordered: run.ordered && !parallel.has(id), branching: flow.branching,
    };
    read.set(id, result); return result;
}
