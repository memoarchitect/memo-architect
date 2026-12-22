import { useEffect, useMemo, useState } from 'react';
import { functionalFlowSteps, type MemoModelDTO } from '@engine/browser';
import { toneOf } from '../components/ui/Cards';
import type { StepLinks } from '../lib/operational-steps';
import { scenarioSteps } from '../lib/scenario-steps';
import { StepFacts, StepFields, type StepFieldsProps } from '../components/StepFacts';
import { PersonArtwork } from './OperationalArtwork';
import '../components/ui/cards.css';
import './operational-pages.css';

type Element = MemoModelDTO['elements'][string];

const COLUMN = 246, ROW = 113, STEP_WIDTH = 170, STEP_HEIGHT = 80, INSET = 18, TOP = 16;
/** The row for steps nobody is named for. */
const NOBODY = '';

export interface UseCaseLanesProps {
    model: MemoModelDTO;
    scenarios: readonly Element[];
    /** The path shown and the step chosen; the page keeps them while a form is open over it. */
    pathId?: string;
    stepId?: string;
    onPath: (id: string) => void;
    onStep: (id: string | undefined) => void;
    links: StepLinks;
    /** The use case's actors: each has a row before it does a step. */
    actors: readonly Element[];
    /** Who a step can be given to. */
    candidates: readonly Element[];
    /** The system can be marked as helping at this level. */
    systemHelps: boolean;
    writable: boolean;
    busy: boolean;
    onStart: () => void;
    onAddPath: () => void;
    onOpenPath: (scenarioId: string) => void;
    onAddStep: (scenarioId: string, name: string, personId?: string) => void;
    onRename: (step: Element, name: string) => void;
    onPerson: (step: Element, personId: string) => void;
    onHelp: (step: Element, helps: boolean) => void;
    onMove: (scenarioId: string, stepIds: string[]) => void;
    onRemove: (scenarioId: string, step: Element, remaining: string[]) => void;
    onLinkFunction: (step: Element) => void;
    onOpenFunction?: (id: string) => void;
    /** Writes a step's time, difficulty and what it uses. */
    fields: Pick<StepFieldsProps, 'onEffort' | 'onUse' | 'onNewResource' | 'onStopUsing'>;
}

