import { ContextSide, contextRelationTypes } from '@engine/browser';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { NewElementForm } from './NewElementForm';
import { ScopedContextDiagram } from './ScopedContextDiagram';
import type { DiagramEmbed } from '../diagram/diagram-embed-context';
import { operationalCatalog, type MemoModelDTO } from '@engine/browser';
import { scopePath, scopeTree } from '../lib/pathways';
import { elementUrl } from '../router';
import { confirmDialog } from '../components/AppDialogs';
import { ControlIcon } from '../components/TraceControls';
import { useModelStore, type RelationshipCreateInput } from '../store/model-store';

type Element = MemoModelDTO['elements'][string];
type Relationship = MemoModelDTO['relationships'][number];
type Category = 'actor' | 'system' | 'setting' | 'environment';
const headings = { actor: 'Actors', system: 'External systems', setting: 'Locations' };
const labels = { actor: 'actor', system: 'external system', setting: 'location', environment: 'environment' };

const creationKinds = { actor: ['MemoActor', 'User'], system: ['System'], setting: ['UseContext'], environment: ['UseEnvironment'] };

/** A tree the system has on a layer that nests, and how to open it. */
export interface ContextZoom { label: string; parts: number; onOpen: () => void }

export function GuidedContextSetup({ model, system, canWrite, diagram, diagramSubject, diagramHref, onCreateDiagram, onClinical, onSystemGoals, zooms = [] }: {
    model: MemoModelDTO; system: Element; canWrite: boolean; zooms?: readonly ContextZoom[];
    diagram?: { id: string; name: string }; diagramSubject?: string; diagramHref?: string;
    onCreateDiagram?: () => void; onClinical?: () => void; onSystemGoals?: () => void;
}) {
    const [view, setView] = useState<'diagram' | 'table'>('diagram');
    const [selection, setSelection] = useState<Parameters<NonNullable<DiagramEmbed['onExplore']>>[0]>();
    const [picker, setPicker] = useState<{ category: Category; settingId?: string }>();
    const [collapsed, setCollapsed] = useState<ReadonlySet<Category>>(new Set());
    const toggle = (category: Category) => setCollapsed(current => {
        const next = new Set(current);
        if (!next.delete(category)) next.add(category);
        return next;
    });
    const [candidateId, setCandidateId] = useState('');
    const [boundaryId, setBoundaryId] = useState('');
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState<{ error: boolean; message: string }>();
    const definitionOf = model.workspaceMembership?.definitionOf ?? {};
    const nameOf = (element: Element) => element.name === (element.shortName ?? element.id.split('::').at(-1))
        ? model.elements[definitionOf[element.id] ?? element.provenance?.classifier?.qualifiedName ?? '']?.name ?? element.name
        : element.name;
    const targets = system.isDefinition
        ? Object.entries(definitionOf).filter(([id, definition]) => definition === system.id && model.elements[id] && !model.elements[id].isDefinition)
            .map(([id]) => model.elements[id]).sort((a, b) => a.id.localeCompare(b.id))
        : [system];
    const scopeIds = new Set([system.id, ...targets.map(item => item.id)]);
    const relations = model.relationships.filter(edge => scopeIds.has(edge.targetId) && model.elements[edge.sourceId]);
    const types = contextRelationTypes(model.registries?.relationships);
    const interactions = relations.filter(edge => types.has(edge.type.split('::').pop()!.toLowerCase()));
    const settings = relations.filter(edge => edge.type.toLowerCase() === 'appliesincontext');
    const systemIds = new Set(['System', 'SystemOfSystems'].flatMap(kind => operationalCatalog(model, kind).map(element => element.id)));
    const forSetting = (id: string) => model.relationships.filter(edge => edge.sourceId === id
        && edge.type.toLowerCase() === 'situatedin' && model.elements[edge.targetId]);
    // A system that holds this one, as a definition or a usage of it, is its whole, not something outside it.
    const holds = (element: Element) => [element.id, definitionOf[element.id]].some(owner => owner
        && targets.some(target => target.id.startsWith(`${owner}::`) || target.owner === owner));
    const choices = picker ? [
        ...new Map((picker.category === 'actor' ? ['User', 'MemoActor', 'OperationalEntity']
            : picker.category === 'system' ? ['System', 'SystemOfSystems']
            : picker.category === 'setting' ? ['UseContext'] : ['UseEnvironment'])
            .flatMap(kind => operationalCatalog(model, kind)).map(element => [element.id, element])).values(),
    ].filter(element => !scopeIds.has(element.id)
        && !(picker.category === 'setting' ? settings : interactions).some(edge => edge.sourceId === element.id)
        && (!picker.settingId || !forSetting(picker.settingId).some(edge => edge.targetId === element.id))
        && (picker.category !== 'actor' || !systemIds.has(element.id))
        && !holds(element))
        .sort((a, b) => nameOf(a).localeCompare(nameOf(b))) : [];
    const settingIds = [...new Set(settings.map(edge => edge.sourceId))];
    const openPicker = (category: Category, settingId?: string) => {
        const linkedTargets = [...new Set([...interactions, ...settings].map(edge => edge.targetId))]
            .filter(id => targets.some(target => target.id === id));
        setBoundaryId(targets.length === 1 ? targets[0].id : linkedTargets.length === 1 ? linkedTargets[0] : '');
        setCandidateId('');
        setNotice(undefined);
        setPicker({ category, settingId });
    };
    const readyToWrite = () => {
        const state = useModelStore.getState();
        return canWrite && state.connected && !state.pinned && state.model === model;
    };
    const save = async (action: () => Promise<{ success: boolean; error?: string }>, success: string) => {
        setBusy(true);
        setNotice(undefined);
        try {
            const outcome = await action();
            setNotice(outcome.success ? { error: false, message: success }
                : { error: true, message: outcome.error ?? 'The change could not be saved.' });
            return outcome.success;
        } finally { setBusy(false); }
    };
    const linkContext = async (id: string, created = false) => {
        if (!picker) return;
        const current = useModelStore.getState();
        if (!current.connected || current.pinned || !current.model?.elements[id]) return;
        const request: RelationshipCreateInput | undefined = picker.settingId
            ? { type: 'situatedIn', direction: 'outgoing', sourceId: picker.settingId, targetId: id }
            : targets.some(target => target.id === boundaryId)
                ? { type: picker.category === 'setting' ? 'appliesInContext' : 'interactsInContext',
                    ...(picker.category === 'setting' ? {} : { contextSide: picker.category === 'system' ? ContextSide.ExternalSystem : ContextSide.Actor }),
                    direction: 'incoming', sourceId: id, targetId: boundaryId }
                : undefined;
        if (!request) return;
        if (await save(async () => {
            const result = await useModelStore.getState().createRelationship(request);
            return !result.success && created ? { ...result, error: `Created the item. Linking failed. ${result.error ?? 'Use Add link to retry.'}` } : result;
        }, created ? 'Item created and linked.' : 'Link added.')) {
            setPicker(active => active === picker ? undefined : active);
        } else if (created) {
            setCandidateId(id);
        }
    };
    const add = async (event: FormEvent) => {
        event.preventDefault();
        if (!picker || busy || !readyToWrite() || !choices.some(item => item.id === candidateId)) return;
        await linkContext(candidateId);
    };
    const remove = async (edge: Relationship, name: string) => {
        if (busy || !readyToWrite()) return;
        setBusy(true);
        try {
            if (!await confirmDialog({ title: `Remove ${name}?`, message: 'This removes the link. The element stays in the model.',
                confirmLabel: 'Remove link', danger: true }) || !readyToWrite()) return;
            await save(() => useModelStore.getState().deleteRelationship(edge.id), 'Link removed.');
        } finally { setBusy(false); }
    };
    const removeButton = (edge: Relationship, name: string) => canWrite && <button type="button"
        className="pathway-context-remove" aria-label={`Remove ${name}`} disabled={busy}
        onClick={() => void remove(edge, name)}>Remove</button>;

    const sections = [
        { category: 'actor' as const, icon: ControlIcon.person, rows: interactions.filter(edge => !systemIds.has(edge.sourceId)), empty: 'No actors linked.' },
        { category: 'system' as const, icon: ControlIcon.system, rows: interactions.filter(edge => systemIds.has(edge.sourceId)), empty: 'No external systems linked.' },
        { category: 'setting' as const, icon: ControlIcon.location, rows: settings, empty: 'No locations linked.' },
    ];
    const showLinkOptions = picker && (choices.length > 0 || (!picker.settingId && targets.length !== 1)
        || (picker.category === 'environment' && settingIds.length > 1));
    const form = picker && showLinkOptions && <div className="pathway-context-link-form">
        {picker.category === 'environment' && settingIds.length > 1 && <label>Location
            <select required value={picker.settingId} onChange={event => {
                setPicker({ category: 'environment', settingId: event.target.value });
                setCandidateId('');
            }}>
                {settingIds.map(id => <option key={id} value={id}>{nameOf(model.elements[id])}</option>)}
            </select>
        </label>}
        {!picker.settingId && targets.length > 1 && <label>System occurrence
            <select required value={boundaryId} onChange={event => setBoundaryId(event.target.value)}>
                <option value="">Choose where this system is used</option>
                {targets.map(item => <option key={item.id} value={item.id}>{item.id}</option>)}
            </select>
        </label>}
        {!picker.settingId && !targets.length && <p>Create an occurrence of this system before linking its context.</p>}
        {choices.length > 0 && <form onSubmit={add} aria-label={`Add ${labels[picker.category]}`}>
            <label>{`Choose an existing ${labels[picker.category]}`}
                <select required value={candidateId} onChange={event => setCandidateId(event.target.value)}>
                    <option value="">Select from the model</option>
                    {choices.map(item => <option key={item.id} value={item.id}>{nameOf(item)}{item.package ? ` · ${item.package}` : ''}</option>)}
                </select>
            </label>
            <button className="pathway-button pathway-button--primary" disabled={busy || !candidateId || (!picker.settingId && !boundaryId)}>Add link</button>
            <button type="button" className="pathway-button" disabled={busy} onClick={() => setPicker(undefined)}>Cancel</button>
        </form>}
    </div>;

    const environmentRows = settingIds.flatMap(forSetting);
    const addTools = [
        ...sections.map(({ category, icon, rows }) => ({ category, icon, count: new Set(rows.map(edge => edge.sourceId)).size })),
        { category: 'environment' as const, icon: ControlIcon.location, count: new Set(environmentRows.map(edge => edge.targetId)).size },
    ];
    const toolHint = { actor: 'People who use or are affected by the system.', system: 'Other systems it exchanges with.',
        setting: 'Where it is used, for example at home, in an operating room or in an EP lab.',
        environment: settingIds.length ? 'Conditions of use, such as lighting and noise.' : 'Add a location first.' };
    const toolName = (category: Category) => category === 'environment' ? 'Environments' : headings[category];
    const allCollapsed = sections.every(({ category }) => collapsed.has(category));
    const collapseAll = <button type="button" className="pathway-context-collapse-all"
        onClick={() => setCollapsed(allCollapsed ? new Set() : new Set(sections.map(({ category }) => category)))}>
        {allCollapsed ? 'Expand all' : 'Collapse all'}
    </button>;
    const groupToggle = (category: Exclude<Category, 'environment'>, icon: ReactNode, count: number) => <button type="button"
        className={`pathway-context-group-toggle pathway-context-tone--${category}`} aria-expanded={!collapsed.has(category)}
        onClick={() => toggle(category)}>
        <span className="pathway-context-chevron" aria-hidden="true" />
        <span aria-hidden="true">{icon}</span>{headings[category]}
        <span className="pathway-context-count" aria-label={`${count} links`}>{count}</span>
    </button>;
    const table = <div className="pathway-context-setup">
        <div className="pathway-context-setup-tools">{collapseAll}</div>
        {sections.map(({ category, icon, rows, empty }) => <section className="pathway-context-group" key={category} aria-label={headings[category]}>
            <header>{groupToggle(category, icon, rows.length)}</header>
            {!collapsed.has(category) && rows.length === 0 && <p className="pathway-context-empty">{empty}</p>}
            {!collapsed.has(category) && rows.length > 0 && <ul>{rows.map(edge => {
                const item = model.elements[edge.sourceId];
                const name = nameOf(item);
                const attributes = { ...model.elements[definitionOf[item.id] ?? item.provenance?.classifier?.qualifiedName ?? '']?.attributes, ...item.attributes };
                const details = category === 'setting'
                    ? [...new Set([attributes.careSetting, attributes.environment].filter(Boolean))].join(' · ')
                    : edge.attributes?.interactionLabel;
                return <li key={edge.id}>
                    <div className="pathway-context-row">
                        <div><button type="button" className="pathway-context-name" onClick={() => {
                            setPicker(undefined);
                            setSelection({ type: 'relationship', id: edge.id });
                        }}>{name}</button>{details && <small>{details}</small>}</div>
                        {removeButton(edge, name)}
                    </div>
                    {category === 'setting' && <div className="pathway-context-environments">
                        {forSetting(item.id).map(link => <div className="pathway-context-row" key={link.id}>
                            <span>{nameOf(model.elements[link.targetId])}</span>{removeButton(link, nameOf(model.elements[link.targetId]))}
                        </div>)}


                    </div>}
                </li>;
            })}</ul>}

        </section>)}
    </div>;

    const childSystems = scopePath(scopeTree(model), system.id).at(-1)?.children ?? [];
    const selectedEdge = selection?.type === 'relationship' ? model.relationships.find(edge => edge.id === selection.id) : undefined;
    const selectedElement = selection?.type === 'element' ? model.elements[selection.id] : undefined;
    const detail = selectedElement ?? system;
    const selectedLinks = selectedEdge ? [selectedEdge] : selectedElement
        ? [...interactions, ...settings].filter(edge => edge.sourceId === selectedElement.id)
        : [];
    const editableLinks = new Set([...interactions, ...settings, ...settings.flatMap(edge => forSetting(edge.sourceId))].map(edge => edge.id));

    return <div className="pathway-context-studio">
        <section className="pathway-context-studio-panel pathway-context-stage" aria-label="Context workspace">
            <header>
                <div><small className="pathway-context-studio-label">Direct context</small><h2>{system.name}</h2></div>
                <div className="pathway-context-add" role="group" aria-label="Context elements">
                    {addTools.map(({ category, icon, count }) => {
                        const content = <><span aria-hidden="true">{icon}</span><span className="pathway-context-add-count">{count}</span></>;
                        const tone = `pathway-context-tone--${category}`;
                        return canWrite
                            ? <button type="button" key={category} className={tone}
                                aria-label={`Add ${labels[category]}`} title={`Add ${labels[category]} (${count} linked). ${toolHint[category]}`}
                                disabled={busy || (category === 'environment' && !settingIds.length)} aria-pressed={picker?.category === category}
                                onClick={() => openPicker(category, category === 'environment' ? settingIds[0] : undefined)}>{content}</button>
                            : <span key={category} className={tone} title={`${toolName(category)}: ${count}`}
                                aria-label={`${toolName(category)}: ${count}`}>{content}</span>;
                    })}
                </div>
                <div className="pathway-context-view-switch" aria-label="Context view">
                    <button type="button" aria-pressed={view === 'diagram'} onClick={() => setView('diagram')}>Diagram</button>
                    <button type="button" aria-pressed={view === 'table'} onClick={() => setView('table')}>Table</button>
                </div>
                {diagramHref && <Link className="pathway-button" to={diagramHref}>{diagramSubject ? 'Open wider context diagram' : canWrite ? 'Edit authored diagram' : 'Open authored diagram'}</Link>}
            </header>
            {view === 'diagram' ? <div className="pathway-context-canvas" aria-label={`Direct context diagram for ${system.name}`}>
                <ScopedContextDiagram key={`${system.id}:${[...interactions, ...settings].map(edge => edge.id).join(',')}`}
                    model={model} system={system} links={[...interactions, ...settings]} systems={systemIds} label={nameOf}
                    onExplore={value => { setPicker(undefined); setSelection(value); }} />
            </div> : table}
            <footer className="pathway-context-actions">

                {!diagram && onCreateDiagram && <button className="pathway-button" type="button" onClick={onCreateDiagram}>Create context diagram</button>}
                {onSystemGoals && <button type="button" className="pathway-button" onClick={onSystemGoals}>Operational use cases</button>}
                {onClinical && <button type="button" className="pathway-button pathway-button--primary" onClick={onClinical}>Clinical use cases →</button>}
            </footer>
        </section>
        <aside className="pathway-context-studio-panel pathway-context-properties" aria-label="Context details">
            {notice && <p className="pathway-context-notice" role={notice.error ? 'alert' : 'status'}>{notice.message}</p>}
            {picker ? <>
                <h2>Add {labels[picker.category]}</h2>
                <p>{toolHint[picker.category]}</p>
                {form}
                <NewElementForm key={picker.category} model={model} kinds={creationKinds[picker.category]}
                    initiallyOpen={!choices.length} disabled={busy || (!picker.settingId && !boundaryId)}
                    preferredFile={picker.settingId ? model.elements[picker.settingId]?.file : (model.elements[boundaryId]?.file ?? system.file)}
                    addLabel={`Create new ${labels[picker.category]}`} saveLabel="Create and link"
                    onCreated={id => linkContext(id, true)} onCancel={() => { if (!choices.length) setPicker(undefined); }} />
            </> : <>
                <h2>{selectedEdge ? 'Interaction' : selectedElement ? 'Element' : 'Selected system'}</h2>
                <div className="pathway-context-properties-summary">
                    <strong>{selectedEdge ? selectedEdge.attributes?.interactionLabel || selectedEdge.type : nameOf(detail)}</strong>
                    {selectedEdge ? <p>{model.elements[selectedEdge.sourceId]?.name} → {model.elements[selectedEdge.targetId]?.name}</p>
                        : <><p>{detail.kind.replace(/([a-z])([A-Z])/g, '$1 $2')}</p>{detail.doc && <p>{detail.doc}</p>}</>}
                </div>
                {!selection && <>
                    {childSystems.length > 0 && <details open className="pathway-context-properties-section">
                        <summary>Owned systems ({childSystems.length})</summary>
                        {childSystems.map(child => <Link key={child.root} to={elementUrl(model.elements[child.root])}>{ControlIcon.system}{child.name}</Link>)}
                    </details>}
                    {zooms.length > 0 && <details open className="pathway-context-properties-section">
                        <summary>Inside this system</summary>
                        {zooms.map(zoom => <button type="button" key={zoom.label} onClick={zoom.onOpen}
                            title={`Open the ${zoom.label.toLowerCase()} read view of ${system.name}`}>
                            {ControlIcon.system}{zoom.label}<small style={{ marginLeft: 'auto' }}>{zoom.parts} {zoom.parts === 1 ? 'part' : 'parts'}</small>
                        </button>)}
                    </details>}
                    <details open className="pathway-context-properties-section">
                        <summary>Direct context links ({interactions.length + settings.length})</summary>
                        {(interactions.length > 0 || settings.length > 0) && <>
                            {collapseAll}
                            {sections.filter(({ rows }) => rows.length).map(({ category, icon, rows }) => <div key={category} className="pathway-context-link-group">
                                {groupToggle(category, icon, rows.length)}
                                {!collapsed.has(category) && <div className="pathway-context-chips">
                                    {rows.map(edge => <button type="button" key={edge.id} className={`pathway-context-tone--${category}`}
                                        onClick={() => setSelection({ type: 'relationship', id: edge.id })}>
                                        {nameOf(model.elements[edge.sourceId])}
                                    </button>)}
                                </div>}
                            </div>)}
                        </>}
                        {!interactions.length && !settings.length && <p>No context links for this system yet.</p>}
                        {diagramSubject && <p>For interactions recorded at the parent system, open its wider context diagram.</p>}
                    </details>
                </>}
                {selectedLinks.filter(edge => editableLinks.has(edge.id)).map(edge =>
                    <div className="pathway-context-row" key={edge.id}>
                        <span>{edge.attributes?.interactionLabel || model.elements[edge.sourceId]?.name}</span>
                        {removeButton(edge, model.elements[edge.sourceId]?.name ?? 'link')}
                    </div>)}
                {selection && <button type="button" className="pathway-button" onClick={() => setSelection(undefined)}>Show selected system</button>}
            </>}
        </aside>
    </div>;
}
