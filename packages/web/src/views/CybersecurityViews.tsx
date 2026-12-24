// ─── The cybersecurity page's own views ──────────────────────────────────────
//
// STRIDE: the threats under each category the ontology's enumeration has. A threat in two categories is in both.
// Attack surface: the entry points `attackSurface` works out from the architecture, which are never saved. What is
// saved is the team's decision: an `AttackSurface` that names the entry point confirms it, and an
// `AttackSurfaceExclusion` dismisses it with a reason.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState, type FormEvent } from 'react';
import { attackSurface, indexKinds, kindConformsTo, resolveReferences, spectraTables, type EntryPoint, type EntryPointGroup, type MemoElement } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { Table, TableLink } from '../components/TileViews';
import { PageEmpty, PageSection } from '../components/ui/PageFrame';
import { Sheet } from '../components/ui/Sheet';
import { downloadFile } from '../dhf/document-export';
import { attributeLabel, ontologyLabel } from '../lib/ontology-labels';
import { spectraZip } from '../lib/spectra-zip';
import { threatsByCategory } from '../lib/threat-categories';
import { triageHome } from '../lib/triage-page';
import { NOTE, SaveRow, useSave, useWritable } from './triage-save';
import { FONT } from '../styles/tokens';
import './pathway-workbench.css';

interface ViewContext { items: MemoElement[]; systemId: string; term: string; onOpen: (id: string) => void }

const has = (term: string, ...texts: (string | undefined)[]) => !term || texts.some(text => text?.toLowerCase().includes(term));

export function ThreatCategoriesView({ items, term, onOpen }: ViewContext) {
    const model = useModelStore(s => s.model)!;
    const { categories, uncategorized } = useMemo(() => threatsByCategory(model, items), [model, items]);
    const total = new Set([...categories.flatMap(category => category.threats), ...uncategorized].map(threat => threat.id)).size;
    if (total === 0) return <PageEmpty title="No threats yet" text="Add a threat and give it one or more categories." />;
    const empty = categories.filter(category => category.threats.length === 0);
    const section = (title: string, threats: MemoElement[]) => {
        const shown = threats.filter(threat => has(term, threat.shortId, threat.name, threat.doc));
        return shown.length > 0 && (
            <PageSection key={title} title={title} note={String(shown.length)}>
                <Table columns={['ID', 'Threat', 'How', 'What it needs first']} rows={shown.map(threat => ({
                    id: threat.id, onOpen: () => onOpen(threat.id),
                    cells: [threat.shortId ?? '—', <TableLink key="n" onOpen={() => onOpen(threat.id)}>{threat.name}</TableLink>,
                        threat.attributes?.attackVector, threat.attributes?.precondition],
                }))} />
            </PageSection>
        );
    };
    return (
        <>
            {categories.map(category => section(category.label, category.threats))}
            {section('No category', uncategorized)}
            {empty.length > 0 && <p style={NOTE}>No threat in: {empty.map(category => category.label.toLowerCase()).join(', ')}.</p>}
        </>
    );
}

/** Where information is kept and whether it is encrypted there, and what each trust boundary encloses. */
export function StorageView({ items, term, onOpen }: ViewContext) {
    const model = useModelStore(s => s.model)!;
    const { stores, boundaries } = useMemo(() => {
        const registry = indexKinds(model.registries?.kinds ?? []);
        const named = (item: MemoElement, attribute: string) => resolveReferences(model, item.attributes?.[attribute], item.id).map(({ name, element }) => element?.name ?? name).join(', ');
        return {
            stores: items.filter(item => kindConformsTo(item.kind, 'StoredInformation', registry)).map(item => ({
                item, what: named(item, 'storedItem'), where: named(item, 'storedIn'),
                encrypted: ({ true: 'Yes', false: 'No' } as Record<string, string>)[item.attributes?.encryptedAtRest ?? ''] ?? 'Not stated',
            })),
            boundaries: items.filter(item => kindConformsTo(item.kind, 'TrustBoundary', registry)).map(item => ({ item, encloses: named(item, 'enclosedElement') })),
        };
    }, [model, items]);
    if (!stores.length && !boundaries.length) return <PageEmpty title="No stored information or trust boundary yet" text="Say what is stored where, and which parts share the same controls." />;
    const shownStores = stores.filter(row => has(term, row.item.name, row.what, row.where));
    const shownBoundaries = boundaries.filter(row => has(term, row.item.name, row.encloses));
    const link = (item: MemoElement) => <TableLink onOpen={() => onOpen(item.id)}>{item.name}</TableLink>;
    return (
        <>
            {shownStores.length > 0 && <PageSection title="Stored information" note={String(shownStores.length)}>
                <Table columns={['Name', 'What', 'Where', 'Encrypted at rest']} rows={shownStores.map(({ item, what, where, encrypted }) => ({ id: item.id, onOpen: () => onOpen(item.id), cells: [link(item), what, where, encrypted] }))} />
            </PageSection>}
            {shownBoundaries.length > 0 && <PageSection title="Trust boundaries" note={String(shownBoundaries.length)}>
                <Table columns={['Name', 'Encloses', 'To cross it']} rows={shownBoundaries.map(({ item, encloses }) => ({ id: item.id, onOpen: () => onOpen(item.id), cells: [link(item), encloses || 'Not stated', item.attributes?.crossingConstraint] }))} />
            </PageSection>}
        </>
    );
}

