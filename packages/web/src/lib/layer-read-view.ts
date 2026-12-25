// ─── A layer's read view ─────────────────────────────────────────────────────
//
// What a layer's read view draws and what it reports: the part tree of the
// chosen system within that one layer, and the rules over the layer's kinds that
// the model does not meet. The tree is the model's own nesting (`composes`): a
// usage is made of its definition's parts, as everywhere else. Which kinds belong
// to the layer comes from the method (`elementKinds`), so nothing here names one.
// An element of the layer that no part owns is never drawn loose; it is an open
// item, with the parents it can be placed under.
// ─────────────────────────────────────────────────────────────────────────────

import {
    functionalLinks, indexKinds, isAuthorableRelationship, kindConformsTo, legalRelationshipTypes, notationFor, type RelationshipDefinitionDTO, relationshipSpecificity, relationshipsOfType, ruleStatus, toModelType, whereUsed,
    type KindDefinitionDTO, type MemoElement, type MemoModelDTO, type RuleResult, type RuleStatus, type ValidationResult, type Violation,
} from '@engine/browser';
import { definitionIndex, resolveDefinition } from '../views/templates/composition-tree';
import { ontologyLabel, typeLabel } from './ontology-labels';
import { CHANGE_MARKS, type ChangeMark, type DiagramBadge } from '../views/templates/interconnection-view';
import { childKinds } from '../views/templates/table-authoring';

export interface LayerTree {
    /** The element the view is drawn inside: the system's definition when it has one, else the system. None for several roots. */
    frameId?: string;
    /** Every part of the tree, the frame first, with the ports they own. */
    elementIds: string[];
    /** The parts of the tree, by parent, frame first: where a loose element can be placed. */
    parts: MemoElement[];
    /** How many levels of parts lie below the frame (or below the roots, for several). */
    depth: number;
    /** The part each part of the tree is drawn inside; none for the frame or a root. */
    parentOf: ReadonlyMap<string, string>;
}

/** Whether an element is one of the layer's kinds, or a specialization of one. */
export function layerMember(model: MemoModelDTO, kinds: readonly string[]): (element: MemoElement) => boolean {
    const registry = indexKinds(model.registries?.kinds ?? []);
    return element => kinds.some(kind => kindConformsTo(element.kind, kind, registry));
}

/**
 * The part tree of one system within one layer.
 *
 * A part is made of the parts it owns and, when it is a usage, of the parts of the definition that types
 * it. A child of another layer is not walked into: nesting is per layer, and what links the layers is
 * allocation, never containment.
 */
export function layerTree(model: MemoModelDTO, rootId: string, kinds: readonly string[]): LayerTree | undefined {
    const root = model.elements[rootId];
    if (!root) return undefined;
    const member = layerMember(model, kinds);
    const definitions = definitionIndex(model.elements);
    const definitionOf = (element: MemoElement) =>
        model.elements[model.workspaceMembership?.definitionOf?.[element.id] ?? ''] ?? resolveDefinition(element, definitions);
    const childrenOf = new Map<string, string[]>();
    for (const relationship of relationshipsOfType(model, 'composes')) {
        (childrenOf.get(relationship.sourceId) ?? childrenOf.set(relationship.sourceId, []).get(relationship.sourceId)!).push(relationship.targetId);
    }
    const frame = definitionOf(root) ?? root;
    const parts: MemoElement[] = [];
    const seen = new Set<string>();
    const parentOf = new Map<string, string>();
    let depth = 0;
    const walk = (element: MemoElement, level = 0, parent?: string) => {
        if (seen.has(element.id)) return;
        seen.add(element.id);
        if (parent) parentOf.set(element.id, parent);
        parts.push(element);
        depth = Math.max(depth, level);
        const definition = definitionOf(element);
        const owners = definition && definition.id !== element.id ? [element.id, definition.id] : [element.id];
        for (const owner of owners) for (const childId of childrenOf.get(owner) ?? []) {
            const child = model.elements[childId];
            if (child?.construct === 'part' && member(child)) walk(child, level + 1, element.id);
        }
    };
    walk(frame);
    const partIds = new Set(parts.map(part => part.id));
    const ports = Object.values(model.elements).filter(element => element.construct === 'port' && element.owner && partIds.has(element.owner));
    return { frameId: frame.id, elementIds: [...partIds, ...ports.map(port => port.id)], parts, depth, parentOf };
}

/** The parts that realize the system (`realizedBy`, from it, its definition or a usage of it) and are of this family. */
export function treeRoots(model: MemoModelDTO, systemId: string, kind: string): string[] {
    const definitionOf = model.workspaceMembership?.definitionOf ?? {};
    const definition = definitionOf[systemId] ?? systemId;
    const sources = new Set([systemId, definition, ...Object.keys(definitionOf).filter(id => definitionOf[id] === definition)]);
    const member = layerMember(model, [kind]);
    return [...new Set(relationshipsOfType(model, 'realizedBy').filter(relationship => sources.has(relationship.sourceId)).map(relationship => relationship.targetId))]
        .filter(id => model.elements[id]?.construct === 'part' && member(model.elements[id]));
}

/** Several roots' trees drawn together: one tree's parts after another's, with no frame round them. */
export function layerForest(model: MemoModelDTO, rootIds: readonly string[], kinds: readonly string[]): LayerTree | undefined {
    const trees = rootIds.map(id => layerTree(model, id, kinds)).filter((tree): tree is LayerTree => !!tree);
    if (trees.length === 0) return undefined;
    if (trees.length === 1) return trees[0];
    const parts = [...new Map(trees.flatMap(tree => tree.parts).map(part => [part.id, part])).values()];
    const parentOf = new Map(trees.flatMap(tree => [...tree.parentOf]));
    return { elementIds: [...new Set(trees.flatMap(tree => tree.elementIds))], parts, depth: Math.max(...trees.map(tree => tree.depth)), parentOf };
}

/** One tree a system has on another layer, for opening it from the system's context: where C4 zooms in. */
export interface LayerZoom {
    layer: string;
    /** The layer's label, and the tree's where the layer nests families apart (`Implementation · Software`). */
    label: string;
    /** What to select so the layer opens on this tree: the first box it draws (a root's definition, as drawn). */
    elementId: string;
    /** How many parts the tree holds below its roots. */
    parts: number;
}

