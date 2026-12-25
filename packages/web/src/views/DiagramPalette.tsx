import { useDiagramDisplayModel } from '../diagram/display-scope';
// ─── Diagram Shapes + Elements Navigator ─────────────────────────────────────
// Two sections. "Shapes" is the authoring palette: the kinds this view admits,
// dragged onto the canvas to create an element (the canvas' onDrop reads the
// `application/memo-kind` payload written here). "Diagram Elements" lists what
// the view already contains; selecting an entry drives the shared model
// selection and canvas highlight.

import { createContext, useContext, useMemo, useState } from 'react';
import { indexKinds, kindConformsTo, type MemoElement } from '@engine/browser';
import { getRegistries, useModelStore } from '../store/model-store';
import { usageConstruct } from '../authoring';

import { FONT } from '../styles/tokens';
import { Icon } from './DiagramToolbarControls';
import { ontologyLabel } from '../lib/ontology-labels';
import * as elementColors from '../lib/element-colors';

/** Drag payload the canvas' onDrop handler expects. */
export const MEMO_KIND_MIME = 'application/memo-kind';

/** An embedding method can supply kinds when the authored view declares no palette. */
export const PaletteKindsContext = createContext<readonly string[] | undefined>(undefined);

interface DiagramPaletteProps {
    collapsed: boolean;
    onToggleCollapse: () => void;
    elementIds?: readonly string[];
    /**
     * Kinds this view admits, already expanded through the ontology's
     * specialization closure by the view deriver. These are exactly the kinds
     * worth offering: a shape of any other kind would be created and then
     * filtered straight back out of the view the user dropped it on.
     */
    eligibleKinds?: Set<string>;
}

