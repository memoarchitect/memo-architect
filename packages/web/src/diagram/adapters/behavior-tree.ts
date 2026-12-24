// Behavior tree, as BehaviorTree.CPP reads one: a tick starts at the top and goes to the children of a node from left
// to right, so the order they are declared in is part of what the tree means and is kept. A leaf that invokes a
// function of the architecture shows which.

import { relationshipsOfType, type MemoElement, type MemoModelDTO } from '@engine/browser';
import { buildCompositionTree } from '../../views/templates/composition-tree';
import type { CoreBadge, CoreEdge, CoreGraph, CoreNode } from '../core/graph';
import { memberOf, readModel, type AdapterOptions } from './reading';

export interface BehaviorTreeOptions extends AdapterOptions {
    /** One tree, by its id; every tree when left out. */
    tree?: string;
    /** Leave out the functions the leaves invoke. */
    withoutFunctions?: boolean;
}

/** The sign Groot and the BehaviorTree.CPP documents draw a control node with. */
const SIGNS: Readonly<Record<string, string>> = {
    sequence: '→', asyncSequence: '→A', reactiveSequence: '→R', sequenceWithMemory: '→M', fallback: '?', asyncFallback: '?A', reactiveFallback: '?R', parallelNode: '⇉', parallelAll: '⇉',
};
/** What bounds a node: how often, how long, how many. */
const LIMITS = ['numCycles', 'numAttempts', 'timeoutMs', 'delayMs', 'successThreshold', 'failureThreshold'] as const;

export function behaviorTreeGraph(model: MemoModelDTO, { tree: only, withoutFunctions = false, ...options }: BehaviorTreeOptions = {}): CoreGraph {
    const read = readModel(model, options);
    const usages = read.elements.filter(element => !element.isDefinition);
    const trees = usages.filter(element => read.is(element, 'BehaviorTree'));
    const parts = buildCompositionTree([...trees, ...usages.filter(element => read.is(element, 'BehaviorTreeNode'))], model.relationships);

    const drawn: MemoElement[] = [], edges: CoreEdge[] = [];
    const walk = (id: string) => {
        const element = parts.elements.get(id);
        if (!element || drawn.includes(element)) return;
        drawn.push(element);
        for (const child of parts.childrenMap.get(id) ?? []) {
            edges.push({ id: `${id} > ${child}`, source: id, target: child });
            walk(child);
        }
    };
    (only !== undefined ? [only] : trees.map(tree => tree.id)).forEach(walk);

    const treeNamed = (id: string | undefined) => id !== undefined && trees.some(tree => tree.attributes.treeId === id);
    const nodeOf = (element: MemoElement): CoreNode => {
        const { attributes } = element, control = memberOf(attributes.controlKind);
        const badges: CoreBadge[] = LIMITS.filter(limit => attributes[limit]).map(limit => ({ label: `${limit} ${attributes[limit]}` }));
        const says = memberOf(attributes.decoratorKind) ?? control ?? attributes.conditionExpression ?? attributes.subTreeId;
        const leaf = read.is(element, 'BehaviorTreeActionNode') || read.is(element, 'BehaviorTreeConditionNode');
        const base = read.node(element);
        return {
            ...base, shape: leaf ? 'step' : read.is(element, 'BehaviorTreeDecoratorNode') ? 'rounded' : 'block',
            caption: says ? `${base.caption} ${says}` : base.caption, glyph: control && SIGNS[control], badges,
            drillable: read.is(element, 'BehaviorTreeSubTree') && treeNamed(attributes.subTreeId),
        };
    };

    const ticked = new Set(drawn.map(element => element.id)), functions = new Map<string, MemoElement>();
    if (!withoutFunctions) for (const rel of relationshipsOfType(model, 'invokesFunction')) {
        const invoked = model.elements[rel.targetId];
        if (!ticked.has(rel.sourceId) || !invoked) continue;
        functions.set(invoked.id, invoked);
        edges.push({ id: rel.id, source: rel.sourceId, target: invoked.id, line: 'dashed', targetMark: 'open' });
    }
    return {
        nodes: [...drawn.map(nodeOf), ...[...functions.values()].map(element => read.node(element, { shape: 'step' }))],
        edges, legend: read.legend([...drawn, ...functions.values()]), direction: 'down', ordered: true,
    };
}
