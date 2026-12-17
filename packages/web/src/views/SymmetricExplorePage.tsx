// ─── MEMO Explore — Symmetric Recursive Architecture Explorer ──────────────────
//
// Starting point for MEMO Explore (/, /explore, /explore?node=<id>).
// Every level (System of Systems → System → Subsystem → Component →
// Hardware / Software / Deployment / Function) renders the SAME symmetric
// editorial + Apple TV+ layout:
//   1. Minimalist `MEMO Explore` header + clickable Breadcrumb + Tools + Search
//   2. Hero: Eyebrow + Title + Lead Summary + Cross-links | Right Hero Visual (with assets/ picker)
//   3. 6 Symmetric Tabs:
//        - Overview   : Editorial article writeup (short/long description, boundary and illustration)
//        - Systems    : (or Subsystems / Components / Structure) Apple TV+ shelves + Explore by
//        - Functions  : Allocated functions / subfunctions with live search
//        - Interfaces : Ports, signals, and connections table
//        - Viewpoints : Clubbed Viewpoints -> drill into each Viewpoint's Views & Markdown article
//        - Assurance  : Requirements, Hazards, Verifications, SOUP, DHF documents
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MemoElement, MemoModelDTO, ViewpointDTO } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { useScopedModel } from '../store/scoped-model';
import { MarkdownDescription } from '../components/MarkdownDescription';
import { overviewContent } from '../lib/overview-content';
import { diagramUrl } from '../router';
import { viewpointDashboardId } from '../dashboard/viewpoint-dashboard';
import { sortViewpointsByOntologyLayer, stripSharedLabelPrefix } from '../components/ExplorerPanel';
import {
    exploreAssurance,
    exploreBreadcrumb,
    exploreDirectChildren,
    exploreFunctionsTreeForNode,
    exploreGroupedSystems,
    exploreInterfaces,
    exploreNodeInfo,
    exploreRoots,
    exploreSystemArchitecture,
    exploreViews,
    type ExploreCardItem,
    type ExploreFunctionTreeNode,
    type ExploreSubDomain,
    type ExploreTier,
    type ExploreViewItem,
} from '../lib/hierarchy-explore';
import { TierCardIcon, TierHeroSchematic } from './ExploreVisuals';
import './symmetric-explore.css';

type SymmetricTab = 'overview' | 'structure' | 'functions' | 'interfaces' | 'viewpoints' | 'assurance';

interface ProjectAsset {
    name: string;
    folder: string;
    url: string;
}

interface ClubbedLevelViewpoint {
    id: string;
    label: string;
    description?: string;
    views: { view: ExploreViewItem; subKey: string; subLabel?: string }[];
    subGroups: { key: string; label: string; count: number }[];
}

const IMAGE_STORAGE_PREFIX = 'memo.explore.heroImage:';

function loadSavedImage(key: string): string | null {
    try {
        return localStorage.getItem(`${IMAGE_STORAGE_PREFIX}${key}`);
    } catch {
        return null;
    }
}

function saveImage(key: string, url: string | null): void {
    try {
        if (url) localStorage.setItem(`${IMAGE_STORAGE_PREFIX}${key}`, url);
        else localStorage.removeItem(`${IMAGE_STORAGE_PREFIX}${key}`);
    } catch {
        // ignore storage errors
    }
}

function viewpointDescriptionOf(model: MemoModelDTO, vpId: string): string | undefined {
    const el = Object.values(model.elements).find(
        e => e.construct === 'viewpoint' && (e.attributes?.providedId === vpId || e.attributes?.id === vpId || e.id === vpId),
    );
    const raw = el?.attributes?.shortDescription || el?.attributes?.description || el?.doc;
    return raw ? raw.replace(/\s+/g, ' ').trim() : undefined;
}

/** Club a node's views under top-level architectural viewpoints (e.g. Software + ROS + SOUP -> Software Viewpoint). */
function clubLevelViewsByViewpoint(model: MemoModelDTO, views: readonly ExploreViewItem[]): ClubbedLevelViewpoint[] {
    const allVps = model.viewpoints ?? [];
    const byId = new Map<string, ViewpointDTO>(allVps.map(vp => [vp.id, vp]));

    const hasChildren = new Set<string>();
    for (const vp of allVps) {
        if (vp.parentId && byId.has(vp.parentId)) hasChildren.add(vp.parentId);
    }
    const framingRoots = new Set<string>();
    for (const vp of allVps) {
        if ((!vp.parentId || !byId.has(vp.parentId)) && hasChildren.has(vp.id)) {
            const hasDirect = views.some(v => v.viewpointId === vp.id);
            if (!hasDirect) framingRoots.add(vp.id);
        }
    }

    const resolveClub = (vpId: string): { clubId: string; clubLabel: string; subKey: string; subLabel?: string } => {
        let cur = byId.get(vpId);
        if (!cur) return { clubId: 'other', clubLabel: 'Other Views', subKey: 'other' };
        const original = cur;
        const visited = new Set<string>();
        while (cur.parentId && byId.has(cur.parentId) && !framingRoots.has(cur.parentId) && !visited.has(cur.id)) {
            visited.add(cur.id);
            cur = byId.get(cur.parentId)!;
        }
        return {
            clubId: cur.id,
            clubLabel: cur.label,
            subKey: original.id,
            subLabel: original.id !== cur.id ? original.label : undefined,
        };
    };

    const buckets = new Map<string, { label: string; views: { view: ExploreViewItem; subKey: string; subLabel?: string }[] }>();
    for (const view of views) {
        const { clubId, clubLabel, subKey, subLabel } = resolveClub(view.viewpointId);
        const entry = buckets.get(clubId) ?? { label: clubLabel, views: [] };
        entry.views.push({ view, subKey, subLabel });
        buckets.set(clubId, entry);
    }

    const clubVps = sortViewpointsByOntologyLayer(
        [...buckets.keys()].filter(id => id !== 'other' && byId.has(id)).map(id => byId.get(id)!),
    );
    const labels = stripSharedLabelPrefix(clubVps.map(vp => vp.label));

    const result: ClubbedLevelViewpoint[] = clubVps.map((vp, idx) => {
        const list = [...(buckets.get(vp.id)?.views ?? [])].sort((a, b) =>
            (a.subLabel ?? '').localeCompare(b.subLabel ?? '') || a.view.name.localeCompare(b.view.name),
        );
        const subMap = new Map<string, { label: string; count: number }>();
        for (const item of list) {
            const label = item.subLabel ?? 'Core';
            const prev = subMap.get(item.subKey);
            if (prev) prev.count += 1;
            else subMap.set(item.subKey, { label, count: 1 });
        }
        return {
            id: vp.id,
            label: labels[idx],
            description: viewpointDescriptionOf(model, vp.id),
            views: list,
            subGroups: subMap.size > 1 ? [...subMap.entries()].map(([key, v]) => ({ key, label: v.label, count: v.count })) : [],
        };
    });

    const other = buckets.get('other');
    if (other && other.views.length > 0) {
        result.push({
            id: 'other',
            label: 'Other Views',
            views: other.views,
            subGroups: [],
        });
    }

    return result;
}

