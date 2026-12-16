// ─── MEMO Explore — Viewpoints Gallery ───────────────────────────────────────
//
// Renders at /viewpoints:
//   - Strict level isolation: defaults to the active workspace's own level
//     (SoS or System) via `systemSections` + `homeOfView`, so at each level
//     ONLY diagrams belonging to that level are shown. Switch levels cleanly
//     using the MEMO Explore teal-underlined tabs.
//   - Clubbed architectural viewpoints: child viewpoints (e.g. Software → ROS
//     → Pub/Sub / Sequence / Node Deployment / Table / SOUP) are rolled up
//     under their top-level architectural viewpoint (Operational, Functional,
//     Logical, Physical/Hardware, Software, Traceability, Features), with
//     inline sub-group filter pills inside each shelf.
//   - Netflix-style horizontal scrolling tile rails with visual schematic
//     previews, concise description snippets (…), full-description hover
//     reveal, and 1-click `Read viewpoint article ↗` links.
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { homeOfView, type DiagramDTO, type MemoModelDTO, type ViewpointDTO } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { useScopedModel } from '../store/scoped-model';
import { viewNaming } from '../constants';
import { diagramUrl } from '../router';
import {
    UNCATEGORIZED_ID,
    sortViewpointsByOntologyLayer,
    stripSharedLabelPrefix,
} from '../components/ExplorerPanel';
import { listsBySystem, systemSections } from '../lib/system-sections';
import { featureViewpoints, featureViewpointsAmong } from '../lib/feature-viewpoints';
import { viewpointsVisibleToRole } from '../lib/role-viewpoints';
import { viewpointDashboardId } from '../dashboard/viewpoint-dashboard';
import './diagram-home-netflix.css';

interface TaggedDiagram {
    diagram: DiagramDTO;
    /** Sub-viewpoint key when rolled up under a parent viewpoint (e.g. `VPG-04-SW-ROS-PS`), or `clubId` for direct views. */
    subKey: string;
    /** Human label of the sub-viewpoint (e.g. `Pub/Sub Views`, `SOUP`), omitted when directly in the clubbed viewpoint. */
    subLabel?: string;
}

interface SubGroupOption {
    key: string;
    label: string;
    count: number;
    featureId?: string;
}

interface ClubbedViewpointGroup {
    id: string;
    label: string;
    description?: string;
    items: TaggedDiagram[];
    subGroups: SubGroupOption[];
    isFeatureClub?: boolean;
}

interface SystemViewpointSection {
    key: string;
    root?: string;
    label: string;
    eyebrow: string;
    totalViews: number;
    groups: ClubbedViewpointGroup[];
}

function descriptionOfDiagram(model: MemoModelDTO | null, diagram: DiagramDTO): string {
    const raw = (diagram as DiagramDTO & { description?: string }).description
        || model?.elements[diagram.id]?.doc
        || model?.elements[diagram.id]?.attributes?.shortDescription
        || model?.elements[diagram.id]?.attributes?.description;
    if (raw && raw.trim()) return raw.replace(/\s+/g, ' ').trim();
    const meta = viewNaming(diagram);
    const count = diagram.elementIds?.length ?? 0;
    return `${meta?.fullName ?? diagram.diagramType}${count > 0 ? ` showing ${count} model ${count === 1 ? 'element' : 'elements'}.` : '.'}`;
}

function descriptionOfViewpoint(model: MemoModelDTO | null, vpId: string): string | undefined {
    if (!model) return undefined;
    const el = Object.values(model.elements).find(
        e => e.construct === 'viewpoint' && (e.attributes?.providedId === vpId || e.attributes?.id === vpId || e.id === vpId),
    );
    const text = el?.attributes?.shortDescription || el?.attributes?.description || el?.doc;
    return text ? text.replace(/\s+/g, ' ').trim() : undefined;
}

