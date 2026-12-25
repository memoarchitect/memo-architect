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
// what changed since a git ref and what that change reaches. Each open item offers its rule's fix (`OpenItemFix`):
// Place under and Make precise happen here; the others go to the page where they live. Anything else that
// changes the architecture is the Edit page.
// ─────────────────────────────────────────────────────────────────────────────

import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { canonicalFunctionId, itemDefinitionId, type MemoElement, type MemoModelDTO, type RelationshipDefinitionDTO, type Violation } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { DiagramEmbedContext } from '../diagram/diagram-embed-context';
import { ElementChip } from '../components/ElementChip';
import { OpenItemFix, type FixDestination } from './OpenItemFix';
import { addableKinds, changeMarks, layerInterfaceOptions, projectDefinitions, siblingParts, connectionKindsBetween, connectionsAcrossLevels, crossLayerBadges, innerParts, interfaceOptions, partFilters, proposedConnections, shownOnly, layerOpenItems, layerTrees, placementForest, placementTarget, placementTree, roughConnections, systemParts, type LayerRulePlacement, type NestingLayer, type OpenRule, type ChangeReport, type RoughConnection } from '../lib/layer-read-view';
import { requestImpact } from '../store/ws-client';
import { changeMarkLegend, type DiagramBadge } from './templates/interconnection-view';
import { inSentence, ontologyLabel, withArticle } from '../lib/ontology-labels';
import { connectorLabelText } from './templates/interconnection-view';
import type { GuideLayer } from '../lib/pathways';
import { promptDialog } from '../components/AppDialogs';
import { declareInPart } from './templates/declare-in-part';
import { makePrecise } from './templates/make-precise';
import { confirmDialog } from '../components/AppDialogs';
import { LayerEditPanel } from './LayerEditPanel';
import { rootKinds, startTree, systemDefinition } from './templates/start-tree';
import type { DefinitionChoice } from './templates/make-precise';

const DiagramCanvas = lazy(() => import('./DiagramCanvas').then(module => ({ default: module.DiagramCanvas })));

/** A def picker's value for a definition named in the form, written first. */
const NEW = '__new__';

const STATUS_TEXT = { satisfied: 'Met', partly: 'Partly met', not: 'Not met', untested: 'Nothing to check' } as const;

/** The rule's reason, to its first sentence: the strip names the rule, the detail is one click away. */
const firstSentence = (text: string) => text.match(/^.*?[.!?](\s|$)/)?.[0].trim() ?? text;

