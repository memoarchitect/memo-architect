import { useMemo, useState } from 'react';
import type { FunctionalStepInput, MemoModelDTO } from '@engine/browser';
import { AddTile } from '../components/ui/PageTiles';
import { SearchField } from '../components/ui/Controls';
import { Rail } from '../components/ui/Rail';
import { Shelf } from '../components/ui/Shelf';
import { toneOf } from '../components/ui/Cards';
import { passableItems } from '../lib/function-map';
import type { UseCaseGroup } from '../lib/operational-steps';
import { stepsOf } from '../lib/scenario-steps';
import { FlowArtwork, UseCaseArtwork } from './OperationalArtwork';
import { FunctionPicker } from './FunctionPicker';
import './explore-landing.css';
import '../components/ui/cards.css';
import './operational-pages.css';
import './functional-map.css';

type Element = MemoModelDTO['elements'][string];

const PER_ROW = 4.25;
const many = (count: number, one: string) => `${count} ${count === 1 ? one : `${one}s`}`;

export interface NewFlow { name: string; functionId: string; useCaseId?: string }

interface Shared {
    model: MemoModelDTO;
    flows: readonly Element[];
    functions: readonly Element[];
    where: (id: string) => string;
    /** The use cases each flow supports. */
    supports: ReadonlyMap<string, readonly Element[]>;
    writable: boolean;
    onOpen: (flowId: string | undefined) => void;
    onOpenUseCase?: (id: string) => void;
}

// Every flow of the system: a row per capability, as the use cases stand on the Operational page, so a flow is found
// where the work it supports is.
export function FunctionalFlowsHome({ model, flows, functions, where, supports, groups, writable, hasTree, onChooseTree, onOpen, onCreate }: Shared & { groups: readonly UseCaseGroup[]; hasTree: boolean; onChooseTree: () => void; onCreate: (flow: NewFlow) => void }) {
    const [query, setQuery] = useState('');
    const [starting, setStarting] = useState<{ useCase?: Element }>();
    const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
    const steps = useMemo(() => new Map(flows.map(flow => [flow.id, stepsOf(model, flow.id).steps])), [model, flows]);
    const words = query.trim().toLowerCase();
    const text = (flow: Element) => [flow.name, ...(supports.get(flow.id) ?? []).map(item => item.name), ...steps.get(flow.id)!.map(item => item.functionId ? model.elements[item.functionId]?.name : item.step.name)].join(' ').toLowerCase();
    const kept = flows.filter(flow => !words || text(flow).includes(words));
    const placed = new Set<string>();
    const rows = groups.map((group, index) => ({ id: group.id, title: group.title, index, flows: kept.filter(flow => !placed.has(flow.id) && group.cases.some(item => supports.get(flow.id)?.includes(item.useCase)) && !!placed.add(flow.id)) })).filter(row => row.flows.length);
    const loose = kept.filter(flow => !placed.has(flow.id));
    if (loose.length) rows.push({ id: 'no-use-case', title: rows.length ? 'For no use case yet' : 'Flows', index: groups.length, flows: loose });
    const without = groups.flatMap((group, index) => group.cases.filter(item => item.steps && !flows.some(flow => supports.get(flow.id)?.includes(item.useCase))).map(item => ({ ...item, index })))
        .filter((item, index, all) => all.findIndex(other => other.useCase.id === item.useCase.id) === index)
        .filter(item => !words || item.useCase.name.toLowerCase().includes(words));
    const shelf = (id: string) => ({ open: !folded.has(id), onToggle: () => setFolded(previous => { const next = new Set(previous); if (!next.delete(id)) next.add(id); return next; }) });
    return <div className="el-page op-page fm-page">
        <header className="op-hero">
            <div><h1>Functional flows</h1><p>The order functions run in to support a use case, and what passes between them.</p></div>
            <span className="op-hero-art ui-tone-2"><FlowArtwork steps={8} variant={1} /></span>
        </header>
        <div className="op-tools">
            <SearchField value={query} onChange={setQuery} placeholder="Find a flow, use case or function" />
            <span className="op-quiet">{many(flows.length, 'flow')}</span>
            {writable && <button type="button" className="op-link" onClick={() => setStarting({})}>+ Add a flow</button>}
        </div>
        {!hasTree && <p className="op-note">Adding a flow needs a function tree. <button type="button" className="op-link" onClick={onChooseTree}>Give the system its tree</button></p>}
        {starting && <StartFlow key={starting.useCase?.id ?? 'new'} useCase={starting.useCase} functions={functions} where={where} onCancel={() => setStarting(undefined)} onCreate={flow => { setStarting(undefined); onCreate(flow); }} />}
        {rows.map(row => <Shelf key={row.id} title={row.title} note={many(row.flows.length, 'flow')} {...shelf(row.id)}>
            <Rail label={row.title} per={PER_ROW}>{row.flows.map(flow => <FlowCard key={flow.id} flow={flow} tone={row.index} count={steps.get(flow.id)!.length} supports={supports.get(flow.id)} onOpen={() => onOpen(flow.id)} />)}</Rail>
        </Shelf>)}
        {!!without.length && <Shelf title="Use cases without a flow" note={String(without.length)} {...shelf('without')}>
            <Rail label="Use cases without a flow" per={PER_ROW}>{without.map(({ useCase, index }) => <button key={useCase.id} type="button" className="el-system op-card" disabled={!writable} onClick={() => { setStarting({ useCase }); document.querySelector('.fm-page')?.scrollIntoView(); }}>
                <span className={`el-cover ui-tone-${toneOf(index)}`}><UseCaseArtwork variant={index} people={1} /></span><strong>{useCase.name}</strong><small>Start its flow</small></button>)}</Rail>
        </Shelf>}
        {!flows.length && !without.length && !words && <Shelf title="Flows" open onToggle={() => {}}><Rail label="Flows" per={PER_ROW}>{writable ? <AddTile label="Add a flow" onAdd={() => setStarting({})} /> : <p>No flow yet.</p>}</Rail></Shelf>}
        {!!words && !rows.length && !without.length && <p className="op-note">No flow matches. <button type="button" className="op-link" onClick={() => setQuery('')}>Show all</button></p>}
    </div>;
}

