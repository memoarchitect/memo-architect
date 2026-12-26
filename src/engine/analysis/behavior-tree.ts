// ─── The behavior trees of a model ───────────────────────────────────────────
//
// What a tree holds, in the order it is ticked. The drawing of a tree and its export both read it here.
//
// A node typed by a definition of the project has the children that definition declares, unless it declares its own.
// One definition can so stand at two places of a tree: `key` tells the places apart, `element` is the same.
// ─────────────────────────────────────────────────────────────────────────────

import { indexKinds, kindConformsTo, type MemoElement, type MemoModelDTO } from '@memoarchitect/tools/browser';

export interface BehaviorTreeStep {
    /** The element's id, followed by `#2` and so on where the same element comes again. */
    key: string;
    element: MemoElement;
    children: BehaviorTreeStep[];
}

export interface BehaviorTrees {
    is: (element: MemoElement, kind: string) => boolean;
    /** Every tree a component runs or a package declares, definitions left out. */
    trees: MemoElement[];
    /** A tree with the nodes under it; undefined when the model has no such tree. */
    read: (id: string) => BehaviorTreeStep | undefined;
    /** The tree a subtree node runs, when the model has it. */
    treeOf: (subtree: MemoElement) => MemoElement | undefined;
}

/** The id of the element at a place of a tree. */
export const elementOfStep = (key: string, model: MemoModelDTO) => model.elements[key] ? key : key.replace(/#\d+$/, '');

export function behaviorTrees(model: MemoModelDTO, include?: (element: MemoElement) => boolean): BehaviorTrees {
    const registry = indexKinds(model.registries?.kinds ?? []);
    const is = (element: MemoElement, kind: string) => kindConformsTo(element.kind, kind, registry);
    const held = new Map<string, MemoElement[]>();
    for (const { type, sourceId, targetId } of model.relationships) {
        const child = type === 'composes' ? model.elements[targetId] : undefined;
        if (!child || !is(child, 'BehaviorTreeNode') || include?.(child) === false) continue;
        const siblings = held.get(sourceId) ?? [];
        if (!siblings.includes(child)) held.set(sourceId, [...siblings, child]);
    }
    /** Its own children, else those of the definition it is typed by or specializes. */
    const childrenOf = (element: MemoElement): MemoElement[] => {
        const seen = new Set<string>();
        for (let at: MemoElement | undefined = element; at && !seen.has(at.id);) {
            const own = held.get(at.id);
            if (own) return own;
            seen.add(at.id);
            const above: string | undefined = at.isDefinition ? at.specializes?.[0] : at.typedBy;
            at = above ? model.elements[above] : undefined;
        }
        return [];
    };
    const all = Object.values(model.elements).filter(element => is(element, 'BehaviorTree') && include?.(element) !== false);
    const trees = all.filter(element => !element.isDefinition);

    const read = (id: string): BehaviorTreeStep | undefined => {
        const root = model.elements[id];
        if (!root || !is(root, 'BehaviorTree') || include?.(root) === false) return undefined;
        const times = new Map<string, number>();
        const step = (element: MemoElement, above: ReadonlySet<string>): BehaviorTreeStep => {
            const time = (times.get(element.id) ?? 0) + 1, inside = new Set(above).add(element.id);
            times.set(element.id, time);
            return {
                key: time === 1 ? element.id : `${element.id}#${time}`, element,
                children: childrenOf(element).filter(child => !inside.has(child.id)).map(child => step(child, inside)),
            };
        };
        return step(root, new Set());
    };
    const treeOf = (subtree: MemoElement): MemoElement | undefined => {
        const { subTreeId, targetTree } = subtree.attributes;
        const candidates = [...trees, ...all.filter(element => element.isDefinition)];
        return (subTreeId ? candidates.find(tree => tree.attributes.treeId === subTreeId) : undefined)
            ?? (targetTree ? candidates.find(tree => tree.shortName === targetTree) : undefined);
    };
    return { is, trees, read, treeOf };
}

/** Every step of a tree, each before the ones under it. */
export const stepsOf = (step: BehaviorTreeStep): BehaviorTreeStep[] => [step, ...step.children.flatMap(stepsOf)];