/**
 * The trees a system has on the layers that nest, in method order, each with parts: what opening the system from
 * its context leads to. A tree with nothing in it is left out, so every entry opens something to read.
 */
export function layerZooms(model: MemoModelDTO, layers: readonly (NestingLayer & { name: string })[], systemId: string): LayerZoom[] {
    return layers.flatMap(layer => layerTrees(model, layer, systemId, layer.kinds).flatMap(tab => {
        const below = tab.tree?.parts.filter(part => !tab.roots.includes(part.id) && part.id !== tab.tree?.frameId).length ?? 0;
        if (!tab.tree || below === 0 || !tab.roots[0]) return [];
        return [{ layer: layer.name, label: tab.kind ? `${layer.label} · ${tab.label}` : layer.label, elementId: tab.tree.parts[0].id, parts: below }];
    }));
}

/** One tree of a layer's read view: the whole layer, or one family the layer nests apart. */
export interface LayerTreeTab {
    /** The family this tree holds; none when the layer is one tree. */
    kind?: string;
    label: string;
    /** The kinds its parts and open items are of. */
    kinds: readonly string[];
    /** The parts it starts from: the system, or what realizes it. */
    roots: string[];
    tree?: LayerTree;
}

/**
 * The trees a layer is read as. A layer that nests no family apart (`treeKinds`) is one tree, the system's
 * own; otherwise each family is a tree of its own, rooted at the parts of that family that realize the
 * system, as Implementation's hardware and software are.
 */
export function layerTrees(model: MemoModelDTO, layer: { label: string; treeKinds?: readonly string[] }, systemId: string, kinds: readonly string[]): LayerTreeTab[] {
    if (!layer.treeKinds?.length) return [{ label: layer.label, kinds, roots: [systemId], tree: layerTree(model, systemId, kinds) }];
    return layer.treeKinds.map(kind => {
        const roots = treeRoots(model, systemId, kind);
        return { kind, label: typeLabel(model, kind), kinds: [kind], roots, tree: layerForest(model, roots, [kind]) };
    });
}

/** An element a layer places by allocation, with what it holds: a node holds the units deployed to it. */
export interface PlacementNode {
    element: MemoElement;
    /** The relationship that places it under its parent (`deployedOn`); none for a root. */
    relationship?: string;
    children: PlacementNode[];
}

/**
 * The parts of a system across the layers that nest (`treeKinds` or one tree): what a layer that places by
 * allocation starts from, since its own elements are owned by nothing.
 */
export interface NestingLayer { label: string; treeKinds?: readonly string[]; kinds: readonly string[] }

export function systemParts(model: MemoModelDTO, layers: readonly NestingLayer[], systemId: string): Set<string> {
    return new Set([systemId, ...layers.flatMap(layer => layerTrees(model, layer, systemId, layer.kinds).flatMap(tab => tab.tree?.parts.map(part => part.id) ?? []))]);
}

/**
 * What a layer that places by allocation (`placedBy`) reads as: each target holding its sources, from the
 * system's own parts outward. An allocation is followed when one end is the layer's and the other is the
 * system's or already reached, so a unit is reached from a module of the system, its node from the unit and
 * the node's board from the node. The roots are what places nothing further.
 */
export function placementForest(model: MemoModelDTO, seeds: ReadonlySet<string>, relationships: readonly string[], kinds: readonly string[]): PlacementNode[] {
    const member = layerMember(model, kinds);
    const placedEdges = relationships.flatMap(type => relationshipsOfType(model, type))
        .filter(edge => model.elements[edge.sourceId] && model.elements[edge.targetId] && edge.sourceId !== edge.targetId);
    // Containment (`ContainsPart` and nested `composes`) runs container → contained (board → node),
    // the reverse of allocation (`deployedOn`, `packagedIn`, `runsOn`). Flip containment edges whose
    // child is a member of this layer so the board or enclosure that holds a node appears above it.
    const containmentEdges = ['containsPart', 'composes'].flatMap(type => relationshipsOfType(model, type))
        .filter(edge => model.elements[edge.sourceId] && model.elements[edge.targetId] && edge.sourceId !== edge.targetId
            && member(model.elements[edge.targetId]))
        .map(edge => ({ ...edge, sourceId: edge.targetId, targetId: edge.sourceId }));
    const edges = [...placedEdges, ...containmentEdges];
    const reached = new Set<string>();
    const known = (id: string) => seeds.has(id) || reached.has(id);
    for (let grew = true; grew;) {
        grew = false;
        for (const edge of edges) {
            const source = model.elements[edge.sourceId], target = model.elements[edge.targetId];
            if (!(member(source) || member(target)) || !(known(edge.sourceId) || known(edge.targetId))) continue;
            for (const id of [edge.sourceId, edge.targetId]) if (!reached.has(id)) { reached.add(id); grew = true; }
        }
    }
    const inForest = edges.filter(edge => reached.has(edge.sourceId) && reached.has(edge.targetId));
    // Sort by stable element ID rather than display label so renaming a box keeps its position on the read view.
    const byId = (a: PlacementNode, b: PlacementNode) => a.element.id.localeCompare(b.element.id);
    const grow = (id: string, relationship: string | undefined, path: ReadonlySet<string>): PlacementNode => ({
        element: model.elements[id], relationship,
        children: inForest.filter(edge => edge.targetId === id && !path.has(edge.sourceId))
            .map(edge => grow(edge.sourceId, edge.type, new Set([...path, edge.sourceId]))).sort(byId),
    });
    const placesFurther = new Set(inForest.map(edge => edge.sourceId));
    return [...reached].filter(id => !placesFurther.has(id)).map(id => grow(id, undefined, new Set([id]))).sort(byId);
}

/**
 * A placement forest as a tree the read view draws, with no frame: each target holding what is placed on it, and
 * for each part the relationship that places it. A part placed on two targets is drawn in the first, by name.
 */
