import { ContextSide, contextRelationTypes, operationalCatalog, operationalTree, type MemoModelDTO } from '@engine/browser';
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AddTile } from '../components/ui/PageTiles';
import { SearchField } from '../components/ui/Controls';
import { Rail } from '../components/ui/Rail';
import { Shelf } from '../components/ui/Shelf';
import { toneOf } from '../components/ui/Cards';
import { Table, TableLink, ViewSwitch } from '../components/TileViews';
import { confirmDialog } from '../components/AppDialogs';
import type { DiagramEmbed } from '../diagram/diagram-embed-context';
import { createNamedPart } from '../lib/named-part';
import { PARTICIPANT_KINDS, summarizeUseCases } from '../lib/operational-steps';
import { scopePath, scopeTree } from '../lib/pathways';
import { awaitRevisionAfter } from '../store/await-element';
import { useModelStore, type RelationshipCreateInput } from '../store/model-store';
import { NamePicker } from './NamePicker';
import { useCaseCaption } from './OperationalHome';
import { PersonArtwork, PlaceArtwork, UseCaseArtwork } from './OperationalArtwork';
import { ScopedContextDiagram } from './ScopedContextDiagram';
import { SystemPicture } from './SystemChooser';
import './explore-landing.css';
import '../components/ui/cards.css';
import './operational-pages.css';
import './functional-map.css';
import './context-page.css';

type Element = MemoModelDTO['elements'][string];
type Relationship = MemoModelDTO['relationships'][number];
type Category = 'actor' | 'system' | 'setting' | 'environment';
type View = 'tiles' | 'diagram' | 'table';

const PER_ROW = 4.25;
const SEARCHED_FROM = 13;
const SUGGESTED_PLACES = 4;
const ROWS: readonly { category: Exclude<Category, 'environment'>; title: string; add: string; empty: string }[] = [
    { category: 'actor', title: 'People and organizations', add: 'Add a person or organization', empty: 'Nobody added yet' },
    { category: 'system', title: 'Systems it works with', add: 'Add a system it works with', empty: 'None added yet' },
    { category: 'setting', title: 'Where it is used', add: 'Add a place', empty: 'No place added yet' },
];
const EXISTING: Record<Category, readonly string[]> = { actor: PARTICIPANT_KINDS, system: ['System', 'SystemOfSystems'], setting: ['UseContext'], environment: ['UseEnvironment'] };
const NEW: Record<Category, readonly { kind: string; as: string }[]> = {
    actor: [{ kind: 'User', as: 'as someone who uses it' }, { kind: 'MemoActor', as: 'as someone near it who does not use it' }, { kind: 'OperationalEntity', as: 'as an organization or equipment' }],
    system: [{ kind: 'System', as: '' }], setting: [{ kind: 'UseContext', as: '' }], environment: [{ kind: 'UseEnvironment', as: '' }],
};
const many = (count: number, one: string) => `${count} ${count === 1 ? one : `${one}s`}`;

/** A tree the system has on a layer that nests, and how to open it. */
export interface ContextZoom { label: string; parts: number; onOpen: () => void }

