// ─── Add Relationship Dialog ──────────────────────────────────────────────────
//
// Find an item and link it. On the left, the types of item the ontology lets
// this element link to, as checkboxes with their counts (none ticked is all of
// them). On the right, one search box: typing an id, a provided id or a name
// lists the items it finds at once, each with the relationships the ontology
// allows between the two as buttons. Items already linked are marked and can be
// removed there, so one list shows and edits the links.
//
// Which items and relationships are offered is the model layer's
// (`lib/relationship-board`: `linkTypes`, `addCandidates`), which takes legality
// from the ontology registries through memo-tools, as the server does. This
// component only draws what they return.
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useMemo, useState } from 'react';
import {
    findRelationshipDefinition,
    type LegalRelationshipOption,
    type MemoElement,
    type MemoModelDTO,
    type MemoRelationship,
    type OntologyRegistriesDTO,
    type RelationshipDefinitionDTO,
    type RelationshipDirection,
} from '@memoarchitect/tools/browser';
import { COLOR, FONT } from '../styles/tokens';
import { ontologyLabel } from '../lib/ontology-labels';
import { elementColor } from '../lib/element-colors';
import { ontologyKindOf } from '../lib/element-presentation';
import { addCandidates, linkTypes, type AddCandidate } from '../lib/relationship-board';
import { isRemovable } from '../lib/relationship-removable';
import { SearchField } from './ui/Controls';
import { FilterRow } from './ui/FilterSection';
import { IdChip, RelationTag } from './element-profile/LinkChips';

type Outcome = void | { success: boolean; error?: string };

export interface AddRelationshipDialogProps {
    element: MemoElement;
    model: MemoModelDTO;
    registries: OntologyRegistriesDTO;
    /** Diagram in scope, so the server can report view-profile fit. */
    diagramId?: string;
    onCancel: () => void;
    /** The dialog stays open after a link, so several can be added; a caller that wants it closed closes it. */
    onConfirm: (request: {
        type: string;
        sourceId: string;
        targetId: string;
        direction: RelationshipDirection;
    }) => Outcome | Promise<Outcome>;
    onRemove?: (relationshipId: string) => Outcome | Promise<Outcome>;
    /** Narrow what the dialog offers. Absent, it offers everything the ontology allows. */
    offered?: (definition: RelationshipDefinitionDTO, direction: RelationshipDirection) => boolean;
    /** Narrow the elements offered at the far end of a relation. */
    targetAllowed?: (definition: RelationshipDefinitionDTO, direction: RelationshipDirection, target: MemoElement) => boolean;
    /** What the header calls this dialog, for one that offers less than every relation. */
    title?: string;
    /** The element's links. Absent, they are read from the model. */
    relationships?: readonly MemoRelationship[];
}

/** Rows drawn at most; searching narrows them. */
const MAX_ROWS = 100;

/** `Satisfies →` for a link this element makes, `← Satisfies` for one made to it. */
export function choiceLabel(definition: RelationshipDefinitionDTO, direction: RelationshipDirection): string {
    return direction === 'outgoing' ? `${definition.label} →` : `← ${definition.label}`;
}

const optionKey = (option: LegalRelationshipOption, otherId: string) => `${option.definition.name}|${option.direction}|${otherId}`;

