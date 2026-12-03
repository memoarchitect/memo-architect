// ─── The fix an open item offers ─────────────────────────────────────────────
//
// Which fix belongs to which rule is ontology data: the rule's `fix` attribute,
// one of a closed set, carried on each finding (`violation.fix`). This module
// turns that value into the action that already exists for it:
//
//   placeUnder     Place under: the read view's own picker, or the read view
//   allocateTo     Allocate to…: the page where the subject is allocated
//   realizeBy      Realize by…: the page where the subject is linked across layers
//   makePrecise    Make precise: the read view's interface form
//   yesNo          Yes / No: writes the one attribute the rule reads
//   createAndLink  Create and link…: the New element form, then the link the rule
//                  navigates (`violation.relations`), its kinds from the registry
//
// A finding with no fix, or whose fix has nowhere to go here, offers "Open the
// element". Both open-item lists (the edit page's and the read view's) use this.
// ─────────────────────────────────────────────────────────────────────────────

import { useState, type ReactNode } from 'react';
import {
    findRelationshipDefinition, isAuthorableRelationship, kindConformsTo, indexKinds, legalRelationshipDirections,
    type MemoModelDTO, type RelationshipDefinitionDTO, type RelationshipDirection, type Violation,
} from '@memoarchitect/tools/browser';
import { useModelStore } from '../store/model-store';
import { NewElementForm } from './NewElementForm';

/** A rule's fix, as the ontology's `RuleFixKind` names it. */
export type RuleFix = NonNullable<Violation['fix']>;

/** The fixes that take the reader to another page, where the action lives. */
export type FixDestination = 'placeUnder' | 'allocateTo' | 'realizeBy' | 'makePrecise';

const LABEL: Record<FixDestination, string> = {
    placeUnder: 'Place under…',
    allocateTo: 'Allocate to…',
    realizeBy: 'Realize by…',
    makePrecise: 'Make precise',
};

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

/** The attribute a Yes / No fix writes: the one attribute its rule reads, when it reads exactly one. */
export function yesNoAttribute(violation: Violation): string | undefined {
    return violation.attributes?.length === 1 ? violation.attributes[0] : undefined;
}

export function OpenItemFix({ model, violation, canWrite, workspace, onOpen, onGo, placeUnder, onMakePrecise, onNotice }: {
    model: MemoModelDTO;
    violation: Violation;
    canWrite: boolean;
    workspace?: string | null;
    onOpen: (id: string) => void;
    /** Takes the reader to the page where a fix lives; absent, those fixes open the element instead. */
    onGo?: (fix: FixDestination, violation: Violation) => void;
    /** The read view's Place under picker, shown in place of going to the read view. */
    placeUnder?: ReactNode;
    /** The read view's Make precise form, opened in place of going to the read view. */
    onMakePrecise?: () => void;
    onNotice?: (notice: { error: boolean; message: string }) => void;
}) {
    const [creating, setCreating] = useState(false);
    const [saving, setSaving] = useState(false);
    const subject = model.elements[violation.elementId];
    const name = subject?.name ?? violation.elementName;
    const open = <button type="button" className="pathway-button" onClick={() => onOpen(violation.elementId)} disabled={!subject}>Open the element</button>;
    if (!canWrite || !violation.fix) return open;
    const fix: RuleFix = violation.fix;

    if (fix === 'createAndLink') {
        const create = createAndLinkFor(model, violation);
        if (!create) return open;
        const kindLabel = create.kinds.length === 1 ? (model.registries?.kinds.find(kind => kind.name === create.kinds[0])?.label ?? create.kinds[0]).toLowerCase() : 'element';
        return <>
            <button type="button" className="pathway-button pathway-button--primary" aria-pressed={creating} onClick={() => setCreating(current => !current)}>Create and link…</button>
            {creating && <NewElementForm model={model} kinds={create.kinds} inside={workspace ?? undefined} initiallyOpen saveLabel="Create and link"
                addLabel={`New ${kindLabel}, linked to ${name}`}
                onCancel={() => setCreating(false)}
                onCreated={async id => {
                    setCreating(false);
                    const outcome = await useModelStore.getState().createRelationship({ type: create.definition.name, direction: create.direction, selectedElementId: violation.elementId,
                        sourceId: create.direction === 'outgoing' ? violation.elementId : id, targetId: create.direction === 'outgoing' ? id : violation.elementId });
                    onNotice?.(outcome.success ? { error: false, message: `Created ${useModelStore.getState().model?.elements[id]?.name ?? 'it'} and linked it to ${name}.` }
                        : { error: true, message: `Created, but not linked: ${outcome.error ?? 'the link was refused.'}` });
                }} />}
        </>;
    }

    if (fix === 'yesNo') {
        const attribute = yesNoAttribute(violation);
        if (!attribute || !subject) return open;
        const answer = async (value: boolean) => {
            setSaving(true);
            const store = useModelStore.getState();
            store.updateElementAttribute(violation.elementId, attribute, String(value));
            await store.applyEdit(violation.elementId);
            setSaving(false);
        };
        return <span role="group" aria-label={`${name}: ${attribute}`} style={{ display: 'inline-flex', gap: 6 }}>
            <button type="button" className="pathway-button" disabled={saving} onClick={() => void answer(true)}>Yes</button>
            <button type="button" className="pathway-button" disabled={saving} onClick={() => void answer(false)}>No</button>
        </span>;
    }

    if (fix === 'placeUnder' && placeUnder) return <>{placeUnder}</>;
    if (fix === 'makePrecise' && onMakePrecise) return <button type="button" className="pathway-button pathway-button--primary" onClick={onMakePrecise}>Make precise</button>;
    if (!onGo) return open;
    return <button type="button" className="pathway-button pathway-button--primary" onClick={() => onGo(fix, violation)}>{LABEL[fix]}</button>;
}
