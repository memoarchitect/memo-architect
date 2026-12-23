import { useMemo, useState, type ReactNode } from 'react';
import type { DiagramDTO, MemoElement, MemoModelDTO } from '@engine/browser';
import { LiveDiagramEmbed } from '../memo-markdown/LiveDiagramEmbed';
import { ExploreTile } from './ExploreSection';
import { DecompositionTree } from './DecompositionTree';
import { GLYPHS } from './Cards';
import './flow-explorer.css';

export interface FlowExplorerStep {
    element: MemoElement;
    actors: MemoElement[];
    children?: MemoElement[];
    image?: string;
    /** What else the step says about itself, under its performers. */
    facts?: ReactNode;
}

export type FlowViewMode = 'diagram' | 'tiles' | 'matrix' | 'tree' | 'capabilities';

export interface FlowExplorerProps {
    model: MemoModelDTO | null;
    flowId?: string;
    diagramType?: 'ofd' | 'ffd';
    title: string;
    summary?: string;
    steps: FlowExplorerStep[];
    /** The decisions, forks and joins between the steps, for the diagram. */
    controls?: MemoElement[];
    ordered?: boolean;
    branching?: boolean;
    diagrams?: DiagramDTO[];
    capabilities?: MemoElement[];
    traceabilityNote?: string;
    defaultMode?: FlowViewMode;
    /** What a step opens into, by step id. Keep the object between renders: the diagram is drawn from it. */
    openings?: ReadonlyMap<string, () => void>;
    onSelectElement: (id: string) => void;
}

/**
 * Reusable flow explorer for clinical, operational and functional flows.
 * Lets the reader switch smoothly between the live MEMO Diagram (OFD/FFD),
 * numbered Tiles, a Performers × Steps Matrix, and a hierarchical Step Tree.
 */