export function AddRelationshipDialog({
    element, model, registries, onCancel, onConfirm, onRemove, title, offered, targetAllowed, relationships,
}: AddRelationshipDialogProps) {
    const [query, setQuery] = useState('');
    const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
    const [active, setActive] = useState(0);
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    // Links made or removed from here that the model has not echoed back yet, so a row reads right at once.
    const [added, setAdded] = useState<Set<string>>(new Set());
    const [removed, setRemoved] = useState<Set<string>>(new Set());

    useEffect(() => {
        const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel(); };
        document.addEventListener('keydown', handler);
        return () => document.removeEventListener('keydown', handler);
    }, [onCancel]);

    const links = useMemo(() => relationships
        ?? (model.relationships ?? []).filter(r => r.sourceId === element.id || r.targetId === element.id),
    [relationships, model.relationships, element.id]);

    const allow = useMemo(() => (offered || targetAllowed)
        ? (option: LegalRelationshipOption, other: MemoElement) =>
            (!offered || offered(option.definition, option.direction))
            && (!targetAllowed || targetAllowed(option.definition, option.direction, other))
        : undefined, [offered, targetAllowed]);

    const types = useMemo(() => linkTypes(element, links, model, registries, allow)
        .map(type => ({ ...type, label: ontologyLabel(registries, type.kind) }))
        .sort((a, b) => a.label.localeCompare(b.label)), [element, links, model, registries, allow]);

    // With nothing typed or ticked, it lists the links the element already has.
    const rows = useMemo(() => addCandidates(element, links, model, registries, query, {
        kinds: chosen, limit: MAX_ROWS, includeLinked: true, allow, linkedOnly: !query.trim() && chosen.size === 0,
    }), [element, links, model, registries, query, chosen, allow]);

    useEffect(() => { setActive(0); }, [query, chosen]);

    const toggle = (kind: string) => setChosen(prev => {
        const next = new Set(prev);
        if (next.has(kind)) next.delete(kind); else next.add(kind);
        return next;
    });

    const run = async (key: string, action: () => Outcome | Promise<Outcome>, onDone?: () => void) => {
        setBusy(key); setError(null);
        try {
            const outcome = await action();
            if (outcome && outcome.success === false) setError(outcome.error ?? 'That did not work.');
            else onDone?.();
        } finally {
            setBusy(null);
        }
    };

    const link = (candidate: AddCandidate, option: LegalRelationshipOption) => {
        const key = optionKey(option, candidate.element.id);
        void run(key, () => onConfirm({ type: option.definition.name, sourceId: option.sourceId, targetId: option.targetId, direction: option.direction }),
            () => setAdded(prev => new Set(prev).add(key)));
    };

    const unlink = (relationship: MemoRelationship) => {
        if (!onRemove) return;
        void run(relationship.id, () => onRemove(relationship.id), () => setRemoved(prev => new Set(prev).add(relationship.id)));
    };

    const onKeyDown = (event: React.KeyboardEvent) => {
        if (event.key === 'ArrowDown') { event.preventDefault(); setActive(i => Math.min(i + 1, rows.length - 1)); }
        else if (event.key === 'ArrowUp') { event.preventDefault(); setActive(i => Math.max(i - 1, 0)); }
        else if (event.key === 'Enter' && rows[active]) {
            event.preventDefault();
            const option = rows[active].options.find(o => !added.has(optionKey(o, rows[active].element.id)));
            if (option) link(rows[active], option);
        }
    };

    const stereotype = ontologyLabel(registries, ontologyKindOf(model, registries, element.kind));
    const linkedCount = links.filter(r => !removed.has(r.id)).length + added.size;
    const emptyText = query.trim()
        ? 'Nothing that can be linked matches that search.'
        : chosen.size ? 'No item of these types can be linked.' : 'Type an id, a provided id or a name, or tick a type.';

    return (
        <div
            role="dialog" aria-modal="true" aria-label={title ?? 'Add relationship'}
            onClick={onCancel}
            style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'rgba(8,39,68,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}
        >
            <div
                onClick={e => e.stopPropagation()}
                style={{
                    width: 'min(1040px, 100%)', height: 'min(680px, 100%)', display: 'flex', flexDirection: 'column',
                    background: COLOR.surface, borderRadius: 16, boxShadow: '0 30px 80px rgba(8,39,68,0.35)', overflow: 'hidden',
                }}
            >
                <div style={{ padding: '18px 24px 14px', display: 'flex', alignItems: 'flex-start', gap: 12, borderBottom: `1px solid ${COLOR.borderLight}` }}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 18, fontWeight: 650, color: COLOR.primary, letterSpacing: '-0.01em' }}>{title ?? 'Link to…'}</div>
                        <div className="truncate" style={{ fontSize: FONT.sm, color: COLOR.muted, marginTop: 2 }}>
                            {element.name} · {stereotype}
                        </div>
                    </div>
                    <button onClick={onCancel} aria-label="Close"
                        style={{ width: 32, height: 32, border: 0, borderRadius: 8, background: COLOR.surfaceAlt, color: COLOR.muted, cursor: 'pointer', fontSize: 18, lineHeight: 1 }}>×</button>
                </div>

                {types.length === 0 ? (
                    <div style={{ padding: '20px 24px', fontSize: FONT.sm, color: COLOR.faint, flex: 1 }}>
                        The ontology defines no relationship that a {stereotype} can take part in.
                    </div>
                ) : (
                    <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: '240px minmax(0, 1fr)' }}>
                        <aside aria-label="Item types" style={{ borderRight: `1px solid ${COLOR.borderLight}`, background: '#FAFCFD', overflowY: 'auto', padding: '12px 10px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', padding: '0 6px 8px' }}>
                                <span style={{ fontSize: 11, fontWeight: 650, letterSpacing: '0.05em', color: COLOR.muted, flex: 1 }}>ITEM TYPES</span>
                                {chosen.size > 0 && (
                                    <button type="button" onClick={() => setChosen(new Set())}
                                        style={{ border: 0, background: 'none', padding: 0, cursor: 'pointer', fontSize: FONT.xs, color: '#0F6FDE' }}>
                                        All types
                                    </button>
                                )}
                            </div>
                            {types.filter(type => type.suggested).map(type => (
                                <FilterRow key={type.kind} label={type.label} count={type.count}
                                    checked={chosen.has(type.kind)} onToggle={() => toggle(type.kind)} />
                            ))}
                            {types.some(type => !type.suggested) && (
                                <details style={{ marginTop: 8 }} open={types.every(type => !type.suggested) || undefined}>
                                    <summary title="Types reached only by the general relationships, which the ontology lets run to almost any part"
                                        style={{ cursor: 'pointer', padding: '6px', fontSize: FONT.xs, color: COLOR.muted }}>
                                        More types ({types.filter(type => !type.suggested).length})
                                    </summary>
                                    {types.filter(type => !type.suggested).map(type => (
                                        <FilterRow key={type.kind} label={type.label} count={type.count}
                                            checked={chosen.has(type.kind)} onToggle={() => toggle(type.kind)} />
                                    ))}
                                </details>
                            )}
                        </aside>

                        <section aria-label="Find an item" style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
                            <div style={{ padding: '12px 20px 10px' }} onKeyDown={onKeyDown}>
                                <SearchField value={query} onChange={setQuery} autoFocus
                                    placeholder={chosen.size === 1 ? `Search ${types.find(t => chosen.has(t.kind))?.label ?? ''} by id or name…` : 'Type an id, provided id or name…'}
                                    label="Search items to link by id, provided id or name" />
                            </div>
                            <div role="listbox" aria-label="Items" style={{ flex: 1, overflowY: 'auto', minHeight: 0, padding: '0 12px 12px' }}>
                                {rows.length === 0 && (
                                    <div style={{ padding: '28px 12px', fontSize: FONT.sm, color: COLOR.faint }}>{emptyText}</div>
                                )}
                                {rows.map((candidate, index) => (
                                    <CandidateRow key={candidate.element.id} candidate={candidate} model={model} registries={registries}
                                        active={index === active} onHover={() => setActive(index)}
                                        added={added} removed={removed} busy={busy}
                                        onLink={option => link(candidate, option)} onUnlink={onRemove ? unlink : undefined} />
                                ))}
                            </div>
                        </section>
                    </div>
                )}

                <div style={{ padding: '12px 24px', borderTop: `1px solid ${COLOR.borderLight}`, display: 'flex', alignItems: 'center', gap: 12, background: '#FAFCFD' }}>
                    <span style={{ fontSize: FONT.xs, color: error ? '#DC2626' : COLOR.muted }}>
                        {error ?? (rows.length === MAX_ROWS ? `Showing the first ${MAX_ROWS}. Type to narrow.` : `${linkedCount} linked`)}
                    </span>
                    <button onClick={onCancel}
                        style={{ marginLeft: 'auto', padding: '7px 20px', borderRadius: 999, border: 0, background: COLOR.primary, color: '#fff', fontSize: FONT.sm, fontWeight: 600, cursor: 'pointer' }}>
                        Done
                    </button>
                </div>
            </div>
        </div>
    );
}

