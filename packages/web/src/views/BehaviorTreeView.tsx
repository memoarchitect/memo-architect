// A behavior tree view: the tree the view names, its nodes in the order they are ticked, and the way into the subtrees it
// runs. The view states the tree; what is drawn is worked out from the model, so nothing is laid out or saved.

import { useMemo, useState } from 'react';
import { behaviorTrees, elementOfStep, type DiagramDTO } from '@engine/browser';
import { behaviorTreeGraph } from '../diagram/adapters';
import { CanvasShell } from '../diagram/core';
import { useDiagramEmbed } from '../diagram/diagram-embed-context';
import { usageDisplayName } from '../lib/element-presentation';
import { useModelStore } from '../store/model-store';

export function BehaviorTreeView({ diagram }: { diagram: DiagramDTO }) {
    const embed = useDiagramEmbed();
    const model = useModelStore(state => state.model);
    const selectedElementId = useModelStore(state => state.selectedElementId);
    const inspectElement = useModelStore(state => state.inspectElement);
    const [opened, setOpened] = useState<readonly string[]>([]);
    const named = diagram.properties?.subjectElement;
    // A tree that left the model since it was opened ends the path.
    const path = model && named ? [named, ...opened] : [];
    const gone = path.findIndex(id => !model?.elements[id]);
    const trail = gone < 0 ? path : path.slice(0, gone);
    const tree = trail[trail.length - 1];
    const graph = useMemo(() => model && tree !== undefined ? behaviorTreeGraph(model, { tree }) : undefined, [model, tree]);
    if (!model) return null;
    if (!graph) return <p className="uc-empty" role="status">{named ? 'The behavior tree this view names is not in the model.' : 'This view names no behavior tree. Set subjectElement on it to the tree to draw.'}</p>;

    const open = (key: string) => {
        const subtree = behaviorTrees(model).treeOf(model.elements[elementOfStep(key, model)]);
        if (!subtree) return;
        const at = trail.indexOf(subtree.id);
        setOpened(at < 0 ? [...trail.slice(1), subtree.id] : trail.slice(1, at + 1));
    };
    const onExplore = embed?.onExplore;
    const select = (key: string) => {
        const id = elementOfStep(key, model);
        if (embed) onExplore?.({ type: 'element', id }); else inspectElement(id);
    };
    return (
        <div className="relative flex-1 min-w-0" style={{ height: '100%' }} data-testid="behavior-tree-view">
            <CanvasShell graph={graph} label={diagram.name} selectedId={embed ? undefined : selectedElementId ?? undefined}
                onSelect={embed && !onExplore ? undefined : select} onOpen={open}
                path={trail.length > 1 ? trail.map(id => ({ id, label: usageDisplayName(model, model.elements[id]) })) : undefined}
                onCrumb={id => setOpened(trail.slice(1, trail.indexOf(id) + 1))}
                empty="This element is not a behavior tree." />
        </div>
    );
}
