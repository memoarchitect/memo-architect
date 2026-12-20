// ─── Diagram table ───────────────────────────────────────────────────────────
//
// The table presentation of a diagram: one row per element, indented by depth,
// with a caret on any row that has children — a spreadsheet outline. Collapse
// state belongs to the canvas, so a block view's carries over from tree and
// containment.
//
// It is also where a diagram is authored from for now: a row can take a new
// element under it, and a trace or an allocation where the ontology allows one.
// A new element is written into its parent's body, so the source nests it the
// way the table shows it. A link goes through the same dialog and store action
// as every other relationship.
// ─────────────────────────────────────────────────────────────────────────────

import { useCallback, useMemo, useState } from 'react';
import { relationshipsOfType, type MemoElement, type MemoModelDTO, type RelationshipDefinitionDTO, type RelationshipDirection } from '@engine/browser';
import { AddRelationshipDialog } from '../components/AddRelationshipDialog';
import { awaitModelAfter, awaitSavedElement } from '../store/await-element';
import { requestRelationshipUpdate } from '../store/ws-client';
import { useModelStore } from '../store/model-store';
import type { CompositionTree } from './templates/composition-tree';
import { flattenBddRows } from './templates/bdd-table';
import {
    childKindOptions, declaredNameFor, defaultPlacement, linkCategory, linksByRow, placementWrites, rowLinkCategories,
    rowMayHold, targetMayHold, viewInsertionPoint, type RowLink, type StepPlacement, type TableLinkCategory,
} from './templates/table-authoring';
import { ontologyLabel } from '../lib/ontology-labels';

const INDENT = 18;
const LINE = '#E5E5E0';
const MUTED = '#5B6470';
const COLUMNS = 7;

const smallButton = {
    padding: '1px 6px', border: '1px solid #C9CFD6', borderRadius: 3, background: '#FFFFFF', color: '#374151',
    fontSize: 11, cursor: 'pointer', lineHeight: '16px',
} as const;

/** The add controls stay in view however wide the link columns grow. */
const stickyEnd = { position: 'sticky' as const, right: 0, borderLeft: `1px solid ${LINE}` };

/** Where a new row is going: under a row, or in a package when the view has no single parent. */
type AddTarget = { parent?: MemoElement; packageName?: string; file?: string };

