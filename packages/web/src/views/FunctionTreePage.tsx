import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { MemoModelDTO } from '@engine/browser';
import { AddTile } from '../components/ui/PageTiles';
import { Rail } from '../components/ui/Rail';
import { Shelf } from '../components/ui/Shelf';
import { toneOf } from '../components/ui/Cards';
import type { FunctionMap, FunctionTraces } from '../lib/function-map';
import { FunctionPicker } from './FunctionPicker';
import { NewPart, PartDrawing, TraceTable } from './PartDrawing';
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
    const noteOf = (fn: Element) => {
        const own = traces(fn.id); const linked = own.requirement.length + own.risk.length + own.test.length;
        const targets = (allocations.get(fn.id) ?? []).map(id => model.elements[id]?.name ?? id);
        return <>{targets.length ? <small>{targets[0]}{targets.length > 1 ? ` +${targets.length - 1}` : ''}</small> : isLeaf(fn.id) && <small className="op-warn">Not allocated</small>}
            {!!linked && <small>{many(linked, 'trace')}</small>}</>;
    };
    return <div className="el-page op-page fm-page">
        <header className="op-hero">
            <div><h2>Function tree</h2>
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
                    ? <NewPart label="New main function" onSave={name => props.onAdd(name, root.id)} onDone={() => setAdding(undefined)} />
                    : <AddTile label="Add a main function" onAdd={() => setAdding('main')} />)}
            </Rail>
        </Shelf>
        <div className={props.panel ? 'fm-with-panel' : undefined}>
            {drawn && (mode === 'tree' ? <PartDrawing key={drawn.id} one="function" area={drawn} map={map} selectedId={selectedId} writable={writable} onSelect={onSelect} onAdd={(name, parentId) => props.onAdd(name, parentId)}
                    kept={show === 'all' ? undefined : kept} adding={adding} setAdding={setAdding} noteOf={noteOf} />
                : <TraceTable one="function" placedNote="on what it is allocated to" area={drawn} map={map} traces={traces} kept={kept} selectedId={selectedId} onSelect={onSelect} />)}
            {props.panel}
        </div>
    </div>;
}
