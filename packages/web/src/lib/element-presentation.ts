// ─── How an element presents itself ──────────────────────────────────────────
//
// Every place that draws a model element — a diagram box, a chip, a list row,
// a read view — shows the same three things: its name, its stereotype (the
// ontology kind it is, «System function») and its colour. They are worked out
// here, once, from the model, and drawn by `components/ElementHeading.tsx`. A
// renderer that needs something else adds it beside these, never instead.
// ─────────────────────────────────────────────────────────────────────────────

import { indexKinds } from '@engine/browser';
import type { MemoModelDTO } from '@engine/browser';
import { elementColor } from './element-colors';
import { typeLabel } from './ontology-labels';
import { useModelStore } from '../store/model-store';

type Element = MemoModelDTO['elements'][string];
type Model = MemoModelDTO | null | undefined;

export interface ElementPresentation {
    /** What the element is called. */
    name: string;
    /** The SysML v2 construct keyword («part», «action», «requirement», ...). */
    construct: string;
    /** The ontology kind it is, by label («System function»), past any project definition it is typed by. */
    stereotype: string;
    /** The type it is declared with (`: InfusionSystem`), by label: the project's definition when it has one. */
    typeName: string;
    /** Its kind's colour. */
    color: string;
}

const projectDefinitions = new WeakMap<object, Set<string>>();

/**
 * The ontology kind (its name, `System`) an element of this kind is, past the project's own definitions: a usage typed
 * by one (`part pump : InfusionPumpSystem`) is the ontology kind that definition specializes, found by walking the
 * kind registry's supertypes. What groups and filters by stereotype go by.
 */
export function ontologyKindOf(
    model: Pick<MemoModelDTO, 'elements'>,
    registries: Pick<NonNullable<MemoModelDTO['registries']>, 'kinds'> | undefined,
    elementKind: string,
): string {
    let names = projectDefinitions.get(model);
    if (!names) {
        names = new Set(Object.values(model.elements).filter(item => item.isDefinition).flatMap(item => [item.shortName, item.id.split('::').pop()].filter((name): name is string => !!name)));
        projectDefinitions.set(model, names);
    }
    const kinds = indexKinds(registries?.kinds ?? []);
    let kind = elementKind.split('::').pop() ?? elementKind;
    for (const seen = new Set<string>(); names.has(kind) && !seen.has(kind);) {
        seen.add(kind);
        const parent = kinds.get(kind)?.superType?.split('::').pop();
        if (!parent) break;
        kind = parent;
    }
    return kind;
}

/**
 * The ontology kind an element is shown as, by label. A usage typed by one of the project's own definitions
 * (`part nurse : NurseActor`) is shown by the ontology kind that definition specializes («User»).
 */
export function stereotypeOf(model: MemoModelDTO, element: Pick<Element, 'kind'>): string {
    return typeLabel(model, ontologyKindOf(model, model.registries, element.kind));
}

/** Keep a usage's own label, falling back to the declared type's label for a bare usage name. */
export function usageDisplayName(model: MemoModelDTO, usage: Element): string {
    if (usage.attributes?.label || usage.name !== usage.shortName) return usage.name;
    const definitionId = usage.typedBy ?? model.workspaceMembership?.definitionOf?.[usage.id];
    return (definitionId && model.elements[definitionId]?.attributes?.label) || usage.name;
}

/** The SysML v2 construct keyword for an element's ontology kind (`part`, `action`, `requirement`, ...). */
export function constructOf(model: MemoModelDTO, element: Pick<Element, 'kind'>): string {
    const baseKind = ontologyKindOf(model, model.registries, element.kind);
    const raw = model.registries?.kinds.find(k => k.name === baseKind)?.construct;
    if (!raw) return 'part';
    return raw.replace(/\s+def$/, '').trim() || 'part';
}

/** An element's name, SysML construct, stereotype, declared type and colour. */
export function presentElement(model: Model, element: Pick<Element, 'kind' | 'name'>): ElementPresentation {
    return {
        name: element.name,
        construct: model ? constructOf(model, element) : 'part',
        stereotype: model ? stereotypeOf(model, element) : element.kind,
        typeName: typeLabel(model, element.kind),
        color: elementColor(element, model),
    };
}

/** The stereotype of an element of this kind, for a renderer that has the kind but not the model. */
export function kindStereotype(kind: string, model?: Model): string {
    const source = model ?? useModelStore.getState().model;
    return source ? stereotypeOf(source, { kind }) : kind;
}