export function DiagramPalette({
    collapsed, onToggleCollapse, elementIds = [], eligibleKinds,
}: DiagramPaletteProps) {
    const model = useDiagramDisplayModel();
    const fallbackKinds = useContext(PaletteKindsContext);
    const selectedElementId = useModelStore(s => s.selectedElementId);
    const inspectElement = useModelStore(s => s.inspectElement);
    const activeView = useModelStore(s => s.activeView);
    const addElementToDiagram = useModelStore(s => s.addElementToDiagram);
    const activeDiagramId = activeView.type === 'diagram' ? activeView.diagramId : undefined;
    const [search, setSearch] = useState('');
    const [collapsedKinds, setCollapsedKinds] = useState<Set<string>>(new Set());
    const [shapesOpen, setShapesOpen] = useState(true);
    const [existingOpen, setExistingOpen] = useState(true);

    /**
     * The draggable shapes: every eligible kind that can actually be
     * instantiated. Abstract kinds classify but are never instantiated, so
     * offering one would produce a shape the model cannot hold.
     */
    const shapes = useMemo(() => {
        if (!eligibleKinds?.size && !fallbackKinds?.length) return [];
        const kinds = getRegistries(model).kinds;
        const registry = indexKinds(kinds);
        const query = search.trim().toLowerCase();
        return kinds
            .filter(kind => !kind.isAbstract && (eligibleKinds?.size ? eligibleKinds.has(kind.name)
                : fallbackKinds?.some(base => kindConformsTo(kind.name, base, registry))))
            .filter(kind => !query
                || kind.name.toLowerCase().includes(query)
                || (kind.label ?? '').toLowerCase().includes(query))
            .map(kind => ({
                name: kind.name,
                label: kind.label || kind.name,
                layer: kind.layer ?? '',
                construct: usageConstruct(kind.construct),
            }))
            .sort((a, b) => a.label.localeCompare(b.label));
    }, [model, eligibleKinds, fallbackKinds, search]);

    const groups = useMemo(() => {
        if (!model) return [];
        const query = search.trim().toLowerCase();
        const byKind = new Map<string, MemoElement[]>();
        // Allocation targets are visible as lane backgrounds and therefore
        // are diagram elements even when the view's exposed set contains
        // only the actions/functions that reference them.
        const visibleIds = new Set(elementIds);
        for (const id of elementIds) {
            const allocatedTo = model.elements[id]?.allocatedTo;
            if (allocatedTo) visibleIds.add(allocatedTo);
        }
        for (const id of visibleIds) {
            const element = model.elements[id];
            if (!element) continue;
            if (query && !element.name.toLowerCase().includes(query)
                && !element.kind.toLowerCase().includes(query)) continue;
            if (!byKind.has(element.kind)) byKind.set(element.kind, []);
            byKind.get(element.kind)!.push(element);
        }
        return [...byKind.entries()]
            .map(([kind, elements]) => ({
                kind,
                elements: elements.sort((a, b) => a.name.localeCompare(b.name)),
            }))
            .sort((a, b) => a.kind.localeCompare(b.kind));
    }, [model, elementIds, search]);

    /** Existing model elements of eligible kinds not yet placed on this diagram. */
    const existingCandidates = useMemo(() => {
        if (!model || !activeDiagramId || shapes.length === 0) return [];
        const allowedKinds = new Set(shapes.map(s => s.name));
        const shown = new Set(elementIds);
        const query = search.trim().toLowerCase();
        return Object.values(model.elements)
            .filter(el =>
                !el.isDefinition
                && el.provenance?.declaration.origin !== 'dependency'
                && !shown.has(el.id)
                && allowedKinds.has(el.kind)
                && (!query || el.name.toLowerCase().includes(query) || el.kind.toLowerCase().includes(query)),
            )
            .sort((a, b) => a.name.localeCompare(b.name));
    }, [model, activeDiagramId, shapes, elementIds, search]);

    const toggleKind = (kind: string) => setCollapsedKinds(previous => {
        const next = new Set(previous);
        if (next.has(kind)) next.delete(kind); else next.add(kind);
        return next;
    });

    // Reopen is provided by the canvas-edge icon; keep this panel out of the
    // layout altogether when hidden so the drawing surface gets the width back.
    if (collapsed) return null;

    return (
        <div className="flex flex-col overflow-hidden" style={{ width: 240, borderRight: '1px solid #E5E5E0', background: '#FAFAF8', flexShrink: 0 }}>
            <div className="flex items-center justify-between px-3 py-2" style={{ background: '#F0F0ED', borderBottom: '1px solid #E5E5E0', flexShrink: 0 }}>
                <span style={{ fontSize: FONT.xs, fontWeight: 600, color: '#374151' }}>Diagram Elements</span>
                <button onClick={onToggleCollapse} title="Hide Diagram Elements" aria-label="Hide Diagram Elements"
                    style={{ width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#FFFFFF', border: '1px solid #E5E5E0', borderRadius: 5, cursor: 'pointer', color: '#6B7280', fontSize: 20, lineHeight: 1 }}>×</button>
            </div>

            <div className="px-2 pt-2 pb-1" style={{ flexShrink: 0 }}>
                <input value={search} onChange={event => setSearch(event.target.value)}
                    placeholder="Search elements…" className="w-full px-2 py-1 rounded focus:outline-none"
                    style={{ fontSize: FONT.xs, background: '#F0F0ED', border: '1px solid #E5E5E0', color: '#374151' }} />
            </div>

            <div className="flex-1 overflow-y-auto py-1">
                {shapes.length > 0 && (
                    <div style={{ borderBottom: '1px solid #E5E5E0', paddingBottom: 4, marginBottom: 4 }}>
                        <button
                            onClick={() => setShapesOpen(open => !open)}
                            className="w-full flex items-center gap-1.5 px-2 py-1"
                            style={{ background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left' }}
                        >
                            <span style={{ fontSize: 10, color: '#6B7280' }}>{shapesOpen ? '▼' : '▶'}</span>
                            <span style={{ fontSize: 10, color: '#374151', fontWeight: 700, letterSpacing: '0.04em' }}>
                                SHAPES
                            </span>
                            <span style={{ fontSize: 9, color: '#9CA3AF', marginLeft: 'auto' }}>{shapes.length}</span>
                        </button>
                        {shapesOpen && (
                            <>
                                <div className="px-3 pb-1" style={{ fontSize: 9, color: '#9CA3AF' }}>
                                    Drag onto the canvas to create
                                </div>
                                {shapes.map(shape => {
                                    const color = elementColors.kindColor(shape.name);
                                    return (
                                        <div
                                            key={shape.name}
                                            draggable
                                            onDragStart={event => {
                                                event.dataTransfer.setData(MEMO_KIND_MIME, JSON.stringify({
                                                    kind: shape.name,
                                                    layer: shape.layer,
                                                    construct: shape.construct,
                                                }));
                                                event.dataTransfer.effectAllowed = 'copy';
                                            }}
                                            title={`Drag to create a ${shape.label} (${shape.construct})`}
                                            className="flex items-center gap-2 px-3 py-1.5"
                                            style={{ cursor: 'grab', fontSize: FONT.xs, color: '#374151' }}
                                        >
                                            {/* The glyph previews the notation: a port is a small
                                                square on a boundary, a part a filled card. */}
                                            <span style={{
                                                width: 12, height: 12, flexShrink: 0,
                                                borderRadius: shape.construct === 'port' ? 2 : 3,
                                                border: `2px solid ${color}`,
                                                background: shape.construct === 'port' ? '#FFFFFF' : `${color}22`,
                                            }} />
                                            <span className="truncate flex-1">{shape.label}</span>
                                        </div>
                                    );
                                })}
                            </>
                        )}
                    </div>
                )}
                {existingCandidates.length > 0 && activeDiagramId && (
                    <div style={{ borderBottom: '1px solid #E5E5E0', paddingBottom: 4, marginBottom: 4 }}>
                        <button
                            onClick={() => setExistingOpen(open => !open)}
                            className="w-full flex items-center gap-1.5 px-2 py-1"
                            style={{ background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left' }}
                        >
                            <span style={{ fontSize: 10, color: '#6B7280' }}>{existingOpen ? '▼' : '▶'}</span>
                            <span style={{ fontSize: 10, color: '#374151', fontWeight: 700, letterSpacing: '0.04em' }}>
                                ADD FROM MODEL
                            </span>
                            <span style={{ fontSize: 9, color: '#9CA3AF', marginLeft: 'auto' }}>{existingCandidates.length}</span>
                        </button>
                        {existingOpen && (
                            <div className="max-h-40 overflow-y-auto">
                                {existingCandidates.slice(0, 40).map(el => (
                                    <div
                                        key={el.id}
                                        className="flex items-center gap-1.5 px-3 py-1 hover:bg-gray-100"
                                        style={{ fontSize: FONT.xs, color: '#374151' }}
                                    >
                                        <span className="truncate flex-1" title={`${el.name} (${el.kind})`}>{el.name}</span>
                                        <button
                                            type="button"
                                            title={`Place ${el.name} on this diagram`}
                                            onClick={() => addElementToDiagram(activeDiagramId, el.id)}
                                            className="px-1.5 py-0.5 rounded border border-gray-300 bg-white text-[10px] font-semibold text-emerald-700 hover:bg-emerald-50"
                                        >
                                            + Place
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}
                {groups.map(group => {
                    const isCollapsed = collapsedKinds.has(group.kind);
                    const color = elementColors.elementColor(group.elements[0]);
                    return (
                        <div key={group.kind}>
                            <button onClick={() => toggleKind(group.kind)} className="w-full flex items-center gap-1.5 px-2 py-1"
                                style={{ background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left' }}>
                                <span style={{ fontSize: 10, color }}>{isCollapsed ? '▶' : '▼'}</span>
                                <span className="truncate" style={{ fontSize: 10, color, fontWeight: 700 }}>{ontologyLabel(useModelStore.getState().model?.registries, group.kind)}</span>
                                <span style={{ fontSize: 9, color: '#9CA3AF', marginLeft: 'auto' }}>{group.elements.length}</span>
                            </button>
                            {!isCollapsed && group.elements.map(element => {
                                const selected = selectedElementId === element.id;
                                return (
                                    <button key={element.id} onClick={() => inspectElement(element.id)}
                                        className="w-full flex items-center gap-2 px-3 py-1.5 text-left"
                                        style={{
                                            border: 'none', cursor: 'pointer', fontSize: FONT.xs,
                                            background: selected ? '#DDF7EF' : 'transparent',
                                            color: selected ? '#116149' : '#374151',
                                            fontWeight: selected ? 600 : 400,
                                        }} title={`Highlight ${element.name} in diagram`}>
                                        <span style={{ width: 8, height: 8, borderRadius: 2, background: color, flexShrink: 0 }} />
                                        <span className="truncate flex-1">{element.name}</span>
                                    </button>
                                );
                            })}
                        </div>
                    );
                })}
                {groups.length === 0 && (
                    <div className="p-3 text-center" style={{ color: '#9CA3AF', fontSize: FONT.xs }}>
                        {search ? 'No matching elements' : 'No elements in this diagram'}
                    </div>
                )}
            </div>
        </div>
    );
}
