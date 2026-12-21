// Who does an operational step, and how the system helps with it. The scenario page, the use case page's lanes and
// the Operational page's cards all read it here.
//
// The links are indexed once, so a page can ask about every step of a large model.

import { canonicalFunctionId, functionalFlowSteps, operationalConforms, type MemoModelDTO } from '@engine/browser';

type Element = MemoModelDTO['elements'][string];

/** The kinds that take part in the work: people, and equipment outside the system. */
export const PARTICIPANT_KINDS = ['User', 'MemoActor', 'OperationalEntity'] as const;
const SYSTEM_KINDS = ['System', 'SystemOfSystems'] as const;

const flowsRead = new WeakMap<MemoModelDTO, Map<string, ReturnType<typeof functionalFlowSteps>>>();
/** A path's or flow's steps in order. Reading one looks through the whole model, so each is read once per model. */
export function stepsOf(model: MemoModelDTO, id: string): ReturnType<typeof functionalFlowSteps> {
    const known = flowsRead.get(model) ?? new Map(); flowsRead.set(model, known);
    if (!known.has(id)) known.set(id, functionalFlowSteps(model, id));
    return known.get(id);
}

export interface StepLinks {
    /** What the step is called: its own label, else the name of the activity it reuses. */
    title: (step: Element) => string;
    /** Everyone who performs the step, or is allocated it, the system included. */
    performers: (stepId: string) => Element[];
    /** The people and outside equipment that do the step. The system being designed is not one of them. */
    people: (stepId: string) => Element[];
    /** The system functions the step performs, directly or through a step of a functional flow. */
    functions: (stepId: string) => Element[];
    /** The system helps when it performs the step, or when one of its functions does. */
    helped: (stepId: string) => boolean;
    /** The links by which the system being designed performs the step. */
    systemLinks: (stepId: string) => MemoModelDTO['relationships'];
    /** The links by which a person or outside equipment does the step. */
    peopleLinks: (stepId: string) => MemoModelDTO['relationships'];
}

export function stepLinks(model: MemoModelDTO): StepLinks {
    const from = new Map<string, MemoModelDTO['relationships']>(); const to = new Map<string, MemoModelDTO['relationships']>();
    const file = (index: typeof from, key: string, edge: MemoModelDTO['relationships'][number]) => { const list = index.get(key); if (list) list.push(edge); else index.set(key, [edge]); };
    for (const edge of model.relationships) {
        if (edge.type === 'performs') { file(from, edge.sourceId, edge); file(to, edge.targetId, edge); }
        else if (edge.type === 'allocatedTo') file(from, edge.sourceId, edge);
    }
    const conforms = (id: string, kinds: readonly string[]) => kinds.some(kind => operationalConforms(model, id, kind));
    const unique = (items: (Element | undefined)[]) => [...new Map(items.flatMap(item => item ? [[item.id, item] as const] : [])).values()];
    // A step that reuses an activity (`action prescribe { perform oaPrescribe; }`) is done by whoever does the activity.
    const standsFor = (id: string) => {
        const ids = new Set([id]);
        for (const at of ids) {
            const canonical = canonicalFunctionId(model, at);
            if (canonical) ids.add(canonical);
            for (const edge of from.get(at) ?? []) if (edge.type === 'performs' && conforms(edge.targetId, ['OperativeAction'])) ids.add(edge.targetId);
        }
        return [...ids];
    };
    const other = (edge: MemoModelDTO['relationships'][number]) => edge.type === 'performs' ? edge.sourceId : edge.targetId;
    const performerLinks = (id: string) => standsFor(id).flatMap(at => [...to.get(at) ?? [], ...(from.get(at) ?? []).filter(edge => edge.type === 'allocatedTo')])
        .filter(edge => conforms(other(edge), [...PARTICIPANT_KINDS, ...SYSTEM_KINDS]));
    const ownSystem = (id: string) => conforms(id, SYSTEM_KINDS) && model.elements[id]?.attributes.origin?.split('::').at(-1) !== 'external';
    const performs = (id: string) => (from.get(id) ?? []).filter(edge => edge.type === 'performs').map(edge => edge.targetId);
    const isFunction = (id: string) => conforms(id, ['SystemFunction']);
    const functions = (id: string) => unique(standsFor(id).flatMap(performs).flatMap(target => {
        const canonical = canonicalFunctionId(model, target) ?? target;
        return isFunction(canonical) ? [canonical] : performs(target).map(at => canonicalFunctionId(model, at) ?? at).filter(isFunction);
    }).map(at => model.elements[at]));
    const systemLinks = (id: string) => performerLinks(id).filter(edge => ownSystem(other(edge)));
    const peopleLinks = (id: string) => performerLinks(id).filter(edge => !ownSystem(other(edge)));
    const ends = (links: MemoModelDTO['relationships']) => unique(links.map(edge => model.elements[other(edge)]));
    const title = (step: Element) => step.attributes.label || step.name !== step.id.split('::').at(-1) ? step.name
        : standsFor(step.id).map(id => model.elements[id]).find(item => item && item.id !== step.id && item.name !== item.id.split('::').at(-1))?.name ?? step.name;
    return {
        title,
        performers: id => ends(performerLinks(id)),
        people: id => ends(peopleLinks(id)),
        functions, systemLinks, peopleLinks,
        helped: id => systemLinks(id).length > 0 || functions(id).length > 0,
    };
}

