// The work a model describes, read the same way at three levels:
//
//   clinical      what the care team does, whatever system it uses
//   operational   the same work with the system as a black box that performs steps
//   functional    inside the box: the functions that answer the steps the system performs
//
// At the first two a use case is realized by workflows, a workflow holds scenarios and a scenario runs through steps.
// A step opens into the steps of the next level that refine it, or into the functions that answer it. What has a
// workflow without being one, such as a clinical procedure, is read from what its kind declares.
// The functional level starts from the operational steps the system performs, so it has no use cases of its own.

import { functionalScopes, indexKinds, kindConformsTo, operationalCatalog, operationalConforms, operationalWorkLevel, type MemoElement, type MemoModelDTO } from '@engine/browser';
import { attributeLabel } from './ontology-labels';
import { stepLinks, stepsOf } from './operational-steps';

export type WorkLevel = 'clinical' | 'operational' | 'functional';

const KINDS = {
    clinical: { useCase: 'ClinicalUseCase', workflow: 'ClinicalWorkflow' },
    operational: { useCase: 'OperationalUseCase', workflow: 'OperationalWorkflow' },
} as const;

const unique = (items: (MemoElement | undefined)[]) => [...new Map(items.flatMap(item => item ? [[item.id, item] as const] : [])).values()];

export function kindLabel(model: MemoModelDTO, kind: string): string {
    return model.registries?.kinds?.find(k => k.name === kind)?.label ?? kind.replace(/([a-z])([A-Z])/g, '$1 $2');
}

function edgeIndex(model: MemoModelDTO) {
    const incoming = new Map<string, MemoElement[]>(), outgoing = new Map<string, MemoElement[]>();
    const add = (index: Map<string, MemoElement[]>, key: string, item: MemoElement) => { const list = index.get(key); if (list) list.push(item); else index.set(key, [item]); };
    for (const edge of model.relationships) {
        const source = model.elements[edge.sourceId], target = model.elements[edge.targetId];
        if (!source || !target) continue;
        add(incoming, edge.type + ':' + target.id, source);
        add(outgoing, edge.type + ':' + source.id, target);
    }
    return {
        from: (id: string, type: string) => outgoing.get(type + ':' + id) ?? [],
        to: (id: string, type: string) => incoming.get(type + ':' + id) ?? [],
    };
}

type Kind = NonNullable<NonNullable<MemoModelDTO['registries']>['kinds']>[number];

/** What a kind says its elements refer to and are made of, its own first and then what it inherits. */
function declaredFeatures(model: MemoModelDTO, kind: string) {
    const byName = new Map<string, Kind>((model.registries?.kinds ?? []).map(item => [item.name, item]));
    const features: { name: string; type: string; owned: boolean }[] = [];
    const seen = new Set<string>();
    for (let at = byName.get(kind); at && !seen.has(at.name); at = byName.get(at.superType ?? '')) {
        seen.add(at.name);
        for (const item of at.items ?? []) if (item.isReference && item.type) features.push({ name: item.name, type: item.type, owned: false });
        for (const part of at.parts ?? []) if (part.type) features.push({ name: part.name, type: part.type, owned: true });
    }
    return features;
}

/** One thing an element's kind has a place for, and what the element has there. */
export interface Feature { name: string; title: string; type: string; values: MemoElement[] }

