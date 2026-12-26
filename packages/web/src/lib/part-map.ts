// What the Logical, Implementation and Realization pages show: a layer's parts as trees, what each part is given
// from the layer above it, and where each of those things sits. Read once, so a page can ask about every part.

import {
    canonicalFunctionId, endAllowedByRules, functionalCatalog, functionalStructure, indexKinds, isAuthorableRelationship, kindConformsTo, legalRelationshipTypes, toModelType,
    type KindDefinitionDTO, type MemoModelDTO, type MemoRelationship, type RelationshipDefinitionDTO, type RelationshipEndScopes,
} from '@engine/browser';
import type { GuideLayer } from './pathways';
import { functionMap, type FunctionMap } from './function-map';
import { layerMember, layerTrees, placementForest, placementTree, systemParts, type NestingLayer } from './layer-read-view';

type Element = MemoModelDTO['elements'][string];
export type ArchitectureLayer = 'logical' | 'implementation' | 'realization';

export interface PartTree {
    parts: Element[];
    map: FunctionMap;
    /** The element that links are written to. The tree starts from a definition, and allocations go to its usage. */
    anchor: (id: string) => string;
    /** The part of the tree a linked element is shown as. */
    nodeOf: (id: string) => string | undefined;
}

const usageOf = (model: MemoModelDTO, definitionId: string) => Object.entries(model.workspaceMembership?.definitionOf ?? {}).find(([, definition]) => definition === definitionId)?.[0];

function asTree(parts: Element[], parentOf: ReadonlyMap<string, string>, anchors: ReadonlyMap<string, string>, topsAreAreas: boolean): PartTree {
    const nodes = new Map(parts.map(part => [part.id, part.id]));
    for (const [node, anchor] of anchors) nodes.set(anchor, node);
    return { parts, map: functionMap(parts, parentOf, topsAreAreas), anchor: id => anchors.get(id) ?? id, nodeOf: id => nodes.get(id) };
}

/** The parts a system has in a layer that nests: one tree inside the system, or one for each part that realizes it. */
export function nestedParts(model: MemoModelDTO, layer: NestingLayer, workspace: string): PartTree {
    const tabs = layerTrees(model, layer, workspace, layer.kinds);
    const parts = new Map<string, Element>(); const parentOf = new Map<string, string>(); const anchors = new Map<string, string>();
    for (const tab of tabs) {
        for (const part of tab.tree?.parts ?? []) parts.set(part.id, part);
        for (const [id, parent] of tab.tree?.parentOf ?? []) parentOf.set(id, parent);
        for (const root of tab.roots) {
            const definition = model.workspaceMembership?.definitionOf?.[root];
            if (definition && parts.has(definition)) anchors.set(definition, root);
            else if (parts.has(root) && model.elements[root]?.isDefinition) { const usage = usageOf(model, root); if (usage) anchors.set(root, usage); }
        }
    }
    return asTree([...parts.values()], parentOf, anchors, !!layer.treeKinds?.length);
}

/** What a layer that places by allocation holds: each target with what is put in it, and what is not placed yet. */
export function placedParts(model: MemoModelDTO, layer: { placedBy: readonly string[]; kinds: readonly string[] }, nesting: readonly NestingLayer[], workspace: string): PartTree {
    const tree = placementTree(placementForest(model, systemParts(model, nesting, workspace), layer.placedBy, layer.kinds));
    const reached = new Set(tree.parts.map(part => part.id));
    const member = layerMember(model, layer.kinds);
    const placing = new Set(layer.placedBy.map(toModelType));
    const elsewhere = new Set(model.relationships.flatMap(link => placing.has(toModelType(link.type)) ? [link.sourceId, link.targetId] : []));
    // One that nothing is linked to belongs to no system yet, so every system is offered it.
    const loose = Object.values(model.elements).filter(element => element.construct === 'part' && !element.isDefinition && !element.owner && member(element)
        && !reached.has(element.id) && !elsewhere.has(element.id) && element.provenance?.declaration.writable !== false
        && (!model.workspaceMembership?.membership[element.id]?.length || model.workspaceMembership.membership[element.id].includes(workspace)));
    return asTree([...tree.parts, ...loose], tree.parentOf, new Map(), true);
}

/**
 * The functions that concern a system: its function tree, those already used inside it without a tree saying so, and
 * the component functions that carry them out.
 */
export function systemFunctions(model: MemoModelDTO, workspace: string): { functions: Element[]; map: FunctionMap } {
    const members = functionalStructure(model, workspace).members;
    const functions = [...new Map([...functionalCatalog(model, null).filter(fn => members.has(fn.id)), ...functionalCatalog(model, workspace), ...functionalCatalog(model, workspace, 'ComponentFunction')].map(fn => [fn.id, fn])).values()];
    const parents = new Map(functions.map(fn => { const owner = fn.parentAction ?? fn.owner; return [fn.id, owner ? canonicalFunctionId(model, owner) : undefined]; }));
    return { functions, map: functionMap(functions, parents) };
}

