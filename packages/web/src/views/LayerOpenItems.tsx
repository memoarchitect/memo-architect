// ─── A layer's open items, each with its fix ─────────────────────────────────
//
// The findings of the rules about the layer's kinds, in the chosen system. A
// finding whose rule asks for a relation (`verifiedBy->size() >= 1`, carried as
// `violation.relations`) offers "Create and link": the New element form, offering
// the kinds that relation's other end accepts, then the link. Which kinds and
// which way are read from the relationship registry, never from a table here. A
// finding about an attribute offers "Open the element", where it shows on its
// field. Phase 14 replaces the derivation with each rule's own `fix`.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState } from 'react';
import {
    findRelationshipDefinition, isAuthorableRelationship, kindConformsTo, indexKinds, legalRelationshipDirections,
    type MemoModelDTO, type RelationshipDefinitionDTO, type RelationshipDirection, type ValidationResult, type Violation,
} from '@memoarchitect/tools/browser';
import { layerOpenItems } from '../lib/layer-read-view';
import { useModelStore } from '../store/model-store';
import { NewElementForm } from './NewElementForm';
import { COLOR, FONT } from '../styles/tokens';

/** How a finding is fixed by making something: the relation, which way, and the kinds its other end accepts. */
export interface CreateAndLink { definition: RelationshipDefinitionDTO; direction: RelationshipDirection; kinds: string[] }

export function createAndLinkFor(model: MemoModelDTO, violation: Violation): CreateAndLink | undefined {
    const registries = model.registries;
    const subject = model.elements[violation.elementId];
    if (!registries || !subject) return undefined;
    const index = indexKinds(registries.kinds);
    for (const name of violation.relations ?? []) {
        const definition = findRelationshipDefinition(name, registries);
        if (!definition || !isAuthorableRelationship(definition)) continue;
        // An untyped end is a wildcard: when the subject fits a typed end, that is the end it is at. `Mitigates` takes
        // a hazard at its typed `mitigatedElement`, not at its untyped `control`.
        const legal = legalRelationshipDirections(subject, definition, registries);
        const ownEnd = (direction: RelationshipDirection) => direction === 'outgoing' ? definition.sourceEnd : definition.targetEnd;
        const typed = legal.filter(direction => ownEnd(direction).type);
        const directions = typed.length ? typed : legal;
        for (const direction of directions) {
            const otherEnd = direction === 'outgoing' ? definition.targetEnd : definition.sourceEnd;
            // An end that names no type accepts anything: there is no kind to offer for it.
            if (!otherEnd.type) continue;
            const kinds = registries.kinds.filter(kind => !kind.isAbstract && kindConformsTo(kind.name, otherEnd.type!, index)).map(kind => kind.name);
            if (kinds.length) return { definition, direction, kinds };
        }
    }
    return undefined;
}

export function LayerOpenItems({ model, validation, workspace, kinds, canWrite, onOpen }: {
    model: MemoModelDTO; validation: ValidationResult | null | undefined; workspace: string | null;
    kinds: readonly string[]; canWrite: boolean; onOpen: (id: string) => void;
}) {
    const rules = useMemo(() => layerOpenItems(model, validation, workspace ?? '', kinds), [model, validation, workspace, kinds]);
    const [fixing, setFixing] = useState<string>();
    const [notice, setNotice] = useState<{ error: boolean; message: string }>();
    const count = rules.reduce((sum, rule) => sum + rule.items.length, 0);
    if (!count) return null;
    return <section aria-label="Open items" style={{ padding: '8px 12px', borderBottom: `1px solid ${COLOR.border}`, background: '#fff' }}>
        <details open={count <= 8}>
            <summary style={{ cursor: 'pointer', fontSize: FONT.sm, fontWeight: 600, color: COLOR.primary }}>{count} open {count === 1 ? 'item' : 'items'}</summary>
            {notice && <p role={notice.error ? 'alert' : 'status'} style={{ fontSize: FONT.xs, color: notice.error ? '#B42318' : COLOR.muted, margin: '6px 0' }}>{notice.message}</p>}
            <ul style={{ listStyle: 'none', margin: '6px 0 0', padding: 0 }}>{rules.flatMap(rule => rule.items.map(({ violation }) => {
                const key = `${violation.ruleId}|${violation.elementId}`;
                const fix = canWrite ? createAndLinkFor(model, violation) : undefined;
                const subject = model.elements[violation.elementId];
                return <li key={key} data-open-item={key} style={{ padding: '6px 0', borderTop: `1px solid ${COLOR.borderLight}` }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 11, fontWeight: 600, padding: '1px 7px', borderRadius: 10, background: violation.severity === 'error' ? '#FDECEA' : '#FFF5E6', color: violation.severity === 'error' ? '#B42318' : '#A35B00' }}>{violation.severity === 'error' ? 'Error' : 'Warning'}</span>
                        <strong style={{ fontSize: FONT.sm }}>{subject?.name ?? violation.elementName}</strong>
                        <span style={{ fontSize: FONT.xs, color: COLOR.secondary }}>{violation.description}</span>
                        <code style={{ fontSize: 11, color: COLOR.faint }}>{violation.ruleId}</code>
                        <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                            {fix && <button type="button" className="pathway-button pathway-button--primary" aria-pressed={fixing === key} onClick={() => setFixing(current => current === key ? undefined : key)}>Create and link…</button>}
                            <button type="button" className="pathway-button" onClick={() => onOpen(violation.elementId)}>Open the element</button>
                        </span>
                    </div>
                    {fix && fixing === key && <NewElementForm key={key} model={model} kinds={fix.kinds} inside={workspace ?? undefined} initiallyOpen saveLabel="Create and link"
                        addLabel={`New ${fix.kinds.length === 1 ? (model.registries?.kinds.find(kind => kind.name === fix.kinds[0])?.label ?? fix.kinds[0]).toLowerCase() : 'element'}, linked to ${subject?.name ?? violation.elementName}`}
                        onCancel={() => setFixing(undefined)}
                        onCreated={async id => {
                            setFixing(undefined);
                            const outcome = await useModelStore.getState().createRelationship({ type: fix.definition.name, direction: fix.direction, selectedElementId: violation.elementId,
                                sourceId: fix.direction === 'outgoing' ? violation.elementId : id, targetId: fix.direction === 'outgoing' ? id : violation.elementId });
                            setNotice(outcome.success ? { error: false, message: `Created ${useModelStore.getState().model?.elements[id]?.name ?? 'it'} and linked it to ${subject?.name}.` }
                                : { error: true, message: `Created, but not linked: ${outcome.error ?? 'the link was refused.'}` });
                        }} />}
                </li>;
            }))}</ul>
        </details>
    </section>;
}
