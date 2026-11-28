// ─── The element page's Relations tab ────────────────────────────────────────
//
// One group per relationship whose typed ends accept the element's kind, both
// ways ("Points to it", "It points to"), from the ontology's relationship
// registry and legality. An empty group is a gap, so it is shown, not hidden.
// "+" offers only the elements whose kind the other end accepts; the link is
// previewed ("Your change") and then written through relationship:create. A
// related element opens its own page; Back returns. Relations that type neither
// end (`isUniversalRelationship`) fit every kind, so they are folded.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState } from 'react';
import {
    compatibleRelationshipTargets, isAuthorableRelationship, isUniversalRelationship, legalRelationshipsForElement, toModelType,
    type MemoElement, type MemoModelDTO, type MemoRelationship, type RelationshipDefinitionDTO, type RelationshipDirection,
} from '@memoarchitect/tools/browser';
import { previewRelationshipCreate, type PreviewAnswer } from '../../lib/write-preview';
import { getRegistries, useModelStore } from '../../store/model-store';
import { WritePreviewBlock } from '../WritePreviewBlock';
import { isRemovable } from '../../lib/relationship-removable';
import { COLOR, FONT } from '../../styles/tokens';

interface Group {
    key: string;
    definition?: RelationshipDefinitionDTO;
    type: string;
    label: string;
    direction: RelationshipDirection;
    links: MemoRelationship[];
    universal: boolean;
}

const small = { padding: '2px 8px', borderRadius: 6, border: `1px solid ${COLOR.border}`, background: COLOR.surface, color: COLOR.primary, fontSize: FONT.xs, cursor: 'pointer' } as const;

/** The groups of one element: every relationship its kind may take part in, each way, with the links it has. */
export function relationGroups(element: Pick<MemoElement, 'id' | 'kind'>, model: Pick<MemoModelDTO, 'relationships' | 'registries'>): Group[] {
    const registries = getRegistries(model as MemoModelDTO);
    const groups = new Map<string, Group>();
    const keyOf = (type: string, direction: RelationshipDirection) => `${toModelType(type)}|${direction}`;
    for (const { definition, directions } of legalRelationshipsForElement(element, registries)) {
        for (const direction of directions) groups.set(keyOf(definition.name, direction), {
            key: keyOf(definition.name, direction), definition, type: definition.name, label: definition.label ?? definition.name,
            direction, links: [], universal: isUniversalRelationship(definition),
        });
    }
    for (const relationship of model.relationships) {
        const direction: RelationshipDirection | undefined = relationship.sourceId === element.id ? 'outgoing' : relationship.targetId === element.id ? 'incoming' : undefined;
        if (!direction) continue;
        const key = keyOf(relationship.type, direction);
        const group = groups.get(key) ?? groups.set(key, {
            key, type: relationship.type, label: relationship.type, direction, links: [],
            universal: false,
        }).get(key)!;
        group.links.push(relationship);
    }
    return [...groups.values()];
}

export function RelationGroups({ element, model, writable }: { element: MemoElement; model: MemoModelDTO; writable: boolean }) {
    const groups = useMemo(() => relationGroups(element, model), [element, model]);
    const [adding, setAdding] = useState<string>();
    const column = (direction: RelationshipDirection) => {
        const mine = groups.filter(group => group.direction === direction);
        const specific = mine.filter(group => !group.universal || group.links.length);
        const universal = mine.filter(group => group.universal && !group.links.length);
        return <section aria-label={direction === 'incoming' ? 'Points to it' : 'It points to'} style={{ flex: '1 1 320px', minWidth: 0 }}>
            <h3 style={{ fontSize: FONT.sm, color: COLOR.primary, margin: '0 0 6px' }}>{direction === 'incoming' ? 'Points to it' : 'It points to'}</h3>
            {specific.map(group => <GroupRow key={group.key} group={group} element={element} model={model} writable={writable}
                adding={adding === group.key} onAdd={open => setAdding(open ? group.key : undefined)} />)}
            {!specific.length && <p style={{ color: COLOR.faint, fontSize: FONT.sm, margin: 0 }}>No relationship the ontology declares reaches it this way.</p>}
            {universal.length > 0 && <details style={{ marginTop: 6 }}>
                <summary style={{ cursor: 'pointer', fontSize: FONT.xs, color: COLOR.muted }}>{universal.length} general {universal.length === 1 ? 'relation' : 'relations'} any element can take</summary>
                {universal.map(group => <GroupRow key={group.key} group={group} element={element} model={model} writable={writable}
                    adding={adding === group.key} onAdd={open => setAdding(open ? group.key : undefined)} />)}
            </details>}
        </section>;
    };
    return <div aria-label="Relations" style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>{column('incoming')}{column('outgoing')}</div>;
}

