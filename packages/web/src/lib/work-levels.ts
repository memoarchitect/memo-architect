// The work a model describes, read the same way at three levels:
//
//   clinical      what the care team does, whatever system it uses
//   operational   the same work with the system as a black box that performs steps
//   functional    inside the box: the functions that answer the steps the system performs
//
// At each level a workflow (a flow, at the functional level) holds scenarios, and a scenario runs through steps. A step
// is what leads to the next level: some clinical steps are refined by an operational workflow, and some operative steps
// call a functional flow. Most steps lead nowhere, and are complete as they are. What has a workflow without being one,
// such as a clinical procedure, is read from what its kind declares.
// The functional level starts from the operational steps the system performs, so it has no use cases of its own.

import { functionalScenarios, functionalScopes, indexKinds, kindConformsTo, operationalCatalog, operationalConforms, operationalWorkLevel, useCasesUnder, workflowCaseLinks, type MemoElement, type MemoModelDTO } from '@engine/browser';
import { attributeLabel } from './ontology-labels';
import { stepLinks, type StepLinks } from './operational-steps';
import { scenarioSteps, stepsOf } from './scenario-steps';

export type WorkLevel = 'clinical' | 'operational' | 'functional';

const KINDS = {
    clinical: { useCase: 'ClinicalUseCase', workflow: 'ClinicalWorkflow', scenario: 'ClinicalScenario', step: 'ClinicalStep' },
    operational: { useCase: 'OperationalUseCase', workflow: 'OperationalWorkflow', scenario: 'OperativeScenario', step: 'OperativeAction' },
    functional: { useCase: 'OperationalUseCase', workflow: 'FunctionalFlow', scenario: 'FunctionalScenario', step: 'FunctionalStep' },
} as const;

const unique = (items: (MemoElement | undefined)[]) => [...new Map(items.flatMap(item => item ? [[item.id, item] as const] : [])).values()];

export function kindLabel(model: MemoModelDTO, kind: string): string {
    return model.registries?.kinds?.find(k => k.name === kind)?.label ?? kind.replace(/([a-z])([A-Z])/g, '$1 $2');
}

/** What a use case, workflow, scenario or step of a level is called, as the ontology labels its kind. */
export const levelLabel = (model: MemoModelDTO, level: WorkLevel, what: keyof typeof KINDS.clinical) => kindLabel(model, KINDS[level][what]);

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

/** The elements that have a workflow of this level without being one, and what each says about itself. A use case that
 * others specialize is a heading for them, not one of them. */
function subjectCatalog(model: MemoModelDTO, workflowKind: string, isHeading: (id: string) => boolean) {
    const kinds = indexKinds(model.registries?.kinds ?? []);
    const conforms = (kind: string | undefined, to: string) => !!kind && kindConformsTo(kind, to, kinds);
    const subjectKinds = (model.registries?.kinds ?? []).filter(kind => declaredFeatures(model, kind.name).some(item => !item.owned && conforms(item.type, workflowKind))).map(kind => kind.name);
    const subjects = Object.values(model.elements).filter(item => !item.isDefinition && subjectKinds.includes(item.kind) && !isHeading(item.id));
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
    const carriedOut = workflowCaseLinks(model).filter(link => ids.has(link.useCaseId) && conforms(model.elements[link.workflowId]?.kind, workflowKind));
    const workflowsOf = (subject: MemoElement) => unique([...features(subject).filter(item => conforms(item.type, workflowKind)).flatMap(item => item.values),
        ...carriedOut.filter(link => link.useCaseId === subject.id).map(link => model.elements[link.workflowId])]);
    const byWorkflow = new Map<string, MemoElement[]>();
    for (const subject of subjects) for (const workflow of workflowsOf(subject)) byWorkflow.set(workflow.id, [...byWorkflow.get(workflow.id) ?? [], subject]);
    return { subjects, features, workflowsOf, isWorkflowFeature: (item: Feature) => conforms(item.type, workflowKind), subjectsOf: (workflowId: string) => byWorkflow.get(workflowId) ?? [] };
}

/** Follow explicit include, reuse, composition and realization links. An included use case does not take over the
 * scenarios of the one that includes it. */
