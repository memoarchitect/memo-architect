// ─── Adding functions from the tree on an element's page ─────────────────────
//
// The functions on an element's page are those allocated to it, so a function added there is written with its
// allocation, in one edit. SysML allocates to a usage: where a system has several, the one its functions already go to
// is used, else the one beside those the model allocates to. What a function may be allocated to is the method's
// (`allocationKinds`), as on the Functional pages.
// ─────────────────────────────────────────────────────────────────────────────

import { functionalStructure, functionTrees, indexKinds, kindConformsTo, type MemoModelDTO } from '@engine/browser';
import type { DecompositionNode, TreeGrowth } from '../components/ui/DecompositionTree';
import { componentFunctionKinds, systemFunctionKinds, writeFunctionalWork } from './functional-authoring';
import type { ExploreFunctionTreeNode } from './hierarchy-explore';

/** The usage of an element that a new function is allocated to; none when the model never uses it. */
export function allocationUsage(model: MemoModelDTO, id: string): string | undefined {
    if (!model.elements[id]?.isDefinition) return model.elements[id] ? id : undefined;
    const membership = model.workspaceMembership;
    const usages = Object.entries(membership?.definitionOf ?? {}).filter(([usage, of]) => of === id && model.elements[usage] && !model.elements[usage].isDefinition).map(([usage]) => usage);
    const received = new Map<string, number>();
    for (const edge of model.relationships) if (edge.type === 'allocatedTo') received.set(edge.targetId, (received.get(edge.targetId) ?? 0) + 1);
    const beside = (usage: string) => [...received].reduce((sum, [target, count]) => sum + (model.elements[usage].owner && model.elements[target]?.owner === model.elements[usage].owner ? count : 0), 0);
    const catalogued = (usage: string) => membership?.workspaces.some(workspace => workspace.scope === 'virtual' && workspace.root === model.elements[usage].owner) ? 1 : 0;
    const scored = usages.map(usage => ({ usage, score: [received.get(usage) ?? 0, beside(usage), -catalogued(usage)] }));
    return scored.sort((a, b) => b.score[0] - a.score[0] || b.score[1] - a.score[1] || b.score[2] - a.score[2])[0]?.usage;
}

/** The system a function belongs to when only one has its tree. */
export function onlySystemOf(model: MemoModelDTO, functionId: string): string | undefined {
    const systems = new Set(functionTrees(model).flatMap(tree => tree.systems).filter(system => functionalStructure(model, system).members.has(functionId)));
    return systems.size === 1 ? [...systems][0] : undefined;
}

export const functionNodes = (functions: readonly ExploreFunctionTreeNode[]): DecompositionNode[] =>
    functions.map(fn => ({ id: fn.id, label: fn.name, children: functionNodes(fn.children) }));

/**
 * What can be added on the page of `id`, in the system `workspace`. None when the method has not been read yet, or
 * the element takes no functions. On a function's own page the new function goes where that function is allocated.
 */
export function functionGrowth(model: MemoModelDTO, id: string, workspace: string, isFunction: boolean): TreeGrowth | undefined {
    const registry = indexKinds(model.registries?.kinds ?? []);
    const isA = (at: string, kinds: readonly string[]) => kinds.some(kind => kindConformsTo(model.elements[at]?.kind ?? '', kind, registry));
    const definitionOf = model.workspaceMembership?.definitionOf ?? {};
    const structure = functionalStructure(model, workspace);
    const inside = (target: string) => definitionOf[target] === workspace || !!model.workspaceMembership?.membership[target]?.includes(workspace);
    const site = isFunction
        ? model.relationships.filter(edge => edge.type === 'allocatedTo' && edge.sourceId === id && isA(edge.targetId, systemFunctionKinds()) && inside(edge.targetId))
            .map(edge => edge.targetId).sort((a, b) => Number(definitionOf[b] === workspace) - Number(definitionOf[a] === workspace))[0]
        : allocationUsage(model, id);
    if (!isFunction && !site) return undefined;
    if (isFunction && !site && !structure.members.has(id)) return undefined;
    const ofComponent = !isFunction && isA(id, componentFunctionKinds());
    if (!isFunction && !ofComponent && !isA(id, systemFunctionKinds())) return undefined;
    const one = [{ name: ofComponent ? 'ComponentFunction' : 'SystemFunction', label: 'Function' }];
    const allocatedHere = new Set(model.relationships.filter(edge => edge.type === 'allocatedTo' && edge.targetId === site).map(edge => edge.sourceId));
    return {
        one: 'function',
        kindsFor: at => !at ? one : !ofComponent && isA(at, ['SystemFunction']) && (structure.members.has(at) || allocatedHere.has(at)) ? one : [],
        add: (name, at) => {
            const parentFunctionId = at ?? (isFunction ? id : structure.root?.id);
            return writeFunctionalWork(ofComponent ? { workspace, operation: 'component-function', componentId: site }
                : { workspace, operation: 'system-function', ...(parentFunctionId ? { parentFunctionId } : {}), ...(site ? { componentId: site } : {}) }, name);
        },
    };
}