export interface UseCaseSummary {
    useCase: Element;
    /** The paths of its workflows. */
    scenarios: Element[];
    steps: number;
    /** Its actors and whoever does its steps. */
    people: Element[];
    /** Steps the system helps with that no function covers yet. */
    waiting: number;
}
export interface UseCaseGroup { id: string; title: string; capability?: Element; cases: UseCaseSummary[] }

/** The scenarios of a use case's workflows, the normal path first. */
export function scenariosOf(model: MemoModelDTO, children: ReadonlyMap<string, readonly string[]>, useCaseId: string): Element[] {
    const alternate = (element: Element) => element.attributes.scenarioKind?.split('::').at(-1) === 'alternate';
    const kids = (id: string, kind: string) => (children.get(id) ?? []).filter(child => operationalConforms(model, child, kind));
    return [...new Set(kids(useCaseId, 'Workflow').flatMap(id => kids(id, 'OperativeScenario')))]
        .flatMap(id => model.elements[id] ? [model.elements[id]] : []).sort((a, b) => Number(alternate(a)) - Number(alternate(b)));
}

/** What a card says about each use case. */
export function summarizeUseCases(model: MemoModelDTO, children: ReadonlyMap<string, readonly string[]>, useCases: readonly Element[], links = stepLinks(model)): UseCaseSummary[] {
    const actors = new Map<string, string[]>();
    for (const edge of model.relationships) if (edge.type === 'participatesIn') actors.set(edge.targetId, [...actors.get(edge.targetId) ?? [], edge.sourceId]);
    return useCases.map(useCase => {
        const scenarios = scenariosOf(model, children, useCase.id);
        const steps = scenarios.flatMap(scenario => stepsOf(model, scenario.id).steps.map(item => item.step.id));
        const people = new Map((actors.get(useCase.id) ?? []).flatMap(id => model.elements[id] ? [[id, model.elements[id]] as const] : []));
        for (const step of steps) for (const person of links.people(step)) people.set(person.id, person);
        return { useCase, scenarios, steps: steps.length, people: [...people.values()],
            waiting: steps.filter(step => links.helped(step) && !links.functions(step).length).length };
    });
}

/**
 * The rows of the Operational page: one per capability, with the use cases it enables and the ones those include.
 * A use case under no capability stands with the case that includes it, or in the last row.
 */
export function groupUseCases(model: MemoModelDTO, summaries: readonly UseCaseSummary[], otherTitle: (hasGroups: boolean) => string): UseCaseGroup[] {
    const byId = new Map(summaries.map(summary => [summary.useCase.id, summary]));
    const included = new Map<string, string[]>(); const enabled = new Map<string, string[]>();
    for (const edge of model.relationships) {
        if (edge.type === 'includesStep' && byId.has(edge.targetId)) included.set(edge.sourceId, [...included.get(edge.sourceId) ?? [], edge.targetId]);
        if (edge.type === 'enablesUseCase') enabled.set(edge.sourceId, [...enabled.get(edge.sourceId) ?? [], edge.targetId]);
    }
    const withIncluded = (roots: readonly string[]) => { const ids = new Set(roots); for (const id of ids) for (const child of included.get(id) ?? []) ids.add(child); return [...ids].flatMap(id => byId.get(id) ?? []); };
    const groups: UseCaseGroup[] = []; const placed = new Set<string>();
    const add = (group: UseCaseGroup) => { groups.push(group); for (const { useCase } of group.cases) placed.add(useCase.id); };
    for (const capability of Object.values(model.elements)) {
        if (capability.isDefinition || !operationalConforms(model, capability.id, 'OperationalCapability')) continue;
        const cases = withIncluded(enabled.get(capability.id) ?? []);
        // One that enables only another level's or another system's use cases has no row here.
        if (cases.length || !enabled.has(capability.id)) add({ id: capability.id, title: capability.name, capability, cases });
    }
    const children = new Set([...included.values()].flat());
    const loose: UseCaseSummary[] = [];
    for (const summary of summaries) {
        const id = summary.useCase.id;
        if (placed.has(id) || children.has(id)) continue;
        const cases = withIncluded([id]).filter(item => !placed.has(item.useCase.id));
        if (cases.length > 1) add({ id, title: summary.useCase.name, cases }); else loose.push(summary);
    }
    loose.push(...summaries.filter(summary => !placed.has(summary.useCase.id) && !loose.includes(summary)));
    if (loose.length || !groups.length) groups.push({ id: 'other', title: otherTitle(groups.length > 0), cases: loose });
    return groups;
}
