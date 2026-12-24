// Who does an operational step, and how the system helps with it. The scenario page, the use case page's lanes and
// the Operational page's cards all read it here.
//
// The links are indexed once, so a page can ask about every step of a large model.

import { canonicalFunctionId, indexKinds, kindConformsTo, operationalConforms, useCasesUnder, type MemoModelDTO } from '@engine/browser';
import { ontologyLabel } from './ontology-labels';
import { scenarioSteps } from './scenario-steps';

type Element = MemoModelDTO['elements'][string];

/** The kinds that take part in the work: people, and equipment outside the system. */
export const PARTICIPANT_KINDS = ['User', 'MemoActor', 'OperationalEntity'] as const;
const SYSTEM_KINDS = ['System', 'SystemOfSystems'] as const;

/**
 * Who a step can be given to: people and outside equipment, and at the operational level the systems. The system being
 * worked on is offered once, as itself, and not again as each place it is used in a larger system.
 */
export function performersToOffer(model: MemoModelDTO, level: string, workspace: string | null): Element[] {
    const kinds = ['User', 'OperationalEntity', ...(level === 'operational' ? SYSTEM_KINDS : [])];
    const definitionOf = model.workspaceMembership?.definitionOf ?? {};
    return Object.values(model.elements).filter(element => kinds.some(kind => operationalConforms(model, element.id, kind))
        && (element.id === workspace || !element.isDefinition && (!workspace || definitionOf[element.id] !== workspace))
        && element.provenance?.declaration.writable !== false);
}

export interface StepLinks {
    /** The functional flows the step calls: how several functions together answer it. */
    flows: (stepId: string) => Element[];
    /** What the step is called: its own label, else the name of the activity it reuses. */
    title: (step: Element) => string;
    /** Everyone who performs the step, or is allocated it, the system included. */
    performers: (stepId: string) => Element[];
    /** The people and outside equipment that do the step. The system being designed is not one of them. */
    people: (stepId: string) => Element[];
    /** The instruments, equipment and other resources the step uses. Nobody in this list does anything: people and systems perform. */
    uses: (stepId: string) => Element[];
    /** How long the step takes and how demanding it is, as the model writes them: its own value, else that of the activity it reuses. */
    effort: (stepId: string) => { time?: string; difficulty?: string; criticality?: string };
    /** The alternatives of a step, one of which is chosen each time. */
    alternatives: (stepId: string) => Element[];
    /** What else the ontology links to a step, such as what it acts on, the needs and hazards that arise in it and the
     * result it checks. The title is the relation's, or for a link into the step the kind of what it comes from. */
    related: (stepId: string) => { title: string; items: Element[] }[];
    /** The system functions the step performs, directly or through a step of a functional flow. */
    functions: (stepId: string) => Element[];
    /** The system helps when it performs the step, or when one of its functions does. */
    helped: (stepId: string) => boolean;
    /** The links by which the system being designed performs the step. */
    systemLinks: (stepId: string) => MemoModelDTO['relationships'];
    /** The links by which a person or outside equipment does the step. */
    peopleLinks: (stepId: string) => MemoModelDTO['relationships'];
}

/** Links with a place of their own on a page: who does the step, what it uses, and how the levels connect. */
const PLACED = new Set(['performs', 'allocatedTo', 'uses', 'realizes', 'realizesUseCase', 'includesStep']);

/** The relations the ontology declares between a step and something that is not a step. */
function stepRelations(model: MemoModelDTO): Set<string> {
    const kinds = indexKinds(model.registries?.kinds ?? []);
    const isStep = (type?: string) => !!type && (kindConformsTo('ScenarioStep', type, kinds) && kindConformsTo(type, 'MemoAction', kinds));
    const isAny = (type?: string) => type === 'MemoElement';
    return new Set((model.registries?.relationships ?? []).filter(item => {
        const source = item.sourceEnd?.type, target = item.targetEnd?.type;
        return !PLACED.has(item.name) && !!source && !!target && !item.nativeKeyword
            && ((isStep(source) && !isStep(target)) || (!isStep(source) && !isAny(source) && (isStep(target) || (isAny(target) && !!item.isTrace))));
    }).map(item => item.name));
}

