import { functionalFlowSteps, operationalCatalog, operationalConforms, operationalWorkLevel, type MemoElement, type MemoModelDTO } from '@engine/browser';

const unique = (items: MemoElement[]) => [...new Map(items.map(item => [item.id, item])).values()];

function kindLabel(model: MemoModelDTO, kind: string): string {
    const entry = model.registries?.kinds?.find(k => k.name === kind);
    if (entry?.label) return entry.label;
    return kind.replace(/([a-z])([A-Z])/g, '$1 $2');
}

/** Follow explicit goal, reuse, composition and realization links. An included
 * goal does not automatically inherit every scenario or option of its parent. */
export function clinicalProcedures(model: MemoModelDTO) {
    const goals = operationalCatalog(model, 'ClinicalUseCase');
    const allWorkflows = operationalCatalog(model, 'ClinicalWorkflow');
    const crossCutting = allWorkflows.filter(w => operationalConforms(model, w.id, 'CrossCuttingClinicalWorkflow'));
    const crossCuttingIds = new Set(crossCutting.map(w => w.id));
    const workflows = allWorkflows.filter(w => !crossCuttingIds.has(w.id));
    const allOptions = operationalCatalog(model, 'ProcedureOption');
    const cases = new Set(goals.map(g => g.id));
    const incoming = new Map<string, MemoElement[]>();
    const outgoing = new Map<string, MemoElement[]>();

    function add(index: Map<string, MemoElement[]>, key: string, item: MemoElement) {
        const list = index.get(key) ?? [];
        list.push(item);
        index.set(key, list);
    }

    for (const edge of model.relationships) {
        const source = model.elements[edge.sourceId], target = model.elements[edge.targetId];
        if (!source || !target) continue;
        add(incoming, edge.type + ':' + target.id, source);
        add(outgoing, edge.type + ':' + source.id, target);
    }

    const from = (id: string, type: string) => outgoing.get(type + ':' + id) ?? [];
    const to = (id: string, type: string) => incoming.get(type + ':' + id) ?? [];

    const children = (id: string) => unique(from(id, 'includesStep').filter(x => cases.has(x.id)));
    const roots = goals.filter(g => !to(g.id, 'includesStep').some(parent => cases.has(parent.id)));
    const families = roots.filter(g => children(g.id).length);
    const links = (id: string) => unique(to(id, 'realizesUseCase').filter(w => operationalConforms(model, w.id, 'ClinicalWorkflow') && !crossCuttingIds.has(w.id)));
    const crossCuttingFor = (id: string) => unique(to(id, 'realizesUseCase').filter(w => crossCuttingIds.has(w.id)));
    const uses = (id: string) => unique(from(id, 'realizesUseCase').filter(x => cases.has(x.id)));
    const realization = (id: string) => unique(to(id, 'realizes').filter(x => operationalWorkLevel(model, x.id) === 'operational'));
    const options = (id: string) => unique(from(id, 'usesProcedureOption'));

    const optionGroups = (workflowId?: string) => {
        const selected = new Set((workflowId ? options(workflowId) : []).map(o => o.id));
        const byKind = new Map<string, { kind: string; label: string; items: { element: MemoElement; selected: boolean }[] }>();
        for (const opt of allOptions) {
            const label = kindLabel(model, opt.kind);
            const bucket = byKind.get(opt.kind) ?? { kind: opt.kind, label, items: [] };
            bucket.items.push({ element: opt, selected: selected.has(opt.id) });
            byKind.set(opt.kind, bucket);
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
        if (owner) add(byOwner, owner, scenario);
    }
    const scenarios = (id: string) => byOwner.get(id) ?? [];

    const toBase = (id: string) => unique(from(id, 'realizes').filter(x => operationalConforms(model, x.id, 'OperativeScenario')));

    function stepChildren(stepId: string): MemoElement[] {
        return Object.values(model.elements).filter(
            el => (el.parentAction ?? el.owner) === stepId && el.construct === 'action'
                && !['InitialNodeUsage', 'ActionFinalNodeUsage', 'ForkNode', 'JoinNode', 'DecisionNode', 'MergeNode'].includes(el.kind),
        );
    }

    function path(id: string) {
        const flow = functionalFlowSteps(model, id);
        const activities = unique([...flow.steps.map(s => s.step), ...from(id, 'performs').filter(x => operationalConforms(model, x.id, 'OperativeAction'))]);
        const ids = new Set(activities.map(a => a.id));
        const ordered = !flow.branching && activities.slice(1).every((a, i) => from(activities[i].id, 'succession').includes(a));
        const diagrams = model.diagrams?.filter(d => d.diagramType === 'ofd' && d.elementIds?.some(key => key === id || ids.has(key))) ?? [];
        const steps = activities.map(step => {
            const actors = unique([...to(step.id, 'performs'), ...from(step.id, 'allocatedTo')].filter(x => x.construct !== 'action'));
            const operations = realization(step.id);
            const functions = unique(operations.flatMap(op => [...from(op.id, 'performs'), ...to(op.id, 'realizes')])
                .filter(x => operationalConforms(model, x.id, 'SystemFunction') || operationalConforms(model, x.id, 'FunctionalFlow')));
            const components = unique(functions.flatMap(f => from(f.id, 'allocatedTo')));
            const children = stepChildren(step.id);
            return { step, actors, operations, functions, components, children };
        });
        return { steps, ordered, branching: flow.branching, diagrams, bases: toBase(id) };
    }

    const workflowDiagrams = (workflowId: string, scenarioId?: string) => {
        const scenarioIds = new Set(scenarioId ? [scenarioId] : scenarios(workflowId).map(s => s.id));
        const stepIds = new Set<string>();
        for (const sid of scenarioIds) {
            for (const s of path(sid).steps) stepIds.add(s.step.id);
        }
        return (model.diagrams ?? []).filter(d => {
            if (d.subjectElementId === workflowId) return true;
            if (d.elementIds?.some(key => key === workflowId || scenarioIds.has(key) || stepIds.has(key))) return true;
            return false;
        });
    };

    const reusableFunctions = (workflowId: string) => {
        const directOps = realization(workflowId);
        const directFns = directOps.flatMap(op => [...from(op.id, 'performs'), ...to(op.id, 'realizes')])
            .filter(x => operationalConforms(model, x.id, 'SystemFunction') || operationalConforms(model, x.id, 'FunctionalFlow'));
        const stepFns = scenarios(workflowId).flatMap(sc => path(sc.id).steps.flatMap(s => s.functions));
        return unique([...directFns, ...stepFns]);
    };

    return {
        roots,
        families,
        goals,
        children,
        links,
        crossCutting,
        crossCuttingFor,
        uses,
        workflows,
        allWorkflows,
        allOptions,
        optionGroups,
        scenarios,
        path,
        workflowDiagrams,
        options,
        conflicts,
        realization,
        reusableFunctions,
    };
}
