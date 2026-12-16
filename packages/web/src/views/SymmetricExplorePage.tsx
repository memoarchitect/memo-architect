// ─── MEMO Explore — Symmetric Recursive Architecture Explorer ──────────────────
//
// Implements the exact symmetric recursive structure from:
//   - 01 Architecture/Structure.png
//   - 01 Architecture/Functions.png
//   - 01 Architecture/Hardware.png
//   - 01 Architecture/Software.png
//   - 01 Architecture/Deployment.png
//
// Every level (System of Systems → System → Subsystem → Component →
// Hardware / Software / Deployment / Function) renders the SAME clean,
// symmetric layout:
//   1. Minimalist `MEMO Explore` header + clickable Breadcrumb + Tools + Search
//   2. Hero: Eyebrow + Title + Summary + Cross-links | Right Hero Visual (with assets/ picker)
//   3. 5 Symmetric Tabs: Overview | Functions | Interfaces | Views | Assurance
//   4. Same-layer children under the signature teal bracket (+ `Explore by` Hardware/Software/Deployment)
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MemoModelDTO } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { useScopedModel } from '../store/scoped-model';
import { diagramUrl } from '../router';
import { viewpointDashboardId } from '../dashboard/viewpoint-dashboard';
import {
    exploreAssurance,
    exploreBreadcrumb,
    exploreDirectChildren,
    exploreFunctionsTreeForNode,
    exploreGroupedSystems,
    exploreInterfaces,
    exploreNodeInfo,
    exploreSystemArchitecture,
    exploreViews,
    groupViewsByViewpoint,
    type ExploreCardItem,
    type ExploreFunctionTreeNode,
    type ExploreSubDomain,
    type ExploreTier,
} from '../lib/hierarchy-explore';
import { TierCardIcon, TierHeroSchematic } from './ExploreVisuals';
import './symmetric-explore.css';

type SymmetricTab = 'overview' | 'functions' | 'interfaces' | 'views' | 'assurance';

