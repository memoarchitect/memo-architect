import { useMemo, useState, type ReactNode } from 'react';
import type { MemoModelDTO } from '@engine/browser';
import { SearchField } from '../components/ui/Controls';
import type { FunctionMap } from '../lib/function-map';
import './architecture-page.css';

type Element = MemoModelDTO['elements'][string];
/** Rows listed at once; the search and the choice of area reach the rest. */
const LISTED = 150;
const many = (count: number, one: string) => `${count} ${count === 1 ? one : `${one}s`}`;

export interface AllocationPaneProps {
    /** What is given out, and what it is given to: one thing, for the headings and hints. */
    sourceTitle: string; source: string; sources: readonly Element[]; sourceMap: FunctionMap;
    targetTitle: string; targets: readonly Element[]; targetMap: FunctionMap;
    /** Where a source is now; nothing when it is nowhere. */
    where: (id: string) => string | undefined;
    waiting: ReadonlySet<string>;
    /** What a target holds now, and whether it holds this source. */
    holds: (id: string) => string; has: (targetId: string, sourceId: string) => boolean;
    /** Listed while nothing is picked. The rest are only places something could go. */
    inUse: (targetId: string) => boolean;
    accepts: (source: Element, target: Element) => boolean;
    writable: boolean; busy: boolean;
    /** Put them there together. Answers the ones that were refused, which stay picked. */
    onPut: (sourceIds: readonly string[], targetId: string) => Promise<readonly string[]>;
    onOpen: (targetId: string) => void;
    /** What to do when there is nothing to give out yet. */
    start?: ReactNode;
}

