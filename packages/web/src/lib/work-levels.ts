// The work a model describes, read the same way at three levels:
//
//   clinical      what the care team does, whatever system it uses
//   operational   the same work with the system as a black box that performs steps
//   functional    inside the box: the functions that answer the steps the system performs
//
// At the first two a use case is realized by workflows, a workflow holds scenarios and a scenario runs through steps.
// The functional level starts from the operational steps the system performs, so it has no use cases of its own.

import { functionalScopes, operationalCatalog, operationalConforms, operationalWorkLevel, type MemoElement, type MemoModelDTO } from '@engine/browser';
import { stepLinks, stepsOf } from './operational-steps';

export type WorkLevel = 'clinical' | 'operational' | 'functional';

const KINDS = {
    clinical: { useCase: 'ClinicalUseCase', workflow: 'ClinicalWorkflow' },
    operational: { useCase: 'OperationalUseCase', workflow: 'OperationalWorkflow' },
} as const;

const unique = (items: (MemoElement | undefined)[]) => [...new Map(items.flatMap(item => item ? [[item.id, item] as const] : [])).values()];

function kindLabel(model: MemoModelDTO, kind: string): string {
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

/** Follow explicit include, reuse, composition and realization links. An included use case does not take over the
 * scenarios or options of the one that includes it. */
export function workCatalog(model: MemoModelDTO, level: 'clinical' | 'operational' = 'clinical') {
    const kinds = KINDS[level];
    const useCases = operationalCatalog(model, kinds.useCase);
    const workflows = operationalCatalog(model, kinds.workflow);
    const allOptions = operationalCatalog(model, 'ProcedureOption');
    const cases = new Set(useCases.map(item => item.id));
    const { from, to } = edgeIndex(model);
    const links = stepLinks(model);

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
    const options = (id: string) => unique(from(id, 'usesProcedureOption'));

    /** What a workflow chooses, by kind of choice. */
    const choices = (workflowId: string) => {
        const byKind = new Map<string, { label: string; items: MemoElement[] }>();
        for (const option of options(workflowId)) {
            const group = byKind.get(option.kind) ?? { label: kindLabel(model, option.kind), items: [] };
            group.items.push(option);
            byKind.set(option.kind, group);
        }
        return [...byKind.values()];
    };
    const conflicts = (id: string) => {
        const selected = options(id);
        return selected.flatMap((a, i) => selected.slice(i + 1).filter(b =>
            from(a.id, 'excludesProcedureOption').includes(b) || from(b.id, 'excludesProcedureOption').includes(a)
        ).map(b => [a, b] as [MemoElement, MemoElement]));
    };

    const byOwner = new Map<string, MemoElement[]>();
    for (const scenario of operationalCatalog(model, 'OperativeScenario')) {
        const owner = scenario.owner ?? scenario.parentAction;
        if (owner) byOwner.set(owner, [...byOwner.get(owner) ?? [], scenario]);
    }
    const alternate = (item: MemoElement) => item.attributes.scenarioKind?.split('::').at(-1) === 'alternate';
    const scenarios = (id: string) => [...byOwner.get(id) ?? []].sort((a, b) => Number(alternate(a)) - Number(alternate(b)));

    function path(id: string) {
        const flow = stepsOf(model, id);
        const activities = unique([...flow.steps.map(s => s.step), ...from(id, 'performs').filter(x => operationalConforms(model, x.id, 'OperativeAction'))]);
        const ids = new Set(activities.map(a => a.id));
        const ordered = !flow.branching && activities.slice(1).every((a, i) => from(activities[i].id, 'succession').includes(a));
        const diagrams = model.diagrams?.filter(d => d.diagramType === 'ofd' && d.elementIds?.some(key => key === id || ids.has(key))) ?? [];
        const steps = activities.map(step => {
            const operations = realization(step.id);
            return {
                step, title: links.title(step), actors: links.performers(step.id), operations,
                functions: unique([step, ...operations].flatMap(item => links.functions(item.id))),
                children: stepsOf(model, step.id).steps.map(item => item.step),
            };
        });
        return { steps, ordered, branching: flow.branching, diagrams };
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
    /** Workflows other workflows are composed from. */
    const shared = unique(workflows.flatMap(item => composedFrom(item.id)));
    const composes = (id: string) => workflows.filter(item => composedFrom(item.id).some(base => base.id === id));

    /** An automated or bench test run written as a workflow: every scenario in it states the environment it is verified in. */
    const isTestRun = (id: string): boolean => {
        const own = scenarios(id), parts = workflows.filter(item => item.owner === id);
        return own.length + parts.length > 0 && own.every(item => !!item.attributes.verificationEnvironment) && parts.every(item => isTestRun(item.id));
    };
    /** Workflows that are work somebody does but that name no use case. */
    const unlinked = workflows.filter(item => !uses(item.id).length && !shared.includes(item) && !isTestRun(item.id));

    return { level, useCases, workflows, unlinked, allOptions, roots, families, shared, children, realizedBy, capabilitiesFor, uses, realization, realizes, options, choices, conflicts, scenarios, path, composedFrom, composes };
}
export type WorkCatalog = ReturnType<typeof workCatalog>;

/** One step the system performs, and the functions that answer it. */
export interface SystemStep { step: MemoElement; title: string; scenario: MemoElement; systems: MemoElement[]; functions: MemoElement[] }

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
                functions: links.functions(item.step.id),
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
