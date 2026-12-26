// A view that is drawn from the element it names, by the canvas for its kind.

import type { DiagramDTO } from '@engine/browser';
import { BehaviorTreeView } from './BehaviorTreeView';
import { NestedSystemView } from './NestedSystemView';

export const SubjectView = ({ diagram }: { diagram: DiagramDTO }) =>
    diagram.diagramType === 'btree' ? <BehaviorTreeView key={diagram.id} diagram={diagram} /> : <NestedSystemView diagram={diagram} />;