function GroupRow({ group, element, model, writable, adding, onAdd }: {
    group: Group; element: MemoElement; model: MemoModelDTO; writable: boolean; adding: boolean; onAdd: (open: boolean) => void;
}) {
    const setActiveView = useModelStore(s => s.setActiveView);
    const selectElement = useModelStore(s => s.selectElement);
    const authorable = Boolean(group.definition && isAuthorableRelationship(group.definition));
    const deleteRelationship = useModelStore(s => s.deleteRelationship);
    const [removing, setRemoving] = useState<string>();
    const [failed, setFailed] = useState<string>();
    const remove = async (id: string) => {
        setRemoving(id); setFailed(undefined);
        const outcome = await deleteRelationship(id);
        setRemoving(undefined);
        if (!outcome.success) setFailed(outcome.error ?? 'The link could not be removed.');
    };
    const open = (id: string) => {
        const other = model.elements[id];
        if (!other) return;
        // The app pushes the element's address for the new view, so the browser's Back returns to this page.
        selectElement(id);
        setActiveView({ type: 'element-detail', elementId: id });
    };
    return <div data-relation={group.key} style={{ padding: '6px 0', borderBottom: `1px solid ${COLOR.borderLight}` }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: FONT.sm, fontWeight: 600, color: COLOR.secondary }}>{group.label}</span>
            <code style={{ fontSize: 11, color: COLOR.faint }}>{group.type}</code>
            {writable && authorable && <button type="button" style={{ ...small, marginLeft: 'auto' }} aria-label={`Add ${group.label} ${group.direction === 'incoming' ? 'to' : 'from'} ${element.name}`}
                onClick={() => onAdd(!adding)}>{adding ? 'Close' : '+ link…'}</button>}
        </div>
        {group.links.length
            ? <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>{group.links.map(link => {
                const otherId = group.direction === 'outgoing' ? link.targetId : link.sourceId;
                return <span key={link.id} style={{ display: 'inline-flex', gap: 2 }}>
                    <button type="button" style={small} onClick={() => open(otherId)}>{model.elements[otherId]?.name ?? otherId}</button>
                    {writable && isRemovable(link) && <button type="button" style={{ ...small, padding: '2px 6px' }} aria-label={`Remove ${group.label} with ${model.elements[otherId]?.name ?? otherId}`}
                        disabled={removing === link.id} onClick={() => void remove(link.id)}>×</button>}
                </span>;
            })}</div>
            : <div style={{ fontSize: FONT.xs, color: COLOR.faint, marginTop: 2 }}>none</div>}
        {failed && <div role="alert" style={{ fontSize: FONT.xs, color: '#B42318', marginTop: 2 }}>{failed}</div>}
        {adding && group.definition && <LinkPicker definition={group.definition} direction={group.direction} element={element} model={model} onDone={() => onAdd(false)} />}
    </div>;
}

function LinkPicker({ definition, direction, element, model, onDone }: {
    definition: RelationshipDefinitionDTO; direction: RelationshipDirection; element: MemoElement; model: MemoModelDTO; onDone: () => void;
}) {
    const createRelationship = useModelStore(s => s.createRelationship);
    const [query, setQuery] = useState('');
    const [chosen, setChosen] = useState<string>();
    const [answer, setAnswer] = useState<PreviewAnswer>();
    const [checking, setChecking] = useState(false);
    const [writing, setWriting] = useState(false);
    const candidates = useMemo(() => compatibleRelationshipTargets(element, definition, direction, model, getRegistries(model), { query }), [element, definition, direction, model, query]);
    const request = (otherId: string) => ({
        type: definition.name, direction, selectedElementId: element.id,
        sourceId: direction === 'outgoing' ? element.id : otherId, targetId: direction === 'outgoing' ? otherId : element.id,
    });
    const choose = async (otherId: string) => {
        setChosen(otherId);
        setChecking(true);
        setAnswer(await previewRelationshipCreate(request(otherId)));
        setChecking(false);
    };
    const add = async () => {
        if (!chosen) return;
        setWriting(true);
        const outcome = await createRelationship(request(chosen));
        setWriting(false);
        if (outcome.success) onDone();
        else setAnswer({ success: false, error: outcome.error ?? 'The link could not be written.' });
    };
    return <div style={{ marginTop: 6, padding: 8, border: `1px solid ${COLOR.border}`, borderRadius: 8, background: COLOR.surfaceAlt }}>
        <input aria-label={`Find an element for ${definition.label ?? definition.name}`} placeholder="Find by name or id…" value={query} onChange={event => setQuery(event.target.value)}
            style={{ width: '100%', fontSize: FONT.sm, padding: '4px 6px', border: `1px solid ${COLOR.border}`, borderRadius: 6 }} />
        <div style={{ fontSize: 11, color: COLOR.muted, margin: '4px 0' }}>Only the kinds this relationship accepts at its other end.</div>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, maxHeight: 220, overflowY: 'auto' }}>
            {candidates.slice(0, 60).map(candidate => <li key={candidate.element.id}>
                <button type="button" aria-pressed={chosen === candidate.element.id} onClick={() => void choose(candidate.element.id)}
                    style={{ ...small, border: 0, background: chosen === candidate.element.id ? COLOR.surface : 'transparent', width: '100%', textAlign: 'left' }}>
                    {candidate.element.name} <span style={{ color: COLOR.faint }}>· {candidate.kind}</span></button></li>)}
            {!candidates.length && <li style={{ fontSize: FONT.xs, color: COLOR.faint }}>No element of an accepted kind{query ? ' matches' : ''}.</li>}
        </ul>
        {chosen && <WritePreviewBlock answer={answer} checking={checking}>
            <button type="button" style={{ ...small, background: COLOR.primary, color: '#fff', border: 0 }} disabled={writing || checking || !(answer?.success && answer.preview?.accepted)} onClick={() => void add()}>{writing ? 'Adding…' : 'Add link'}</button>
            <button type="button" style={small} onClick={onDone}>Cancel</button>
        </WritePreviewBlock>}
    </div>;
}
