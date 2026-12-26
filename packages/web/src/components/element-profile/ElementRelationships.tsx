// ─── Element relationships ───────────────────────────────────────────────────
//
// The relationships block shared by the profile page and the properties panel.
//
// Links are filed by the type of the item at the other end (software
// requirements, risks, tests…), one card per type, each link read by its ids
// (the provided id the model shows, and the short id beside it when they
// differ), its name and the relationship with its direction. One search narrows
// the links and lists elements to add by id or name, each with the
// relationships the ontology allows; "+" opens the full dialog to browse.
// The arrangement is lib/relationship-board.ts'; this only draws it.
// ─────────────────────────────────────────────────────────────────────────────

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    type LegalRelationshipOption, type MemoElement, type MemoModelDTO, type MemoRelationship,
    type RelationshipDirection,
} from '@engine/browser';
import { useModelStore, getDiagram, getRegistries } from '../../store/model-store';
import type { PendingRelationship } from '../../store/model-store';
import { ontologyLabel } from '../../lib/ontology-labels';
import { COLOR, FONT } from '../../styles/tokens';
import { AddRelationshipDialog } from '../AddRelationshipDialog';
import { ProfileSection } from './ProfileValue';
import { addCandidates, ADD_SEARCH_MIN, filterLinkCards, linkCards, type AddCandidate, type ItemIds, type LinkRow } from '../../lib/relationship-board';
import { elementColor } from '../../lib/element-colors';
import { IdChip, RelationTag } from './LinkChips';
import { SearchField } from '../ui/Controls';
import { densityTokens, type Density } from './density';
import { isRemovable } from '../../lib/relationship-removable';

/** Ids a category shows before the rest fold behind "+N more". */
const FOLD_AT = 12;

/** Outcome banner shown under the relationship list after a mutation. */
interface RelationshipStatus {
    kind: 'success' | 'error';
    message: string;
    /** Set when the model accepted the link but the view profile hides it. */
    profileMessage?: string;
    /** Set when the opposite endpoint is not in the current view. */
    offerAddToView?: { elementId: string; diagramId: string };
}

interface Link {
    rel: MemoRelationship;
    direction: RelationshipDirection;
    otherId: string;
}