export function placementTree(forest: readonly PlacementNode[]): LayerTree & { placedBy: ReadonlyMap<string, string> } {
    const parts: MemoElement[] = [];
    const parentOf = new Map<string, string>();
    const placedBy = new Map<string, string>();
    let depth = 0;
    const visit = (node: PlacementNode, level: number, parent?: string) => {
        if (parts.some(part => part.id === node.element.id)) return;
        parts.push(node.element);
        if (parent) parentOf.set(node.element.id, parent);
        if (node.relationship) placedBy.set(node.element.id, node.relationship);
        depth = Math.max(depth, level);
        for (const child of node.children) visit(child, level + 1, node.element.id);
    };
    for (const root of forest) visit(root, 0);
    return { elementIds: parts.map(part => part.id), parts, depth, parentOf, placedBy };
}

export interface OpenItem {
    violation: Violation;
    /** True when nothing owns the element: it is placed by choosing a parent. */
    unplaced: boolean;
}

export interface OpenRule {
    ruleId: string;
    description: string;
    severity: Violation['severity'];
    status: RuleStatus | undefined;
    items: OpenItem[];
}

/**
 * Which rules a layer lists: those its own steps name (`#DoneWhen`, `#LinkedWhen`), and those no other layer's
 * steps name. The method decides where a rule belongs; a rule it places nowhere is listed where its subject is.
 */
export interface LayerRulePlacement {
    own: ReadonlySet<string>;
    elsewhere: ReadonlySet<string>;
}

/**
 * The layer's open items: the violations of the rules the layer lists, grouped by rule, with each rule's status
 * over the system (plan §4.1 R11).
 *
 * A rule the layer's steps name is listed whatever its subject; a rule another layer's steps name is not; any
 * other rule is listed when its subject is of the layer's kinds. A subject that is an edge (an untyped
 * connection) is of the layer when both its ends are, a port counting as the part that owns it.
 *
 * A violation is the system's when its element is in the system; an element that belongs to no system
 * at all (nothing owns it) is every system's open item, because it is the defect the page exists to show.
 */
export function layerOpenItems(
    model: MemoModelDTO,
    validation: ValidationResult | null | undefined,
    rootId: string,
    kinds: readonly string[],
    placement: LayerRulePlacement = { own: new Set(), elsewhere: new Set() },
): OpenRule[] {
    if (!validation) return [];
    const member = layerMember(model, kinds);
    const scoped = validation.byWorkspace?.[rootId] ?? validation;
    const membership = model.workspaceMembership?.membership;
    const owned = new Set(relationshipsOfType(model, 'composes').map(relationship => relationship.targetId));
    // A definition is not placed anywhere, and a system is the root of its own tree.
    const roots = new Set(model.workspaceMembership?.workspaces?.map(workspace => workspace.root) ?? []);
    const unplaced = (element: MemoElement) => element.construct === 'part' && !element.isDefinition && !roots.has(element.id)
        && !element.owner && !owned.has(element.id);
    const edges = new Map(model.relationships.map(relationship => [relationship.id, relationship]));
    // What a subject stands for: an element, or an edge's two ends (a port as its owner).
    const standing = (id: string): MemoElement[] => {
        const element = model.elements[id];
        if (element) return [element];
        const edge = edges.get(id);
        const end = (endId: string) => { const e = model.elements[endId]; return e?.construct === 'port' && e.owner ? model.elements[e.owner] ?? e : e; };
        return edge ? [end(edge.sourceId), end(edge.targetId)].filter((e): e is MemoElement => !!e) : [];
    };
    const inNoSystem = (id: string) => model.elements[id] ? !(membership?.[id]?.length)
        : standing(id).length > 0 && standing(id).every(end => !(membership?.[end.id]?.length));
    const items = new Map<string, OpenItem>();
    const add = (violation: Violation) => {
        const ends = standing(violation.elementId);
        if (!ends.length || placement.elsewhere.has(violation.ruleId) && !placement.own.has(violation.ruleId)) return;
        if (!placement.own.has(violation.ruleId) && !ends.every(member)) return;
        const element = model.elements[violation.elementId];
        items.set(`${violation.ruleId}\u0000${violation.elementId}`, { violation, unplaced: !!element && unplaced(element) });
    };
    for (const violation of scoped.violations) add(violation);
    if (scoped !== validation) for (const violation of validation.violations) if (inNoSystem(violation.elementId)) add(violation);
    const rules = new Map<string, OpenRule>();
    for (const item of items.values()) {
        const { ruleId, description, severity } = item.violation;
        const rule = rules.get(ruleId) ?? rules.set(ruleId, { ruleId, description, severity, status: undefined, items: [] }).get(ruleId)!;
        rule.items.push(item);
    }
    for (const rule of rules.values()) {
        // An element in no system is judged over the whole model, so its rule's status is the whole model's.
        const wholeModel = rule.items.some(item => inNoSystem(item.violation.elementId));
        const result: RuleResult | undefined = (wholeModel ? undefined : scoped.ruleResults?.[rule.ruleId]) ?? validation.ruleResults?.[rule.ruleId];
        rule.status = result ? ruleStatus(result) : undefined;
    }
    const order = { error: 0, warning: 1, info: 2 } as const;
    return [...rules.values()].sort((a, b) => order[a.severity] - order[b.severity] || a.ruleId.localeCompare(b.ruleId));
}

/**
 * Where a part can be placed: a part of the tree, written as the declaration that will hold it.
 *
 * A part whose own body is empty and whose definition carries its parts holds new parts in the
 * definition, as the system does; any other part holds them itself.
 */
export function placementTarget(model: MemoModelDTO, part: MemoElement): string {
    const definitionId = model.workspaceMembership?.definitionOf?.[part.id];
    const ownsParts = relationshipsOfType(model, 'composes').some(relationship => relationship.sourceId === part.id);
    return definitionId && !ownsParts && model.elements[definitionId] ? definitionId : part.id;
}


/**
 * What joins each part to another layer: the allocations, read from the relationship registry (written `allocate`,
 * or declared an `allocation def`), whose other end is not of this layer's kinds. Grouped by what is on the other
 * side: the counterpart's kind where the part is allocated to (`System function 5`), the relationship's label where
 * the part allocates (`Realized by 2`). A definition counts what is allocated to its usages, since the drawing's
 * frame is the system's definition and the model allocates to the usage.
 */