/**
 * Roll up child viewpoints under their top-level architectural viewpoint
 * (direct children of a framing root like `VPG-GLOBAL`, or standalone roots
 * like `VPT-TRACEABILITY`), so e.g. Software + ROS Pub/Sub + Sequence +
 * Node Deployment + Table + SOUP are clubbed together in one `Software Viewpoint`
 * shelf with inline sub-group pills.
 */
function clubDiagramsByArchitecturalViewpoint(
    diagrams: readonly DiagramDTO[],
    model: MemoModelDTO,
    wholeModel: MemoModelDTO | null,
    role: string | null,
    roleViews: Parameters<typeof viewpointsVisibleToRole>[2],
): ClubbedViewpointGroup[] {
    const allViewpoints = viewpointsVisibleToRole(model.viewpoints ?? [], role, roleViews);
    const byId = new Map<string, ViewpointDTO>(allViewpoints.map(vp => [vp.id, vp]));

    // Framing roots are top-level container viewpoints that have child viewpoints
    // (e.g. Global Viewpoint framing Operational/Functional/Logical/Physical/Software,
    // or Feature Viewpoint framing individual features).
    const hasChildren = new Set<string>();
    for (const vp of allViewpoints) {
        if (vp.parentId && byId.has(vp.parentId)) hasChildren.add(vp.parentId);
    }
    const framingRoots = new Set<string>();
    for (const vp of allViewpoints) {
        if ((!vp.parentId || !byId.has(vp.parentId)) && hasChildren.has(vp.id)) {
            // A root with children is a framing container unless it's itself an architectural layer
            // (Global Viewpoint, Feature Viewpoint). Check if it has NO direct views of its own.
            const hasDirect = diagrams.some(d => d.viewpointId === vp.id);
            if (!hasDirect) framingRoots.add(vp.id);
        }
    }

    const resolveClub = (vpId: string): { clubId: string; subKey: string; subLabel?: string } => {
        let cur = byId.get(vpId);
        if (!cur) return { clubId: UNCATEGORIZED_ID, subKey: UNCATEGORIZED_ID };
        const original = cur;
        const visited = new Set<string>();
        while (cur.parentId && byId.has(cur.parentId) && !framingRoots.has(cur.parentId) && !visited.has(cur.id)) {
            visited.add(cur.id);
            cur = byId.get(cur.parentId)!;
        }
        return {
            clubId: cur.id,
            subKey: original.id,
            subLabel: original.id !== cur.id ? original.label : undefined,
        };
    };

    const { features, featureSpecific } = featureViewpointsAmong(
        featureViewpoints(wholeModel),
        [...diagrams],
        id => Boolean(model.elements[id]),
    );

    const regularDiagrams = diagrams.filter(d => !featureSpecific.has(d.id));
    const clubBuckets = new Map<string, TaggedDiagram[]>();

    for (const diagram of regularDiagrams) {
        const vpIds = (diagram as DiagramDTO & { viewpointIds?: string[] }).viewpointIds;
        // Prefer the primary non-feature viewpoint so each diagram appears once in its home layer
        const primaryVpId =
            (diagram.viewpointId && byId.has(diagram.viewpointId) ? diagram.viewpointId : undefined)
            ?? vpIds?.find(id => byId.has(id))
            ?? UNCATEGORIZED_ID;
        const { clubId, subKey, subLabel } = resolveClub(primaryVpId);
        const list = clubBuckets.get(clubId) ?? [];
        list.push({ diagram, subKey, subLabel });
        clubBuckets.set(clubId, list);
    }

    // Order clubs in canonical MEMO ontology layer order (Operational → Functional → Logical → Physical → Software → ...)
    const clubVps = sortViewpointsByOntologyLayer(
        [...clubBuckets.keys()]
            .filter(id => id !== UNCATEGORIZED_ID && byId.has(id))
            .map(id => byId.get(id)!),
    );
    const strippedLabels = stripSharedLabelPrefix(clubVps.map(vp => vp.label));

    const result: ClubbedViewpointGroup[] = clubVps.map((vp, idx) => {
        const items = [...(clubBuckets.get(vp.id) ?? [])].sort((a, b) =>
            (a.subLabel ?? '').localeCompare(b.subLabel ?? '') || a.diagram.name.localeCompare(b.diagram.name),
        );
        const subMap = new Map<string, { label: string; count: number }>();
        for (const item of items) {
            const label = item.subLabel ?? 'Core';
            const prev = subMap.get(item.subKey);
            if (prev) prev.count += 1;
            else subMap.set(item.subKey, { label, count: 1 });
        }
        const subGroups: SubGroupOption[] = subMap.size > 1
            ? [...subMap.entries()].map(([key, v]) => ({ key, label: v.label, count: v.count }))
            : [];
        return {
            id: vp.id,
            label: strippedLabels[idx],
            description: descriptionOfViewpoint(model, vp.id),
            items,
            subGroups,
        };
    });

    // Club feature-only views into one clean `Feature Viewpoints` shelf with per-feature pills
    const nonEmptyFeatures = features.filter(f => f.diagrams.length > 0);
    if (nonEmptyFeatures.length > 0) {
        const seenDiagrams = new Set<string>();
        const featureItems: TaggedDiagram[] = [];
        const featureSubs: SubGroupOption[] = [];
        for (const f of nonEmptyFeatures) {
            featureSubs.push({
                key: f.featureId,
                label: f.label,
                count: f.diagrams.length,
                featureId: f.featureId,
            });
            for (const d of f.diagrams) {
                if (!seenDiagrams.has(d.id)) {
                    seenDiagrams.add(d.id);
                    featureItems.push({ diagram: d, subKey: f.featureId, subLabel: f.label });
                }
            }
        }
        if (featureItems.length > 0) {
            result.push({
                id: 'club:features',
                label: 'Feature Viewpoints',
                description: 'Cross-cutting views organized by system feature.',
                items: featureItems,
                subGroups: featureSubs.length > 1 ? featureSubs : [],
                isFeatureClub: true,
            });
        }
    }

    const leftover = clubBuckets.get(UNCATEGORIZED_ID);
    if (leftover && leftover.length > 0) {
        result.push({
            id: UNCATEGORIZED_ID,
            label: 'Uncategorized',
            items: [...leftover].sort((a, b) => a.diagram.name.localeCompare(b.diagram.name)),
            subGroups: [],
        });
    }

    return result;
}

