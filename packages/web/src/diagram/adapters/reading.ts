// What every adapter asks of the model: which ontology kind an element is, and the node that stands for it. Kinds,
// words and colours come from the ontology, so a project's own specialisations are drawn as what they specialise.

import { indexKinds, kindConformsTo, type MemoElement, type MemoModelDTO } from '@engine/browser';
import { elementColor } from '../../lib/element-colors';
import { ontologyKindOf, usageDisplayName } from '../../lib/element-presentation';
import { typeLabel } from '../../lib/ontology-labels';
import type { CoreLegend, CoreNode } from '../core/graph';

/** Which elements a drawing may show: a view's selection, a system's scope. */
export interface AdapterOptions { include?: (element: MemoElement) => boolean }

export interface Reading {
    elements: MemoElement[];
    /** The ontology kind an element is, past the project's own definitions. */
    kindOf: (element: MemoElement) => string;
    /** Whether an element is of this ontology kind or one that specialises it. */
    is: (element: MemoElement, kind: string) => boolean;
    colorOf: (element: MemoElement) => string;
    node: (element: MemoElement, extra?: Partial<CoreNode>) => CoreNode;
    /** One entry for each kind among these, in the order they come. */
    legend: (elements: Iterable<MemoElement>) => CoreLegend;
}

export function readModel(model: MemoModelDTO, { include }: AdapterOptions = {}): Reading {
    const kinds = model.registries?.kinds ?? [], registry = indexKinds(kinds), known = new Set(kinds.map(kind => kind.name));
    const kindOf = (element: MemoElement) => {
        const kind = ontologyKindOf(model, model.registries, element.kind);
        if (known.has(kind)) return kind;
        // A usage of a project's own definition can carry only the construct it is; its definition knows the kind.
        const definition = element.typedBy ? model.elements[element.typedBy] : undefined;
        return definition ? ontologyKindOf(model, model.registries, definition.kind) : kind;
    };
    const colorOf = (element: MemoElement) => elementColor({ ...element, kind: kindOf(element) }, model);
    return {
        elements: Object.values(model.elements).filter(element => !include || include(element)),
        kindOf, colorOf,
        is: (element, kind) => kindConformsTo(kindOf(element), kind, registry),
        node: (element, extra) => ({
            id: element.id, label: usageDisplayName(model, element), caption: `«${typeLabel(model, kindOf(element))}»`,
            color: colorOf(element), title: element.doc || undefined, ...extra,
        }),
        legend: elements => {
            const entries = new Map<string, CoreLegend['entries'][number]>();
            for (const element of elements) {
                const kind = kindOf(element);
                if (!entries.has(kind)) entries.set(kind, { value: kind, label: typeLabel(model, kind), color: colorOf(element) });
            }
            return { entries: [...entries.values()] };
        },
    };
}

/** The member an enumeration value names: `StateKind::mode` is `mode`. */
export const memberOf = (value: string | undefined) => value?.split('::').pop()?.trim() || undefined;
