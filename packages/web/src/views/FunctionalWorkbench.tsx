import { actionMembers, functionMembers } from '../lib/operational-presentation';
import { ExplorerTreeRow } from '../components/ExplorerTreeRow';
import { ElementKindTag } from '../components/ElementKindIcon';
import { elementColor } from '../lib/element-colors';
import { ExplorerElementIdentity } from '../components/ExplorerElementIdentity';
import { ExplorerTextModeButton, explorerTextClass, useExplorerTextMode } from '../components/ExplorerTextMode';
import { lazy, Suspense, useEffect, useMemo, useState, useRef, type CSSProperties, type FormEvent } from 'react';
import { canonicalFunctionId, exchangeItemDefinitions, functionTrees, functionalCatalog, functionalFlowFunctions, functionalFlowsInScope, functionalFlowSteps, functionalScopes, functionalStructure, realizingFunctions, operationalConforms, operationalTree, operationalWorkLevel, indexKinds, kindConformsTo, type LegalRelationshipOption, type MemoModelDTO, type FunctionalStepInput } from '@engine/browser';
import type { GuideLayer } from '../lib/pathways';
import { kindsOfLayer, taskPageId } from '../lib/pathways';
import { useModelStore } from '../store/model-store';
import { writeFunctionalWork } from '../lib/functional-authoring';
import { DiagramActionSubject, DiagramDisplayScope } from '../diagram/display-scope';
import { PaletteKindsContext } from './DiagramPalette';
import { COLOR } from '../styles/tokens';
import './pathway-workbench.css';
import { FunctionalAllocation, type FunctionRow } from './FunctionalAllocation';
import { FunctionalCoverage, FunctionalOverview, FunctionTreeChooser } from './FunctionalPages';
import { functionMap, functionTraces, flowUseCases } from '../lib/function-map';
import { groupUseCases, inWorkflow, stepLinks, summarizeUseCases } from '../lib/operational-steps';
import { stepsOf } from '../lib/scenario-steps';
import { writeOperational } from '../lib/operational-authoring';
import { confirmDialog } from '../components/AppDialogs';
import { awaitModelAfter, awaitRevisionAfter } from '../store/await-element';
import { relabelElement } from './templates/rename-element';
import { FunctionPanel } from './FunctionPanel';
import { FunctionTreePage } from './FunctionTreePage';
import { FunctionalFlowPage, FunctionalFlowsHome } from './FunctionalFlowsPage';
import { allocationIndex, allocationSummary, allocationTargets, readableId } from '../lib/functional-allocation';
const DiagramEditor = lazy(() => import('./DiagramEditor').then(module => ({ default: module.DiagramEditor })));
const button: CSSProperties = { padding: '8px 12px', background: 'white', border: `1px solid ${COLOR.border}`, borderRadius: 6, color: COLOR.primary, font: 'inherit', cursor: 'pointer' };
const input: CSSProperties = { ...button, cursor: 'text', width: '100%', boxSizing: 'border-box' };
const card: CSSProperties = { background: 'white', border: `1px solid ${COLOR.border}`, borderRadius: 8, padding: 20 };