export function ElementRelationships({ element, outgoing, incoming, density }: {
    element: MemoElement;
    outgoing: MemoRelationship[];
    incoming: MemoRelationship[];
    density: Density;
}) {
    const model = useModelStore(s => s.model);
    const connected = useModelStore(s => s.connected);
    const selectElement = useModelStore(s => s.selectElement);
    const selectedDiagramId = useModelStore(s => s.selectedDiagramId);
    const pendingRelationships = useModelStore(s => s.pendingRelationships);
    const createRelationship = useModelStore(s => s.createRelationship);
    const deleteRelationship = useModelStore(s => s.deleteRelationship);
    const dismissPendingRelationship = useModelStore(s => s.dismissPendingRelationship);
    const addElementToDiagram = useModelStore(s => s.addElementToDiagram);

    const [adding, setAdding] = useState(false);
    const [status, setStatus] = useState<RelationshipStatus | null>(null);
    const [query, setQuery] = useState('');
    const [busy, setBusy] = useState<string>();

    const registries = useMemo(() => getRegistries(model), [model]);

    // Reset transient state whenever the inspected element changes.
    useEffect(() => {
        setStatus(null); setAdding(false); setQuery('');
    }, [element.id]);

    const mine = pendingRelationships.filter(p =>
        p.sourceId === element.id || p.targetId === element.id);

    const links = useMemo<Link[]>(() => [
        ...outgoing.map(rel => ({ rel, direction: 'outgoing' as const, otherId: rel.targetId })),
        ...incoming.map(rel => ({ rel, direction: 'incoming' as const, otherId: rel.sourceId })),
    ], [outgoing, incoming]);

    const all = useMemo(() => [...outgoing, ...incoming], [outgoing, incoming]);
    const cards = useMemo(() => model ? linkCards(element, all, model, registries) : [], [element, all, model, registries]);
    const shownCards = useMemo(() => model ? filterLinkCards(cards, model, query) : [], [cards, model, query]);
    const candidates = useMemo(
        () => model && connected ? addCandidates(element, all, model, registries, query) : [],
        [element, all, model, registries, query, connected],
    );

    const handleConfirm = useCallback(async (request: {
        type: string; sourceId: string; targetId: string; direction: RelationshipDirection;
    }) => {
        setStatus(null);
        const outcome = await createRelationship({
            ...request,
            selectedElementId: element.id,
            diagramId: selectedDiagramId ?? undefined,
        });

        if (!outcome.success) {
            return { success: false, error: outcome.error ?? 'The relationship could not be created.' };
        }

        // The opposite endpoint may sit outside the current view. Offer to add
        // it, but never change an authored view's selection unprompted.
        const oppositeId = request.sourceId === element.id ? request.targetId : request.sourceId;
        const diagram = getDiagram(model, selectedDiagramId);
        const profileBlocked = outcome.diagnostics?.find(d => d.code === 'REL-005');
        const outsideView = !!diagram
            && !!diagram.elementIds
            && diagram.elementIds.length > 0
            && !diagram.elementIds.includes(oppositeId);

        if (outsideView && !profileBlocked && !!selectedDiagramId) {
            setStatus({
                kind: 'success',
                message: `Relationship created in ${outcome.sourceFile ?? 'the model'}.`,
                offerAddToView: { elementId: oppositeId, diagramId: selectedDiagramId },
            });
        } else if (profileBlocked) {
            setStatus({
                kind: 'success',
                message: `Relationship created in ${outcome.sourceFile ?? 'the model'}.`,
                profileMessage: profileBlocked.message,
            });
        } else {
            setStatus(null);
        }
        return { success: true };
    }, [createRelationship, element.id, selectedDiagramId, model]);

    const handleDelete = useCallback(async (relationshipId: string) => {
        const outcome = await deleteRelationship(relationshipId);
        return outcome.success
            ? { success: true }
            : { success: false, error: outcome.error ?? 'The relationship could not be deleted.' };
    }, [deleteRelationship]);

    if (!model) return null;

    const t = densityTokens(density);

    return (
        <ProfileSection
            title="Relationships"
            count={links.length}
            density={density}
            collapsible={density === 'panel'}
            actions={(
                <button
                    onClick={() => setAdding(true)}
                    disabled={!connected}
                    style={iconButton(connected)}
                    title={connected ? 'Add a relationship' : 'Connect to the dev server to author relationships'}
                    aria-label="Add relationship"
                >
                    +
                </button>
            )}
        >
            {adding && (
                <AddRelationshipDialog
                    element={element} model={model} registries={registries}
                    diagramId={selectedDiagramId ?? undefined}
                    relationships={all}
                    onCancel={() => setAdding(false)}
                    onConfirm={handleConfirm}
                    onRemove={handleDelete}
                />
            )}

            <div style={{ margin: '2px 0 10px' }}>
                <SearchField value={query} onChange={setQuery}
                    placeholder={connected ? 'Search links, or add by id or name…' : 'Search links by id or name…'}
                    label="Search this element's links, or find an element to link by id, provided id or name" />
            </div>

            {links.length === 0 && mine.length === 0 && !query.trim() && (
                <div style={{ fontSize: t.meta, color: COLOR.faint, padding: '2px 0 6px' }}>
                    No relationships yet. Search above by id or name to add one, or use + to browse.
                </div>
            )}

            {query.trim() && links.length > 0 && shownCards.length === 0 && (
                <div style={{ fontSize: t.meta, color: COLOR.faint, padding: '2px 0 6px' }}>No link matches “{query.trim()}”.</div>
            )}

            {shownCards.length > 0 && (
                <div style={{
                    display: 'grid', gap: 10,
                    gridTemplateColumns: '1fr',
                }}>
                    {shownCards.map(card => (
                        <KindCard key={card.kind} kind={card.kind} rows={card.rows} model={model}
                            open={query.trim() !== ''}
                            onNavigate={selectElement}
                            onRemove={connected ? async id => { setBusy(id); await handleDelete(id); setBusy(undefined); } : undefined}
                            busy={busy} />
                    ))}
                </div>
            )}

            {connected && query.trim().length >= ADD_SEARCH_MIN && (
                <AddResults query={query.trim()} candidates={candidates} model={model} busy={busy}
                    onAdd={async (candidate, option) => {
                        const key = `${candidate.element.id}|${option.definition.name}|${option.direction}`;
                        setBusy(key);
                        const outcome = await handleConfirm({
                            type: option.definition.name, sourceId: option.sourceId, targetId: option.targetId,
                            direction: option.direction,
                        });
                        setBusy(undefined);
                        if (!outcome.success) setStatus({ kind: 'error', message: outcome.error ?? 'The link could not be added.' });
                    }} />
            )}

            {mine.map(pending => (
                <PendingRelationshipRow
                    key={pending.pendingId}
                    pending={pending}
                    model={model}
                    onDismiss={() => dismissPendingRelationship(pending.pendingId)}
                />
            ))}

            {status && (
                <StatusBanner
                    status={status}
                    onAddToView={() => {
                        if (!status.offerAddToView) return;
                        addElementToDiagram(status.offerAddToView.diagramId, status.offerAddToView.elementId);
                        setStatus({ kind: 'success', message: 'Element added to this view.' });
                    }}
                    onDismiss={() => setStatus(null)}
                    model={model}
                />
            )}
        </ProfileSection>
    );
}