export function DiagramHomePage() {
    const model = useScopedModel();
    const wholeModel = useModelStore(s => s.model);
    const workspace = useModelStore(s => s.workspace);
    const role = useModelStore(s => s.role);
    const roleViews = useModelStore(s => s.methodology?.roleViews);
    const setActiveView = useModelStore(s => s.setActiveView);
    const navigate = useNavigate();

    const [selectedSystemKey, setSelectedSystemKey] = useState<string | null>(null);
    const [activeViewpointFilter, setActiveViewpointFilter] = useState<string>('all');
    const [query, setQuery] = useState('');

    // Keep the left explorer sidebar minimized by default on /viewpoints
    useEffect(() => {
        const state = useModelStore.getState();
        if (!state.sidebarCollapsed) {
            state.toggleSidebar();
        }
    }, []);

    const openDiagram = (diagram: DiagramDTO) =>
        navigate(diagramUrl(diagram.diagramType, diagram.shortId ?? diagram.id));

    const openViewpointArticle = (viewpointId: string) => {
        const dashId = viewpointDashboardId(viewpointId);
        setActiveView({ type: 'custom-dashboard', dashboardId: dashId });
        navigate(`/dashboards/${encodeURIComponent(dashId)}`);
    };

    const openFeatureArticle = (featureId: string) => {
        setActiveView({ type: 'feature', featureId });
        navigate(`/features/${encodeURIComponent(featureId)}`);
    };

    const openSystemNode = (rootId: string) => {
        setActiveView({ type: 'explore', nodeId: rootId });
        navigate(`/explore?node=${encodeURIComponent(rootId)}`);
    };

    const membership = model?.workspaceMembership;
    const bySystem = listsBySystem(membership);

    // Build strict per-level sections (SoS, each System, etc.) using `homeOfView`
    const sections = useMemo<SystemViewpointSection[]>(() => {
        if (!model) return [];
        const allDiagrams = model.diagrams ?? [];
        if (allDiagrams.length === 0) return [];

        if (!bySystem) {
            const groups = clubDiagramsByArchitecturalViewpoint(allDiagrams, model, wholeModel, role, roleViews);
            return [{
                key: 'all-views',
                label: 'System Views',
                eyebrow: 'ARCHITECTURE VIEWPOINTS',
                totalViews: allDiagrams.length,
                groups,
            }];
        }

        const sysSecs = systemSections(allDiagrams, view => homeOfView(view, membership), membership, 'Shared Views');
        return sysSecs.map(sec => ({
            key: sec.key,
            root: sec.root,
            label: sec.label,
            eyebrow: sec.scope === 'sos'
                ? 'SYSTEM OF SYSTEMS'
                : sec.scope === 'system'
                    ? 'SYSTEM'
                    : sec.scope === 'virtual'
                        ? 'SYSTEM GROUP'
                        : 'SHARED VIEWS',
            totalViews: sec.items.length,
            groups: clubDiagramsByArchitecturalViewpoint(sec.items, model, wholeModel, role, roleViews),
        })).filter(sec => sec.groups.length > 0);
    }, [model, wholeModel, bySystem, membership, role, roleViews]);

    // Default strictly to the active workspace's own level (e.g. SoS when viewing SoS),
    // never mixing SoS diagrams and child-system diagrams on the same view.
    const defaultSectionKey = useMemo(() => {
        if (sections.length === 0) return null;
        if (workspace) {
            const match = sections.find(s => s.root === workspace || s.key === `ws:${workspace}`);
            if (match) return match.key;
        }
        return sections[0].key;
    }, [sections, workspace]);

    // Reset manual selection if the workspace changes or the selected tab no longer exists
    useEffect(() => {
        setSelectedSystemKey(null);
        setActiveViewpointFilter('all');
    }, [workspace]);

    const activeSystemKey = (selectedSystemKey && sections.some(s => s.key === selectedSystemKey))
        ? selectedSystemKey
        : defaultSectionKey;

    const activeSection = useMemo(
        () => sections.find(s => s.key === activeSystemKey) ?? sections[0] ?? null,
        [sections, activeSystemKey],
    );

    const viewpointFilterOptions = useMemo(() => {
        if (!activeSection) return [];
        return activeSection.groups.map(g => ({ id: g.id, label: g.label }));
    }, [activeSection]);

    const q = query.trim().toLowerCase();

    const visibleGroups = useMemo(() => {
        if (!activeSection) return [];
        return activeSection.groups
            .filter(g => activeViewpointFilter === 'all' || g.id === activeViewpointFilter)
            .map(g => ({
                ...g,
                items: !q ? g.items : g.items.filter(item =>
                    item.diagram.name.toLowerCase().includes(q)
                    || g.label.toLowerCase().includes(q)
                    || (item.subLabel?.toLowerCase().includes(q) ?? false)
                    || descriptionOfDiagram(model, item.diagram).toLowerCase().includes(q),
                ),
            }))
            .filter(g => g.items.length > 0);
    }, [activeSection, activeViewpointFilter, q, model]);

    if (!model) {
        return (
            <div className="vp-page" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <p style={{ color: '#64748B', fontSize: 14 }}>Loading viewpoints…</p>
            </div>
        );
    }

    const levelTotal = activeSection?.totalViews ?? 0;

    return (
        <div className="vp-page" data-testid="viewpoints-netflix-page">
            <div className="vp-inner">
                {/* Header */}
                <header className="vp-header">
                    <div>
                        <div className="vp-eyebrow">{activeSection?.eyebrow ?? 'ARCHITECTURE VIEWPOINTS'}</div>
                        <h1 className="vp-title">{activeSection ? `${activeSection.label} — Viewpoints` : 'Viewpoints'}</h1>
                        <p className="vp-subtitle">
                            {levelTotal} {levelTotal === 1 ? 'view' : 'views'} at this level across {activeSection?.groups.length ?? 0}{' '}
                            {(activeSection?.groups.length ?? 0) === 1 ? 'viewpoint' : 'viewpoints'}. Hover any card for its full description, or open a viewpoint article.
                        </p>
                    </div>
                    <div className="vp-controls">
                        {activeSection?.root && (
                            <button
                                type="button"
                                className="vp-system-link"
                                onClick={() => openSystemNode(activeSection.root!)}
                            >
                                Explore {activeSection.eyebrow === 'SYSTEM OF SYSTEMS' ? 'systems' : 'system'} ↗
                            </button>
                        )}
                        {viewpointFilterOptions.length > 1 && (
                            <select
                                className="vp-select"
                                aria-label="Filter by viewpoint"
                                value={activeViewpointFilter}
                                onChange={e => setActiveViewpointFilter(e.target.value)}
                            >
                                <option value="all">All viewpoints</option>
                                {viewpointFilterOptions.map(opt => (
                                    <option key={opt.id} value={opt.id}>{opt.label}</option>
                                ))}
                            </select>
                        )}
                        <input
                            type="search"
                            className="vp-search"
                            placeholder="Search views at this level…"
                            value={query}
                            onChange={e => setQuery(e.target.value)}
                        />
                    </div>
                </header>

                {/* Signature MEMO Explore Teal-Underlined Level Tabs (1 level active at a time) */}
                {bySystem && sections.length > 1 && (
                    <nav className="vp-tabs" aria-label="Switch system level">
                        {sections.map(sec => (
                            <button
                                key={sec.key}
                                type="button"
                                className={`vp-tab ${activeSystemKey === sec.key ? 'vp-tab--active' : ''}`}
                                onClick={() => {
                                    setSelectedSystemKey(sec.key);
                                    setActiveViewpointFilter('all');
                                }}
                            >
                                <span className="vp-tab-badge">
                                    {sec.eyebrow === 'SYSTEM OF SYSTEMS' ? 'SoS' : 'System'}
                                </span>
                                {sec.label}
                                <span className="vp-tab-count">{sec.totalViews}</span>
                            </button>
                        ))}
                    </nav>
                )}

                {levelTotal === 0 && (
                    <div className="vp-empty">
                        This level defines no model views yet.
                    </div>
                )}

                {/* Clubbed Architectural Viewpoint Shelves */}
                {visibleGroups.map(group => (
                    <ViewpointShelf
                        key={`${activeSection?.key}-${group.id}`}
                        group={group}
                        model={model}
                        onOpenDiagram={openDiagram}
                        onOpenViewpointArticle={openViewpointArticle}
                        onOpenFeatureArticle={openFeatureArticle}
                    />
                ))}

                {(q || activeViewpointFilter !== 'all') && visibleGroups.length === 0 && levelTotal > 0 && (
                    <div className="vp-empty">
                        No views at this level match your current filter.
                    </div>
                )}
            </div>
        </div>
    );
}