export function FlowExplorer({
    model,
    flowId,
    diagramType = 'ofd',
    title,
    summary,
    steps,
    controls,
    ordered = true,
    branching = false,
    diagrams = [],
    capabilities = [],
    traceabilityNote = 'MEMO traceability: activity → performer → supporting system function → system element',
    defaultMode,
    openings,
    onSelectElement,
}: FlowExplorerProps) {
    const actors = useMemo(() => {
        const seen = new Map<string, MemoElement>();
        for (const s of steps) {
            for (const a of s.actors) seen.set(a.id, a);
        }
        return [...seen.values()];
    }, [steps]);

    const previewDiagram = useMemo<DiagramDTO | undefined>(() => {
        if (diagrams.length > 0 || !flowId || steps.length === 0) return undefined;
        return {
            id: `preview-${diagramType}-${flowId}`,
            name: title,
            description: summary,
            diagramType,
            viewKind: 'actionflow',
            viewpointId: diagramType === 'ffd' ? 'functional' : 'operational',
            auto: true,
            // The flow holds the steps; it is never one of them.
            elementIds: [...steps.map(s => s.element.id), ...(controls ?? []).map(c => c.id), ...actors.map(a => a.id)],
            relationshipTypes: ['succession', 'allocatedTo', 'flow'],
        };
    }, [diagrams.length, flowId, diagramType, title, summary, steps, controls, actors]);

    const hasDiagram = diagrams.length > 0 || !!previewDiagram;
    const initialMode: FlowViewMode = defaultMode ?? (hasDiagram ? 'diagram' : 'tiles');
    const [mode, setMode] = useState<FlowViewMode>(initialMode);
    const [selectedDiagramId, setSelectedDiagramId] = useState<string>('');
    const activeDiagram = diagrams.find(d => d.id === selectedDiagramId) ?? diagrams[0];

    const modes: { id: FlowViewMode; label: string; disabled?: boolean }[] = [
        ...(hasDiagram ? [{ id: 'diagram' as const, label: 'Diagram' }] : []),
        { id: 'tiles', label: 'Tiles' },
        ...(actors.length > 0 ? [{ id: 'matrix' as const, label: 'Table' }] : []),
        { id: 'tree', label: 'Tree' },
        ...(capabilities.length > 0 ? [{ id: 'capabilities' as const, label: `Capabilities (${capabilities.length})` }] : []),
    ];

    const effectiveMode: FlowViewMode = modes.some(m => m.id === mode) ? mode : modes[0]?.id ?? 'tiles';

    return (
        <div className="fe-root">
            <div className="fe-toolbar">
                <div className="fe-toolbar-copy">
                    {summary && <p className="fe-summary">{summary}</p>}
                </div>
                <div className="fe-segmented" role="group" aria-label="Flow view mode">
                    {modes.map(m => (
                        <button
                            type="button"
                            key={m.id}
                            aria-pressed={effectiveMode === m.id}
                            onClick={() => setMode(m.id)}
                        >
                            {m.label}
                        </button>
                    ))}
                </div>
            </div>

            {/* MODE 1: Live MEMO OFD / FFD Diagram (authored or auto-generated preview) */}
            {effectiveMode === 'diagram' && (activeDiagram || previewDiagram) && model && (
                <div className="fe-diagram">
                    {diagrams.length > 1 && activeDiagram && (
                        <div className="fe-diagram-pills">
                            {diagrams.map(d => (
                                <button
                                    type="button"
                                    key={d.id}
                                    className="fe-pill"
                                    aria-pressed={activeDiagram.id === d.id}
                                    onClick={() => setSelectedDiagramId(d.id)}
                                >
                                    {d.name}
                                </button>
                            ))}
                        </div>
                    )}
                    {activeDiagram?.description && activeDiagram.description !== summary && (
                        <p className="fe-diagram-desc">{activeDiagram.description}</p>
                    )}
                    <LiveDiagramEmbed
                        diagramRef={(activeDiagram ?? previewDiagram)!.id}
                        preview={activeDiagram ? undefined : previewDiagram}
                        model={model}
                        options={{ height: String(Math.min(1400, Math.max(480, 180 + 110 * steps.length))) }}
                        openings={openings}
                        showOpenButton={!!activeDiagram}
                    />
                </div>
            )}

            {/* MODE 2: Numbered step tiles */}
            {effectiveMode === 'tiles' && (
                <>
                    <div className="fe-tiles">
                        {steps.map(({ element, actors: stepActors, image, facts }, i) => (
                            <button type="button" key={element.id} className="fe-step" onClick={() => onSelectElement(element.id)}>
                                <div className="fe-step-head">
                                    {ordered && <span className="fe-step-num">{i + 1}</span>}
                                    <strong>{element.name}</strong>
                                </div>
                                {image && <img src={image} alt="" />}
                                {element.attributes.taskGoal && <p className="fe-step-purpose">{element.attributes.taskGoal}</p>}
                                {stepActors.length > 0 && (
                                    <small className="fe-step-actors">{stepActors.map(a => a.name).join(' · ')}</small>
                                )}
                                {facts}
                            </button>
                        ))}
                    </div>
                    {branching && (
                        <div className="fe-branch-note">
                            Includes decision / reassessment branch — switch to Diagram view to inspect full control flow.
                        </div>
                    )}
                </>
            )}

            {/* MODE 3: Performers × Steps Table */}
            {effectiveMode === 'matrix' && (
                <div className="fe-matrix-wrap">
                    <div className="fe-table">
                        <table>
                            <thead>
                                <tr>
                                    <th className="fe-corner">Performer</th>
                                    {steps.map((s, i) => (
                                        <th key={s.element.id}>
                                            <button type="button" className="fe-th-btn" onClick={() => onSelectElement(s.element.id)}>
                                                {ordered ? `${i + 1}. ` : ''}{s.element.name}
                                            </button>
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {actors.map(actor => (
                                    <tr key={actor.id}>
                                        <th className="fe-actor-cell">
                                            <button type="button" className="fe-actor-link" onClick={() => onSelectElement(actor.id)}>
                                                {actor.name}
                                            </button>
                                            {(actor.attributes.clinicalRole || actor.attributes.responsibility) && (
                                                <small>{actor.attributes.clinicalRole || actor.attributes.responsibility}</small>
                                            )}
                                        </th>
                                        {steps.map(s => {
                                            const active = s.actors.some(a => a.id === actor.id);
                                            return (
                                                <td key={s.element.id} className={active ? 'fe-cell-active' : 'fe-cell-empty'}>
                                                    {active ? (
                                                        <button
                                                            type="button"
                                                            className="fe-cell-btn"
                                                            onClick={() => onSelectElement(s.element.id)}
                                                            title={s.element.attributes.taskGoal || s.element.name}
                                                        >
                                                            ✓
                                                        </button>
                                                    ) : '—'}
                                                </td>
                                            );
                                        })}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <div className="fe-trace-bar">{traceabilityNote}</div>
                </div>
            )}

            {/* MODE 4: Decomposition Step Tree (reuses universal DecompositionTree) */}
            {effectiveMode === 'tree' && (
                <DecompositionTree
                    rootLabel={title}
                    branches={steps.map(({ element, actors: stepActors, children = [] }, i) => ({
                        id: element.id,
                        label: `${ordered ? `${i + 1}. ` : ''}${element.name}`,
                        meta: stepActors.length > 0 ? [stepActors.map(a => a.name).join(' · ')] : undefined,
                        children: children.map(child => ({
                            id: child.id,
                            label: child.name,
                            meta: child.attributes.taskGoal ? [child.attributes.taskGoal] : undefined,
                        })),
                    }))}
                    onSelect={onSelectElement}
                />
            )}

            {/* MODE 5: Enabling capabilities tab (reuses canonical CoverCard via ExploreTile) */}
            {effectiveMode === 'capabilities' && capabilities.length > 0 && (
                <div className="fe-cap-grid" aria-label="Enabling capabilities">
                    {capabilities.map((cap, index) => (
                        <ExploreTile
                            key={cap.id}
                            index={index}
                            title={cap.name}
                            meta={cap.doc}
                            glyph={GLYPHS.capability}
                            onOpen={() => onSelectElement(cap.id)}
                        />
                    ))}
                </div>
            )}
        </div>
    );
}