const TOOLS_MENU = [
    { label: 'All Viewpoints Gallery', path: '/viewpoints', view: { type: 'welcome' as const }, mode: 'diagram' as const },
    { label: 'Model Catalog', path: '/catalog', view: { type: 'welcome' as const }, mode: 'catalog' as const },
    { label: 'Traceability Matrix', path: '/traceability', view: { type: 'traceability' as const } },
    { label: 'Interfaces Table', path: '/interfaces', view: { type: 'interfaces' as const } },
    { label: 'Design History File (DHF)', path: '/dhf', view: { type: 'dhf-dashboard' as const }, mode: 'dhf' as const },
    { label: 'SOUP & Dependencies', path: '/soup', view: { type: 'soup' as const } },
    { label: 'DSM / Dependency Matrix', path: '/dsm', view: { type: 'dsm' as const } },
    { label: 'Validation Rules', path: '/rules', view: { type: 'rules' as const } },
    { label: 'Dashboards', path: '/dashboards', view: { type: 'dashboards' as const } },
];

export function SymmetricExplorePage({ nodeId }: { nodeId?: string }) {
    const updateField = useModelStore(s => s.updateElementField);
    const applyEdit = useModelStore(s => s.applyEdit);
    const connected = useModelStore(s => s.connected);
    const saving = useModelStore(s => s.elementSave);
    const wholeModel = useModelStore(s => s.model);
    const scopedModel = useScopedModel();
    const model: MemoModelDTO | null = wholeModel ?? scopedModel;
    const validation = useModelStore(s => s.validation);
    const dhfDocuments = useModelStore(s => s.dhfDocuments);
    const setActiveView = useModelStore(s => s.setActiveView);
    const setActiveMode = useModelStore(s => s.setActiveMode);
    const navigate = useNavigate();

    // Resolve root starting node automatically when no nodeId is provided
    const resolvedNodeId = useMemo(() => {
        if (nodeId) return nodeId;
        if (!model) return null;
        return exploreRoots(model)[0]?.targetId ?? null;
    }, [nodeId, model]);

    const [activeTab, setActiveTab] = useState<SymmetricTab>('overview');
    const [activeDomain, setActiveDomain] = useState<ExploreSubDomain | null>(null);
    const [originFilter, setOriginFilter] = useState<'all' | 'internal' | 'external'>('all');
    const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
    const [selectedViewpointId, setSelectedViewpointId] = useState<string | null>(null);
    const [activeSubVp, setActiveSubVp] = useState<string>('all');
    const [trail, setTrail] = useState<string[]>([]);
    const [fnSearch, setFnSearch] = useState('');
    const [toolsOpen, setToolsOpen] = useState(false);

    // Asset image picker state
    const [assets, setAssets] = useState<ProjectAsset[]>([]);
    const [pickerTargetId, setPickerTargetId] = useState<string | null>(null);
    const [imageVersion, setImageVersion] = useState(0);

    // Reset tab & filters cleanly when recursing to a new node
    useEffect(() => {
        setActiveTab('overview');
        setActiveDomain(null);
        setCategoryFilter(null);
        setSelectedViewpointId(null);
        setActiveSubVp('all');
        setFnSearch('');
    }, [resolvedNodeId]);

    useEffect(() => {
        let cancelled = false;
        fetch('/api/project-assets')
            .then(r => (r.ok ? r.json() : { assets: [] }))
            .then((data: { assets?: ProjectAsset[] }) => {
                if (!cancelled && Array.isArray(data.assets)) setAssets(data.assets);
            })
            .catch(() => {});
        return () => { cancelled = true; };
    }, []);

    const node = useMemo(
        () => (model && resolvedNodeId ? exploreNodeInfo(model, resolvedNodeId) : null),
        [model, resolvedNodeId],
    );
    const breadcrumbs = useMemo(
        () => (model && node ? exploreBreadcrumb(model, node.id, trail) : []),
        [model, node, trail],
    );

    // At SoS level: segregated internal & external system groups, with optional live category filter
    const sosGroupedRaw = useMemo(
        () => (model && node?.level === 'sos' ? exploreGroupedSystems(model, node.id) : null),
        [model, node],
    );

    const sosGrouped = useMemo(() => {
        if (!sosGroupedRaw || !categoryFilter) return sosGroupedRaw;
        const matches = (item: ExploreCardItem) =>
            item.categoryLabel === categoryFilter || (item.categories?.includes(categoryFilter) ?? false);
        const filterGroups = (groups: typeof sosGroupedRaw.internalGroups) =>
            groups
                .map(g => ({ ...g, systems: g.systems.filter(matches) }))
                .filter(g => g.systems.length > 0);
        const internalGroups = filterGroups(sosGroupedRaw.internalGroups);
        const externalGroups = filterGroups(sosGroupedRaw.externalGroups);
        const internalCount = internalGroups.reduce((n, g) => n + g.systems.length, 0);
        const externalCount = externalGroups.reduce((n, g) => n + g.systems.length, 0);
        return {
            ...sosGroupedRaw,
            internalGroups,
            externalGroups,
            internalCount,
            externalCount,
            totalCount: internalCount + externalCount,
        };
    }, [sosGroupedRaw, categoryFilter]);

    const toggleCategoryFilter = (cat: string) => {
        setCategoryFilter(prev => (prev === cat ? null : cat));
    };

    // At non-SoS levels: strict same-layer children
    const directChildren = useMemo(
        () => (model && node && node.level !== 'sos' ? exploreDirectChildren(model, node.id) : null),
        [model, node],
    );

    // At System level: realization domains (Hardware, Software, Deployment)
    const sysArch = useMemo(
        () => (model && node && node.level === 'system' ? exploreSystemArchitecture(model, node.id) : null),
        [model, node],
    );

    const exploreByDomains = useMemo(() => {
        if (!model || !node || node.level === 'sos') return [];
        const domains: { key: ExploreSubDomain; label: string; count: number; items: ExploreCardItem[]; tier: ExploreTier }[] = [];
        if (sysArch) {
            if (sysArch.hardware.length > 0) {
                domains.push({ key: 'hardware', label: 'Hardware', count: sysArch.hardware.length, items: sysArch.hardware, tier: 'hardware' });
            }
            const swAll = [...sysArch.softwareModules, ...sysArch.softwareRuntime, ...sysArch.uiElements];
            if (swAll.length > 0) {
                domains.push({ key: 'software', label: 'Software', count: swAll.length, items: swAll, tier: 'software' });
            }
            if (sysArch.realization.length > 0) {
                domains.push({ key: 'deployment', label: 'Deployment', count: sysArch.realization.length, items: sysArch.realization, tier: 'deployment' });
            }
        }
        return domains;
    }, [model, node, sysArch]);

    // Symmetric tabs data
    const fnData = useMemo(
        () => (model && node ? exploreFunctionsTreeForNode(model, node.id) : { tree: [], totalCount: 0 }),
        [model, node],
    );

    const interfaces = useMemo(
        () => (model && node ? exploreInterfaces(model, node.id) : []),
        [model, node],
    );

    const levelViews = useMemo(
        () => (model && node ? exploreViews(model, node.id) : []),
        [model, node],
    );

    const clubbedViewpoints = useMemo(
        () => (model ? clubLevelViewsByViewpoint(model, levelViews) : []),
        [model, levelViews],
    );

    const assurance = useMemo(
        () => (model && node ? exploreAssurance(model, node.id, validation, dhfDocuments ?? []) : null),
        [model, node, validation, dhfDocuments],
    );

    const openNode = (targetId: string) => {
        if (node) setTrail(prev => [...prev.filter(id => id !== node.id && id !== targetId), node.id]);
        setActiveView({ type: 'explore', nodeId: targetId });
        navigate(`/explore?node=${encodeURIComponent(targetId)}`);
    };

    const goHome = () => {
        setTrail([]);
        setActiveView({ type: 'explore' });
        navigate('/explore');
    };

    const openSearch = () => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true }));
    };

    const openElementDetail = (elementId: string) => {
        setActiveView({ type: 'element-detail', elementId });
    };

    const openViewpointArticle = (viewpointId: string) => {
        const dashId = viewpointDashboardId(viewpointId);
        setActiveView({ type: 'custom-dashboard', dashboardId: dashId });
        navigate(`/dashboards/${encodeURIComponent(dashId)}`);
    };

    // Flatten function tree for search in Functions tab
    const flatFunctions = useMemo(() => {
        const out: ExploreFunctionTreeNode[] = [];
        const walk = (nodes: ExploreFunctionTreeNode[]) => {
            for (const n of nodes) {
                out.push(n);
                if (n.children.length > 0) walk(n.children);
            }
        };
        walk(fnData.tree);
        const q = fnSearch.trim().toLowerCase();
        if (!q) return fnData.tree;
        return out.filter(f =>
            f.name.toLowerCase().includes(q)
            || (f.shortId?.toLowerCase().includes(q) ?? false)
            || (f.allocatedTo?.toLowerCase().includes(q) ?? false),
        );
    }, [fnData.tree, fnSearch]);

    if (!model || !node) {
        return (
            <div className="se-page" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <p style={{ color: '#64748B', fontSize: 14 }}>Loading architecture…</p>
            </div>
        );
    }

    const heroImageUrl = (() => {
        void imageVersion;
        const projectPicture = node.id === exploreRoots(model)[0]?.targetId
            ? assets.find(asset => asset.folder === '')?.url : undefined;
        return loadSavedImage(node.id) ?? projectPicture;
    })();

    const activeDomainObj = activeDomain
        ? exploreByDomains.find(d => d.key === activeDomain) ?? null
        : null;

    const visual = (
        <div className="se-hero-visual">
            {heroImageUrl && !activeDomainObj ? (
                <img src={heroImageUrl} alt={node.name} className="se-hero-img" />
            ) : (
                <TierHeroSchematic tier={activeDomainObj ? activeDomainObj.tier : node.tier} />
            )}
            {!activeDomainObj && (
                <button
                    type="button"
                    className="se-visual-edit"
                    onClick={() => setPickerTargetId(node.id)}
                    title="Choose an image from project assets"
                >
                    {heroImageUrl ? 'Change image' : 'Choose image'}
                </button>
            )}
        </div>
    );

    const structureTabLabel =
        node.level === 'sos'
            ? 'Systems'
            : node.level === 'system'
                ? 'Subsystems'
                : node.tier === 'subsystem'
                    ? 'Components'
                    : node.bucket === 'functional'
                        ? 'Subfunctions'
                        : 'Structure';

    const structureCount =
        node.level === 'sos'
            ? (sosGroupedRaw?.totalCount ?? 0)
            : (directChildren?.items.length ?? 0) + exploreByDomains.length;

    const assuranceTotal = assurance
        ? assurance.requirements.length + assurance.hazards.length + assurance.verifications.length + assurance.documents.length
        : 0;

    const article = overviewContent(node.element, node.summary);
    const heroLead = article.summary;
    const selectedViewpoint = selectedViewpointId
        ? clubbedViewpoints.find(vp => vp.id === selectedViewpointId) ?? null
        : null;

    return (
        <div className="se-page" data-testid="symmetric-explore-page">
            {/* 1. Minimalist MEMO Explore Header */}
            <header className="se-topbar">
                <button type="button" className="se-brand" onClick={goHome}>
                    <span className="se-brand-mark" aria-hidden="true">
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                            <path d="M12 2L3 7l9 5 9-5-9-5Z" fill="#0D9488" />
                            <path d="M3 12l9 5 9-5" stroke="#0F766E" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
                            <path d="M3 17l9 5 9-5" stroke="#14B8A6" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                    </span>
                    <span className="se-brand-text">
                        <strong>MEMO</strong> Explore
                    </span>
                </button>

                <nav className="se-breadcrumbs" aria-label="Architecture path">
                    {breadcrumbs.map((crumb, idx) => {
                        const isLast = idx === breadcrumbs.length - 1 && !activeDomainObj;
                        return (
                            <span key={crumb.id} className="se-crumb-wrap">
                                {idx > 0 && <span className="se-crumb-sep">/</span>}
                                {isLast ? (
                                    <span className="se-crumb se-crumb--current">{crumb.name}</span>
                                ) : (
                                    <button
                                        type="button"
                                        className="se-crumb"
                                        onClick={() => {
                                            if (crumb.id === node.id) setActiveDomain(null);
                                            else openNode(crumb.id);
                                        }}
                                    >
                                        {crumb.name}
                                    </button>
                                )}
                            </span>
                        );
                    })}
                    {activeDomainObj && (
                        <span className="se-crumb-wrap">
                            <span className="se-crumb-sep">/</span>
                            <span className="se-crumb se-crumb--current">{activeDomainObj.label}</span>
                        </span>
                    )}
                </nav>

                <div className="se-topbar-right">
                    <div className="se-tools-wrap">
                        <button
                            type="button"
                            className="se-tools-btn"
                            onClick={() => setToolsOpen(o => !o)}
                            aria-expanded={toolsOpen}
                        >
                            Tools ▾
                        </button>
                        {toolsOpen && (
                            <>
                                <div className="se-backdrop" onClick={() => setToolsOpen(false)} />
                                <div className="se-tools-menu" role="menu">
                                    {TOOLS_MENU.map(tool => (
                                        <button
                                            key={tool.path}
                                            type="button"
                                            role="menuitem"
                                            className="se-tools-item"
                                            onClick={() => {
                                                setToolsOpen(false);
                                                if (tool.mode) setActiveMode(tool.mode);
                                                setActiveView(tool.view);
                                                navigate(tool.path);
                                            }}
                                        >
                                            {tool.label}
                                        </button>
                                    ))}
                                </div>
                            </>
                        )}
                    </div>

                    <button type="button" className="se-search-btn" onClick={openSearch} aria-label="Search model">
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="11" cy="11" r="7" />
                            <path d="M21 21l-4.35-4.35" />
                        </svg>
                    </button>
                </div>
            </header>

            <main className="se-main">
                {/* 2. Symmetric Hero */}
                <section className={activeTab === 'overview' ? 'se-hero se-hero--overview' : 'se-hero'}>
                    <div className="se-hero-text">
                        <div className="se-eyebrow">
                            {activeDomainObj ? `${activeDomainObj.label.toUpperCase()} ARCHITECTURE` : node.eyebrow}
                        </div>
                        <h1 className="se-title">
                            {activeDomainObj ? `${node.name} — ${activeDomainObj.label}` : node.name}
                        </h1>
                        {(activeDomainObj || heroLead) && <p className="se-summary">
                            {activeDomainObj
                                ? `Explore the ${activeDomainObj.label.toLowerCase()} structure realizing ${node.name}.`
                                : heroLead}
                        </p>}

                        <div className="se-crosslinks">
                            {activeDomainObj && (
                                <button
                                    type="button"
                                    className="se-crosslink"
                                    onClick={() => setActiveDomain(null)}
                                >
                                    ← Back to {node.name}
                                </button>
                            )}
                            {!activeDomainObj && node.crossLinks.slice(0, 3).map(link => (
                                <button
                                    key={`${link.relation}-${link.targetId}`}
                                    type="button"
                                    className="se-crosslink"
                                    onClick={() => openNode(link.targetId)}
                                >
                                    {link.label} ↗
                                </button>
                            ))}
                            <button
                                type="button"
                                className="se-crosslink se-crosslink--muted"
                                onClick={() => openElementDetail(node.id)}
                            >
                                Inspect specification ↗
                            </button>
                        </div>
                    </div>

                    {activeTab !== 'overview' && visual}
                </section>

                {/* 3. Symmetric 6-Tab Bar: Overview (Article) | Systems/Structure | Functions | Interfaces | Viewpoints | Assurance */}
                <nav className="se-tabs" aria-label="Node sections">
                    <button
                        type="button"
                        className={`se-tab ${activeTab === 'overview' ? 'se-tab--active' : ''}`}
                        onClick={() => setActiveTab('overview')}
                    >
                        Overview
                    </button>
                    <button
                        type="button"
                        className={`se-tab ${activeTab === 'structure' ? 'se-tab--active' : ''}`}
                        onClick={() => setActiveTab('structure')}
                    >
                        {structureTabLabel}
                        {structureCount > 0 && <span className="se-tab-count">{structureCount}</span>}
                    </button>
                    <button
                        type="button"
                        className={`se-tab ${activeTab === 'functions' ? 'se-tab--active' : ''}`}
                        onClick={() => setActiveTab('functions')}
                    >
                        Functions
                        {fnData.totalCount > 0 && <span className="se-tab-count">{fnData.totalCount}</span>}
                    </button>
                    <button
                        type="button"
                        className={`se-tab ${activeTab === 'interfaces' ? 'se-tab--active' : ''}`}
                        onClick={() => setActiveTab('interfaces')}
                    >
                        Interfaces
                        {interfaces.length > 0 && <span className="se-tab-count">{interfaces.length}</span>}
                    </button>
                    <button
                        type="button"
                        className={`se-tab ${activeTab === 'viewpoints' ? 'se-tab--active' : ''}`}
                        onClick={() => setActiveTab('viewpoints')}
                    >
                        Viewpoints
                        {clubbedViewpoints.length > 0 && <span className="se-tab-count">{clubbedViewpoints.length}</span>}
                    </button>
                    <button
                        type="button"
                        className={`se-tab ${activeTab === 'assurance' ? 'se-tab--active' : ''}`}
                        onClick={() => setActiveTab('assurance')}
                    >
                        Assurance
                        {assuranceTotal > 0 && <span className="se-tab-count">{assuranceTotal}</span>}
                    </button>
                </nav>

                {/* 4. Tab Content */}
                <div className="se-content">
                    {/* ── OVERVIEW TAB: Editorial Article Writeup ──────────────── */}
                    {activeTab === 'overview' && (
                        <div className="se-article-layout">
                            <article className="se-article-body">
                                <section className="se-article-section" aria-label="Overview narrative">
                                    <MarkdownDescription key={node.id} value={article.markdown}
                                        writable={connected && article.writable}
                                        diagrams={(model.diagrams ?? []).map(d => ({
                                            name: d.name, id: d.shortId ?? d.id,
                                            href: diagramUrl(d.diagramType, d.shortId ?? d.id),
                                        }))}
                                        onSave={next => {
                                            updateField(node.id, 'doc', next);
                                            applyEdit(node.id);
                                        }}
                                    />
                                    {saving?.elementId === node.id && <p role="status">{saving.message}</p>}
                                </section>

                                {article.boundary && (
                                    <section className="se-article-callout">
                                        <div className="se-article-callout-label">SYSTEM BOUNDARY</div>
                                        <p className="se-article-callout-text">{article.boundary}</p>
                                    </section>
                                )}

                                {article.purpose && (
                                    <section className="se-article-section">
                                        <h2 className="se-article-h2">Scope &amp; grouping basis</h2>
                                        <p className="se-article-p">{article.purpose}</p>
                                    </section>
                                )}

                                {article.assumptions && (
                                    <section className="se-article-section">
                                        <h2 className="se-article-h2">Assumptions &amp; notes</h2>
                                        <p className="se-article-p">{article.assumptions}</p>
                                    </section>
                                )}

                            </article>
                            <aside className="se-article-aside" aria-label="System illustration">
                                {visual}
                            </aside>
                        </div>
                    )}

                    {/* ── SYSTEMS / SUBSYSTEMS / STRUCTURE TAB (Apple TV+ shelves) ── */}
                    {activeTab === 'structure' && (
                        <>
                            {activeDomainObj ? (
                                <SymmetricCardGroup
                                    heading={activeDomainObj.label}
                                    items={activeDomainObj.items}
                                    imageVersion={imageVersion}
                                    onSelect={item => openNode(item.targetId)}
                                    onEditImage={id => setPickerTargetId(id)}
                                />
                            ) : node.level === 'sos' && sosGrouped ? (
                                <div className="se-sos-hierarchy">
                                    <div className="se-group-head">
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                                            <h2 className="se-group-title">Systems</h2>
                                            <span className="se-tab-count">{sosGrouped.totalCount}</span>
                                            {categoryFilter && (
                                                <button
                                                    type="button"
                                                    className="se-active-filter"
                                                    onClick={() => setCategoryFilter(null)}
                                                    title="Clear category filter"
                                                >
                                                    <span>Category: {categoryFilter}</span>
                                                    <span className="se-active-filter-x">✕</span>
                                                </button>
                                            )}
                                        </div>
                                        {sosGrouped.externalCount > 0 && (
                                            <div className="se-segmented" role="tablist" aria-label="Filter systems by origin">
                                                <button
                                                    type="button"
                                                    role="tab"
                                                    aria-selected={originFilter === 'all'}
                                                    className={`se-seg-btn ${originFilter === 'all' ? 'se-seg-btn--active' : ''}`}
                                                    onClick={() => setOriginFilter('all')}
                                                >
                                                    All ({sosGrouped.totalCount})
                                                </button>
                                                <button
                                                    type="button"
                                                    role="tab"
                                                    aria-selected={originFilter === 'internal'}
                                                    className={`se-seg-btn ${originFilter === 'internal' ? 'se-seg-btn--active' : ''}`}
                                                    onClick={() => setOriginFilter('internal')}
                                                >
                                                    Internal ({sosGrouped.internalCount})
                                                </button>
                                                <button
                                                    type="button"
                                                    role="tab"
                                                    aria-selected={originFilter === 'external'}
                                                    className={`se-seg-btn ${originFilter === 'external' ? 'se-seg-btn--active' : ''}`}
                                                    onClick={() => setOriginFilter('external')}
                                                >
                                                    External ({sosGrouped.externalCount})
                                                </button>
                                            </div>
                                        )}
                                    </div>

                                    {(originFilter === 'all' || originFilter === 'internal') && sosGrouped.internalGroups.length > 0 && (
                                        <OriginSystemsSection
                                            tone="internal"
                                            label="Internal systems"
                                            totalCount={sosGrouped.internalCount}
                                            groups={sosGrouped.internalGroups}
                                            activeCategory={categoryFilter}
                                            onSelectCategory={toggleCategoryFilter}
                                            imageVersion={imageVersion}
                                            onSelect={item => openNode(item.targetId)}
                                            onEditImage={id => setPickerTargetId(id)}
                                        />
                                    )}

                                    {(originFilter === 'all' || originFilter === 'external') && sosGrouped.externalGroups.length > 0 && (
                                        <OriginSystemsSection
                                            tone="external"
                                            label="External systems"
                                            totalCount={sosGrouped.externalCount}
                                            groups={sosGrouped.externalGroups}
                                            activeCategory={categoryFilter}
                                            onSelectCategory={toggleCategoryFilter}
                                            imageVersion={imageVersion}
                                            onSelect={item => openNode(item.targetId)}
                                            onEditImage={id => setPickerTargetId(id)}
                                        />
                                    )}

                                    {categoryFilter && sosGrouped.totalCount === 0 && (
                                        <div className="se-empty">
                                            No systems match category &ldquo;{categoryFilter}&rdquo;.
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <>
                                    {directChildren && directChildren.items.length > 0 && (
                                        <SymmetricCardGroup
                                            heading={directChildren.heading}
                                            items={directChildren.items}
                                            imageVersion={imageVersion}
                                            onSelect={item => openNode(item.targetId)}
                                            onEditImage={id => setPickerTargetId(id)}
                                        />
                                    )}

                                    {exploreByDomains.length > 0 && (
                                        <SymmetricShelf heading="Explore by" count={exploreByDomains.length}>
                                            {exploreByDomains.map(dom => (
                                                <button
                                                    key={dom.key}
                                                    type="button"
                                                    className="se-poster"
                                                    onClick={() => {
                                                        if (dom.items.length === 1) openNode(dom.items[0].targetId);
                                                        else setActiveDomain(dom.key);
                                                    }}
                                                >
                                                    <div className="se-poster-stage">
                                                        <div className="se-poster-illus">
                                                            <TierHeroSchematic tier={dom.tier} />
                                                        </div>
                                                        <span className="se-poster-pill">{dom.count} {dom.count === 1 ? 'item' : 'items'}</span>
                                                    </div>
                                                    <div className="se-poster-meta">
                                                        <div className="se-poster-eyebrow">REALIZATION LAYER</div>
                                                        <div className="se-poster-title">{dom.label}</div>
                                                        <div className="se-poster-desc">
                                                            Explore {dom.label.toLowerCase()} architecture realizing {node.name}.
                                                        </div>
                                                    </div>
                                                </button>
                                            ))}
                                        </SymmetricShelf>
                                    )}

                                    {(!directChildren || directChildren.items.length === 0) && exploreByDomains.length === 0 && (
                                        <div className="se-empty">
                                            No further structural decomposition at this leaf level.
                                        </div>
                                    )}
                                </>
                            )}
                        </>
                    )}

                    {/* ── FUNCTIONS TAB ────────────────────────────────────────── */}
                    {activeTab === 'functions' && (
                        <section className="se-group">
                            <div className="se-group-head">
                                <h2 className="se-group-title">
                                    {node.bucket === 'functional' ? 'Subfunctions' : 'Allocated functions'}
                                </h2>
                                {fnData.totalCount > 0 && (
                                    <input
                                        type="search"
                                        className="se-inline-search"
                                        placeholder={`Search ${fnData.totalCount} functions`}
                                        value={fnSearch}
                                        onChange={e => setFnSearch(e.target.value)}
                                    />
                                )}
                            </div>
                            {flatFunctions.length > 0 ? (
                                <div className="se-grid">
                                    {flatFunctions.map(fn => (
                                        <button
                                            key={fn.id}
                                            type="button"
                                            className="se-card"
                                            onClick={() => openNode(fn.id)}
                                        >
                                            <div className="se-card-thumb">
                                                <TierCardIcon tier="function" />
                                            </div>
                                            <div className="se-card-body">
                                                <div className="se-card-title">{fn.name}</div>
                                                <div className="se-card-sub">
                                                    {fn.allocatedTo ?? fn.kindLabel}
                                                    {fn.children.length > 0 ? ` · ${fn.children.length} sub` : ''}
                                                </div>
                                            </div>
                                            <span className="se-card-chevron">›</span>
                                        </button>
                                    ))}
                                </div>
                            ) : (
                                <div className="se-empty">
                                    {fnSearch.trim()
                                        ? `No functions match "${fnSearch.trim()}".`
                                        : 'No functions are directly allocated to this element.'}
                                </div>
                            )}
                        </section>
                    )}

                    {/* ── INTERFACES TAB ───────────────────────────────────────── */}
                    {activeTab === 'interfaces' && (
                        <section className="se-group">
                            <div className="se-group-head">
                                <h2 className="se-group-title">Interfaces &amp; connections</h2>
                                <button
                                    type="button"
                                    className="se-crosslink"
                                    onClick={() => {
                                        setActiveView({ type: 'interfaces' });
                                        navigate('/interfaces');
                                    }}
                                >
                                    Open full Interfaces table ↗
                                </button>
                            </div>
                            {interfaces.length > 0 ? (
                                <div className="se-table-wrap">
                                    <table className="se-table">
                                        <thead>
                                            <tr>
                                                <th>Port / Interface</th>
                                                <th>Direction</th>
                                                <th>Connected to</th>
                                                <th>Type / Signal</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {interfaces.map(iface => (
                                                <tr key={iface.id}>
                                                    <td className="se-td-strong">{iface.name}</td>
                                                    <td>
                                                        <span className="se-pill">{iface.direction ?? iface.relationType}</span>
                                                    </td>
                                                    <td>
                                                        {iface.peerId ? (
                                                            <button
                                                                type="button"
                                                                className="se-inline-link"
                                                                onClick={() => openNode(iface.peerId!)}
                                                            >
                                                                {iface.peerName ?? iface.peerId} →
                                                            </button>
                                                        ) : (
                                                            <span className="se-muted">—</span>
                                                        )}
                                                    </td>
                                                    <td className="se-muted">{iface.portType ?? iface.flowItem ?? '—'}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            ) : (
                                <div className="se-empty">No ports or interface connections declared directly on this element.</div>
                            )}
                        </section>
                    )}

                    {/* ── VIEWPOINTS TAB (Viewpoints -> Views + Article) ───────── */}
                    {activeTab === 'viewpoints' && (
                        <section className="se-group">
                            {!selectedViewpoint ? (
                                <>
                                    <div className="se-group-head">
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                            <h2 className="se-group-title">Viewpoints</h2>
                                            <span className="se-tab-count">{clubbedViewpoints.length}</span>
                                        </div>
                                        <button
                                            type="button"
                                            className="se-crosslink"
                                            onClick={() => {
                                                setActiveMode('diagram');
                                                setActiveView({ type: 'welcome' });
                                                navigate('/viewpoints');
                                            }}
                                        >
                                            Open full Viewpoints gallery ↗
                                        </button>
                                    </div>

                                    {clubbedViewpoints.length > 0 ? (
                                        <div className="se-vp-grid">
                                            {clubbedViewpoints.map(vp => (
                                                <div
                                                    key={vp.id}
                                                    role="button"
                                                    tabIndex={0}
                                                    className="se-vp-card"
                                                    onClick={() => {
                                                        setSelectedViewpointId(vp.id);
                                                        setActiveSubVp('all');
                                                    }}
                                                    onKeyDown={e => {
                                                        if (e.key === 'Enter' || e.key === ' ') {
                                                            e.preventDefault();
                                                            setSelectedViewpointId(vp.id);
                                                            setActiveSubVp('all');
                                                        }
                                                    }}
                                                >
                                                    <div className="se-vp-card-top">
                                                        <span className="se-vp-card-eyebrow">VIEWPOINT</span>
                                                        <span className="se-poster-pill">
                                                            {vp.views.length} {vp.views.length === 1 ? 'view' : 'views'}
                                                        </span>
                                                    </div>
                                                    <div className="se-vp-card-title">{vp.label}</div>
                                                    <p className="se-vp-card-desc">
                                                        {vp.description || `Explore ${vp.views.length} architectural ${vp.views.length === 1 ? 'view' : 'views'} in the ${vp.label}.`}
                                                    </p>
                                                    {vp.subGroups.length > 1 && (
                                                        <div className="se-poster-tags" style={{ marginTop: 10 }}>
                                                            {vp.subGroups.slice(0, 4).map(sub => (
                                                                <span key={sub.key} className="se-poster-tag">
                                                                    {sub.label} ({sub.count})
                                                                </span>
                                                            ))}
                                                        </div>
                                                    )}
                                                    <div className="se-vp-card-foot">
                                                        <span className="se-vp-card-cta">Browse views →</span>
                                                        {vp.id !== 'other' && (
                                                            <button
                                                                type="button"
                                                                className="se-vp-article"
                                                                onClick={e => {
                                                                    e.stopPropagation();
                                                                    openViewpointArticle(vp.id);
                                                                }}
                                                            >
                                                                Read article ↗
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <div className="se-empty">No viewpoints have linked views at this level yet.</div>
                                    )}
                                </>
                            ) : (
                                /* Drilled into a specific Viewpoint -> shows its Views */
                                <>
                                    <div className="se-group-head">
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                                            <button
                                                type="button"
                                                className="se-back-pill"
                                                onClick={() => setSelectedViewpointId(null)}
                                            >
                                                ← All viewpoints
                                            </button>
                                            <h2 className="se-group-title">{selectedViewpoint.label}</h2>
                                            <span className="se-tab-count">{selectedViewpoint.views.length}</span>
                                        </div>
                                        {selectedViewpoint.id !== 'other' && (
                                            <button
                                                type="button"
                                                className="se-vp-article"
                                                onClick={() => openViewpointArticle(activeSubVp !== 'all' ? activeSubVp : selectedViewpoint.id)}
                                            >
                                                Read viewpoint article ↗
                                            </button>
                                        )}
                                    </div>

                                    {selectedViewpoint.description && (
                                        <p className="se-article-p" style={{ marginBottom: 16 }}>
                                            {selectedViewpoint.description}
                                        </p>
                                    )}

                                    {selectedViewpoint.subGroups.length > 1 && (
                                        <div className="se-subpills">
                                            <button
                                                type="button"
                                                className={`se-subpill ${activeSubVp === 'all' ? 'se-subpill--active' : ''}`}
                                                onClick={() => setActiveSubVp('all')}
                                            >
                                                All ({selectedViewpoint.views.length})
                                            </button>
                                            {selectedViewpoint.subGroups.map(sub => (
                                                <button
                                                    key={sub.key}
                                                    type="button"
                                                    className={`se-subpill ${activeSubVp === sub.key ? 'se-subpill--active' : ''}`}
                                                    onClick={() => setActiveSubVp(sub.key)}
                                                >
                                                    {sub.label} ({sub.count})
                                                </button>
                                            ))}
                                        </div>
                                    )}

                                    <div className="se-grid">
                                        {selectedViewpoint.views
                                            .filter(item => activeSubVp === 'all' || item.subKey === activeSubVp)
                                            .map(({ view: v, subLabel }) => (
                                                <button
                                                    key={`${v.id}-${subLabel ?? ''}`}
                                                    type="button"
                                                    className="se-card se-card--view"
                                                    onClick={() => navigate(diagramUrl(v.diagramType, v.id))}
                                                    title={v.name}
                                                >
                                                    <div className="se-view-badge">{v.diagramType.toUpperCase()}</div>
                                                    <div className="se-card-body">
                                                        {subLabel && <div className="se-poster-eyebrow">{subLabel}</div>}
                                                        <div className="se-card-title">{v.name}</div>
                                                        <div className="se-card-sub">
                                                            {v.kindLabel}{v.elementCount > 0 ? ` · ${v.elementCount} el` : ''}
                                                        </div>
                                                    </div>
                                                    <span className="se-card-chevron">›</span>
                                                </button>
                                            ))}
                                    </div>
                                </>
                            )}
                        </section>
                    )}

                    {/* ── ASSURANCE TAB ────────────────────────────────────────── */}
                    {activeTab === 'assurance' && assurance && (
                        <section className="se-group">
                            <div className="se-group-head">
                                <h2 className="se-group-title">Assurance &amp; traceability</h2>
                                <div className="se-group-actions">
                                    <button
                                        type="button"
                                        className="se-crosslink"
                                        onClick={() => {
                                            setActiveView({ type: 'traceability' });
                                            navigate('/traceability');
                                        }}
                                    >
                                        Traceability Matrix ↗
                                    </button>
                                    <button
                                        type="button"
                                        className="se-crosslink"
                                        onClick={() => {
                                            setActiveMode('dhf');
                                            setActiveView({ type: 'dhf-dashboard' });
                                            navigate('/dhf');
                                        }}
                                    >
                                        Design History File ↗
                                    </button>
                                </div>
                            </div>

                            <div className="se-kpi-row">
                                <div className="se-kpi">
                                    <div className="se-kpi-num">{assurance.requirements.length}</div>
                                    <div className="se-kpi-label">Requirements</div>
                                </div>
                                <div className="se-kpi">
                                    <div className="se-kpi-num">{assurance.hazards.length}</div>
                                    <div className="se-kpi-label">Hazards</div>
                                </div>
                                <div className="se-kpi">
                                    <div className="se-kpi-num">{assurance.verifications.length}</div>
                                    <div className="se-kpi-label">Verifications</div>
                                </div>
                                <div className="se-kpi">
                                    <div className="se-kpi-num">{assurance.soupItems.length}</div>
                                    <div className="se-kpi-label">SOUP items</div>
                                </div>
                                <div className="se-kpi">
                                    <div className="se-kpi-num">{assurance.documents.length}</div>
                                    <div className="se-kpi-label">DHF documents</div>
                                </div>
                            </div>

                            {assurance.traceRows.length > 0 && (
                                <div className="se-table-wrap" style={{ marginTop: 22 }}>
                                    <table className="se-table">
                                        <thead>
                                            <tr>
                                                <th>Need / Hazard</th>
                                                <th>Requirement</th>
                                                <th>Verification</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {assurance.traceRows.slice(0, 20).map(row => (
                                                <tr key={row.id}>
                                                    <td>{row.needOrHazard?.label ?? <span className="se-muted">—</span>}</td>
                                                    <td className="se-td-strong">{row.requirement?.label ?? <span className="se-muted">—</span>}</td>
                                                    <td>{row.verification?.label ?? <span className="se-muted">—</span>}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}

                            {assurance.documents.length > 0 && (
                                <div className="se-dhf-list">
                                    {assurance.documents.map(doc => (
                                        <button
                                            key={doc.id}
                                            type="button"
                                            className="se-card"
                                            onClick={() => {
                                                setActiveMode('dhf');
                                                setActiveView({ type: 'dhf-document', docId: doc.id });
                                                navigate(`/documents/${encodeURIComponent(doc.id)}`);
                                            }}
                                        >
                                            <div className="se-card-body">
                                                <div className="se-card-title">{doc.title}</div>
                                                <div className="se-card-sub">{doc.group || 'Controlled document'}</div>
                                            </div>
                                            <span className="se-crosslink" style={{ fontSize: 12.5 }}>Open ↗</span>
                                        </button>
                                    ))}
                                </div>
                            )}

                            {assuranceTotal === 0 && (
                                <div className="se-empty" style={{ marginTop: 18 }}>
                                    No requirements, hazards, or DHF records are directly attached to this element.
                                </div>
                            )}
                        </section>
                    )}
                </div>
            </main>

            {/* Asset Image Picker Modal */}
            {pickerTargetId && (
                <div className="se-modal-backdrop" onClick={() => setPickerTargetId(null)}>
                    <div className="se-modal" onClick={e => e.stopPropagation()}>
                        <div className="se-modal-head">
                            <h3>Choose image from project assets</h3>
                            <button type="button" className="se-modal-close" onClick={() => setPickerTargetId(null)}>✕</button>
                        </div>
                        {assets.length === 0 ? (
                            <p className="se-muted" style={{ padding: '16px 0' }}>
                                No image files found in <code>assets/</code>. Drop PNG/JPG/SVG files into your project&apos;s <code>assets/</code> folder.
                            </p>
                        ) : (
                            <div className="se-asset-grid">
                                {assets.map(asset => (
                                    <button
                                        key={asset.url}
                                        type="button"
                                        className="se-asset-card"
                                        onClick={() => {
                                            saveImage(pickerTargetId, asset.url);
                                            setImageVersion(v => v + 1);
                                            setPickerTargetId(null);
                                        }}
                                    >
                                        <div className="se-asset-thumb">
                                            <img src={asset.url} alt={asset.name} />
                                        </div>
                                        <span className="se-asset-name">{asset.name}</span>
                                    </button>
                                ))}
                            </div>
                        )}
                        <div className="se-modal-foot">
                            <button
                                type="button"
                                className="se-btn-secondary"
                                onClick={() => {
                                    saveImage(pickerTargetId, null);
                                    setImageVersion(v => v + 1);
                                    setPickerTargetId(null);
                                }}
                            >
                                Use default image
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

/** Apple TV+ / Netflix horizontal scrolling shelf */
function SymmetricShelf({
    heading,
    count,
    children,
}: {
    heading: string;
    count: number;
    children: React.ReactNode;
}) {
    const railRef = useRef<HTMLDivElement>(null);

    const scrollByCards = (dir: -1 | 1) => {
        const el = railRef.current;
        if (!el) return;
        el.scrollBy({ left: dir * Math.max(320, el.clientWidth * 0.75), behavior: 'smooth' });
    };

    return (
        <section className="se-shelf">
            <div className="se-shelf-head">
                <h3 className="se-shelf-title">{heading}</h3>
                <span className="se-shelf-count">{count}</span>
            </div>
            <div className="se-rail-wrap">
                {count > 3 && (
                    <button
                        type="button"
                        className="se-rail-nav se-rail-nav--left"
                        onClick={() => scrollByCards(-1)}
                        aria-label={`Scroll ${heading} left`}
                    >
                        ‹
                    </button>
                )}
                <div ref={railRef} className="se-rail">
                    {children}
                </div>
                {count > 3 && (
                    <button
                        type="button"
                        className="se-rail-nav se-rail-nav--right"
                        onClick={() => scrollByCards(1)}
                        aria-label={`Scroll ${heading} right`}
                    >
                        ›
                    </button>
                )}
            </div>
        </section>
    );
}

/** Renders an Internal or External systems section with smart singleton packing */
function OriginSystemsSection({
    tone,
    label,
    totalCount,
    groups,
    activeCategory,
    onSelectCategory,
    imageVersion,
    onSelect,
    onEditImage,
}: {
    tone: 'internal' | 'external';
    label: string;
    totalCount: number;
    groups: readonly { key: string; label: string; systems: ExploreCardItem[] }[];
    activeCategory: string | null;
    onSelectCategory: (cat: string) => void;
    imageVersion: number;
    onSelect: (item: ExploreCardItem) => void;
    onEditImage: (id: string) => void;
}) {
    const singletons = groups.filter(g => g.systems.length === 1);
    const multiGroups = groups.filter(g => g.systems.length > 1);
    const packSingletons = singletons.length >= 2;
    const standaloneGroups = packSingletons ? multiGroups : groups;
    const packedItems = packSingletons ? singletons.flatMap(g => g.systems) : [];

    return (
        <div className={`se-origin-section ${tone === 'external' ? 'se-origin-section--external' : ''}`}>
            <div className="se-origin-banner">
                <span className={`se-origin-dot se-origin-dot--${tone}`} />
                <span className="se-origin-label">{label}</span>
                <span className="se-tab-count">{totalCount}</span>
            </div>

            {packedItems.length > 0 && (
                <SymmetricShelf heading={tone === 'internal' ? 'Core systems' : 'External systems'} count={packedItems.length}>
                    {packedItems.map(item => (
                        <AppleTvCard
                            key={item.id}
                            item={item}
                            eyebrowOverride={item.categoryLabel}
                            activeCategory={activeCategory}
                            onSelectCategory={onSelectCategory}
                            imageVersion={imageVersion}
                            onSelect={() => onSelect(item)}
                            onEditImage={() => onEditImage(item.targetId)}
                        />
                    ))}
                </SymmetricShelf>
            )}

            {standaloneGroups.map(group => (
                <SymmetricShelf key={group.key} heading={group.label} count={group.systems.length}>
                    {group.systems.map(item => (
                        <AppleTvCard
                            key={item.id}
                            item={item}
                            excludeTag={group.label}
                            activeCategory={activeCategory}
                            onSelectCategory={onSelectCategory}
                            imageVersion={imageVersion}
                            onSelect={() => onSelect(item)}
                            onEditImage={() => onEditImage(item.targetId)}
                        />
                    ))}
                </SymmetricShelf>
            ))}
        </div>
    );
}

/** Apple TV+ / Netflix landscape poster card */
function AppleTvCard({
    item,
    eyebrowOverride,
    excludeTag,
    activeCategory,
    onSelectCategory,
    imageVersion,
    onSelect,
    onEditImage,
}: {
    item: ExploreCardItem;
    eyebrowOverride?: string;
    excludeTag?: string;
    activeCategory?: string | null;
    onSelectCategory?: (cat: string) => void;
    imageVersion: number;
    onSelect: () => void;
    onEditImage: () => void;
}) {
    void imageVersion;
    const img = loadSavedImage(item.id) ?? loadSavedImage(item.targetId);
    const snippet = item.doc || item.subtitle || `${item.kindLabel}${item.childCount > 0 ? ` · ${item.childCount} elements` : ''}`;
    const visibleTags = (item.categories ?? []).filter(cat => cat !== excludeTag);

    return (
        <div className="se-poster-wrap">
            <div
                role="button"
                tabIndex={0}
                className="se-poster"
                onClick={onSelect}
                onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelect();
                    }
                }}
            >
                <div className="se-poster-stage">
                    {img ? (
                        <img src={img} alt={item.name} className="se-poster-img" />
                    ) : (
                        <div className="se-poster-illus">
                            <TierHeroSchematic tier={item.tier} />
                        </div>
                    )}
                    {item.badge && (
                        <span className={`se-poster-badge se-poster-badge--${item.badgeTone ?? 'slate'}`}>
                            {item.badge}
                        </span>
                    )}
                    {item.childCount > 0 && (
                        <span className="se-poster-pill">{item.childCount}</span>
                    )}
                </div>
                <div className="se-poster-meta">
                    <div className="se-poster-eyebrow">{eyebrowOverride ?? item.kindLabel}</div>
                    <div className="se-poster-title">{item.name}</div>
                    <p className="se-poster-desc">{snippet}</p>
                    {visibleTags.length > 0 && (
                        <div className="se-poster-tags">
                            {visibleTags.slice(0, 6).map(cat => {
                                const isActive = activeCategory === cat;
                                return onSelectCategory ? (
                                    <button
                                        key={cat}
                                        type="button"
                                        className={`se-poster-tag se-poster-tag--btn ${isActive ? 'se-poster-tag--active' : ''}`}
                                        title={isActive ? `Clear ${cat} filter` : `Filter by ${cat}`}
                                        onClick={e => {
                                            e.stopPropagation();
                                            onSelectCategory(cat);
                                        }}
                                    >
                                        {cat}
                                    </button>
                                ) : (
                                    <span key={cat} className="se-poster-tag">
                                        {cat}
                                    </span>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>
            <button
                type="button"
                className="se-poster-edit"
                title="Choose image from project assets"
                aria-label={`Choose image for ${item.name}`}
                onClick={e => {
                    e.stopPropagation();
                    onEditImage();
                }}
            >
                {img ? 'Change image' : 'Set image'}
            </button>
        </div>
    );
}

/** Reusable symmetric Apple TV+ shelf for any level's children */
function SymmetricCardGroup({
    heading,
    items,
    imageVersion,
    onSelect,
    onEditImage,
}: {
    heading: string;
    items: readonly ExploreCardItem[];
    imageVersion: number;
    onSelect: (item: ExploreCardItem) => void;
    onEditImage: (id: string) => void;
}) {
    if (items.length === 0) return null;

    return (
        <SymmetricShelf heading={heading} count={items.length}>
            {items.map(item => (
                <AppleTvCard
                    key={item.id}
                    item={item}
                    imageVersion={imageVersion}
                    onSelect={() => onSelect(item)}
                    onEditImage={() => onEditImage(item.targetId)}
                />
            ))}
        </SymmetricShelf>
    );
}