function ViewpointShelf({
    group,
    model,
    onOpenDiagram,
    onOpenViewpointArticle,
    onOpenFeatureArticle,
}: {
    group: ClubbedViewpointGroup;
    model: MemoModelDTO;
    onOpenDiagram: (diagram: DiagramDTO) => void;
    onOpenViewpointArticle: (viewpointId: string) => void;
    onOpenFeatureArticle: (featureId: string) => void;
}) {
    const railRef = useRef<HTMLDivElement>(null);
    const [activeSub, setActiveSub] = useState<string>('all');

    const visibleItems = useMemo(
        () => (activeSub === 'all' ? group.items : group.items.filter(i => i.subKey === activeSub)),
        [group.items, activeSub],
    );

    const activeSubOption = group.subGroups.find(s => s.key === activeSub);

    const handleArticleClick = () => {
        if (group.isFeatureClub) {
            const fid = activeSubOption?.featureId ?? group.subGroups[0]?.featureId ?? group.items[0]?.subKey;
            if (fid) onOpenFeatureArticle(fid);
        } else if (group.id !== UNCATEGORIZED_ID) {
            // If a specific sub-viewpoint pill is selected, open that sub-viewpoint's article; otherwise open the parent viewpoint article
            const targetId = activeSub !== 'all' ? activeSub : group.id;
            onOpenViewpointArticle(targetId);
        }
    };

    const showArticleButton = group.id !== UNCATEGORIZED_ID;
    const articleLabel = group.isFeatureClub
        ? (activeSubOption ? `Open ${activeSubOption.label} article ↗` : 'Open feature article ↗')
        : 'Read viewpoint article ↗';

    const scrollByCards = (dir: -1 | 1) => {
        const el = railRef.current;
        if (!el) return;
        el.scrollBy({ left: dir * Math.max(320, el.clientWidth * 0.72), behavior: 'smooth' });
    };

    return (
        <section className="vp-shelf">
            <div className="vp-shelf-head">
                <div className="vp-shelf-title-block">
                    <div className="vp-shelf-title-wrap">
                        <button
                            type="button"
                            className="vp-shelf-title"
                            onClick={handleArticleClick}
                            disabled={!showArticleButton}
                            title={showArticleButton ? 'Open viewpoint article' : undefined}
                        >
                            {group.label}
                        </button>
                        <span className="vp-shelf-count">{visibleItems.length}</span>
                    </div>
                    {group.description && <p className="vp-shelf-desc">{group.description}</p>}
                </div>

                {showArticleButton && (
                    <button
                        type="button"
                        className="vp-article-btn"
                        onClick={handleArticleClick}
                    >
                        {articleLabel}
                    </button>
                )}
            </div>

            {/* Inline sub-viewpoint filter pills when child viewpoints are clubbed (e.g. Software → Pub/Sub · Sequence · SOUP) */}
            {group.subGroups.length > 1 && (
                <div className="vp-subpills" role="tablist" aria-label={`${group.label} sub-categories`}>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeSub === 'all'}
                        className={`vp-subpill ${activeSub === 'all' ? 'vp-subpill--active' : ''}`}
                        onClick={() => setActiveSub('all')}
                    >
                        All ({group.items.length})
                    </button>
                    {group.subGroups.map(sub => (
                        <button
                            key={sub.key}
                            type="button"
                            role="tab"
                            aria-selected={activeSub === sub.key}
                            className={`vp-subpill ${activeSub === sub.key ? 'vp-subpill--active' : ''}`}
                            onClick={() => setActiveSub(sub.key)}
                        >
                            {sub.label} ({sub.count})
                        </button>
                    ))}
                </div>
            )}

            {/* Subtle teal architectural bracket from Structure.png */}
            <div className="vp-connector" aria-hidden="true">
                <span className="vp-connector-stem" />
            </div>

            <div className="vp-rail-wrap">
                {visibleItems.length > 3 && (
                    <button
                        type="button"
                        className="vp-rail-nav vp-rail-nav--left"
                        onClick={() => scrollByCards(-1)}
                        aria-label={`Scroll ${group.label} left`}
                    >
                        ‹
                    </button>
                )}

                <div ref={railRef} className="vp-rail">
                    {visibleItems.map(item => (
                        <DiagramTile
                            key={`${item.subKey}-${item.diagram.id}`}
                            diagram={item.diagram}
                            subLabel={item.subLabel}
                            model={model}
                            onClick={() => onOpenDiagram(item.diagram)}
                        />
                    ))}
                </div>

                {visibleItems.length > 3 && (
                    <button
                        type="button"
                        className="vp-rail-nav vp-rail-nav--right"
                        onClick={() => scrollByCards(1)}
                        aria-label={`Scroll ${group.label} right`}
                    >
                        ›
                    </button>
                )}
            </div>
        </section>
    );
}