/** Task choices and semantic roles come from the active method, not a layer-name switch. */
export function FunctionalWorkbench({ model, row, workspace, canWrite, artifactId, page: requestedPage, onPage, onOperational, onFunctional, onLogical, onSelection }: {
    model: MemoModelDTO; row: GuideLayer; workspace: string | null; canWrite: boolean;
    /** The page the address names (see `layerPages`); none is the decomposition task. */
    page?: string; onPage?: (page: string | undefined) => void;
    artifactId?: string; onOperational?: (id: string) => void; onFunctional?: (id: string) => void; onLogical?: (id: string) => void;
    onSelection?: (artifactId: string | undefined) => void;
}) {
    const tasks = row.tasks ?? [];
    const treeTask = tasks.find(task => task.kind === 'decomposition');
    const flowTask = tasks.find(task => task.kind === 'sequence');
    const realizationTask = tasks.find(task => task.kind === 'realization');
    const [startingId] = useState(() => {
        const selected = useModelStore.getState().selectedElementId;
        return artifactId ?? (selected && functionalFlowsInScope(model, workspace, flowTask?.subjectKind ?? 'FunctionalFlow').some(flow => flow.id === selected) ? selected : undefined);
    });
    const startsWithFlow = startingId && functionalCatalog(model, null, flowTask?.subjectKind ?? 'FunctionalFlow').some(flow => flow.id === startingId);
    const previousScope = useRef(workspace);
    const openedWith = useRef(artifactId);
    const requestedTask = tasks.find(task => taskPageId(task) === requestedPage);
    const [taskId, setTaskId] = useState(requestedTask?.id ?? (startsWithFlow ? flowTask?.id : treeTask?.id ?? tasks[0]?.id));
    const [page, setPage] = useState<'overview' | 'task' | 'allocation' | 'coverage'>(() => pageOf(requestedPage));
    const task = tasks.find(task => task.id === taskId) ?? treeTask;
    const contextRef = useRef('');
    const [presentation, setPresentation] = useState<'tree' | 'traces' | 'details' | 'visual'>('tree');
    const [stepId, setStepId] = useState<string>();
    const openingVisual = useRef<string>();
    const [selectedId, setSelectedId] = useState<string | undefined>(startingId);
    useEffect(() => { onSelection?.(selectedId); }, [selectedId, onSelection]);
    contextRef.current = `${workspace ?? ''}:${task?.id ?? ''}:${presentation}:${selectedId ?? ''}`;
    const [filter, setFilter] = useState('');
    const [review, setReview] = useState(false);
    const [expanded, setExpanded] = useState<Set<string>>(new Set());
    const [adding, setAdding] = useState(false);
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState('');
    const [diagramId, setDiagramId] = useState<string>();
    const selectDiagram = useModelStore(s => s.selectDiagram);
    const structure = useMemo(() => workspace ? functionalStructure(model, workspace) : undefined, [model, workspace]);
    // A system's functions are the trees given to it, and only those (see functionalStructure).
    const functions = useMemo(() => {
        if (!workspace || !structure) return [];
        return functionalCatalog(model, null, treeTask?.subjectKind).filter(fn => structure.members.has(fn.id));
    }, [model, workspace, structure, treeTask?.subjectKind]);
    const flows = useMemo(() => functionalFlowsInScope(model, workspace, flowTask?.subjectKind ?? 'FunctionalFlow'), [model, workspace, flowTask?.subjectKind]);
    const allFlows = useMemo(() => functionalCatalog(model, null, flowTask?.subjectKind ?? 'FunctionalFlow'), [model, flowTask?.subjectKind]);
    const stepFunctions = useMemo(() => functionalFlowFunctions(model), [model]);
    const owners = useMemo(() => functionalScopes(model).roots, [model]);
    const systemsFor = (id: string) => [...(owners.get(id) ?? [])].map(owner => model.elements[owner]?.name ?? owner);
    const participatingSystems = (flowId: string) => [...new Set(functionalFlowSteps(model, flowId).steps.flatMap(
        step => step.functionId ? systemsFor(step.functionId) : [],
    ))];
    const componentFunctions = useMemo(() => functionalCatalog(model, workspace, realizationTask?.implementationKind ?? 'ComponentFunction'), [model, workspace, realizationTask?.implementationKind]);
    const registry = useMemo(() => indexKinds(model.registries?.kinds ?? []), [model.registries]);
    const components = Object.values(model.elements).filter(element => !element.isDefinition && (realizationTask?.allocationKinds ?? []).some(kind => kindConformsTo(element.kind, kind, registry))
        && (!workspace || model.workspaceMembership?.membership[element.id]?.includes(workspace)));
    const allocations = useMemo(() => allocationIndex(model), [model]);
    const flowMode = task?.kind === 'sequence';
    const items = flowMode ? flows : functions;
    // With nothing chosen, the tree opens on its top function rather than an empty panel.
    const selected = items.find(item => item.id === selectedId) ?? (!flowMode && selectedId === undefined ? items.find(item => item.id === structure?.root?.id) : undefined);
    const visible = items.filter(element => (element.name.toLowerCase().includes(filter.toLowerCase()) || readableId(element).toLowerCase().includes(filter.toLowerCase())) && (!review || flowMode || !(allocations.get(element.id) ?? []).length));
    useEffect(() => {
        if (previousScope.current === workspace) return;
        previousScope.current = workspace;
        // Keep the work this page was opened on only where the new scope still lists it. The live prop is not used:
        // it also carries a selection made here, which belongs to the scope just left.
        const opened = openedWith.current;
        setSelectedId(opened && [...functions, ...flows].some(item => item.id === opened) ? opened : undefined);
        setDiagramId(undefined);
        setAdding(false);
        setNotice('');
        setFilter('');
    }, [workspace, artifactId]);
    useEffect(() => { if (diagramId && presentation === 'visual') selectDiagram(diagramId); }, [diagramId, selectDiagram, presentation]);
    useEffect(() => { if (!diagramId || presentation !== 'visual') useModelStore.getState().inspectElement(null); }, [diagramId, workspace, taskId, selectedId, presentation]);
    const save = async (work: () => Promise<string | undefined>, after?: (id?: string) => void) => {
        if (busy || !canWrite) return;
        const started = contextRef.current;
        setBusy(true); setNotice('');
        try { const id = await work(); if (contextRef.current === started) { after?.(id); setNotice('Saved to the model.'); } }
        catch (error) { if (contextRef.current === started) setNotice(error instanceof Error ? error.message : String(error)); }
        finally { setBusy(false); }
    };
    const changeTask = (id: string) => { setTaskId(id); setSelectedId(undefined); setAdding(false); setDiagramId(undefined); setFilter(''); setReview(false); setNotice(''); };
    const visualSubject = selected ?? (!selectedId ? (flowMode ? flows[0] : structure?.root ?? functions[0]) : undefined);
    const visualKey = `${workspace ?? ''}:${task?.id}:${visualSubject?.id ?? ''}`;
    const showVisual = () => { if (!selected && visualSubject) setSelectedId(visualSubject.id); setAdding(false); setPresentation('visual'); };
    const openVisualDiagram = (create = false) => {
        if (!visualSubject) return;
        const viewpoint = flowMode ? flowTask?.viewpoint : treeTask?.viewpoint;
        if (!viewpoint) { if (create) setNotice('The method has no viewpoint for this diagram.'); return; }
        const members = flowMode ? actionMembers(model, visualSubject.id) : functionMembers(model, visualSubject.id, new Set(functions.map(fn => fn.id)));
        const allowed = new Set(members);
        const existing = model.diagrams?.find(diagram =>
            diagram.diagramType === (flowMode ? 'ffd' : 'ftd')
            && diagram.elementIds?.length === allowed.size && diagram.elementIds.every(id => allowed.has(id))
            && members.every(id => diagram.elementIds?.includes(id)));
        if (existing) { setDiagramId(existing.id); return; }
        if (!create || !canWrite) return;
        void save(async () => {
            let reason: string | undefined; const guide = useModelStore.getState().guide;
            const id = await useModelStore.getState().createDiagram({ name: `${visualSubject.name} — ${flowMode ? 'Functional flow' : 'Functional tree'}`, viewpointId: viewpoint.id,
                viewKind: flowMode ? 'actionflow' : 'general', diagramType: flowMode ? 'ffd' : 'ftd',
                elementIds: members, elementKinds: flowMode ? guide ? kindsOfLayer(guide, row) : [] : [treeTask?.subjectKind ?? 'SystemFunction'],
                properties: { autoPopulate: 'false', ...(!flowMode ? { layoutHint: 'tree', styleHint: `expanded:${visualSubject.id}` } : {}) }, activate: false, onError: error => { reason = error; } });
            if (!id) throw new Error(reason ?? 'The diagram could not be created.'); return id;
        }, id => setDiagramId(id));
    };
    useEffect(() => { setDiagramId(undefined); openingVisual.current = undefined; }, [visualKey]);
    useEffect(() => { if (presentation !== 'visual' || !visualSubject || busy || openingVisual.current === visualKey) return; openingVisual.current = visualKey; openVisualDiagram(); }, [presentation, visualKey, busy, canWrite]);
    const openFunction = (id: string) => {
        if (!treeTask) return;
        setPage('task');
        if (!functions.some(fn => fn.id === id)) { onFunctional?.(id); return; }
        changeTask(treeTask.id);
        setSelectedId(id);
        setPresentation('tree');
    };
    const openFlow = (id: string) => {
        if (!flowTask) return;
        setPage('task');
        if (!flows.some(flow => flow.id === id)) { onFunctional?.(id); return; }
        changeTask(flowTask.id);
        setSelectedId(id);
        setPresentation('tree');
    };
    const root = structure?.root ?? structure?.trees[0]?.root;
    const parentOf = (id: string) => { const element = model.elements[id]; const owner = element?.parentAction ?? element?.owner; return owner ? canonicalFunctionId(model, owner) : undefined; };
    // Native perform aliases beneath an adopted root are tree references to canonical declarations.
    const parents = new Map(functions.map(fn => [fn.id, parentOf(fn.id)]));
    for (const edge of model.relationships.filter(edge => edge.type === 'subsets')) {
        const alias = model.elements[edge.sourceId]; const parent = alias?.parentAction ?? alias?.owner;
        if (parent && functions.some(fn => fn.id === parent) && functions.some(fn => fn.id === edge.targetId) && !functions.some(fn => fn.id === parents.get(edge.targetId))) parents.set(edge.targetId, parent);
    }
    useEffect(() => {
        if (!selectedId || flowMode) return;
        const ancestors = new Set<string>();
        for (let id = parents.get(selectedId); id && !ancestors.has(id); id = parents.get(id)) ancestors.add(id);
        if (ancestors.size) setExpanded(current => new Set([...current, ...ancestors]));
    }, [selectedId, workspace, flowMode, model]);
    const relatedFlows = !flowMode && selected ? allFlows.filter(flow => (onFunctional || flows.some(local => local.id === flow.id)) &&
        stepsOf(model, flow.id).steps.some(step => step.functionId === selected.id)) : [];
    // A flow step is an occurrence of a function. Operational work linked to a step is listed under that
    // step and its flow, never as work linked to the function itself.
    const operationalLinks: { id: string; via?: { flowId: string; flow: string; step: string } }[] = [];
    if (selected) {
        const direct = new Set([selected.id]);
        const occurrences = new Map<string, { flowId: string; flow: string; step: string }>();
        for (const flow of flowMode ? [selected] : allFlows) for (const item of stepsOf(model, flow.id).steps) {
            if (flowMode || item.functionId === selected.id) occurrences.set(item.step.id, { flowId: flow.id, flow: flow.name, step: item.step.name });
        }
        const seen = new Set<string>();
        const add = (id: string, target: string) => {
            const activity = !!operationalWorkLevel(model, id) || kindConformsTo(model.elements[id]?.kind ?? '', 'ScenarioStep', registry);
            if (!activity || seen.has(`${id}:${target}`)) return;
            seen.add(`${id}:${target}`);
            if (direct.has(target)) operationalLinks.unshift({ id }); else operationalLinks.push({ id, via: occurrences.get(target)! });
        };
        for (const edge of model.relationships) {
            if (edge.type === 'performs' && (direct.has(edge.targetId) || occurrences.has(edge.targetId))) add(edge.sourceId, edge.targetId);
            if (edge.type === 'realizes' && (direct.has(edge.sourceId) || occurrences.has(edge.sourceId))) add(edge.targetId, edge.sourceId);
        }
    }
    const directLinks = operationalLinks.filter(link => !link.via);
    const occurrenceLinks = operationalLinks.filter(link => link.via);
    const operationalButton = (id: string) => <>
        {onOperational && operationalWorkLevel(model, id)
            ? <button type="button" className="pathway-resource" onClick={() => onOperational(id)}>{model.elements[id].name}</button>
            : <span>{model.elements[id].name}</span>}
        {!inWorkflow(model, id) && <small style={{ color: COLOR.muted }}> · not placed in a clinical or operational workflow</small>}
    </>;
    const allocationChip = (id: string) => {
        const targets = allocations.get(id) ?? [];
        if (!targets.length) return <span className="fx-chip fx-chip--open">Not allocated</span>;
        const first = model.elements[targets[0]];
        // In the target's kind colour, as the Model Explorer draws a system or a component.
        return <ElementKindTag color={elementColor(first, model)} title={targets.map(target => model.elements[target]?.name ?? target).join(', ')}>{readableId(first) || first?.name}{targets.length > 1 ? ` +${targets.length - 1}` : ''}</ElementKindTag>;
    };
    // The explorer's own row (ExplorerTreeRow, with ExplorerElementIdentity), as every tree in Architect draws one:
    // the chevron folds, the row chooses, the allocation chip sits at its end.
    const [textMode, setTextMode] = useExplorerTextMode();
    const treeRow = (id: string, ancestors: Set<string>, depth = 0): React.ReactNode => {
        if (ancestors.has(id)) return null;
        const element = model.elements[id]; if (!element) return null;
        const children = functions.filter(fn => parents.get(fn.id) === id);
        const matches = visible.some(fn => fn.id === id);
        const descendants = (child: string, seen = new Set<string>()): boolean => { if (seen.has(child)) return false; seen.add(child); return visible.some(fn => fn.id === child) || functions.some(fn => parents.get(fn.id) === child && descendants(fn.id, seen)); };
        if (!matches && !children.some(child => descendants(child.id))) return null;
        const open = !!filter || review || id === root?.id || expanded.has(id);
        const toggle = () => setExpanded(previous => { const next = new Set(previous); if (next.has(id)) next.delete(id); else next.add(id); return next; });
        return <div key={id} role="none">
            <ExplorerTreeRow id={id} depth={depth} ariaLabel={element.name} title={element.name}
                label={<ExplorerElementIdentity element={element} selected={selectedId === id} />}
                hasChildren={!!children.length && id !== root?.id} expanded={open} selected={selectedId === id}
                count={children.length || undefined} trailing={allocationChip(id)} color={elementColor(element, model)}
                onToggle={toggle} onClick={() => { setSelectedId(id); setAdding(false); }} />
            {open && !!children.length && <div role="group">{children.map(child => treeRow(child.id, new Set([...ancestors, id]), depth + 1))}</div>}
        </div>;
    };
    const addLabel = flowMode ? '+ Flow' : '+ Function';
    const canAdd = canWrite && !busy && !!workspace && !!root;
    const flowStrip = flowMode && selected && !adding && flows.some(flow => flow.id === selected.id) ? <div className="fx-strip fx-strip--flow" aria-label="Steps in order">
        <span className="fx-terminal" aria-hidden="true" /><span className="fx-muted fx-small">Start</span>
        {functionalFlowSteps(model, selected.id).steps.map((item, index, all) => { const fn = item.functionId ? model.elements[item.functionId] : undefined;
            const before = all[index - 1]?.passes;
            const itemName = before && (before.itemId ? model.elements[before.itemId]?.name : undefined) || before?.item;
            return <span key={item.step.id} className="fx-strip-step">{index > 0 && <button type="button" className={`fx-arrow${before ? ' fx-arrow--item' : ' fx-arrow--order'}`}
                aria-label={`What passes from step ${index} to step ${index + 1}: ${before ? itemName ?? 'an exchange' : 'order only'}`}
                onClick={() => { const field = document.getElementById(`passes-${index - 1}`); field?.scrollIntoView({ block: 'center' }); field?.focus(); }}>
                <span className="fx-arrow-label">{before ? itemName ?? 'exchange' : 'order only'}</span><span className="fx-arrow-shaft" aria-hidden="true" /></button>}
                <button type="button" className="fx-box" aria-label={`Step ${index + 1}: ${fn?.name ?? item.step.name}`} aria-pressed={stepId === item.step.id} onClick={() => setStepId(current => current === item.step.id ? undefined : item.step.id)}>
                    <span className="fx-id">Step {index + 1}{fn && readableId(fn) ? ` · ${readableId(fn)}` : ''}</span><strong>{fn?.name ?? item.step.name}</strong>{fn && allocationChip(fn.id)}</button></span>; })}
        <span aria-hidden="true">→</span><span className="fx-terminal fx-terminal--end" aria-hidden="true" /><span className="fx-muted fx-small">End</span>
    </div> : null;
    const flowSteps = flowStrip && selected ? functionalFlowSteps(model, selected.id).steps : [];
    const chosenStep = flowSteps.find(item => item.step.id === stepId);
    const stepFunction = chosenStep?.functionId ? model.elements[chosenStep.functionId] : undefined;
    const nextSteps = chosenStep ? model.relationships.filter(edge => edge.type === 'succession' && edge.sourceId === chosenStep.step.id).map(edge => model.elements[edge.targetId]?.name).filter(Boolean) : [];
    const stepPanel = chosenStep && <section className="fx-section" aria-label="Selected step">
        <p className="fx-muted fx-small">Step {flowSteps.indexOf(chosenStep) + 1} of {selected!.name}</p>
        <h3>{stepFunction?.name ?? chosenStep.step.name}</h3>
        {stepFunction && <button type="button" className="fx-link fx-small" onClick={() => openFunction(stepFunction.id)}>Open function {readableId(stepFunction)} →</button>}
        {stepFunction && <p className="fx-small">{stepFunction.doc?.trim() || <span className="fx-warn">What it must do is not written yet.</span>}</p>}
        {stepFunction && <div className="fx-small"><strong>Allocated to </strong>{(allocations.get(stepFunction.id) ?? []).map(target => model.elements[target]?.name ?? target).join(', ') || <span className="fx-warn">Not allocated</span>}</div>}
        {!!nextSteps.length && <div className="fx-small"><strong>Next </strong>{nextSteps.join(', ')}</div>}
        {stepFunction && (() => { const others = allFlows.filter(flow => flow.id !== selected!.id && functionalFlowSteps(model, flow.id).steps.some(item => item.functionId === stepFunction.id));
            return others.length ? <div className="fx-small"><strong>Also used in </strong>{others.map(flow => flow.name).join(', ')}</div> : null; })()}
    </section>;
    const detail = (<section aria-label="Current functional task" style={card}>
                    {flowStrip}
                    {stepPanel}
                    {adding && root && workspace && !flowMode ? <FunctionForm key={selectedId ?? root.id} parentId={selected && functions.some(fn => fn.id === selected.id) ? selected.id : root.id} functions={functions} disabled={!canWrite || busy} onCancel={() => setAdding(false)} onSave={(name, parentFunctionId) => void save(() => writeFunctionalWork({ workspace, operation: 'system-function', parentFunctionId }, name), id => { setSelectedId(id); setAdding(false); })} />
                    : flowMode && (adding || selected && flows.some(flow => flow.id === selected.id)) ? <FlowForm key={adding ? 'new' : selected!.id + JSON.stringify(functionalFlowSteps(model, selected!.id))} model={model} flowId={adding ? undefined : selected!.id} functions={stepFunctions} systemsFor={systemsFor}
                        canOpenFunction={id => !!onFunctional || functions.some(fn => fn.id === id)} disabled={!canWrite || busy || !workspace || adding && !root || selected?.provenance?.declaration.writable === false} onCancel={() => { setAdding(false); setSelectedId(undefined); }} canOpenDiagram={!!flowTask?.viewpoint} onDiagram={presentation === 'visual' ? undefined : showVisual}
                        onFunction={openFunction} destination={(adding ? structure?.home : selected)?.file} onSave={(name, steps) => void save(() => writeFunctionalWork({ workspace: workspace!, operation: adding ? 'flow' : 'update-flow', ...(adding ? {} : { flowId: selected!.id }), steps }, name), id => { setSelectedId(id); setAdding(false); })} />
                    : selected && !flowMode ? <FunctionDetail key={selected.id} model={model} id={selected.id} workspace={workspace ?? ''} components={components} componentFunctions={componentFunctions} disabled={!canWrite || busy || !workspace || !root} realizationKind={realizationTask?.implementationKind} reviewDescription={realizationTask?.review} onLogical={realizationTask?.implementationKind === 'ComponentFunction' ? onLogical : undefined} save={save} onAddChild={() => setAdding(true)}
                        parentId={parents.get(selected.id)} childIds={functions.filter(fn => parents.get(fn.id) === selected.id).map(fn => fn.id)} targets={workspace ? allocationTargets(model, workspace, treeTask?.allocationKinds ?? [], functions).map(item => item.element) : []} allocated={allocations.get(selected.id) ?? []} onOpen={openFunction} usedIn={relatedFlows} onOpenFlow={openFlow} />
                    : <><h2 style={{ fontSize: 20 }}>{flowMode ? 'How should the functions work together?' : 'What does this system need to do?'}</h2><p>{flowMode ? 'Choose a flow to review its steps, or create one from existing system functions.' : 'Choose a function to review its purpose, decomposition and implementation.'}</p></>}
                    {!adding && !!relatedFlows.length && <section className="pathway-related" aria-label="Flows using this function"><h3>Used in flows</h3>
                        <div className="pathway-resources">{relatedFlows.map(flow => <button key={flow.id} type="button" className="pathway-resource" onClick={() => openFlow(flow.id)}>{flow.name}</button>)}</div>
                    </section>}
                    {!adding && !!operationalLinks.length && <section className="pathway-related" aria-label="Related operational work"><h3>Related operational work</h3>
                        {!!directLinks.length && <><p style={{ color: COLOR.muted, margin: '4px 0' }}>{flowMode ? 'Activities and scenarios this flow realizes' : 'Activities that perform this function directly'}</p>
                            <div className="pathway-resources">{directLinks.map(link => <span key={link.id}>{operationalButton(link.id)}</span>)}</div></>}
                        {!!occurrenceLinks.length && <><p style={{ color: COLOR.muted, margin: '10px 0 4px' }}>{flowMode ? 'Activities linked to one step of this flow' : 'Activities linked to one use of this function in a flow, not to the function itself'}</p>
                            <ul aria-label="Operational work linked to a flow step" style={{ listStyle: 'none', padding: 0, margin: 0 }}>{occurrenceLinks.map(link => <li key={`${link.id}:${link.via!.flowId}:${link.via!.step}`} style={{ marginBottom: 6 }}>
                                {operationalButton(link.id)} <small style={{ color: COLOR.muted }}>step <strong>{link.via!.step}</strong>{!flowMode && <> in {onFunctional || flows.some(flow => flow.id === link.via!.flowId)
                                    ? <button type="button" className="pathway-button" onClick={() => openFlow(link.via!.flowId)}>{link.via!.flow}</button> : link.via!.flow}</>}</small></li>)}</ul></>}
                    </section>}
                </section>);
    // Giving a system a tree is a person's choice: one allocation of its top function to the system's usage, or the
    // system's FunctionalRoot when the model has no usage of it to allocate to. Nothing is allocated otherwise.
    const systemUsage = workspace ? Object.entries(model.workspaceMembership?.definitionOf ?? {}).find(([, definition]) => definition === workspace)?.[0] : undefined;
    const adoptTree = (rootFunctionId: string) => void save(async () => {
        if (!workspace) return undefined;
        if (!systemUsage) return writeFunctionalWork({ workspace, operation: 'root', rootFunctionId });
        const result = await useModelStore.getState().createRelationship({ type: 'allocatedTo', sourceId: rootFunctionId, targetId: systemUsage, direction: 'outgoing', selectedElementId: rootFunctionId });
        if (!result.success) throw new Error(result.error ?? 'The allocation could not be saved.');
        return rootFunctionId;
    });
    const systemName = workspace ? model.elements[workspace]?.name ?? workspace : 'Whole model';
    const summary = allocationSummary(model, functions);
    const allocationKinds = treeTask?.allocationKinds ?? [];
    const rows: FunctionRow[] = [];
    const walk = (id: string, depth: number, seen: Set<string>) => {
        if (seen.has(id) || !model.elements[id]) return; seen.add(id);
        rows.push({ element: model.elements[id], depth });
        for (const child of functions.filter(fn => parents.get(fn.id) === id)) walk(child.id, depth + 1, seen);
    };
    const walked = new Set<string>();
    for (const top of functions.filter(fn => !functions.some(parent => parent.id === parents.get(fn.id)))) walk(top.id, 0, walked);
    const openPage = (next: 'overview' | 'allocation' | 'coverage') => { setPage(next); setAdding(false); setPresentation('tree'); };
    // ── The tree and flows drawn as pages (FunctionTreePage, FunctionalFlowsPage) ──
    const pictured = page === 'task' && (presentation === 'tree' || presentation === 'traces') && (flowMode || !!workspace && !!root);
    const choosing = !!workspace && !root && !(page === 'task' && flowMode);
    const parentKey = [...parents].join('|');
    const map = useMemo(() => functionMap(functions, parents), [functions, parentKey]);
    const traces = useMemo(() => functionTraces(model, allocations), [model, allocations]);
    const helped = useMemo(() => pictured ? stepLinks(model) : undefined, [model, pictured]);
    const waiting = useMemo(() => !helped || flowMode ? [] : Object.values(model.elements).filter(element => !element.isDefinition && operationalConforms(model, element.id, 'ScenarioStep')
        && operationalWorkLevel(model, element.id) === 'operational' && (!workspace || model.workspaceMembership?.membership[element.id]?.includes(workspace))
        && helped.helped(element.id) && !helped.functions(element.id).length && !helped.flows(element.id).length).map(step => ({ step, title: helped.title(step), doer: helped.people(step.id)[0]?.name })), [helped, flowMode, model, workspace]);
    const inFlows = useMemo(() => new Set(pictured ? allFlows.flatMap(flow => stepsOf(model, flow.id).steps.flatMap(item => item.functionId ?? [])) : []), [pictured, allFlows, model]);
    const supported = useMemo(() => {
        if (!pictured || !flowMode || !helped) return { groups: [], supports: new Map<string, Element[]>(), scenarioOf: new Map<string, string>() };
        const tree = operationalTree(model, { level: 'operational', workspace });
        const summaries = summarizeUseCases(model, tree.children, [...tree.visible].filter(id => operationalConforms(model, id, 'UseCase')).map(id => model.elements[id]), helped);
        return { groups: groupUseCases(model, summaries, hasGroups => hasGroups ? 'Other use cases' : 'Use cases'), supports: flowUseCases(model, summaries),
            scenarioOf: new Map(summaries.flatMap(item => item.scenarios[0] ? [[item.useCase.id, item.scenarios[0].id] as const] : [])) };
    }, [pictured, flowMode, helped, model, workspace]);
    const writable = canWrite && !!workspace && !!root;
    const addFunction = (name: string, parentFunctionId: string) => writeFunctionalWork({ workspace: workspace!, operation: 'system-function', parentFunctionId }, name);
    const linkStep = (sourceId: string, targetId: string) => writeOperational({ operation: 'perform-function', level: 'operational', workspace: workspace!, sourceId, targetId });
    const link = async ({ definition, sourceId, targetId, direction }: LegalRelationshipOption, selectedElementId: string) => {
        const before = useModelStore.getState().model;
        const result = await useModelStore.getState().createRelationship({ type: definition.name, sourceId, targetId, direction, selectedElementId });
        if (!result.success) throw new Error(result.error ?? 'The link could not be saved.');
        await awaitModelAfter(before); return undefined;
    };
    const shownFunction = !flowMode && selectedId ? functions.find(fn => fn.id === selectedId) : undefined;
    const functionPanel = pictured && shownFunction && <FunctionPanel key={shownFunction.id} model={model} fn={shownFunction} parent={model.elements[parents.get(shownFunction.id) ?? '']} parts={map.children(shownFunction.id)}
        traces={traces(shownFunction.id)} allocated={(allocations.get(shownFunction.id) ?? []).map(id => model.elements[id])} realizedBy={realizingFunctions(model, shownFunction.id, realizationTask?.implementationKind).map(item => item.element)}
        flows={relatedFlows} steps={operationalLinks.map(item => ({ element: model.elements[item.id], doer: helped?.people(item.id)[0]?.name }))} writable={writable}
        onOpen={setSelectedId} onClose={() => setSelectedId(undefined)} onOpenFlow={openFlow} onOpenStep={onOperational} onAllocate={allocationKinds.length ? () => openPage('allocation') : undefined}
        onRename={name => void save(async () => { const { error } = await relabelElement(shownFunction.id, name); if (error) throw new Error(error); return shownFunction.id; })}
        onLinkTrace={option => void save(() => link(option, shownFunction.id))}
        onRemoveTrace={(edge, name) => void (async () => {
            if (!await confirmDialog({ title: `Remove ${name} from ${shownFunction.name}?`, message: 'Only the link is removed. Both stay in the model.', confirmLabel: 'Remove', danger: true })) return;
            await save(async () => { const revision = useModelStore.getState().model?.revision; const result = await useModelStore.getState().deleteRelationship(edge.id);
                if (!result.success) throw new Error(result.error ?? 'The link could not be removed.'); await awaitRevisionAfter(revision); return undefined; });
        })()} onDetails={() => setPresentation('details')} />;
    const where = (id: string) => map.trail(id) || (map.areaOf(id) ? '' : systemsFor(id).join(', '));
    const shownFlow = flowMode && selectedId ? flows.find(flow => flow.id === selectedId) : undefined;
    const rowOfFlow = shownFlow && supported.groups.find(group => group.cases.some(item => supported.supports.get(shownFlow.id)?.includes(item.useCase)));
    const siblings = rowOfFlow ? flows.filter(flow => rowOfFlow.cases.some(item => supported.supports.get(flow.id)?.includes(item.useCase))) : flows.filter(flow => !supported.supports.has(flow.id));
    const flowShared = { model, flows, functions: stepFunctions, where, supports: supported.supports, writable, onOpen: setSelectedId, onOpenUseCase: onOperational };
    const picturedPage = !pictured ? null : !flowMode ? <FunctionTreePage model={model} systemName={systemName} root={root!} functions={functions} map={map} mode={presentation === 'traces' ? 'traces' : 'tree'} allocations={allocations}
        traces={traces} inFlows={inFlows} waiting={waiting} selectedId={selectedId} writable={writable} onSelect={setSelectedId} panel={functionPanel || undefined}
        onAdd={(name, parentId) => void save(() => addFunction(name, parentId), id => setSelectedId(id))}
        onLinkStep={(stepId, functionId) => void save(() => linkStep(stepId, functionId), () => setSelectedId(functionId))}
        onAddForStep={(stepId, name, parentId) => void save(async () => { const id = await addFunction(name, parentId); if (id) await linkStep(stepId, id); return id; }, id => setSelectedId(id))} />
        : shownFlow ? <FunctionalFlowPage key={shownFlow.id} {...flowShared} flow={shownFlow} siblings={siblings} toneFor={id => Math.max(0, map.areas.findIndex(area => area.id === map.areaOf(id)))}
            writable={writable && shownFlow.provenance?.declaration.writable !== false} onOpenFunction={openFunction} onTable={() => setPresentation('details')} onDiagram={() => setPresentation('visual')}
            onSave={steps => void save(() => writeFunctionalWork({ workspace: workspace!, operation: 'update-flow', flowId: shownFlow.id, steps }))} />
        : <FunctionalFlowsHome {...flowShared} groups={supported.groups} hasTree={!workspace || !!root} onChooseTree={() => treeTask && showTask(treeTask.id)} onCreate={({ name, functionId, useCaseId }) => void save(async () => {
            const id = await writeFunctionalWork({ workspace: workspace!, operation: 'flow', steps: [{ functionId }] }, name);
            const scenario = useCaseId && supported.scenarioOf.get(useCaseId);
            if (id && scenario) await writeOperational({ operation: 'realize-flow', level: 'operational', workspace: workspace!, sourceId: scenario, targetId: id });
            return id;
        }, id => setSelectedId(id))} />;
    const pageRef = useRef<HTMLElement>(null);
    useEffect(() => { pageRef.current?.scrollTo?.({ top: 0 }); }, [shownFlow?.id, page, taskId]);
    const showTask = (id: string) => { setPage('task'); changeTask(id); };
    // The page is in the address, so the sidebar, a bookmark and Back open it. The decomposition task is the default
    // and is not written. A page chosen here is written; a page the address changes to (the sidebar) is opened here.
    const pageId = page === 'task' ? task && task.id !== treeTask?.id ? taskPageId(task) : undefined : page;
    const seenPage = useRef(requestedPage);
    useEffect(() => {
        if (seenPage.current === requestedPage) return;
        seenPage.current = requestedPage;
        if (requestedPage === pageId) return;
        const next = pageOf(requestedPage);
        if (next !== 'task') { openPage(next); return; }
        const target = tasks.find(item => taskPageId(item) === requestedPage) ?? treeTask;
        if (target) showTask(target.id);
    }, [requestedPage]);
    useEffect(() => { if (pageId !== seenPage.current) { seenPage.current = pageId; onPage?.(pageId); } }, [pageId, onPage]);
    return <section className="pathway-workspace" data-testid="functional-workbench" ref={pageRef} data-pictured={pictured || undefined} style={{ ...(pictured || choosing ? { background: 'var(--color-surface)' } : {}), flex: 1, minHeight: 0, overflow: 'auto', padding: 20 }}>
        <div style={{ maxWidth: presentation === 'visual' && page === 'task' ? undefined : 1400, margin: '0 auto' }}>
            {!pictured && !choosing && <header className="pathway-header fx-header">
                <div className="fx-header-icon" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="3" width="6" height="5" rx="1" /><rect x="3" y="16" width="6" height="5" rx="1" /><rect x="15" y="16" width="6" height="5" rx="1" /><path d="M12 8v4M6 16v-2h12v2" /></svg></div>
                <div className="fx-header-text"><h1>{row.label}{page === 'task' && task ? ` — ${task.label}` : page === 'allocation' ? ' — Allocation' : page === 'coverage' ? ' — Coverage' : ''}</h1>
                    <p>{workspace ? `What ${systemName} must do, in what order, and where each function is allocated.` : 'Choose a system to work on its functions.'}</p>
                    {workspace && root && <div className="fx-chips">
                        <span className="fx-chip fx-chip--ok">{summary.allocated} of {summary.total} functions allocated</span>
                        <span className="fx-chip">{summary.withPurpose} of {summary.total} have a purpose</span>
                        <span className="fx-chip">{flows.length} {flows.length === 1 ? 'flow' : 'flows'}</span>
                    </div>}</div>
                <div>
                    {page === 'task' && <button type="button" className="pathway-button pathway-button--primary" disabled={!canAdd} onClick={() => setAdding(true)}>{addLabel}</button>}
                </div>
            </header>}
            <div className="pathway-toolbar">
                <nav aria-label="Functional tasks" className="pathway-segments fx-tabs">
                    <button type="button" aria-pressed={page === 'overview'} onClick={() => openPage('overview')}>Overview</button>
                    {tasks.filter(item => item.primary).map(item => <button key={item.id} type="button" aria-pressed={page === 'task' && task?.id === item.id} onClick={() => showTask(item.id)}>{item.label}</button>)}
                    {!!allocationKinds.length && <button type="button" aria-pressed={page === 'allocation'} onClick={() => openPage('allocation')}>Allocation</button>}
                    <button type="button" aria-pressed={page === 'coverage'} onClick={() => openPage('coverage')}>Coverage</button>
                </nav>
                {page === 'task' && <nav aria-label="Functional presentation" className="pathway-segments">{flowMode ? <button type="button" aria-pressed={pictured} onClick={() => setPresentation('tree')}>Flows</button>
                        : <><button type="button" aria-pressed={presentation === 'tree'} onClick={() => setPresentation('tree')}>Tree</button><button type="button" aria-pressed={presentation === 'traces'} onClick={() => setPresentation('traces')}>Traces</button></>}
                    <button type="button" aria-pressed={presentation === 'details'} onClick={() => setPresentation('details')}>{flowMode ? 'Table' : 'List'}</button><button type="button" aria-pressed={presentation === 'visual'} onClick={showVisual}>Visual</button></nav>}
            </div>
            {notice && <p role="status" className={pictured ? 'fm-notice' : undefined}>{notice}</p>}
            {!workspace && (!flowMode || page !== 'task') && <section style={card} aria-label="Choose a system function tree">
                <h2 style={{ marginTop: 0 }}>Choose a system function tree</h2>
                <p className="fx-muted">Each system has its own function tree.</p>
                <div className="pathway-resources pathway-resources--browse">{model.workspaceMembership?.workspaces.map(system =>
                    <button key={system.root} type="button" className="pathway-resource"
                        onClick={() => useModelStore.getState().setWorkspace(system.root)}>{system.name}</button>)}</div>
            </section>}
            {!workspace && flowMode && page === 'task' && <p>Choose where to save the flow. Its steps can use functions from any system.</p>}
            {choosing && <FunctionTreeChooser key={workspace} model={model} workspace={workspace} home={structure?.home?.file} disabled={!canWrite || busy}
                onAdopt={adoptTree}
                onStart={rootName => void save(() => writeFunctionalWork({ workspace, operation: 'root' }, rootName))} />}
            {workspace && root && page === 'overview' && <FunctionalOverview model={model} systemName={systemName} rows={rows} flows={flows} allocations={allocations} summary={summary}
                treeLabel={treeTask?.label} flowLabel={flowTask?.label} canAllocate={!!allocationKinds.length}
                onTree={() => treeTask && showTask(treeTask.id)} onFlows={() => flowTask && showTask(flowTask.id)} onAllocation={() => openPage('allocation')} onOpen={openFunction} />}
            {workspace && root && page === 'coverage' && <FunctionalCoverage model={model} rows={rows} flows={flows} allocations={allocations} realizationKind={realizationTask?.implementationKind} onOpen={openFunction} />}
            {workspace && root && page === 'allocation' && <FunctionalAllocation model={model} workspace={workspace} rows={rows} kinds={allocationKinds} realizationKind={realizationTask?.implementationKind} canWrite={canWrite} onOpen={openFunction} />}
            {picturedPage && <div {...(busy ? { inert: '' } : {})} aria-busy={busy}>{picturedPage}</div>}
            {page === 'task' && !pictured && (workspace && root || flowMode) && (presentation === 'details' ? <div className="pathway-columns pathway-columns--functional">
                <section aria-label={flowMode ? 'Functional flows' : 'Functional tree'} style={{ ...card, minWidth: 0 }}>
                    <input aria-label={flowMode ? 'Filter flows' : 'Filter functions'} placeholder={flowMode ? 'Find a flow…' : 'Find a function…'} style={input} value={filter} onChange={event => setFilter(event.target.value)} />
                    {!flowMode && <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <label className="fx-field fx-inline">Show <select aria-label="Show functions" value={review ? 'open' : 'all'} onChange={event => setReview(event.target.value === 'open')}><option value="all">All functions</option><option value="open">Not allocated</option></select></label>
                        <ExplorerTextModeButton mode={textMode} onChange={setTextMode} />
                    </div>}
                    {/* The explorers' own Long names setting (ExplorerTextMode.tsx): one choice for every tree. */}
                    <div className={`pathway-resources--list ${explorerTextClass(textMode)}`}>
                        {flowMode ? <div className="pathway-resources">{visible.map(flow => {
                            const steps = functionalFlowSteps(model, flow.id).steps;
                            const systems = participatingSystems(flow.id);
                            return <button key={flow.id} type="button" className="pathway-resource" aria-label={flow.name} aria-pressed={selectedId === flow.id}
                                onClick={() => { setSelectedId(flow.id); setAdding(false); }}><span><strong>{flow.name}</strong><small>{steps.length} steps{systems.length ? ` · ${systems.join(', ')}` : ''}</small></span></button>;
                        })}</div>
                            : <div role="tree" aria-label="Functions">{functions.filter(fn => !functions.some(parent => parent.id === parents.get(fn.id))).map(fn => treeRow(fn.id, new Set()))}</div>}
                    </div>
                    {flowMode && workspace && (() => { const used = new Set(flows.flatMap(flow => functionalFlowSteps(model, flow.id).steps.map(item => item.functionId)));
                        const unused = functions.filter(fn => !used.has(fn.id) && fn.id !== root?.id);
                        return unused.length ? <details className="fx-small"><summary>Functions in no flow ({unused.length})</summary><ul className="fx-list">{unused.slice(0, 40).map(fn =>
                            <li key={fn.id}><button type="button" className="fx-link" onClick={() => openFunction(fn.id)}>{fn.name}</button> <span className="fx-id">{readableId(fn)}</span></li>)}</ul></details> : null; })()}
                    {!visible.length && <p>{filter ? 'No matching work.' : flowMode ? 'Create a flow using functions from the tree.' : review ? 'Every function is allocated.' : 'No functions in this scope yet.'}</p>}
                </section>
                {detail}
            </div> : <><div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}><label>{flowMode ? 'Flow' : 'Function'} <select aria-label="Functional visual subject" style={button} value={visualSubject?.id ?? ''} onChange={event => { setSelectedId(event.target.value); setAdding(false); }}><option value="">Choose a {flowMode ? 'flow' : 'function'}…</option>{items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label></div>
                {adding && <div style={{ maxWidth: 700, marginBottom: 16 }}>{detail}</div>}
                <div className={selected && !adding ? 'pathway-columns pathway-columns--canvas' : undefined}>
                {!visualSubject ? <p>Choose or create a {flowMode ? 'functional flow' : 'system function'} to see its diagram.</p> : diagramId ? <section aria-label={flowMode ? 'Functional activity diagram' : 'Function BDD'} style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 330px)', minHeight: 550 }}><Suspense fallback={<p>Opening diagram…</p>}><PaletteKindsContext.Provider value={flowMode ? useModelStore.getState().guide ? kindsOfLayer(useModelStore.getState().guide!, row) : [] : [treeTask?.subjectKind ?? 'SystemFunction']}><DiagramDisplayScope.Provider value={flowMode ? null : workspace}><DiagramActionSubject.Provider value={flowMode ? visualSubject.id : null}><DiagramEditor key={diagramId} diagramId={diagramId} /></DiagramActionSubject.Provider></DiagramDisplayScope.Provider></PaletteKindsContext.Provider></Suspense></section> : <section className="pathway-context-preview" aria-label={flowMode ? 'Flow preview' : 'Function decomposition preview'}>
                    <div className="pathway-context-subject"><strong>{visualSubject.name}</strong></div>
                    {flowMode ? <ul>{functionalFlowSteps(model, visualSubject.id).steps.map(({ step, functionId }) => <li key={step.id}>
                        {step.name}{functionId && model.elements[functionId] && <small> · Performs {model.elements[functionId].name}</small>}
                    </li>)}</ul> : <div className="pathway-resources">{functions.filter(fn => parents.get(fn.id) === visualSubject.id).map(fn =>
                        <button key={fn.id} type="button" className="pathway-resource" onClick={() => setSelectedId(fn.id)}>{fn.name}</button>)}</div>}
                    <div className="pathway-header"><p>{busy ? 'Opening diagram…' : 'Preview from the model'}</p>{!busy && canWrite && <button type="button" className="pathway-button" onClick={() => openVisualDiagram(true)}>Create diagram</button>}</div>
                </section>}
                {selected && !adding && detail}
                </div>
            </>)}
        </div>
    </section>;
}