// The Context page: the system, and a row each for who uses it, what it works with and where. What the model already
// says takes part in the system's use cases is offered in its row, one click from being linked.
export function GuidedContextSetup({ model, system, canWrite, diagram, diagramSubject, diagramHref, onCreateDiagram, onClinical, onSystemUseCases, onUseCase, onSystem, zooms = [] }: {
    model: MemoModelDTO; system: Element; canWrite: boolean; zooms?: readonly ContextZoom[];
    diagram?: { id: string; name: string }; diagramSubject?: string; diagramHref?: string;
    onCreateDiagram?: () => void; onClinical?: () => void; onSystemUseCases?: () => void;
    onUseCase?: (id: string) => void; onSystem?: (root: string) => void;
}) {
    const [view, setView] = useState<View>('tiles');
    const [selectedId, setSelectedId] = useState<string>();
    const [picker, setPicker] = useState<Category>();
    const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
    const [query, setQuery] = useState('');
    const [placeId, setPlaceId] = useState('');
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState<{ error: boolean; message: string }>();
    const definitionOf = model.workspaceMembership?.definitionOf ?? {};
    const nameOf = (element: Element) => element.name === (element.shortName ?? element.id.split('::').at(-1))
        ? model.elements[definitionOf[element.id] ?? element.provenance?.classifier?.qualifiedName ?? '']?.name ?? element.name
        : element.name;
    // Links are made to a use of the system in the model, never to its definition.
    const targets = system.isDefinition
        ? Object.entries(definitionOf).filter(([id, definition]) => definition === system.id && model.elements[id] && !model.elements[id].isDefinition)
            .map(([id]) => model.elements[id]).sort((a, b) => a.id.localeCompare(b.id))
        : [system];
    const scopeIds = new Set([system.id, ...targets.map(item => item.id)]);
    const relations = model.relationships.filter(edge => scopeIds.has(edge.targetId) && model.elements[edge.sourceId]);
    const types = contextRelationTypes(model.registries?.relationships);
    const interactions = relations.filter(edge => types.has(edge.type.split('::').pop()!.toLowerCase()));
    const settings = relations.filter(edge => edge.type.toLowerCase() === 'appliesincontext');
    const systemIds = new Set(EXISTING.system.flatMap(kind => operationalCatalog(model, kind).map(element => element.id)));
    const environmentsOf = (id: string) => model.relationships.filter(edge => edge.sourceId === id
        && edge.type.toLowerCase() === 'situatedin' && model.elements[edge.targetId]);
    // A system that holds this one, as a definition or a usage of it, is its whole, not something outside it.
    const holds = (element: Element) => [element.id, definitionOf[element.id]].some(owner => owner
        && targets.some(target => target.id.startsWith(`${owner}::`) || target.owner === owner));
    const linksOf: Record<Exclude<Category, 'environment'>, Relationship[]> = {
        actor: interactions.filter(edge => !systemIds.has(edge.sourceId)), system: interactions.filter(edge => systemIds.has(edge.sourceId)), setting: settings,
    };
    const linked = new Set([...interactions, ...settings].map(edge => edge.sourceId));
    const choicesOf = (category: Category) => [...new Map(EXISTING[category].flatMap(kind => operationalCatalog(model, kind)).map(element => [element.id, element])).values()]
        .filter(element => !scopeIds.has(element.id) && !holds(element) && (category !== 'actor' || !systemIds.has(element.id))
            && (category === 'environment' ? !selectedId || !environmentsOf(selectedId).some(edge => edge.targetId === element.id) : !linked.has(element.id)))
        .sort((a, b) => nameOf(a).localeCompare(nameOf(b)));

    const systemKey = [...scopeIds].join(' ');
    const useCases = useMemo(() => {
        const ids = new Set(systemKey.split(' '));
        const cases = operationalCatalog(model, 'OperationalUseCase').filter(useCase => model.relationships.some(edge => edge.type === 'hasSubject' && edge.sourceId === useCase.id && ids.has(edge.targetId)));
        return summarizeUseCases(model, operationalTree(model, { level: 'operational', workspace: system.id, kinds: {} }).children, cases);
    }, [model, system.id, systemKey]);
    const caseCount = (id: string) => useCases.filter(item => item.people.some(person => person.id === id)).length;

    const onlyLinked = [...new Set([...interactions, ...settings].map(edge => edge.targetId))].filter(id => targets.some(target => target.id === id));
    const boundary = targets.length === 1 ? targets[0].id : targets.some(target => target.id === placeId) ? placeId : onlyLinked.length === 1 ? onlyLinked[0] : '';
    const canLink = canWrite && !!boundary;

    const readyToWrite = () => {
        const state = useModelStore.getState();
        return canWrite && state.connected && !state.pinned && state.model === model;
    };
    const run = async (work: () => Promise<{ success: boolean; error?: string }>, done: string) => {
        if (busy || !readyToWrite()) return;
        setBusy(true);
        setNotice(undefined);
        try {
            const outcome = await work();
            if (!outcome.success) throw new Error(outcome.error ?? 'The change could not be saved.');
            setNotice({ error: false, message: done });
            setPicker(undefined);
        } catch (error) {
            setNotice({ error: true, message: error instanceof Error ? error.message : String(error) });
        } finally { setBusy(false); }
    };
    // The next write is checked against the source this one made, so it waits for the rebuilt model.
    const written = async (write: () => Promise<{ success: boolean; error?: string }>) => {
        const revision = useModelStore.getState().model?.revision;
        const outcome = await write();
        if (outcome.success) await awaitRevisionAfter(revision);
        return outcome;
    };
    const linkRequest = (category: Category, id: string): RelationshipCreateInput | undefined => category === 'environment'
        ? selectedId ? { type: 'situatedIn', direction: 'outgoing', sourceId: selectedId, targetId: id } : undefined
        : !boundary ? undefined : { type: category === 'setting' ? 'appliesInContext' : 'interactsInContext',
            ...(category === 'setting' ? {} : { contextSide: category === 'system' ? ContextSide.ExternalSystem : ContextSide.Actor }),
            direction: 'incoming', sourceId: id, targetId: boundary };
    const link = async (category: Category, id: string) => {
        const request = linkRequest(category, id);
        return request ? written(() => useModelStore.getState().createRelationship(request)) : { success: false, error: 'Choose where this system is used first.' };
    };
    const pick = (category: Category, id: string) => void run(() => link(category, id), `${nameOf(model.elements[id])} added.`);
    const create = (category: Category, kind: string, name: string) => void run(async () => {
        const id = await createNamedPart(kind, name, (category === 'environment' ? model.elements[selectedId ?? ''] : model.elements[boundary])?.file ?? system.file);
        const outcome = await link(category, id);
        return outcome.success ? outcome : { success: false, error: `${name} is saved, but not linked. ${outcome.error ?? 'Choose it from the list to try again.'}` };
    }, `${name} added.`);
    const remove = async (edge: Relationship, name: string) => {
        if (busy || !readyToWrite() || !await confirmDialog({ title: `Remove ${name}?`, message: 'This removes the link. The element stays in the model.',
            confirmLabel: 'Remove link', danger: true })) return;
        await run(async () => {
            const outcome = await written(() => useModelStore.getState().deleteRelationship(edge.id));
            if (outcome.success && edge.sourceId === selectedId && edge.type.toLowerCase() !== 'situatedin') setSelectedId(undefined);
            return outcome;
        }, 'Link removed.');
    };

    const words = query.trim().toLowerCase();
    const matching = (element: Element) => !words || nameOf(element).toLowerCase().includes(words);
    const sources = (edges: readonly Relationship[]) => [...new Set(edges.map(edge => edge.sourceId))].map(id => model.elements[id]);
    const detailOf = (category: Category, element: Element) => {
        if (category === 'setting') {
            const about = { ...model.elements[definitionOf[element.id] ?? element.provenance?.classifier?.qualifiedName ?? '']?.attributes, ...element.attributes };
            return [...new Set([about.careSetting, about.environment, ...environmentsOf(element.id).map(edge => nameOf(model.elements[edge.targetId]))].filter(Boolean))].join(' · ');
        }
        const said = [...new Set([...interactions].filter(edge => edge.sourceId === element.id).map(edge => edge.attributes?.interactionLabel).filter(Boolean))].join(' · ');
        return said || (category === 'actor' && caseCount(element.id) ? `In ${many(caseCount(element.id), 'use case')}` : '');
    };
    const suggested = (category: Category) => !canLink ? [] : category === 'actor' ? choicesOf('actor').filter(element => caseCount(element.id))
        : category === 'setting' ? choicesOf('setting').slice(0, SUGGESTED_PLACES) : [];
    const picture = (category: Category, element: Element, index: number): ReactNode => category === 'actor' ? <PersonArtwork />
        : category === 'system' ? <SystemPicture model={model} id={element.id} index={index} /> : <PlaceArtwork variant={index} />;
    const shelf = (id: string) => ({ open: !folded.has(id), onToggle: () => setFolded(previous => { const next = new Set(previous); if (!next.delete(id)) next.add(id); return next; }) });
    const pickerFor = (category: Category, label: string) => picker === category && <NamePicker label={label} items={choicesOf(category)} nameOf={nameOf}
        noteOf={element => category === 'actor' && caseCount(element.id) ? `In ${many(caseCount(element.id), 'use case')}` : undefined}
        kinds={NEW[category].filter(option => model.registries?.kinds.some(kind => kind.name === option.kind))}
        disabled={busy} onPick={id => pick(category, id)} onNew={(kind, name) => create(category, kind, name)} onCancel={() => setPicker(undefined)} />;

    const childSystems = scopePath(scopeTree(model), system.id).at(-1)?.children ?? [];
    const count = linked.size + useCases.length;
    const contextCanvas = (inline?: boolean) => <div className={inline ? 'cx-canvas cx-canvas--inline' : 'cx-canvas'} aria-label={`Context diagram for ${system.name}`}>
        <ScopedContextDiagram key={`${system.id}:${[...interactions, ...settings].map(edge => edge.id).join(',')}`}
            model={model} system={system} links={[...interactions, ...settings]} systems={systemIds} label={nameOf}
            onExplore={(value: Parameters<NonNullable<DiagramEmbed['onExplore']>>[0]) => setSelectedId(value?.type === 'relationship'
                ? model.relationships.find(edge => edge.id === value.id)?.sourceId : value?.id)} />
    </div>;
    const rows = <>
        {!words && <Shelf title="Context diagram" note={diagram ? diagram.name : `${linked.size} linked`} {...shelf('diagram')}>
            {contextCanvas(true)}
        </Shelf>}
        {ROWS.map(({ category, title, add, empty }) => {
            const there = sources(linksOf[category]);
            const cards = there.filter(matching);
            const more = suggested(category).filter(matching);
            if (words && !cards.length && !more.length) return null;
            return <Shelf key={category} title={title} note={there.length ? String(there.length) : empty} {...shelf(category)}>
                <Rail label={title} per={PER_ROW}>
                    {cards.map((element, index) => <button key={element.id} type="button" className="el-system op-card" aria-pressed={selectedId === element.id}
                        onClick={() => { setPicker(undefined); setSelectedId(selectedId === element.id ? undefined : element.id); }}>
                        <span className={`el-cover ui-tone-${toneOf(index)}`}>{picture(category, element, index)}</span>
                        <strong>{nameOf(element)}</strong>{detailOf(category, element) && <small>{detailOf(category, element)}</small>}
                    </button>)}
                    {more.map((element, index) => <button key={element.id} type="button" className="el-system op-card cx-card--open" disabled={busy} onClick={() => pick(category, element.id)}>
                        <span className={`el-cover ui-tone-${toneOf(cards.length + index)}`}>{picture(category, element, cards.length + index)}</span>
                        <strong>{nameOf(element)}</strong>{detailOf(category, element) && <small>{detailOf(category, element)}</small>}<small>+ Add from the model</small>
                    </button>)}
                    {canLink && !words && <AddTile label={add} onAdd={() => { setSelectedId(undefined); setPicker(category); }} />}
                </Rail>
                {pickerFor(category, add)}
            </Shelf>;
        })}
        {useCases.length > 0 && useCases.some(item => matching(item.useCase)) && <Shelf title="Use cases" note={many(useCases.length, 'use case')} {...shelf('cases')}>
            <Rail label="Use cases" per={PER_ROW}>{useCases.filter(item => matching(item.useCase)).map((summary, index) => <button key={summary.useCase.id} type="button" className="el-system op-card"
                disabled={!onUseCase} onClick={() => onUseCase?.(summary.useCase.id)}>
                <span className={`el-cover ui-tone-${toneOf(3)}`}><UseCaseArtwork variant={index} mirrored={index % 2 === 1} people={Math.min(summary.people.length, 2)} /></span>
                <strong>{summary.useCase.name}</strong><small>{useCaseCaption(summary)}</small>
            </button>)}</Rail>
        </Shelf>}
        {!words && (childSystems.length > 0 || zooms.length > 0) && <Shelf title="Subsystems & parts" {...shelf('inside')}>
            <Rail label="Subsystems & parts" per={PER_ROW}>
                {childSystems.map((child, index) => <button key={child.root} type="button" className="el-system op-card" disabled={!onSystem} onClick={() => onSystem?.(child.root)}>
                    <span className={`el-cover ui-tone-${toneOf(index)}`}><SystemPicture model={model} id={child.root} index={index} /></span>
                    <strong>{child.name}</strong><small>System</small></button>)}
                {zooms.map((zoom, index) => <button key={zoom.label} type="button" className="el-system op-card" onClick={zoom.onOpen}>
                    <span className={`el-cover ui-tone-${toneOf(childSystems.length + index)}`}><SystemPicture model={model} id="" index={childSystems.length + index} /></span>
                    <strong>{zoom.label}</strong><small>{many(zoom.parts, 'part')}</small></button>)}
            </Rail>
        </Shelf>}
        {words && !count && <p className="op-note">Nothing by that name.</p>}
    </>;
    const tableRows = ROWS.flatMap(({ category, title }) => linksOf[category].filter(edge => matching(model.elements[edge.sourceId])).map(edge => {
        const element = model.elements[edge.sourceId];
        return {
            id: edge.id,
            cells: [
                <TableLink key="n" onOpen={() => setSelectedId(element.id)}>{nameOf(element)}</TableLink>,
                title,
                edge.attributes?.interactionLabel || detailOf(category, element) || '—',
                ...(canWrite ? [<button key="rm" type="button" className="op-link" disabled={busy} aria-label={`Remove ${nameOf(element)}`} onClick={() => void remove(edge, nameOf(element))}>Remove</button>] : []),
            ],
        };
    }));
    const table = tableRows.length > 0
        ? <Table columns={['Name', 'Kind', 'Description', ...(canWrite ? [''] : [])]} rows={tableRows} />
        : <p className="op-note">Nothing is linked to {system.name} yet.</p>;

    const [editingInteractionId, setEditingInteractionId] = useState<string | null>(null);
    const [interactionDraft, setInteractionDraft] = useState('');
    const saveInteractionLabel = async (edge: Relationship, label: string) => {
        const trimmed = label.trim();
        const side = (edge.attributes?.contextSide?.split('::').pop()?.replace(/^'|'$/g, '') as ContextSide | undefined)
            ?? (systemIds.has(edge.sourceId) ? ContextSide.ExternalSystem : ContextSide.Actor);
        await run(async () => {
            const deleted = await written(() => useModelStore.getState().deleteRelationship(edge.id));
            if (!deleted.success) return deleted;
            return written(() => useModelStore.getState().createRelationship({
                type: 'interactsInContext',
                contextSide: side,
                direction: 'incoming',
                sourceId: edge.sourceId,
                targetId: edge.targetId,
                ...(trimmed ? { interactionLabel: trimmed } : {}),
            }));
        }, 'Interaction updated.');
        setEditingInteractionId(null);
    };

    const selected = selectedId && selectedId !== system.id ? model.elements[selectedId] : undefined;
    const selectedLinks = selected ? [...interactions, ...settings].filter(edge => edge.sourceId === selected.id) : [];
    const place = selected && settings.some(edge => edge.sourceId === selected.id) ? selected : undefined;
    const taking = selected ? useCases.filter(item => item.people.some(person => person.id === selected.id)) : [];
    const panel = selected && <aside className="fm-panel" aria-label={`About ${nameOf(selected)}`}>
        <header><h2>{nameOf(selected)}</h2><button type="button" className="op-link" aria-label="Close" onClick={() => setSelectedId(undefined)}>✕</button></header>
        {selected.doc?.trim() ? <p className="cx-doc">{selected.doc.trim()}</p> : <p className="op-quiet">Nothing is written about it yet.</p>}
        {(selectedLinks.some(edge => edge.attributes?.interactionLabel) || (canWrite && selectedLinks.some(edge => edge.type.toLowerCase() === 'interactsincontext'))) && (
            <section aria-label="With the system">
                <h3>With {system.name}</h3>
                <ul>
                    {selectedLinks.filter(edge => edge.type.toLowerCase() === 'interactsincontext' || edge.attributes?.interactionLabel).map(edge => (
                        <li key={edge.id}>
                            {editingInteractionId === edge.id ? (
                                <form onSubmit={e => { e.preventDefault(); void saveInteractionLabel(edge, interactionDraft); }} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                                    <input
                                        aria-label="What is exchanged"
                                        value={interactionDraft}
                                        onChange={e => setInteractionDraft(e.target.value)}
                                        placeholder="e.g. Sets infusion rate"
                                        autoFocus
                                    />
                                    <button type="submit" className="op-link" disabled={busy}>Save</button>
                                    <button type="button" className="op-link" onClick={() => setEditingInteractionId(null)}>Cancel</button>
                                </form>
                            ) : (
                                <>
                                    <span>{edge.attributes?.interactionLabel || 'No exchange described yet.'}</span>
                                    {canWrite && edge.type.toLowerCase() === 'interactsincontext' && (
                                        <>
                                            {' '}
                                            <button
                                                type="button"
                                                className="op-link"
                                                disabled={busy}
                                                onClick={() => { setEditingInteractionId(edge.id); setInteractionDraft(edge.attributes?.interactionLabel ?? ''); }}
                                            >
                                                {edge.attributes?.interactionLabel ? 'Edit' : 'Describe exchange'}
                                            </button>
                                        </>
                                    )}
                                </>
                            )}
                        </li>
                    ))}
                </ul>
            </section>
        )}
        {taking.length > 0 && <section aria-label="Takes part in"><h3>Takes part in</h3><ul>{taking.map(({ useCase }) => <li key={useCase.id}>{onUseCase
            ? <button type="button" className="op-link" onClick={() => onUseCase(useCase.id)}>{useCase.name}</button> : useCase.name}</li>)}</ul></section>}
        {place && <section aria-label="Conditions there"><h3>Conditions there</h3>
            {environmentsOf(place.id).length ? <ul>{environmentsOf(place.id).map(edge => { const name = nameOf(model.elements[edge.targetId]); return <li key={edge.id}>{name}
                {canWrite && <button type="button" className="fm-remove" disabled={busy} aria-label={`Remove ${name}`} onClick={() => void remove(edge, name)}>×</button>}</li>; })}</ul> : <p className="op-quiet">Lighting, noise and the like. None yet.</p>}
            {pickerFor('environment', 'Add conditions')}
            {canWrite && picker !== 'environment' && <button type="button" className="op-link" onClick={() => setPicker('environment')}>+ Add conditions</button>}</section>}
        <footer><button type="button" className="op-link" onClick={() => useModelStore.getState().inspectElement(selected.id)}>Properties</button>
            {canWrite && selectedLinks.map((edge, index) => <button key={edge.id} type="button" className="op-link" disabled={busy} onClick={() => void remove(edge, nameOf(selected))}>Remove{selectedLinks.length > 1 ? ` ${index + 1}` : ''}</button>)}</footer>
    </aside>;

    return <div className="el-page op-page fm-page" aria-busy={busy}>
        <header className="op-hero">
            <div><p>{system.doc?.trim() || `Who uses ${system.name}, what it works with, and where it is used.`}</p></div>
            <span className="op-hero-art ui-tone-0"><SystemPicture model={model} id={system.id} index={1} /></span>
        </header>
        <div className="op-tools">
            {count >= SEARCHED_FROM && view !== 'diagram' && <SearchField value={query} onChange={setQuery} placeholder="Find a person, system, place or use case" />}
            <ViewSwitch
                views={['tiles', 'table', 'diagram'] as const}
                labels={{ tiles: 'Tiles', table: 'Table', diagram: 'Diagram' }}
                value={view}
                onChange={setView}
            />
            {targets.length > 1 && <select className="op-select" aria-label="Where this system is used in the model" value={boundary} onChange={event => setPlaceId(event.target.value)}>
                <option value="">Choose which use of it to add to…</option>{targets.map(item => <option key={item.id} value={item.id}>{nameOf(item)} in {model.elements[item.owner ?? '']?.name ?? item.package}</option>)}</select>}
            {diagramHref && <Link className="op-link" to={diagramHref}>{diagramSubject ? `Open the diagram of ${diagramSubject}` : diagram ? `Open “${diagram.name}”` : 'Open the saved diagram'}</Link>}
            {!diagram && onCreateDiagram && <button type="button" className="op-link" onClick={onCreateDiagram}>Save a context diagram</button>}
        </div>
        {notice && <p className="fm-notice" role={notice.error ? 'alert' : 'status'}>{notice.message}</p>}
        {!targets.length && <p className="op-note">The model says what {system.name} is, but has none yet, so nothing can be linked to it.{' '}
            {canWrite && <button type="button" className="op-link" disabled={busy} onClick={() => void run(async () => {
                await createNamedPart(system.shortName ?? system.id.split('::').at(-1)!, system.name, system.file);
                return { success: true };
            }, `${system.name} is ready to link to.`)}>Add one</button>}</p>}
        <div className={panel ? 'fm-with-panel' : undefined}>
            <div style={{ minWidth: 0 }}>{view === 'tiles' ? rows : view === 'table' ? table : contextCanvas()}
            {(onSystemUseCases || onClinical) && <p className="cx-next">
                {onSystemUseCases && <button type="button" className="el-primary" onClick={onSystemUseCases}>Next: what people do with it</button>}
                {onClinical && <button type="button" className="op-link" onClick={onClinical}>See the clinical work</button>}
            </p>}</div>
            {panel}
        </div>
    </div>;
}
