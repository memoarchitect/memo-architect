import { useState, type ReactNode } from 'react';
import { Link, type To } from 'react-router-dom';
import type { MemoModelDTO } from '@engine/browser';
import type { FunctionMap, FunctionTraces, TraceGroup } from '../lib/function-map';
import './operational-pages.css';
import './functional-map.css';

type Element = MemoModelDTO['elements'][string];
export interface NewKind { name: string; label: string }

/** More parts than this, with none of their own, are drawn as a block instead of a column each. */
const BLOCK_FROM = 5;
const many = (count: number, one: string) => `${count} ${count === 1 ? one : `${one}s`}`;

/** A name for a new part, and which kind it is where there is a choice. */
export function NewPart({ label, kinds = [], onSave, onDone }: { label: string; kinds?: readonly NewKind[]; onSave: (name: string, kind?: string) => void; onDone: () => void }) {
    const [name, setName] = useState('');
    const [kind, setKind] = useState(kinds[0]?.name);
    return <form className="fm-new" onSubmit={event => { event.preventDefault(); if (name.trim()) { onSave(name.trim(), kind); onDone(); } }}>
        <input autoFocus aria-label={label} placeholder={label} value={name} onChange={event => setName(event.target.value)} onKeyDown={event => { if (event.key === 'Escape') onDone(); }} />
        {kinds.length > 1 && <select aria-label="Kind" value={kind} onChange={event => setKind(event.target.value)}>{kinds.map(item => <option key={item.name} value={item.name}>{item.label}</option>)}</select>}
        <span><button className="op-link" disabled={!name.trim()}>Add</button> <button type="button" className="op-link" onClick={onDone}>Cancel</button></span>
    </form>;
}

/** One element drawn from the top down with its parts. A long row of parts that have none of their own is drawn as a block. */
export function PartDrawing({ one = 'part', area, map, selectedId, writable = false, onSelect, onAdd, kindsFor, kept, adding, setAdding, noteOf, linkTo }: {
    one?: string; area: Element; map: Pick<FunctionMap, 'children'>; selectedId?: string; writable?: boolean;
    onSelect?: (id: string | undefined) => void; onAdd?: (name: string, parentId: string, kind?: string) => void;
    /** For reading: each name is a link to the element's page, and nothing is selected or added here. */
    linkTo?: (element: Element) => To;
    /** What a new part of an element may be. None: it takes no parts here. Not given: there is one kind only. */
    kindsFor?: (parent: Element) => readonly NewKind[];
    kept?: (id: string) => boolean; adding?: string; setAdding?: (id: string | undefined) => void; noteOf: (element: Element) => ReactNode;
}) {
    const box = (fn: Element, top = false) => linkTo ? <div className={`fm-box fm-box--link${top ? ' fm-box--top' : ''}`}><Link to={linkTo(fn)}>{fn.name}</Link>{noteOf(fn)}</div> : <button type="button" className={`fm-box${top ? ' fm-box--top' : ''}${kept && !kept(fn.id) ? ' fm-box--dim' : ''}`} aria-label={fn.name} aria-pressed={selectedId === fn.id}
        onClick={() => onSelect?.(selectedId === fn.id ? undefined : fn.id)}>{fn.name}{noteOf(fn)}</button>;
    const takes = (parent: Element) => writable && (!kindsFor || kindsFor(parent).length > 0);
    const add = (parent: Element, label: string) => takes(parent) && (adding === parent.id
        ? <NewPart label={`New part of ${parent.name}`} kinds={kindsFor?.(parent)} onSave={(name, kind) => onAdd?.(name, parent.id, kind)} onDone={() => setAdding?.(undefined)} />
        : <button type="button" className="op-link" aria-label={`Add a part to ${parent.name}`} onClick={() => setAdding?.(parent.id)}>+ {label}</button>);
    const below = (fn: Element): ReactNode => { const parts = map.children(fn.id); return <div className="fm-kids">
        {parts.map(part => <div key={part.id}>{box(part)}{(!!map.children(part.id).length || selectedId === part.id) && below(part)}</div>)}{add(fn, 'Part')}</div>; };
    const parts = map.children(area.id); const single = parts.filter(part => !map.children(part.id).length);
    const block = single.length > BLOCK_FROM ? single : []; const columns = parts.filter(part => !block.includes(part));
    const last = add(area, one[0].toUpperCase() + one.slice(1));
    return <section className="fm-area" aria-label={`${area.name} and its parts`}>
        {!linkTo && <h2>{area.name}</h2>}
        <div className="fm-diagram"><div className="fm-diagram-inner">
            {box(area, true)}
            {(!!parts.length || last) && <><div className="fm-stem" aria-hidden="true" />
                <div className="fm-columns">
                    {columns.map(fn => <div key={fn.id} className="fm-column">{box(fn)}{below(fn)}</div>)}
                    {!!block.length && <div className="fm-column fm-column--block"><div className="fm-block">{block.map(fn => <div key={fn.id}>{box(fn)}{selectedId === fn.id && below(fn)}</div>)}</div></div>}
                    {last && <div className="fm-column">{last}</div>}
                </div></>}
        </div></div>
    </section>;
}

const GROUP_LABELS: Record<TraceGroup, string> = { requirement: 'Requirements', risk: 'Risks and controls', test: 'Tests' };

/** The same elements as a table of what traces to each. */
export function TraceTable({ one, placedNote, area, map, traces, kept, selectedId, onSelect }: {
    one: string; placedNote: string; area: Element; map: FunctionMap; traces: (id: string) => FunctionTraces; kept: (id: string) => boolean; selectedId?: string; onSelect: (id: string) => void;
}) {
    const rows = map.within(area.id).filter(row => kept(row.element.id));
    const cell = (found: FunctionTraces, group: TraceGroup, leaf: boolean) => {
        const own = found[group]; const placed = found.placed[group];
        return <td key={group}>
            {own.slice(0, 2).map(trace => <div key={trace.element.id}>{trace.element.name}</div>)}
            {own.length > 2 && <small>+{own.length - 2} more</small>}
            {!own.length && <small className={group === 'requirement' && leaf ? 'op-warn' : 'op-quiet'}>None</small>}
            {!!placed.length && <small className="op-quiet">{placed.length} {placedNote}</small>}
            {group === 'test' && !!found.untested.length && <small className="op-warn">{many(found.untested.length, 'requirement')} without a test</small>}
        </td>;
    };
    return <section className="fm-area" aria-label={`Traces of ${area.name}`}>
        <h2>{area.name}</h2>
        {rows.length ? <div className="fm-table"><table>
            <thead><tr><th scope="col">{one[0].toUpperCase() + one.slice(1)}</th>{(['requirement', 'risk', 'test'] as const).map(group => <th key={group} scope="col">{GROUP_LABELS[group]}</th>)}</tr></thead>
            <tbody>{rows.map(({ element, depth }) => { const found = traces(element.id); const leaf = !map.children(element.id).length;
                return <tr key={element.id} className={selectedId === element.id ? 'fm-row--on' : undefined}>
                    <th scope="row" style={{ paddingLeft: 14 + depth * 18 }}><button type="button" className="op-link" aria-pressed={selectedId === element.id} onClick={() => onSelect(element.id)}>{element.name}</button></th>
                    {(['requirement', 'risk', 'test'] as const).map(group => cell(found, group, leaf))}</tr>; })}</tbody>
        </table></div> : <p className="op-note">No {one} here matches.</p>}
    </section>;
}
