// ─── How an element presents itself ──────────────────────────────────────────
//
// Every place that draws a model element — a diagram box, a chip, a list row,
// a read view — shows the same three things: its name, its stereotype (the
// ontology kind it is, «System function») and its colour. They are worked out
// here, once, from the model, and drawn by `components/ElementHeading.tsx`. A
// renderer that needs something else adds it beside these, never instead.
// ─────────────────────────────────────────────────────────────────────────────

import type { MemoModelDTO } from '@memoarchitect/tools/browser';
import { elementColor } from './element-colors';
import { typeLabel } from './ontology-labels';
import { useModelStore } from '../store/model-store';

type Element = MemoModelDTO['elements'][string];
type Model = MemoModelDTO | null | undefined;

export interface ElementPresentation {
    /** What the element is called. */
    name: string;
    /** The ontology kind it is, by label («System function»), past any project definition it is typed by. */
    stereotype: string;
    /** The type it is declared with (`: InfusionSystem`), by label: the project's definition when it has one. */
    typeName: string;
    /** Its kind's colour. */
    color: string;
}

const projectDefinitions = new WeakMap<object, Set<string>>();

/**
 * The ontology kind an element is shown as. A usage typed by one of the project's own definitions
 * (`part nurse : NurseActor`) is shown by the ontology kind that definition specializes («User»), found by
 * walking the kind registry's supertypes past the project's definitions.
 */
export function stereotypeOf(model: MemoModelDTO, element: Pick<Element, 'kind'>): string {
    let names = projectDefinitions.get(model);
    if (!names) {
        names = new Set(Object.values(model.elements).filter(item => item.isDefinition).flatMap(item => [item.shortName, item.id.split('::').pop()].filter((name): name is string => !!name)));
        projectDefinitions.set(model, names);
    }
    const kinds = new Map((model.registries?.kinds ?? []).map(kind => [kind.name, kind]));
    let kind = element.kind.split('::').pop() ?? element.kind;
    for (const seen = new Set<string>(); names.has(kind) && !seen.has(kind);) {
        seen.add(kind);
        const parent = kinds.get(kind)?.superType?.split('::').pop();
        if (!parent) break;
        kind = parent;
    }
    return typeLabel(model, kind);
}

/** An element's name, stereotype, declared type and colour. */
export function presentElement(model: Model, element: Pick<Element, 'kind' | 'name'>): ElementPresentation {
    return {
        name: element.name,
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