export function crossLayerBadges(model: MemoModelDTO, partIds: Iterable<string>, kinds: readonly string[]): Map<string, DiagramBadge[]> {
    const parts = new Set(partIds);
    const member = layerMember(model, kinds);
    const allocations = allocationTypes(model);
    const definitionOf = model.workspaceMembership?.definitionOf ?? {};
    const shownAs = (id: string) => parts.has(id) ? id : parts.has(definitionOf[id] ?? '') ? definitionOf[id] : undefined;
    // Each counterpart by name, with its id: the tag shows the names and opens the elements.
    const groups = new Map<string, Map<string, Map<string, string>>>();
    const count = (partId: string, label: string, counterpart: string, counterpartId: string) => {
        const byLabel = groups.get(partId) ?? groups.set(partId, new Map()).get(partId)!;
        (byLabel.get(label) ?? byLabel.set(label, new Map()).get(label)!).set(counterpart, counterpartId);
    };
    for (const relationship of model.relationships) {
        if (!allocations.has(toModelType(relationship.type))) continue;
        const source = model.elements[relationship.sourceId], target = model.elements[relationship.targetId];
        if (!source || !target) continue;
        const sourcePart = shownAs(source.id), targetPart = shownAs(target.id);
        const through = ontologyLabel(model.registries, relationship.type);
        if (targetPart && !member(source)) count(targetPart, typeLabel(model, source.kind), `${source.name} (${through})`, source.id);
        if (sourcePart && !member(target)) count(sourcePart, through, target.name, target.id);
    }
    return new Map([...groups].map(([partId, byLabel]) => [partId, [...byLabel].sort(([a], [b]) => a.localeCompare(b))
        .map(([label, names]) => {
            const sorted = [...names].sort(([a], [b]) => a.localeCompare(b));
            return { text: `${label} ${names.size}`, title: sorted.map(([name]) => name).join(', '), targets: [...new Set(sorted.map(([, id]) => id))] };
        })]));
}

/**
 * One part's connections across levels: the part, every part of the tree a connection joins it to (at a port of
 * either, or the part itself), and the parts that hold them up to the frame, with their ports. What the canvas draws
 * when a reader asks what one part talks to across the whole system; nothing of it is written.
 */
export function connectionsAcrossLevels(model: MemoModelDTO, tree: LayerTree, partId: string): { elementIds: string[]; neighbours: string[] } {
    const partIds = new Set(tree.parts.map(part => part.id));
    const partOf = (id: string): string | undefined => {
        const element = model.elements[id];
        const at = element?.construct === 'port' && element.owner ? element.owner : id;
        return partIds.has(at) ? at : undefined;
    };
    const neighbours = new Set<string>();
    const nesting = new Set(relationshipsOfType(model, 'composes'));
    // A boundary port bound to a port inside its part hands the connection on: the neighbour is the inner part.
    const bindType = toModelType(model.registries?.relationships.find(definition => definition.nativeKeyword === 'bind')?.name ?? 'bind');
    const bound = new Map<string, string[]>();
    for (const relationship of model.relationships) {
        if (toModelType(relationship.type) !== bindType) continue;
        bound.set(relationship.sourceId, [...bound.get(relationship.sourceId) ?? [], relationship.targetId]);
        bound.set(relationship.targetId, [...bound.get(relationship.targetId) ?? [], relationship.sourceId]);
    }
    const inside = (id: string, ancestor: string) => {
        for (let at = tree.parentOf.get(id); at; at = tree.parentOf.get(at)) if (at === ancestor) return true;
        return false;
    };
    /** The innermost parts a connection reaching `endId` goes on to through binds, or that end's own part. */
    const reached = (endId: string, part: string): string[] => {
        const found = new Set<string>();
        const seen = new Set([endId]);
        for (let frontier = [endId]; frontier.length > 0;) {
            const next: string[] = [];
            for (const port of frontier) for (const other of bound.get(port) ?? []) {
                if (seen.has(other)) continue;
                seen.add(other);
                const owner = partOf(other);
                if (!owner || !inside(owner, part)) continue;
                found.add(owner);
                next.push(other);
            }
            frontier = next;
        }
        const innermost = [...found].filter(owner => ![...found].some(other => other !== owner && inside(other, owner)));
        return innermost.length > 0 ? innermost : [part];
    };
    for (const relationship of model.relationships) {
        if (nesting.has(relationship)) continue;
        const source = partOf(relationship.sourceId);
        const target = partOf(relationship.targetId);
        if (!source || !target || source === target) continue;
        if (source === partId) for (const part of reached(relationship.targetId, target)) neighbours.add(part);
        else if (target === partId) for (const part of reached(relationship.sourceId, source)) neighbours.add(part);
    }
    const shown = new Set<string>();
    for (const start of [partId, ...neighbours]) {
        for (let at: string | undefined = start; at && !shown.has(at); at = tree.parentOf.get(at)) shown.add(at);
    }
    const ports = Object.values(model.elements).filter(element => element.construct === 'port' && element.owner && shown.has(element.owner));
    return {
        elementIds: [...tree.parts.map(part => part.id).filter(id => shown.has(id)), ...ports.map(port => port.id)],
        neighbours: [...neighbours],
    };
}

/** The kinds a box of a read view can be given a part of: what the ontology lets it hold, within the layer's kinds. */
export function addableKinds(model: MemoModelDTO, parent: MemoElement, kinds: readonly string[]): KindDefinitionDTO[] {
    const registry = indexKinds(model.registries?.kinds ?? []);
    const parentIsSoftware = kindConformsTo(parent.kind, 'SoftwareElement', registry);
    const parentIsLogical = kindConformsTo(parent.kind, 'LogicalComponent', registry)
        && !kindConformsTo(parent.kind, 'System', registry)
        && !kindConformsTo(parent.kind, 'SystemOfSystems', registry);
    return childKinds(model, parent, 'part', kind => {
        if (!kinds.some(layerKind => kindConformsTo(kind.name, layerKind, registry))) return false;
        // CR-ONT-121: a System or SystemOfSystems is never held by a LogicalComponent.
        if (parentIsLogical && (kindConformsTo(kind.name, 'System', registry) || kindConformsTo(kind.name, 'SystemOfSystems', registry))) return false;
        // CR-ONT-122: a UIElement is never held by a SoftwareElement tree.
        if (parentIsSoftware && kindConformsTo(kind.name, 'UIElement', registry)) return false;
        return true;
    });
}

