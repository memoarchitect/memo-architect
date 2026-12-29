// ─── Nested System Explorer (/nested-system-explorer) ────────────────────────
//
// Dedicated infinite-depth drill-down IBD explorer composed from Layer 2 widgets:
//   - System selector via `useSystemScopedElements({ scope: 'sos-and-system' })`
//   - Discipline filter (Logical, Hardware, Software; one at a time) via `structureTree`
//   - Left: nested hierarchy tree (`ExplorerTreeRow` + `ExplorerElementIdentity`)
//   - Center: breadcrumbs + `ModelDrillDownCanvas`
//   - Right: `TabbedInspector` backed by `ElementInspector`'s `describe`, `ElementAttributes`, and `ElementRelationships`
// ─────────────────────────────────────────────────────────────────────────────

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { kindAttributes, relationshipsOfType, type MemoElement, type MemoModelDTO } from '@engine/browser';
import { isStaticViewer } from '../config/feature-flags';
import { useSystemScopedElements } from '../hooks/useSystemScopedElements';
import { getRelationshipsForElement, useModelStore } from '../store/model-store';
import { PageEmpty, PageFrame } from '../components/ui/PageFrame';
import { SearchField, Segmented } from '../components/ui/Controls';
import { SystemSelect } from '../components/ui/SystemSelect';
import { TabbedInspector } from '../components/ui-core';
import { ModelDrillDownCanvas } from '../components/widgets/ModelDrillDownCanvas';
import { describe } from '../components/widgets/ElementInspector';
import { ExplorerTreeRow } from '../components/ExplorerTreeRow';
import { ExplorerElementIdentity } from '../components/ExplorerElementIdentity';
import { ElementRelationships } from '../components/element-profile/ElementRelationships';
import { MarkdownDescription } from '../components/MarkdownDescription';
import { ElementAttributes } from './ElementAttributes';
import type { BreakdownBranch } from '../lib/breakdown';
import { elementColor } from '../lib/element-colors';
import { ontologyLabel } from '../lib/ontology-labels';
import { structureTree } from '../lib/structure-tree';
import { elementUrl } from '../router';
import { COLOR, FONT } from '../styles/tokens';

/** Ensures minimal registries without abstract supertypes still classify HW/SW kinds in `structureTree`. */
function withStructuralSupertypes(model: MemoModelDTO): MemoModelDTO {
    const kinds = model.registries?.kinds ?? [];
    const names = new Set(kinds.map(k => k.name));
    if (names.has('PhysicalElement') && names.has('SoftwareElement')) return model;
    const augmented = kinds.map(k => {
        if (k.superType || k.additionalSuperTypes?.length) return k;
        if (/^(Hardware|Physical)/i.test(k.name)) return { ...k, superType: 'PhysicalElement' };
        if (/^Software/i.test(k.name)) return { ...k, superType: 'SoftwareElement' };
        return k;
    });
    if (!names.has('PhysicalElement')) augmented.push({ name: 'PhysicalElement', label: 'Physical element', layer: 'hardware', construct: 'part' });
    if (!names.has('SoftwareElement')) augmented.push({ name: 'SoftwareElement', label: 'Software element', layer: 'software', construct: 'part' });
    return { ...model, registries: { ...model.registries, kinds: augmented, relationships: model.registries?.relationships ?? [] } };
}

