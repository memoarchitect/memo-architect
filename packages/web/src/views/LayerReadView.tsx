// ─── A layer's read view ─────────────────────────────────────────────────────
//
// What every stakeholder opens a layer on: the chosen system's part tree within
// this one layer, drawn nested with no ports, the links between boxes rolled up
// to the boxes shown, and the layer's open items with each rule's status. A
// layer that nests families apart (Implementation: hardware, software) is read
// one tree at a time, each from the parts that realize the system. A layer that
// places by allocation (Realization: deploys to, builds into, hosted by) is read
// as each target holding what is placed on it, from the system's own parts.
// A selected box can be given a part of the layer's kinds, declared in the box
// (where Place under writes), can be shown with only what it connects to,
// across levels, and can have a rough connection made precise: ports, an
// interface and the binds that reach inside. The drawing can be narrowed to the
// parts of one kind, or holding one value, and what holds them, and can mark
// what changed since a git ref and what that change reaches. Placing a part that sits outside the tree is the fix its open
// item offers. Anything else that changes the architecture is the Edit page.
// ─────────────────────────────────────────────────────────────────────────────

import { lazy, Suspense, useMemo, useState, type ReactNode } from 'react';
import type { MemoModelDTO, RelationshipDefinitionDTO } from '@memoarchitect/tools/browser';
import { useModelStore } from '../store/model-store';
import { DiagramEmbedContext } from '../diagram/diagram-embed-context';
import { ElementChip } from '../components/ElementChip';
import { addableKinds, changeMarks, connectionKindsBetween, connectionsAcrossLevels, crossLayerBadges, innerParts, interfaceOptions, partFilters, proposedConnections, shownOnly, layerOpenItems, layerTrees, openItemKinds, placementForest, placementTarget, roughConnections, systemParts, type NestingLayer, type OpenRule, type PlacementNode, type ChangeReport, type RoughConnection } from '../lib/layer-read-view';
import { requestImpact } from '../store/ws-client';
import type { DiagramBadge } from './templates/interconnection-view';
import { ontologyLabel } from '../lib/ontology-labels';
import { connectorLabelText } from './templates/interconnection-view';
import type { GuideLayer } from '../lib/pathways';
import { promptDialog } from '../components/AppDialogs';
import { declareInPart } from './templates/declare-in-part';
import { makePrecise } from './templates/make-precise';

const DiagramCanvas = lazy(() => import('./DiagramCanvas').then(module => ({ default: module.DiagramCanvas })));

const STATUS_TEXT = { satisfied: 'Met', partly: 'Partly met', not: 'Not met', untested: 'Nothing to check' } as const;

/** The rule's reason, to its first sentence: the strip names the rule, the detail is one click away. */
const firstSentence = (text: string) => text.match(/^.*?[.!?](\s|$)/)?.[0].trim() ?? text;