/** The relationship types that allocate, from the registry: written `allocate`, or declared an `allocation def`. */
function allocationTypes(model: MemoModelDTO): Set<string> {
    return new Set((model.registries?.relationships ?? [])
        .filter(definition => definition.nativeKeyword === 'allocate' || definition.sysmlConstruct === 'allocation def')
        .map(definition => toModelType(definition.name)));
}

/** A connection the functional flows call for between two parts that nothing connects yet. */
export interface ProposedConnection {
    /** The two parts, siblings in the tree: the connection is written in their common owner. */
    sourceId: string;
    targetId: string;
    /** The part that holds both. */
    ownerId: string;
    /**
     * The functional links behind it, each from a function allocated inside the source to one inside the target: an
     * exchange, with the item it carries, or a succession between two steps (order only).
     */
    flows: { id: string; from: string; to: string; item?: string; orderOnly: boolean }[];
    /** What passes, from the exchanges behind it; empty when every link behind it is order only. */
    items: string[];
    /** Whether nothing named passes: every link behind it is a succession. */
    orderOnly: boolean;
}

/**
 * The connections the functional flows call for (L-A4). A flow from function A to function B, with A allocated to a
 * part X of the tree and B to a part Y, needs X and Y connected. Connections are drawn between siblings only, so the
 * pair is lifted to the two parts just below X's and Y's common owner; a pair one of which holds the other, or that
 * any connection between their subtrees already joins, is not proposed. A step is the function it subsets, and an
 * allocation to the system usage is to the frame.
 */
export function proposedConnections(model: MemoModelDTO, tree: LayerTree): ProposedConnection[] {
    const partIds = new Set(tree.parts.map(part => part.id));
    const definitionOf = model.workspaceMembership?.definitionOf ?? {};
    const inTree = (id: string) => partIds.has(id) ? id : partIds.has(definitionOf[id] ?? '') ? definitionOf[id] : undefined;
    const partOf = (id: string) => {
        const element = model.elements[id];
        return inTree(element?.construct === 'port' && element.owner ? element.owner : id);
    };
    const allocations = allocationTypes(model);
    const allocatedTo = new Map<string, Set<string>>();
    for (const relationship of model.relationships) {
        if (!allocations.has(toModelType(relationship.type)) || model.elements[relationship.sourceId]?.construct !== 'action') continue;
        const part = inTree(relationship.targetId);
        if (part) (allocatedTo.get(relationship.sourceId) ?? allocatedTo.set(relationship.sourceId, new Set()).get(relationship.sourceId)!).add(part);
    }
    const subsets = new Map<string, string[]>();
    for (const relationship of relationshipsOfType(model, 'subsets')) {
        (subsets.get(relationship.sourceId) ?? subsets.set(relationship.sourceId, []).get(relationship.sourceId)!).push(relationship.targetId);
    }
    /** Where a function or step runs: its own allocations and those of every function it subsets. */
    const placesOf = (id: string, seen = new Set<string>()): Set<string> => {
        if (seen.has(id)) return new Set();
        seen.add(id);
        return new Set([...(allocatedTo.get(id) ?? []), ...(subsets.get(id) ?? []).flatMap(parent => [...placesOf(parent, seen)])]);
    };
    const siblings = (x: string, y: string) => siblingPair(tree, x, y);
    const key = (a: string, b: string) => [a, b].sort().join('|');
    const joined = new Set<string>();
    const nesting = new Set(relationshipsOfType(model, 'composes'));
    for (const relationship of model.relationships) {
        if (nesting.has(relationship) || allocations.has(toModelType(relationship.type))) continue;
        const source = partOf(relationship.sourceId), target = partOf(relationship.targetId);
        const pair = source && target ? siblings(source, target) : undefined;
        if (pair) joined.add(key(pair[0], pair[1]));
    }
    const proposals = new Map<string, ProposedConnection>();
    for (const link of functionalLinks(model)) {
        for (const x of placesOf(link.from)) for (const y of placesOf(link.to)) {
            const pair = siblings(x, y);
            if (!pair || joined.has(key(pair[0], pair[1]))) continue;
            const id = `${pair[0]}|${pair[1]}`;
            const proposal = proposals.get(id) ?? proposals.set(id, { sourceId: pair[0], targetId: pair[1], ownerId: pair[2], flows: [], items: [], orderOnly: true }).get(id)!;
            if (proposal.flows.some(item => item.id === link.id)) continue;
            proposal.flows.push({ id: link.id, from: link.from, to: link.to, item: link.item, orderOnly: link.orderOnly });
            if (!link.orderOnly) proposal.orderOnly = false;
            const item = link.item?.split('::').pop();
            if (item && !proposal.items.includes(item)) proposal.items.push(item);
        }
    }
    // Pairs that something passes between first; the order-only ones after them.
    return [...proposals.values()].sort((a, b) => Number(a.orderOnly) - Number(b.orderOnly));
}

/** The two parts just below the common owner of two parts of the tree, and that owner; none when one holds the other. */
function siblingPair(tree: LayerTree, x: string, y: string): [string, string, string] | undefined {
    const chain = (id: string) => { const path: string[] = []; for (let at: string | undefined = id; at; at = tree.parentOf.get(at)) path.unshift(at); return path; };
    const a = chain(x), b = chain(y);
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    return i > 0 && i < a.length && i < b.length ? [a[i], b[i], a[i - 1]] : undefined;
}

/** A connector written between two parts, at no port, that no interface between the two makes precise yet. */
export interface RoughConnection {
    id: string;
    sourceId: string;
    targetId: string;
}

/**
 * The connections of a tree that "Make precise" applies to (L-A5): a connector (`isConnector`) between two parts of
 * the tree, not at a port, whose pair no interface joins yet. An interface counts for the pair its ports' parts lift
 * to, as a line's rollup does, so one between parts inside the two makes the pair precise too.
 */