type Element = MemoModelDTO['elements'][string];
function FunctionForm({ parentId, functions, disabled, onSave, onCancel }: { parentId: string; functions: Element[]; disabled: boolean; onSave: (name: string, parent: string) => void; onCancel: () => void }) {
    const [name, setName] = useState(''); const [parent, setParent] = useState(parentId);
    return <form onSubmit={event => { event.preventDefault(); onSave(name, parent); }}><h2>Add a system function</h2><label>Function name<input autoFocus required style={input} value={name} onChange={event => setName(event.target.value)} /></label><label>Parent function<select aria-label="Parent function" style={input} value={parent} onChange={event => setParent(event.target.value)}>{functions.map(fn => <option key={fn.id} value={fn.id}>{fn.name}</option>)}</select></label>{functions.find(fn => fn.id === parent)?.file && <p>Save in <code>{functions.find(fn => fn.id === parent)?.file}</code></p>}<p><button style={button} disabled={disabled || !name.trim()}>Add function</button> <button type="button" style={button} onClick={onCancel}>Cancel</button></p></form>;
}
function FunctionDetail({ model, id, workspace, components, componentFunctions, disabled, realizationKind, reviewDescription, onLogical, save, onAddChild, parentId, childIds, targets, allocated, onOpen, usedIn, onOpenFlow }: { model: MemoModelDTO; id: string; workspace: string; components: Element[]; componentFunctions: Element[]; disabled: boolean; realizationKind?: string; reviewDescription?: string; onLogical?: (id: string) => void; save: (work: () => Promise<string | undefined>, after?: (id?: string) => void) => Promise<void>; onAddChild: () => void; parentId?: string; childIds: string[]; targets: Element[]; allocated: string[]; onOpen: (id: string) => void; usedIn: Element[]; onOpenFlow: (id: string) => void }) {
    const element = model.elements[id];
    const [tab, setTab] = useState<'definition' | 'flows' | 'allocation' | 'requirements' | 'realization' | 'traceability'>('definition');
    const createRelationship = useModelStore(s => s.createRelationship);
    const implementations = realizingFunctions(model, id, realizationKind);
    const [mode, setMode] = useState<'new' | 'existing' | null>(null);
    const [name, setName] = useState(''); const [implementation, setImplementation] = useState(''); const [component, setComponent] = useState('');
    const [allocating, setAllocating] = useState(false); const [target, setTarget] = useState(''); const [problem, setProblem] = useState('');
    const existingAllocations = mode === 'existing' ? model.relationships.filter(edge => edge.type === 'allocatedTo' && edge.sourceId === implementation).map(edge => edge.targetId) : [];
    const chosenComponent = existingAllocations[0] ?? component;
    const submit = (event: FormEvent) => { event.preventDefault(); void save(() => writeFunctionalWork({ workspace, operation: mode === 'existing' ? 'link-realization' : 'component-function', systemFunctionId: id, ...(mode === 'existing' ? { componentFunctionId: implementation } : {}), componentId: chosenComponent }, name), () => { setMode(null); setName(''); setImplementation(''); setComponent(''); }); };
    const allocate = async (event: FormEvent) => {
        event.preventDefault(); if (!target) return; setProblem('');
        const result = await createRelationship({ type: 'allocatedTo', sourceId: id, targetId: target, direction: 'outgoing', selectedElementId: id });
        if (result.success) { setAllocating(false); setTarget(''); } else setProblem(result.error ?? 'The allocation could not be saved.');
    };
    const requirements = model.relationships.filter(edge => edge.type === 'satisfiedBy' && edge.targetId === id && model.elements[edge.sourceId]).map(edge => model.elements[edge.sourceId]);
    const kindOf = (item: Element) => model.registries?.kinds.find(kind => kind.name === item.kind)?.label ?? item.kind;
    const tabCount = (count: number) => count ? ` (${count})` : '';
    const traces = model.relationships.filter(edge => (edge.sourceId === id || edge.targetId === id) && model.elements[edge.sourceId === id ? edge.targetId : edge.sourceId]);
    const relationLabel = (type: string) => model.registries?.relationships.find(definition => definition.name === type)?.label ?? type;
    const requirementsSection = <section className="fx-section" aria-label="Requirements it satisfies"><h3>Requirements</h3>
        {requirements.length ? <ul className="fx-list">{requirements.map(requirement => <li key={requirement.id} className="fx-small"><strong>{readableId(requirement) || requirement.name}</strong> {requirement.name}</li>)}</ul>
            : <p className="fx-muted fx-small">No requirement says it is satisfied by this function.</p>}</section>;
    const childrenSection = <section className="fx-section" aria-label="Breaks down into"><h3>Breaks down into</h3>
                    {childIds.length ? <ul className="fx-list">{childIds.map(child => <li key={child}><button type="button" className="fx-row fx-row--card" aria-label={model.elements[child].name} onClick={() => onOpen(child)}><span className="fx-name">{model.elements[child].name}</span><span className="fx-id">{readableId(model.elements[child])}</span></button></li>)}</ul>
                        : <p className="fx-muted fx-small">Nothing below it. That is fine when one target can do it all.</p>}
                    <button className="pathway-button" disabled={disabled} onClick={onAddChild}>+ Child function</button>
                </section>;
    const allocationSection = <section className="fx-section" aria-label="Allocated to"><h3>Allocated to</h3>
                    {allocated.length ? <ul className="fx-list">{allocated.map(targetId => <li key={targetId} className="fx-target fx-target--static"><span>{model.elements[targetId]?.name ?? targetId}<span className="fx-muted fx-small fx-block">{model.elements[targetId] ? kindOf(model.elements[targetId]) : ''}</span></span><span className="fx-id">{readableId(model.elements[targetId])}</span></li>)}</ul>
                        : <p className="fx-warn fx-small">Not allocated yet.</p>}
                    {allocating ? <form onSubmit={event => void allocate(event)} className="fx-inline-form">
                        <select aria-label="Allocate to" value={target} onChange={event => setTarget(event.target.value)}><option value="">Choose a target…</option>{targets.filter(item => !allocated.includes(item.id)).map(item => <option key={item.id} value={item.id}>{item.name}{readableId(item) ? ` · ${readableId(item)}` : ''}</option>)}</select>
                        <button className="pathway-button pathway-button--primary" disabled={disabled || !target}>Allocate</button><button type="button" className="pathway-button" onClick={() => { setAllocating(false); setProblem(''); }}>Cancel</button>
                    </form> : <button type="button" className="pathway-button" disabled={disabled || !targets.length} onClick={() => setAllocating(true)}>+ Allocate</button>}
                    {problem && <p role="alert" className="fx-warn fx-small">{problem}</p>}
                </section>;
    const realizationSection = <section className="fx-section" aria-label="Realized by"><h3>Realized by</h3><p className="fx-muted fx-small">{reviewDescription}</p>
                    {implementations.length ? <ul style={{ paddingLeft: 18 }}>{implementations.map(item => <li key={item.element.id} style={{ marginBottom: 12 }}>{onLogical ? <button type="button" style={button} onClick={() => onLogical(item.element.id)}>{item.element.name}</button> : <strong>{item.element.name}</strong>} → {item.components.length ? item.components.map(component => component.name).join(', ') : <><span>Needs a component</span> <button style={button} disabled={disabled} onClick={() => { setImplementation(item.element.id); setMode('existing'); }}>Allocate…</button></>}</li>)}</ul> : <p className="fx-muted fx-small">No component function realizes it yet.</p>}
                    {!mode ? <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}><button style={button} disabled={disabled} onClick={() => { setMode('new'); setImplementation(''); setComponent(''); }}>+ Component function</button><button style={button} disabled={disabled || !componentFunctions.length} onClick={() => setMode('existing')}>Use existing component function</button></div> : <form onSubmit={submit}>
                        <h4>{mode === 'new' ? 'Realize this system function' : 'Link and allocate a component function'}</h4>
                        {mode === 'new' ? <label>Component function name<input required style={input} value={name} onChange={event => setName(event.target.value)} /></label> : <label>Component function<select aria-label="Component function" required style={input} value={implementation} onChange={event => setImplementation(event.target.value)}><option value="">Choose a component function…</option>{componentFunctions.map(fn => <option key={fn.id} value={fn.id}>{fn.name}</option>)}</select></label>}
                        <label>Allocated component<select aria-label="Allocated component" required disabled={!!existingAllocations.length} style={input} value={chosenComponent} onChange={event => setComponent(event.target.value)}><option value="">Choose a component…</option>{components.map(component => <option key={component.id} value={component.id}>{component.name}</option>)}</select></label>
                        {!components.length && <p>Add a software or hardware component in the Implementation layer first.</p>}
                        <p><button style={button} disabled={disabled || !chosenComponent || (mode === 'new' ? !name.trim() : !implementation)}>Save realization and allocation</button> <button type="button" style={button} onClick={() => { setMode(null); setImplementation(''); setComponent(''); setName(''); }}>Cancel</button></p>
                    </form>}
                </section>;
    return <div className="fx-detail">
        <div className="fx-detail-head">
            {parentId && model.elements[parentId] && <p className="fx-muted fx-small">Part of <button type="button" className="fx-link" onClick={() => onOpen(parentId)}>{model.elements[parentId].name}</button> {readableId(model.elements[parentId])}</p>}
            <h2 style={{ margin: 0 }}>{element.name}</h2>
            <p className="fx-muted fx-small">{kindOf(element)}{readableId(element) ? ` · ${readableId(element)}` : ''}</p>
        </div>
        <nav aria-label="Function details" className="fx-detail-tabs">{([['definition', 'Definition'], ['flows', `Flows${tabCount(usedIn.length)}`], ['allocation', `Allocation${tabCount(allocated.length)}`],
            ['requirements', `Requirements${tabCount(requirements.length)}`], ['realization', `Realization${tabCount(implementations.length)}`], ['traceability', 'Traceability']] as const).map(([key, label]) =>
            <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</button>)}</nav>
        {tab === 'definition' && <>
            <section className="fx-purpose" aria-label="What it must do"><h3>What it must do</h3>
            {element.doc?.trim() ? <p style={{ whiteSpace: 'pre-wrap' }}>{element.doc}</p> : <p className="fx-warn">Not written yet. One sentence a reviewer can check: what goes in, what comes out, what must hold.</p>}
            <button type="button" className="fx-link fx-small" onClick={() => useModelStore.getState().inspectElement(id)}>All properties</button>
        </section>
            <div className="fx-grid2">
                <div className="fx-stack">{childrenSection}</div>
                <div className="fx-stack">{allocationSection}{realizationSection}{!!requirements.length && requirementsSection}</div>
            </div>
        </>}
        {tab === 'flows' && <section className="fx-section" aria-label="Flows using it"><h3>Used in flows</h3>
            {usedIn.length ? <ul className="fx-list">{usedIn.map(flow => <li key={flow.id}><button type="button" className="fx-row fx-row--card" onClick={() => onOpenFlow(flow.id)}><span className="fx-name">{flow.name}</span><span className="fx-id">{readableId(model.elements[flow.id])}</span></button></li>)}</ul>
                : <p className="fx-muted fx-small">Not used in a flow yet.</p>}</section>}
        {tab === 'allocation' && allocationSection}
        {tab === 'requirements' && requirementsSection}
        {tab === 'realization' && realizationSection}
        {tab === 'traceability' && <section className="fx-section" aria-label="Traceability"><h3>Every link to this function</h3>
            {traces.length ? <table className="fx-table"><thead><tr><th>Link</th><th>To or from</th><th>ID</th></tr></thead><tbody>{traces.map(edge => { const other = model.elements[edge.sourceId === id ? edge.targetId : edge.sourceId];
                return <tr key={edge.id}><td>{relationLabel(edge.type)}{edge.targetId === id ? ' (from)' : ''}</td><td>{other.name}</td><td className="fx-id">{readableId(other)}</td></tr>; })}</tbody></table>
                : <p className="fx-muted fx-small">No links yet.</p>}</section>}
    </div>;
}
function FlowForm({ model, flowId, functions, disabled, onSave, onCancel, onDiagram, canOpenDiagram, onFunction, destination, systemsFor, canOpenFunction }: { model: MemoModelDTO; flowId?: string; functions: Element[]; disabled: boolean; onSave: (name: string, steps: FunctionalStepInput[]) => void; onCancel: () => void; onDiagram?: () => void; canOpenDiagram: boolean; onFunction: (id: string) => void; destination?: string; systemsFor: (id: string) => string[]; canOpenFunction: (id: string) => boolean }) {
    const current = flowId ? functionalFlowSteps(model, flowId) : undefined;
    const [name, setName] = useState(flowId ? model.elements[flowId].name : '');
    const [steps, setSteps] = useState<FunctionalStepInput[]>(current?.steps.map(item => ({ stepId: item.step.id, functionId: item.functionId ?? '',
        ...(item.passes?.itemId ? { passes: { itemId: item.passes.itemId } } : {}) })) ?? []);
    const items = useMemo(() => exchangeItemDefinitions(model), [model]);
    const [next, setNext] = useState('');
    const bySystem = new Map<string, Element[]>();
    for (const fn of functions) {
        const label = systemsFor(fn.id).join(', ') || 'System unassigned';
        const group = bySystem.get(label) ?? [];
        group.push(fn);
        bySystem.set(label, group);
    }
    const allocations = new Map<string, string[]>();
    for (const edge of model.relationships) {
        if (edge.type === 'allocatedTo' && model.elements[edge.targetId]) {
            const owners = allocations.get(edge.sourceId) ?? [];
            if (!owners.includes(edge.targetId)) owners.push(edge.targetId);
            allocations.set(edge.sourceId, owners);
        }
    }
    const complex = current?.branching || current?.steps.some(step => !step.functionId);
    // An arrow joins two steps. When a move or a removal gives a step another next step, what passed no longer applies.
    const reorder = (updated: FunctionalStepInput[]) => {
        const nextOf = new Map(steps.map((step, index) => [step, steps[index + 1]]));
        setSteps(updated.map((step, index) => step.passes && nextOf.get(step) !== updated[index + 1] ? { ...step, passes: undefined } : step));
    };
    const move = (index: number, delta: number) => { const updated = [...steps]; [updated[index], updated[index + delta]] = [updated[index + delta], updated[index]]; reorder(updated); };
    const setPasses = (index: number, passes: FunctionalStepInput['passes']) => setSteps(steps.map((step, at) => at === index ? { ...step, passes } : step));
    return <form onSubmit={event => { event.preventDefault(); onSave(name, steps); }}><h2 style={{ marginTop: 0 }}>{flowId ? name : 'Create a functional flow'}</h2>
        {!flowId && <label>Flow name<input required style={input} value={name} onChange={event => setName(event.target.value)} /></label>}
        <p>Add steps by choosing existing system functions. A flow can use functions from several systems.</p>
        <div style={{ overflow: 'auto', margin: '12px 0' }}><table aria-label="Functional flow steps" style={{ width: '100%', borderCollapse: 'collapse' }}><thead><tr><th style={{ padding: 8, textAlign: 'left' }}>Step</th><th style={{ padding: 8, textAlign: 'left' }}>System function</th><th style={{ padding: 8, textAlign: 'left' }}>Order</th></tr></thead><tbody>{steps.flatMap((step, index) => [<tr key={step.stepId ?? `new-${index}`}><td style={{ padding: 8, borderTop: `1px solid ${COLOR.border}` }}><strong>{model.elements[step.stepId ?? '']?.name ?? `Step ${index + 1}`}</strong>
            {!!allocations.get(step.stepId ?? '')?.length && <small style={{ display: 'block', color: COLOR.muted }}>Assigned in this flow to {allocations.get(step.stepId ?? '')!.map(id => model.elements[id].name).join(', ')}</small>}
        </td><td style={{ padding: 8, borderTop: `1px solid ${COLOR.border}` }}>{model.elements[step.functionId] && canOpenFunction(step.functionId)
            ? <button type="button" className="pathway-button" onClick={() => onFunction(step.functionId)}>{model.elements[step.functionId].name}</button>
            : model.elements[step.functionId]?.name ?? 'Unresolved function'}
            {step.functionId && !!systemsFor(step.functionId).length && <small style={{ display: 'block', color: COLOR.muted }}>{systemsFor(step.functionId).join(', ')}</small>}</td><td style={{ padding: 8, borderTop: `1px solid ${COLOR.border}` }}>{!complex && <span style={{ display: 'inline-flex', gap: 4 }}><button type="button" style={button} aria-label={`Move step ${index + 1} up`} disabled={disabled || index === 0} onClick={() => move(index, -1)}>↑</button><button type="button" style={button} aria-label={`Move step ${index + 1} down`} disabled={disabled || index === steps.length - 1} onClick={() => move(index, 1)}>↓</button><button type="button" style={button} aria-label={`Remove step ${index + 1}`} disabled={disabled} onClick={() => reorder(steps.filter((_, at) => at !== index))}>Remove</button></span>}</td></tr>,
            index < steps.length - 1 && <tr key={`passes-${step.stepId ?? index}`} className="fx-passes-row"><td colSpan={3}>
                <PassesField id={`passes-${index}`} from={model.elements[step.functionId]?.name ?? `step ${index + 1}`} to={model.elements[steps[index + 1].functionId]?.name ?? `step ${index + 2}`}
                    items={items} value={step.passes} disabled={disabled || !!complex} onChange={passes => setPasses(index, passes)} /></td></tr>])}</tbody></table></div>
        {complex ? <p>This flow contains richer behavior. Open its diagram to review and edit it.</p> : <><label>Add a step using<select aria-label="Add a step using" style={input} value={next} onChange={event => setNext(event.target.value)}><option value="">Choose a system function…</option>{[...bySystem].sort(([a], [b]) => a.localeCompare(b)).map(([label, group]) => <optgroup key={label} label={label}>{group.map(fn =>
            <option key={fn.id} value={fn.id}>{fn.name}</option>)}</optgroup>)}</select></label><button type="button" style={{ ...button, marginTop: 8 }} disabled={disabled || !next} onClick={() => { setSteps([...steps, { functionId: next }]); setNext(''); }}>Add step</button></>}
        {!complex && destination && <p>Save in <code>{destination}</code></p>}
        <p>{!complex && <button style={button} disabled={disabled || !steps.length || !name.trim() || steps.some(step => step.passes?.newItem !== undefined && !step.passes.newItem.trim())}>{flowId ? 'Save sequence' : 'Create flow'}</button>} {flowId && onDiagram && <button type="button" style={button} disabled={!canOpenDiagram} onClick={onDiagram}>Open flow diagram</button>} <button type="button" style={button} onClick={onCancel}>Close</button></p>
    </form>;
}