export function stepLinks(model: MemoModelDTO): StepLinks {
    const from = new Map<string, MemoModelDTO['relationships']>(); const to = new Map<string, MemoModelDTO['relationships']>();
    const file = (index: typeof from, key: string, edge: MemoModelDTO['relationships'][number]) => { const list = index.get(key); if (list) list.push(edge); else index.set(key, [edge]); };
    const about = stepRelations(model);
    for (const edge of model.relationships) {
        if (edge.type === 'performs') { file(from, edge.sourceId, edge); file(to, edge.targetId, edge); }
        else if (about.has(edge.type)) { file(from, edge.sourceId, edge); file(to, edge.targetId, edge); }
        else if (edge.type === 'allocatedTo' || edge.type === 'uses' || edge.type === 'variant') file(from, edge.sourceId, edge);
    }
    const conforms = (id: string, kinds: readonly string[]) => kinds.some(kind => operationalConforms(model, id, kind));
    const unique = (items: (Element | undefined)[]) => [...new Map(items.flatMap(item => item ? [[item.id, item] as const] : [])).values()];
    // A step that reuses an activity (`action prescribe { perform oaPrescribe; }`) is done by whoever does the activity.
    const standsFor = (id: string) => {
        const ids = new Set([id]);
        for (const at of ids) {
            const canonical = canonicalFunctionId(model, at);
            if (canonical) ids.add(canonical);
            for (const edge of from.get(at) ?? []) if (edge.type === 'performs' && conforms(edge.targetId, ['ScenarioStep'])) ids.add(edge.targetId);
        }
        return [...ids];
    };
    const other = (edge: MemoModelDTO['relationships'][number]) => edge.type === 'performs' ? edge.sourceId : edge.targetId;
    const performerLinks = (id: string) => standsFor(id).flatMap(at => [...(to.get(at) ?? []).filter(edge => edge.type === 'performs'), ...(from.get(at) ?? []).filter(edge => edge.type === 'allocatedTo')])
        .filter(edge => conforms(other(edge), [...PARTICIPANT_KINDS, ...SYSTEM_KINDS]));
    const ownSystem = (id: string) => conforms(id, SYSTEM_KINDS) && model.elements[id]?.attributes.origin?.split('::').at(-1) !== 'external';
    const performs = (id: string) => (from.get(id) ?? []).filter(edge => edge.type === 'performs').map(edge => edge.targetId);
    const isFunction = (id: string) => conforms(id, ['SystemFunction']);
    const functions = (id: string) => unique(standsFor(id).flatMap(performs).flatMap(target => {
        const canonical = canonicalFunctionId(model, target) ?? target;
        return isFunction(canonical) ? [canonical] : performs(target).map(at => canonicalFunctionId(model, at) ?? at).filter(isFunction);
    }).map(at => model.elements[at]));
    const flows = (id: string) => unique(standsFor(id).flatMap(performs).filter(target => conforms(target, ['FunctionalFlow'])).map(at => model.elements[at]));
    const uses = (id: string) => unique(standsFor(id).flatMap(at => (from.get(at) ?? []).filter(edge => edge.type === 'uses')).map(edge => model.elements[edge.targetId]));
    // A placeholder such as `<DurationValue>` names the type of a value nobody has given.
    const stated = (id: string, key: string) => standsFor(id).map(at => model.elements[at]?.attributes[key]).find(value => value && !value.startsWith('<'));
    const effort = (id: string) => ({ time: stated(id, 'expectedDuration'), difficulty: stated(id, 'expectedDifficulty'), criticality: stated(id, 'criticality') });
    const alternatives = (id: string) => unique(standsFor(id).flatMap(at => (from.get(at) ?? []).filter(edge => edge.type === 'variant')).map(edge => model.elements[edge.targetId]));
    const related = (id: string) => {
        const groups = new Map<string, Element[]>();
        const add = (title: string, item?: Element) => { if (item) groups.set(title, unique([...groups.get(title) ?? [], item])); };
        for (const at of standsFor(id)) {
            for (const edge of from.get(at) ?? []) if (about.has(edge.type)) add(ontologyLabel(model.registries, edge.type), model.elements[edge.targetId]);
            for (const edge of to.get(at) ?? []) if (about.has(edge.type)) add(ontologyLabel(model.registries, model.elements[edge.sourceId]?.kind ?? ''), model.elements[edge.sourceId]);
        }
        return [...groups].map(([title, items]) => ({ title, items }));
    };
    const systemLinks = (id: string) => performerLinks(id).filter(edge => ownSystem(other(edge)));
    const peopleLinks = (id: string) => performerLinks(id).filter(edge => !ownSystem(other(edge)));
    const ends = (links: MemoModelDTO['relationships']) => unique(links.map(edge => model.elements[other(edge)]));
    const title = (step: Element) => step.attributes.label || step.name !== step.id.split('::').at(-1) ? step.name
        : standsFor(step.id).map(id => model.elements[id]).find(item => item && item.id !== step.id && item.name !== item.id.split('::').at(-1))?.name ?? step.name;
    return {
        title,
        performers: id => ends(performerLinks(id)),
        people: id => ends(peopleLinks(id)),
        uses, effort, alternatives, related, functions, flows, systemLinks, peopleLinks,
        helped: id => systemLinks(id).length > 0 || functions(id).length > 0 || flows(id).length > 0,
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
    return [...new Set(kids(useCaseId, 'Workflow').flatMap(id => kids(id, 'Scenario')))]
        .flatMap(id => model.elements[id] ? [model.elements[id]] : []).sort((a, b) => Number(alternate(a)) - Number(alternate(b)));
}

/** What a card says about each use case. */
export function summarizeUseCases(model: MemoModelDTO, children: ReadonlyMap<string, readonly string[]>, useCases: readonly Element[], links = stepLinks(model)): UseCaseSummary[] {
    const actors = new Map<string, string[]>();
    for (const edge of model.relationships) if (edge.type === 'participatesIn') actors.set(edge.targetId, [...actors.get(edge.targetId) ?? [], edge.sourceId]);
    return useCases.map(useCase => {
        const scenarios = scenariosOf(model, children, useCase.id);
        const steps = scenarios.flatMap(scenario => scenarioSteps(model, scenario.id).steps.map(step => step.id));
        const people = new Map((actors.get(useCase.id) ?? []).flatMap(id => model.elements[id] ? [[id, model.elements[id]] as const] : []));
        for (const step of steps) for (const person of links.people(step)) people.set(person.id, person);
        return { useCase, scenarios, steps: steps.length, people: [...people.values()],
            waiting: steps.filter(step => links.helped(step) && !links.functions(step).length && !links.flows(step).length).length };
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
        if (edge.type === 'enablesUseCase') enabled.set(edge.sourceId, [...enabled.get(edge.sourceId) ?? [], edge.targetId]);
    }
    for (const { useCase } of summaries) { const under = useCasesUnder(model, useCase.id).filter(child => byId.has(child.id)); if (under.length) included.set(useCase.id, under.map(child => child.id)); }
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

/** Whether an element is inside a workflow. Its type says its level; only its place says which work it belongs to. */
export function inWorkflow(model: MemoModelDTO, id: string): boolean {
    const seen = new Set<string>();
    for (let at: string | undefined = id; at && !seen.has(at); at = model.elements[at]?.owner ?? model.elements[at]?.parentAction) {
        if (operationalConforms(model, at, 'Workflow')) return true;
        seen.add(at);
    }
    return false;
}