export function roughConnections(model: MemoModelDTO, tree: LayerTree): RoughConnection[] {
    const partIds = new Set(tree.parts.map(part => part.id));
    const definitionOf = model.workspaceMembership?.definitionOf ?? {};
    const inTree = (id: string) => partIds.has(id) ? id : partIds.has(definitionOf[id] ?? '') ? definitionOf[id] : undefined;
    const partOf = (id: string) => {
        const element = model.elements[id];
        return inTree(element?.construct === 'port' && element.owner ? element.owner : id);
    };
    const definitions = new Map((model.registries?.relationships ?? []).map(definition => [toModelType(definition.name), definition]));
    const notationOf = (type: string) => { const definition = definitions.get(toModelType(type)); return definition && notationFor(definition); };
    const key = (a: string, b: string) => [a, b].sort().join('|');
    const precise = new Set<string>();
    for (const relationship of model.relationships) {
        if (notationOf(relationship.type) !== 'interface') continue;
        const source = partOf(relationship.sourceId), target = partOf(relationship.targetId);
        const pair = source && target ? siblingPair(tree, source, target) : undefined;
        if (pair) precise.add(key(pair[0], pair[1]));
    }
    const isPart = (id: string) => model.elements[id]?.construct === 'part';
    // An untyped `connect` is the roughest connection of all: it states only that the two are connected.
    const untyped = (relationship: MemoModelDTO['relationships'][number]) => relationship.type === 'connect' && !relationship.kind;
    return model.relationships.filter(relationship => {
        if (!untyped(relationship) && (definitions.get(toModelType(relationship.type))?.isConnector !== true || notationOf(relationship.type) !== 'connection')) return false;
        if (!isPart(relationship.sourceId) || !isPart(relationship.targetId)) return false;
        const source = inTree(relationship.sourceId), target = inTree(relationship.targetId);
        const pair = source && target ? siblingPair(tree, source, target) : undefined;
        return pair !== undefined && !precise.has(key(pair[0], pair[1]));
    }).map(relationship => ({ id: relationship.id, sourceId: relationship.sourceId, targetId: relationship.targetId }));
}

/** The port a side of a precise interface is given: a kind the part may hold, conjugated where the interface's end is. */
export interface PortChoice {
    kind: KindDefinitionDTO;
    conjugated: boolean;
}

/** An interface the ontology allows between a new port on each of two parts. */
export interface InterfaceOption {
    definition: RelationshipDefinitionDTO;
    sourcePort: PortChoice;
    targetPort: PortChoice;
}

/**
 * The interfaces that can make a connection from one part to another precise, most specific first: a relationship
 * written as an `interface`, authorable, that the ontology allows from a port of the first part to a port of the
 * second. Each end's port kind is the one the interface types it by, among the kinds the part may hold, and an end
 * typed by a conjugate is a conjugated port; an untyped end takes the kind the most specific interface chose there.
 */
export function interfaceOptions(model: MemoModelDTO, sourceId: string, targetId: string): InterfaceOption[] {
    const source = model.elements[sourceId], target = model.elements[targetId];
    const registries = model.registries;
    if (!source || !target || !registries) return [];
    const registry = indexKinds(registries.kinds);
    const portKinds = (part: MemoElement) => {
        const all = childKinds(model, part, 'port');
        const own = all.filter(kind => kind.layer === part.layer);
        return own.length ? own : all;
    };
    const sourceKinds = portKinds(source), targetKinds = portKinds(target);
    const pick = (kinds: KindDefinitionDTO[], type: string | undefined) => type
        ? kinds.find(kind => kind.name === type) ?? kinds.find(kind => kindConformsTo(kind.name, type, registry)) : undefined;
    const definitions = registries.relationships
        .filter(definition => !definition.isAbstract && notationFor(definition) === 'interface' && isAuthorableRelationship(definition))
        .sort((a, b) => relationshipSpecificity(b) - relationshipSpecificity(a) || a.label.localeCompare(b.label));
    let preferredSource: KindDefinitionDTO | undefined, preferredTarget: KindDefinitionDTO | undefined;
    const options: InterfaceOption[] = [];
    for (const definition of definitions) {
        const sourceKind = definition.sourceEnd.type ? pick(sourceKinds, definition.sourceEnd.type) : preferredSource ?? sourceKinds[0];
        const targetKind = definition.targetEnd.type ? pick(targetKinds, definition.targetEnd.type) : preferredTarget ?? targetKinds[0];
        if (!sourceKind || !targetKind) continue;
        const legal = legalRelationshipTypes(
            { id: `${sourceId}::port`, kind: sourceKind.name, construct: 'port' } as MemoElement,
            { id: `${targetId}::port`, kind: targetKind.name, construct: 'port' } as MemoElement, registries,
        ).some(option => option.direction === 'outgoing' && option.definition.name === definition.name);
        if (!legal) continue;
        preferredSource ??= sourceKind; preferredTarget ??= targetKind;
        // Unify physical and logical Make precise: when both ends use the same port kind and neither
        // explicitly sets conjugation on the interface definition, conjugate the target end (`~`).
        const unifyConjugation = sourceKind.name === targetKind.name
            && definition.sourceEnd.conjugated !== true
            && definition.targetEnd.conjugated !== true;
        options.push({
            definition,
            sourcePort: { kind: sourceKind, conjugated: definition.sourceEnd.conjugated === true },
            targetPort: { kind: targetKind, conjugated: definition.targetEnd.conjugated === true || unifyConjugation },
        });
    }
    return options;
}

/**
 * Interface options for a layer's read view: those whose ports are, or specialize, a kind another nesting layer lists
 * as its own (a logical interface between two hardware parts) after the rest, the specificity order kept within each.
 */
export function layerInterfaceOptions(model: MemoModelDTO, sourceId: string, targetId: string, otherLayerKinds: ReadonlySet<string>): InterfaceOption[] {
    const registry = indexKinds(model.registries?.kinds ?? []);
    const foreign = (kind: string) => [...otherLayerKinds].some(other => kindConformsTo(kind, other, registry));
    const borrowed = (option: InterfaceOption) => foreign(option.sourcePort.kind.name) || foreign(option.targetPort.kind.name) ? 1 : 0;
    return interfaceOptions(model, sourceId, targetId).map((option, index) => ({ option, index }))
        .sort((a, b) => borrowed(a.option) - borrowed(b.option) || a.index - b.index).map(entry => entry.option);
}

