// ─── A layer's read view ─────────────────────────────────────────────────────
//
// What every stakeholder opens a layer on: the chosen system's part tree within
// this one layer, drawn nested with no ports, the links between boxes rolled up
// to the boxes shown, and the layer's open items with each rule's status.
// Nothing here writes, except placing a part that sits outside the tree, which
// is the fix its open item offers. Changing the architecture is the Edit page.
// ─────────────────────────────────────────────────────────────────────────────

import { lazy, Suspense, useMemo, useState } from 'react';
import type { MemoModelDTO } from '@memoarchitect/tools/browser';
import { useModelStore } from '../store/model-store';
import { DiagramEmbedContext } from '../diagram/diagram-embed-context';
import { ElementChip } from '../components/ElementChip';
import { layerOpenItems, layerTree, placementTarget, type OpenRule } from '../lib/layer-read-view';
import type { GuideLayer } from '../lib/pathways';

const DiagramCanvas = lazy(() => import('./DiagramCanvas').then(module => ({ default: module.DiagramCanvas })));

const STATUS_TEXT = { satisfied: 'Met', partly: 'Partly met', not: 'Not met', untested: 'Nothing to check' } as const;

/** The rule's reason, to its first sentence: the strip names the rule, the detail is one click away. */
const firstSentence = (text: string) => text.match(/^.*?[.!?](\s|$)/)?.[0].trim() ?? text;

export function LayerReadView({ model, layer, kinds, workspace, systemName, canWrite, onEdit }: {
    model: MemoModelDTO;
    layer: GuideLayer;
    kinds: readonly string[];
    workspace: string;
    systemName: string;
    canWrite: boolean;
    onEdit?: () => void;
}) {
    const validation = useModelStore(s => s.validation);
    const inspectElement = useModelStore(s => s.inspectElement);
    const moveElementIntoPart = useModelStore(s => s.moveElementIntoPart);
    const tree = useMemo(() => layerTree(model, workspace, kinds), [model, workspace, kinds]);
    const rules = useMemo(() => layerOpenItems(model, validation, workspace, kinds), [model, validation, workspace, kinds]);
    const [message, setMessage] = useState<{ text: string; error?: boolean }>();
    const [placing, setPlacing] = useState<string>();
    const open = rules.reduce((sum, rule) => sum + rule.items.length, 0);

    const place = async (elementId: string, partId: string) => {
        const part = model.elements[partId];
        if (!part) return;
        setPlacing(elementId); setMessage(undefined);
        try {
            const result = await moveElementIntoPart(elementId, placementTarget(model, part));
            setMessage(result.success ? { text: `Placed ${model.elements[elementId]?.name ?? 'the part'} under ${part.name}.` } : { text: result.error ?? 'The part could not be placed.', error: true });
        } catch (error) {
            setMessage({ text: error instanceof Error ? error.message : String(error), error: true });
        } finally {
            setPlacing(undefined);
        }
    };

    const ruleRow = (rule: OpenRule) => <li key={rule.ruleId} className="layer-read-rule">
        <details>
            <summary>
                <span className={`layer-read-status layer-read-status--${rule.status ?? 'open'}`}>{rule.status ? STATUS_TEXT[rule.status] : 'Open'}</span>
                <span className="layer-read-rule-text">{firstSentence(rule.description)}</span>
                <span className="layer-read-count">{rule.items.length}</span>
                <span className="layer-read-rule-id">{rule.ruleId}</span>
            </summary>
            <p className="layer-read-rationale">{rule.description}</p>
            <ul className="layer-read-items">{rule.items.map(({ violation, unplaced }) => <li key={violation.elementId}>
                {model.elements[violation.elementId]
                    ? <ElementChip model={model} element={model.elements[violation.elementId]} onClick={() => inspectElement(violation.elementId)} />
                    : <span>{violation.elementName}</span>}
                {unplaced && canWrite && tree && <label className="layer-read-place">Place under{' '}
                    <select aria-label={`Place ${violation.elementName} under`} value="" disabled={placing === violation.elementId}
                        onChange={event => { if (event.target.value) void place(violation.elementId, event.target.value); }}>
                        <option value="">Choose a part…</option>
                        {tree.parts.map(part => <option key={part.id} value={part.id}>{part.id === tree.frameId ? systemName : part.name}</option>)}
                    </select>
                </label>}
            </li>)}</ul>
        </details>
    </li>;

    return <section aria-label={`${layer.label} read view`} className="layer-read">
        <header className="layer-read-head">
            <div>
                <h1>{layer.label} architecture</h1>
                <p>{systemName}: its parts in this layer, nested as the model owns them. Open a box to see inside it.</p>
            </div>
            {onEdit && <button type="button" className="pathway-button" onClick={onEdit}>Edit</button>}
        </header>
        <section aria-label="Open items" className="layer-read-open">
            <h2>{open === 0 ? 'No open items' : `${open} open ${open === 1 ? 'item' : 'items'}`}</h2>
            {message && <p role={message.error ? 'alert' : 'status'} className={message.error ? 'layer-read-error' : 'layer-read-notice'}>{message.text}</p>}
            {rules.length > 0 && <ul className="layer-read-rules">{rules.map(ruleRow)}</ul>}
        </section>
        {tree && tree.parts.length > 1 ? <div className="layer-read-canvas">
            <Suspense fallback={<p role="status">Opening the {layer.label.toLowerCase()} view…</p>}>
                <DiagramEmbedContext.Provider value={{
                    diagramId: `layer-read:${layer.name}:${workspace}`, readOnly: true,
                    previewDiagram: {
                        id: `layer-read:${layer.name}:${workspace}`, name: `${systemName} · ${layer.label}`,
                        diagramType: 'ibd', viewKind: 'interconnection', viewpointId: '__model', auto: true,
                        properties: { autoPopulate: 'false', portDisplay: 'none', connectionDisplay: 'summary', defaultCollapsed: 'true' },
                        elementIds: tree.elementIds,
                    },
                    onExplore: item => { if (item.type === 'element') inspectElement(item.id); },
                }}><DiagramCanvas key={`${layer.name}:${workspace}`} /></DiagramEmbedContext.Provider>
            </Suspense>
        </div> : <p className="layer-read-empty">{systemName} has no parts in this layer yet. Add them on the Edit page.</p>}
    </section>;
}
