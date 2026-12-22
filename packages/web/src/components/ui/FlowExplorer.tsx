import { useMemo, useState } from 'react';
import type { DiagramDTO, MemoElement, MemoModelDTO } from '@engine/browser';
import { LiveDiagramEmbed } from '../memo-markdown/LiveDiagramEmbed';
import { ExploreTile } from './ExploreSection';
import { GLYPHS } from './Cards';
import './flow-explorer.css';

export interface FlowExplorerStep {
    element: MemoElement;
    actors: MemoElement[];
    children?: MemoElement[];
    image?: string;
}

export type FlowViewMode = 'diagram' | 'tiles' | 'matrix' | 'tree' | 'capabilities';

export interface FlowExplorerProps {
    model: MemoModelDTO | null;
    flowId?: string;
    diagramType?: 'ofd' | 'ffd';
    title: string;
    summary?: string;
    steps: FlowExplorerStep[];
    ordered?: boolean;
    branching?: boolean;
    diagrams?: DiagramDTO[];
    capabilities?: MemoElement[];
    traceabilityNote?: string;
    defaultMode?: FlowViewMode;
    onSelectElement: (id: string) => void;
}

/**
 * Reusable flow explorer for Clinical flows, Operative flows, and Functional flows.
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
    ordered = true,
    branching = false,
    diagrams = [],
    capabilities = [],
    traceabilityNote = 'MEMO traceability: activity → performer → supporting system function → system element',
    defaultMode,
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
            elementIds: [flowId, ...steps.map(s => s.element.id), ...actors.map(a => a.id)],
            relationshipTypes: ['succession', 'allocatedTo', 'flow'],
        };
    }, [diagrams.length, flowId, diagramType, title, summary, steps, actors]);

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
                    {(activeDiagram?.description || previewDiagram?.description) && (
                        <p className="fe-diagram-desc">{activeDiagram?.description || previewDiagram?.description}</p>
                    )}
                    <LiveDiagramEmbed
                        diagramRef={(activeDiagram ?? previewDiagram)!.id}
                        preview={activeDiagram ? undefined : previewDiagram}
                        model={model}
                        options={{ height: '480' }}
                        showOpenButton={!!activeDiagram}
                    />
                </div>
            )}

            {/* MODE 2: Numbered step tiles */}
            {effectiveMode === 'tiles' && (
                <>
                    <div className="fe-tiles">
                        {steps.map(({ element, actors: stepActors, image }, i) => (
                            <button type="button" key={element.id} className="fe-step" onClick={() => onSelectElement(element.id)}>
                                <div className="fe-step-head">
                                    {ordered && <span className="fe-step-num">{i + 1}</span>}
                                    <strong>{element.name}</strong>
                                </div>
                                {image && <img src={image} alt="" />}
                                {element.attributes.taskGoal && <p className="fe-step-goal">{element.attributes.taskGoal}</p>}
                                {stepActors.length > 0 && (
                                    <small className="fe-step-actors">{stepActors.map(a => a.name).join(' · ')}</small>
                                )}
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

            {/* MODE 4: Decomposition Step Tree (like Functional Tree) */}
            {effectiveMode === 'tree' && (
                <div className="fe-tree-wrap">
                    <div className="fe-tree-root">{title}</div>
                    <div className="fe-tree-stem" aria-hidden="true" />
                    <div className="fe-tree-branches">
                        {steps.map(({ element, actors: stepActors, children = [] }, i) => (
                            <div key={element.id} className="fe-tree-branch">
                                <button type="button" className="fe-tree-node fe-tree-node--top" onClick={() => onSelectElement(element.id)}>
                                    <strong>{ordered ? `${i + 1}. ` : ''}{element.name}</strong>
                                    {stepActors.length > 0 && <small>{stepActors.map(a => a.name).join(' · ')}</small>}
                                </button>
                                {children.length > 0 && (
                                    <div className="fe-tree-children">
                                        {children.map(child => (
                                            <button type="button" key={child.id} className="fe-tree-node" onClick={() => onSelectElement(child.id)}>
                                                <span>{child.name}</span>
                                                {child.attributes.taskGoal && <small>{child.attributes.taskGoal}</small>}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                </div>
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