/** The parts a part itself declares, in the tree: what a precise interface can reach inside it through a `bind`. */
export function innerParts(model: MemoModelDTO, tree: LayerTree, partId: string): MemoElement[] {
    return tree.parts.filter(part => tree.parentOf.get(part.id) === partId && part.owner === partId);
}

/**
 * The connectors the ontology allows from one part to another, as the writer states them: declared a connector
 * (`isConnector`), authorable, written as a connection (`connection : T connect a to b`), the first part at its
 * source end. A relation that holds between two parts without connecting them (independence, governance) is not one.
 */
export function connectionKindsBetween(model: MemoModelDTO, sourceId: string, targetId: string): RelationshipDefinitionDTO[] {
    const source = model.elements[sourceId], target = model.elements[targetId];
    if (!source || !target || !model.registries) return [];
    return legalRelationshipTypes(source, target, model.registries)
        .filter(option => option.direction === 'outgoing' && option.definition.isConnector === true
            && notationFor(option.definition) === 'connection' && isAuthorableRelationship(option.definition))
        .map(option => option.definition);
}

/** One thing a reader can show only the parts of: a kind drawn, or a value of an enumeration a part holds. */
export interface PartFilter {
    id: string;
    label: string;
    /** The parts of the tree it matches. */
    partIds: string[];
}

/** `safetyClass` as a reader says it: "Safety class". */
const attributeWords = (key: string) => {
    const words = key.replace(/([A-Z])/g, ' $1').trim().toLowerCase();
    return words.charAt(0).toUpperCase() + words.slice(1);
};

/**
 * What a read view can be narrowed to, read off the tree's own parts (I-R3): each kind drawn, matching its
 * specializations too (Software module includes SOUP), and each enumeration value a part holds (`safetyClass =
 * SafetyClassKind::C` is "Safety class: C"), and each Boolean a part sets true ("Safety relevant"). The frame is not a part to filter. A choice matching every part, or
 * none, narrows nothing and is not offered.
 */
export function partFilters(model: MemoModelDTO, tree: LayerTree): PartFilter[] {
    const registry = indexKinds(model.registries?.kinds ?? []);
    const parts = tree.parts.filter(part => part.id !== tree.frameId);
    const offered = (filter: PartFilter) => filter.partIds.length > 0 && filter.partIds.length < parts.length;
    const kinds = [...new Set(parts.map(part => part.kind))]
        .map(kind => ({
            id: `kind:${kind}`, label: typeLabel(model, kind),
            // The kind a box is drawn as, not every kind it conforms to: a supertype's filter would match its
            // subtypes' boxes too, so on a layer whose parts all conform to one kind that kind was never offered.
            partIds: parts.filter(part => part.kind === kind).map(part => part.id),
        }))
        .filter(offered)
        .sort((a, b) => a.label.localeCompare(b.label));
    const values = new Map<string, PartFilter>();
    for (const part of parts) {
        for (const [key, value] of Object.entries(part.attributes ?? {})) {
            const member = /^\w+::(\w+)$/.exec(value ?? '')?.[1];
            if (!member && value !== 'true') continue;
            const id = `value:${key}=${value}`;
            const label = member ? `${attributeWords(key)}: ${member}` : attributeWords(key);
            const filter = values.get(id) ?? values.set(id, { id, label, partIds: [] }).get(id)!;
            filter.partIds.push(part.id);
        }
    }
    return [...kinds, ...[...values.values()].filter(offered).sort((a, b) => a.label.localeCompare(b.label))];
}

/** The parts a filter matches, with what holds each up to the frame and their ports: what "Show only" draws. */
export function shownOnly(model: MemoModelDTO, tree: LayerTree, partIds: readonly string[]): string[] {
    const shown = new Set<string>();
    for (const start of partIds) {
        for (let at: string | undefined = start; at && !shown.has(at); at = tree.parentOf.get(at)) shown.add(at);
    }
    if (tree.frameId) shown.add(tree.frameId);
    const ports = Object.values(model.elements).filter(element => element.construct === 'port' && element.owner && shown.has(element.owner));
    return [...tree.parts.map(part => part.id).filter(id => shown.has(id)), ...ports.map(port => port.id)];
}

/** The part of a change report the marks read: what changed, what it reaches, and the links added, changed or removed. */
export interface ChangeReport {
    changed: { elements: readonly { id: string; name: string; kind?: string; via?: string }[] };
    reached: Record<string, readonly { id: string }[]>;
    changedLinks: readonly { id: string }[];
    removedLinks?: readonly { id: string; type: string; source: { id: string; name: string }; target: { id: string; name: string } }[];
}

/** What a read view marks for a change (C-2): the marks per part, the lines to draw in the change colour, what was removed. */
export interface ChangeMarks {
    badges: Map<string, DiagramBadge[]>;
    links: Set<string>;
    /** What is gone from this drawing: an element by its name, a link by its two ends and its kind. */
    removed: string[];
}

type OwnMark = Exclude<ChangeMark, 'holds'>;
const MARK_RANK: Record<OwnMark, number> = { added: 3, changed: 2, affected: 1 };

/**
 * Marks for a change measured by the change impact, on the parts of one drawing:
 * - a part added reads "Added"; a part whose own declaration changed, or that has a port added, changed or
 *   removed, reads "Changed";
 * - a part the change reaches, at an end of a link added, changed or removed, or typed by a definition that changed
 *   (or with a port so typed), reads "Affected": its own text did not change;
 * - a part holding a part added or changed reads "Holds a change" as well, so a folded box still shows it. The frame is the
 *   whole drawing and is not marked.
 * What was removed is listed when it was in this drawing: an element declared inside one of its parts, a link with
 * an end there. Another layer's removals are that layer's.
 */