/** Crisp MEMO Explore schematic preview matching Scenario Views.png & Functions.png */
function DiagramSchematicPreview({ code }: { code: string }) {
    const k = code.toUpperCase();

    if (k === 'BDD' || k === 'PKG' || k === 'STR') {
        return (
            <svg viewBox="0 0 220 72" fill="none" className="vp-schematic-svg" aria-hidden="true">
                <rect x="78" y="8" width="64" height="18" rx="4" fill="#CCFBF1" stroke="#0D9488" strokeWidth="1.4" />
                <line x1="110" y1="26" x2="110" y2="38" stroke="#0D9488" strokeWidth="1.4" />
                <path d="M40 46V38H180V46" stroke="#0D9488" strokeWidth="1.4" strokeLinecap="round" />
                <line x1="110" y1="38" x2="110" y2="46" stroke="#0D9488" strokeWidth="1.4" />
                <rect x="14" y="46" width="52" height="18" rx="4" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="1.3" />
                <rect x="84" y="46" width="52" height="18" rx="4" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="1.3" />
                <rect x="154" y="46" width="52" height="18" rx="4" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="1.3" />
            </svg>
        );
    }

    if (k === 'IBD' || k === 'INT' || k === 'CON') {
        return (
            <svg viewBox="0 0 220 72" fill="none" className="vp-schematic-svg" aria-hidden="true">
                <rect x="14" y="14" width="48" height="44" rx="5" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="1.3" />
                <rect x="86" y="10" width="48" height="52" rx="5" fill="#CCFBF1" stroke="#0D9488" strokeWidth="1.5" />
                <rect x="158" y="14" width="48" height="44" rx="5" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="1.3" />
                <line x1="62" y1="26" x2="86" y2="26" stroke="#0D9488" strokeWidth="1.5" />
                <line x1="62" y1="46" x2="86" y2="46" stroke="#64748B" strokeWidth="1.3" strokeDasharray="3 2" />
                <line x1="134" y1="36" x2="158" y2="36" stroke="#0D9488" strokeWidth="1.5" />
                <rect x="59" y="23" width="5" height="6" rx="1" fill="#0D9488" />
                <rect x="83" y="23" width="5" height="6" rx="1" fill="#0D9488" />
                <rect x="131" y="33" width="5" height="6" rx="1" fill="#0D9488" />
                <rect x="155" y="33" width="5" height="6" rx="1" fill="#0D9488" />
            </svg>
        );
    }

    if (k === 'FFD' || k === 'ACT' || k === 'OFD' || k === 'FLOW') {
        return (
            <svg viewBox="0 0 220 72" fill="none" className="vp-schematic-svg" aria-hidden="true">
                <rect x="16" y="22" width="48" height="28" rx="6" fill="#FFFFFF" stroke="#0D9488" strokeWidth="1.4" />
                <rect x="86" y="22" width="48" height="28" rx="6" fill="#CCFBF1" stroke="#0D9488" strokeWidth="1.5" />
                <rect x="156" y="22" width="48" height="28" rx="6" fill="#FFFFFF" stroke="#0D9488" strokeWidth="1.4" />
                <path d="M64 36H83M79 32L84 36L79 40" stroke="#0D9488" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M134 36H153M149 32L154 36L149 40" stroke="#0D9488" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
        );
    }

    if (k === 'SEQ' || k === 'SD') {
        return (
            <svg viewBox="0 0 220 72" fill="none" className="vp-schematic-svg" aria-hidden="true">
                <line x1="42" y1="10" x2="42" y2="62" stroke="#CBD5E1" strokeWidth="1.3" strokeDasharray="3 3" />
                <line x1="110" y1="10" x2="110" y2="62" stroke="#CBD5E1" strokeWidth="1.3" strokeDasharray="3 3" />
                <line x1="178" y1="10" x2="178" y2="62" stroke="#CBD5E1" strokeWidth="1.3" strokeDasharray="3 3" />
                <rect x="38" y="16" width="68" height="9" rx="4.5" fill="#99F6E4" />
                <rect x="84" y="32" width="68" height="9" rx="4.5" fill="#2DD4BF" />
                <rect x="132" y="48" width="52" height="9" rx="4.5" fill="#0D9488" />
            </svg>
        );
    }

    if (k === 'TBL' || k === 'REQ' || k === 'MTX') {
        return (
            <svg viewBox="0 0 220 72" fill="none" className="vp-schematic-svg" aria-hidden="true">
                <rect x="24" y="10" width="172" height="52" rx="5" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.3" />
                <rect x="24" y="10" width="172" height="14" rx="5" fill="#F1F5F9" />
                <line x1="24" y1="24" x2="196" y2="24" stroke="#CBD5E1" strokeWidth="1.2" />
                <line x1="24" y1="37" x2="196" y2="37" stroke="#E2E8F0" strokeWidth="1" />
                <line x1="24" y1="50" x2="196" y2="50" stroke="#E2E8F0" strokeWidth="1" />
                <line x1="82" y1="10" x2="82" y2="62" stroke="#E2E8F0" strokeWidth="1" />
                <line x1="142" y1="10" x2="142" y2="62" stroke="#E2E8F0" strokeWidth="1" />
                <rect x="32" y="28" width="38" height="5" rx="2.5" fill="#0D9488" opacity="0.65" />
                <rect x="90" y="41" width="42" height="5" rx="2.5" fill="#0D9488" opacity="0.45" />
            </svg>
        );
    }

    return (
        <svg viewBox="0 0 220 72" fill="none" className="vp-schematic-svg" aria-hidden="true">
            <rect x="22" y="16" width="52" height="40" rx="5" fill="#CCFBF1" stroke="#0D9488" strokeWidth="1.4" />
            <rect x="94" y="12" width="104" height="20" rx="4" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="1.3" />
            <rect x="94" y="40" width="104" height="20" rx="4" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="1.3" />
            <path d="M74 28H94M74 44H94" stroke="#0D9488" strokeWidth="1.4" />
        </svg>
    );
}