const GROUPS: { group: EntryPointGroup; title: string; about: string }[] = [
    { group: 'connected', title: 'Connected to something outside', about: 'Ports the model joins to a part outside the system.' },
    { group: 'open', title: 'Nothing connected in the model', about: 'Ports on the outer parts with no link. Each is a real opening, or a link still to be modeled.' },
    { group: 'participant', title: 'In the context, with no interface modeled', about: 'People and systems the context names.' },
];

const REVIEW = [{ state: 'open', label: 'Not reviewed' }, { state: 'confirmed', label: 'Confirmed' }, { state: 'dismissed', label: 'Dismissed' }] as const;
const reviewOf = (entry: EntryPoint) => entry.confirmedBy.length ? 'confirmed' : entry.dismissedBy.length ? 'dismissed' : 'open';

/** Say what the team decided about entry points: a way in that is assessed, or not one, and why. */
function ReviewSheet({ entries, systemId, onClose, onSaved }: { entries: EntryPoint[]; systemId: string; onClose: () => void; onSaved: () => void }) {
    const model = useModelStore(s => s.model)!;
    const name = (id: string) => model.elements[id]?.name ?? id.split('::').pop()!;
    const [decision, setDecision] = useState<'confirm' | 'dismiss'>('confirm');
    const [kind, setKind] = useState(''), [note, setNote] = useState(''), [reason, setReason] = useState('');
    const outside = [...new Set(entries.flatMap(entry => entry.outside))];
    const [reachable, setReachable] = useState(''), [by, setBy] = useState<ReadonlySet<string>>(() => new Set(outside));
    const [assessor, setAssessor] = useState(''), [date, setDate] = useState(() => new Date().toLocaleDateString('en-CA'));
    const { busy, error, save } = useSave(onSaved);
    const home = triageHome(model, systemId, { beside: entries.flatMap(entry => entry.dismissedBy) });
    const kinds = model.enumerations?.find(entry => entry.name === 'InterfaceKind')?.literals ?? [];
    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (!home) return;
        const entryPoints = entries.map(entry => ({ id: entry.id, name: name(entry.id), partId: entry.partId }));
        void save(home, decision === 'confirm'
            ? { operation: 'confirm', entryPoints, systemId: systemId || undefined, interfaceKind: kind || undefined, reachableFrom: reachable, reachableBy: [...by], note }
            : { operation: 'dismiss', entryPoints, systemId: systemId || undefined, reason, assessor, date });
    };
    return (
        <Sheet title={entries.length === 1 ? name(entries[0].id) : `${entries.length} entry points`} note={[...new Set(entries.map(entry => name(entry.unitId ?? entry.partId)))].join(', ')} onClose={onClose}>
            {entries.length > 1 && <p style={NOTE}>{entries.map(entry => name(entry.id)).join(', ')}</p>}
            <form className="pathway-context-link-form" aria-label="Review" onSubmit={submit}>
                <label>Decision
                    <select value={decision} onChange={event => setDecision(event.target.value as 'confirm' | 'dismiss')}>
                        <option value="confirm">Confirm: this is a way in</option>
                        <option value="dismiss">Dismiss: this is not a way in</option>
                    </select>
                </label>
                {decision === 'confirm' ? <>
                    <label>Kind
                        <select value={kind} onChange={event => setKind(event.target.value)}>
                            <option value="">Not stated</option>
                            {kinds.map(item => <option key={item} value={item}>{attributeLabel(item)}</option>)}
                        </select>
                    </label>
                    {outside.length > 0 && <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
                        <legend>Reachable by</legend>
                        {outside.map(id => <label key={id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <input type="checkbox" checked={by.has(id)} onChange={() => setBy(current => { const next = new Set(current); if (!next.delete(id)) next.add(id); return next; })} /> {name(id)}
                        </label>)}
                    </fieldset>}
                    <label>Reachable from <input type="text" placeholder="Hospital network, service connector" value={reachable} onChange={event => setReachable(event.target.value)} /></label>
                    <label>Notes <textarea rows={3} value={note} onChange={event => setNote(event.target.value)} /></label>
                </> : <>
                    <label>Why it is not a way in <textarea rows={3} value={reason} onChange={event => setReason(event.target.value)} /></label>
                    <label>Decided by <input type="text" value={assessor} onChange={event => setAssessor(event.target.value)} /></label>
                    <label>Date <input type="date" value={date} onChange={event => setDate(event.target.value)} /></label>
                </>}
                <SaveRow label={decision === 'confirm' ? 'Confirm' : 'Dismiss'} {...{ home, busy, error, ready: decision === 'confirm' || Boolean(reason.trim()) }} />
            </form>
        </Sheet>
    );
}

