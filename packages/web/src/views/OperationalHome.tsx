import { useMemo, useState, type ReactNode } from 'react';
import type { MemoModelDTO } from '@engine/browser';
import { AddTile } from '../components/ui/PageTiles';
import { SearchField } from '../components/ui/Controls';
import { Rail } from '../components/ui/Rail';
import { Shelf } from '../components/ui/Shelf';
import { toneOf } from '../components/ui/Cards';
import { groupUseCases, summarizeUseCases, type StepLinks, type UseCaseGroup, type UseCaseSummary } from '../lib/operational-steps';
import { PersonArtwork, UseCaseArtwork } from './OperationalArtwork';
import './explore-landing.css';
import '../components/ui/cards.css';
import './operational-pages.css';

type Element = MemoModelDTO['elements'][string];
type Show = 'all' | 'unwritten' | 'waiting';

const PER_ROW = 4.25;
const many = (count: number, one: string, more = `${one}s`) => `${count} ${count === 1 ? one : more}`;

export function useCaseCaption({ steps, scenarios, people }: UseCaseSummary) {
    const work = !scenarios.length ? 'Nothing described yet' : `${scenarios.length > 1 ? `${many(scenarios.length, 'path')} · ` : ''}${many(steps, 'step')}`;
    const names = people.slice(0, 2).map(person => person.name).join(', ');
    return `${work}${names ? ` · ${names}${people.length > 2 ? ` +${people.length - 2}` : ''}` : ''}`;
}