function FlowCard({ flow, tone, count, supports, onOpen }: { flow: Element; tone: number; count: number; supports?: readonly Element[]; onOpen: () => void }) {
    return <button type="button" className="el-system op-card" onClick={onOpen}>
        <span className={`el-cover ui-tone-${toneOf(tone)}`}><FlowArtwork steps={count} variant={tone} /></span>
        <strong>{flow.name}</strong><small>{many(count, 'function')}</small>{!!supports?.length && <small>For {supports[0].name}{supports.length > 1 ? ` +${supports.length - 1}` : ''}</small>}
    </button>;
}

function StartFlow({ useCase, functions, where, onCreate, onCancel }: { useCase?: Element; functions: readonly Element[]; where: (id: string) => string; onCreate: (flow: NewFlow) => void; onCancel: () => void }) {
    const [name, setName] = useState(useCase?.name ?? '');
    return <section className="op-step-editor" aria-label="New flow">
        <input autoFocus aria-label="Flow name" placeholder="Name the flow" value={name} onChange={event => setName(event.target.value)} />
        <FunctionPicker label="Which function comes first?" functions={functions} where={where} disabled={!name.trim()} onPick={functionId => onCreate({ name: name.trim(), functionId, useCaseId: useCase?.id })} />
        <button type="button" className="op-link" onClick={onCancel}>Cancel</button>
        <p>{useCase ? `It will support ${useCase.name}. ` : ''}Name it, then pick its first function. The flow opens so you can add the rest.</p>
    </section>;
}

