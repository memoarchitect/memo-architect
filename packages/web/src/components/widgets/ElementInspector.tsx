// Everything known of one element beside the list it was chosen from: its text, its properties and its links, the same
// on every page. `TabbedInspector` draws the frame; the properties and links are the profile's own editors.

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { kindAttributes, type MemoElement, type MemoModelDTO } from '@engine/browser';
import { isStaticViewer } from '../../config/feature-flags';
import { readModel } from '../../diagram/adapters/reading';
import { elementColor } from '../../lib/element-colors';
import { ontologyLabel } from '../../lib/ontology-labels';
import { elementUrl } from '../../router';
import { getRelationshipsForElement, useModelStore } from '../../store/model-store';
import { ElementAttributes } from '../../views/ElementAttributes';
import { ElementRelationships } from '../element-profile/ElementRelationships';
import { MarkdownDescription } from '../MarkdownDescription';
import { TabbedInspector, type InspectorTab } from '../ui-core';
import './widgets.css';

/** Links the element to one of a few others, chosen from a list. */
export interface LinkAction {
    /** The button: `+ Assign to component`. */
    label: string;
    /** What the list is of: its accessible name. */
    prompt: string;
    candidates: readonly MemoElement[];
    /** The relationship written, by its declared name. */
    type: string;
    /** `incoming` when the chosen element is where the link starts. */
    direction: 'outgoing' | 'incoming';
}

export interface ElementInspectorProps {
    elementId: string | undefined;
    /** The panel's accessible name. */
    label?: string;
    /** Over the description: what this page alone knows of the element (a risk's chain, a screen's picture). */
    header?: ReactNode;
    /** Links offered here; shown only where the model can be written. */
    links?: readonly LinkAction[];
    /** Further actions of the page's own. */
    actions?: ReactNode;
    /** Offer the element's full page. */
    openProfile?: boolean;
    /** Tabs after the three every element has. */
    extraTabs?: readonly InspectorTab[];
    tab?: string;
    onTab?: (id: string) => void;
    /** Shown when nothing is chosen. */
    empty?: ReactNode;
}

/** `+ Assign to component`: a failure mode is one of the component's; anything else is scoped to it. */
export function assignToComponent(model: MemoModelDTO, element: MemoElement, candidates: readonly MemoElement[]): LinkAction {
    const failure = readModel(model).is(element, 'FailureMode');
    return { label: '+ Assign to component', prompt: 'Assign to component', candidates, type: failure ? 'HasFailureMode' : 'ScopedTo', direction: failure ? 'incoming' : 'outgoing' };
}

/** `+ Link opens screen`: using this part of a screen opens the screen chosen. */
export const linkOpensScreen = (screens: readonly MemoElement[]): LinkAction =>
    ({ label: '+ Link opens screen', prompt: 'Target screen to open', candidates: screens, type: 'NavigatesTo', direction: 'outgoing' });

const first = (...values: (string | undefined)[]) => values.map(value => value?.trim()).find(Boolean) ?? '';

/** What an element says of itself: in short, in full, and why. */
export function describe({ doc, attributes }: MemoElement): { short: string; long: string; rationale: string } {
    return {
        short: first(attributes?.shortDescription, attributes?.summary),
        long: first(doc, attributes?.description, attributes?.text),
        rationale: first(attributes?.rationale, attributes?.rationaleText, attributes?.assumptionSummary),
    };
}

function Description({ model, element, header }: { model: MemoModelDTO; element: MemoElement; header?: ReactNode }) {
    const { short, long, rationale } = describe(element);
    // A kind that asks for a rationale says so when there is none.
    const asksWhy = kindAttributes(model.registries?.kinds ?? [], element.kind).some(({ attribute }) => attribute.name === 'rationale');
    return <div className="mw-description">
        {header}
        {short && <section aria-label="Short description"><h3>Short description</h3><p>{short}</p></section>}
        <section aria-label="Description"><h3>Description</h3>{long ? <MarkdownDescription value={long} writable={false} onSave={() => undefined} /> : <p className="mw-none">No description recorded.</p>}</section>
        {(rationale || asksWhy) && <section aria-label="Rationale"><h3>Rationale</h3>{rationale ? <p>{rationale}</p> : <p className="mw-none">No rationale recorded.</p>}</section>}
    </div>;
}