function DiagramTile({
    diagram,
    subLabel,
    model,
    onClick,
}: {
    diagram: DiagramDTO;
    subLabel?: string;
    model: MemoModelDTO;
    onClick: () => void;
}) {
    const meta = viewNaming(diagram);
    const code = meta?.code ?? diagram.diagramType;
    const desc = descriptionOfDiagram(model, diagram);
    const count = diagram.elementIds?.length ?? 0;

    return (
        <button type="button" className="vp-tile" onClick={onClick}>
            <div className="vp-tile-preview">
                <DiagramSchematicPreview code={code} />
                <span className="vp-tile-code">{code}</span>
                {diagram.shortId && <span className="vp-tile-id">{diagram.shortId}</span>}
            </div>

            <div className="vp-tile-body">
                {subLabel && <div className="vp-tile-sub">{subLabel}</div>}
                <div className="vp-tile-name">{diagram.name}</div>
                <p className="vp-tile-snippet">{desc}</p>
            </div>

            <div className="vp-tile-foot">
                <span>{meta?.fullName ?? diagram.diagramType}</span>
                <span className="vp-tile-foot-right">
                    {count > 0 && <span>{count} el</span>}
                    <span className="vp-tile-chevron">›</span>
                </span>
            </div>

            <div className="vp-tile-hover" aria-hidden="true">
                <div className="vp-tile-hover-top">
                    <span className="vp-tile-code">{subLabel ? `${code} · ${subLabel}` : code}</span>
                    {diagram.shortId && <span className="vp-tile-id">{diagram.shortId}</span>}
                </div>
                <div className="vp-tile-hover-name">{diagram.name}</div>
                <p className="vp-tile-hover-desc">{desc}</p>
                <div className="vp-tile-hover-cta">Open view →</div>
            </div>
        </button>
    );
}