// One path of a use case: a row per person, its steps left to right, and an arrow to each next step. The system has no
// row, because this layer says what people do; a step says whether the system helps with it and by which function.
export function UseCaseLanes(props: UseCaseLanesProps) {
    const { model, scenarios, links, actors, candidates, writable, busy, systemHelps } = props;
    const path = scenarios.find(item => item.id === props.pathId) ?? scenarios[0];
    const [extra, setExtra] = useState<string[]>([]);
    const [adding, setAdding] = useState<string>();
    const [draft, setDraft] = useState('');
    const flow = useMemo(() => path ? functionalFlowSteps(model, path.id) : undefined, [model, path]);
    const { steps, shared }: { steps: Element[]; shared: Element[] } = path ? scenarioSteps(model, path.id) : { steps: [], shared: [] };
    useEffect(() => { setAdding(undefined); setDraft(''); }, [path?.id]);
    if (!path) return <div className="op-empty">
        <p>Nobody has described how this is done yet.</p>
        <button type="button" className="el-primary" disabled={!writable || busy} onClick={props.onStart}>Describe the normal path</button>
    </div>;
    // Steps written in another workflow are read here and changed there: several paths perform them.
    const editable = writable && !shared.length;
    const doer = new Map(steps.map(step => [step.id, links.people(step.id)]));
    const people = new Map<string, Element>();
    for (const item of [...actors, ...steps.flatMap(step => doer.get(step.id)!), ...extra.flatMap(id => model.elements[id] ?? [])]) people.set(item.id, item);
    const loose = steps.some(step => !doer.get(step.id)!.length);
    const rows: { id: string; name: string }[] = [...people.values(), ...(loose || !people.size ? [{ id: NOBODY, name: 'Nobody yet' }] : [])];
    const rowOf = (step: Element) => rows.findIndex(row => row.id === (doer.get(step.id)![0]?.id ?? NOBODY));
    const left = (column: number) => INSET + column * COLUMN;
    const top = (step: Element) => rowOf(step) * ROW + TOP;
    const width = left(steps.length) + 210;
    const selected = steps.find(step => step.id === props.stepId);
    // A step of this path's own can be changed in itself even where the order cannot.
    const own = writable && !!selected && !shared.includes(selected);
    const at = selected ? steps.indexOf(selected) : -1;
    const answers = (stepId: string) => [...links.functions(stepId), ...links.flows(stepId)];
    const helpers = selected ? answers(selected.id) : [];
    const helped = !!selected && links.helped(selected.id);
    const move = (by: number) => { const ids = steps.map(step => step.id); [ids[at], ids[at + by]] = [ids[at + by], ids[at]]; props.onMove(path.id, ids); };
    const rename = (name: string) => { if (selected && name.trim() && name.trim() !== links.title(selected)) props.onRename(selected, name.trim()); };
    const absent = candidates.filter(item => !people.has(item.id));
    return <section aria-label="How it is done" className="op-lanes-section">
        <div className="op-tools" role="group" aria-label="Paths">
            {scenarios.map(item => <button key={item.id} type="button" className="op-pill" aria-pressed={item.id === path.id} onClick={() => { props.onPath(item.id); props.onStep(undefined); }}>{item.name}</button>)}
            {writable && <button type="button" className="op-link" disabled={busy} onClick={props.onAddPath}>+ Another path</button>}
            <button type="button" className="op-link op-push" onClick={() => props.onOpenPath(path.id)}>Open as a diagram</button>
        </div>
        {flow!.branching ? <div className="op-empty">
            <p>This path branches, so its steps do not run in one line. Its diagram shows the branches.</p>
            <button type="button" className="el-primary" onClick={() => props.onOpenPath(path.id)}>Open the diagram</button>
        </div> : <>
            {shared.length > 0 && <p className="op-quiet">{shared.length === steps.length ? 'These steps are' : `${shared.length} of these steps are`} shared with other workflows. Change them where they are written.</p>}
            {selected && <div className="op-step-editor" role="group" aria-label={`Step ${links.title(selected)}`}>
                <input key={selected.id + selected.name} aria-label="Step name" defaultValue={links.title(selected)} disabled={!own || busy}
                    onBlur={event => rename(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
                <select className="op-select" aria-label="Who does it" value={doer.get(selected.id)![0]?.id ?? NOBODY} disabled={!own || busy} onChange={event => props.onPerson(selected, event.target.value)}>
                    <option value={NOBODY}>Nobody yet</option>
                    {[...new Map([...doer.get(selected.id)!, ...candidates].map(item => [item.id, item])).values()].map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
                {systemHelps && <button type="button" className="op-pill" aria-pressed={helped} disabled={!own || busy} onClick={() => props.onHelp(selected, !helped)}>The system helps</button>}
                <button type="button" className="op-link" disabled={!editable || busy || at === 0} onClick={() => move(-1)}>← Earlier</button>
                <button type="button" className="op-link" disabled={!editable || busy || at === steps.length - 1} onClick={() => move(1)}>Later →</button>
                <button type="button" className="op-link" disabled={!editable || busy} onClick={() => props.onRemove(path.id, selected, steps.filter(step => step !== selected).map(step => step.id))}>Remove</button>
                {(selected.attributes.taskGoal || selected.doc) && <p>{selected.attributes.taskGoal || selected.doc}</p>}
                <StepFields {...props.fields} model={model} step={selected} links={links} disabled={!own || busy} />
                {systemHelps && helped && <p>{helpers.length ? <>Helped by {helpers.map((item, index) => <span key={item.id}>{index > 0 && ', '}{props.onOpenFunction
                    ? <button type="button" className="op-link" onClick={() => props.onOpenFunction!(item.id)}>{item.name}</button> : item.name}</span>)}. </> : 'No function does this yet. '}
                    <button type="button" className="op-link" disabled={!own || busy} onClick={() => props.onLinkFunction(selected)}>Link a function…</button></p>}
            </div>}
            <div className="op-lanes" tabIndex={0} role="group" aria-label={`${path.name}, one row per person`}>
                <div className="op-lanes-inner" style={{ width: `calc(var(--op-who) + ${width}px)`, height: rows.length * ROW }}>
                    {rows.map((row, index) => <div key={row.id || 'nobody'} className="op-lane"><div className="op-who">
                        {row.id ? <span className={`op-who-art ui-tone-${toneOf(index)}`}><PersonArtwork small /></span> : null}<span>{row.name}</span></div></div>)}
                    <div className="op-track">
                        <svg className="op-wires" width={width} height={rows.length * ROW} aria-hidden="true">{steps.slice(1).map((step, index) => {
                            const x1 = left(index) + STEP_WIDTH, y1 = top(steps[index]) + STEP_HEIGHT / 2, x2 = left(index + 1) - 3, y2 = top(step) + STEP_HEIGHT / 2;
                            return <g key={step.id}><path d={`M${x1} ${y1}H${(x1 + x2) / 2}V${y2}H${x2}`} fill="none" strokeWidth="2" /><path d={`M${x2 - 7} ${y2 - 5}l8 5-8 5`} className="op-wire-head" /></g>;
                        })}</svg>
                        {!shared.length && flow!.steps.map((item, index) => item.passes?.item && steps[index + 1] ? <span key={`${item.step.id}:passes`} className="op-passes"
                            style={{ left: left(index) + STEP_WIDTH - 4, top: (top(steps[index]) + top(steps[index + 1])) / 2 + (top(steps[index]) === top(steps[index + 1]) ? 46 : 28) }}>{item.passes.item}</span> : null)}
                        <ol>{steps.map((step, index) => {
                            const also = doer.get(step.id)!.slice(1);
                            return <li key={step.id}><button type="button" className="op-step" style={{ left: left(index), top: top(step) }} aria-pressed={step.id === selected?.id} title={links.title(step)}
                                onClick={() => props.onStep(step.id === selected?.id ? undefined : step.id)}><span>{links.title(step)}</span>
                                {also.length > 0 && <small className="op-quiet">with {also.map(item => item.name).join(', ')}</small>}
                                {systemHelps && links.helped(step.id) && (answers(step.id).length ? <small>System helps</small> : <small className="op-warn">Helped, no function</small>)}
                            </button></li>;
                        })}</ol>
                        {editable && rows.map((row, index) => adding === row.id
                            ? <form key={row.id || 'nobody'} className="op-new-step" style={{ left: left(steps.length), top: index * ROW + TOP }} onSubmit={event => {
                                event.preventDefault(); if (!draft.trim()) return; props.onAddStep(path.id, draft.trim(), row.id || undefined); setAdding(undefined); setDraft('');
                            }}><input autoFocus aria-label={`Next step for ${row.name}`} placeholder="Next step" value={draft} onChange={event => setDraft(event.target.value)}
                                onKeyDown={event => { if (event.key === 'Escape') setAdding(undefined); }} /><button type="submit" className="op-link" disabled={!draft.trim()}>Add</button></form>
                            : <button key={row.id || 'nobody'} type="button" className="op-plus" style={{ left: left(steps.length), top: index * ROW + TOP + 18 }} disabled={busy}
                                aria-label={row.id ? `Add the next step for ${row.name}` : 'Add the next step'} onClick={() => { setAdding(row.id); setDraft(''); }}>+</button>)}
                    </div>
                </div>
            </div>
            {editable && absent.length > 0 && <div className="op-tools"><select className="op-select" aria-label="Add a row for someone" value="" onChange={event => setExtra(previous => [...previous, event.target.value])}>
                <option value="">+ Add a row for…</option>{absent.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>}
        </>}
    </section>;
}