/** The one link being made: its list, and what came of it. */
function LinkMaker({ element, action, onDone }: { element: MemoElement; action: LinkAction; onDone: (message: string, linked: boolean) => void }) {
    const createRelationship = useModelStore(state => state.createRelationship);
    const [busy, setBusy] = useState(false);
    const link = async (id: string) => {
        setBusy(true);
        const [sourceId, targetId] = action.direction === 'outgoing' ? [element.id, id] : [id, element.id];
        const outcome = await createRelationship({ type: action.type, sourceId, targetId, direction: action.direction, selectedElementId: element.id });
        setBusy(false);
        onDone(outcome.success ? 'Linked.' : outcome.error ?? 'The link could not be made.', outcome.success);
    };
    return <select className="mw-link" aria-label={action.prompt} disabled={busy} value="" onChange={event => { if (event.target.value) void link(event.target.value); }}>
        <option value="" disabled>{action.prompt}…</option>
        {action.candidates.map(({ id, shortId, name }) => <option key={id} value={id}>{shortId ? `[${shortId}] ` : ''}{name}</option>)}
    </select>;
}

export function ElementInspector({ elementId, label = 'Element detail', header, links = [], actions, openProfile = true, extraTabs = [], tab, onTab, empty = 'Choose an element to see what is known of it.' }: ElementInspectorProps) {
    const model = useModelStore(state => state.model);
    const writable = useModelStore(state => state.connected && !state.pinned) && !isStaticViewer();
    const validation = useModelStore(state => state.validation);
    const navigate = useNavigate();
    const [linking, setLinking] = useState<string>();
    const [status, setStatus] = useState('');
    useEffect(() => { setLinking(undefined); setStatus(''); }, [elementId]);

    const element = elementId === undefined ? undefined : model?.elements[elementId];
    const related = useMemo(() => element ? getRelationshipsForElement(model, element.id) : [], [model, element]);
    const violations = useMemo(() => validation?.violations.filter(violation => violation.elementId === elementId) ?? [], [validation, elementId]);
    if (!model || !element) return <aside className="uc-inspector" aria-label={label}><p className="uc-empty">{empty}</p></aside>;

    const linkedBy = (action: LinkAction) => {
        const type = action.type.toLowerCase();
        return new Set(related.filter(link => link.type.toLowerCase() === type).map(link => action.direction === 'outgoing' ? link.targetId : link.sourceId));
    };
    const offered = writable ? links.map(action => {
        const already = linkedBy(action);
        return { ...action, candidates: action.candidates.filter(({ id }) => id !== element.id && !already.has(id)) };
    }).filter(({ candidates }) => candidates.length > 0) : [];
    const making = offered.find(action => action.label === linking);
    const profile = () => {
        const store = useModelStore.getState();
        store.selectElement(element.id);
        store.setActiveMode('catalog');
        store.setActiveView({ type: 'element-detail', elementId: element.id });
        navigate(elementUrl(element));
    };

    return <TabbedInspector label={label} title={element.name} subtitle={element.displayId ?? element.shortId}
        badge={{ label: ontologyLabel(model.registries, element.kind), color: elementColor(element, model) }} tab={tab} onTab={onTab}
        actions={<>
            {actions}
            {offered.map(({ label: name }) => <button key={name} type="button" className="ui-pill" aria-expanded={linking === name} onClick={() => { setStatus(''); setLinking(linking === name ? undefined : name); }}>{linking === name ? 'Cancel' : name}</button>)}
            {openProfile && <button type="button" className="ui-pill" onClick={profile}>Open profile</button>}
            {making && <LinkMaker element={element} action={making} onDone={(message, linked) => { setStatus(message); if (linked) setLinking(undefined); }} />}
            {status && <span role="status" className="mw-status">{status}</span>}
        </>}
        tabs={[
            { id: 'description', label: 'Description', content: <Description model={model} element={element} header={header} /> },
            { id: 'properties', label: 'Properties', content: <ElementAttributes element={element} model={model} writable={writable} violations={violations} /> },
            { id: 'relations', label: 'Relations', count: related.length, content: <ElementRelationships element={element} density="page"
                outgoing={related.filter(({ sourceId }) => sourceId === element.id)} incoming={related.filter(({ targetId }) => targetId === element.id)} /> },
            ...extraTabs,
        ]} />;
}