// One flow, left to right. A change to the order, the functions or what passes is saved as it is made.
export function FunctionalFlowPage({ model, flow, functions, where, supports, toneFor, siblings, writable, onOpen, onOpenUseCase, onOpenFunction, onSave, onTable, onDiagram }: Shared & {
    flow: Element; toneFor: (functionId: string) => number; siblings: readonly Element[];
    onSave: (steps: FunctionalStepInput[]) => void; onOpenFunction: (id: string) => void; onTable: () => void; onDiagram: () => void;
}) {
    const [at, setAt] = useState<number>();
    const [newItem, setNewItem] = useState<string>();
    const sequence = useMemo(() => stepsOf(model, flow.id), [model, flow.id]);
    const items = useMemo(() => passableItems(model), [model]);
    const steps = sequence.steps;
    // The writer replaces the whole sequence, so a flow it cannot state in full is only shown here.
    const plain = !sequence.branching && steps.every(step => step.functionId && (!step.passes || step.passes.itemId));
    const editable = writable && plain;
    const inputs = (): FunctionalStepInput[] => steps.map(item => ({ stepId: item.step.id, functionId: item.functionId!, ...(item.passes?.itemId ? { passes: { itemId: item.passes.itemId } } : {}) }));
    const nameOf = (index: number) => (steps[index].functionId && model.elements[steps[index].functionId!]?.name) || steps[index].step.name;
    const passed = (index: number) => { const passes = steps[index].passes; return passes ? (passes.itemId ? model.elements[passes.itemId]?.name : undefined) ?? passes.item ?? 'Something' : undefined; };
    // What passes belongs to two steps in a row, so it goes when a change parts them.
    const save = (next: FunctionalStepInput[]) => { const before = steps.map(item => item.step.id);
        onSave(next.map((step, index) => { const old = before.indexOf(step.stepId ?? ''); const kept = old < 0 || next[index + 1]?.stepId === before[old + 1]; return step.passes && !kept ? { ...step, passes: undefined } : step; })); };
    const move = (by: number) => { const next = inputs(); [next[at!], next[at! + by]] = [next[at! + by], next[at!]]; setAt(at! + by); save(next); };
    const pass = (passes: FunctionalStepInput['passes']) => { const next = inputs(); next[at!] = { ...next[at!], passes }; setNewItem(undefined); onSave(next); };
    const chosen = at !== undefined ? steps[at] : undefined;
    const cases = supports.get(flow.id) ?? [];
    const place = siblings.findIndex(item => item.id === flow.id);
    return <div className="el-page op-page fm-page">
        <button type="button" className="op-link" onClick={() => onOpen(undefined)}>← Functional flows</button>
        <header className="op-hero">
            <div><h1>{flow.name}</h1><p>{cases.length ? <>Supports {cases.map((item, index) => <span key={item.id}>{index > 0 && ', '}{onOpenUseCase ? <button type="button" className="op-link fm-inline" onClick={() => onOpenUseCase(item.id)}>{item.name}</button> : item.name}</span>)}</> : 'Supports no use case yet. Link it from the use case’s page.'}</p></div>
            <span className="op-hero-art ui-tone-2"><FlowArtwork steps={steps.length} variant={1} /></span>
        </header>
        <div className="op-tools"><span className="op-quiet">{many(steps.length, 'function')}</span><button type="button" className="op-link op-push" onClick={onTable}>Open as a table</button><button type="button" className="op-link" onClick={onDiagram}>Open as a diagram</button></div>
        {!plain && <p className="op-note">{sequence.branching ? 'This flow branches or repeats, so it is changed in its diagram. The functions are shown in the order found.' : 'Part of this flow is written in a way this page cannot change. Use its diagram.'}</p>}
        {chosen && at !== undefined && <section className="op-step-editor" aria-label="Selected function">
            <strong>{nameOf(at)}</strong>
            {editable && <><button type="button" className="op-link" disabled={!at} onClick={() => move(-1)}>← Earlier</button>
                <button type="button" className="op-link" disabled={at === steps.length - 1} onClick={() => move(1)}>Later →</button>
                <button type="button" className="op-link" disabled={steps.length === 1} title={steps.length === 1 ? 'A flow has at least one function' : undefined} onClick={() => { const next = inputs(); next.splice(at, 1); setAt(undefined); save(next); }}>Remove</button></>}
            {chosen.functionId && <button type="button" className="op-link" onClick={() => onOpenFunction(chosen.functionId!)}>Show in the tree</button>}
            {editable && at < steps.length - 1 && <label className="fm-passes">What passes to {nameOf(at + 1)}?{' '}
                <select className="op-select" aria-label="What passes to the next function" value={newItem !== undefined ? '+' : chosen.passes?.itemId ?? ''} onChange={event => event.target.value === '+' ? setNewItem('') : pass(event.target.value ? { itemId: event.target.value } : undefined)}>
                    <option value="">Nothing, only the order</option>{items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}<option value="+">Something new…</option></select></label>}
            {newItem !== undefined && <form className="fm-new" onSubmit={event => { event.preventDefault(); if (newItem.trim()) pass({ newItem: newItem.trim() }); }}>
                <input autoFocus aria-label="Name what passes" placeholder="Name what passes" value={newItem} onChange={event => setNewItem(event.target.value)} /><button className="op-link" disabled={!newItem.trim()}>Add</button></form>}
        </section>}
        <section className="fm-flow" aria-label="Functions in order">
            {steps.map((item, index) => <div key={item.step.id} className="fm-flow-part">
                <button type="button" className={`fm-station ui-tone-${toneOf(item.functionId ? toneFor(item.functionId) : 0)}`} aria-label={nameOf(index)} aria-pressed={at === index} onClick={() => { setAt(at === index ? undefined : index); setNewItem(undefined); }}>
                    <i aria-hidden="true" /><span>{nameOf(index)}</span>{item.functionId && where(item.functionId) && <small>{where(item.functionId)}</small>}</button>
                {index < steps.length - 1 && <div className="fm-arrow">{passed(index) ?? '\u00a0'}<svg viewBox="0 0 100 10" width="112" aria-hidden="true"><path d="M2 5H92M86 1l8 4-8 4" stroke="#64748b" strokeWidth="1.8" fill="none" /></svg></div>}
            </div>)}
            {editable && <div className="fm-next"><FunctionPicker label="Next function" functions={functions} where={where} onPick={functionId => { setAt(undefined); onSave([...inputs(), { functionId }]); }} /></div>}
        </section>
        {siblings.length > 1 && place >= 0 && <p className="op-tools"><button type="button" className="op-link" onClick={() => onOpen(siblings[(place + siblings.length - 1) % siblings.length].id)}>← Previous</button><span>{place + 1} of {siblings.length}</span><button type="button" className="op-link" onClick={() => onOpen(siblings[(place + 1) % siblings.length].id)}>Next →</button></p>}
    </div>;
}