/** The elements that have a workflow of this level without being one, and what each says about itself. */
function subjectCatalog(model: MemoModelDTO, workflowKind: string) {
    const kinds = indexKinds(model.registries?.kinds ?? []);
    const conforms = (kind: string | undefined, to: string) => !!kind && kindConformsTo(kind, to, kinds);
    const subjectKinds = (model.registries?.kinds ?? []).filter(kind => declaredFeatures(model, kind.name).some(item => !item.owned && conforms(item.type, workflowKind))).map(kind => kind.name);
    const subjects = Object.values(model.elements).filter(item => !item.isDefinition && subjectKinds.includes(item.kind));
    const owned = new Map<string, MemoElement[]>();
    const ids = new Set(subjects.map(item => item.id));
    for (const item of Object.values(model.elements)) if (item.owner && ids.has(item.owner)) owned.set(item.owner, [...owned.get(item.owner) ?? [], item]);
    const ends = new Map((model.registries?.relationships ?? []).map(item => [item.name, item]));
    const linked = new Map<string, { type?: string; target: MemoElement }[]>();
    for (const edge of model.relationships) {
        const target = model.elements[edge.targetId], definition = ends.get(edge.type);
        if (ids.has(edge.sourceId) && target && definition?.targetEnd?.type) linked.set(edge.sourceId, [...linked.get(edge.sourceId) ?? [], { type: definition.targetEnd.type, target }]);
    }
    const features = (subject: MemoElement): Feature[] => declaredFeatures(model, subject.kind).map(({ name, type, owned: isOwned }) => ({
        name, type, title: attributeLabel(name),
        values: unique(isOwned ? (owned.get(subject.id) ?? []).filter(item => conforms(item.kind, type))
            : (linked.get(subject.id) ?? []).filter(item => item.type === type).map(item => item.target)),
    }));
    const workflowsOf = (subject: MemoElement) => unique(features(subject).filter(item => conforms(item.type, workflowKind)).flatMap(item => item.values));
    const byWorkflow = new Map<string, MemoElement[]>();
    for (const subject of subjects) for (const workflow of workflowsOf(subject)) byWorkflow.set(workflow.id, [...byWorkflow.get(workflow.id) ?? [], subject]);
    return { subjects, features, workflowsOf, isWorkflowFeature: (item: Feature) => conforms(item.type, workflowKind), subjectsOf: (workflowId: string) => byWorkflow.get(workflowId) ?? [] };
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

/** Follow explicit include, reuse, composition and realization links. An included use case does not take over the
 * scenarios of the one that includes it. */
export function workCatalog(model: MemoModelDTO, level: 'clinical' | 'operational' = 'clinical') {
    const kinds = KINDS[level];
    const useCases = operationalCatalog(model, kinds.useCase);
    const workflows = operationalCatalog(model, kinds.workflow);
    const cases = new Set(useCases.map(item => item.id));
    const { from, to } = edgeIndex(model);
    const links = stepLinks(model);
    const subjects = subjectCatalog(model, kinds.workflow);
    const successions = new Map<string, Edge[]>();
    for (const edge of model.relationships) if (edge.type === 'succession')
        successions.set(edge.sourceId, [...successions.get(edge.sourceId) ?? [], { from: edge.sourceId, to: edge.targetId, when: condition(edge) }]);

    const children = (id: string) => unique(from(id, 'includesStep').filter(x => cases.has(x.id)));
    const roots = useCases.filter(item => !to(item.id, 'includesStep').some(parent => cases.has(parent.id)));
    const families = roots.filter(item => children(item.id).length);
    const realizedBy = (id: string) => unique(to(id, 'realizesUseCase').filter(w => operationalConforms(model, w.id, kinds.workflow)));
    const capabilitiesFor = (id: string) => unique(to(id, 'enablesUseCase').filter(c => operationalConforms(model, c.id, 'OperationalCapability')));
    const uses = (id: string) => unique(from(id, 'realizesUseCase').filter(x => cases.has(x.id)));
    /** The operational work that realizes a piece of clinical work. */
    const realization = (id: string) => unique(to(id, 'realizes').filter(x => operationalWorkLevel(model, x.id) === 'operational'));
    /** The clinical work a piece of operational work realizes. */
    const realizes = (id: string) => unique(from(id, 'realizes').filter(x => operationalWorkLevel(model, x.id) === 'clinical'));

    const byOwner = new Map<string, MemoElement[]>();
    for (const scenario of operationalCatalog(model, 'OperativeScenario')) {
        const owner = scenario.owner ?? scenario.parentAction;
        if (owner) byOwner.set(owner, [...byOwner.get(owner) ?? [], scenario]);
    }
    const alternate = (item: MemoElement) => item.attributes.scenarioKind?.split('::').at(-1) === 'alternate';
    const scenarios = (id: string) => [...byOwner.get(id) ?? []].sort((a, b) => Number(alternate(a)) - Number(alternate(b)));

    /**
     * The steps of a scenario: its own and the shared ones it performs. A scenario that performs a step and something
     * inside that step has chosen it there: which technique, which alternative.
     */
    function path(id: string) {
        const flow = stepsOf(model, id);
        const all = unique([...flow.steps.map(s => s.step), ...from(id, 'performs').filter(x => operationalConforms(model, x.id, 'OperativeAction'))]);
        const ids = new Set(all.map(a => a.id));
        const above = (step: MemoElement) => {
            const seen = new Set<string>();
            for (let at = step.parentAction ?? step.owner; at && !seen.has(at); at = model.elements[at]?.parentAction ?? model.elements[at]?.owner) { if (ids.has(at)) return at; seen.add(at); }
            return undefined;
        };
        const activities = all.filter(step => !above(step));
        const run = runOrder(model, activities, step => successions.get(step) ?? []);
        const parallel = Object.values(model.elements).some(item => (item.parentAction ?? item.owner) === id && /Fork|Join/.test(item.kind));
        const diagrams = model.diagrams?.filter(d => d.diagramType === 'ofd' && d.elementIds?.some(key => key === id || ids.has(key))) ?? [];
        const steps = run.steps.map(step => {
            const operations = realization(step.id);
            return {
                step, title: links.title(step), actors: links.performers(step.id), operations,
                functions: unique([step, ...operations].flatMap(item => links.functions(item.id))),
                children: stepsOf(model, step.id).steps.map(item => item.step),
                chosen: all.filter(item => item !== step && above(item) && item.id.startsWith(step.id + '::')),
                back: run.back(step.id).flatMap(edge => model.elements[edge.to] ? [{ to: model.elements[edge.to], when: edge.when }] : []),
            };
        });
        const controls = unique(activities.flatMap(step => (successions.get(step.id) ?? []).map(edge => model.elements[edge.to])).filter(item => /Decision|Merge|Fork|Join/.test(item?.kind ?? '')));
        return { steps, controls, ordered: run.ordered && !parallel, branching: flow.branching, diagrams };
    }

    const workflowOf = (stepId: string) => {
        const seen = new Set<string>();
        let at: string | undefined = stepId;
        while (at && !seen.has(at)) {
            seen.add(at);
            const element: MemoElement | undefined = model.elements[at];
            if (element && operationalConforms(model, at, kinds.workflow)) return element;
            at = element?.owner ?? element?.parentAction;
        }
        return undefined;
    };
    /** The workflows whose steps this one performs in place of steps of its own. */
    const composedFrom = (id: string) => unique(scenarios(id).flatMap(scenario => from(scenario.id, 'performs')).map(step => workflowOf(step.id))).filter(item => item.id !== id);
    /** Workflows written to be shared: others are composed from them, and they are not one subject's own. */
    const shared = unique(workflows.flatMap(item => composedFrom(item.id))).filter(item => !subjects.subjectsOf(item.id).length);
    const composes = (id: string) => workflows.filter(item => composedFrom(item.id).some(base => base.id === id));

    /** An automated or bench test run written as a workflow: every scenario in it states the environment it is verified in. */
    const isTestRun = (id: string): boolean => {
        const own = scenarios(id), parts = workflows.filter(item => item.owner === id);
        return own.length + parts.length > 0 && own.every(item => !!item.attributes.verificationEnvironment) && parts.every(item => isTestRun(item.id));
    };
    /** Workflows that are work somebody does but that name no use case. */
    const unlinked = workflows.filter(item => !uses(item.id).length && !shared.includes(item) && !subjects.subjectsOf(item.id).length && !isTestRun(item.id));

    return { level, useCases, workflows, unlinked, roots, families, shared, subjects, children, realizedBy, capabilitiesFor, uses, realization, realizes, scenarios, path, composedFrom, composes, workflowOf };
}
export type WorkCatalog = ReturnType<typeof workCatalog>;

/** The steps of the next level a step opens into, in the order their workflow runs them. */
export interface Opening { workflow: MemoElement; scenario: MemoElement; steps: MemoElement[] }

/**
 * What the steps of a clinical workflow open into: for each step, the operational steps that refine it. An operational
 * workflow that refines one clinical workflow is how that one is done, so it is left out of the pages of the others
 * that share the step.
 */
export function stepOpenings(model: MemoModelDTO, clinical: WorkCatalog, operational: WorkCatalog) {
    const serves = new Map(operational.workflows.map(item => [item.id, operational.realizes(item.id).filter(found => clinical.workflows.includes(found))]));
    const runs = operational.workflows.flatMap(workflow => operational.scenarios(workflow.id).map(scenario => {
        const walk = (step: MemoElement): MemoElement[] => [step, ...stepsOf(model, step.id).steps.flatMap(item => walk(item.step))];
        return { workflow, scenario, steps: operational.path(scenario.id).steps.flatMap(item => walk(item.step)) };
    }));
    return (stepId: string, workflowId?: string): Opening[] => {
        const refined = new Set(clinical.realization(stepId).map(item => item.id));
        return runs.filter(run => !workflowId || !serves.get(run.workflow.id)?.length || serves.get(run.workflow.id)!.some(item => item.id === workflowId))
            .flatMap(run => { const steps = run.steps.filter(step => refined.has(step.id)); return steps.length ? [{ ...run, steps }] : []; });
    };
}

/** One step the system performs, and the functions that answer it. */
export interface SystemStep { step: MemoElement; title: string; scenario: MemoElement; systems: MemoElement[]; functions: MemoElement[]; flows: MemoElement[] }

/**
 * What each operational use case asks of the system. The steps the system performs are the start of functional
 * analysis: each one needs a function, and those functions are then broken down.
 */
export function systemWork(model: MemoModelDTO) {
    const catalog = workCatalog(model, 'operational');
    const links = stepLinks(model);
    const { from } = edgeIndex(model);
    const isFlow = (id: string) => operationalConforms(model, id, 'FunctionalFlow');
    const flowOf = (id: string) => {
        const element = model.elements[id];
        const owner = element?.parentAction ?? element?.owner;
        return isFlow(id) ? element : owner && isFlow(owner) ? model.elements[owner] : undefined;
    };
    const useCases = catalog.useCases.map(useCase => {
        const steps: SystemStep[] = catalog.realizedBy(useCase.id).flatMap(workflow => catalog.scenarios(workflow.id)).flatMap(scenario =>
            catalog.path(scenario.id).steps.filter(item => links.helped(item.step.id)).map(item => ({
                step: item.step, title: item.title, scenario,
                systems: unique(links.systemLinks(item.step.id).map(edge => model.elements[edge.type === 'performs' ? edge.sourceId : edge.targetId])),
                functions: links.functions(item.step.id), flows: links.flows(item.step.id),
            })));
        return {
            useCase, steps,
            systems: unique(steps.flatMap(item => item.systems)),
            functions: unique(steps.flatMap(item => item.functions)),
            flows: unique(steps.flatMap(item => from(item.step.id, 'performs')).map(item => flowOf(item.id))),
        };
    });
    const called = new Set(useCases.flatMap(item => item.flows.map(flow => flow.id)));
    const flows = operationalCatalog(model, 'FunctionalFlow').filter(flow => !flowOf(flow.parentAction ?? flow.owner ?? ''));

    /** A flow's steps, with the parts of the system that carry them out. */
    const path = (flowId: string) => {
        const flow = stepsOf(model, flowId);
        return {
            ordered: !flow.branching, branching: flow.branching,
            diagrams: model.diagrams?.filter(d => d.diagramType === 'ffd' && d.elementIds?.includes(flowId)) ?? [],
            steps: flow.steps.map(item => ({
                step: item.step, title: links.title(item.step), actors: unique(from(item.step.id, 'allocatedTo')),
                functions: unique([item.functionId ? model.elements[item.functionId] : undefined]),
                children: stepsOf(model, item.step.id).steps.map(child => child.step),
            })),
        };
    };

    return { useCases, flows, uncalled: flows.filter(flow => !called.has(flow.id)), path };
}

/** The parts of a function and the function it is a part of, from the function tree. */
export function functionParts(model: MemoModelDTO) {
    const children = new Map<string, MemoElement[]>(), parent = new Map<string, MemoElement>();
    for (const [id, parents] of functionalScopes(model).parents) for (const above of parents) {
        if (!model.elements[id] || !model.elements[above]) continue;
        children.set(above, [...children.get(above) ?? [], model.elements[id]]);
        parent.set(id, model.elements[above]);
    }
    return { parts: (id: string) => children.get(id) ?? [], parent: (id: string) => parent.get(id) };
}
