import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { MemoModelDTO } from '@engine/browser';
import { AddTile } from '../components/ui/PageTiles';
import { Rail } from '../components/ui/Rail';
import { Shelf } from '../components/ui/Shelf';
import { toneOf } from '../components/ui/Cards';
import type { FunctionMap, FunctionTraces, TraceGroup } from '../lib/function-map';
import { FunctionPicker } from './FunctionPicker';
import { SystemArtwork } from './SystemArtwork';
import './explore-landing.css';
import '../components/ui/cards.css';
import './operational-pages.css';
import './functional-map.css';

type Element = MemoModelDTO['elements'][string];
type Show = 'all' | 'no-flow' | 'unallocated' | 'no-requirement' | 'untested';

const PER_ROW = 4.25;
const many = (count: number, one: string) => `${count} ${count === 1 ? one : `${one}s`}`;

export interface FunctionTreePageProps {
    model: MemoModelDTO;
    systemName: string;
    root: Element;
    functions: readonly Element[];
    map: FunctionMap;
    /** The tree, or the same functions as a table of what traces to them. */
    mode: 'tree' | 'traces';
    allocations: ReadonlyMap<string, readonly string[]>;
    traces: (id: string) => FunctionTraces;
    inFlows: ReadonlySet<string>;
    /** Steps the system helps with that no function does yet. */
    waiting: readonly { step: Element; title: string; doer?: string }[];
    selectedId?: string;
    writable: boolean;
    onSelect: (id: string | undefined) => void;
    onAdd: (name: string, parentId: string) => void;
    onLinkStep: (stepId: string, functionId: string) => void;
    onAddForStep: (stepId: string, name: string, parentId: string) => void;
    /** What is known about the chosen function, beside the tree. */
    panel?: ReactNode;
}