/** One item found: its ids, name and type; the links it already has with this element; a button per relationship allowed. */
function CandidateRow({ candidate, model, registries, active, onHover, added, removed, busy, onLink, onUnlink }: {
    candidate: AddCandidate;
    model: MemoModelDTO;
    registries: OntologyRegistriesDTO;
    active: boolean;
    onHover: () => void;
    added: ReadonlySet<string>;
    removed: ReadonlySet<string>;
    busy: string | null;
    onLink: (option: LegalRelationshipOption) => void;
    onUnlink?: (relationship: MemoRelationship) => void;
}) {
    const other = candidate.element;
    const color = elementColor(other, model);
    const linked = candidate.linked.filter(r => !removed.has(r.id));
    const justAdded = [...candidate.options, ...candidate.more].filter(o => added.has(optionKey(o, other.id)));
    const offer = candidate.options.filter(o => !added.has(optionKey(o, other.id)));
    const more = candidate.more.filter(o => !added.has(optionKey(o, other.id)));
    const isLinked = linked.length > 0 || justAdded.length > 0;
    return (
        <div role="option" aria-selected={active} onMouseEnter={onHover}
            style={{
                display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 10, minWidth: 0,
                background: active ? COLOR.surfaceAlt : 'transparent',
                boxShadow: isLinked ? `inset 3px 0 0 ${color}` : undefined,
            }}>
            <span aria-hidden style={{ width: 8, height: 8, borderRadius: 999, background: color, flexShrink: 0 }} />
            <IdChip ids={candidate.ids} color={color} />
            <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 }}>
                <span className="truncate" style={{ fontSize: FONT.sm, color: COLOR.primary }} title={other.name}>{other.name}</span>
                <span className="truncate" style={{ fontSize: 10, color: COLOR.faint }}>{ontologyLabel(registries, ontologyKindOf(model, registries, other.kind))}</span>
            </span>
            <span style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', gap: 6, flexShrink: 0, maxWidth: '55%' }}>
                {linked.map(r => {
                    const direction: RelationshipDirection = r.sourceId === other.id ? 'incoming' : 'outgoing';
                    const label = findRelationshipDefinition(r.type, registries)?.label ?? r.type;
                    return (
                        <span key={r.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <span style={{ color: '#0F766E', fontSize: 12, fontWeight: 700 }}>✓</span>
                            <RelationTag label={label} direction={direction} />
                            {onUnlink && isRemovable(r) && (
                                <button type="button" onClick={() => onUnlink(r)} disabled={busy === r.id}
                                    aria-label={`Remove ${label} with ${other.name}`} title="Remove this link"
                                    style={{ width: 18, height: 18, lineHeight: '16px', padding: 0, borderRadius: 5, border: `1px solid ${COLOR.border}`, background: COLOR.surface, color: COLOR.muted, cursor: 'pointer', fontSize: 12 }}>
                                    ×
                                </button>
                            )}
                        </span>
                    );
                })}
                {justAdded.map(o => (
                    <span key={optionKey(o, other.id)} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <span style={{ color: '#0F766E', fontSize: 12, fontWeight: 700 }}>✓</span>
                        <RelationTag label={o.definition.label} direction={o.direction} />
                    </span>
                ))}
                {offer.map(o => {
                    const key = optionKey(o, other.id);
                    return (
                        <button key={key} type="button" onClick={() => onLink(o)} disabled={busy === key}
                            title={o.direction === 'outgoing' ? `This element ${o.definition.label} ${other.name}` : `${other.name} ${o.definition.label} this element`}
                            style={{
                                padding: '3px 10px', borderRadius: 999, fontSize: FONT.xs, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap',
                                border: `1px solid ${o.direction === 'outgoing' ? '#B9D7FB' : '#D9CBF5'}`,
                                background: COLOR.surface, color: o.direction === 'outgoing' ? '#0F5FB8' : '#6B3FC4',
                            }}>
                            {busy === key ? 'Linking…' : `+ ${choiceLabel(o.definition, o.direction)}`}
                        </button>
                    );
                })}
                {more.length > 0 && (
                    <select aria-label={`More relationships with ${other.name}`} value=""
                        onChange={e => { const o = more.find(m => optionKey(m, other.id) === e.target.value); if (o) onLink(o); }}
                        style={{ fontSize: FONT.xs, padding: '3px 6px', borderRadius: 999, border: `1px solid ${COLOR.border}`, background: COLOR.surface, color: COLOR.muted, cursor: 'pointer' }}>
                        <option value="">{offer.length ? 'More…' : 'Link as…'}</option>
                        {more.map(o => <option key={optionKey(o, other.id)} value={optionKey(o, other.id)}>{choiceLabel(o.definition, o.direction)}</option>)}
                    </select>
                )}
            </span>
        </div>
    );
}
