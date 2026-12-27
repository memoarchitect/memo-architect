// ─── Element Detail View ─────────────────────────────────────────────────────
//
// The full-page element profile. The properties side panel is the same profile
// at panel density — both are assembled from components/element-profile, so a
// change to how a value is edited, or to how relationships are authored, lands
// on both surfaces at once.
//
// Three things this page used to get wrong:
//   • Editable and derived values rendered identically as plain text, so the
//     only way to find out what could be changed was to click and watch.
//   • Relationships were read-only here and the section disappeared entirely
//     when an element had none — precisely when you want to add one.
//   • Everything stacked in one narrow column of same-weight sections, so the
//     name, the violations, and the source path all competed equally.
// ─────────────────────────────────────────────────────────────────────────────

import { ElementSaveNote } from '../components/ElementSaveNote';
import { FavoriteToggle } from '../components/FavoriteToggle';
import { useMemo, useState } from 'react';
import { MarkdownDescription } from '../components/MarkdownDescription';
import { DecompositionTree, buildElementDecomposition } from '../components/ui/DecompositionTree';
import { useModelStore, getRelationshipsForElement } from '../store/model-store';

import { FONT, COLOR } from '../styles/tokens';
import { elementRef } from '../lib/trace-labels';
import {
    EditabilityLegend, EditableValue, ProfileField, ProfileSection, ReadOnlyValue,
} from '../components/element-profile/ProfileValue';
import { ElementRelationships } from '../components/element-profile/ElementRelationships';
import { AnnotationPanel } from '../components/UnifiedPropertiesPanel';
import { ElementUsage } from '../components/element-profile/ElementUsage';
import { fieldEditability } from '../components/element-profile/editability';
import type { MemoElement, MemoModelDTO, MemoRelationship } from '@engine/browser';
import { ontologyLabel } from '../lib/ontology-labels';
import * as elementColors from '../lib/element-colors';
import { ElementAttributes } from './ElementAttributes';
import { ElementSource } from './ElementSource';
import { useSearchParams } from 'react-router-dom';
import { pageOf, useOpenLevel } from './WorkReader';
import { LEVEL_NAMES } from '../view-routes';

const DENSITY = 'page' as const;

/** The tabs of an element's page, the same for every kind. */
const ELEMENT_TABS = [
    { id: 'description', label: 'Description' },
    { id: 'properties', label: 'Properties' },
    { id: 'relations', label: 'Relations' },
    { id: 'violations', label: 'Violations' },
    { id: 'views', label: 'Views' },
    { id: 'sysml', label: 'SysML' },
] as const;
type ElementTab = typeof ELEMENT_TABS[number]['id'];

// ─── Scenario kinds ───────────────────────────────────────────────────────────
// A use case says in prose what someone wants to achieve; its ordered steps belong to a workflow, so it is described, not drawn as a flow.
const SCENARIO_KINDS = new Set(['Scenario', 'UserActivity']);

interface ScenarioStep { index: number; text: string; }

function parseSteps(doc: string): ScenarioStep[] {
    if (!doc) return [];
    return doc.split('\n')
        .filter(l => l.trim())
        .map((line, i) => {
            const match = line.match(/^\d+\.\s*(.*)/);
            return { index: i, text: match ? match[1].trim() : line.trim() };
        });
}

// ─── Scenario Flowchart ───────────────────────────────────────────────────────