export function LayerReadView({ model, layer, kinds, nestingLayers, workspace, systemName, canWrite, onEdit }: {
    model: MemoModelDTO;
    layer: GuideLayer;
    kinds: readonly string[];
    /** The layers that nest, with their kinds: a layer placing by allocation starts from the system's parts in them. */
    nestingLayers?: readonly NestingLayer[];
    workspace: string;
    systemName: string;
    canWrite: boolean;
    onEdit?: () => void;
}) {
    const validation = useModelStore(s => s.validation);
    const inspectElement = useModelStore(s => s.inspectElement);
    const inspectRelationship = useModelStore(s => s.inspectRelationship);
    const moveElementIntoPart = useModelStore(s => s.moveElementIntoPart);
    const createRelationship = useModelStore(s => s.createRelationship);
    const tabs = useMemo(() => layerTrees(model, layer, workspace, kinds), [model, layer, workspace, kinds]);
    const [tabIndex, setTabIndex] = useState(0);
    const tab = tabs[Math.min(tabIndex, tabs.length - 1)];
    const tree = tab.tree;
    const placedBy = layer.placedBy?.length ? layer.placedBy : undefined;
    const placement = useMemo(() => placedBy && placementForest(model, systemParts(model, nestingLayers ?? [], workspace), placedBy, kinds),
        [model, placedBy, nestingLayers, workspace, kinds]);
    const itemKinds = useMemo(() => placedBy ? openItemKinds(model, kinds, placedBy) : tab.kinds, [model, placedBy, kinds, tab.kinds]);
    const rules = useMemo(() => layerOpenItems(model, validation, workspace, itemKinds), [model, validation, workspace, itemKinds]);
    const family = tab.kind ? tab.label.toLowerCase() : undefined;
    const viewId = `layer-read:${layer.name}:${tab.kind ?? ''}:${workspace}`;
    const [message, setMessage] = useState<{ text: string; error?: boolean }>();
    const [placing, setPlacing] = useState<string>();
    const open = rules.reduce((sum, rule) => sum + rule.items.length, 0);
    const badges = useMemo(() => tree && !placement ? crossLayerBadges(model, tree.parts.map(part => part.id), tab.kinds) : undefined,
        [model, tree, placement, tab.kinds]);
    // Open to the first level, as a reader first meets a system; the depth is view state, never written.
    const [opened, setOpened] = useState<{ depth: number }>(() => ({ depth: 1 }));
    const deepest = tree?.depth ?? 0;
    // The connectors a clicked line stands for; one opens in the inspector, several are listed.
    const [line, setLine] = useState<readonly string[]>();
    // The box a reader picked, and whether the drawing shows only what it connects to.
    const [selectedId, setSelectedId] = useState<string>();
    const [across, setAcross] = useState(false);
    const selected = selectedId && tree?.parts.some(part => part.id === selectedId) ? model.elements[selectedId] : undefined;
    const acrossLevels = useMemo(() => across && tree && selected ? connectionsAcrossLevels(model, tree, selected.id) : undefined,
        [across, tree, selected, model]);
    // What the drawing can be narrowed to, and the one chosen: view state, never written.
    const filters = useMemo(() => tree && !placement ? partFilters(model, tree) : [], [model, tree, placement]);
    const [onlyId, setOnlyId] = useState('');
    const only = acrossLevels ? undefined : filters.find(filter => filter.id === onlyId);
    // Marks of what changed since a ref, measured by the change impact; view state, kept until cleared.
    const [changeRef, setChangeRef] = useState('');
    const [measuring, setMeasuring] = useState(false);
    const [measured, setMeasured] = useState<{ report: ChangeReport; target: string; commit: string }>();
    const marked = useMemo(() => measured && tree ? { ...measured, marks: changeMarks(model, tree, measured.report) } : undefined, [measured, tree, model]);
    const markChanges = async () => {
        if (!tree) return;
        setMeasuring(true); setMessage(undefined);
        try {
            const result = await requestImpact(changeRef.trim() || undefined);
            if (result.error || !result.report) { setMessage({ text: result.error ?? 'The change could not be measured.', error: true }); return; }
            setMeasured({ report: result.report, target: result.report.target, commit: result.report.base.commit });
        } catch (error) {
            setMessage({ text: error instanceof Error ? error.message : String(error), error: true });
        } finally {
            setMeasuring(false);
        }
    };
    const onlyIds = useMemo(() => only && tree ? shownOnly(model, tree, only.partIds) : undefined, [only, tree, model]);
    const addable = useMemo(() => selected && canWrite && !placement ? addableKinds(model, selected, tab.kinds) : [],
        [selected, canWrite, placement, model, tab.kinds]);
    const [adding, setAdding] = useState(false);
    // What the functional flows call for between parts nothing connects yet, with the connections the ontology allows.
    const proposals = useMemo(() => tree && !placement ? proposedConnections(model, tree).map(proposal => ({
        ...proposal, kinds: connectionKindsBetween(model, proposal.sourceId, proposal.targetId),
    })) : [], [model, tree, placement]);
    const [accepting, setAccepting] = useState<string>();
    const [chosenKind, setChosenKind] = useState<Record<string, string>>({});
    // The selected part's connections that no interface makes precise yet, and the one being made precise.
    const rough = useMemo(() => tree && !placement && canWrite ? roughConnections(model, tree) : [], [model, tree, placement, canWrite]);
    const selectedRough = selected ? rough.filter(connection => connection.sourceId === selected.id || connection.targetId === selected.id) : [];
    const [precise, setPrecise] = useState<{ id: string; label: string; kind?: string; innerSource: string; innerTarget: string }>();
    const [writingPrecise, setWritingPrecise] = useState(false);
    const explore = (selection: { type: 'element' | 'relationship'; id: string; members?: readonly string[] }) => {
        if (selection.type === 'element') { setLine(undefined); setSelectedId(selection.id); inspectElement(selection.id); return; }
        const members = selection.members?.length ? selection.members : [selection.id];
        if (members.length === 1) { setLine(undefined); inspectRelationship(members[0]); } else setLine(members);
    };
    /** A connector's end as a reader finds it on the drawing: a port with the part it is on. */
    const endName = (id: string) => {
        const end = model.elements[id];
        const owner = end?.construct === 'port' && end.owner ? model.elements[end.owner] : undefined;
        return end ? owner ? `${owner.name}.${end.name}` : end.name : id;
    };
    // Connections across levels draw on a canvas of their own, fully open, so the whole layer's folding is kept.
    const canvasId = acrossLevels && selected ? `${viewId}:across:${selected.id}` : only ? `${viewId}:only:${only.id}` : viewId;
    // What an exported file says beside its legend: what the tags count, and what the drawing is narrowed to.
    const since = marked ? `${marked.target} (${marked.commit.slice(0, 7)})` : '';
    const exportNotes = useMemo(() => [
        ...(badges?.size ? ['A tag on a box counts what another layer allocates to it, or what it allocates to.'] : []),
        ...(marked ? [`Marked: what changed since ${since}, and what that change reaches; changed lines are drawn in the change colour.`] : []),
        ...(marked?.marks.removed.length ? [`Removed since ${since}: ${marked.marks.removed.join(', ')}.`] : []),
        ...(acrossLevels && selected ? [`Only ${selected.name}, what it connects to and what holds them.`] : []),
        ...(only ? [`Only the parts matching "${only.label}", and what holds them.`] : []),
    ], [badges, acrossLevels, selected, only, marked, since]);
    // The read view's own tags with the change marks after them.
    const shownBadges = useMemo(() => {
        if (!marked) return badges;
        const merged = new Map<string, DiagramBadge[]>(badges ?? []);
        for (const [id, tags] of marked.marks.badges) merged.set(id, [...tags, ...(merged.get(id) ?? [])]);
        return merged;
    }, [badges, marked]);
    const allOpen = useMemo(() => ({ depth: Math.max(deepest, 1) }), [deepest, selectedId]);
    const relationshipsById = useMemo(() => new Map(model.relationships.map(relationship => [relationship.id, relationship])), [model]);

    const place = async (elementId: string, partId: string) => {
        const part = model.elements[partId];
        if (!part) return;
        setPlacing(elementId); setMessage(undefined);
        try {
            const result = await moveElementIntoPart(elementId, placementTarget(model, part));
            setMessage(result.success ? { text: `Placed ${model.elements[elementId]?.name ?? 'the part'} under ${part.name}.` } : { text: result.error ?? 'The part could not be placed.', error: true });
        } catch (error) {
            setMessage({ text: error instanceof Error ? error.message : String(error), error: true });
        } finally {
            setPlacing(undefined);
        }
    };

    /** Declare a part of `kind`, named by the reader, in the selected box: where Place under would write. */
    const addInside = async (kind: (typeof addable)[number]) => {
        if (!selected) return;
        const label = (await promptDialog({
            title: `Add ${kind.label.toLowerCase()} to ${selected.name}`, label: 'Name', confirmLabel: 'Add',
            message: `Declared as ${kind.label} inside ${selected.name}.`,
        }))?.trim();
        if (!label) return;
        setAdding(true); setMessage(undefined);
        try {
            const outcome = await declareInPart(placementTarget(model, selected), 'part', label, kind);
            setMessage('error' in outcome ? { text: outcome.error, error: true } : { text: `Added ${label} inside ${selected.name}.` });
        } finally {
            setAdding(false);
        }
    };

    /** Write the proposed connection in the common owner, of the one kind the ontology allows or the one chosen. */
    const accept = async (proposal: (typeof proposals)[number], kind: RelationshipDefinitionDTO) => {
        const key = `${proposal.sourceId}|${proposal.targetId}`;
        setAccepting(key); setMessage(undefined);
        try {
            const outcome = await createRelationship({ type: kind.name, sourceId: proposal.sourceId, targetId: proposal.targetId, direction: 'outgoing' });
            const names = `${model.elements[proposal.sourceId]?.name} and ${model.elements[proposal.targetId]?.name}`;
            setMessage(outcome.success ? { text: `Connected ${names} (${kind.label}).` } : { text: outcome.error ?? 'The connection could not be written.', error: true });
        } finally {
            setAccepting(undefined);
        }
    };
    const nameOf = (id: string) => model.elements[id]?.name ?? id.split('::').pop() ?? id;

    /** Write the ports, the interface and the binds for the connection being made precise. */
    const writePrecise = async (connection: RoughConnection) => {
        if (!precise || !tree) return;
        const option = interfaceOptions(model, connection.sourceId, connection.targetId).find(candidate => candidate.definition.name === precise.kind)
            ?? interfaceOptions(model, connection.sourceId, connection.targetId)[0];
        if (!option) return;
        setWritingPrecise(true); setMessage(undefined);
        try {
            const outcome = await makePrecise({
                sourceId: connection.sourceId, targetId: connection.targetId, option, label: precise.label.trim(),
                innerSourceId: precise.innerSource || undefined, innerTargetId: precise.innerTarget || undefined,
            });
            const done = outcome.written.length ? `Written: ${outcome.written.join(', ')}.` : 'Nothing was written.';
            setMessage(outcome.error
                ? { text: `${outcome.error} ${done}${outcome.written.length ? ' Finish the rest on the Edit page.' : ''}`, error: true }
                : { text: done });
            if (!outcome.error) setPrecise(undefined);
        } finally {
            setWritingPrecise(false);
        }
    };
    const preciseForm = (connection: RoughConnection) => {
        if (!precise || !tree) return null;
        const options = interfaceOptions(model, connection.sourceId, connection.targetId);
        if (options.length === 0) return <span className="layer-read-line-label">The ontology declares no interface between ports of these parts.</span>;
        const option = options.find(candidate => candidate.definition.name === precise.kind) ?? options[0];
        const inside = (partId: string, field: 'innerSource' | 'innerTarget') => {
            const parts = innerParts(model, tree, partId);
            return parts.length > 0 && <label>Reaches inside {nameOf(partId)}{' '}
                <select value={precise[field]} onChange={event => setPrecise({ ...precise, [field]: event.target.value })}>
                    <option value="">{nameOf(partId)} itself</option>
                    {parts.map(part => <option key={part.id} value={part.id}>{part.name}</option>)}
                </select>
            </label>;
        };
        const binds = [precise.innerSource && connection.sourceId, precise.innerTarget && connection.targetId].filter(Boolean).map(id => nameOf(id as string));
        return <form className="layer-read-precise-form" aria-label={`Make ${nameOf(connection.sourceId)} → ${nameOf(connection.targetId)} precise`}
            onSubmit={event => { event.preventDefault(); void writePrecise(connection); }}>
            <label>Interface name{' '}
                <input value={precise.label} required placeholder="Delivery status" onChange={event => setPrecise({ ...precise, label: event.target.value })} />
            </label>
            {options.length > 1 && <label>Kind{' '}
                <select value={option.definition.name} onChange={event => setPrecise({ ...precise, kind: event.target.value })}>
                    {options.map(candidate => <option key={candidate.definition.name} value={candidate.definition.name}>{candidate.definition.label}</option>)}
                </select>
            </label>}
            {inside(connection.sourceId, 'innerSource')}
            {inside(connection.targetId, 'innerTarget')}
            <p className="layer-read-rationale">Writes an out port ({option.sourcePort.kind.label}) on {nameOf(connection.sourceId)}, {option.targetPort.conjugated ? 'a conjugated' : 'an in'} port
                ({option.targetPort.kind.label}) on {nameOf(connection.targetId)} and
                the {option.definition.label.toLowerCase()} between them{binds.length ? `, and a bind in ${binds.join(' and ')}` : ''}. The connection stays.</p>
            <button type="submit" className="pathway-button" disabled={writingPrecise || !precise.label.trim()}>{writingPrecise ? 'Writing…' : 'Write the interface'}</button>
            <button type="button" className="pathway-button" disabled={writingPrecise} onClick={() => setPrecise(undefined)}>Cancel</button>
        </form>;
    };

    const proposalRow = (proposal: (typeof proposals)[number]) => {
        const key = `${proposal.sourceId}|${proposal.targetId}`;
        const kind = proposal.kinds.find(candidate => candidate.name === chosenKind[key]) ?? proposal.kinds[0];
        return <li key={key}>
            <span className="layer-read-proposal-parts">{nameOf(proposal.sourceId)} → {nameOf(proposal.targetId)}</span>
            <span className="layer-read-line-label" title={proposal.flows.map(flow => `${nameOf(flow.from)} → ${nameOf(flow.to)}`).join('\n')}>
                {proposal.flows.length === 1 ? `for the flow ${nameOf(proposal.flows[0].from)} → ${nameOf(proposal.flows[0].to)}` : `for ${proposal.flows.length} functional flows`}</span>
            {canWrite && (proposal.kinds.length === 0
                ? <span className="layer-read-line-label">The ontology declares no connector between these parts.</span>
                : <>
                    {proposal.kinds.length > 1 && <select aria-label={`Connection between ${nameOf(proposal.sourceId)} and ${nameOf(proposal.targetId)}`}
                        value={kind.name} onChange={event => setChosenKind(current => ({ ...current, [key]: event.target.value }))}>
                        {proposal.kinds.map(candidate => <option key={candidate.name} value={candidate.name}>{candidate.label}</option>)}
                    </select>}
                    <button type="button" className="pathway-button" disabled={accepting === key} onClick={() => void accept(proposal, kind)}>
                        {accepting === key ? 'Connecting…' : proposal.kinds.length === 1 ? `Accept as ${kind.label.toLowerCase()}` : 'Accept'}</button>
                </>)}
        </li>;
    };

    const ruleRow = (rule: OpenRule) => <li key={rule.ruleId} className="layer-read-rule">
        <details>
            <summary>
                <span className={`layer-read-status layer-read-status--${rule.status ?? 'open'}`}>{rule.status ? STATUS_TEXT[rule.status] : 'Open'}</span>
                <span className="layer-read-rule-text">{firstSentence(rule.description)}</span>
                <span className="layer-read-count">{rule.items.length}</span>
                <span className="layer-read-rule-id">{rule.ruleId}</span>
            </summary>
            <p className="layer-read-rationale">{rule.description}</p>
            <ul className="layer-read-items">{rule.items.map(({ violation, unplaced }) => <li key={violation.elementId}>
                {model.elements[violation.elementId]
                    ? <ElementChip model={model} element={model.elements[violation.elementId]} onClick={() => inspectElement(violation.elementId)} />
                    : <span>{violation.elementName}</span>}
                {unplaced && canWrite && tree && !placement && <label className="layer-read-place">Place under{' '}
                    <select aria-label={`Place ${violation.elementName} under`} value="" disabled={placing === violation.elementId}
                        onChange={event => { if (event.target.value) void place(violation.elementId, event.target.value); }}>
                        <option value="">Choose a part…</option>
                        {tree.parts.map(part => <option key={part.id} value={part.id}>{part.id === tree.frameId && !tab.kind ? systemName : part.name}</option>)}
                    </select>
                </label>}
            </li>)}</ul>
        </details>
    </li>;

    const placementItem = (node: PlacementNode): ReactNode => <li key={`${node.relationship ?? ''}:${node.element.id}`}>
        <span className="layer-place-row">
            <ElementChip model={model} element={node.element} onClick={() => inspectElement(node.element.id)} />
            {node.relationship && <span className="layer-place-relationship">{ontologyLabel(model.registries, node.relationship).toLowerCase()}</span>}
        </span>
        {node.children.length > 0 && <ul className="layer-place-tree">{node.children.map(placementItem)}</ul>}
    </li>;

    return <section aria-label={`${layer.label} read view`} className="layer-read">
        <header className="layer-read-head">
            <div>
                <h1>{layer.label} architecture</h1>
                <p>{placement
                    ? `What ${systemName} is deployed and built as: each item holds what is placed on it.`
                    : family
                    ? `What realizes ${systemName} as ${family}s, nested as the model owns them. Open a box to see inside it.`
                    : `${systemName}: its parts in this layer, nested as the model owns them. Open a box to see inside it.`}</p>
            </div>
            {onEdit && <button type="button" className="pathway-button" onClick={onEdit}>Edit</button>}
        </header>
        {tabs.length > 1 && <div role="tablist" aria-label={`${layer.label} trees`} className="pathway-operational-tabs layer-read-tabs">
            {tabs.map((candidate, index) => <button type="button" role="tab" key={candidate.kind ?? index} aria-selected={candidate === tab}
                onClick={() => { setTabIndex(index); setMessage(undefined); setLine(undefined); setSelectedId(undefined); setAcross(false); setOnlyId(''); }}>{candidate.label}</button>)}
        </div>}
        <section aria-label="Open items" className="layer-read-open">
            <h2>{open === 0 ? 'No open items' : `${open} open ${open === 1 ? 'item' : 'items'}`}</h2>
            {message && <p role={message.error ? 'alert' : 'status'} className={message.error ? 'layer-read-error' : 'layer-read-notice'}>{message.text}</p>}
            {rules.length > 0 && <ul className="layer-read-rules">{rules.map(ruleRow)}</ul>}
        </section>
        {proposals.length > 0 && <section aria-label="Proposed connections" className="layer-read-open layer-read-proposals">
            <h2>{proposals.length} proposed {proposals.length === 1 ? 'connection' : 'connections'}</h2>
            <p className="layer-read-rationale">A functional flow passes between functions allocated to these parts, and nothing connects them yet. Accepting writes the connection in the part that holds both.</p>
            <ul>{proposals.map(proposalRow)}</ul>
        </section>}
        {placement ? placement.length > 0
            ? <ul aria-label={`${layer.label} placement`} className="layer-place-tree layer-place-root">{placement.map(placementItem)}</ul>
            : <p className="layer-read-empty">Nothing of {systemName} is deployed or built yet. Add it on the Edit page.</p>
        : tree && (tree.parts.length > 1 || tab.kind) ? <>
        <div className="layer-read-depth">
            {deepest > 1 && !only && <div role="group" aria-label="Depth" className="layer-read-depth">
                <span>Open to</span>
                {Array.from({ length: deepest }, (_, index) => index + 1).map(level => <button type="button" key={level}
                    aria-pressed={Math.min(opened.depth, deepest) === level} onClick={() => setOpened({ depth: level })}>{level === deepest ? 'All' : `Level ${level}`}</button>)}
            </div>}
            <span className="layer-read-only">
                <label>Mark changes since{' '}
                    <input value={changeRef} placeholder="HEAD (uncommitted edits)" aria-label="Git ref to measure the change from"
                        onChange={event => setChangeRef(event.target.value)} />
                </label>
                <button type="button" disabled={measuring} onClick={() => void markChanges()}>{measuring ? 'Measuring…' : 'Mark'}</button>
                {marked && <button type="button" onClick={() => setMeasured(undefined)}>Clear marks</button>}
            </span>
            {filters.length > 0 && <label className="layer-read-only">Show only{' '}
                <select value={only?.id ?? ''} onChange={event => { setOnlyId(event.target.value); setAcross(false); setLine(undefined); }}>
                    <option value="">Everything</option>
                    {filters.map(filter => <option key={filter.id} value={filter.id}>{filter.label} ({filter.partIds.length})</option>)}
                </select>
            </label>}
        </div>
        {marked && <p role="status" className="layer-read-notice layer-read-marks">Marked since {since}:{' '}
            {marked.marks.badges.size === 0 && marked.marks.links.size === 0 ? 'nothing drawn here changed or is affected.'
                : `${marked.marks.badges.size} ${marked.marks.badges.size === 1 ? 'box' : 'boxes'}, ${marked.marks.links.size} ${marked.marks.links.size === 1 ? 'connector' : 'connectors'}.`}
            {marked.marks.removed.length > 0 && ` Removed: ${marked.marks.removed.join(', ')}.`}</p>}
        {selected && <section aria-label="Selected part" className="layer-read-selected">
            <ElementChip model={model} element={selected} onClick={() => inspectElement(selected.id)} />
            {addable.map(kind => <button type="button" key={kind.name} className="pathway-button" disabled={adding}
                onClick={() => void addInside(kind)}>+ {kind.label}</button>)}
            <button type="button" className="pathway-button" aria-pressed={across} onClick={() => { setAcross(value => !value); setOnlyId(''); setLine(undefined); }}>
                {across ? 'Back to the whole layer' : 'Show connections across levels'}</button>
            {acrossLevels && <span className="layer-read-selected-note">{acrossLevels.neighbours.length === 0
                ? `Nothing in this layer connects to ${selected.name}.`
                : `${selected.name} connects to ${acrossLevels.neighbours.length} ${acrossLevels.neighbours.length === 1 ? 'part' : 'parts'}, each shown inside what holds it.`}</span>}
            <button type="button" aria-label="Clear the selection" className="layer-read-selected-close"
                onClick={() => { setSelectedId(undefined); setAcross(false); setPrecise(undefined); }}>×</button>
        </section>}
        {selected && selectedRough.length > 0 && <section aria-label="Connections to make precise" className="layer-read-open layer-read-precise">
            <h2>{selectedRough.length === 1 ? 'A connection' : `${selectedRough.length} connections`} of {selected.name} without an interface</h2>
            <ul>{selectedRough.map(connection => <li key={connection.id}>
                <span className="layer-read-proposal-parts">{nameOf(connection.sourceId)} → {nameOf(connection.targetId)}</span>
                {precise?.id === connection.id ? preciseForm(connection)
                    : <button type="button" className="pathway-button" disabled={writingPrecise}
                        onClick={() => setPrecise({ id: connection.id, label: '', innerSource: '', innerTarget: '' })}>Make precise</button>}
            </li>)}</ul>
        </section>}
        {line && <section aria-label="Connections on this line" className="layer-read-line">
            <header><h2>{line.length} connections</h2><button type="button" aria-label="Close" onClick={() => setLine(undefined)}>×</button></header>
            <ul>{line.map(id => relationshipsById.get(id)).filter(relationship => !!relationship).map(relationship => <li key={relationship.id}>
                <button type="button" onClick={() => inspectRelationship(relationship.id)}>
                    {endName(relationship.sourceId)} → {endName(relationship.targetId)}
                    <span className="layer-read-line-label">{connectorLabelText(relationship, model) ?? ontologyLabel(model.registries, relationship.type)}</span>
                </button>
            </li>)}</ul>
        </section>}
        <div className="layer-read-canvas">
            <Suspense fallback={<p role="status">Opening the {layer.label.toLowerCase()} view…</p>}>
                <DiagramEmbedContext.Provider value={{
                    diagramId: canvasId, readOnly: true,
                    previewDiagram: {
                        id: canvasId, name: acrossLevels && selected ? `${selected.name} · connections across levels`
                            : `${systemName} · ${family ? tab.label : layer.label}${only ? ` · ${only.label}` : ''}`,
                        diagramType: 'ibd', viewKind: 'interconnection', viewpointId: '__model', auto: true,
                        properties: { autoPopulate: 'false', portDisplay: 'none', connectionDisplay: 'summary' },
                        elementIds: acrossLevels?.elementIds ?? onlyIds ?? tree.elementIds,
                    },
                    nodeBadges: shownBadges, markedRelationshipIds: marked?.marks.links, openToDepth: acrossLevels || onlyIds ? allOpen : opened, exportNotes,
                    onExplore: explore,
                }}><DiagramCanvas key={canvasId} /></DiagramEmbedContext.Provider>
            </Suspense>
        </div></> : <p className="layer-read-empty">{family
            ? tab.roots.length ? `What realizes ${systemName} has no ${family} parts yet. Add them on the Edit page.`
                : `No ${family} realizes ${systemName} yet. On the Edit page, link the ${family} that realizes it.`
            : `${systemName} has no parts in this layer yet. Add them on the Edit page.`}</p>}
    </section>;
}
