// Behavior tree, as BehaviorTree.CPP reads one: a tick starts at the top and goes to the children of a node from left
// to right, so the order they are declared in is part of what the tree means and is kept. A leaf that invokes a
// function of the architecture shows which.

import { behaviorTrees, relationshipsOfType, stepsOf, type BehaviorTreeStep, type MemoElement, type MemoModelDTO } from '@engine/browser';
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
    const read = readModel(model, options), source = behaviorTrees(model, options.include);
    const drawn = (only !== undefined ? [only] : source.trees.map(tree => tree.id)).flatMap(id => { const tree = source.read(id); return tree ? stepsOf(tree) : []; });
    const edges: CoreEdge[] = drawn.flatMap(step => step.children.map(child => ({ id: `${step.key} > ${child.key}`, source: step.key, target: child.key })));

    const nodeOf = ({ key, element }: BehaviorTreeStep): CoreNode => {
        const { attributes } = element, control = memberOf(attributes.controlKind);
        const badges: CoreBadge[] = LIMITS.filter(limit => attributes[limit]).map(limit => ({ label: `${limit} ${attributes[limit]}` }));
        const says = memberOf(attributes.decoratorKind) ?? control ?? attributes.conditionExpression ?? attributes.subTreeId;
        const leaf = read.is(element, 'BehaviorTreeActionNode') || read.is(element, 'BehaviorTreeConditionNode');
        const base = read.node(element);
        return {
            ...base, id: key, shape: leaf ? 'step' : read.is(element, 'BehaviorTreeDecoratorNode') ? 'rounded' : 'block',
            caption: says ? `${base.caption} ${says}` : base.caption, glyph: control && SIGNS[control], badges,
            drillable: read.is(element, 'BehaviorTreeSubTree') && source.treeOf(element) !== undefined,
        };
    };

    const ticked = new Map<string, BehaviorTreeStep[]>(), functions = new Map<string, MemoElement>();
    for (const step of drawn) {
        const list = ticked.get(step.element.id);
        if (list) list.push(step); else ticked.set(step.element.id, [step]);
    }
    if (!withoutFunctions) for (const rel of relationshipsOfType(model, 'invokesFunction')) {
        const invoked = model.elements[rel.targetId];
        const from = ticked.get(rel.sourceId);
        if (!from || !invoked) continue;
        functions.set(invoked.id, invoked);
        for (const { key } of from) edges.push({ id: key === rel.sourceId ? rel.id : `${rel.id} ${key}`, source: key, target: invoked.id, line: 'dashed', targetMark: 'open' });
    }
    return {
        nodes: [...drawn.map(nodeOf), ...[...functions.values()].map(element => read.node(element, { shape: 'step' }))],
        edges, legend: read.legend([...drawn.map(step => step.element), ...functions.values()]), direction: 'down', ordered: true,
    };
}