export function LayerReadView({ model, layer, kinds, nestingLayers, workspace, systemName, canWrite, onEdit, placement: rulePlacement, onGo, onOpenElsewhere, requested }: {
    model: MemoModelDTO;
    layer: GuideLayer;
    kinds: readonly string[];
    /** The layers that nest, with their kinds: a layer placing by allocation starts from the system's parts in them. */
    nestingLayers?: readonly NestingLayer[];
    workspace: string;
    systemName: string;
    canWrite: boolean;
    onEdit?: () => void;
    /** Which rules this layer lists: those its steps name, and not those other layers' steps name (R11). */
    placement?: LayerRulePlacement;
    /** Takes the reader to the page where a fix lives (Allocate to…, Realize by…). */
    onGo?: (fix: FixDestination, violation: Violation) => void;
    /** Opens an element of another layer where it is modelled, selected: what a cross-layer tag counts. */
    onOpenElsewhere?: (elementId: string) => void;
    /** The element the page was opened on (the address's artifact): selected once, in the tree that draws it. */
    requested?: string;
}) {
    const validation = useModelStore(s => s.validation);
    const inspectElement = useModelStore(s => s.inspectElement);
    const inspectRelationship = useModelStore(s => s.inspectRelationship);
    const moveElementIntoPart = useModelStore(s => s.moveElementIntoPart);
    const createRelationship = useModelStore(s => s.createRelationship);
    const deleteRelationship = useModelStore(s => s.deleteRelationship);
    // Edit mode: the panel beside the canvas changes the selected box; Read mode only reads it.
    const [editing, setEditing] = useState(false);
    const tabs = useMemo(() => layerTrees(model, layer, workspace, kinds), [model, layer, workspace, kinds]);
    const [tabIndex, setTabIndex] = useState(0);
    // A tag that counts several elements of other layers, listed beside the drawing to open one.
    const [jump, setJump] = useState<{ from: string; label: string; targets: readonly string[] }>();
    const tab = tabs[Math.min(tabIndex, tabs.length - 1)];
    const placedBy = layer.placedBy?.length ? layer.placedBy : undefined;
    const placement = useMemo(() => placedBy && placementForest(model, systemParts(model, nestingLayers ?? [], workspace), placedBy, kinds),
        [model, placedBy, nestingLayers, workspace, kinds]);
    // A layer that places by allocation is drawn as a tree too, each target holding what is placed on it, so Show
    // only, the change marks and the export are the same as on every other read view.
    const placed = useMemo(() => placement ? placementTree(placement) : undefined, [placement]);
    const tree = placed ?? tab.tree;
    const itemKinds = placedBy ? kinds : tab.kinds;
    const rules = useMemo(() => layerOpenItems(model, validation, workspace, itemKinds, rulePlacement), [model, validation, workspace, itemKinds, rulePlacement]);
    const family = tab.kind ? tab.label.toLowerCase() : undefined;
    const viewId = `layer-read:${layer.name}:${tab.kind ?? ''}:${workspace}`;
    const sourceCoherence = useModelStore(s => s.sourceCoherence);
    const [message, setMessage] = useState<{ text: string; error?: boolean }>();
    const [placing, setPlacing] = useState<string>();
    const open = rules.reduce((sum, rule) => sum + rule.items.length, 0);
    // A placed box says how it is placed in what holds it; any other box counts what other layers allocate to it.
    const badges = useMemo(() => placed
        ? new Map([...placed.placedBy].map(([id, type]) => [id, [{ text: ontologyLabel(model.registries, type).toLowerCase() }]]))
        : tree ? crossLayerBadges(model, tree.parts.map(part => part.id), tab.kinds) : undefined,
        [model, tree, placed, tab.kinds]);
    // Open to the first level, as a reader first meets a system; the depth is view state, never written.
    const [opened, setOpened] = useState<{ depth: number }>(() => ({ depth: 1 }));
    const deepest = tree?.depth ?? 0;
    // The connectors a clicked line stands for; one opens in the inspector, several are listed.
    const [line, setLine] = useState<readonly string[]>();
    // The box a reader picked, and whether the drawing shows only what it connects to.
    const [selectedId, setSelectedId] = useState<string>();
    const [across, setAcross] = useState(false);
    // The selection is the app's too: the address carries it (`?element=`), so a link or a reload opens on the box.
    const storeSelection = useModelStore(s => s.selectedElementId);
    const hadSelection = useRef(false);
    useEffect(() => {
        const state = useModelStore.getState();
        if (selectedId && selectedId !== state.selectedElementId) useModelStore.setState({ selectedElementId: selectedId, selectedRelationshipId: null });
        if (!selectedId && hadSelection.current && state.selectedElementId) useModelStore.setState({ selectedElementId: null });
        hadSelection.current = Boolean(selectedId);
    }, [selectedId]);
    // The element the page was opened on is selected once; after that the app's selection leads.
    const consumed = useRef<string>();
    useEffect(() => {
        const opening = requested && consumed.current !== requested ? requested : undefined;
        const wanted = opening ?? storeSelection;
        if (!wanted || (!opening && wanted === selectedId)) return;
        // A tree is drawn from its roots' definitions: a root usage selected elsewhere is the box its definition is.
        const asDrawn = (parts: readonly MemoElement[] | undefined) => parts?.find(part => part.id === wanted
            || part.id === model.workspaceMembership?.definitionOf?.[wanted])?.id;
        const here = asDrawn(tree?.parts);
        if (here) { consumed.current = requested; if (here !== selectedId) setSelectedId(here); return; }
        // Opened on an element of another of this layer's trees (from another layer, or a link): show that tree.
        const holding = tabs.findIndex(candidate => asDrawn(candidate.tree?.parts));
        if (holding >= 0 && holding !== tabIndex) setTabIndex(holding);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [storeSelection, requested, tree, tabs]);
    const selected = selectedId && tree?.parts.some(part => part.id === selectedId) ? model.elements[selectedId] : undefined;
    const acrossLevels = useMemo(() => across && tree && selected ? connectionsAcrossLevels(model, tree, selected.id) : undefined,
        [across, tree, selected, model]);
    // What the drawing can be narrowed to, and the one chosen: view state, never written.
    const filters = useMemo(() => tree ? partFilters(model, tree) : [], [model, tree]);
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
    // The connection being made precise: a rough one, or a pair of siblings (`pair:` ids) with none between them yet.
    // A def field holds a definition's id, '' for the ontology's own, or NEW for one named in the form.
    const [precise, setPrecise] = useState<{ id: string; label: string; kind?: string; innerSource: string; innerTarget: string;
        portDef: string; newPortDef: string; interfaceDef: string; newInterfaceDef: string }>();
    const startPrecise = (id: string) => setPrecise({ id, label: '', innerSource: '', innerTarget: '', portDef: '', newPortDef: '', interfaceDef: '', newInterfaceDef: '' });
    // An open item's Make precise: the connection's source part selected, in Edit mode, with the form open.
    const makePreciseFrom = (id: string) => {
        const connection = rough.find(candidate => candidate.id === id);
        if (!connection) return;
        setLine(undefined); setAcross(false); setSelectedId(connection.sourceId); setEditing(true); startPrecise(id);
    };
    const [writingPrecise, setWritingPrecise] = useState(false);
    // The kinds other nesting layers hold: an interface between their ports is offered here last.
    const otherLayerKinds = useMemo(() => new Set((nestingLayers ?? []).filter(other => other.label !== layer.label).flatMap(other => other.kinds)), [nestingLayers, layer.label]);
    const explore = (selection: { type: 'element' | 'relationship'; id: string; members?: readonly string[] }) => {
        // In Edit mode the panel is the box's detail; the inspector opening as well would narrow the canvas.
        setJump(undefined);
        if (selection.type === 'element') { setLine(undefined); setSelectedId(selection.id); if (!editing) inspectElement(selection.id); return; }
        const members = selection.members?.length ? selection.members : [selection.id];
        if (members.length === 1 && !editing) { setLine(undefined); inspectRelationship(members[0]); return; }
        // A line's connections take the panel's place: the box it was on is no longer what is being changed.
        setSelectedId(undefined); setAcross(false); setLine(members);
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
        ...(placed ? ['Each box holds what is deployed to it, built into it or hosted by it; its tag says which.']
            : badges?.size ? ['A tag on a box counts what another layer allocates to it, or what it allocates to.'] : []),
        ...(marked ? [`Marked: what changed since ${since}, and what that change reaches; changed lines are drawn in the change colour.`] : []),
        ...(marked?.marks.removed.length ? [`Removed since ${since}: ${marked.marks.removed.join(', ')}.`] : []),
        ...(acrossLevels && selected ? [`Only ${selected.name}, what it connects to and what holds them.`] : []),
        ...(only ? [`Only the parts matching "${only.label}", and what holds them.`] : []),
    ], [badges, placed, acrossLevels, selected, only, marked, since]);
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
            const target = placementTarget(model, part);
            const result = await moveElementIntoPart(elementId, target);
            const partName = part.id === tree?.frameId ? systemName : part.name;
            setMessage(result.success ? { text: `Placed ${model.elements[elementId]?.name ?? 'the part'} under ${partName}.` } : { text: result.error ?? 'The part could not be placed.', error: true });
            // A moved box stays the one selected, at its new address.
            if (result.success && selectedId === elementId) setSelectedId(`${target}::${elementId.split('::').pop()}`);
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
            title: `Add ${withArticle(inSentence(kind.label))} to ${selected.name}`, label: 'Name', confirmLabel: 'Add',
            message: `Declared as ${kind.label} inside ${selected.name}.`,
        }))?.trim();
        if (!label) return;
        setAdding(true); setMessage(undefined);
        try {
            const outcome = await declareInPart(placementTarget(model, selected), 'part', label, kind);
            if ('error' in outcome) { setMessage({ text: outcome.error, error: true }); return; }
            // The new box is the one the reader works on next, unless they picked another while it was written.
            setSelectedId(current => (current === selected.id ? outcome.id : current));
            setMessage({ text: `Added ${label} inside ${selected.name}.` });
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
    /** A part's name as the drawing shows it: the frame is the system, not its definition. */
    const nameOrSystem = (id: string) => id === tree?.frameId && !tab.kind ? systemName : nameOf(id);
    const [deletingLink, setDeletingLink] = useState<string>();
    /** Delete one connection on a line, once the reader confirms; nothing else goes with it. */
    const removeLink = async (relationshipId: string) => {
        const relationship = relationshipsById.get(relationshipId);
        if (!relationship) return;
        const names = `${endName(relationship.sourceId)} → ${endName(relationship.targetId)}`;
        const confirmed = await confirmDialog({ title: `Delete the connection ${names}?`, confirmLabel: 'Delete', danger: true,
            message: 'Only this connection is removed. The result is compiled first, and nothing changes if it would not compile.' });
        if (!confirmed) return;
        setDeletingLink(relationshipId); setMessage(undefined);
        try {
            const outcome = await deleteRelationship(relationshipId);
            setMessage(outcome.success ? { text: `Deleted the connection ${names}.` } : { text: outcome.error ?? 'The connection could not be deleted.', error: true });
            if (outcome.success) setLine(current => { const left = current?.filter(id => id !== relationshipId); return left?.length ? left : undefined; });
        } finally {
            setDeletingLink(undefined);
        }
    };

    /** Write the ports, the interface and the binds for the connection being made precise, and remove the rough one. */
    const writePrecise = async (connection: RoughConnection) => {
        if (!precise || !tree) return;
        const option = layerInterfaceOptions(model, connection.sourceId, connection.targetId, otherLayerKinds).find(candidate => candidate.definition.name === precise.kind)
            ?? layerInterfaceOptions(model, connection.sourceId, connection.targetId, otherLayerKinds)[0];
        if (!option) return;
        const choice = (value: string, label: string): DefinitionChoice | undefined => value === NEW ? { newLabel: label.trim() } : value ? { id: value } : undefined;
        const definition = model.elements[systemDefinition(model, workspace)];
        setWritingPrecise(true); setMessage(undefined);
        try {
            const outcome = await makePrecise({
                sourceId: connection.sourceId, targetId: connection.targetId, option, label: precise.label.trim(),
                innerSourceId: precise.innerSource || undefined, innerTargetId: precise.innerTarget || undefined,
                portDefinition: choice(precise.portDef, precise.newPortDef), interfaceDefinition: choice(precise.interfaceDef, precise.newInterfaceDef),
                definitionScope: definition ? { package: definition.package ?? definition.id.slice(0, Math.max(0, definition.id.lastIndexOf('::'))), file: definition.file } : undefined,
                roughId: connection.id.startsWith('pair:') ? undefined : connection.id,
            });
            const done = outcome.written.length ? `Written: ${outcome.written.join(', ')}.` : 'Nothing was written.';
            setMessage(outcome.error ? { text: `${outcome.error} ${done}`, error: true } : { text: done });
            if (!outcome.error) { setPrecise(undefined); setLine(undefined); }
        } finally {
            setWritingPrecise(false);
        }
    };
    const preciseForm = (connection: RoughConnection) => {
        if (!precise || !tree) return null;
        const options = layerInterfaceOptions(model, connection.sourceId, connection.targetId, otherLayerKinds);
        if (options.length === 0) return <span className="layer-read-line-label">The ontology declares no interface between ports of these parts.</span>;
        const option = options.find(candidate => candidate.definition.name === precise.kind) ?? options[0];
        const portDefs = projectDefinitions(model, 'port', option.sourcePort.kind.name);
        const inside = (partId: string, field: 'innerSource' | 'innerTarget') => {
            const parts = innerParts(model, tree, partId);
            return parts.length > 0 && <label>Reaches inside {nameOf(partId)}{' '}
                <select value={precise[field]} onChange={event => setPrecise({ ...precise, [field]: event.target.value })}>
                    <option value="">{nameOf(partId)} itself</option>
                    {parts.map(part => <option key={part.id} value={part.id}>{part.name}</option>)}
                </select>
            </label>;
        };
        const picker = (label: string, field: 'portDef' | 'interfaceDef', named: 'newPortDef' | 'newInterfaceDef', base: string, defs: MemoElement[], noun: string) => <>
            <label>{label}{' '}
                <select value={precise[field]} onChange={event => setPrecise({ ...precise, [field]: event.target.value })}>
                    <option value="">{base} (as the kind types it)</option>
                    {defs.map(def => <option key={def.id} value={def.id}>{def.name}</option>)}
                    <option value={NEW}>New {noun}…</option>
                </select>
            </label>
            {precise[field] === NEW && <label>Name of the new {noun}{' '}
                <input value={precise[named]} required placeholder={`${nameOf(connection.sourceId)} ${noun === 'port def' ? 'port' : 'link'}`}
                    onChange={event => setPrecise({ ...precise, [named]: event.target.value })} />
            </label>}
        </>;
        const binds = [precise.innerSource && connection.sourceId, precise.innerTarget && connection.targetId].filter(Boolean).map(id => nameOf(id as string));
        const portName = precise.portDef === NEW ? precise.newPortDef.trim() || 'the new port def' : portDefs.find(def => def.id === precise.portDef)?.name ?? option.sourcePort.kind.label;
        const ready = precise.label.trim() && (precise.portDef !== NEW || precise.newPortDef.trim()) && (precise.interfaceDef !== NEW || precise.newInterfaceDef.trim());
        return <form className="layer-read-precise-form" aria-label={`Make ${nameOf(connection.sourceId)} → ${nameOf(connection.targetId)} precise`}
            onSubmit={event => { event.preventDefault(); void writePrecise(connection); }}>
            <label>Interface name{' '}
                <input value={precise.label} required placeholder={`${nameOf(connection.sourceId)} to ${nameOf(connection.targetId)}`} onChange={event => setPrecise({ ...precise, label: event.target.value })} />
            </label>
            {options.length > 1 && <label>Kind{' '}
                <select value={option.definition.name} onChange={event => setPrecise({ ...precise, kind: event.target.value, portDef: '', interfaceDef: '' })}>
                    {options.map(candidate => <option key={candidate.definition.name} value={candidate.definition.name}>{candidate.definition.label}</option>)}
                </select>
            </label>}
            {picker(`Port def (both ends${option.targetPort.conjugated ? ", the target's conjugated" : ''})`, 'portDef', 'newPortDef', option.sourcePort.kind.label, portDefs, 'port def')}
            {/* The project's interface defs are kinds above; here only a new one, specializing the kind chosen. */}
            {picker('Interface def', 'interfaceDef', 'newInterfaceDef', option.definition.label, [], 'interface def')}
            {inside(connection.sourceId, 'innerSource')}
            {inside(connection.targetId, 'innerTarget')}
            <p className="layer-read-rationale">Writes an out port ({portName}) on {nameOf(connection.sourceId)}, {option.targetPort.conjugated ? 'a conjugated' : 'an in'} port
                ({portName}) on {nameOf(connection.targetId)} and the {option.definition.label.toLowerCase()} between them{binds.length ? `, and a bind in ${binds.join(' and ')}` : ''}.
                {connection.id.startsWith('pair:') ? '' : ' The rough connection is removed once the interface is written.'}</p>
            <span className="layer-edit-buttons">
                <button type="submit" className="pathway-button" disabled={writingPrecise || !ready}>{writingPrecise ? 'Writing…' : 'Make precise'}</button>
                <button type="button" className="pathway-button" disabled={writingPrecise} onClick={() => setPrecise(undefined)}>Cancel</button>
            </span>
        </form>;
    };

    // An item as its label says it; a step as the function it performs, with the flow it is a step of.
    const itemLabel = (item: string) => { const id = itemDefinitionId(model, item); return (id && model.elements[id]?.name) || item; };
    const flowOwnerName = (id: string) => { const owner = model.elements[id]?.parentAction ?? model.elements[id]?.owner;
        return owner && model.elements[owner]?.construct === 'action' && canonicalFunctionId(model, id) !== id ? `${model.elements[owner].name}: ` : ''; };
    const proposalRow = (proposal: (typeof proposals)[number]) => {
        const key = `${proposal.sourceId}|${proposal.targetId}`;
        const kind = proposal.kinds.find(candidate => candidate.name === chosenKind[key]) ?? proposal.kinds[0];
        return <li key={key}>
            <span className="layer-read-proposal-parts">{nameOf(proposal.sourceId)} → {nameOf(proposal.targetId)}</span>
            {proposal.orderOnly ? <span className="layer-read-passes layer-read-passes--order">order only</span>
                : proposal.items.map(item => <span key={item} className="layer-read-passes">{itemLabel(item)}</span>)}
            <span className="layer-read-line-label" title={proposal.flows.map(flow => `${nameOf(flow.from)} → ${nameOf(flow.to)}`).join('\n')}>
                {proposal.flows.length === 1 ? `${flowOwnerName(proposal.flows[0].from)}${nameOf(proposal.flows[0].from)} → ${nameOf(proposal.flows[0].to)}` : `${proposal.flows.length} functional links`}</span>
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
                <OpenItemFix model={model} violation={violation} canWrite={canWrite} workspace={workspace} onOpen={inspectElement} onGo={onGo}
                    onNotice={notice => setMessage({ text: notice.message, error: notice.error })}
                    placeUnder={unplaced && tree && !placement ? <label className="layer-read-place">Place under{' '}
                        <select aria-label={`Place ${violation.elementName} under`} value="" disabled={placing === violation.elementId}
                            onChange={event => { if (event.target.value) void place(violation.elementId, event.target.value); }}>
                            <option value="">Choose a part…</option>
                            {tree.parts.map(part => <option key={part.id} value={part.id}>{part.id === tree.frameId && !tab.kind ? systemName : part.name}</option>)}
                        </select>
                    </label> : undefined}
                    onMakePrecise={rough.some(connection => connection.id === violation.elementId) ? () => makePreciseFrom(violation.elementId) : undefined} />
            </li>)}</ul>
        </details>
    </li>;

    return <section aria-label={`${layer.label} read view`} className="layer-read">
        <header className="layer-read-head">
            <div>
                <h2>{layer.label} architecture</h2>
                <p>{placement
                    ? `What ${systemName} is deployed and built as: each item holds what is placed on it.`
                    : family
                    ? `What realizes ${systemName} as ${family}s, nested as the model owns them. Open a box to see inside it.`
                    : `${systemName}: its parts in this layer, nested as the model owns them. Open a box to see inside it.`}</p>
            </div>
            <div className="layer-read-modes">
                {canWrite && !placement && <div role="group" aria-label="Mode" className="layer-read-mode">
                    <button type="button" aria-pressed={!editing} onClick={() => { setEditing(false); setPrecise(undefined); }}>Read</button>
                    <button type="button" aria-pressed={editing} onClick={() => setEditing(true)}>Edit</button>
                </div>}
                {onEdit && <button type="button" className="pathway-button" onClick={onEdit}>Edit page</button>}
            </div>
        </header>
        {tabs.length > 1 && <div role="tablist" aria-label={`${layer.label} trees`} className="pathway-operational-tabs layer-read-tabs">
            {tabs.map((candidate, index) => <button type="button" role="tab" key={candidate.kind ?? index} aria-selected={candidate === tab}
                onClick={() => { setTabIndex(index); setMessage(undefined); setLine(undefined); setJump(undefined); setSelectedId(undefined); setAcross(false); setOnlyId(''); }}>{candidate.label}</button>)}
        </div>}
        <section aria-label="Open items" className="layer-read-open">
            <h2>{open === 0 ? 'No open items' : `${open} open ${open === 1 ? 'item' : 'items'}${rules.length > 1 ? ` under ${rules.length} rules` : ''}`}</h2>
            {(!editing || !tree) && message && <p role={message.error ? 'alert' : 'status'} className={message.error ? 'layer-read-error' : 'layer-read-notice'}>{message.text}</p>}
            {editing
                // Folded to one line in Edit mode, there even with none, so an item resolved or added never moves the canvas.
                ? <details className="layer-read-folded"><summary>Show the open items</summary>{rules.length > 0 && <ul className="layer-read-rules">{rules.map(ruleRow)}</ul>}</details>
                : rules.length > 0 && <ul className="layer-read-rules">{rules.map(ruleRow)}</ul>}
        </section>
        {proposals.length > 0 && <section aria-label="Proposed connections" className="layer-read-open layer-read-proposals">
            <h2>{proposals.length} proposed {proposals.length === 1 ? 'connection' : 'connections'}</h2>
            <p className="layer-read-rationale">A functional flow passes between functions allocated to these parts, and nothing connects them yet. Accepting writes the connection in the part that holds both.</p>
            <ul>{proposals.filter(proposal => !proposal.orderOnly).map(proposalRow)}</ul>
            {proposals.some(proposal => proposal.orderOnly) && <details className="layer-read-folded">
                <summary>Order only ({proposals.filter(proposal => proposal.orderOnly).length}): one step follows another, and nothing named passes</summary>
                <ul>{proposals.filter(proposal => proposal.orderOnly).map(proposalRow)}</ul></details>}
        </section>}
        {placement && placement.length === 0
            ? <p className="layer-read-empty">Nothing of {systemName} is deployed or built yet. Add it on the Edit page.</p>
        : tree && (tree.parts.length > 1 || tab.kind || placed) ? <>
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
        {sourceCoherence && (
            <div
                role="alert"
                className="layer-read-error"
                style={{
                    margin: '0 0 10px', padding: '10px 14px', borderRadius: 8,
                    background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B', fontSize: 12,
                }}
            >
                <strong>Compile error — showing the last valid model.</strong>{' '}
                Edits are held until the source compiles cleanly
                {sourceCoherence.diagnostics[0]?.message ? `: ${sourceCoherence.diagnostics[0].message}` : '.'}
            </div>
        )}
        {marked && <p role="status" className="layer-read-notice layer-read-marks">Marked since {since}:{' '}
            {marked.marks.badges.size === 0 && marked.marks.links.size === 0 ? 'nothing drawn here changed or is affected.'
                : `${marked.marks.badges.size} ${marked.marks.badges.size === 1 ? 'box' : 'boxes'}, ${marked.marks.links.size} ${marked.marks.links.size === 1 ? 'connector' : 'connectors'}.`}
            {marked.marks.removed.length > 0 && ` Removed: ${marked.marks.removed.join(', ')}.`}
            {' '}{changeMarkLegend(marked.marks.badges, marked.marks.links).map(entry => <span key={entry.label} className="layer-read-mark-key">
                <span aria-hidden style={{ background: entry.color }} />{entry.label}</span>)}</p>}
        <div className="layer-read-body">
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
                        nodeBadges: shownBadges, markedRelationshipIds: marked?.marks.links, nesting: placed?.parentOf, openToDepth: acrossLevels || onlyIds ? allOpen : opened, exportNotes,
                        onExplore: explore, highlightIds: selected ? [selected.id] : undefined,
                        // A tag counting one element of another layer opens it there; one counting several lists them.
                        onBadge: onOpenElsewhere ? (elementId, badge) => {
                            const targets = badge.targets ?? [];
                            if (targets.length === 1) { onOpenElsewhere(targets[0]); return; }
                            setLine(undefined); setJump({ from: elementId, label: badge.text, targets });
                        } : undefined,
                        onDropOnto: editing && canWrite ? (elementId, targetId) => { if (targetId !== elementId) void place(elementId, targetId); } : undefined,
                    }}><DiagramCanvas key={canvasId} /></DiagramEmbedContext.Provider>
                </Suspense>
            </div>
            <aside aria-label="Selected part" className="layer-read-panel">
                {editing && message && <p role={message.error ? 'alert' : 'status'} className={message.error ? 'layer-read-error' : 'layer-read-notice'}>{message.text}</p>}
                {jump && <section aria-label="Open in another layer" className="layer-edit-section">
                    <header className="layer-read-panel-head"><h3>{model.elements[jump.from]?.name ?? systemName} · {jump.label}</h3>
                        <button type="button" aria-label="Close" className="layer-read-selected-close" onClick={() => setJump(undefined)}>×</button></header>
                    <ul>{jump.targets.flatMap(id => model.elements[id] ? [model.elements[id]] : []).map(element =>
                        <li key={element.id}><button type="button" className="layer-edit-row" onClick={() => onOpenElsewhere?.(element.id)}>
                            {element.name}<span className="layer-read-line-label">{ontologyLabel(model.registries, element.kind)}</span>
                        </button></li>)}</ul>
                </section>}
                {!selected ? !line && !jump && <p className="layer-edit-hint">{editing
                    ? 'Select a box to name, move or delete it; drop a box onto another to move it there. Select a line to see its connections.'
                    : 'Select a box to see what it connects to.'}</p> : <>
                    <div className="layer-read-panel-head">
                        <ElementChip model={model} element={selected} onClick={() => inspectElement(selected.id)} />
                        <button type="button" aria-label="Clear the selection" className="layer-read-selected-close"
                            onClick={() => { setSelectedId(undefined); setAcross(false); setPrecise(undefined); }}>×</button>
                    </div>
                    {tree.parentOf.get(selected.id) && <span className="layer-edit-hint">«{ontologyLabel(model.registries, selected.kind)}» · in {nameOrSystem(tree.parentOf.get(selected.id)!)}</span>}
                    {editing && canWrite && <LayerEditPanel key={selected.id} model={model} tree={tree} selected={selected} frameName={systemName} frameIsSystem={!tab.kind}
                        onSelect={setSelectedId} onMove={place} say={setMessage} />}
                    {editing && addable.length > 0 && <section aria-label="Add inside" className="layer-edit-section">
                        <h3>Add inside</h3>
                        <div className="layer-edit-buttons">{addable.map(kind => <button type="button" key={kind.name} className="pathway-button" disabled={adding}
                            onClick={() => void addInside(kind)}>+ {kind.label}</button>)}</div>
                    </section>}
                    <button type="button" className="pathway-button" aria-pressed={across} onClick={() => { setAcross(value => !value); setOnlyId(''); setLine(undefined); }}>
                        {across ? 'Back to the whole layer' : 'Show connections across levels'}</button>
                    {acrossLevels && <span className="layer-read-selected-note">{acrossLevels.neighbours.length === 0
                        ? `Nothing in this layer connects to ${selected.name}.`
                        : `${selected.name} connects to ${acrossLevels.neighbours.length} ${acrossLevels.neighbours.length === 1 ? 'part' : 'parts'}, each shown inside what holds it.`}</span>}
                    {editing && canWrite && siblingParts(tree, selected.id).length > 0 && <section aria-label="Interfaces" className="layer-edit-section">
                        <h3>Interface with…</h3>
                        {precise?.id.startsWith(`pair:${selected.id}|`) ? preciseForm({ id: precise.id, sourceId: selected.id, targetId: precise.id.split('|')[1] })
                            : <select aria-label={`Make an interface from ${selected.name} to`} value="" disabled={writingPrecise} onChange={event => {
                                const target = event.target.value;
                                if (!target) return;
                                // A rough connection between the two is the one the interface replaces.
                                const existing = rough.find(connection => connection.sourceId === selected.id && connection.targetId === target);
                                startPrecise(existing?.id ?? `pair:${selected.id}|${target}`);
                            }}>
                                <option value="">Choose a part beside it…</option>
                                {siblingParts(tree, selected.id).map(part => <option key={part.id} value={part.id}>{part.name}</option>)}
                            </select>}
                    </section>}
                    {editing && selectedRough.length > 0 && <section aria-label="Connections to make precise" className="layer-edit-section">
                        <h3>{selectedRough.length === 1 ? 'A connection' : `${selectedRough.length} connections`} without an interface</h3>
                        <ul>{selectedRough.map(connection => <li key={connection.id} className="layer-edit-stack">
                            <span>{nameOf(connection.sourceId)} → {nameOf(connection.targetId)}</span>
                            {precise?.id === connection.id ? preciseForm(connection)
                                : <button type="button" className="layer-edit-link" disabled={writingPrecise}
                                    onClick={() => startPrecise(connection.id)}>Make precise</button>}
                        </li>)}</ul>
                    </section>}
                </>}
                {line && <section aria-label="Connections on this line" className="layer-edit-section">
                    <header className="layer-read-panel-head"><h3>{line.length === 1 ? '1 connection' : `${line.length} connections`}</h3>
                        <button type="button" aria-label="Close" className="layer-read-selected-close" onClick={() => setLine(undefined)}>×</button></header>
                    <ul>{line.map(id => relationshipsById.get(id)).filter(relationship => !!relationship).map(relationship => {
                        const roughOne = rough.find(connection => connection.id === relationship.id);
                        return <li key={relationship.id} className="layer-edit-stack">
                            <button type="button" className="layer-edit-row" onClick={() => inspectRelationship(relationship.id)}>
                                {endName(relationship.sourceId)} → {endName(relationship.targetId)}
                                <span className="layer-read-line-label">{connectorLabelText(relationship, model) ?? ontologyLabel(model.registries, relationship.type)}</span>
                            </button>
                            {editing && canWrite && <span className="layer-edit-buttons">
                                {roughOne && precise?.id !== roughOne.id && <button type="button" className="layer-edit-link" disabled={writingPrecise}
                                    onClick={() => startPrecise(roughOne.id)}>Make precise</button>}
                                <button type="button" className="layer-edit-link layer-edit-danger-link" disabled={deletingLink === relationship.id}
                                    onClick={() => void removeLink(relationship.id)}>{deletingLink === relationship.id ? 'Deleting…' : 'Delete'}</button>
                            </span>}
                            {roughOne && precise?.id === roughOne.id && preciseForm(roughOne)}
                        </li>;
                    })}</ul>
                </section>}
            </aside>
        </div></> : family && tab.kind && !tab.roots.length && canWrite
            ? <StartTree key={tab.kind} model={model} systemId={workspace} systemName={systemName} family={family} kind={tab.kind}
                onStarted={id => { setEditing(true); setSelectedId(id); }} />
            : <p className="layer-read-empty">{family
            ? tab.roots.length ? `What realizes ${systemName} has no ${family} parts yet. Add them on the Edit page.`
                : `No ${family} realizes ${systemName} yet.`
            : `${systemName} has no parts in this layer yet. Add them on the Edit page.`}</p>}
    </section>;
}