function ScenarioFlowchart({ element, layerColor, onSave }: {
    element: MemoElement;
    layerColor: string;
    onSave: (doc: string) => void;
}) {
    const steps = useMemo(() => parseSteps(element.doc || ''), [element.doc]);
    const [editing, setEditing] = useState(false);

    if (editing || steps.length === 0) {
        return (
            <div>
                <p style={{ fontSize: FONT.xs, color: COLOR.faint, marginBottom: 6, marginTop: 0 }}>
                    One step per line, numbered: <code>1. User does something</code>
                </p>
                <EditableValue
                    value={element.doc || ''}
                    onSave={next => { onSave(next); setEditing(false); }}
                    density={DENSITY}
                    multiline
                    placeholder="Click to add scenario steps…"
                />
            </div>
        );
    }

    return (
        <div style={{ position: 'relative' }}>
            <button
                onClick={() => setEditing(true)}
                style={{
                    position: 'absolute', top: 0, right: 0, fontSize: FONT.xs, color: COLOR.muted,
                    padding: '2px 9px', border: `1px solid ${COLOR.border}`, borderRadius: '6px',
                    background: COLOR.surface, cursor: 'pointer',
                }}
                onMouseEnter={e => { e.currentTarget.style.borderColor = COLOR.accent; }}
                onMouseLeave={e => { e.currentTarget.style.borderColor = COLOR.border; }}
            >
                ✎ Edit steps
            </button>

            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 4 }}>
                <div style={{
                    padding: '6px 20px', borderRadius: '999px', fontSize: FONT.xs, fontWeight: 700,
                    background: elementColors.inkColor(layerColor), color: '#fff', letterSpacing: '0.06em',
                }}>
                    Start
                </div>

                {steps.map((step, idx) => (
                    <div key={idx} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%' }}>
                        <Connector color={layerColor} />
                        <div style={{
                            width: '100%', maxWidth: '560px',
                            display: 'flex', alignItems: 'flex-start', gap: '12px',
                            background: COLOR.surface, border: `1px solid ${layerColor}30`,
                            borderRadius: '8px', padding: '10px 14px',
                            boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
                        }}>
                            <span style={{
                                flexShrink: 0, width: '24px', height: '24px', borderRadius: '50%',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                background: layerColor + '18', color: elementColors.inkColor(layerColor), fontSize: FONT.xs, fontWeight: 700,
                            }}>
                                {idx + 1}
                            </span>
                            <span style={{ fontSize: FONT.sm, color: COLOR.primary, lineHeight: 1.5, paddingTop: '3px' }}>
                                {step.text}
                            </span>
                        </div>
                    </div>
                ))}

                <Connector color={layerColor} />
                <div style={{
                    padding: '6px 20px', borderRadius: '999px', fontSize: FONT.xs, fontWeight: 700,
                    background: layerColor + '20', color: elementColors.inkColor(layerColor), letterSpacing: '0.06em',
                    border: `1px solid ${layerColor}40`,
                }}>
                    End
                </div>
            </div>
        </div>
    );
}