interface ProjectAsset {
    name: string;
    path: string;
    url: string;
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

const TOOLS_MENU = [
    { label: 'Viewpoints Gallery', path: '/viewpoints', view: { type: 'welcome' as const }, mode: 'diagram' as const },
    { label: 'Model Catalog', path: '/catalog', view: { type: 'welcome' as const }, mode: 'catalog' as const },
    { label: 'Traceability Matrix', path: '/traceability', view: { type: 'traceability' as const } },
    { label: 'Interfaces Table', path: '/interfaces', view: { type: 'interfaces' as const } },
    { label: 'Design History File (DHF)', path: '/dhf', view: { type: 'dhf-dashboard' as const }, mode: 'dhf' as const },
    { label: 'SOUP & Dependencies', path: '/soup', view: { type: 'soup' as const } },
    { label: 'DSM / Dependency Matrix', path: '/dsm', view: { type: 'dsm' as const } },
    { label: 'Validation Rules', path: '/rules', view: { type: 'rules' as const } },
    { label: 'Dashboards', path: '/dashboards', view: { type: 'dashboards' as const } },
];

export function SymmetricExplorePage({ nodeId }: { nodeId: string }) {
    const wholeModel = useModelStore(s => s.model);
    const scopedModel = useScopedModel();
    const model: MemoModelDTO | null = wholeModel ?? scopedModel;
    const validation = useModelStore(s => s.validation);
    const dhfDocuments = useModelStore(s => s.dhfDocuments);
    const setActiveView = useModelStore(s => s.setActiveView);
    const setActiveMode = useModelStore(s => s.setActiveMode);
    const navigate = useNavigate();

    const [activeTab, setActiveTab] = useState<SymmetricTab>('overview');
    const [activeDomain, setActiveDomain] = useState<ExploreSubDomain | null>(null);
    const [originFilter, setOriginFilter] = useState<'all' | 'internal' | 'external'>('all');
    const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
    const [trail, setTrail] = useState<string[]>([]);
    const [fnSearch, setFnSearch] = useState('');
    const [vpFilter, setVpFilter] = useState('all');
    const [toolsOpen, setToolsOpen] = useState(false);

    // Asset image picker state
    const [assets, setAssets] = useState<ProjectAsset[]>([]);
    const [pickerTargetId, setPickerTargetId] = useState<string | null>(null);
    const [imageVersion, setImageVersion] = useState(0);

    // Reset tab & sub-domain cleanly when recursing to a new node
    useEffect(() => {
        setActiveTab('overview');
        setActiveDomain(null);
        setCategoryFilter(null);
        setFnSearch('');
        setVpFilter('all');
    }, [nodeId]);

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

    const node = useMemo(() => (model ? exploreNodeInfo(model, nodeId) : null), [model, nodeId]);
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

    // At System level (or Subsystem/Component): realization domains (Hardware, Software, Deployment)
    const sysArch = useMemo(
        () => (model && node && node.level === 'system' ? exploreSystemArchitecture(model, node.id) : null),
        [model, node],
    );

    // For Subsystem / Component nodes, derive realization domains from their cross-links if any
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

    const viewGroups = useMemo(() => groupViewsByViewpoint(levelViews), [levelViews]);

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

    if (!model || !node) {
        return (
            <div className="se-page" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <p style={{ color: '#64748B', fontSize: 14 }}>Loading architecture…</p>
            </div>
        );
    }

    const heroImageUrl = (() => {
        void imageVersion;
        return loadSavedImage(node.id);
    })();

    const activeDomainObj = activeDomain
        ? exploreByDomains.find(d => d.key === activeDomain) ?? null
        : null;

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
        if (!q) return fnData.tree; // show top-level functions when not searching
        return out.filter(f =>
            f.name.toLowerCase().includes(q)
            || (f.shortId?.toLowerCase().includes(q) ?? false)
            || (f.allocatedTo?.toLowerCase().includes(q) ?? false),
        );
    }, [fnData.tree, fnSearch]);

    const filteredViewGroups = useMemo(() => {
        if (vpFilter === 'all') return viewGroups;
        return viewGroups.filter(g => g.viewpointId === vpFilter);
    }, [viewGroups, vpFilter]);

    const assuranceTotal = assurance
        ? assurance.requirements.length + assurance.hazards.length + assurance.verifications.length + assurance.documents.length
        : 0;

    return (
        <div className="se-page" data-testid="symmetric-explore-page">
            {/* 1. Minimalist MEMO Explore Header (matching Structure.png) */}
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
                    <button type="button" className="se-crumb" onClick={goHome}>Home</button>
                    {breadcrumbs.map((crumb, idx) => {
                        const isLast = idx === breadcrumbs.length - 1 && !activeDomainObj;
                        return (
                            <span key={crumb.id} className="se-crumb-wrap">
                                <span className="se-crumb-sep">/</span>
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
                {/* 2. Symmetric Hero (Left: Eyebrow + Title + Summary + Cross-links | Right: Hero Image) */}
                <section className="se-hero">
                    <div className="se-hero-text">
                        <div className="se-eyebrow">
                            {activeDomainObj ? `${activeDomainObj.label.toUpperCase()} ARCHITECTURE` : node.eyebrow}
                        </div>
                        <h1 className="se-title">
                            {activeDomainObj ? `${node.name} — ${activeDomainObj.label}` : node.name}
                        </h1>
                        <p className="se-summary">
                            {activeDomainObj
                                ? `Explore the ${activeDomainObj.label.toLowerCase()} structure realizing ${node.name}.`
                                : node.summary}
                        </p>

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
                </section>

                {/* 3. Symmetric 5-Tab Bar (Overview | Functions | Interfaces | Views | Assurance) */}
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
                        className={`se-tab ${activeTab === 'views' ? 'se-tab--active' : ''}`}
                        onClick={() => setActiveTab('views')}
                    >
                        Views
                        {levelViews.length > 0 && <span className="se-tab-count">{levelViews.length}</span>}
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
                    {/* ── OVERVIEW TAB ─────────────────────────────────────────── */}
                    {activeTab === 'overview' && (
                        <>
                            {/* Active sub-domain (Hardware / Software / Deployment) */}
                            {activeDomainObj ? (
                                <SymmetricCardGroup
                                    heading={activeDomainObj.label}
                                    items={activeDomainObj.items}
                                    imageVersion={imageVersion}
                                    onSelect={item => openNode(item.targetId)}
                                    onEditImage={id => setPickerTargetId(id)}
                                />
                            ) : node.level === 'sos' && sosGrouped ? (
                                /* SoS Level: 2-level visual hierarchy: Internal / External → Category Lanes → Systems */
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
                                /* System / Subsystem / Component / Hardware / Software / Deployment / Function */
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

                                    {/* `Explore by` Hardware · Software · Deployment (Apple TV+ shelf) */}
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
                                            No further structural decomposition at this leaf level. Use the tabs above to inspect Functions, Interfaces, Views, or Assurance.
                                        </div>
                                    )}
                                </>
                            )}
                        </>
                    )}

                    {/* ── FUNCTIONS TAB (matching Functions.png) ───────────────── */}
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
                                <>
                                    <div className="se-bracket" aria-hidden="true">
                                        <span className="se-bracket-stem" />
                                    </div>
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
                                </>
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
                                <h2 className="se-group-title">Interfaces & connections</h2>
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

                    {/* ── VIEWS TAB (strictly THIS level's views, matching Functions.png) ── */}
                    {activeTab === 'views' && (
                        <section className="se-group">
                            <div className="se-group-head">
                                <h2 className="se-group-title">Linked views</h2>
                                <div className="se-group-actions">
                                    {viewGroups.length > 1 && (
                                        <select
                                            className="se-select"
                                            value={vpFilter}
                                            onChange={e => setVpFilter(e.target.value)}
                                            aria-label="Filter linked views by viewpoint"
                                        >
                                            <option value="all">All viewpoints</option>
                                            {viewGroups.map(g => (
                                                <option key={g.viewpointId} value={g.viewpointId}>
                                                    {g.viewpointLabel} ({g.views.length})
                                                </option>
                                            ))}
                                        </select>
                                    )}
                                    <button
                                        type="button"
                                        className="se-crosslink"
                                        onClick={() => {
                                            setActiveMode('diagram');
                                            setActiveView({ type: 'welcome' });
                                            navigate('/viewpoints');
                                        }}
                                    >
                                        All viewpoints gallery ↗
                                    </button>
                                </div>
                            </div>

                            {filteredViewGroups.length > 0 ? (
                                filteredViewGroups.map(group => (
                                    <div key={group.viewpointId} className="se-vp-block">
                                        <div className="se-vp-head">
                                            <span className="se-vp-title">{group.viewpointLabel}</span>
                                            <span className="se-tab-count">{group.views.length}</span>
                                            {group.viewpointId !== 'other' && (
                                                <button
                                                    type="button"
                                                    className="se-vp-article"
                                                    onClick={() => {
                                                        const dashId = viewpointDashboardId(group.viewpointId);
                                                        setActiveView({ type: 'custom-dashboard', dashboardId: dashId });
                                                        navigate(`/dashboards/${encodeURIComponent(dashId)}`);
                                                    }}
                                                >
                                                    Read viewpoint article ↗
                                                </button>
                                            )}
                                        </div>
                                        <div className="se-bracket" aria-hidden="true">
                                            <span className="se-bracket-stem" />
                                        </div>
                                        <div className="se-grid">
                                            {group.views.map(v => (
                                                <button
                                                    key={v.id}
                                                    type="button"
                                                    className="se-card se-card--view"
                                                    onClick={() => navigate(diagramUrl(v.diagramType, v.id))}
                                                    title={v.name}
                                                >
                                                    <div className="se-view-badge">{v.diagramType.toUpperCase()}</div>
                                                    <div className="se-card-body">
                                                        <div className="se-card-title">{v.name}</div>
                                                        <div className="se-card-sub">
                                                            {v.kindLabel}{v.elementCount > 0 ? ` · ${v.elementCount} el` : ''}
                                                        </div>
                                                    </div>
                                                    <span className="se-card-chevron">›</span>
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                ))
                            ) : (
                                <div className="se-empty">No diagrams are directly linked to this element yet.</div>
                            )}
                        </section>
                    )}

                    {/* ── ASSURANCE TAB (matching 2 Scenario Views.png) ────────── */}
                    {activeTab === 'assurance' && assurance && (
                        <section className="se-group">
                            <div className="se-group-head">
                                <h2 className="se-group-title">Assurance & traceability</h2>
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
                                        key={asset.path}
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
                                Use default icon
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

/**
 * Renders an Internal or External systems section with smart space reuse:
 *   - Singleton categories (1 system each) are packed side-by-side into ONE
 *     compact Apple TV+ row, with each card's eyebrow showing its category.
 *   - Multi-system categories (2+ systems) get their own dedicated shelf.
 */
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
    // Combine singletons into one row whenever there are 2+ singleton categories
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

/** Apple TV+ / Netflix landscape poster card for Systems, Subsystems, Components, etc. */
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
