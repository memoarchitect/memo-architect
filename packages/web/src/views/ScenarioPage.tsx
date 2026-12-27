import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { canonicalFunctionId, functionalFlowSteps, operationalConforms, operationalWorkLevel, workflowCases, type MemoModelDTO, type OperationalWorkLevel } from '@engine/browser';
import { COLOR } from '../styles/tokens';
import { useOpenLevel } from './WorkReader';
import { attributeLabel } from '../lib/ontology-labels';
import { ElementChip } from '../components/ElementChip';
import { stepLinks } from '../lib/operational-steps';
import { scenarioSteps } from '../lib/scenario-steps';
import './pathway-workbench.css';

type Element = MemoModelDTO['elements'][string];

// One scenario on one page: its steps in order and its diagram, which has the focus. A click selects, and the
// app's properties panel shows the selection as it does on any diagram; the bar above the diagram keeps what that
// panel cannot do here: the performer, the links between levels, and the fields the operational writer edits.
// A workflow says where the work begins and ends: the trigger, the pre- and postcondition and the expected
// result. Its nominal scenario is the steps in between and has no condition of its own; an alternate states
// what differs for it. A step says what happens and who performs it. The link
// between the clinical and the operational level reads "Realized by" from the clinical end and
// "Realizes" from the operational end; the words for the two levels come from the method.

const CONDITION_FIELDS = [['trigger', 'Trigger'], ['preCondition', 'Precondition'], ['expectedResult', 'Expected result'], ['postCondition', 'Postcondition']] as const;

const panel = { background: 'white', border: `1px solid ${COLOR.border}`, borderRadius: 12, minWidth: 0 } as const;
const label = { fontSize: 13, fontWeight: 600 } as const;
const muted = { color: COLOR.muted, fontSize: 13, lineHeight: 1.5, margin: 0 } as const;
const field = { font: 'inherit', fontSize: 14, padding: '8px 10px', border: `1px solid ${COLOR.border}`, borderRadius: 8, width: '100%', boxSizing: 'border-box' } as const;

export interface ScenarioPageProps {
    model: MemoModelDTO;
    scenario: Element;
    selectedId?: string;
    /** The word before a kind of work ("Clinical", "Operational"). */
    levelName: (level?: OperationalWorkLevel) => string;
    writable: boolean;
    diagram: ReactNode;
    /** An open form (new step, existing step, performer, link), shown under the selection bar. */
    form?: ReactNode;
    notice?: string;
    onSelect: (id: string) => void;
    onOpenWork: (id: string) => void;
    onBack: () => void;
    onNewStep: () => void;
    onExistingStep: () => void;
    onPerformer: () => void;
    /** Leaves the step with nobody performing it. */
    onClearPerformer: () => void;
    onLink: () => void;
    /** Says what the selected step passes to another step of the scenario. */
    onPass: () => void;
    /** Operational steps only: link and open the functions that realize the step. */
    onLinkFunction?: () => void;
    onOpenFunction?: (id: string) => void;
    onAllProperties: (id: string) => void;
    /** Writes only the changed fields (`doc` included) in the element's own declaration; resolves to an error, if any. */
    onSave: (element: Element, fields: Record<string, string>) => Promise<string | undefined>;
}