/** An empty family tree: its root is named here and written beside the system's definition, with what it realizes. */
function StartTree({ model, systemId, systemName, family, kind, onStarted }: {
    model: MemoModelDTO; systemId: string; systemName: string; family: string; kind: string; onStarted: (id: string) => void;
}) {
    const kinds = useMemo(() => rootKinds(model, systemId, kind), [model, systemId, kind]);
    const [label, setLabel] = useState('');
    const [kindName, setKindName] = useState('');
    const [writing, setWriting] = useState(false);
    const [error, setError] = useState<string>();
    const chosen = kinds.find(candidate => candidate.name === kindName) ?? kinds[0];
    const start = async () => {
        if (!chosen || !label.trim()) return;
        setWriting(true); setError(undefined);
        try {
            const outcome = await startTree(systemId, label.trim(), chosen);
            if ('error' in outcome) setError(outcome.error); else onStarted(outcome.id);
        } finally {
            setWriting(false);
        }
    };
    return <form className="layer-read-start" aria-label={`Start the ${family} tree`} onSubmit={event => { event.preventDefault(); void start(); }}>
        <h2>Nothing realizes {systemName} in {family} yet</h2>
        <p>Start the tree: one root part, named by you, that {systemName} is realized by. You then add its parts here, the same way as on the Logical view.</p>
        {kinds.length === 0 ? <p className="layer-read-error">The ontology offers no {family} kind that {systemName} can hold.</p> : <>
            <label>Name of the {family} root
                <input value={label} required placeholder={`${systemName} ${family}`} onChange={event => setLabel(event.target.value)} />
            </label>
            {kinds.length > 1 && <label>Kind
                <select value={chosen?.name} onChange={event => setKindName(event.target.value)}>
                    {kinds.map(candidate => <option key={candidate.name} value={candidate.name}>{candidate.label}</option>)}
                </select>
            </label>}
            <button type="submit" disabled={writing || !label.trim()}>
                {writing ? 'Starting…' : `Start the ${family} tree`}</button>
            <p className="layer-read-rationale">Writes the root as a {chosen?.label.toLowerCase()} beside {systemName}'s definition, and {systemName} realized by it.</p>
        </>}
        {error && <p role="alert" className="layer-read-error">{error}</p>}
    </form>;
}
