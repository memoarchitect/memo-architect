// Two drawings of what surrounds one thing: a system among the people and systems it deals with, and a risk with what
// leads to it, what comes of it and what is done about it.

import { contextRelationTypes, type MemoModelDTO, type MemoRelationship } from '@engine/browser';
import { ontologyLabel } from '../../lib/ontology-labels';
import { COMPOSITION_REL_TYPES } from '../../views/templates/composition-tree';
import { systemOfInterestOf } from '../../views/templates/context-view';
import { isPortElement } from '../../views/templates/interconnection-view';
import type { CoreEdge, CoreGraph } from '../core/graph';
import { readModel, type AdapterOptions } from './reading';

export interface ContextOptions extends AdapterOptions {
    /** The system it is about; the one the model marks, or the most connected, when left out. */
    subject?: string;
}

export function contextGraph(model: MemoModelDTO, { subject, ...options }: ContextOptions = {}): CoreGraph {
    const read = readModel(model, options);
    const candidates = new Map(read.elements.filter(element => !isPortElement(element)).map(element => [element.id, element]));
    const types = contextRelationTypes(model.registries?.relationships);
    const interactions = model.relationships.filter(rel => types.has(rel.type.split('::').pop()!.toLowerCase()) && candidates.has(rel.sourceId) && candidates.has(rel.targetId));
    const involved = [...candidates.values()].filter(element => element.id === subject || interactions.some(rel => rel.sourceId === element.id || rel.targetId === element.id));
    if (involved.length === 0) return { nodes: [], edges: [] };
    const system = systemOfInterestOf(involved, element => interactions.filter(rel => rel.targetId === element.id).length, subject);
    const its = interactions.filter(rel => rel.targetId === system.id && rel.sourceId !== system.id);
    const around = new Set(its.map(rel => rel.sourceId));
    const drawn = involved.filter(element => element === system || around.has(element.id));
    return {
        nodes: drawn.map(element => read.node(element, { shape: element === system ? 'block' : 'rounded' })),
        // The ends say who takes part and in what, not which way anything goes, so the line has no arrow.
        edges: its.map(rel => ({ id: rel.id, source: rel.sourceId, target: rel.targetId, targetMark: 'none', label: rel.attributes?.interactionLabel || undefined })),
        legend: read.legend(drawn), direction: 'right',
    };
}

export interface RiskOptions extends AdapterOptions {
    /** Draw only what leads to this one, what comes of it, and what touches either. */
    focus?: string;
}

export function riskGraph(model: MemoModelDTO, { focus, ...options }: RiskOptions = {}): CoreGraph {
    const read = readModel(model, options);
    const shown = new Map(read.elements.filter(element => !element.isDefinition).map(element => [element.id, element]));
    const links = model.relationships.filter(rel => !COMPOSITION_REL_TYPES.has(rel.type) && rel.sourceId !== rel.targetId && shown.has(rel.sourceId) && shown.has(rel.targetId));
    // A link of the chain joins two risk items: a hazard, a situation, a harm. Everything else hangs on one of them.
    const items = new Set([...shown.values()].filter(element => read.is(element, 'RiskItem')).map(element => element.id));
    const chain = links.filter(rel => items.has(rel.sourceId) && items.has(rel.targetId));
    const touching = links.filter(rel => items.has(rel.sourceId) !== items.has(rel.targetId));

    const reach = (from: Iterable<string>, near: 'sourceId' | 'targetId', far: 'sourceId' | 'targetId') => {
        const seen = new Set(from);
        for (const id of seen) for (const rel of chain) if (rel[near] === id) seen.add(rel[far]);
        return seen;
    };
    // A control or a risk in focus stands for the items it is linked to.
    const starts = focus === undefined ? items : items.has(focus) ? [focus]
        : touching.flatMap(rel => rel.sourceId === focus ? [rel.targetId] : rel.targetId === focus ? [rel.sourceId] : []);
    const kept = new Set([...reach(starts, 'sourceId', 'targetId'), ...reach(starts, 'targetId', 'sourceId')]);
    const drawnLinks = [...chain.filter(rel => kept.has(rel.sourceId) && kept.has(rel.targetId)), ...touching.filter(rel => kept.has(rel.sourceId) || kept.has(rel.targetId))];
    const drawnIds = new Set([...kept, ...drawnLinks.flatMap(rel => [rel.sourceId, rel.targetId])]);
    const drawn = [...shown.values()].filter(element => drawnIds.has(element.id));
    const edge = (rel: MemoRelationship): CoreEdge => ({
        id: rel.id, source: rel.sourceId, target: rel.targetId, label: ontologyLabel(model.registries, rel.type), line: items.has(rel.sourceId) && items.has(rel.targetId) ? 'solid' : 'dashed',
    });
    return { nodes: drawn.map(element => read.node(element, { shape: items.has(element.id) ? 'block' : 'rounded' })), edges: drawnLinks.map(edge), legend: read.legend(drawn), direction: 'right' };
}