/**
 * What one step hands to the next: nothing (the next only follows it), an item definition that exists, or a new
 * one, named here and defined when the flow is saved.
 */
function PassesField({ id, from, to, items, value, disabled, onChange }: { id: string; from: string; to: string; items: Element[]; value: FunctionalStepInput['passes']; disabled: boolean; onChange: (passes: FunctionalStepInput['passes']) => void }) {
    const choice = value?.itemId ?? (value?.newItem !== undefined ? '__new' : '');
    return <div className="fx-passes"><span className="fx-passes-glyph" aria-hidden="true">↓</span>
        <label>passes <select id={id} aria-label={`What passes from ${from} to ${to}`} value={choice} disabled={disabled}
            onChange={event => onChange(event.target.value === '' ? undefined : event.target.value === '__new' ? { newItem: '' } : { itemId: event.target.value })}>
            <option value="">Nothing (order only)</option>
            {!!items.length && <optgroup label="Items">{items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</optgroup>}
            <option value="__new">New item…</option>
        </select></label>
        {choice === '__new' && <input aria-label={`New item passed from ${from} to ${to}`} className="fx-input fx-passes-new" placeholder="Name of the item, e.g. Joint Angle" value={value?.newItem ?? ''} disabled={disabled} autoFocus
            onChange={event => onChange({ newItem: event.target.value })} />}
    </div>;
}

/** The page an address names: one of the fixed pages, or a task's. */
function pageOf(id: string | undefined): 'overview' | 'task' | 'allocation' | 'coverage' {
    return id === 'overview' || id === 'allocation' || id === 'coverage' ? id : 'task';
}
