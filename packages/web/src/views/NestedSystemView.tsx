// A nested system view: the part the view names, opened level by level by the Nested System Explorer's canvas. The view
// states the part and which structure to keep; what is drawn is worked out from the model, so nothing is laid out or saved.

import type { DiagramDTO } from '@engine/browser';
import { ModelDrillDownCanvas } from '../components/widgets/ModelDrillDownCanvas';
import { useDiagramEmbed } from '../diagram/diagram-embed-context';
import type { BreakdownBranch } from '../lib/breakdown';
import { useModelStore } from '../store/model-store';

export function NestedSystemView({ diagram }: { diagram: DiagramDTO }) {
    const embed = useDiagramEmbed();
    const selectedElementId = useModelStore(state => state.selectedElementId);
    const inspectElement = useModelStore(state => state.inspectElement);
    const part = diagram.properties?.subjectElement;
    const onExplore = embed?.onExplore;
    return (
        <div className="relative flex-1 min-w-0" style={{ height: '100%' }} data-testid="nested-system-view">
            {part
                ? <ModelDrillDownCanvas key={diagram.id} label={diagram.name} rootId={part} branch={diagram.properties?.nestedStructure as BreakdownBranch | undefined}
                    selectedId={embed ? undefined : selectedElementId ?? undefined}
                    onSelect={embed ? onExplore && (element => onExplore({ type: 'element', id: element.id })) : element => inspectElement(element.id)}
                    empty="The part this view names is not in the model." />
                : <p className="uc-empty" role="status">This view names no part. Set subjectElement on it to the system or part to open.</p>}
        </div>
    );
}
