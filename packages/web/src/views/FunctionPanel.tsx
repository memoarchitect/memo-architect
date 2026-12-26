import { useMemo, useState, type ReactNode } from 'react';
import type { LegalRelationshipOption, MemoModelDTO, MemoRelationship } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { SearchField } from '../components/ui/Controls';
import { traceCandidates, TRACE_GROUPS, type FunctionTraces, type TraceGroup } from '../lib/function-map';

type Element = MemoModelDTO['elements'][string];
const HEADINGS: Record<TraceGroup, [string, string]> = { requirement: ['Requirements', 'a requirement'], risk: ['Risks and controls', 'a risk or control'], test: ['Tests', 'a test'] };
const SHOWN = 8;

export interface FunctionPanelProps {
    model: MemoModelDTO;
    fn: Element;
    parent?: Element;
    parts: readonly Element[];
    traces: FunctionTraces;
    allocated: readonly Element[];
    /** The component functions that realize it. */
    realizedBy: readonly Element[];
    flows: readonly Element[];
    steps: readonly { element: Element; doer?: string }[];
    writable: boolean;
    onOpen: (id: string) => void;
    onClose: () => void;
    onRename: (name: string) => void;
    onOpenFlow: (id: string) => void;
    onOpenStep?: (id: string) => void;
    onAllocate?: () => void;
    onLinkTrace: (option: LegalRelationshipOption) => void;
    onRemoveTrace: (link: MemoRelationship, name: string) => void;
    onDetails: () => void;
}

/** One function and everything linked to it, beside the tree. */
export function FunctionPanel(props: FunctionPanelProps) {
    const { model, fn, parent, parts, traces, writable } = props;
    const go = (element: Element, onOpen: ((id: string) => void) | undefined, note?: string) => <li key={element.id}>{onOpen
        ? <button type="button" className="op-link" onClick={() => onOpen(element.id)}>{element.name}</button> : element.name}{note && <small>{note}</small>}</li>;
    const section = (title: string, rows: ReactNode[], extra?: ReactNode) => <PanelSection title={title} rows={rows} extra={extra} />;
    return <aside className="fm-panel" aria-label={`About ${fn.name}`}>
        <header>{parent ? <button type="button" className="op-link" onClick={() => props.onOpen(parent.id)}>← {parent.name}</button> : <span />}
            <button type="button" className="op-link" aria-label="Close" onClick={props.onClose}>✕</button></header>
        <input key={`${fn.id}:${fn.name}`} className="fm-name" aria-label="Function name" defaultValue={fn.name} readOnly={!writable}
            onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); if (event.key === 'Escape') { event.currentTarget.value = fn.name; event.currentTarget.blur(); } }}
            onBlur={event => { const name = event.currentTarget.value.trim(); if (name && name !== fn.name) props.onRename(name); }} />
        {fn.doc?.trim() ? <p>{fn.doc.trim()}</p> : <p className="op-quiet">What it must do is not written yet. <button type="button" className="op-link" onClick={() => useModelStore.getState().inspectElement(fn.id)}>Write it</button></p>}
        {!!parts.length && section('Made up of', parts.map(part => go(part, props.onOpen)))}
        {section('Helps with', props.steps.map(({ element, doer }) => go(element, props.onOpenStep, doer)))}
        {section('Used in flows', props.flows.map(flow => go(flow, props.onOpenFlow)))}
        {section('Allocated to', props.allocated.map(target => go(target, undefined)), props.onAllocate && <button type="button" className="op-link" onClick={props.onAllocate}>{props.allocated.length ? 'Change it' : 'Allocate it'}</button>)}
        {!!props.realizedBy.length && section('Realized by', props.realizedBy.map(item => go(item, undefined)))}
        <TraceSections model={model} element={fn} traces={traces} one="function" placedNote={on => `On ${on.name}, not on this function`} writable={writable} onLink={props.onLinkTrace} onRemove={props.onRemoveTrace} />
        <footer><button type="button" className="op-link" onClick={props.onDetails}>All details</button>
            <button type="button" className="op-link" onClick={() => useModelStore.getState().inspectElement(fn.id)}>Properties</button></footer>
    </aside>;
}