function Connector({ color }: { color: string }) {
    return (
        <div style={{ width: '2px', height: '20px', background: color + '50', position: 'relative' }}>
            <div style={{
                position: 'absolute', bottom: -5, left: '50%', transform: 'translateX(-50%)',
                width: 0, height: 0, borderLeft: '5px solid transparent',
                borderRight: '5px solid transparent', borderTop: `6px solid ${color}80`,
            }} />
        </div>
    );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export function ElementDetailView({ elementId: requestedElementId }: { elementId?: string } = {}) {
    const activeView = useModelStore(s => s.activeView);
    const model = useModelStore(s => s.model);
    const validation = useModelStore(s => s.validation);
    const updateElementField = useModelStore(s => s.updateElementField);
    const applyEdit = useModelStore(s => s.applyEdit);

    // Scenario and other focused workbenches can host this same canonical
    // profile without changing the application's primary navigation context.
    const elementId = requestedElementId ?? (activeView.type === 'element-detail' ? activeView.elementId : null);
    const element = elementId && model ? model.elements[elementId] : null;

    const relationships = useMemo(() => {
        if (!model || !elementId) return { incoming: [] as MemoRelationship[], outgoing: [] as MemoRelationship[] };
        const all = getRelationshipsForElement(model, elementId);
        return {
            incoming: all.filter(r => r.targetId === elementId),
            outgoing: all.filter(r => r.sourceId === elementId),
        };
    }, [model, elementId]);

    const violations = useMemo(() => {
        if (!validation || !elementId) return [];
        return validation.violations.filter(v => v.elementId === elementId);
    }, [validation, elementId]);

    // The tab rides in the address (`?tab=relations`), so a tab can be linked to and Back returns to it.
    const openLevel = useOpenLevel();
    const page = useMemo(() => element && model ? pageOf(model, element) : undefined, [element, model]);
    const [params, setParams] = useSearchParams();
    const rawTab = params.get('tab');
    const normalizedTab = rawTab === 'attributes' ? 'properties' : rawTab;
    const tab = (ELEMENT_TABS.find(entry => entry.id === normalizedTab)?.id ?? 'description') as ElementTab;
    const chooseTab = (id: ElementTab) => setParams(current => {
        const next = new URLSearchParams(current);
        if (id === 'description') next.delete('tab'); else next.set('tab', id);
        return next;
    }, { replace: true });
    const diagrams = useMemo(() => model?.diagrams ?? [], [model?.diagrams]);
    // A view opens in the editor; the app pushes its address, so Back returns here.
    const openDiagram = (diagramId: string) => {
        useModelStore.getState().selectDiagram(diagramId);
        useModelStore.getState().setActiveView({ type: 'diagram', diagramId });
    };
    const views = useMemo(() => elementId ? diagrams.filter(diagram => diagram.elementIds?.includes(elementId)) : [], [diagrams, elementId]);

    if (!element || !elementId) {
        return (
            <div className="flex-1 flex items-center justify-center" style={{ background: COLOR.surfaceAlt }}>
                <div className="text-center" style={{ color: COLOR.faint, marginTop: '-48px' }}>
                    <div style={{ position: 'relative', width: '280px', maxWidth: '60vw', margin: '0 auto -32px' }}>
                        <img
                            src="/logo.png"
                            alt="MEMO"
                            style={{ width: '100%', display: 'block', opacity: 0.5, mixBlendMode: 'multiply' }}
                        />
                        <span style={{ position: 'absolute', left: '59%', top: '60%', color: '#8B949E', fontSize: '19px', fontWeight: 600, letterSpacing: '0.02em', whiteSpace: 'nowrap' }}>
                            Architect
                        </span>
                    </div>
                    <p style={{ fontSize: FONT.md, margin: 0 }}>Select an element to view details</p>
                </div>
            </div>
        );
    }

    const layerColor = elementColors.elementColor(element);
    const declaration = element.provenance?.declaration;
    const writable = declaration?.writable !== false;
    const kindDefinition = model?.registries?.kinds.find(kind => kind.name === element.kind);
    const groupLabel = kindDefinition?.namespace?.[1] ?? kindDefinition?.namespace?.[0];

    // Editing commits straight through, exactly as the side panel does — the
    // two surfaces must not disagree about when a change is saved.
    const saveField = (field: 'doc', next: string) => {
        updateElementField(elementId, field, next);
        applyEdit(elementId);
    };
    const isScenario = SCENARIO_KINDS.has(element.kind);
    const relationCount = relationships.incoming.length + relationships.outgoing.length;

    return (
        <div className="flex-1 overflow-y-auto" style={{ background: '#EEF4F7' }}>
            <div style={{ maxWidth: '1040px', margin: '0 auto', padding: '20px 28px 48px' }}>

                {/* ── Header ── */}
                <header style={{
                    background: COLOR.surface,
                    border: '1px solid rgba(60,60,67,0.12)',
                    borderLeft: `4px solid ${layerColor}`,
                    borderRadius: '16px',
                    padding: '14px 18px',
                    marginBottom: 16,
                    boxShadow: '0 1px 3px rgba(15,23,42,0.05)',
                }}>
                    <div className="flex items-center gap-2 flex-wrap" style={{ marginBottom: 8 }}>
                        <span
                            className="px-2 py-0.5 rounded-md font-semibold"
                            style={{ background: layerColor + '18', color: elementColors.inkColor(layerColor), fontSize: FONT.xs }}
                        >
                            {ontologyLabel(useModelStore.getState().model?.registries, element.kind)}
                        </span>
                        <span
                            className="px-2 py-0.5 rounded-md"
                            style={{ background: COLOR.surfaceAlt, color: COLOR.muted, fontSize: FONT.xs }}
                        >
                            {element.layer}
                        </span>
                        {groupLabel && (
                            <span style={{ color: COLOR.faint, fontSize: FONT.xs }}>
                                {groupLabel}
                            </span>
                        )}
                        {elementRef(element) && (
                            <span style={{
                                marginLeft: 'auto', color: COLOR.faint, fontSize: FONT.xs,
                                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                            }}>
                                {elementRef(element)}
                            </span>
                        )}
                    </div>

                    <h1 style={{ fontSize: '24px', fontWeight: 700, color: COLOR.primary, lineHeight: 1.2, margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                        {element.name}
                        <FavoriteToggle favorite={{ type: 'element', ref: element.id }} size={18} />
                    </h1>
                    {page && <button type="button" onClick={() => openLevel(page[0], { ...page[1] })}
                        style={{ marginTop: 6, padding: 0, border: 0, background: 'none', color: COLOR.primary, fontSize: FONT.sm, textDecoration: 'underline', cursor: 'pointer' }}>Open in {LEVEL_NAMES[page[0]]}</button>}

                    <div style={{ marginTop: 9, paddingTop: 8, borderTop: `1px solid ${COLOR.borderLight}` }}>
                        <EditabilityLegend density={DENSITY} />
                    </div>
                </header>

                {/* ── Tabs: the same three for every kind, read from the ontology (mockup tab 3) ── */}
                <nav role="tablist" aria-label="Element" style={{ display: 'flex', gap: 4, marginBottom: 12, borderBottom: `1px solid ${COLOR.border}` }}>
                    {ELEMENT_TABS.map(entry => <button key={entry.id} type="button" role="tab" aria-selected={tab === entry.id} onClick={() => chooseTab(entry.id)}
                        style={{ padding: '7px 14px', border: 0, borderBottom: tab === entry.id ? `2px solid ${COLOR.primary}` : '2px solid transparent', background: 'none',
                            color: tab === entry.id ? COLOR.primary : COLOR.muted, fontWeight: tab === entry.id ? 600 : 400, fontSize: FONT.sm, cursor: 'pointer' }}>
                        {entry.label}{entry.id === 'relations' && relationCount ? ` ${relationCount}` : ''}{entry.id === 'views' && views.length ? ` ${views.length}` : ''}
                        {entry.id === 'violations' && violations.length > 0 && <span style={{
                            marginLeft: 6, padding: '0 7px', borderRadius: 999, fontSize: 11, fontWeight: 650, color: '#fff',
                            background: violations.some(v => v.severity === 'error') ? '#DC2626' : '#D97706',
                        }}>{violations.length}</span>}</button>)}
                </nav>

                {tab === 'description' && <>
                    {/* ── Short description (when present) ── */}
                    {(() => {
                        const shortDesc = String(element.attributes?.shortDescription ?? element.attributes?.summary ?? '').trim();
                        if (!shortDesc) return null;
                        return (
                            <ProfileSection title="Short description" density={DENSITY} collapsible={false}>
                                <p style={{ margin: 0, fontSize: FONT.sm, lineHeight: 1.55, color: COLOR.secondary }}>{shortDesc}</p>
                            </ProfileSection>
                        );
                    })()}

                    {/* ── Description / Flow ── */}
                    <ProfileSection
                        title={isScenario ? 'Flow' : 'Description'}
                        density={DENSITY}
                        collapsible={false}
                    >
                        {isScenario && writable ? (
                            <ScenarioFlowchart
                                element={element}
                                layerColor={layerColor}
                                onSave={next => saveField('doc', next)}
                            />
                        ) : (
                            // Prose is native `doc`. `attributes.description` is the pre-migration spelling
                            // and is read, never written back: the MEMO bases no longer declare the attribute,
                            // so saving one would not compile.
                            <MarkdownDescription
                                value={element.doc || element.attributes.description || ''}
                                writable={writable}
                                onSave={next => saveField('doc', next)}
                            />
                        )}
                    </ProfileSection>

                    {/* ── Rationale (when applicable) ── */}
                    {(() => {
                        const rationale = String(
                            element.attributes?.rationale
                            ?? element.attributes?.rationaleText
                            ?? element.attributes?.assumptionSummary
                            ?? '',
                        ).trim();
                        const rationaleApplicable = Boolean(rationale)
                            || /(Requirement|Need|Risk|Control|Decision|Mitigation|Assumption|Hazard)/i.test(element.kind);
                        if (!rationaleApplicable) return null;
                        return (
                            <ProfileSection title="Rationale" density={DENSITY} collapsible={false}>
                                {rationale ? (
                                    <p style={{ margin: 0, fontSize: FONT.sm, lineHeight: 1.6, color: COLOR.secondary, whiteSpace: 'pre-line' }}>{rationale}</p>
                                ) : (
                                    <p style={{ margin: 0, fontSize: FONT.sm, color: COLOR.faint, fontStyle: 'italic' }}>No rationale recorded.</p>
                                )}
                            </ProfileSection>
                        );
                    })()}

                    {(() => {
                        const parentId = element.parentAction ?? element.owner;
                        const parentEl = parentId && model ? model.elements[parentId] : undefined;
                        const parentNode = parentEl && parentEl.construct !== 'package' ? { id: parentEl.id, label: parentEl.name } : null;
                        const branches = buildElementDecomposition(model, element.id);
                        if (!parentNode && branches.length === 0) return null;
                        return (
                            <ProfileSection title="Breakdown" count={branches.length || undefined} density={DENSITY} collapsible={false}>
                                <DecompositionTree
                                    parent={parentNode}
                                    rootLabel={element.name}
                                    branches={branches}
                                    onSelect={id => useModelStore.getState().selectElement(id)}
                                />
                            </ProfileSection>
                        );
                    })()}

                    {(() => {
                        const isFunction = element.construct === 'action' || /Function$/i.test(element.kind);
                        if (!isFunction || !model) return null;
                        const allocatedEdges = relationships.outgoing.filter(edge => edge.type.toLowerCase() === 'allocatedto' && model.elements[edge.targetId]);
                        const allocatedIds = new Set(allocatedEdges.map(edge => edge.targetId));
                        const allocatableKinds = new Set(['System', 'SystemOfSystems', 'LogicalComponent', 'HardwareComponent', 'HardwareSubsystem', 'SoftwareComponent', 'SoftwareSubsystem', 'PhysicalElement', 'SoftwareElement', 'Subsystem']);
                        const candidates = Object.values(model.elements)
                            .filter(el => !el.isDefinition && !allocatedIds.has(el.id) && (allocatableKinds.has(el.kind) || /(System|Subsystem|Component|Module|Assembly|Unit)$/i.test(el.kind)))
                            .sort((a, b) => a.name.localeCompare(b.name));
                        return (
                            <FunctionAllocationSection
                                element={element}
                                model={model}
                                allocatedEdges={allocatedEdges}
                                candidates={candidates}
                                writable={writable}
                                onOpenElement={id => {
                                    const target = model.elements[id];
                                    if (target) {
                                        useModelStore.getState().selectElement(id);
                                        useModelStore.getState().setActiveView({ type: 'element-detail', elementId: id });
                                    }
                                }}
                            />
                        );
                    })()}

                    {/* Comments, rationales, and notes are model content, so the
                        full element profile must offer the same authoring surface
                        as the diagram-side Properties panel. */}
                    <div style={{ marginBottom: 16 }}>
                        <AnnotationPanel subject={element} flush />
                    </div>
                </>}

                {tab === 'properties' && (
                    <ProfileSection title="Properties" density={DENSITY} collapsible={false}>
                        <ElementAttributes element={element} model={model!} writable={writable} violations={violations} />
                    </ProfileSection>
                )}

                {tab === 'relations' && <>
                    {/* The same block as the Properties panel: links by the type of item at the other end. */}
                    <ElementRelationships element={element} outgoing={relationships.outgoing} incoming={relationships.incoming} density={DENSITY} />
                    <ElementUsage element={element} />
                </>}

                {tab === 'violations' && <ProfileSection title="Violations" count={violations.length} density={DENSITY} collapsible={false}>
                    <ElementViolations violations={violations} onOpenRelations={() => chooseTab('relations')} />
                </ProfileSection>}

                {tab === 'views' && <ProfileSection title="Views that show it" density={DENSITY} collapsible={false}>
                    {views.length ? <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{views.map(view => <li key={view.id} style={{ padding: '5px 0' }}>
                        <button type="button" onClick={() => openDiagram(view.id)} style={{ border: 0, background: 'none', padding: 0, color: '#0E7490', cursor: 'pointer', fontSize: FONT.sm }}>{view.name}</button>
                    </li>)}</ul> : <p style={{ color: COLOR.faint, fontSize: FONT.sm, margin: 0 }}>No view shows it yet.</p>}
                </ProfileSection>}

                {tab === 'sysml' && <>
                <ProfileSection title="SysML" density={DENSITY} collapsible={false}>
                    <ElementSource element={element} revision={model?.sourceHashes?.[element.file]} />
                </ProfileSection>
                {/* ── Origin ── */}
                <ProfileSection title="Origin" density={DENSITY} collapsible={false}>
                    <div style={{ maxWidth: 720 }}>
                        <ProfileField label="SysML source file" editability={fieldEditability('file')} density={DENSITY}>
                            <ReadOnlyValue
                                value={element.file ?? '—'}
                                editability={fieldEditability('file')}
                                density={DENSITY}
                                mono
                            />
                        </ProfileField>
                        {declaration && <>
                            <ProfileField label="Origin" editability={fieldEditability('origin')} density={DENSITY}>
                                <ReadOnlyValue value={declaration.origin} editability={fieldEditability('origin')} density={DENSITY} />
                            </ProfileField>
                            <ProfileField label="Package" editability={fieldEditability('package')} density={DENSITY}>
                                <ReadOnlyValue value={`${declaration.packageName}${declaration.packageVersion ? ` v${declaration.packageVersion}` : ''}`} editability={fieldEditability('package')} density={DENSITY} />
                            </ProfileField>
                            <ProfileField label="Access" editability={fieldEditability('access')} density={DENSITY}>
                                <ReadOnlyValue value={declaration.writable ? 'Editable model content' : 'Read-only reusable content'} editability={fieldEditability('access')} density={DENSITY} />
                            </ProfileField>
                        </>}
                    </div>
                </ProfileSection>
                </>}
            </div>
            <ElementSaveNote elementId={elementId} />
        </div>
    );
}

const SEVERITY_LOOK = {
    error: { mark: '✖', color: '#DC2626', tint: '#FEF2F2', edge: '#FEE2E2', label: 'Error' },
    warning: { mark: '▲', color: '#D97706', tint: '#FFFBEB', edge: '#FDE68A', label: 'Warning' },
    info: { mark: '●', color: '#2563EB', tint: '#EFF6FF', edge: '#DBEAFE', label: 'Info' },
} as const;

/** The rules this element breaks, worst first: each with its rule id, what it asks, and where to fix it. */
function FunctionAllocationSection({ element, model, allocatedEdges, candidates, writable, onOpenElement }: {
    element: MemoElement;
    model: MemoModelDTO;
    allocatedEdges: MemoRelationship[];
    candidates: MemoElement[];
    writable: boolean;
    onOpenElement: (id: string) => void;
}) {
    const [targetId, setTargetId] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleAllocate = async () => {
        if (!targetId || busy) return;
        setBusy(true);
        setError(null);
        try {
            const res = await useModelStore.getState().createRelationship({
                type: 'allocatedTo',
                sourceId: element.id,
                targetId,
                direction: 'outgoing',
                selectedElementId: element.id,
            });
            if (!res.success) setError(res.error ?? 'Could not allocate function.');
            else setTargetId('');
        } finally {
            setBusy(false);
        }
    };

    const handleRemove = async (edgeId: string) => {
        if (busy) return;
        setBusy(true);
        setError(null);
        try {
            const res = await useModelStore.getState().deleteRelationship(edgeId);
            if (!res.success) setError(res.error ?? 'Could not remove allocation.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <ProfileSection title="Allocated to system component" count={allocatedEdges.length || undefined} density={DENSITY} collapsible={false}>
            {allocatedEdges.length > 0 ? (
                <ul style={{ listStyle: 'none', margin: '0 0 12px', padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {allocatedEdges.map(edge => {
                        const target = model.elements[edge.targetId];
                        return (
                            <li key={edge.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '6px 10px', borderRadius: 8, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                                <button type="button" onClick={() => onOpenElement(edge.targetId)} style={{ border: 0, background: 'none', padding: 0, color: '#0E7490', fontWeight: 600, cursor: 'pointer', fontSize: FONT.sm, textAlign: 'left' }}>
                                    {target?.name ?? edge.targetId}
                                    {target?.kind && <span style={{ marginLeft: 8, fontWeight: 400, color: COLOR.muted, fontSize: FONT.xs }}>{target.kind}</span>}
                                </button>
                                {writable && (
                                    <button type="button" disabled={busy} onClick={() => void handleRemove(edge.id)} style={{ border: 0, background: 'none', color: '#B42318', cursor: 'pointer', fontSize: FONT.xs }}>
                                        Remove
                                    </button>
                                )}
                            </li>
                        );
                    })}
                </ul>
            ) : (
                <p style={{ margin: '0 0 10px', fontSize: FONT.sm, color: COLOR.muted }}>Not allocated to a system or component yet.</p>
            )}
            {writable && candidates.length > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <select
                        aria-label="Allocate to system or component"
                        value={targetId}
                        onChange={e => setTargetId(e.target.value)}
                        style={{ flex: '1 1 220px', maxWidth: 360, height: 34, padding: '0 10px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', fontSize: FONT.sm }}
                    >
                        <option value="">Choose system or component…</option>
                        {candidates.map(c => (
                            <option key={c.id} value={c.id}>{c.name} ({c.kind})</option>
                        ))}
                    </select>
                    <button
                        type="button"
                        disabled={!targetId || busy}
                        onClick={() => void handleAllocate()}
                        style={{ height: 34, padding: '0 14px', borderRadius: 8, border: 'none', background: '#0b7a5f', color: '#fff', fontWeight: 600, fontSize: FONT.sm, cursor: !targetId || busy ? 'not-allowed' : 'pointer', opacity: !targetId || busy ? 0.55 : 1 }}
                    >
                        {busy ? 'Saving…' : 'Allocate'}
                    </button>
                </div>
            )}
            {error && <p role="alert" style={{ margin: '8px 0 0', color: '#B42318', fontSize: FONT.xs }}>{error}</p>}
        </ProfileSection>
    );
}

function ElementViolations({ violations, onOpenRelations }: {
    violations: readonly { ruleId: string; description: string; severity: 'error' | 'warning' | 'info'; relations?: string[]; attributes?: string[] }[];
    onOpenRelations: () => void;
}) {
    if (!violations.length) return <p style={{ color: COLOR.faint, fontSize: FONT.sm, margin: 0 }}>This element breaks no rule.</p>;
    const order = { error: 0, warning: 1, info: 2 };
    const sorted = [...violations].sort((a, b) => order[a.severity] - order[b.severity] || a.ruleId.localeCompare(b.ruleId, undefined, { numeric: true }));
    return (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {sorted.map((v, i) => {
                const look = SEVERITY_LOOK[v.severity] ?? SEVERITY_LOOK.info;
                return (
                    <li key={`${v.ruleId}-${i}`} style={{
                        display: 'flex', gap: 12, alignItems: 'flex-start', padding: '10px 14px', borderRadius: 10,
                        background: look.tint, border: `1px solid ${look.edge}`, boxShadow: `inset 3px 0 0 ${look.color}`,
                    }}>
                        <span aria-label={look.label} title={look.label} style={{ color: look.color, fontSize: 12, lineHeight: '20px', flexShrink: 0 }}>{look.mark}</span>
                        <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
                                <span className="font-mono" style={{ fontSize: 11, fontWeight: 600, color: look.color, background: '#fff', border: `1px solid ${look.edge}`, borderRadius: 5, padding: '0 6px' }}>{v.ruleId}</span>
                                <span style={{ fontSize: 11, fontWeight: 600, color: look.color, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{look.label}</span>
                            </div>
                            <div style={{ fontSize: FONT.sm, color: COLOR.secondary, lineHeight: 1.5 }}>{v.description}</div>
                            {(v.relations?.length || v.attributes?.length) ? (
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6, fontSize: FONT.xs, color: COLOR.muted }}>
                                    {v.relations?.length ? (
                                        <button type="button" onClick={onOpenRelations}
                                            style={{ border: `1px solid ${COLOR.border}`, background: COLOR.surface, borderRadius: 999, padding: '2px 10px', cursor: 'pointer', color: '#0F5FB8', fontSize: FONT.xs }}>
                                            Fix in Relations: {v.relations.join(', ')}
                                        </button>
                                    ) : null}
                                    {v.attributes?.length ? <span>Reads: {v.attributes.join(', ')}</span> : null}
                                </div>
                            ) : null}
                        </div>
                    </li>
                );
            })}
        </ul>
    );
}
