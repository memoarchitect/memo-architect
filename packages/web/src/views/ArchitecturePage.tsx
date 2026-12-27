import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { indexKinds, kindConformsTo, toModelType, type LegalRelationshipOption, type MemoModelDTO, type MemoRelationship } from '@engine/browser';
import { AddTile } from '../components/ui/PageTiles';
import { confirmDialog } from '../components/AppDialogs';
import { Rail } from '../components/ui/Rail';
import { Shelf } from '../components/ui/Shelf';
import { toneOf } from '../components/ui/Cards';
import { functionMap, functionTraces } from '../lib/function-map';
import { addableKinds, placementTarget, type NestingLayer } from '../lib/layer-read-view';
import { architectureLayer, declarableKinds, nestedParts, placedParts, placementRule, placements, realizingIndex, systemFunctions, type ArchitectureLayer, type Given } from '../lib/part-map';
import { createNamedPart } from '../lib/named-part';
import type { GuideLayer } from '../lib/pathways';
import { relabelElement } from './templates/rename-element';
import { awaitRevisionAfter } from '../store/await-element';
import { useModelStore } from '../store/model-store';
import { AllocationPane } from './AllocationPane';
import { FunctionPicker } from './FunctionPicker';
import { PanelSection, TraceSections } from './FunctionPanel';
import { NewPart, PartDrawing, TraceTable, type NewKind } from './PartDrawing';
import { SystemArtwork } from './SystemArtwork';
import { declareInPart } from './templates/declare-in-part';
import { rootKinds, startTree } from './templates/start-tree';
import './explore-landing.css';
import '../components/ui/cards.css';
import './architecture-page.css';

type Element = MemoModelDTO['elements'][string];
type Show = 'all' | 'empty' | 'onward' | 'no-requirement' | 'untested';
const PER_ROW = 4.25;
const many = (count: number, one: string) => `${count} ${count === 1 ? one : `${one}s`}`;

/** How each layer's page reads. What it shows comes from the model and the method. */
const WORDS: Record<ArchitectureLayer, { about: string; row: string; add: string; one: string; source: string; given: string; empty: string; onward?: string; notOnward?: string }> = {
    logical: { about: 'The components that perform the functions, whatever they are built from.', row: 'Subsystems', add: 'Add a subsystem', one: 'component', source: 'function', given: 'Performs', empty: 'No function', onward: 'Built as', notOnward: 'Nothing built' },
    implementation: { about: 'The hardware and software designed for each component.', row: 'Hardware and software', add: 'Add a hardware or software group', one: 'item', source: 'component', given: 'Built for', empty: 'No component', onward: 'Goes into' },
    realization: { about: 'How each unit is put together: which software goes into which build, and what it is loaded on.', row: 'What gets put together', add: 'Add something to build', one: 'unit', source: 'item', given: 'Holds', empty: 'Empty', onward: 'Goes into' },
};

export interface ArchitecturePageProps {
    model: MemoModelDTO;
    layer: GuideLayer;
    kinds: readonly string[];
    /** The layers that nest, in method order: Logical, then Implementation. */
    nestingLayers: readonly (NestingLayer & { name: string })[];
    /** The relations the layer that places by allocation is read by. */
    placedBy: readonly string[];
    workspace: string; systemName: string; canWrite: boolean;
    page?: string; onPage: (page: string | undefined) => void;
    requested?: string; onSelection?: (id: string | undefined) => void;
    onOpenElsewhere: (id: string) => void;
    onFunctional?: () => void;
    /** The layer drawn as boxes and connections. */
    diagram: ReactNode;
}