/** What traces to an element, in its groups, each with a way to link more. */
export function TraceSections({ model, element: subject, traces, one, placedNote, writable, onLink, onRemove }: {
    model: MemoModelDTO; element: Element; traces: FunctionTraces; one: string;
    /** How a trace that is on something else reads. */
    placedNote: (on: Element) => string;
    writable: boolean; onLink: (option: LegalRelationshipOption) => void; onRemove: (link: MemoRelationship, name: string) => void;
}) {
    const [linking, setLinking] = useState<TraceGroup>();
    return <>{TRACE_GROUPS.map(group => {
        const rows = [
            ...traces[group].map(({ element, link, via }) => <li key={element.id}>{element.name}
                {via && <small>Through {via.name}</small>}
                {group === 'requirement' && traces.untested.includes(element) && <small className="op-warn">No test</small>}
                {link && writable && <button type="button" className="fm-remove" aria-label={`Remove ${element.name}`} onClick={() => onRemove(link, element.name)}>×</button>}</li>),
            ...traces.placed[group].map(({ element, on }) => <li key={`placed-${element.id}`} className="op-quiet">{element.name}<small>{placedNote(on)}</small></li>),
        ];
        return <PanelSection key={group} title={HEADINGS[group][0]} rows={rows} extra={linking === group
            ? <LinkTrace model={model} fn={subject} one={one} group={group} taken={new Set(traces[group].filter(item => item.link).map(item => item.element.id))}
                onCancel={() => setLinking(undefined)} onLink={option => { setLinking(undefined); onLink(option); }} />
            : writable && <button type="button" className="op-link" onClick={() => setLinking(group)}>+ Link {HEADINGS[group][1]}</button>} />;
    })}</>;
}

/** One list in the side panel: the first few, and the rest on request. */
export function PanelSection({ title, rows, extra }: { title: string; rows: readonly ReactNode[]; extra?: ReactNode }) {
    const [all, setAll] = useState(false);
    return <section aria-label={title}><h3>{title}</h3>
        {rows.length ? <ul>{all ? rows : rows.slice(0, SHOWN)}</ul> : <p className="op-quiet">None yet</p>}
        {rows.length > SHOWN && !all && <button type="button" className="op-link" onClick={() => setAll(true)}>Show {rows.length - SHOWN} more</button>}{extra}</section>;
}

function LinkTrace({ model, fn, one, group, taken, onLink, onCancel }: {
    model: MemoModelDTO; fn: Element; one: string; group: TraceGroup; taken: ReadonlySet<string>; onLink: (option: LegalRelationshipOption) => void; onCancel: () => void;
}) {
    const scopes = useModelStore(state => state.relationshipEndScopes);
    const [query, setQuery] = useState('');
    const candidates = useMemo(() => traceCandidates(model, fn, group, scopes), [model, fn, group, scopes]);
    const matches = candidates.filter(({ element }) => !taken.has(element.id) && element.name.toLowerCase().includes(query.trim().toLowerCase()));
    return <div className="fm-picker">
        {candidates.length ? <><SearchField autoFocus value={query} onChange={setQuery} placeholder={`Find ${HEADINGS[group][1]}`} label={`Find ${HEADINGS[group][1]}`} />
            <div className="fm-menu">{matches.slice(0, 6).map(({ element, option }) => <button key={element.id} type="button" onClick={() => onLink(option)}>{element.name}</button>)}
                {matches.length > 6 && <p>{matches.length - 6} more. Keep typing.</p>}{!matches.length && <p>Nothing by that name.</p>}</div></>
            : <p className="op-quiet">{group === 'test' ? `Every test in the model already checks something else. A test of one of the ${one}’s requirements shows here.` : 'The model has none to link yet.'}</p>}
        <button type="button" className="op-link" onClick={onCancel}>Cancel</button>
    </div>;
}
