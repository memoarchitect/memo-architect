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
    indexKinds, kindConformsTo, relationshipsOfType, ruleStatus,
    type MemoElement, type MemoModelDTO, type RuleResult, type RuleStatus, type ValidationResult, type Violation,
} from '@memoarchitect/tools/browser';
import { definitionIndex, resolveDefinition } from '../views/templates/composition-tree';

export interface LayerTree {
    /** The element the view is drawn inside: the system's definition when it has one, else the system. */
    frameId: string;
    /** Every part of the tree, the frame first, with the ports they own. */
    elementIds: string[];
    /** The parts of the tree, by parent, frame first: where a loose element can be placed. */
    parts: MemoElement[];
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
    const walk = (element: MemoElement) => {
        if (seen.has(element.id)) return;
        seen.add(element.id);
        parts.push(element);
        const definition = definitionOf(element);
        const owners = definition && definition.id !== element.id ? [element.id, definition.id] : [element.id];
        for (const owner of owners) for (const childId of childrenOf.get(owner) ?? []) {
            const child = model.elements[childId];
            if (child?.construct === 'part' && member(child)) walk(child);
        }
    };
    walk(frame);
    const partIds = new Set(parts.map(part => part.id));
    const ports = Object.values(model.elements).filter(element => element.construct === 'port' && element.owner && partIds.has(element.owner));
    return { frameId: frame.id, elementIds: [...partIds, ...ports.map(port => port.id)], parts };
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
 * The layer's open items: the violations of rules about the layer's kinds, grouped by rule, with each
 * rule's status over the system.
 *
 * A violation is the system's when its element is in the system; an element that belongs to no system
 * at all (nothing owns it) is every system's open item, because it is the defect the page exists to show.
 */
export function layerOpenItems(
    model: MemoModelDTO,
    validation: ValidationResult | null | undefined,
    rootId: string,
    kinds: readonly string[],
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
    const inNoSystem = (id: string) => !(membership?.[id]?.length);
    const items = new Map<string, OpenItem>();
    const add = (violation: Violation) => {
        const element = model.elements[violation.elementId];
        if (!element || !member(element)) return;
        items.set(`${violation.ruleId}\u0000${violation.elementId}`, { violation, unplaced: unplaced(element) });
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