export function ArchitecturePage(props: ArchitecturePageProps) {
    const { model, layer, kinds, nestingLayers, placedBy, workspace, systemName, canWrite, requested, onSelection, onPage } = props;
    const which = architectureLayer(layer); const words = WORDS[which];
    const page = props.page === 'allocation' || props.page === 'traces' || props.page === 'diagram' ? props.page : 'tree';
    const scopes = useModelStore(state => state.relationshipEndScopes);
    const logicalLayer = nestingLayers.find(item => !item.treeKinds?.length); const builtLayer = nestingLayers.find(item => item.treeKinds?.length);
    const logical = useMemo(() => logicalLayer && nestedParts(model, logicalLayer, workspace), [model, logicalLayer, workspace]);
    const built = useMemo(() => builtLayer && nestedParts(model, builtLayer, workspace), [model, builtLayer, workspace]);
    const tree = useMemo(() => which === 'logical' ? logical! : which === 'implementation' ? built! : placedParts(model, { placedBy, kinds }, nestingLayers, workspace),
        [which, logical, built, model, placedBy, kinds, nestingLayers, workspace]);
    const { map } = tree;
    const fns = useMemo(() => systemFunctions(model, workspace), [model, workspace]);
    const functionIds = useMemo(() => new Set(fns.functions.map(fn => fn.id)), [fns]);
    /** The top of Logical is the system: it is what the layer is about, not a part something is given to. */
    const systemId = which === 'logical' ? tree.nodeOf(workspace) ?? tree.parts[0]?.id : undefined;
    const isSystem = (id: string) => id === systemId;

    // ── What each part is given, and where it goes on to ──
    const given = useMemo(() => {
        const source = (id: string) => functionIds.has(id) ? model.elements[id] : undefined;
        const component = (id: string) => { const node = logical?.nodeOf(id); return node ? model.elements[node] : undefined; };
        const item = (id: string) => { const node = tree.nodeOf(id) ?? built?.nodeOf(id); return node ? model.elements[node] : undefined; };
        return which === 'logical' ? placements(model, tree, ['allocatedTo'], source)
            : which === 'implementation' ? placements(model, tree, ['realizedBy', 'allocatedTo'], id => source(id) ?? component(id))
            : placements(model, tree, placedBy, item);
    }, [model, which, tree, logical, built, functionIds, placedBy]);
    const componentsHold = useMemo(() => logical && which !== 'logical' ? placements(model, logical, ['allocatedTo'], id => functionIds.has(id) ? model.elements[id] : undefined).into : undefined, [model, logical, which, functionIds]);
    const builtHold = useMemo(() => built && which === 'logical' ? placements(model, built, ['allocatedTo'], id => functionIds.has(id) ? model.elements[id] : undefined).into : undefined, [model, built, which, functionIds]);
    const onward = useMemo(() => {
        const types = new Set((which === 'logical' ? ['realizedBy'] : placedBy).map(toModelType)); const index = new Map<string, Given[]>();
        for (const link of model.relationships) {
            const node = types.has(toModelType(link.type)) ? tree.nodeOf(link.sourceId) : undefined; const target = model.elements[link.targetId];
            if (node && target) (index.get(node) ?? index.set(node, []).get(node)!).push({ element: target, link });
        }
        return index;
    }, [model, which, tree, placedBy]);
    const receives = (id: string) => given.into.get(id) ?? [];
    /** Functions that sit on what a component is built as, without naming the component. */
    const throughBuilt = (id: string) => builtHold ? [...new Map((onward.get(id) ?? []).flatMap(({ element }) => (builtHold.get(built!.nodeOf(element.id) ?? '') ?? []).map(item => [item.element.id, { fn: item.element, on: element }] as const))).values()] : [];
    const traces = useMemo(() => {
        const reach = new Map<string, string[]>();
        for (const [id, items] of given.into) reach.set(tree.anchor(id), [...new Set(items.flatMap(({ element }) => [logical?.anchor(element.id) ?? element.id, ...(componentsHold?.get(element.id) ?? []).map(item => item.element.id)]))]);
        const read = functionTraces(model, reach);
        return (id: string) => read(tree.anchor(id));
    }, [model, given, tree, logical, componentsHold]);

    // ── What may be allocated here ──
    const relations = which === 'logical' ? ['allocatedTo'] : which === 'implementation' ? ['realizedBy'] : placedBy;
    const relationKey = relations.join();
    const rule = useMemo(() => placementRule(model, relationKey.split(','), kinds, scopes), [model, relationKey, kinds, scopes]);
    const registry = useMemo(() => indexKinds(model.registries?.kinds ?? []), [model.registries]);
    const sources = useMemo(() => {
        if (which === 'logical') return { map: fns.map, list: fns.functions.filter(fn => fn.id !== fns.map.whole?.id && (fns.map.trail(fn.id) || fns.map.areas.some(area => area.id === fn.id))) };
        if (which === 'implementation') return { map: logical!.map, list: logical!.parts.filter(part => part.id !== logical!.nodeOf(workspace)) };
        const list = [...new Map([...(built?.parts ?? []), ...tree.parts].filter(part => rule.gives(part.kind)).map(part => [part.id, part])).values()];
        const parents = new Map(list.map(part => { let at = built?.parts.includes(part) ? part.owner : undefined; at = at && (built?.nodeOf(at) ?? at); return [part.id, at] as const; }));
        return { map: functionMap(list, parents, true), list };
    }, [which, fns, logical, built, tree, rule, workspace]);
    const realizing = useMemo(() => which === 'logical' ? realizingIndex(model) : undefined, [model, which]);
    const where = (id: string): string | undefined => {
        const names = (given.at.get(id) ?? []).map(item => item.element.name);
        if (names.length) return names.join(', ');
        if (which === 'logical') {
            const straight = straightTo.get(id);
            if (straight) return `Straight to ${straight.join(', ')}`;
            const through = (realizing?.get(id) ?? []).find(fn => given.at.has(fn) || straightTo.has(fn));
            return through && `Through ${model.elements[through]?.name}`;
        }
        if (which === 'realization') for (let at = sources.map.parentOf(id); at; at = sources.map.parentOf(at)) if (given.at.has(at)) return `With ${model.elements[at].name}`;
        return undefined;
    };
    const straightTo = useMemo(() => {
        const index = new Map<string, string[]>();
        if (which === 'logical') for (const link of model.relationships) if (toModelType(link.type) === 'allocatedTo' && functionIds.has(link.sourceId) && !tree.nodeOf(link.targetId) && model.elements[link.targetId])
            index.set(link.sourceId, [...index.get(link.sourceId) ?? [], model.elements[link.targetId].name]);
        return index;
    }, [model, which, tree, functionIds]);
    // A top unit goes into nothing further, so only what comes from the layer above waits.
    const waiting = new Set(sources.list.filter(item => !sources.map.children(item.id).length && !where(item.id) && !(which === 'realization' && tree.nodeOf(item.id))).map(item => item.id));

    // ── The page's own state ──
    const [selectedId, setSelectedId] = useState<string>();
    const [areaId, setAreaId] = useState<string>();
    const [show, setShow] = useState<Show>('all');
    const [adding, setAdding] = useState<string>();
    const [folded, setFolded] = useState(false);
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
    const select = (id: string | undefined) => { setSelectedId(id); const area = id && map.areaOf(id); if (area) setAreaId(area); onSelection?.(id); };
    const selection = useRef<string>();
    selection.current = selectedId;
    const asked = requested && (tree.nodeOf(requested) ?? given.at.get(requested)?.[0]?.element.id);
    useEffect(() => { if (!asked) return; setSelectedId(asked); const area = map.areaOf(asked); if (area) setAreaId(area); }, [asked]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { setShow('all'); setAdding(undefined); setNotice(undefined); }, [page]);
    const selected = selectedId && tree.nodeOf(selectedId) ? model.elements[selectedId] : undefined;
    const area = map.areas.find(item => item.id === areaId) ?? map.areas[0];
    const drawn = map.whole ?? area;
    const writable = canWrite && !busy;

    const run = async (work: () => Promise<string | void>, done?: string) => {
        if (busy) return;
        setBusy(true); setNotice(undefined);
        try { const said = await work(); const text = said ?? done; if (text) setNotice({ text }); }
        catch (error) { setNotice({ text: error instanceof Error ? error.message : String(error), error: true }); }
        finally { setBusy(false); }
    };
    // The next write is checked against the source this one made, so each waits for the rebuilt model.
    const write = async (work: () => Promise<{ success: boolean; error?: string }>) => {
        const revision = useModelStore.getState().model?.revision;
        const result = await work();
        if (!result.success) throw new Error(result.error ?? 'It could not be saved.');
        await awaitRevisionAfter(revision);
    };
    const store = useModelStore.getState;
    /** Put the elements in one target, in one save. Answers the ones that were refused. */
    const put = async (sourceIds: readonly string[], targetId: string): Promise<readonly string[]> => {
        let refused: readonly string[] = sourceIds;
        await run(async () => {
            const target = model.elements[tree.anchor(targetId)], revision = useModelStore.getState().model?.revision;
            const requests = sourceIds.flatMap(id => {
                const relation = rule.relationFor(model.elements[id], target);
                return relation ? [{ type: relation.name, sourceId: id, targetId: target.id, direction: 'outgoing' as const }] : [];
            });
            const { created, failed } = await store().createRelationships(requests);
            refused = sourceIds.filter(id => !requests.some(request => request.sourceId === id) || failed.some(item => item.sourceId === id));
            if (created) await awaitRevisionAfter(revision);
            const saved = created === 1 ? model.elements[sourceIds.find(id => !refused.includes(id))!].name : many(created, words.source);
            const put = created ? `${saved} put in ${target.name}.` : '';
            if (refused.length) throw new Error([put, ...refused.map(id => `${model.elements[id].name}: ${failed.find(item => item.sourceId === id)?.error ?? `${target.name} cannot take it.`}`)].filter(Boolean).join(' '));
            return put;
        });
        return refused;
    };
    const unlink = async (link: MemoRelationship, name: string, from: string) => {
        if (!await confirmDialog({ title: `Remove ${name} from ${from}?`, message: 'Only the link is removed. Both stay in the model.', confirmLabel: 'Remove', danger: true })) return;
        await run(() => write(() => store().deleteRelationship(link.id)), 'Link removed.');
    };

    // ── Adding ──
    const familyOf = (part: Element) => layer.treeKinds?.find(kind => kindConformsTo(part.kind, kind, registry));
    const offered = useMemo(() => new Map<string, NewKind[]>(), [model.registries, kinds]);
    const kindsFor = (parent: Element): readonly NewKind[] => {
        if (which === 'realization' || model.elements[placementTarget(model, parent)]?.provenance?.declaration.writable === false) return [];
        if (!offered.has(parent.kind)) { const family = familyOf(parent); offered.set(parent.kind, addableKinds(model, parent, family ? [family] : kinds)); }
        const used = new Set(map.children(parent.id).map(child => child.kind));
        return [...offered.get(parent.kind)!].sort((a, b) => Number(used.has(b.name)) - Number(used.has(a.name)));
    };
    const systemNode = tree.parts.find(part => isSystem(part.id));
    const topKinds = useMemo(() => which === 'implementation' ? (layer.treeKinds ?? []).flatMap(kind => rootKinds(model, workspace, kind)) : which === 'realization' && adding === 'main' ? declarableKinds(model, kinds) : [],
        [adding, which, layer, model, workspace, kinds]);
    const addPart = (name: string, parentId: string, kind?: string) => void run(async () => {
        const before = selection.current;
        const result = await declareInPart(placementTarget(model, model.elements[tree.anchor(parentId)]), 'part', name, model.registries?.kinds.find(item => item.name === kind));
        if ('error' in result) throw new Error(result.error);
        // The new part is worked on next, unless the reader picked another while it was written.
        if (selection.current === before) select(result.id);
    }, `${name} added.`);
    const addTop = (name: string, kind?: string) => {
        if (which === 'logical') { if (systemNode) addPart(name, systemNode.id, kind); return; }
        const chosen = topKinds.find(item => item.name === kind);
        if (!chosen) return;
        void run(async () => {
            if (which === 'realization') { select(await createNamedPart(chosen.name, name, model.elements[workspace]?.file)); return; }
            const result = await startTree(workspace, name, chosen);
            if ('error' in result) throw new Error(result.error);
            select(result.id);
        }, `${name} added.`);
    };
    const canAddTop = writable && (which !== 'implementation' || topKinds.length > 0) && (which !== 'logical' || !!systemNode && kindsFor(systemNode).length > 0);

    // ── What the tree and table can be narrowed to ──
    const isLeaf = (id: string) => !map.children(id).length;
    const isEmpty = (id: string) => isLeaf(id) && !receives(id).length && !throughBuilt(id).length && !(which === 'realization' && built?.nodeOf(id));
    const tests: Record<Show, (id: string) => boolean> = {
        all: () => true, empty: isEmpty, onward: id => isLeaf(id) && !onward.get(id)?.length,
        'no-requirement': id => { const found = traces(id); return isLeaf(id) && !found.requirement.length && !found.placed.requirement.length; }, untested: id => traces(id).untested.length > 0,
    };
    const labels: [Show, string][] = page === 'traces' ? [['all', 'All'], ['no-requirement', 'No requirement'], ['untested', 'Requirement without a test']]
        : [['all', 'All'], ['empty', words.empty], ...(words.notOnward ? [['onward', words.notOnward] as [Show, string]] : [])];
    const listed = tree.parts.filter(part => !isSystem(part.id));
    const kindLabel = (part: Element) => registry.get(part.kind)?.label ?? part.kind;
    const holds = (id: string) => {
        const items = receives(id); const functions = items.filter(item => functionIds.has(item.element.id)).length; const others = items.length - functions;
        return [functions && many(functions, 'function'), others && many(others, which === 'implementation' ? 'component' : 'item')].filter(Boolean).join(', ');
    };
    const noteOf = (part: Element) => {
        const found = traces(part.id); const linked = found.requirement.length + found.risk.length + found.test.length; const through = isSystem(part.id) ? 0 : throughBuilt(part.id).length;
        return <>{holds(part.id) ? <small>{holds(part.id)}</small> : through ? <small>{many(through, 'function')} on what it is built as</small> : isEmpty(part.id) && !isSystem(part.id) && <small className="op-warn">{words.empty}</small>}
            {which === 'realization' ? <small>{kindLabel(part)}</small> : words.notOnward && isLeaf(part.id) && !onward.get(part.id)?.length && <small className="op-warn">{words.notOnward}</small>}
            {!!linked && <small>{many(linked, 'trace')}</small>}</>;
    };

    const tabs = <div className="ar-tabs" role="group" aria-label="View">{([['tree', 'Tree'], ['allocation', 'Allocation'], ['traces', 'Traces'], ['diagram', 'Diagram']] as const).map(([id, label]) =>
        <button key={id} type="button" className="op-pill" aria-pressed={page === id} onClick={() => onPage(id === 'tree' ? undefined : id)}>{label}{id === 'allocation' && waiting.size > 0 && <small> {waiting.size}</small>}</button>)}</div>;
    if (page === 'diagram') return <section className="ar-page ar-page--diagram" data-testid="architecture-page">{tabs}{props.diagram}</section>;

    // For a pick from the layer above, a unit can also be put on hardware that is not part of Realization yet.
    const targets = which === 'realization' ? [...tree.parts, ...(built?.parts ?? []).filter(part => !tree.nodeOf(part.id) && !rule.gives(part.kind))] : listed;
    const targetMap = which === 'realization' ? functionMap(targets, new Map(targets.map(part => [part.id, part.owner && built?.nodeOf(part.owner)])), true) : map;
    const subject = selected && model.elements[tree.anchor(selected.id)];
    const link = ({ definition, sourceId, targetId, direction }: LegalRelationshipOption) => void run(() => write(() => store().createRelationship({ type: definition.name, sourceId, targetId, direction, selectedElementId: subject?.id })), 'Link saved.');
    const row = (item: Given, open?: () => void, note?: string, from?: string) => <li key={item.link.id}>{open ? <button type="button" className="op-link" onClick={open}>{item.element.name}</button> : item.element.name}{note && <small>{note}</small>}
        {writable && from && <button type="button" className="fm-remove" aria-label={`Remove ${item.element.name}`} onClick={() => void unlink(item.link, item.element.name, from)}>×</button>}</li>;
    const openPart = (id: string) => { const node = tree.nodeOf(id); if (node) select(node); else props.onOpenElsewhere(id); };
    const parent = selected && map.parentOf(selected.id);
    const allocate = canWrite && <button type="button" className="op-link" onClick={() => onPage('allocation')}>Allocate {words.source}s</button>;
    const panel = selected && subject && <aside className="fm-panel" aria-label={`About ${selected.name}`}>
        <header>{parent ? <button type="button" className="op-link" onClick={() => select(parent)}>← {model.elements[parent].name}</button> : <span />}
            <button type="button" className="op-link" aria-label="Close" onClick={() => select(undefined)}>✕</button></header>
        <input key={`${selected.id}:${selected.name}`} className="fm-name" aria-label="Name" defaultValue={selected.name} readOnly={!writable}
            onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); if (event.key === 'Escape') { event.currentTarget.value = selected.name; event.currentTarget.blur(); } }}
            onBlur={event => { const name = event.currentTarget.value.trim(); if (name && name !== selected.name) void run(async () => { const { error } = await relabelElement(selected.id, name); if (error) throw new Error(error); }, 'Name saved.'); }} />
        <p className="op-quiet">{kindLabel(selected)}</p>
        {selected.doc?.trim() && <p>{selected.doc.trim()}</p>}
        {which !== 'realization' && !isLeaf(selected.id) && <PanelSection key={`parts-${selected.id}`} title="Made up of" rows={map.children(selected.id).map(part => <li key={part.id}><button type="button" className="op-link" onClick={() => select(part.id)}>{part.name}</button></li>)} />}
        {!isSystem(selected.id) && <PanelSection key={`given-${selected.id}`} title={words.given} extra={allocate} rows={[
            ...receives(selected.id).map(item => row(item, () => openPart(item.element.id), which === 'realization' ? kindLabel(item.element) : which === 'implementation' && functionIds.has(item.element.id) ? 'Function' : undefined, selected.name)),
            ...throughBuilt(selected.id).map(({ fn, on }) => <li key={`through-${fn.id}`} className="op-quiet">{fn.name}<small>On {on.name}, which it is built as</small></li>)]} />}
        {words.onward && !isSystem(selected.id) && ((onward.get(selected.id)?.length ?? 0) > 0 || which === 'logical') && <PanelSection key={`onward-${selected.id}`} title={words.onward} rows={(onward.get(selected.id) ?? []).map(item => row(item, () => openPart(item.element.id), undefined, selected.name))} />}
        <TraceSections key={`traces-${selected.id}`} model={model} element={subject} traces={traces(selected.id)} one={words.one} placedNote={on => `Through ${on.name}`} writable={writable}
            onLink={link} onRemove={(edge, name) => void unlink(edge, name, selected.name)} />
        <footer><button type="button" className="op-link" onClick={() => onPage('diagram')}>Show on the diagram</button>
            <button type="button" className="op-link" onClick={() => store().inspectElement(selected.id)}>Properties</button></footer>
    </aside>;
    const kept = tests[show];
    const areas = map.areas.filter(item => !isSystem(item.id));
    return <section className="ar-page" data-testid="architecture-page"><div className="ar-inner el-page op-page fm-page">
        {tabs}
        {notice && <p className="fm-notice" role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
        {page === 'allocation' ? <AllocationPane sourceTitle={which === 'logical' ? 'Functions' : which === 'implementation' ? 'Logical components' : 'Software and units'} source={words.source} sources={sources.list} sourceMap={sources.map}
            targetTitle={which === 'realization' ? 'Goes into' : `${layer.label} ${words.one}s`} targets={targets} targetMap={targetMap} where={where} waiting={waiting}
            holds={id => holds(id) || (throughBuilt(id).length ? `${many(throughBuilt(id).length, 'function')} on what it is built as` : 'Empty')} has={(target, source) => receives(target).some(item => item.element.id === source)}
            accepts={(source, target) => !!rule.relationFor(source, model.elements[tree.anchor(target.id)])} writable={canWrite} busy={busy} onPut={put}
            inUse={id => !!tree.nodeOf(id)} start={<p className="op-quiet">{which === 'logical' ? <>{systemName} has no functions yet. {props.onFunctional && <button type="button" className="op-link fm-inline" onClick={props.onFunctional}>Start its function tree</button>}</>
                : which === 'implementation' ? 'There are no logical components yet. Add them on Logical first.' : 'There is no software yet. Add it on Implementation first.'}</p>}
            onOpen={id => { if (tree.nodeOf(id)) { select(id); onPage(undefined); } else props.onOpenElsewhere(id); }} />
        : <>
            <div className="op-tools">
                <FunctionPicker label={`Find ${/^[aeio]/.test(words.one) ? 'an' : 'a'} ${words.one}`} functions={listed} where={map.trail} none={`No ${words.one} by that name.`} onPick={select} />
                <span role="group" aria-label={`Show ${words.one}s`}>{labels.map(([id, label]) => <button key={id} type="button" className="op-pill" aria-pressed={show === id} onClick={() => setShow(id)}>{label} <small>{listed.filter(part => tests[id](part.id)).length}</small></button>)}</span>
            </div>
            <Shelf title={words.row} note={String(areas.length)} open={!folded} onToggle={() => setFolded(value => !value)}><Rail label={words.row} per={PER_ROW}>
                {areas.map((item, index) => { const inside = map.within(item.id); const matching = show === 'all' ? 0 : inside.filter(entry => kept(entry.element.id)).length;
                    return <button key={item.id} type="button" className="el-system op-card" aria-pressed={map.whole ? !!selectedId && map.areaOf(selectedId) === item.id : item.id === area?.id}
                        onClick={() => { setAreaId(item.id); setAdding(undefined); select(map.whole ? item.id : undefined); }}>
                        <span className={`el-cover ui-tone-${toneOf(index)}`}><SystemArtwork compact variant={index} /></span>
                        <strong>{item.name}</strong><small>{inside.length > 1 ? which === 'realization' ? `${inside.length - 1} inside` : many(inside.length - 1, 'part') : which === 'realization' ? kindLabel(item) : 'No parts yet'}</small>
                        {show !== 'all' && <small className={matching ? 'op-warn' : ''}>{matching ? `${matching} to look at` : 'None here'}</small>}</button>; })}
                {canAddTop && (adding === 'main' ? <NewPart key={topKinds.length} label={words.add} kinds={which === 'logical' ? kindsFor(systemNode!) : topKinds} onSave={addTop} onDone={() => setAdding(undefined)} />
                    : <AddTile label={words.add} onAdd={() => setAdding('main')} />)}
            </Rail></Shelf>
            {!areas.length && <p className="op-note">{which === 'realization' ? 'Nothing is put together yet. Add the first build or the processor it runs on, then allocate software to it.' : `${systemName} has nothing in this layer yet.`}</p>}
            <div className={panel ? 'fm-with-panel' : undefined}>
                {drawn && (areas.length || map.whole) ? page === 'tree' ? <PartDrawing key={drawn.id} one={words.one} area={drawn} map={map} selectedId={selectedId} writable={writable} onSelect={select} onAdd={addPart} kindsFor={kindsFor}
                    kept={show === 'all' ? undefined : kept} adding={adding} setAdding={setAdding} noteOf={noteOf} />
                    : <TraceTable one={words.one} placedNote={`through its ${words.source}s`} area={drawn} map={map} traces={traces} kept={kept} selectedId={selectedId} onSelect={select} /> : <div />}
                {panel}
            </div></>}
    </div></section>;
}