// ─── What each part is given ─────────────────────────────────────────────────

export interface Given { element: Element; link: MemoRelationship }
export interface Placements {
    /** What a part is given, by the part. */
    into: ReadonlyMap<string, readonly Given[]>;
    /** The parts something is given to, by that thing. */
    at: ReadonlyMap<string, readonly Given[]>;
}

/** The links of these types from a source the page lists to a part of the tree. */
export function placements(model: MemoModelDTO, tree: PartTree, relations: readonly string[], sourceOf: (id: string) => Element | undefined): Placements {
    const types = new Set(relations.map(toModelType));
    const into = new Map<string, Given[]>(); const at = new Map<string, Given[]>();
    const add = (index: Map<string, Given[]>, id: string, given: Given) => {
        const list = index.get(id) ?? index.set(id, []).get(id)!;
        if (!list.some(item => item.element.id === given.element.id)) list.push(given);
    };
    for (const link of model.relationships) {
        if (!types.has(toModelType(link.type))) continue;
        const source = sourceOf(link.sourceId); const node = tree.nodeOf(link.targetId);
        if (!source || !node || source.id === node) continue;
        add(into, node, { element: source, link });
        add(at, source.id, { element: model.elements[node], link });
    }
    return { into, at };
}

/** The functions each system function is carried out by: a component function realizes it. */
export function realizingIndex(model: MemoModelDTO): ReadonlyMap<string, readonly string[]> {
    const index = new Map<string, string[]>();
    for (const link of model.relationships) if (toModelType(link.type) === 'realizes' && model.elements[link.sourceId]?.construct === 'action')
        (index.get(link.targetId) ?? index.set(link.targetId, []).get(link.targetId)!).push(link.sourceId);
    return index;
}

// ─── What may go where ───────────────────────────────────────────────────────

/**
 * The relation that gives a source to a part, from those the layer is read by and the ontology's ends.
 *
 * A relation whose ends name what they join says what may go where. One whose ends take any part is read from the
 * others: it carries on from where they stop, so it takes what they place things on, and puts it on what they do not name.
 */
export function placementRule(model: MemoModelDTO, relations: readonly string[], layerKinds: readonly string[], scopes: RelationshipEndScopes | undefined) {
    const registries = model.registries; const registry = indexKinds(registries?.kinds ?? []);
    const partKinds = (registries?.kinds ?? []).filter(kind => layerKinds.includes(kind.name) && /^part\b/.test(kind.construct)).map(kind => kind.name);
    const definitions = relations.flatMap(name => registries?.relationships.find(definition => toModelType(definition.name) === toModelType(name)) ?? []).filter(isAuthorableRelationship);
    const named = (type: string | undefined): type is string => !!type && registry.has(type) && !(partKinds.length > 1 && partKinds.every(kind => kindConformsTo(kind, type, registry)));
    const exact = definitions.filter(definition => named(definition.sourceEnd?.type) && named(definition.targetEnd?.type));
    const isA = (kind: string, end: 'sourceEnd' | 'targetEnd') => exact.some(definition => kindConformsTo(kind, definition[end]!.type!, registry));
    const chained = exact.length > 0;
    const cache = new Map<string, RelationshipDefinitionDTO | undefined>();
    /** Whether a kind of element is something these relations give to a part at all. */
    const gives = (kind: string) => !chained || isA(kind, 'sourceEnd') || (exact.length < definitions.length && isA(kind, 'targetEnd'));
    const relationFor = (source: Element, target: Element): RelationshipDefinitionDTO | undefined => {
        if (!registries || source.id === target.id) return undefined;
        const key = `${source.kind}>${target.kind}`;
        if (!cache.has(key)) {
            const legal = new Set(legalRelationshipTypes(source, target, registries).filter(option => option.direction === 'outgoing').map(option => option.definition.name));
            cache.set(key, definitions.find(definition => legal.has(definition.name)
                && endAllowedByRules(scopes, definition.name, 'source', source.kind) && endAllowedByRules(scopes, definition.name, 'target', target.kind)
                && (!chained || exact.includes(definition) || (isA(source.kind, 'targetEnd') && !isA(source.kind, 'sourceEnd') && !isA(target.kind, 'sourceEnd') && !isA(target.kind, 'targetEnd')))));
        }
        return cache.get(key);
    };
    return { gives, relationFor };
}

/** The part kinds a layer lists that can be declared on their own, in the ontology's order. */
export function declarableKinds(model: MemoModelDTO, kinds: readonly string[]): KindDefinitionDTO[] {
    return (model.registries?.kinds ?? []).filter(kind => !kind.isAbstract && /^part\b/.test(kind.construct) && kinds.includes(kind.name));
}

/** Which of the three pages a layer is, from what the method says of it. */
export function architectureLayer(layer: GuideLayer): ArchitectureLayer {
    return layer.placedBy?.length ? 'realization' : layer.treeKinds?.length ? 'implementation' : 'logical';
}