// Two lists side by side: pick any number on the left, then say where they go on the right.
export function AllocationPane(props: AllocationPaneProps) {
    const find = `Find ${/^[aeio]/.test(props.source) ? 'an' : 'a'} ${props.source}`;
    const { sources, sourceMap, targets, targetMap, where, waiting, writable, busy, source } = props;
    const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
    const [only, setOnly] = useState(false);
    const [sourceArea, setSourceArea] = useState(''); const [targetArea, setTargetArea] = useState('');
    const [sourceQuery, setSourceQuery] = useState(''); const [targetQuery, setTargetQuery] = useState('');
    const areasOf = (map: FunctionMap, list: readonly Element[]) => map.areas.filter(area => list.some(item => map.areaOf(item.id) === area.id));
    const sourceAreas = useMemo(() => areasOf(sourceMap, sources), [sourceMap, sources]);
    const targetAreas = useMemo(() => areasOf(targetMap, targets), [targetMap, targets]);
    const matches = (map: FunctionMap, item: Element, query: string) => `${item.name} ${map.trail(item.id)}`.toLowerCase().includes(query.trim().toLowerCase());
    const picks = sources.filter(item => picked.has(item.id));
    const left = sources.filter(item => (!only || waiting.has(item.id)) && (!sourceArea || sourceMap.areaOf(item.id) === sourceArea) && matches(sourceMap, item, sourceQuery));
    const right = targets.filter(item => (!targetArea || targetMap.areaOf(item.id) === targetArea) && matches(targetMap, item, targetQuery)
        && (picks.length ? picks.every(pick => props.accepts(pick, item)) : props.inUse(item.id)));
    const grouped = (list: readonly Element[], map: FunctionMap) => {
        const groups = new Map<string, Element[]>();
        for (const item of list.slice(0, LISTED)) { const trail = map.trail(item.id); (groups.get(trail) ?? groups.set(trail, []).get(trail)!).push(item); }
        return [...groups];
    };
    const toggle = (ids: readonly string[], on: boolean) => setPicked(previous => { const next = new Set(previous); for (const id of ids) if (on) next.add(id); else next.delete(id); return next; });
    const already = picks.filter(pick => where(pick.id)).length;
    const areaSelect = (label: string, areas: readonly Element[], value: string, onChange: (id: string) => void) => areas.length > 1 && <select aria-label={label} value={value} onChange={event => onChange(event.target.value)}>
        <option value="">All</option>{areas.map(area => <option key={area.id} value={area.id}>{area.name}</option>)}</select>;
    const more = (count: number) => count > LISTED && <p className="op-quiet">{count - LISTED} more. Search or choose a part to see them.</p>;
    return <div className="ar-two">
        <section aria-label={props.sourceTitle}><h2>{props.sourceTitle}</h2>
            <div className="ar-tools"><SearchField value={sourceQuery} onChange={setSourceQuery} label={find} placeholder={find} />
                {areaSelect(`Which part of ${props.sourceTitle}`, sourceAreas, sourceArea, setSourceArea)}
                <button type="button" className="op-pill" aria-pressed={only} onClick={() => setOnly(value => !value)}>Not allocated <small>{waiting.size}</small></button></div>
            <div className="ar-list">{grouped(left, sourceMap).map(([trail, items]) => { const all = items.every(item => picked.has(item.id)); return <div key={trail} role="group" aria-label={trail || props.sourceTitle}>
                <div className="ar-group"><span>{trail || props.sourceTitle}</span>{writable && items.length > 1 && <button type="button" className="op-link" onClick={() => toggle(items.map(item => item.id), !all)}>{all ? 'Clear these' : `Pick all ${items.length}`}</button>}</div>
                {items.map(item => <label key={item.id} className="ar-row"><input type="checkbox" checked={picked.has(item.id)} disabled={!writable || busy} onChange={event => toggle([item.id], event.target.checked)} />
                    <span>{item.name}<small className={waiting.has(item.id) ? 'op-warn' : ''}>{where(item.id) ?? (waiting.has(item.id) ? 'Not allocated' : 'Through its parts')}</small></span></label>)}</div>; })}
                {!sources.length && props.start}{!!sources.length && !left.length && <p className="op-quiet">{only && !sourceQuery && !sourceArea ? 'Everything is allocated.' : `No ${source} here.`}</p>}{more(left.length)}</div>
        </section>
        <section aria-label={props.targetTitle}><h2>{props.targetTitle}</h2>
            <div className="ar-tools"><SearchField value={targetQuery} onChange={setTargetQuery} label="Find where it goes" placeholder="Find where it goes" />
                {areaSelect(`Which part of ${props.targetTitle}`, targetAreas, targetArea, setTargetArea)}</div>
            <p className={`ar-hint${picks.length ? ' ar-hint--on' : ''}`} role="status">{picks.length ? <><strong>{picks.length} picked.</strong> Choose where {picks.length === 1 ? 'it goes' : 'they go'}.{already ? ` ${already === picks.length ? (already === 1 ? 'It keeps' : 'They keep') : `${already} ${already === 1 ? 'keeps' : 'keep'}`} the place ${already === 1 ? 'it has' : 'they have'} now too.` : ''} <button type="button" className="op-link" onClick={() => setPicked(new Set())}>Clear</button></>
                : writable ? `Pick ${source}s on the left, then choose where they go.` : 'This model can only be read here.'}</p>
            <div className="ar-list">{grouped(right, targetMap).map(([trail, items]) => <div key={trail} role="group" aria-label={trail || props.targetTitle}>
                <div className="ar-group"><span>{trail || props.targetTitle}</span></div>
                {items.map(item => { const held = picks.length > 0 && picks.every(pick => props.has(item.id, pick.id));
                    return <button key={item.id} type="button" className="ar-row" disabled={busy || held} onClick={() => { if (!picks.length) { props.onOpen(item.id); return; }
                        void props.onPut(picks.filter(pick => !props.has(item.id, pick.id)).map(pick => pick.id), item.id).then(refused => setPicked(new Set(refused))); }}>
                        <span>{item.name}<small>{props.holds(item.id)}</small></span>{picks.length > 0 && <strong>{held ? 'Already here' : 'Put here'}</strong>}</button>; })}</div>)}
                {!right.length && <p className="op-quiet">{picks.length ? `Nothing here can take ${picks.length === 1 ? 'this' : `these ${many(picks.length, source)} together`}.` : 'Nothing here yet. Add it on the Tree page.'}</p>}{more(right.length)}</div>
        </section>
    </div>;
}