/** The tables an assessment starts from, as CSV files in one download. */
function SpectraSheet({ subjectId, onClose }: { subjectId: string; onClose: () => void }) {
    const model = useModelStore(s => s.model)!;
    const made = useMemo(() => spectraTables(model, subjectId), [model, subjectId]);
    const filled = made.tables.filter(table => table.rows.length > 0);
    const name = model.elements[subjectId]?.name ?? '';
    const download = () => {
        downloadFile(`${name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'system'}-spectra-draft.zip`, spectraZip(made, name), 'application/zip');
        onClose();
    };
    return (
        <Sheet title="Export SPECTRA tables" note={name} onClose={onClose}>
            <p style={NOTE}>A draft based on SPECTRA 1.0 beta 1 (CSV): the units, links, information and controls an assessment starts from. It is made here and sent nowhere.</p>
            <div style={{ flexShrink: 0 }}><Table columns={['Table', 'Rows']} rows={filled.map(table => ({ id: table.name, cells: [table.name.replace(/([a-z])([A-Z])/g, '$1 $2'), String(table.rows.length)] }))} /></div>
            <h3 style={{ fontSize: FONT.md, margin: '16px 0 6px' }}>Not stated</h3>
            <ul style={{ ...NOTE, paddingLeft: 18 }}>{made.gaps.map(gap => <li key={gap.table + gap.text}>{gap.table}: {gap.text}</li>)}</ul>
            <button type="button" className="pathway-button pathway-button--primary" disabled={!filled.length} onClick={download}>Download</button>
        </Sheet>
    );
}