// The function tree: the main functions as a row of pictures, and the one chosen drawn from the top down. Five hundred
// functions read the same way as five, because only one main function is drawn at a time.
export function FunctionTreePage(props: FunctionTreePageProps) {
    const { model, systemName, root, functions, map, mode, allocations, traces, inFlows, waiting, selectedId, writable, onSelect } = props;
    const [areaId, setAreaId] = useState<string>();
    const [show, setShow] = useState<Show>('all');
    const [adding, setAdding] = useState<string>();
    const [stepId, setStepId] = useState<string>();
    const [folded, setFolded] = useState(false);
    useEffect(() => { const area = selectedId && map.areaOf(selectedId); if (area) setAreaId(area); }, [selectedId, map]);
    useEffect(() => { setShow('all'); setAdding(undefined); }, [mode]);
    const area = map.areas.find(item => item.id === areaId) ?? map.areas[0];
    // A small tree is drawn whole; a large one shows the main function chosen.
    const drawn = map.whole ?? area;
    const isLeaf = (id: string) => !map.children(id).length;
    const tests: Record<Show, (id: string) => boolean> = {
        all: () => true,
        'no-flow': id => isLeaf(id) && !inFlows.has(id),
        unallocated: id => isLeaf(id) && !allocations.get(id)?.length,
        'no-requirement': id => isLeaf(id) && !traces(id).requirement.length,
        untested: id => traces(id).untested.length > 0,
    };
    const labels: [Show, string][] = mode === 'tree' ? [['all', 'All'], ['no-flow', 'Not in a flow'], ['unallocated', 'Not allocated']]
        : [['all', 'All'], ['no-requirement', 'No requirement'], ['untested', 'Requirement without a test']];
    const counts = useMemo(() => new Map(labels.map(([id]) => [id, functions.filter(fn => tests[id](fn.id)).length])), [functions, map, mode, allocations, traces, inFlows]);
    const kept = tests[show];
    const where = (id: string) => map.trail(id) || (id === root.id ? 'The top function' : 'Main function');
    const step = waiting.find(item => item.step.id === stepId);
    const target = drawn ?? root;
    return <div className="el-page op-page fm-page">
        <header className="op-hero">
            <div><h1>Function tree</h1>
                <p>What {systemName} must do, broken into parts. {!map.whole && map.areas[0]?.id !== root.id && <>It all serves <button type="button" className="op-link fm-inline" onClick={() => onSelect(root.id)}>{root.name}</button>. </>}The order functions run in is on Functional flows.</p></div>
            <span className="op-hero-art ui-tone-1"><SystemArtwork compact variant={1} /></span>
        </header>
        <div className="op-tools">
            <FunctionPicker label="Find a function" functions={functions} where={where} onPick={onSelect} />
            <span role="group" aria-label="Show functions">{labels.map(([id, label]) =>
                <button key={id} type="button" className="op-pill" aria-pressed={show === id} onClick={() => setShow(id)}>{label} <small>{counts.get(id)}</small></button>)}</span>
        </div>
        {mode === 'tree' && !!waiting.length && <section className="fm-waiting" aria-label="Steps waiting for a function">
            <h2>{many(waiting.length, 'step')} waiting for a function</h2>
            <p className="op-note">{systemName} helps with {waiting.length === 1 ? 'this step' : 'these steps'}, but no function says how.</p>
            <div className="fm-waiting-row">{waiting.map(item => <button key={item.step.id} type="button" className="fm-box" aria-pressed={item === step} onClick={() => setStepId(item === step ? undefined : item.step.id)}>
                {item.title}<small>{item.doer ?? 'Nobody yet'}</small></button>)}</div>
            {step && <div className="op-step-editor fm-waiting-form"><strong>Which function does “{step.title}”?</strong>
                <FunctionPicker label="Find a function" functions={functions} where={where} disabled={!writable} onPick={id => props.onLinkStep(step.step.id, id)} />
                <button type="button" className="op-link" disabled={!writable} onClick={() => props.onAddForStep(step.step.id, step.title, target.id)}>+ Add it as a new function in {target.name}</button></div>}
        </section>}
        <Shelf title="Main functions" note={many(map.areas.length, 'function')} open={!folded} onToggle={() => setFolded(value => !value)}>
            <Rail label="Main functions" per={PER_ROW}>
                {map.areas.map((item, index) => {
                    const inside = map.within(item.id); const parts = inside.length - 1;
                    const matching = show === 'all' ? 0 : inside.filter(row => kept(row.element.id)).length;
                    return <button key={item.id} type="button" className="el-system op-card" aria-pressed={map.whole ? !!selectedId && map.areaOf(selectedId) === item.id : item.id === area?.id}
                        onClick={() => { setAreaId(item.id); setAdding(undefined); if (map.whole) onSelect(item.id); else if (selectedId) onSelect(undefined); }}>
                        <span className={`el-cover ui-tone-${toneOf(index)}`}><SystemArtwork compact variant={index} /></span>
                        <strong>{item.name}</strong><small>{parts ? many(parts, 'part') : 'No parts yet'}</small>
                        {show !== 'all' && <small className={matching ? 'op-warn' : ''}>{matching ? `${matching} to look at` : 'None here'}</small>}
                    </button>;
                })}
                {writable && (adding === 'main'
                    ? <NewFunction label="New main function" onSave={name => props.onAdd(name, root.id)} onDone={() => setAdding(undefined)} />
                    : <AddTile label="Add a main function" onAdd={() => setAdding('main')} />)}
            </Rail>
        </Shelf>
        <div className={props.panel ? 'fm-with-panel' : undefined}>
            {drawn && (mode === 'tree' ? <AreaTree key={drawn.id} {...props} area={drawn} kept={show === 'all' ? undefined : kept} adding={adding} setAdding={setAdding} />
                : <TraceTable {...props} area={drawn} kept={kept} />)}
            {props.panel}
        </div>
    </div>;
}

function NewFunction({ label, onSave, onDone }: { label: string; onSave: (name: string) => void; onDone: () => void }) {
    const [name, setName] = useState('');
    return <form className="fm-new" onSubmit={event => { event.preventDefault(); if (name.trim()) { onSave(name.trim()); onDone(); } }}>
        <input autoFocus aria-label={label} placeholder={label} value={name} onChange={event => setName(event.target.value)} onKeyDown={event => { if (event.key === 'Escape') onDone(); }} />
        <span><button className="op-link" disabled={!name.trim()}>Add</button> <button type="button" className="op-link" onClick={onDone}>Cancel</button></span>
    </form>;
}

