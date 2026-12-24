// ─── The cybersecurity page's own views ──────────────────────────────────────
//
// STRIDE: the threats under each category the ontology's enumeration has. A threat in two categories is in both.
// Attack surface: the entry points `attackSurface` works out from the architecture. Nothing here is saved: an entry
// point is confirmed by an `AttackSurface` element in the model that names it.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState } from 'react';
import { attackSurface, indexKinds, kindConformsTo, type EntryPoint, type EntryPointGroup, type MemoElement } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { Table, TableLink } from '../components/TileViews';
import { PageEmpty, PageSection } from '../components/ui/PageFrame';
import { ontologyLabel } from '../lib/ontology-labels';
import { threatsByCategory } from '../lib/threat-categories';
import { COLOR, FONT } from '../styles/tokens';

const NOTE = { color: COLOR.muted, fontSize: FONT.sm, margin: '0 0 8px' };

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

const GROUPS: { group: EntryPointGroup; title: string; about: string }[] = [
    { group: 'connected', title: 'Connected to something outside', about: 'Ports the model joins to a part outside the system.' },
    { group: 'open', title: 'Nothing connected in the model', about: 'Ports on the outer parts with no link. Each is a real opening, or a link still to be modeled.' },
    { group: 'participant', title: 'In the context, with no interface modeled', about: 'People and systems the context names.' },
];

export function AttackSurfaceView({ items, systemId, term, onOpen }: ViewContext) {
    const model = useModelStore(s => s.model)!;
    const [chosen, setChosen] = useState('');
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
    /** The entry points of a group, with only the columns that say something for one of them. */
    const table = (entries: EntryPoint[]) => {
        const shown = columns.filter(column => entries.some(entry => column.text(entry)));
        return <Table columns={['Entry point', ...shown.map(column => column.label), 'Status']} rows={entries.map(entry => ({
            id: entry.id, onOpen: () => onOpen(entry.id),
            cells: [
                <TableLink key="n" onOpen={() => onOpen(entry.id)}>{name(entry.id)}</TableLink>,
                ...shown.map(column => column.text(entry)),
                entry.confirmedBy.length > 0
                    ? <TableLink key="c" onOpen={() => onOpen(entry.confirmedBy[0])}>Confirmed</TableLink>
                    : 'Not reviewed',
            ],
        }))} />;
    };
    const byType = (x: EntryPoint, y: EntryPoint) =>
        (x.portFamily ?? '').localeCompare(y.portFamily ?? '') || name(x.partId).localeCompare(name(y.partId)) || name(x.id).localeCompare(name(y.id));

    return (
        <>
            {scopes.length > 0 && (
                <div role="group" aria-label="Boundary" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
                    {systemId && <button type="button" className="op-pill" aria-pressed={!scope} onClick={() => setChosen('')}>Whole system</button>}
                    {scopes.map(item => <button key={item.id} type="button" className="op-pill" aria-pressed={scope?.id === item.id} onClick={() => setChosen(item.id)}>{item.name}</button>)}
                </div>
            )}
            {!result ? <PageEmpty title="Choose a system" text="The attack surface is worked out for one system at a time." />
                : result.entryPoints.length === 0 ? <PageEmpty title="No entry points found" text="No port of this system is joined to anything outside it, and none is left open." />
                    : GROUPS.map(({ group, title, about }) => {
                        const entries = result.entryPoints.filter(entry => entry.group === group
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
            {result?.unresolved.map(({ elementId, attribute, name: written }) => (
                <p key={`${elementId}${attribute}${written}`} role="status" style={NOTE}>{name(elementId)} names “{written}”, which is not in the model.</p>
            ))}
        </>
    );
}
