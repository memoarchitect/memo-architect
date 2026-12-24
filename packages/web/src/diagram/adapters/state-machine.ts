// State machine: its states, those inside others drawn inside them, and what moves it from one to the next.

import type { MemoElement, MemoModelDTO } from '@engine/browser';
import { buildCompositionTree } from '../../views/templates/composition-tree';
import { classifyStateTransitionElements, liftTransitions, projectStateHierarchy, resolveTransitions } from '../../views/templates/statetransition-view';
import type { CoreGraph } from '../core/graph';
import { readModel, type AdapterOptions } from './reading';

export interface StateMachineOptions extends AdapterOptions {
    /** Draw only what is inside this state or machine. */
    focus?: string;
    /** States drawn closed: what is inside them is not shown, and can be opened. */
    folded?: ReadonlySet<string>;
}

/** A transition with its ends as ids. The model gives them as written, a name seen from the state that owns the transition. */
function withEnds(transition: MemoElement, states: ReadonlySet<string>): MemoElement {
    const idOf = (written: string) => {
        const path = written.replaceAll('.', '::');
        for (let scope = transition.owner ?? ''; scope; scope = scope.slice(0, Math.max(0, scope.lastIndexOf('::')))) {
            if (states.has(`${scope}::${path}`)) return `${scope}::${path}`;
        }
        return written;
    };
    const { sourceState = '', targetState = '' } = transition.attributes;
    return { ...transition, attributes: { ...transition.attributes, sourceState: idOf(sourceState), targetState: idOf(targetState) } };
}

export function stateMachineGraph(model: MemoModelDTO, { focus, folded, ...options }: StateMachineOptions = {}): CoreGraph {
    const read = readModel(model, options);
    const { states, transitions } = classifyStateTransitionElements(model, options.include);
    const tree = buildCompositionTree(states, model.relationships);
    const shown = projectStateHierarchy(tree, { focusStateId: focus, collapsedStateIds: folded });
    const parentOf = new Map([...tree.childrenMap].flatMap(([parent, children]) => children.map(child => [child, parent] as const)));
    const drawn = states.filter(state => shown.visible.has(state.id));
    const ids = new Set(states.map(state => state.id));
    return {
        nodes: drawn.map(state => {
            const parent = parentOf.get(state.id), hidden = shown.hiddenCount.get(state.id) ?? 0;
            return read.node(state, {
                shape: 'rounded', parentId: parent !== undefined && shown.visible.has(parent) ? parent : undefined, drillable: hidden > 0,
                badges: hidden ? [{ label: `${hidden} inside` }] : undefined,
            });
        }),
        edges: liftTransitions(resolveTransitions(transitions.map(transition => withEnds(transition, ids)), states), shown).map(({ element, sourceId, targetId, label }) => ({
            id: element.id, source: sourceId, target: targetId, label, title: element.doc || undefined,
        })),
        legend: read.legend(drawn), direction: 'right',
    };
}