export function AttackSurfaceView({ items, systemId, term, onOpen }: ViewContext) {
    const model = useModelStore(s => s.model)!;
    const canWrite = useWritable();
    const [chosen, setChosen] = useState(''), [state, setState] = useState(''), [exporting, setExporting] = useState(false);
    const [picked, setPicked] = useState<ReadonlySet<string>>(new Set()), [reviewing, setReviewing] = useState<string[]>([]);
    const scopes = useMemo(() => {
        const registry = indexKinds(model.registries?.kinds ?? []);
        return items.filter(item => kindConformsTo(item.kind, 'SecurityAssessmentScope', registry));
    }, [model, items]);
    // With no system chosen, the only boundary the model draws is the one to show.
    const scope = scopes.find(item => item.id === chosen) ?? (!systemId && scopes.length === 1 ? scopes[0] : undefined);
    const subject = scope?.id ?? systemId;
    const result = useMemo(() => (subject ? attackSurface(model, subject) : undefined), [model, subject]);
    const name = (id: string) => model.elements[id]?.name ?? id.split('::').pop()!;

    const columns: { label: string; text: (entry: EntryPoint) => string }[] = [
        { label: 'On', text: entry => name(entry.unitId ?? entry.partId) },
        { label: 'Type', text: entry => ontologyLabel(model.registries, entry.portType ?? model.elements[entry.id]?.kind ?? '') },
        { label: 'Reaches', text: entry => entry.outside.map(name).filter(other => other !== name(entry.id)).join(', ') },
        { label: 'Carries', text: entry => entry.carries.map(name).join(', ') },
    ];
    const known = result?.entryPoints ?? [];
    // Picked for one boundary, an entry point is not picked for another that lacks it.
    const selected = known.filter(entry => picked.has(entry.id) && reviewOf(entry) !== 'confirmed');
    const inReview = known.filter(entry => reviewing.includes(entry.id));
    const assessed = result?.systems[0];
    const reviewSystem = systemId || (assessed ? model.workspaceMembership?.definitionOf[assessed] ?? assessed : '');
    const toggle = (id: string) => setPicked(current => { const next = new Set(current); if (!next.delete(id)) next.add(id); return next; });
    const status = (entry: EntryPoint) => {
        const by = entry.confirmedBy[0] ?? entry.dismissedBy[0];
        if (!by) return 'Not reviewed';
        const why = model.elements[by]?.attributes?.exclusionReason;
        return <><TableLink onOpen={() => onOpen(by)}>{entry.confirmedBy.length ? 'Confirmed' : 'Dismissed'}</TableLink>{!entry.confirmedBy.length && why && <div style={{ ...NOTE, margin: 0 }}>{why}</div>}</>;
    };
    /** The entry points of a group, with only the columns that say something for one of them. */
    const table = (entries: EntryPoint[]) => {
        const shown = columns.filter(column => entries.some(entry => column.text(entry)));
        return <Table columns={[...(canWrite ? ['Select'] : []), 'Entry point', ...shown.map(column => column.label), 'Status', ...(canWrite ? ['Action'] : [])]} rows={entries.map(entry => ({
            id: entry.id, onOpen: () => onOpen(entry.id),
            cells: [
                ...(canWrite ? [reviewOf(entry) !== 'confirmed' && <input key="s" type="checkbox" aria-label={`Select ${name(entry.id)}`} checked={picked.has(entry.id)} onClick={event => event.stopPropagation()} onChange={() => toggle(entry.id)} />] : []),
                <TableLink key="n" onOpen={() => onOpen(entry.id)}>{name(entry.id)}</TableLink>,
                ...shown.map(column => column.text(entry)),
                <div key="r">{status(entry)}</div>,
                ...(canWrite ? [reviewOf(entry) !== 'confirmed' && <button key="a" type="button" className="ui-pill" style={{ fontSize: 12, padding: '2px 10px' }} onClick={event => { event.stopPropagation(); setReviewing([entry.id]); }}>Review</button>] : []),
            ],
        }))} />;
    };
    const byType = (x: EntryPoint, y: EntryPoint) =>
        (x.portFamily ?? '').localeCompare(y.portFamily ?? '') || name(x.partId).localeCompare(name(y.partId)) || name(x.id).localeCompare(name(y.id));

    return (
        <>
            {(subject || scopes.length > 0) && (
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <div role="group" aria-label="Boundary" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {scopes.length > 0 && systemId && <button type="button" className="op-pill" aria-pressed={!scope} onClick={() => setChosen('')}>Whole system</button>}
                        {scopes.map(item => <button key={item.id} type="button" className="op-pill" aria-pressed={scope?.id === item.id} onClick={() => setChosen(item.id)}>{item.name}</button>)}
                    </div>
                    {subject && <button type="button" className="ui-pill" onClick={() => setExporting(true)}>Export SPECTRA tables…</button>}
                </div>
            )}
            {known.length > 0 && (
                <div role="group" aria-label="Status" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
                    <button type="button" className="op-pill" aria-pressed={!state} onClick={() => setState('')}>All <small>{known.length}</small></button>
                    {REVIEW.map(item => {
                        const count = known.filter(entry => reviewOf(entry) === item.state).length;
                        return count > 0 && <button key={item.state} type="button" className="op-pill" aria-pressed={state === item.state} onClick={() => setState(item.state)}>{item.label} <small>{count}</small></button>;
                    })}
                    {canWrite && selected.length > 0 && <button type="button" className="ui-pill" onClick={() => setReviewing(selected.map(entry => entry.id))}>Review {selected.length} selected</button>}
                </div>
            )}
            {!result ? <PageEmpty title="Choose a system" text="The attack surface is worked out for one system at a time." />
                : result.entryPoints.length === 0 ? <PageEmpty title="No entry points found" text="No port of this system is joined to anything outside it, and none is left open." />
                    : GROUPS.map(({ group, title, about }) => {
                        const entries = result.entryPoints.filter(entry => entry.group === group && (!state || reviewOf(entry) === state)
                            && has(term, name(entry.id), name(entry.partId), entry.portType, ...entry.outside.map(name))).sort(byType);
                        return entries.length > 0 && (
                            <PageSection key={group} title={title} note={String(entries.length)}>
                                <p style={NOTE}>{about}</p>
                                {table(entries)}
                            </PageSection>
                        );
                    })}
            {result && result.unknownSide.length > 0 && (
                <PageSection title="Side not known" note={String(result.unknownSide.length)}>
                    <p style={NOTE}>Links to parts no system holds. Assign the part to a system to place the link.</p>
                    <Table columns={['From', 'To']} rows={result.unknownSide.map(link => ({ id: link.id, cells: [link.from, link.to].map(end => `${name(end.ownerId)} · ${name(end.portId)}`) }))} />
                </PageSection>
            )}
            {exporting && subject && <SpectraSheet subjectId={subject} onClose={() => setExporting(false)} />}
            {inReview.length > 0 && <ReviewSheet entries={inReview} systemId={reviewSystem} onClose={() => setReviewing([])} onSaved={() => { setReviewing([]); setPicked(new Set()); }} />}
            {result?.unresolved.map(({ elementId, attribute, name: written }) => (
                <p key={`${elementId}${attribute}${written}`} role="status" style={NOTE}>{name(elementId)} names “{written}”, which is not in the model.</p>
            ))}
        </>
    );
}