export function NestedSystemExplorerPage() {
    const model = useModelStore(s => s.model);
    const writable = useModelStore(s => s.connected && !s.pinned) && !isStaticViewer();
    const validation = useModelStore(s => s.validation);
    const navigate = useNavigate();

    const systemScope = useSystemScopedElements({ scope: 'sos-and-system', defaultToMostPopulated: false });
    const [discipline, setDiscipline] = useState<BreakdownBranch>('logical');
    const [drillPath, setDrillPath] = useState<string[]>([]);
    const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
    const [treeSearch, setTreeSearch] = useState('');
    const [expandedTree, setExpandedTree] = useState<Set<string>>(() => new Set());
    const [focusMode, setFocusMode] = useState(false);

    useEffect(() => {
        if (!focusMode) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setFocusMode(false); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [focusMode]);

    const systemId = systemScope.systemId ?? '';

    const tree = useMemo(
        () => (model ? structureTree(withStructuralSupertypes(model), discipline) : null),
        [model, discipline],
    );

    /** The tops of the layer: the system in Logical, and what realizes it in Hardware and Software. */
    const tops = useMemo(() => (tree && systemId ? tree.topsOf(systemId) : []), [tree, systemId]);
    const activeRootId = tops.find(id => id === drillPath[0]) ?? tops[0] ?? '';

    const validDrillPath = useMemo(() => {
        if (!activeRootId || !model) return [];
        const clean = drillPath.filter(id => Boolean(model.elements[id]));
        return clean.length > 0 && clean[0] === activeRootId ? clean : [activeRootId];
    }, [drillPath, activeRootId, model]);

    const focusId = validDrillPath[validDrillPath.length - 1] ?? activeRootId;
    const focusElement = model && focusId ? model.elements[focusId] : undefined;
    const directChildren = useMemo(
        () => (tree && focusId ? tree.childrenOf(focusId) : []),
        [tree, focusId],
    );

    const realized = useMemo(
        () => (model ? relationshipsOfType(model, 'realizedBy').filter(link => link.targetId === focusId).flatMap(link => model.elements[link.sourceId]?.name ?? []) : []),
        [model, focusId],
    );

    const viewsByElement = useMemo(() => {
        const map = new Map<string, { id: string; name: string }[]>();
        for (const d of model?.diagrams ?? []) {
            for (const eid of d.elementIds ?? []) {
                const list = map.get(eid) ?? [];
                list.push({ id: d.id, name: d.name });
                map.set(eid, list);
            }
        }
        return map;
    }, [model]);

    const openFullProfile = useCallback((el: MemoElement) => {
        const store = useModelStore.getState();
        store.selectElement(el.id);
        store.setActiveMode('catalog');
        store.setActiveView({ type: 'element-detail', elementId: el.id });
        navigate(elementUrl(el));
    }, [navigate]);

    const inspectedEl = model ? ((selectedElementId && model.elements[selectedElementId]) || focusElement || null) : null;
    const related = useMemo(
        () => (model && inspectedEl ? getRelationshipsForElement(model, inspectedEl.id) : []),
        [model, inspectedEl],
    );
    const violations = useMemo(
        () => (inspectedEl ? validation?.violations.filter(v => v.elementId === inspectedEl.id) ?? [] : []),
        [validation, inspectedEl],
    );
    const propCount = useMemo(() => {
        if (!inspectedEl) return 0;
        const base = 2 + (inspectedEl.layer ? 1 : 0) + (inspectedEl.package ? 1 : 0) + (inspectedEl.file ? 1 : 0);
        const attrs = Object.entries(inspectedEl.attributes ?? {})
            .filter(([k, v]) => v !== undefined && v !== null && String(v).trim() !== '' && k !== 'description' && k !== 'providedId')
            .length;
        return base + attrs;
    }, [inspectedEl]);

    if (!model) return <p role="status" style={{ padding: 24 }}>Loading nested system explorer…</p>;

    const searchTerm = treeSearch.trim().toLowerCase();
    const toggleTreeExpand = (id: string) => {
        setExpandedTree(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id); else next.add(id);
            return next;
        });
    };

    const matchesSubtree = (id: string, seen = new Set<string>()): boolean => {
        if (seen.has(id) || !tree) return false;
        seen.add(id);
        const el = model.elements[id];
        if (el && `${el.shortId ?? ''} ${el.name} ${el.kind}`.toLowerCase().includes(searchTerm)) return true;
        return tree.childrenOf(id).some(kid => matchesSubtree(kid.id, seen));
    };

    /** `above` leads from the root to this row, so a click goes to the row's own place whatever was open before. */
    const renderTreeBranch = (elId: string, above: string[] = []): React.ReactNode => {
        if (above.includes(elId) || !tree) return null;
        const el = model.elements[elId];
        if (!el) return null;
        const trail = [...above, elId], depth = above.length;
        const kids = tree.childrenOf(elId);
        const matchesSelf = !searchTerm || `${el.shortId ?? ''} ${el.name} ${el.kind}`.toLowerCase().includes(searchTerm);
        const matchingKids = searchTerm ? kids.filter(k => matchesSubtree(k.id)) : kids;
        if (!matchesSelf && matchingKids.length === 0) return null;

        const isExpanded = depth === 0 || Boolean(searchTerm) || expandedTree.has(elId) || validDrillPath.includes(elId);
        const isFocused = focusId === elId;
        return (
            <div key={elId}>
                <ExplorerTreeRow
                    id={elId}
                    depth={depth}
                    hasChildren={kids.length > 0}
                    expanded={isExpanded}
                    selected={isFocused}
                    color={elementColor(el, model)}
                    count={kids.length > 0 ? kids.length : undefined}
                    label={<ExplorerElementIdentity element={el} selected={isFocused} />}
                    onToggle={kids.length > 0 ? () => toggleTreeExpand(elId) : undefined}
                    onClick={() => {
                        if (kids.length > 0) setDrillPath(trail);
                        setSelectedElementId(elId);
                    }}
                />
                {isExpanded && matchingKids.map(kid => renderTreeBranch(kid.id, trail))}
            </div>
        );
    };

    const inspectorDescription = (() => {
        if (!inspectedEl) return null;
        const { short, long, rationale } = describe(inspectedEl);
        const asksWhy = kindAttributes(model.registries?.kinds ?? [], inspectedEl.kind).some(({ attribute }) => attribute.name === 'rationale');
        const diagrams = viewsByElement.get(inspectedEl.id) ?? [];
        const showShort = Boolean(short && short.trim() !== (long ?? '').trim());
        return (
            <div className="mw-description" style={{ display: 'grid', gap: 12 }}>
                {showShort && <section aria-label="Short description"><h3>Short description</h3><p>{short}</p></section>}
                <section aria-label="Description">
                    {long ? <MarkdownDescription value={long} writable={false} onSave={() => undefined} /> : <p className="mw-none">No description yet.</p>}
                </section>
                {(rationale || asksWhy) && (
                    <section aria-label="Rationale">
                        <h3>Rationale</h3>
                        {rationale ? <p>{rationale}</p> : <p className="mw-none">No rationale recorded.</p>}
                    </section>
                )}
                {diagrams.length > 0 && (
                    <div style={{ paddingTop: 10, borderTop: `1px solid ${COLOR.borderLight}` }}>
                        <div style={{ fontSize: 11, fontWeight: 600, color: COLOR.muted, textTransform: 'uppercase', marginBottom: 6 }}>
                            Connected diagrams ({diagrams.length})
                        </div>
                        <div style={{ display: 'grid', gap: 4 }}>
                            {diagrams.map(v => (
                                <button
                                    key={v.id}
                                    type="button"
                                    onClick={() => {
                                        const store = useModelStore.getState();
                                        store.selectDiagram(v.id);
                                        store.setActiveView({ type: 'diagram', diagramId: v.id });
                                    }}
                                    style={{ border: 0, background: 'none', padding: '2px 0', textAlign: 'left', color: '#0F628B', cursor: 'pointer', fontSize: 12.5, fontWeight: 500 }}
                                >
                                    ↗ {v.name}
                                </button>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        );
    })();

    return (
        <div data-testid="nested-system-explorer-page" style={{ display: 'contents' }}>
            <PageFrame
                wide
                title="Nested System Explorer"
                tone={2}
                about="Infinitely drill down from top-level systems through their logical parts, or through the hardware or software that realizes them, with live internal connections and inline properties."
                tools={
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', width: '100%' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                            {systemScope.choices.length > 0 && (
                                <SystemSelect
                                    label="System"
                                    choices={systemScope.choices}
                                    value={systemId}
                                    onChange={next => {
                                        systemScope.setSystem(next);
                                        setDrillPath([next]);
                                        setSelectedElementId(next);
                                    }}
                                />
                            )}
                            <Segmented
                                label="Discipline"
                                options={[
                                    { value: 'logical' as BreakdownBranch, label: 'Logical' },
                                    { value: 'hardware' as BreakdownBranch, label: 'Hardware' },
                                    { value: 'software' as BreakdownBranch, label: 'Software' },
                                ]}
                                value={discipline}
                                onChange={next => {
                                    setDiscipline(next);
                                    setDrillPath([]);
                                    setSelectedElementId(null);
                                }}
                            />
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            {validDrillPath.length > 1 && (
                                <button
                                    type="button"
                                    className="ui-pill"
                                    onClick={() => setDrillPath(validDrillPath.slice(0, -1))}
                                >
                                    ↑ Level up
                                </button>
                            )}
                            <button
                                type="button"
                                className="ui-pill"
                                onClick={() => setFocusMode(v => !v)}
                                title="Hide side panels and drill into children by clicking them directly (Esc to exit)"
                                style={{
                                    background: focusMode ? '#0F766E' : undefined,
                                    color: focusMode ? '#FFFFFF' : undefined,
                                    borderColor: focusMode ? '#0F766E' : undefined,
                                }}
                            >
                                {focusMode ? '✕ Exit focus' : '⛶ Focus mode'}
                            </button>
                        </div>
                    </div>
                }
            >
                {!systemId ? (
                    <PageEmpty title="No systems found in this model yet." text="Add a System or SystemOfSystems definition to explore nested architecture." />
                ) : (
                    <div style={focusMode
                        ? { position: 'fixed', inset: 0, zIndex: 1000, background: '#F8FAFC', display: 'flex', flexDirection: 'column', padding: 12 }
                        : { display: 'grid', gridTemplateColumns: 'minmax(240px, 300px) minmax(0, 1fr) minmax(290px, 360px)', gap: 14, alignItems: 'stretch' }
                    }>
                        {/* Left: Nested hierarchy tree (hidden in Focus Mode) */}
                        {!focusMode && <aside
                            aria-label="System hierarchy"
                            style={{
                                border: `1px solid ${COLOR.border}`,
                                borderRadius: 12,
                                background: COLOR.surface,
                                height: '72vh',
                                display: 'flex',
                                flexDirection: 'column',
                                overflow: 'hidden',
                            }}
                        >
                            <div style={{ padding: '8px 10px', background: COLOR.surfaceAlt, borderBottom: `1px solid ${COLOR.border}` }}>
                                <SearchField value={treeSearch} onChange={setTreeSearch} placeholder="Filter nested parts…" />
                            </div>
                            <div style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', padding: '6px 6px' }}>
                                {tops.map(id => renderTreeBranch(id))}
                            </div>
                        </aside>}

                        {/* Center: Breadcrumb + Layer 2 ModelDrillDownCanvas */}
                        <section
                            aria-label="Nested IBD canvas"
                            style={{
                                border: `1px solid ${COLOR.border}`,
                                borderRadius: 12,
                                background: '#F8FAFC',
                                height: focusMode ? '100%' : '72vh',
                                flex: focusMode ? 1 : undefined,
                                display: 'flex',
                                flexDirection: 'column',
                                overflow: 'hidden',
                            }}
                        >
                            <div
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: 8,
                                    flexWrap: 'wrap',
                                    padding: '8px 12px',
                                    background: COLOR.surface,
                                    borderBottom: `1px solid ${COLOR.border}`,
                                    fontSize: 12.5,
                                }}
                            >
                            <nav
                                aria-label="Drill-down breadcrumb"
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 6,
                                    flexWrap: 'wrap',
                                }}
                            >
                                {validDrillPath.map((id, idx) => {
                                    const el = model.elements[id];
                                    const isLast = idx === validDrillPath.length - 1;
                                    const color = el ? elementColor(el, model) : COLOR.muted;
                                    return (
                                        <span key={id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                            {idx > 0 && <span style={{ color: COLOR.faint }}>›</span>}
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setDrillPath(validDrillPath.slice(0, idx + 1));
                                                    setSelectedElementId(id);
                                                }}
                                                style={{
                                                    display: 'inline-flex', alignItems: 'center', gap: 5,
                                                    border: 0, background: isLast ? `${color}15` : 'transparent',
                                                    borderRadius: 6, padding: '2px 7px', cursor: 'pointer',
                                                    fontWeight: isLast ? 700 : 500,
                                                    color: isLast ? COLOR.primary : '#0F628B',
                                                }}
                                            >
                                                <span style={{ width: 7, height: 7, borderRadius: 999, background: color }} />
                                                {el?.name ?? id}
                                            </button>
                                        </span>
                                    );
                                })}
                                <span style={{ marginLeft: 'auto', fontSize: 11.5, color: COLOR.muted }}>
                                    {directChildren.length} part{directChildren.length === 1 ? '' : 's'}
                                </span>
                                {discipline !== 'logical' && realized.length > 0 && <span style={{ fontSize: 11.5, color: COLOR.muted }}>Realizes {realized.join(', ')}</span>}
                            </nav>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 11.5, color: COLOR.muted }}>
                                {focusMode && validDrillPath.length > 1 && (
                                    <button
                                        type="button"
                                        className="ui-pill"
                                        onClick={() => setDrillPath(validDrillPath.slice(0, -1))}
                                    >
                                        ↑ Up
                                    </button>
                                )}
                                <button
                                    type="button"
                                    className="ui-pill"
                                    onClick={() => setFocusMode(v => !v)}
                                    style={focusMode ? { background: '#0F766E', color: '#FFFFFF', borderColor: '#0F766E' } : undefined}
                                >
                                    {focusMode ? '✕ Exit focus (Esc)' : '⛶ Focus'}
                                </button>
                            </span>
                            </div>

                            <div style={{ flex: 1, position: 'relative', minHeight: 0 }}>
                                {directChildren.length === 0 ? (
                                    <div style={{ padding: 32, textAlign: 'center', color: COLOR.muted }}>
                                        <p style={{ margin: '0 0 8px', fontSize: FONT.md, fontWeight: 600, color: COLOR.primary }}>
                                            {focusElement ? `${focusElement.name} has no nested ${discipline} parts.` : `The model has no ${discipline} that realizes ${model.elements[systemId]?.name ?? 'this system'}.`}
                                        </p>
                                        <p style={{ margin: 0, fontSize: FONT.sm }}>
                                            {focusMode
                                                ? 'Step back up via the breadcrumb trail or press Esc to exit Focus Mode.'
                                                : 'Inspect its properties on the right, switch disciplines above, or step back up via the breadcrumb trail.'}
                                        </p>
                                    </div>
                                ) : (
                                    <ModelDrillDownCanvas
                                        label="Nested IBD"
                                        rootId={activeRootId}
                                        branch={discipline}
                                        path={validDrillPath.slice(1)}
                                        onPath={next => {
                                            const updated = [activeRootId, ...next];
                                            setDrillPath(updated);
                                            setSelectedElementId(updated[updated.length - 1]);
                                        }}
                                        selectedId={selectedElementId ?? undefined}
                                        onSelect={el => {
                                            setSelectedElementId(el.id);
                                            if (focusMode && el.id !== focusId && (tree?.childrenOf(el.id).length ?? 0) > 0) {
                                                setDrillPath([...validDrillPath, el.id]);
                                            }
                                        }}
                                    />
                                )}
                            </div>
                        </section>

                        {/* Right: Inline Properties Inspector (hidden in Focus Mode) */}
                        {!focusMode && <div
                            aria-label="Selected element properties"
                            style={{
                                border: `1px solid ${COLOR.border}`,
                                borderRadius: 12,
                                background: COLOR.surface,
                                height: '72vh',
                                overflowY: 'auto',
                            }}
                        >
                            {inspectedEl ? (
                                <TabbedInspector
                                    label="Inspector"
                                    title={inspectedEl.name}
                                    subtitle={inspectedEl.displayId ?? inspectedEl.shortId}
                                    badge={{ label: ontologyLabel(model.registries, inspectedEl.kind), color: elementColor(inspectedEl, model) }}
                                    actions={<button type="button" className="ui-pill" onClick={() => openFullProfile(inspectedEl)}>Profile</button>}
                                    tabs={[
                                        { id: 'description', label: 'Description', content: inspectorDescription },
                                        { id: 'properties', label: 'Properties', count: propCount, content: <ElementAttributes element={inspectedEl} model={model} writable={writable} violations={violations} /> },
                                        {
                                            id: 'relations',
                                            label: 'Relations',
                                            count: related.length,
                                            content: <ElementRelationships
                                                element={inspectedEl}
                                                density="page"
                                                outgoing={related.filter(r => r.sourceId === inspectedEl.id)}
                                                incoming={related.filter(r => r.targetId === inspectedEl.id)}
                                            />,
                                        },
                                    ]}
                                />
                            ) : (
                                <p style={{ margin: 16, fontSize: FONT.sm, color: COLOR.muted }}>Select a block to inspect its properties.</p>
                            )}
                        </div>}
                    </div>
                )}
            </PageFrame>
        </div>
    );
}