export function ScenarioPage({ model, scenario, selectedId, levelName, writable, diagram, form, notice, onSelect, onOpenWork, onBack, onNewStep, onExistingStep, onPerformer, onClearPerformer, onLink, onPass, onLinkFunction, onOpenFunction, onAllProperties, onSave }: ScenarioPageProps) {
    const [view, setView] = useState<'diagram' | 'table'>('diagram');
    const level = operationalWorkLevel(model, scenario.id);
    const otherLevel: OperationalWorkLevel | undefined = level === 'clinical' ? 'operational' : level === 'operational' ? 'clinical' : undefined;
    const own = levelName(level);
    const openLevel = useOpenLevel();
    const other = levelName(otherLevel);
    const steps = useMemo(() => scenarioSteps(model, scenario.id).steps as Element[], [model, scenario.id]);
    const selected = (selectedId && selectedId !== scenario.id && steps.some(step => step.id === selectedId)) ? model.elements[selectedId] : scenario;
    const workflow = model.elements[scenario.owner ?? scenario.parentAction ?? ''];
    // The breadcrumb skips the workflow: the editor lists its scenarios on the use case, and its page is in the reader.
    const useCase = workflow ? model.elements[workflowCases(model, workflow.id)[0] ?? ''] : undefined;
    const links = useMemo(() => stepLinks(model), [model]);
    const performersOf = links.performers;
    // Realization runs between the two levels, on the canonical step a usage stands for.
    const counterpartsOf = (id: string) => {
        if (!otherLevel) return [];
        const canonical = canonicalFunctionId(model, id) ?? id;
        return model.relationships.filter(edge => edge.type === 'realizes' && (edge.sourceId === canonical || edge.targetId === canonical))
            .flatMap(edge => {
                const end = model.elements[edge.sourceId === canonical ? edge.targetId : edge.sourceId];
                return end && operationalWorkLevel(model, end.id) === otherLevel ? [end] : [];
            });
    };
    const scenarioOf = (id: string) => {
        let at = model.elements[id]?.owner ?? model.elements[id]?.parentAction;
        for (const seen = new Set<string>(); at && !seen.has(at); at = model.elements[at]?.owner ?? model.elements[at]?.parentAction) {
            seen.add(at);
            if (operationalConforms(model, at, 'Scenario')) return model.elements[at];
        }
        return undefined;
    };
    const usedIn = (id: string) => {
        const canonical = canonicalFunctionId(model, id) ?? id;
        const scenarios = new Map<string, Element>();
        for (const element of Object.values(model.elements)) {
            if (element.id === id || (canonicalFunctionId(model, element.id) ?? element.id) !== canonical) continue;
            const owner = scenarioOf(element.id);
            if (owner && owner.id !== scenario.id) scenarios.set(owner.id, owner);
        }
        return [...scenarios.values()];
    };
    const linkWord = level === 'clinical' ? 'Realized by' : 'Realizes';
    const isStep = selected.id !== scenario.id;
    const alternate = scenario.attributes.scenarioKind?.split('::').at(-1) === 'alternate';
    const writableHere = (element: Element) => writable && element.provenance?.declaration.writable !== false;
    const editable = writableHere(selected);

    // The step list folds to a rail of numbers: the diagram walks through the steps too, so the list is optional.
    const [stepsOpen, setStepsOpen] = useState(() => { try { return localStorage.getItem('memo.scenarioPage.stepsOpen') !== 'false'; } catch { return true; } });
    const toggleSteps = () => setStepsOpen(open => { try { localStorage.setItem('memo.scenarioPage.stepsOpen', String(!open)); } catch { /* the choice is a convenience */ } return !open; });
    const [editing, setEditing] = useState<'selection' | 'workflow'>();
    useEffect(() => { setEditing(undefined); }, [selected.id]);
    const edited = editing === 'workflow' && workflow ? workflow : selected;
    const [draft, setDraft] = useState<Record<string, string>>({});
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    useEffect(() => { setDraft({}); setError(''); }, [edited.id]);
    const written = (key: string) => key === 'doc' ? edited.doc ?? '' : edited.attributes[key] ?? '';
    const value = (key: string) => draft[key] ?? written(key);
    // A condition the nominal scenario still states stays editable here, so it can be moved to the workflow.
    const conditions = edited === workflow || !isStep && (alternate || !workflow) ? CONDITION_FIELDS
        : isStep ? [] : CONDITION_FIELDS.filter(([key]) => scenario.attributes[key]);
    const keys = ['doc', ...conditions.map(([key]) => key)];
    const changed = keys.filter(key => draft[key] !== undefined && draft[key] !== written(key));
    const save = async () => {
        const fields = Object.fromEntries(changed.map(key => [key, draft[key]]));
        setSaving(true); setError('');
        const failure = await onSave(edited, fields);
        setSaving(false);
        if (failure) setError(failure); else { setDraft({}); setEditing(undefined); }
    };
    const input = (key: string, text: string, rows = 2) => <div key={key} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <label htmlFor={`scenario-field-${key}`} style={label}>{text}</label>
        <textarea id={`scenario-field-${key}`} rows={rows} style={{ ...field, resize: 'vertical' }} value={value(key)} disabled={!writableHere(edited)}
            onChange={event => setDraft(previous => ({ ...previous, [key]: event.target.value }))} />
    </div>;
    const counterparts = counterpartsOf(selected.id);
    // What passes between the steps, named by the item the flow leaves its step by.
    const flows = model.relationships.filter(edge => edge.type === 'flow' && model.elements[edge.sourceId] && model.elements[edge.targetId]);
    const received = flows.filter(edge => edge.targetId === selected.id), given = flows.filter(edge => edge.sourceId === selected.id);
    const passed = (edge: MemoModelDTO['relationships'][number]) => <strong>{attributeLabel(edge.sourceEnd || edge.flowItem || edge.shortName || 'something')}</strong>;

    const stepRows = steps.map((step, index) => ({ step, index, performers: performersOf(step.id), counterparts: counterpartsOf(step.id) }));
    const realizingFunctions = isStep && level === 'operational' ? [...links.functions(selected.id), ...links.flows(selected.id)] : [];
    const fieldsForm = <form aria-label={edited === workflow ? 'Edit the workflow' : 'Edit the selection'} className="pathway-scenario-edit" onSubmit={event => { event.preventDefault(); void save(); }}>
        {conditions.map(([key, text]) => input(key, text))}{edited !== workflow && isStep ? input('doc', 'What happens', 3) : input('doc', 'Description')}
        {error && <p role="alert" style={{ ...muted, color: '#9B1C1C' }}>{error}</p>}
        <div style={{ display: 'flex', gap: 8 }}>
            <button type="submit" className="pathway-button pathway-button--primary" disabled={!writableHere(edited) || !changed.length || saving}>{saving ? 'Saving…' : 'Save'}</button>
            <button type="button" className="pathway-button" disabled={saving} onClick={() => { setDraft({}); setEditing(undefined); }}>Cancel</button>
        </div>
    </form>;
    const selectionBar = <section aria-label="Selection" className="pathway-scenario-selection">
        <div className="pathway-scenario-selection-line">
            <span className="pathway-scenario-selection-kind">{isStep ? `${own} step ${steps.findIndex(step => step.id === selected.id) + 1} of ${steps.length}` : `${own} scenario · ${alternate ? 'alternate' : 'nominal'}`}</span>
            <strong>{selected.name}</strong>
            {isStep && <button type="button" className="pathway-button" onClick={() => onSelect(scenario.id)}>Back to the scenario</button>}
            <span style={{ flex: 1 }} />
            <button type="button" className="pathway-button" aria-expanded={editing === 'selection'} disabled={!editable} onClick={() => setEditing(open => open === 'selection' ? undefined : 'selection')}>Edit {isStep ? 'step' : 'scenario'}…</button>
            <button type="button" className="pathway-button" onClick={() => onAllProperties(selected.id)}>Properties</button>
        </div>
        <dl className="pathway-scenario-selection-facts">
            {!isStep && CONDITION_FIELDS.filter(([key]) => scenario.attributes[key]).map(([key, text]) => <div key={key}><dt>{text}</dt><dd>{scenario.attributes[key]}</dd></div>)}
            {isStep && <div><dt>Performed by</dt><dd>{performersOf(selected.id).length ? performersOf(selected.id).map(item => <ElementChip key={item.id} model={model} element={item} />) : 'No one yet'}
                <button type="button" className="pathway-link-button" disabled={!editable} onClick={onPerformer}>Set…</button>
                {performersOf(selected.id).length > 0 && <button type="button" className="pathway-link-button" disabled={!editable} onClick={onClearPerformer}>Clear</button>}</dd></div>}
            {otherLevel && <div aria-label={`${linkWord} ${other.toLowerCase()} ${isStep ? 'steps' : 'work'}`}><dt>{linkWord} {other.toLowerCase()}</dt><dd>
                {counterparts.length ? counterparts.map(item => <ElementChip key={item.id} model={model} element={item} title={scenarioOf(item.id)?.name} onClick={() => onOpenWork(item.id)} />)
                    : isStep || !stepRows.some(row => row.counterparts.length) ? 'Nothing yet'
                    : `Not as a whole; ${stepRows.filter(row => row.counterparts.length).length} of ${steps.length} steps one by one`}
                <button type="button" className="pathway-link-button" disabled={!writable} onClick={onLink}>Link…</button></dd></div>}
            {isStep && level === 'operational' && onLinkFunction && <div aria-label="Realized by functions"><dt>Realized by functions</dt><dd>
                {realizingFunctions.length ? realizingFunctions.map(item => onOpenFunction
                    ? <ElementChip key={item.id} model={model} element={item} onClick={() => onOpenFunction(item.id)} />
                    : <ElementChip key={item.id} model={model} element={item} />) : 'None yet'}
                <button type="button" className="pathway-link-button" disabled={!editable} onClick={onLinkFunction}>Link…</button></dd></div>}
            {isStep && received.length > 0 && <div aria-label="Receives"><dt>Receives</dt><dd>{received.map(edge => <span key={edge.id}>{passed(edge)} from {model.elements[edge.sourceId].name}</span>)}</dd></div>}
            {isStep && steps.length > 1 && <div aria-label="Passes on"><dt>Passes on</dt><dd>
                {given.length ? given.map(edge => <span key={edge.id}>{passed(edge)} to {model.elements[edge.targetId].name}</span>) : 'Nothing yet'}
                <button type="button" className="pathway-link-button" disabled={!editable} onClick={onPass}>Add…</button></dd></div>}
            {isStep && usedIn(selected.id).length > 0 && <div aria-label="Where this step is used"><dt>Also used in</dt><dd>{usedIn(selected.id).map(item => <ElementChip key={item.id} model={model} element={item} />)} <span>One step: an edit changes it there too.</span></dd></div>}
        </dl>
        {form ?? (editing && fieldsForm)}
    </section>;

    return <section aria-label="Scenario page" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <header style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <nav aria-label="Where you are" className="pathway-operational-breadcrumb">
                <button type="button" onClick={onBack}>All use cases</button>
                {useCase && <><span aria-hidden="true">›</span><button type="button" onClick={() => onSelect(useCase.id)}>{useCase.name}</button></>}
                <span aria-hidden="true">›</span><strong>{scenario.name}</strong>
            </nav>
            <span style={{ flex: 1 }} />
            <div className="pathway-segments" role="group" aria-label="Show as">
                <button type="button" aria-pressed={view === 'diagram'} onClick={() => setView('diagram')}>Diagram</button>
                <button type="button" aria-pressed={view === 'table'} onClick={() => setView('table')}>Table</button>
            </div>
        </header>
        {notice && <p role="status" style={muted}>{notice}</p>}
        <div style={{ display: 'flex', gap: 12, alignItems: 'stretch', flexWrap: 'wrap' }}>
            {!stepsOpen ? <aside aria-label="Steps" className="pathway-steps-rail" style={{ ...panel }}>
                <button type="button" className="pathway-steps-toggle" aria-expanded={false} aria-label="Show the steps" title="Show the steps" onClick={toggleSteps}>»</button>
                <ol aria-label="Steps in order">{stepRows.map(({ step, index }) => <li key={step.id}>
                    <button type="button" aria-pressed={selected.id === step.id} aria-label={`${index + 1}. ${step.name}`} title={step.name} onClick={() => onSelect(step.id)}>{index + 1}</button>
                </li>)}</ol>
            </aside> : <aside aria-label="Steps" style={{ ...panel, flex: '0 1 260px', display: 'flex', flexDirection: 'column' }}>
                <div style={{ padding: '16px 16px 8px', position: 'relative' }}>
                    <button type="button" className="pathway-steps-toggle" aria-expanded={true} aria-label="Hide the steps" title="Hide the steps" onClick={toggleSteps} style={{ position: 'absolute', top: 10, right: 10 }}>«</button>
                    <p style={{ ...muted, fontSize: 12, fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase' }}>{own} scenario</p>
                    <button type="button" className="pathway-operational-case-link" aria-pressed={!isStep} onClick={() => onSelect(scenario.id)} style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>{scenario.name}</button>
                    {workflow && <p style={{ ...muted, fontSize: 13, marginTop: 4 }}>In workflow: {level ? <button type="button" className="pathway-operational-case-link" onClick={() => openLevel(level, { workflow: workflow.id })}>{workflow.name}</button> : workflow.name}</p>}
                    {workflow && <dl aria-label="Workflow conditions" className="pathway-workflow-conditions">{CONDITION_FIELDS.filter(([key]) => workflow.attributes[key]).map(([key, text]) => <div key={key}><dt>{text}</dt><dd>{workflow.attributes[key]}</dd></div>)}</dl>}
                    {workflow && <button type="button" className="pathway-link-button" aria-expanded={editing === 'workflow'} disabled={!writableHere(workflow)} onClick={() => setEditing(open => open === 'workflow' ? undefined : 'workflow')}>Edit workflow…</button>}
                </div>
                <p style={{ ...muted, padding: '0 16px 6px', fontWeight: 600 }}>Steps, in order</p>
                <ol aria-label="Steps in order" style={{ listStyle: 'none', margin: 0, padding: '0 8px', display: 'flex', flexDirection: 'column', gap: 4, flex: 1 }}>
                    {stepRows.map(({ step, index, performers, counterparts: links }) => <li key={step.id}>
                        <button type="button" aria-pressed={selected.id === step.id} onClick={() => onSelect(step.id)}
                            style={{ display: 'flex', gap: 10, width: '100%', textAlign: 'left', padding: '8px', borderRadius: 8, border: 0, font: 'inherit', cursor: 'pointer', background: selected.id === step.id ? '#E6F4EE' : 'transparent' }}>
                            <span aria-hidden="true" style={{ width: 22, height: 22, flexShrink: 0, borderRadius: 11, background: selected.id === step.id ? '#0B6B52' : '#EEF2F5', color: selected.id === step.id ? 'white' : 'inherit', fontSize: 12, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{index + 1}</span>
                            <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                                <span style={{ fontSize: 14, fontWeight: 500 }}>{step.name}</span>
                                <span style={{ fontSize: 12, color: COLOR.muted }}>{performers.map(item => item.name).join(', ') || 'No performer'}{otherLevel && links.length ? ` · ${linkWord.toLowerCase()} ${links.length} ${other.toLowerCase()} ${links.length === 1 ? 'step' : 'steps'}` : ''}</span>
                            </span>
                        </button>
                    </li>)}
                    {!steps.length && <li><p style={{ ...muted, padding: 8 }}>No steps yet.</p></li>}
                </ol>
                <div style={{ padding: 16, borderTop: `1px solid ${COLOR.border}`, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button type="button" className="pathway-button pathway-button--primary" disabled={!writable} onClick={onNewStep}>New step</button>
                        <button type="button" className="pathway-button" disabled={!writable} onClick={onExistingStep}>Add an existing step…</button>
                    </div>
                    <p style={{ ...muted, fontSize: 12 }}>An existing step comes from another scenario and stays one step: edit it once, both scenarios change.</p>
                </div>
            </aside>}
            <section aria-label={view === 'diagram' ? 'Scenario diagram area' : 'Scenario table'} style={{ ...panel, flex: '1 1 360px', padding: 12, display: 'flex', flexDirection: 'column', gap: 10, minHeight: 'calc(100vh - 230px)' }}>
                {selectionBar}
                {view === 'diagram' ? diagram : <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
                    <thead><tr style={{ textAlign: 'left', color: COLOR.muted }}>
                        <th scope="col" style={{ padding: 8 }}>#</th><th scope="col" style={{ padding: 8 }}>{own} step</th><th scope="col" style={{ padding: 8 }}>Performed by</th>
                        {otherLevel && <th scope="col" style={{ padding: 8 }}>{linkWord} {other.toLowerCase()} step</th>}
                    </tr></thead>
                    <tbody>{stepRows.map(({ step, index, performers, counterparts: links }) => <tr key={step.id} style={{ borderTop: `1px solid ${COLOR.border}`, verticalAlign: 'top', background: selected.id === step.id ? '#E6F4EE' : undefined }}>
                        <td style={{ padding: 8 }}>{index + 1}</td>
                        <td style={{ padding: 8 }}><button type="button" className="pathway-button" onClick={() => onSelect(step.id)}>{step.name}</button></td>
                        <td style={{ padding: 8 }}>{performers.map(item => item.name).join(', ') || '—'}</td>
                        {otherLevel && <td style={{ padding: 8 }}>{links.length ? <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{links.map(item =>
                            <ElementChip key={item.id} model={model} element={item} onClick={() => onOpenWork(item.id)} />)}</span> : '—'}</td>}
                    </tr>)}</tbody>
                </table>}
            </section>
        </div>
    </section>;
}
