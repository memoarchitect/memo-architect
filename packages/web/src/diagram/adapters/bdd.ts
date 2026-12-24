// Block definition diagram: what is made of what. Ports and values are lists inside a block, never blocks of their own.

import type { MemoElement, MemoModelDTO } from '@engine/browser';
import { pickCompartmentEntries, portCompartmentEntries } from '../../views/templates/composition-tree';
import { buildGeneralViewTree } from '../../views/templates/general-view';
import type { CoreEdge, CoreGraph, CoreSection } from '../core/graph';
import { readModel, type AdapterOptions } from './reading';

export interface BddOptions extends AdapterOptions {
    /** The view it is drawn for, whose `expose` names its subject. */
    view?: MemoElement;
    /** Show the parts as they are used rather than the project's own definitions; without this, a usage of none is left out. */
    usages?: boolean;
    /** The relationship types that make a whole of parts; every composition when left out. */
    hierarchy?: readonly string[];
    /** Leave the lists of ports and values out. */
    plain?: boolean;
}

/** What a block says without a list of values: its name and its kind. */
const SAID = new Set(['label', 'usageType', 'actionType', 'behaviorKind']);

/** The model with every element under the name its source declares: a usage names its definition by that, not by the label. */
const byDeclaredName = (model: MemoModelDTO): MemoModelDTO => ({
    ...model, elements: Object.fromEntries(Object.entries(model.elements).map(([id, element]) => [id, element.shortName ? { ...element, name: element.shortName } : element])),
});

export function bddGraph(model: MemoModelDTO, { view, usages, hierarchy, plain = false, ...options }: BddOptions = {}): CoreGraph {
    const read = readModel(model, options);
    const tree = buildGeneralViewTree(byDeclaredName(model), options.include && (element => options.include!(model.elements[element.id])), hierarchy, view, usages);
    const elements = [...tree.elements.keys()].map(id => model.elements[id]);
    const values = (element: MemoElement) => pickCompartmentEntries({ ...element, attributes: Object.fromEntries(Object.entries(element.attributes).filter(([name]) => !SAID.has(name))) });
    const sections = (element: MemoElement): CoreSection[] => plain ? [] : [
        { title: 'values', entries: values(element).map(({ key, value }) => `${key} = ${value}`) },
        { title: 'ports', entries: portCompartmentEntries(element, model).map(({ key, value }) => key ? `${key} : ${value}` : value) },
    ].filter(({ entries }) => entries.length > 0);
    const edges: CoreEdge[] = [...tree.childrenMap].flatMap(([whole, parts]) => parts.map(part => ({
        id: `${whole} > ${part}`, source: whole, target: part, sourceMark: 'diamond' as const, targetMark: 'none' as const, color: read.colorOf(model.elements[whole]),
    })));
    return { nodes: elements.map(element => read.node(element, { sections: sections(element) })), edges, legend: read.legend(elements), direction: 'down' };
}