export function BddTableView({
    tree, expanded, definitions, onToggle, onInspect, model, diagramId, readOnly, childScope, onExpand, ariaLabel, notice, unorderedIds,
}: {
    tree: CompositionTree;
    expanded: ReadonlySet<string>;
    definitions?: ReadonlyMap<string, MemoElement>;
    onToggle: (id: string) => void;
    onInspect?: (id: string) => void;
    /** With a model, rows can be authored; a read-only surface passes `readOnly`. */
    model?: MemoModelDTO;
    diagramId?: string;
    readOnly?: boolean;
    childScope?: 'hierarchy' | 'flow';
    onExpand?: (id: string) => void;
    ariaLabel?: string;
    /** Something the view reports about its rows, which its graph mode shows on the canvas. */
    notice?: string;
    /** Steps the flow does not order yet; each can be placed from its row. */
    unorderedIds?: ReadonlySet<string>;
}) {
    const connected = useModelStore(s => s.connected);
    const endScopes = useModelStore(s => s.relationshipEndScopes);
    const createModelElement = useModelStore(s => s.createModelElement);
    const createRelationship = useModelStore(s => s.createRelationship);
    const addElementToDiagram = useModelStore(s => s.addElementToDiagram);

    const [adding, setAdding] = useState<AddTarget | null>(null);
    const [draftName, setDraftName] = useState('');
    const [draftKind, setDraftKind] = useState('');
    // A step's place in its flow, encoded for a select: `none`, `start` or `after:<id>`.
    const [draftOrder, setDraftOrder] = useState('none');
    const [placing, setPlacing] = useState<MemoElement | null>(null);
    const [linking, setLinking] = useState<{ element: MemoElement; category: TableLinkCategory } | null>(null);
    const [status, setStatus] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);

    const registries = model?.registries;
    const authorable = Boolean(model && registries && !readOnly && connected);
    const noun = childScope === 'flow' ? 'step' : 'element';

    const rows = useMemo(() => flattenBddRows(tree, expanded), [tree, expanded]);
    const links = useMemo(() => (model && registries ? linksByRow(model, registries) : new Map<string, Record<TableLinkCategory, RowLink[]>>()), [model, registries]);

    // Legality is per kind, and a table has far fewer kinds than rows, redrawn on every keystroke in the add form.
    const categoriesByKind = useMemo(() => new Map<string, Set<TableLinkCategory>>(), [registries, endScopes]);
    const categoriesOf = (kind: string) => {
        let categories = categoriesByKind.get(kind);
        if (!categories) categoriesByKind.set(kind, categories = rowLinkCategories({ kind }, registries!, endScopes));
        return categories;
    };

    const childrenOf = useCallback((parent: MemoElement | undefined) =>
        (parent ? tree.childrenMap.get(parent.id) ?? [] : tree.roots)
            .map(id => tree.elements.get(id))
            .filter((element): element is MemoElement => Boolean(element)), [tree]);

    const kindOptions = useMemo(() => {
        if (!adding || !registries) return [];
        const anchor = adding.parent ?? tree.elements.get(tree.roots[0]);
        return anchor ? childKindOptions(anchor, childrenOf(adding.parent), registries, childScope ?? 'hierarchy') : [];
    }, [adding, registries, tree, childScope, childrenOf]);

    const encode = (placement: StepPlacement) => (placement.kind === 'after' ? `after:${placement.afterId}` : placement.kind);
    const decode = (value: string): StepPlacement => (value.startsWith('after:')
        ? { kind: 'after', afterId: value.slice('after:'.length) } : { kind: value === 'start' ? 'start' : 'none' });
    const parentOf = (id: string) => [...tree.childrenMap].find(([, children]) => children.includes(id))?.[0];
    const stepSiblings = (parent: MemoElement | undefined, except?: string) =>
        childrenOf(parent).map(element => element.id).filter(id => id !== except);

    const openAdd = (target: AddTarget) => {
        setStatus(null); setDraftName(''); setDraftKind(''); setPlacing(null); setAdding(target);
        setDraftOrder(encode(childScope === 'flow' ? defaultPlacement(stepSiblings(target.parent)) : { kind: 'none' }));
    };

    const openPlace = (step: MemoElement) => {
        const parentId = parentOf(step.id);
        setStatus(null); setAdding(null); setPlacing(step);
        setDraftOrder(encode(defaultPlacement(stepSiblings(parentId ? tree.elements.get(parentId) : undefined, step.id))));
    };

    /** Write the successions that put a step in its place, each against the model the previous one produced. */
    const placeStep = async (stepId: string, siblings: string[], placement: StepPlacement) => {
        const current = useModelStore.getState().model;
        const writes = placementWrites(stepId, siblings, current ? relationshipsOfType(current, 'succession') : [], placement);
        if (writes.move) {
            const before = useModelStore.getState().model;
            const moved = await requestRelationshipUpdate({ ...writes.move, diagramId });
            if (!moved.success) throw new Error(moved.error ?? 'The order could not be changed.');
            await awaitModelAfter(before);
        }
        for (const link of writes.create) {
            const before = useModelStore.getState().model;
            const created = await createRelationship({
                type: 'succession', ...link, direction: 'outgoing', selectedElementId: stepId, diagramId,
            });
            if (!created.success) throw new Error(created.error ?? 'The order could not be written.');
            await awaitModelAfter(before);
        }
    };

    const submitPlace = async () => {
        const step = placing;
        if (!step) return;
        const parentId = parentOf(step.id);
        const siblings = stepSiblings(parentId ? tree.elements.get(parentId) : undefined, step.id);
        setPlacing(null);
        setStatus({ tone: 'info', text: `Placing ${step.name}…` });
        try {
            await placeStep(step.id, siblings, decode(draftOrder));
            setStatus({ tone: 'info', text: `Placed ${step.name} in the flow.` });
        } catch (error) {
            setStatus({ tone: 'error', text: error instanceof Error ? error.message : String(error) });
        }
    };

    const submitAdd = async () => {
        if (!adding || !model) return;
        const label = draftName.trim();
        const kind = kindOptions.find(option => option.name === draftKind) ?? kindOptions[0];
        if (!label || !kind) return;
        const { parent } = adding;
        const scopeId = parent?.id ?? adding.packageName;
        const qualify = (name: string) => (scopeId ? `${scopeId}::${name}` : name);
        const shortName = declaredNameFor(label, name => Boolean(model.elements[qualify(name)]));
        if (!shortName) {
            setStatus({ tone: 'error', text: `"${label}" has no letters or digits to name the ${noun} from.` });
            return;
        }
        const file = parent?.file ?? adding.file;
        const siblings = stepSiblings(parent);
        const placement = childScope === 'flow' ? decode(draftOrder) : { kind: 'none' as const };
        const id = createModelElement({
            id: qualify(shortName), shortName, name: label, kind: kind.name, construct: kind.construct.replace(/\s*def$/, '').trim() as MemoElement['construct'],
            layer: kind.layer, doc: '', attributes: {}, file: file ?? '',
            ...(scopeId ? { package: scopeId } : {}),
        } as Omit<MemoElement, 'id'> & { id: string; package?: string });
        setAdding(null);
        if (parent) onExpand?.(parent.id);
        setStatus({ tone: 'info', text: `Writing ${label}…` });
        try {
            const saved = await awaitSavedElement(id);
            // A view listing its elements explicitly does not gain a new one by itself.
            const diagram = useModelStore.getState().model?.diagrams?.find(candidate => candidate.id === diagramId);
            if (diagramId && diagram?.elementIds && !diagram.elementIds.includes(saved)) addElementToDiagram(diagramId, saved);
            if (placement.kind !== 'none' && siblings.length > 0) {
                setStatus({ tone: 'info', text: `Placing ${label} in the flow…` });
                await placeStep(saved, siblings, placement);
            }
            setStatus({ tone: 'info', text: `Added ${label} to ${file}.` });
        } catch (error) {
            setStatus({ tone: 'error', text: error instanceof Error ? error.message : String(error) });
        }
    };

    const confirmLink = async (request: { type: string; sourceId: string; targetId: string; direction: RelationshipDirection }) => {
        const element = linking?.element;
        setLinking(null);
        if (!element) return;
        setStatus({ tone: 'info', text: 'Writing the link…' });
        const outcome = await createRelationship({ ...request, selectedElementId: element.id, diagramId });
        setStatus(outcome.success
            ? { tone: 'info', text: `Linked ${element.name} in ${outcome.sourceFile ?? 'the model'}.` }
            : { tone: 'error', text: outcome.error ?? 'The link could not be created.' });
    };

    const offeredLink = useCallback((definition: RelationshipDefinitionDTO, direction: RelationshipDirection) =>
        Boolean(linking) && linkCategory(definition) === linking!.category
            && rowMayHold(definition, direction, linking!.element, endScopes), [linking, endScopes]);
    const allowedTarget = useCallback((definition: RelationshipDefinitionDTO, direction: RelationshipDirection, target: MemoElement) =>
        targetMayHold(definition, direction, target, endScopes), [endScopes]);

    const header = { padding: '6px 10px', textAlign: 'left' as const, fontWeight: 600, fontSize: 11, color: '#374151', background: '#F0F0ED', borderBottom: `1px solid ${LINE}`, borderRight: `1px solid ${LINE}`, position: 'sticky' as const, top: 0, zIndex: 1 };
    const cell = { padding: '4px 10px', fontSize: 12, borderBottom: `1px solid ${LINE}`, borderRight: `1px solid ${LINE}`, whiteSpace: 'nowrap' as const };

    const orderSelect = (siblings: string[]) => (
        <select aria-label={`Place the ${noun} in the flow`} value={draftOrder} onChange={event => setDraftOrder(event.target.value)}
            title="Where the step goes in the order the flow runs"
            style={{ fontSize: 12, padding: '2px 4px', border: '1px solid #C9CFD6', borderRadius: 3, maxWidth: 220 }}>
            <option value="none">Not ordered</option>
            <option value="start">First</option>
            {siblings.map(id => (
                <option key={id} value={`after:${id}`}>After {tree.elements.get(id)?.name ?? id}</option>
            ))}
        </select>
    );

    const placeForm = (step: MemoElement, depth: number) => {
        const parentId = parentOf(step.id);
        const siblings = stepSiblings(parentId ? tree.elements.get(parentId) : undefined, step.id);
        return (
            <tr key={`${step.id}:place`} data-table-place-form="true" style={{ background: '#F4FBF9' }}>
                <td colSpan={COLUMNS} style={{ ...cell, paddingLeft: 10 + depth * INDENT + 22 }}>
                    <form style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                        onSubmit={event => { event.preventDefault(); void submitPlace(); }}>
                        <span style={{ fontSize: 12, color: MUTED }}>Place {step.name}</span>
                        {orderSelect(siblings)}
                        <button type="submit" disabled={draftOrder === 'none'} style={smallButton}>Place</button>
                        <button type="button" onClick={() => setPlacing(null)} style={smallButton}>Cancel</button>
                    </form>
                </td>
            </tr>
        );
    };

    const addForm = (depth: number, key: string) => (
        <tr key={key} data-table-add-form="true" style={{ background: '#F4FBF9' }}>
            <td colSpan={COLUMNS} style={{ ...cell, paddingLeft: 10 + depth * INDENT + 22 }}>
                <form style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                    onSubmit={event => { event.preventDefault(); void submitAdd(); }}>
                    <input autoFocus aria-label={`New ${noun} name`} placeholder={`New ${noun} name`} value={draftName}
                        onChange={event => setDraftName(event.target.value)}
                        onKeyDown={event => { if (event.key === 'Escape') setAdding(null); }}
                        style={{ fontSize: 12, padding: '2px 6px', border: '1px solid #C9CFD6', borderRadius: 3, width: 220 }} />
                    <select aria-label={`New ${noun} kind`} value={draftKind || kindOptions[0]?.name || ''}
                        onChange={event => setDraftKind(event.target.value)}
                        style={{ fontSize: 12, padding: '2px 4px', border: '1px solid #C9CFD6', borderRadius: 3, maxWidth: 240 }}>
                        {kindOptions.map(option => (
                            <option key={option.name} value={option.name}>{option.label}{option.origin === 'project' ? ' (project)' : ''}</option>
                        ))}
                    </select>
                    {childScope === 'flow' && stepSiblings(adding?.parent).length > 0 && orderSelect(stepSiblings(adding?.parent))}
                    <button type="submit" disabled={!draftName.trim() || kindOptions.length === 0} style={smallButton}>Add</button>
                    <button type="button" onClick={() => setAdding(null)} style={smallButton}>Cancel</button>
                </form>
            </td>
        </tr>
    );

    const elementLink = (id: string, name: string, weight = 500) => onInspect ? (
        <button type="button" role="link" onClick={() => onInspect(id)}
            title={`Inspect ${name}`}
            className="cursor-pointer text-blue-700 underline underline-offset-2 hover:text-blue-900 hover:decoration-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            style={{ fontWeight: weight }}>
            {name}
        </button>
    ) : <span style={{ fontWeight: weight }}>{name}</span>;

    const linkList = (entries: RowLink[] | undefined) => (entries ?? []).map(link => (
        <div key={`${link.type}:${link.otherId}:${link.direction}`} title={`${link.label} ${link.direction === 'outgoing' ? '→' : '←'} ${link.otherId}`}>
            <span style={{ color: MUTED }}>{link.label} {link.direction === 'outgoing' ? '→' : '←'}</span>{' '}
            {elementLink(link.otherId, link.otherName)}
        </div>
    ));

    return (
        <div role="treegrid" aria-label={ariaLabel ?? 'Block hierarchy table'} data-bdd-table="true"
            style={{ position: 'absolute', inset: 0, zIndex: 5, overflow: 'auto', background: '#FFFFFF' }}>
            {status && (
                <div role="status" data-table-status={status.tone}
                    style={{ padding: '4px 10px', fontSize: 12, background: status.tone === 'error' ? '#FDECEC' : '#EEF6F4', color: status.tone === 'error' ? '#9B1C1C' : '#1B3A4B', borderBottom: `1px solid ${LINE}` }}>
                    {status.text}
                </div>
            )}
            {notice && (
                <div data-table-notice="true" style={{ padding: '4px 10px', fontSize: 12, background: '#FFF7E6', color: '#7A4B00', borderBottom: `1px solid ${LINE}` }}>
                    {notice}
                </div>
            )}
            <table style={{ borderCollapse: 'collapse', width: '100%', minWidth: 760 }}>
                <thead>
                    <tr>
                        <th style={{ ...header, width: '32%' }}>Name</th>
                        <th style={header}>Kind</th>
                        <th style={header}>Typed by</th>
                        <th style={header}>Id</th>
                        <th style={header}>Allocated to</th>
                        <th style={header}>Traces</th>
                        <th style={{ ...header, ...stickyEnd, background: header.background, zIndex: 2 }} aria-label="Add" />
                    </tr>
                </thead>
                <tbody>
                    {rows.flatMap(row => {
                        const branch = row.childCount > 0;
                        const typedBy = (row.element.attributes.usageType ?? '').split('::').pop() ?? '';
                        const categories = authorable ? categoriesOf(row.element.kind) : new Set<TableLinkCategory>();
                        const writable = authorable && row.element.provenance?.declaration.writable !== false;
                        const rowLinks = links.get(row.id);
                        const line = (
                            <tr key={row.id} role="row" aria-level={row.depth + 1}
                                aria-expanded={branch ? row.expanded : undefined}
                                style={{ background: row.depth === 0 ? '#F7F9FA' : undefined }}>
                                <td style={{ ...cell, paddingLeft: 10 + row.depth * INDENT }}>
                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                        {branch ? (
                                            <button type="button" onClick={() => onToggle(row.id)}
                                                aria-label={`${row.expanded ? 'Collapse' : 'Expand'} ${row.name}`}
                                                title={row.expanded ? 'Collapse' : 'Expand'}
                                                style={{ width: 16, height: 16, lineHeight: '14px', padding: 0, border: '1px solid #9AA5AF', borderRadius: 3, background: '#FFFFFF', color: '#374151', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                                                {row.expanded ? '−' : '+'}
                                            </button>
                                        ) : <span style={{ width: 16, display: 'inline-block' }} />}
                                        {elementLink(row.id, row.name, row.depth === 0 ? 700 : 500)}
                                        {branch && !row.expanded && (
                                            <span style={{ color: '#8CA0B1', fontSize: 11 }}>{row.childCount} hidden</span>
                                        )}
                                    </span>
                                </td>
                                <td style={cell}>{ontologyLabel(useModelStore.getState().model?.registries, row.element.kind)}</td>
                                <td style={cell}>{typedBy}</td>
                                <td style={{ ...cell, color: MUTED }}>{row.element.attributes.providedId ?? ''}</td>
                                <td style={cell}>{linkList(rowLinks?.allocation)}</td>
                                <td style={cell}>{linkList(rowLinks?.trace)}</td>
                                <td style={{ ...cell, ...stickyEnd, background: row.depth === 0 ? '#F7F9FA' : '#FFFFFF' }}>
                                    {authorable && (
                                        <span style={{ display: 'inline-flex', gap: 4 }}>
                                            {writable && (
                                                <button type="button" style={smallButton} title={`Add a ${noun} under ${row.name}`}
                                                    aria-label={`Add ${noun} under ${row.name}`} onClick={() => openAdd({ parent: row.element })}>+ {noun}</button>
                                            )}
                                            {writable && unorderedIds?.has(row.id) && (
                                                <button type="button" style={smallButton} title={`Put ${row.name} in the order the flow runs`}
                                                    aria-label={`Place ${row.name} in the flow`} onClick={() => openPlace(row.element)}>Place</button>
                                            )}
                                            {categories.has('trace') && (
                                                <button type="button" style={smallButton} title={`Trace ${row.name} to a requirement, a risk or another element the ontology allows`}
                                                    aria-label={`Add trace from ${row.name}`} onClick={() => { setStatus(null); setLinking({ element: row.element, category: 'trace' }); }}>Trace</button>
                                            )}
                                            {categories.has('allocation') && (
                                                <button type="button" style={smallButton} title={`Allocate ${row.name} to where it runs`}
                                                    aria-label={`Allocate ${row.name}`} onClick={() => { setStatus(null); setLinking({ element: row.element, category: 'allocation' }); }}>Allocate</button>
                                            )}
                                        </span>
                                    )}
                                </td>
                            </tr>
                        );
                        if (placing?.id === row.id) return [line, placeForm(row.element, row.depth)];
                        return adding?.parent?.id === row.id ? [line, addForm(row.depth + 1, `${row.id}:add`)] : [line];
                    })}
                    {rows.length === 0 && (
                        <tr><td colSpan={COLUMNS} style={{ ...cell, color: '#8CA0B1' }}>This view has no elements.</td></tr>
                    )}
                    {adding && !rows.some(row => row.id === adding.parent?.id) && addForm(0, 'view:add')}
                    {authorable && rows.length > 0 && (
                        <tr>
                            <td colSpan={COLUMNS} style={cell}>
                                <button type="button" style={smallButton} aria-label={`Add ${noun}`} title={`Add a ${noun} to this view`}
                                    onClick={() => openAdd(viewInsertionPoint(tree, model!))}>+ Add {noun}</button>
                            </td>
                        </tr>
                    )}
                </tbody>
            </table>
            {linking && model && registries && (
                <AddRelationshipDialog
                    key={`${linking.element.id}:${linking.category}`}
                    element={linking.element} model={model} registries={registries} diagramId={diagramId}
                    title={linking.category === 'allocation' ? 'Allocate' : 'Add trace'}
                    offered={offeredLink} targetAllowed={allowedTarget}
                    onCancel={() => setLinking(null)} onConfirm={request => void confirmLink(request)} />
            )}
        </div>
    );
}