export function workCatalog(model: MemoModelDTO, level: 'clinical' | 'operational' = 'clinical') {
    const kinds = KINDS[level];
    const useCases = operationalCatalog(model, kinds.useCase);
    const workflows = operationalCatalog(model, kinds.workflow);
    const cases = new Set(useCases.map(item => item.id));
    const { from, to } = edgeIndex(model);
    const links = stepLinks(model);

    /** The use cases that are a kind of one, and the more general ones it is a kind of. */
    const kindsOf = (id: string) => unique(to(id, 'specialization').filter(x => cases.has(x.id)));
    const subjects = subjectCatalog(model, kinds.workflow, id => cases.has(id) && kindsOf(id).length > 0);
    const generalOf = (id: string) => unique(from(id, 'specialization').filter(x => cases.has(x.id)));
    /** The use cases one always or sometimes carries out: its own and what the more general ones include. */
    const includes = (id: string, seen: Set<string> = new Set()): MemoElement[] => seen.has(id) ? [] : (seen.add(id), unique([...from(id, 'includesStep').filter(x => cases.has(x.id)), ...generalOf(id).flatMap(x => includes(x.id, seen))]));
    const children = (id: string) => useCasesUnder(model, id).filter(x => cases.has(x.id));
    const roots = useCases.filter(item => !generalOf(item.id).length && !to(item.id, 'includesStep').some(parent => cases.has(parent.id)));
    const families = roots.filter(item => children(item.id).length);
    const carried = workflowCaseLinks(model);
    const realizedBy = (id: string) => unique(carried.filter(link => link.useCaseId === id && operationalConforms(model, link.workflowId, kinds.workflow)).map(link => model.elements[link.workflowId]));
    /** What a use case is a heading for: the cases that are a kind of it or, when no workflow carries it out, those it includes. */
    const members = (id: string) => { const kinds = kindsOf(id); return kinds.length || realizedBy(id).length ? kinds : children(id); };
    const carriedIn = (subject: MemoElement) => unique(subjects.workflowsOf(subject).flatMap(item => uses(item.id)));
    /** The subject, such as a procedure, that a use case is: itself, or the one that has only its workflow. None for a use case that groups others. */
    const carriedBy = (id: string): MemoElement | undefined => {
        const own = subjects.subjects.find(item => item.id === id);
        if (own) return own;
        const found = kindsOf(id).length ? [] : unique(realizedBy(id).flatMap(item => subjects.subjectsOf(item.id)));
        return found.length === 1 && carriedIn(found[0]).length === 1 ? found[0] : undefined;
    };
    /** The use case a subject is. */
    const carries = (subject: MemoElement) => cases.has(subject.id) ? subject : carriedIn(subject).find(item => carriedBy(item.id) === subject);
    const capabilitiesFor = (id: string) => unique(to(id, 'enablesUseCase').filter(c => operationalConforms(model, c.id, 'OperationalCapability')));
    const uses = (id: string) => unique(carried.filter(link => link.workflowId === id && cases.has(link.useCaseId)).map(link => model.elements[link.useCaseId]));
    /** The operational work that realizes a piece of clinical work. */
    const realization = (id: string) => unique(to(id, 'realizes').filter(x => operationalWorkLevel(model, x.id) === 'operational'));
    /** The clinical work a piece of operational work realizes. */
    const realizes = (id: string) => unique(from(id, 'realizes').filter(x => operationalWorkLevel(model, x.id) === 'clinical'));

    const byOwner = new Map<string, MemoElement[]>();
    for (const scenario of operationalCatalog(model, 'Scenario')) {
        const owner = scenario.owner ?? scenario.parentAction;
        if (owner) byOwner.set(owner, [...byOwner.get(owner) ?? [], scenario]);
    }
    const alternate = (item: MemoElement) => item.attributes.scenarioKind?.split('::').at(-1) === 'alternate';
    const scenarios = (id: string) => [...byOwner.get(id) ?? []].sort((a, b) => Number(alternate(a)) - Number(alternate(b)));

    function path(id: string) {
        const { steps: activities, controls, ordered, branching, chosen, back } = scenarioSteps(model, id);
        const ids = new Set(activities.flatMap(step => [step.id, ...chosen(step.id).map(item => item.id)]));
        const diagrams = model.diagrams?.filter(d => d.diagramType === 'ofd' && d.elementIds?.some(key => key === id || ids.has(key))) ?? [];
        const steps = activities.map(step => {
            const operations = realization(step.id);
            return {
                step, title: links.title(step), actors: links.performers(step.id), operations,
                functions: unique([step, ...operations].flatMap(item => links.functions(item.id))),
                children: stepsOf(model, step.id).steps.map(item => item.step),
                chosen: chosen(step.id),
                back: back(step.id).flatMap(edge => model.elements[edge.to] ? [{ to: model.elements[edge.to], when: edge.when }] : []),
            };
        });
        return { steps, controls, ordered, branching, diagrams };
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

    /** The use cases as a page lists them: one group for each use case that is a heading, then those under no heading. */
    const groups: { heading?: MemoElement; cases: MemoElement[] }[] = [];
    const placed = new Set<string>();
    const place = (heading: MemoElement) => {
        if (placed.has(heading.id)) return;
        placed.add(heading.id);
        const below = members(heading.id), cases = below.filter(item => !members(item.id).length);
        for (const item of cases) placed.add(item.id);
        // A case beside headings is one they may carry out, and is reached from them.
        if (cases.length && (cases.length === below.length || kindsOf(heading.id).length)) groups.push({ heading, cases });
        below.filter(item => !cases.includes(item)).forEach(place);
    };
    const single = roots.filter(item => !members(item.id).length);
    roots.filter(item => !single.includes(item)).forEach(place);
    const loose = unique(single.flatMap(item => [item, ...children(item.id)])).filter(item => !placed.has(item.id));
    if (loose.length) groups.push({ cases: loose });

    return { level, groups, useCases, workflows, unlinked, roots, families, shared, subjects, children, members, kindsOf, generalOf, includes, realizedBy, carriedBy, carries, capabilitiesFor, uses, realization, realizes, scenarios, path, composedFrom, composes, workflowOf };
}
export type WorkCatalog = ReturnType<typeof workCatalog>;

/** The use cases a clinical workflow carries out, and the wider ones they are a kind of. */
function widerCases(clinical: WorkCatalog, workflowId: string): Set<string> {
    const found = new Set(clinical.uses(workflowId).map(item => item.id));
    for (const id of found) for (const item of clinical.generalOf(id)) found.add(item.id);
    return found;
}
/** The clinical use cases an operational workflow is for: those its own use case refines. */
const servedCases = (operational: WorkCatalog, workflowId: string) => operational.uses(workflowId).flatMap(item => operational.realizes(item.id)).map(item => item.id);

/** The operational scenario a clinical step leads to, and the steps of it that refine the clinical one. */
export interface Opening { workflow: MemoElement; scenario: MemoElement; steps: MemoElement[] }

/**
 * What the steps of a clinical workflow lead to: for each step, the operational workflow that refines it, or the
 * operative steps that do. A clinical step is shared by several procedures, so a workflow whose use case refines one
 * clinical use case is left out of the pages of the others. A step that leads nowhere is complete as it is.
 */
export function stepOpenings(model: MemoModelDTO, clinical: WorkCatalog, operational: WorkCatalog) {
    const serves = new Map(operational.workflows.map(item => [item.id, servedCases(operational, item.id)]));
    const runs = operational.workflows.flatMap(workflow => operational.scenarios(workflow.id).map(scenario => {
        const walk = (step: MemoElement): MemoElement[] => [step, ...stepsOf(model, step.id).steps.flatMap(item => walk(item.step))];
        return { workflow, scenario, steps: operational.path(scenario.id).steps.flatMap(item => walk(item.step)) };
    }));
    return (stepId: string, workflowId?: string): Opening[] => {
        const refined = new Set(clinical.realization(stepId).map(item => item.id));
        const cases = workflowId ? widerCases(clinical, workflowId) : undefined;
        return runs.filter(run => !cases || !serves.get(run.workflow.id)!.length || serves.get(run.workflow.id)!.some(id => cases.has(id)))
            .flatMap(run => { const steps = refined.has(run.workflow.id) ? run.steps : run.steps.filter(step => refined.has(step.id)); return steps.length ? [{ ...run, steps }] : []; });
    };
}

/** The clinical steps an operational workflow or one of its steps refines, each in the scenarios of the clinical workflows it is for. */
export function refinedSteps(clinical: WorkCatalog, operational: WorkCatalog, workflowId: string) {
    const steps = unique([workflowId, ...operational.scenarios(workflowId).flatMap(item => operational.path(item.id).steps.map(found => found.step.id))]
        .flatMap(id => operational.realizes(id))).filter(item => clinical.workflowOf(item.id));
    const serves = servedCases(operational, workflowId);
    const places = clinical.workflows.filter(item => { const cases = widerCases(clinical, item.id); return serves.some(id => cases.has(id)); })
        .flatMap(workflow => clinical.scenarios(workflow.id).map(scenario => ({ workflow, scenario, steps: new Set(clinical.path(scenario.id).steps.map(item => item.step)) })));
    return steps.map(step => {
        const found = places.filter(item => item.steps.has(step)), own = clinical.workflowOf(step.id)!;
        const home = clinical.scenarios(own.id).find(item => clinical.path(item.id).steps.some(at => at.step === step));
        return { step, places: found.length ? found.map(({ workflow, scenario }) => ({ workflow, scenario })) : home ? [{ workflow: own, scenario: home }] : [] };
    });
}

/** What the steps of some scenarios say together: who does them, what they use, the systems that take part, how long they take and how hard they are. */
export interface StepUse { element: MemoElement; steps: MemoElement[] }
export function workFacts(model: MemoModelDTO, catalog: WorkCatalog, workflows: readonly MemoElement[], links: StepLinks = stepLinks(model)) {
    const people = new Map<string, StepUse>(), instruments = new Map<string, StepUse>(), systems = new Map<string, StepUse>();
    const add = (to: Map<string, StepUse>, items: readonly MemoElement[], step: MemoElement) => {
        for (const element of items) { const at = to.get(element.id); if (!at) to.set(element.id, { element, steps: [step] }); else if (!at.steps.includes(step)) at.steps.push(step); }
    };
    const openings = catalog.level === 'clinical' ? stepOpenings(model, catalog, workCatalog(model, 'operational')) : undefined;
    const systemsOf = (stepId: string) => unique(links.systemLinks(stepId).map(edge => model.elements[edge.type === 'performs' ? edge.sourceId : edge.targetId]));
    for (const workflow of workflows) for (const scenario of catalog.scenarios(workflow.id)) for (const { step, chosen } of catalog.path(scenario.id).steps) {
        add(people, links.people(step.id), step);
        add(instruments, [step, ...chosen].flatMap(item => links.uses(item.id)), step);
        // A clinical step names no system: those of the operational steps that refine it take part.
        add(systems, [step, ...openings?.(step.id, workflow.id).flatMap(item => item.steps) ?? []].flatMap(item => systemsOf(item.id)), step);
    }
    const nominal = workflows.flatMap(item => catalog.scenarios(item.id)[0] ?? []);
    const efforts = unique(nominal.flatMap(item => catalog.path(item.id).steps.map(at => at.step))).map(item => links.effort(item.id));
    return { people: [...people.values()], instruments: [...instruments.values()], systems: [...systems.values()], scenario: nominal.length === 1 ? nominal[0] : undefined, times: efforts.map(item => item.time), difficulties: efforts.map(item => item.difficulty) };
}

/** The use case diagram the model draws about a use case. */
export const useCaseDiagram = (model: MemoModelDTO, id: string) => model.diagrams?.find(item => item.diagramType === 'ucd' && item.properties?.subjectElement === id);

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
        for (let at: MemoElement | undefined = model.elements[id], seen = new Set<string>(); at && !seen.has(at.id); at = model.elements[at.parentAction ?? at.owner ?? '']) {
            if (isFlow(at.id)) return at;
            seen.add(at.id);
        }
        return undefined;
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

    /** The operative steps that call a flow or one of its steps. */
    const callers = (flowId: string) => unique(useCases.flatMap(item => item.steps).filter(item => item.flows.some(flow => flow.id === flowId) || from(item.step.id, 'performs').some(found => flowOf(found.id)?.id === flowId)).map(item => item.step));

    /** The steps of a functional scenario, or of a flow that has none, with the parts of the system that carry them out. */
    const path = (flowId: string) => {
        const flow = stepsOf(model, flowId);
        return {
            ordered: !flow.branching, branching: flow.branching,
            diagrams: model.diagrams?.filter(d => d.diagramType === 'ffd' && (d.elementIds?.includes(flowId) || d.elementIds?.some(id => flow.steps.some(item => item.step.id === id)))) ?? [],
            steps: flow.steps.map(item => ({
                step: item.step, title: links.title(item.step), actors: unique(from(item.step.id, 'allocatedTo')),
                functions: unique([item.functionId ? model.elements[item.functionId] : undefined]),
                children: stepsOf(model, item.step.id).steps.map(child => child.step),
            })),
        };
    };

    return { useCases, flows, uncalled: flows.filter(flow => !called.has(flow.id)), scenarios: (flowId: string) => functionalScenarios(model, flowId), called: (stepId: string) => unique([...links.flows(stepId), ...from(stepId, 'performs').map(item => flowOf(item.id))]), callers, path };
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