function iconButton(enabled: boolean): React.CSSProperties {
    return {
        width: 24, height: 24, padding: 0, borderRadius: 6, lineHeight: 1, fontSize: 16,
        border: `1px solid ${COLOR.border}`, background: COLOR.surface, color: COLOR.primary,
        cursor: enabled ? 'pointer' : 'not-allowed', opacity: enabled ? 1 : 0.5,
    };
}

/** One card: the type of the items at the other end, then each link to one of them. */
function KindCard({ kind, rows, model, open, onNavigate, onRemove, busy }: {
    kind: string;
    rows: LinkRow[];
    model: MemoModelDTO;
    /** Show every row (a search is narrowing them). */
    open: boolean;
    onNavigate: (id: string) => void;
    onRemove?: (relationshipId: string) => void;
    busy?: string;
}) {
    const [all, setAll] = useState(false);
    const [collapsed, setCollapsed] = useState(false);
    const isCollapsed = !open && collapsed;
    const shown = all || open ? rows : rows.slice(0, FOLD_AT);
    const color = kind ? elementColor({ kind }, model) : COLOR.faint;
    const label = kind ? ontologyLabel(model.registries, kind) : 'Not in the model';
    return (
        <section data-testid={`links-${kind}`} aria-label={label} style={{
            background: COLOR.surface, border: `1px solid ${COLOR.borderLight}`, borderRadius: 12,
            boxShadow: '0 1px 2px rgba(8,39,68,0.04)', overflow: 'hidden', minWidth: 0,
        }}>
            <button
                type="button"
                onClick={() => setCollapsed(v => !v)}
                aria-expanded={!isCollapsed}
                style={{
                    display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '8px 12px',
                    border: 0, borderBottom: isCollapsed ? 0 : `1px solid ${COLOR.borderLight}`,
                    background: `linear-gradient(90deg, ${color}12, transparent 70%)`,
                    cursor: 'pointer', textAlign: 'left',
                }}
            >
                <svg
                    width="14"
                    height="14"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    style={{
                        color: COLOR.secondary,
                        flexShrink: 0,
                        transform: isCollapsed ? 'rotate(-90deg)' : 'rotate(0deg)',
                        transition: 'transform 120ms ease',
                    }}
                >
                    <path d="M4 6l4 4 4-4" />
                </svg>
                <span aria-hidden style={{ width: 8, height: 8, borderRadius: 999, background: color, flexShrink: 0 }} />
                <span style={{ fontSize: FONT.sm, fontWeight: 650, color: COLOR.primary, flex: 1, minWidth: 0 }} className="truncate">
                    {label}
                </span>
                <span style={{ fontSize: 11, fontWeight: 600, color: COLOR.muted, background: COLOR.surfaceAlt, borderRadius: 999, padding: '1px 8px' }}>{rows.length}</span>
            </button>
            {!isCollapsed && (
                <>
                    <ul style={{ listStyle: 'none', margin: 0, padding: '4px 0' }}>
                        {shown.map(row => (
                            <li key={row.relationshipId} className="group" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 12px', minWidth: 0 }}>
                                <button type="button" onClick={() => onNavigate(row.otherId)} title={`Open ${row.name}`}
                                    style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0, background: 'none', border: 0, padding: 0, cursor: 'pointer', textAlign: 'left' }}>
                                    <IdChip ids={row.ids} color={color} />
                                    <span className="truncate" style={{ fontSize: FONT.sm, color: '#0F6FDE', minWidth: 0 }}>{row.name}</span>
                                </button>
                                <RelationTag label={row.relationshipLabel} direction={row.direction} />
                                {onRemove && isRemovable(row.relationshipRef) && (
                                    <button type="button" onClick={() => onRemove(row.relationshipId)} disabled={busy === row.relationshipId}
                                        aria-label={`Remove ${row.relationshipLabel} with ${row.name}`} title="Remove this link"
                                        className="opacity-0 group-hover:opacity-100 focus:opacity-100"
                                        style={{ flexShrink: 0, width: 20, height: 20, lineHeight: '18px', borderRadius: 6, border: `1px solid ${COLOR.border}`, background: COLOR.surface, color: COLOR.muted, cursor: 'pointer', padding: 0 }}>
                                        ×
                                    </button>
                                )}
                            </li>
                        ))}
                    </ul>
                    {!open && rows.length > FOLD_AT && (
                        <button type="button" onClick={() => setAll(v => !v)}
                            style={{ display: 'block', width: '100%', padding: '6px 12px', border: 0, borderTop: `1px solid ${COLOR.borderLight}`, background: COLOR.surfaceAlt, cursor: 'pointer', fontSize: FONT.xs, color: COLOR.muted, textAlign: 'left' }}>
                            {all ? 'Show fewer' : `Show ${rows.length - FOLD_AT} more`}
                        </button>
                    )}
                </>
            )}
        </section>
    );
}