function AreaTree({ model, area, map, allocations, traces, selectedId, writable, onSelect, onAdd, kept, adding, setAdding }: FunctionTreePageProps & {
    area: Element; kept?: (id: string) => boolean; adding?: string; setAdding: (id: string | undefined) => void;
}) {
    const box = (fn: Element, top = false) => {
        const parts = map.children(fn.id).length; const own = traces(fn.id);
        const linked = own.requirement.length + own.risk.length + own.test.length;
        const targets = (allocations.get(fn.id) ?? []).map(id => model.elements[id]?.name ?? id);
        return <button type="button" className={`fm-box${top ? ' fm-box--top' : ''}${kept && !kept(fn.id) ? ' fm-box--dim' : ''}`} aria-label={fn.name} aria-pressed={selectedId === fn.id} onClick={() => onSelect(selectedId === fn.id ? undefined : fn.id)}>
            {fn.name}
            {targets.length ? <small>{targets[0]}{targets.length > 1 ? ` +${targets.length - 1}` : ''}</small> : !parts && <small className="op-warn">Not allocated</small>}
            {!!linked && <small>{many(linked, 'trace')}</small>}
        </button>;
    };
    const add = (parent: Element, label: string) => writable && (adding === parent.id
        ? <NewFunction label={`New part of ${parent.name}`} onSave={name => onAdd(name, parent.id)} onDone={() => setAdding(undefined)} />
        : <button type="button" className="op-link" aria-label={`Add a part to ${parent.name}`} onClick={() => setAdding(parent.id)}>+ {label}</button>);
    const below = (fn: Element): ReactNode => { const parts = map.children(fn.id); return <div className="fm-kids">
        {parts.map(part => <div key={part.id}>{box(part)}{(!!map.children(part.id).length || selectedId === part.id) && below(part)}</div>)}{add(fn, 'Part')}</div>; };
    const columns = map.children(area.id);
    return <section className="fm-area" aria-label={`${area.name} and its parts`}>
        <h2>{area.name}</h2>
        <div className="fm-diagram"><div className="fm-diagram-inner">
            {box(area, true)}
            {(!!columns.length || writable) && <><div className="fm-stem" aria-hidden="true" />
                <div className="fm-columns">
                    {columns.map(fn => <div key={fn.id} className="fm-column">{box(fn)}{below(fn)}</div>)}
                    {writable && <div className="fm-column">{add(area, 'Function')}</div>}
                </div></>}
        </div></div>
    </section>;
}

const GROUP_LABELS: Record<TraceGroup, string> = { requirement: 'Requirements', risk: 'Risks and controls', test: 'Tests' };

function TraceTable({ area, map, traces, kept, selectedId, onSelect }: FunctionTreePageProps & { area: Element; kept: (id: string) => boolean }) {
    const rows = map.within(area.id).filter(row => kept(row.element.id));
    const cell = (found: FunctionTraces, group: TraceGroup, leaf: boolean) => {
        const own = found[group]; const placed = found.placed[group];
        return <td key={group}>
            {own.slice(0, 2).map(trace => <div key={trace.element.id}>{trace.element.name}</div>)}
            {own.length > 2 && <small>+{own.length - 2} more</small>}
            {!own.length && <small className={group === 'requirement' && leaf ? 'op-warn' : 'op-quiet'}>None</small>}
            {!!placed.length && <small className="op-quiet">{placed.length} on what it is allocated to</small>}
            {group === 'test' && !!found.untested.length && <small className="op-warn">{many(found.untested.length, 'requirement')} without a test</small>}
        </td>;
    };
    return <section className="fm-area" aria-label={`Traces of ${area.name}`}>
        <h2>{area.name}</h2>
        {rows.length ? <div className="fm-table"><table>
            <thead><tr><th scope="col">Function</th>{(['requirement', 'risk', 'test'] as const).map(group => <th key={group} scope="col">{GROUP_LABELS[group]}</th>)}</tr></thead>
            <tbody>{rows.map(({ element, depth }) => { const found = traces(element.id); const leaf = !map.children(element.id).length;
                return <tr key={element.id} className={selectedId === element.id ? 'fm-row--on' : undefined}>
                    <th scope="row" style={{ paddingLeft: 14 + depth * 18 }}><button type="button" className="op-link" aria-pressed={selectedId === element.id} onClick={() => onSelect(element.id)}>{element.name}</button></th>
                    {(['requirement', 'risk', 'test'] as const).map(group => cell(found, group, leaf))}</tr>; })}</tbody>
        </table></div> : <p className="op-note">No function here matches.</p>}
    </section>;
}