// The Operational page, under the Guided Pathways heading: the use cases, one row per capability, then who takes part.
// Who takes part in no use case yet is folded away. Every row scrolls sideways or opens
// into a grid, so a hundred use cases read the same way as five.
export function OperationalHome({ model, useCases, hierarchy, links, participants, asksForFunctions, canWrite, onOpen, onAddCase, onAddPerson, onAddCapability, form }: {
    model: MemoModelDTO;
    useCases: readonly Element[];
    /** Use case to workflow to scenario, from the model's operational tree. */
    hierarchy: ReadonlyMap<string, readonly string[]>;
    links: StepLinks;
    /** Everyone who can take part here, whether or not a use case names them yet. */
    participants: readonly Element[];
    /** Steps the system helps with need a function at this level. */
    asksForFunctions: boolean;
    canWrite: boolean;
    onOpen: (useCaseId: string) => void;
    onAddCase: (capability?: Element) => void;
    onAddPerson: () => void;
    onAddCapability: () => void;
    /** An open "add" form, shown above the rows. */
    form?: ReactNode;
}) {
    const [query, setQuery] = useState('');
    const [show, setShow] = useState<Show>('all');
    const [person, setPerson] = useState<string>();
    const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
    const [everyone, setEveryone] = useState(false);
    const summaries = useMemo(() => summarizeUseCases(model, hierarchy, useCases, links), [model, hierarchy, useCases, links]);
    const groups = useMemo(() => groupUseCases(model, summaries, hasGroups => hasGroups ? 'Other use cases' : 'Use cases'), [model, summaries]);
    const people = useMemo(() => {
        const counts = new Map<string, number>(participants.map(item => [item.id, 0]));
        for (const summary of summaries) for (const item of summary.people) counts.set(item.id, (counts.get(item.id) ?? 0) + 1);
        return [...counts].flatMap(([id, count]) => model.elements[id] ? [{ element: model.elements[id], count }] : []).sort((a, b) => b.count - a.count || a.element.name.localeCompare(b.element.name));
    }, [model, summaries, participants]);
    const taking = people.filter(item => item.count > 0), idle = people.filter(item => !item.count);
    const unwritten = summaries.filter(summary => !summary.steps).length;
    const waiting = summaries.filter(summary => summary.waiting).length;
    const words = query.trim().toLowerCase();
    const has = (text: string) => text.toLowerCase().includes(words);
    const kept = (group: UseCaseGroup) => group.cases.filter(summary =>
        (show === 'all' || (show === 'unwritten' ? !summary.steps : summary.waiting > 0))
        && (!person || summary.people.some(item => item.id === person))
        && (!words || has(group.title) || has(summary.useCase.name) || summary.people.some(item => has(item.name))));
    const narrowed = !!words || show !== 'all' || !!person;
    const rows = groups.map((group, index) => ({ group, index, cases: kept(group) })).filter(row => row.cases.length || !narrowed);
    const chosen = person ? model.elements[person] : undefined;
    const shelf = (id: string) => ({ open: !folded.has(id), onToggle: () => setFolded(previous => { const next = new Set(previous); if (!next.delete(id)) next.add(id); return next; }) });
    const jump = (id: string) => {
        setFolded(previous => { const next = new Set(previous); next.delete(id); return next; });
        document.getElementById(`operational-row-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    const filters: [Show, string, number][] = [['all', 'All', summaries.length], ['unwritten', 'No steps yet', unwritten], ...(asksForFunctions ? [['waiting', 'Helped, no function', waiting] as [Show, string, number]] : [])];
    return <div className="el-page op-page">
        <div className="op-tools">
            <SearchField value={query} onChange={setQuery} placeholder="Find a use case, person or capability" />
            <span role="group" aria-label="Show use cases">{filters.map(([id, label, count]) =>
                <button key={id} type="button" className="op-pill" aria-pressed={show === id} onClick={() => setShow(id)}>{label} <small>{count}</small></button>)}</span>
            {groups.length > 1 && <select className="op-select" aria-label="Jump to a row" value="" onChange={event => jump(event.target.value)}>
                <option value="">Jump to…</option>{groups.map(group => <option key={group.id} value={group.id}>{group.title}</option>)}
            </select>}
            {canWrite && <button type="button" className="op-link" onClick={onAddCapability}>+ Add a capability</button>}
        </div>
        {form}
        <h2 className="op-section">Use cases <small>{summaries.length}</small></h2>
        {chosen && <p className="op-note">Showing what {chosen.name} takes part in. <button type="button" className="op-link" onClick={() => setPerson(undefined)}>Show everyone</button></p>}
        {rows.map(({ group, index, cases }) => <div key={group.id} id={`operational-row-${group.id}`}>
            <Shelf title={group.title} note={cases.length === group.cases.length ? String(cases.length) : `${cases.length} of ${group.cases.length}`} {...shelf(group.id)}>
                <Rail label={group.title} per={PER_ROW}>
                    {cases.map((summary, position) => <button key={summary.useCase.id} type="button" className="el-system op-card" onClick={() => onOpen(summary.useCase.id)}>
                        <span className={`el-cover ui-tone-${toneOf(index)}`}><UseCaseArtwork variant={index} mirrored={position % 2 === 1} people={Math.min(summary.people.length, 2)} /></span>
                        <strong>{summary.useCase.name}</strong><small>{useCaseCaption(summary)}</small>
                        {asksForFunctions && summary.waiting > 0 && <small className="op-warn">{many(summary.waiting, 'helped step')} without a function</small>}
                    </button>)}
                    {canWrite && !narrowed && <AddTile label="Add a use case" onAdd={() => onAddCase(group.capability)} />}
                </Rail>
            </Shelf>
        </div>)}
        {!rows.length && <p className="op-note">No use case matches. <button type="button" className="op-link" onClick={() => { setQuery(''); setShow('all'); setPerson(undefined); }}>Show all</button></p>}
        {(!words || people.some(item => has(item.element.name))) && <Shelf title="Operational participants" note={`${many(taking.length, 'participant')} in a use case${idle.length ? ` · ${idle.length} in none` : ''}`} {...shelf('people')}>
            <Rail label="Operational participants" per={PER_ROW}>
                {(everyone ? people : taking).filter(item => !words || has(item.element.name)).map(({ element, count }, index) => <button key={element.id} type="button" className="el-system op-card" aria-pressed={person === element.id}
                    onClick={() => setPerson(person === element.id ? undefined : element.id)}>
                    <span className={`el-cover ui-tone-${toneOf(index)}`}><PersonArtwork /></span>
                    <strong>{element.name}</strong><small>{count ? many(count, 'use case') : 'In no use case yet'}</small>
                </button>)}
                {canWrite && <AddTile label="Add a person" onAdd={onAddPerson} />}
            </Rail>
            {idle.length > 0 && <button type="button" className="op-link" aria-expanded={everyone} onClick={() => setEveryone(value => !value)}>{everyone ? `Hide the ${idle.length} in no use case` : `Show the ${idle.length} in no use case`}</button>}
        </Shelf>}
    </div>;
}