/** Elements the search found that can be linked, each with the relationships the ontology allows. */
function AddResults({ query, candidates, model, busy, onAdd }: {
    query: string;
    candidates: AddCandidate[];
    model: MemoModelDTO;
    busy?: string;
    onAdd: (candidate: AddCandidate, option: LegalRelationshipOption) => void;
}) {
    return (
        <section aria-label="Add a link" style={{ marginTop: 12, border: `1px dashed ${COLOR.border}`, borderRadius: 12, background: COLOR.surfaceAlt, padding: '8px 0' }}>
            <div style={{ padding: '0 12px 6px', fontSize: FONT.xs, fontWeight: 600, color: COLOR.muted, letterSpacing: 0.3, textTransform: 'uppercase' }}>
                Add a link
            </div>
            {candidates.length === 0 && (
                <div style={{ padding: '2px 12px 4px', fontSize: FONT.xs, color: COLOR.faint }}>
                    Nothing matching “{query}” can be linked to this element.
                </div>
            )}
            {candidates.map(candidate => {
                const color = elementColor(candidate.element, model);
                return (
                    <div key={candidate.element.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 12px', flexWrap: 'wrap' }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 8, flex: '1 1 220px', minWidth: 0 }}>
                            <IdChip ids={candidate.ids} color={color} />
                            <span className="truncate" style={{ fontSize: FONT.sm, color: COLOR.primary, minWidth: 0 }}>{candidate.element.name}</span>
                            <span style={{ fontSize: 10, color: COLOR.faint, flexShrink: 0 }}>{ontologyLabel(model.registries, candidate.element.kind)}</span>
                        </span>
                        <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                            {candidate.options.map(option => {
                                const key = `${candidate.element.id}|${option.definition.name}|${option.direction}`;
                                const label = option.definition.label ?? option.definition.name;
                                return (
                                    <button key={key} type="button" disabled={busy === key} onClick={() => onAdd(candidate, option)}
                                        title={option.direction === 'outgoing' ? `This element ${label.toLowerCase()} ${candidate.element.name}` : `${candidate.element.name} ${label.toLowerCase()} this element`}
                                        style={{
                                            fontSize: 11, fontWeight: 600, padding: '2px 9px', borderRadius: 999, cursor: 'pointer',
                                            border: `1px solid ${COLOR.border}`, background: COLOR.surface, color: COLOR.primary,
                                        }}>
                                        {busy === key ? 'Adding…' : `+ ${option.direction === 'outgoing' ? `${label} →` : `← ${label}`}`}
                                    </button>
                                );
                            })}
                            {candidate.more.length > 0 && (
                                <select aria-label={`More relationships with ${candidate.element.name}`} value=""
                                    onChange={event => {
                                        const option = candidate.more[Number(event.target.value)];
                                        if (option) onAdd(candidate, option);
                                    }}
                                    style={{ fontSize: 11, padding: '2px 6px', borderRadius: 999, border: `1px solid ${COLOR.border}`, background: COLOR.surface, color: COLOR.muted, cursor: 'pointer' }}>
                                    <option value="">{candidate.options.length ? 'More…' : 'Link as…'}</option>
                                    {candidate.more.map((option, at) => {
                                        const label = option.definition.label ?? option.definition.name;
                                        return <option key={`${option.definition.name}|${option.direction}`} value={at}>
                                            {option.direction === 'outgoing' ? `${label} →` : `← ${label}`}
                                        </option>;
                                    })}
                                </select>
                            )}
                        </span>
                    </div>
                );
            })}
        </section>
    );
}

function StatusBanner({ status, onAddToView, onDismiss, model }: {
    status: RelationshipStatus;
    onAddToView: () => void;
    onDismiss: () => void;
    model: MemoModelDTO;
}) {
    const success = status.kind === 'success';
    const elementName = status.offerAddToView
        ? model.elements[status.offerAddToView.elementId]?.name ?? status.offerAddToView.elementId
        : null;
    return (
        <div
            className="text-xs p-2 rounded-lg mt-2"
            style={{
                background: success ? '#F0FDF4' : '#FEF2F2',
                border: `1px solid ${success ? '#BBF7D0' : '#FECACA'}`,
                color: success ? '#166534' : '#DC2626',
            }}
        >
            <div className="flex items-start gap-1.5">
                <span className="flex-1">{status.message}</span>
                <button
                    onClick={onDismiss}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', lineHeight: 1 }}
                    aria-label="Dismiss"
                >
                    ×
                </button>
            </div>
            {status.profileMessage && (
                <div className="mt-1" style={{ color: '#92400E' }}>
                    Relationship created in the model, but this view profile does not display this
                    relationship type.
                </div>
            )}
            {status.offerAddToView && (
                <button
                    onClick={onAddToView}
                    className="mt-1.5 px-2 py-0.5 rounded"
                    style={{ background: '#FFFFFF', border: '1px solid #BBF7D0', color: '#166534', cursor: 'pointer', fontSize: FONT.xs }}
                >
                    Relationship created. Add {elementName} to this view?
                </button>
            )}
        </div>
    );
}

/** A relationship the server has not answered on yet — never a model fact. */
function PendingRelationshipRow({ pending, model, onDismiss }: {
    pending: PendingRelationship;
    model: MemoModelDTO;
    onDismiss: () => void;
}) {
    const oppositeId = pending.direction === 'outgoing' ? pending.targetId : pending.sourceId;
    const opposite = model.elements[oppositeId];
    const failed = pending.status === 'failed';
    return (
        <div
            className="flex items-center gap-1.5 ml-2 rounded"
            style={{
                padding: '4px 8px',
                fontSize: FONT.xs,
                background: failed ? '#FEF2F2' : '#F9FAFB',
                color: failed ? '#DC2626' : '#6B7280',
                fontStyle: failed ? 'normal' : 'italic',
            }}
        >
            <span>{pending.direction === 'outgoing' ? '→' : '←'}</span>
            <span className="px-1 py-0.5 rounded flex-shrink-0" style={{ background: '#E5E7EB', color: '#6B7280', fontSize: FONT.xs }}>
                {pending.label}
            </span>
            <span className="truncate flex-1">{opposite?.name ?? oppositeId}</span>
            {failed ? (
                <>
                    <span className="truncate" style={{ fontSize: '10px', maxWidth: 90 }} title={pending.error}>
                        {pending.error}
                    </span>
                    <button
                        onClick={onDismiss}
                        style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }}
                        aria-label="Dismiss failed relationship"
                    >
                        ×
                    </button>
                </>
            ) : (
                <span style={{ fontSize: '10px' }}>saving…</span>
            )}
        </div>
    );
}