export function changeMarks(model: MemoModelDTO, tree: LayerTree, report: ChangeReport): ChangeMarks {
    const partIds = new Set(tree.parts.map(part => part.id));
    const definitionOf = model.workspaceMembership?.definitionOf ?? {};
    const partOf = (id: string) => {
        const element = model.elements[id];
        const at = element?.construct === 'port' && element.owner ? element.owner : id;
        return partIds.has(at) ? at : partIds.has(definitionOf[at] ?? '') ? definitionOf[at] : undefined;
    };
    // What is gone is in the base model only: it was declared inside the nearest element its qualified id still names.
    const declaredIn = (id: string): string | undefined => {
        for (let at = id; ;) {
            const cut = Math.max(at.lastIndexOf('::'), at.lastIndexOf('.'));
            if (cut <= 0) return undefined;
            at = at.slice(0, cut);
            if (model.elements[at]) return partOf(at);
        }
    };
    const marks = new Map<string, OwnMark>();
    const mark = (id: string | undefined, as: OwnMark) => {
        if (!id || id === tree.frameId) return;
        const current = marks.get(id);
        if (!current || MARK_RANK[as] > MARK_RANK[current]) marks.set(id, as);
    };
    const removed: string[] = [];
    for (const item of report.changed.elements) {
        if (item.via === 'removed') {
            const part = declaredIn(item.id);
            if (part) { removed.push(item.name); mark(part, 'changed'); }
            continue;
        }
        const element = model.elements[item.id];
        if (item.via === 'added') mark(partOf(item.id), element?.construct === 'port' ? 'changed' : 'added');
        else if (item.via === 'changed') {
            mark(partOf(item.id), 'changed');
            // A definition's change is inherited by what it types: the parts it types, and the parts its ports are on.
            if (element?.isDefinition) {
                const used = whereUsed(model, item.id);
                for (const user of [...used.usages, ...used.ports]) mark(partOf(user.id), 'affected');
            }
        }
    }
    // A link added or changed is marked where it is drawn: between two parts of this drawing. Containment is the
    // nesting itself, already marked on the part added, and is no line.
    const changedLinks = new Set(report.changedLinks.map(link => link.id));
    const links = new Set<string>();
    for (const relationship of model.relationships) {
        if (!changedLinks.has(relationship.id) || toModelType(relationship.type) === 'composes') continue;
        const source = partOf(relationship.sourceId), target = partOf(relationship.targetId);
        mark(source, 'affected'); mark(target, 'affected');
        if (source && target) links.add(relationship.id);
    }
    // A removed link's end, as the drawing names it: a port with the part it is on.
    const endName = (end: { id: string; name: string }, part: string | undefined) => {
        const label = model.elements[end.id]?.name ?? end.name;
        return part && part !== end.id ? `${model.elements[part]?.name ?? part} › ${label}` : label;
    };
    for (const link of report.removedLinks ?? []) {
        const ends = [link.source, link.target].map(end => model.elements[end.id] ? partOf(end.id) : declaredIn(end.id));
        if (!ends.some(end => end && end !== tree.frameId)) continue;
        for (const end of ends) mark(end, 'affected');
        removed.push(`${endName(link.source, ends[0])} → ${endName(link.target, ends[1])} (${ontologyLabel(model.registries, link.type).toLowerCase()})`);
    }
    for (const items of Object.values(report.reached)) for (const item of items) mark(partOf(item.id), 'affected');
    const holds = new Set<string>();
    for (const [id, as] of marks) {
        if (as === 'affected') continue;
        for (let at = tree.parentOf.get(id); at && at !== tree.frameId; at = tree.parentOf.get(at)) holds.add(at);
    }
    const badge = (as: ChangeMark): DiagramBadge => ({ text: CHANGE_MARKS[as].text, tone: as });
    return {
        badges: new Map([...new Set([...marks.keys(), ...holds])].map(id => [id, [
            ...(marks.has(id) ? [badge(marks.get(id)!)] : []), ...(holds.has(id) ? [badge('holds')] : []),
        ]])),
        links,
        removed,
    };
}

/** What deleting an element takes with it: the parts and ports declared inside it, and the links that name any of them. */
export interface DeletionScope {
    parts: MemoElement[];
    ports: MemoElement[];
    links: MemoModelDTO['relationships'];
}

/**
 * The parts and ports declared inside an element, and every relationship with an end on it or on one of them, as
 * the writer removes them. Containment itself (`composes`) is the nesting, not a link, and goes with the text.
 */
export function deletionScope(model: MemoModelDTO, elementId: string): DeletionScope {
    const within = (id: string) => id === elementId || id.startsWith(`${elementId}::`);
    const inside = Object.values(model.elements).filter(element => element.id !== elementId && within(element.id) && !element.isDefinition);
    return {
        parts: inside.filter(element => element.construct === 'part'),
        ports: inside.filter(element => element.construct === 'port'),
        links: model.relationships.filter(relationship => toModelType(relationship.type) !== 'composes'
            && (within(relationship.sourceId) || within(relationship.targetId))),
    };
}

/** The ports a part owns, as the panel lists them. */
export function ownedPorts(model: MemoModelDTO, partId: string): MemoElement[] {
    return Object.values(model.elements).filter(element => element.construct === 'port' && element.owner === partId);
}

/** Where a part of the tree can be moved to: any other part of it, other than what it holds and where it already is. */
export function moveTargets(tree: LayerTree, partId: string): MemoElement[] {
    const holds = (id: string): boolean => { for (let cursor: string | undefined = id; cursor; cursor = tree.parentOf.get(cursor)) if (cursor === partId) return true; return false; };
    return tree.parts.filter(part => !holds(part.id) && part.id !== tree.parentOf.get(partId));
}

/**
 * The project's own port defs that specialize a port kind: what a port can be typed by. The ontology's are not
 * offered; its kind is offered on its own. (A project interface def is a relationship of the model, a kind of interface.)
 */
export function projectDefinitions(model: MemoModelDTO, construct: 'port', base: string): MemoElement[] {
    const registry = indexKinds(model.registries?.kinds ?? []);
    return Object.values(model.elements).filter(element => element.isDefinition && element.construct === construct
        && element.provenance?.declaration.writable !== false
        && (element.kind === base || kindConformsTo(element.kind, base, registry)))
        .sort((a, b) => a.name.localeCompare(b.name));
}

/** The parts drawn beside a part, inside the same box: what it can be given an interface with. */
export function siblingParts(tree: LayerTree, partId: string): MemoElement[] {
    const parent = tree.parentOf.get(partId);
    return parent ? tree.parts.filter(part => part.id !== partId && tree.parentOf.get(part.id) === parent) : [];
}
