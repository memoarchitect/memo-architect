import { clinicalProcedures } from '../lib/clinical-procedures';
import { bookLink } from '../lib/book-document';
import { listsBySystem } from '../lib/system-sections';
import { viewWriteup } from '../lib/viewpoint-book';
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
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { documentInRelease, functionalStructure, type DiagramDTO, type MemoElement, type MemoModelDTO, type ViewpointDTO } from '@engine/browser';
import { writeFunctionalWork } from '../lib/functional-authoring';
import { useModelStore, getRegistries, getRelationshipsForElement } from '../store/model-store';
import { isFeatureEnabled } from '../config/feature-flags';
import { AddRelationshipDialog } from '../components/AddRelationshipDialog';
import { DecompositionTree, buildElementDecomposition } from '../components/ui/DecompositionTree';
import { useScopedModel } from '../store/scoped-model';
import { saveDashboard, sendElementCreate } from '../store/ws-client';
import { renderDashboardHtml } from '../dhf/document-renderer';
import { MemoMarkdownView } from '../components/memo-markdown/MemoMarkdownView';
import { LiveDiagramEmbed } from '../components/memo-markdown/LiveDiagramEmbed';
import { DisclosureButton } from '../components/ui/DisclosureButton';
import { ProjectImagePicker } from './ProjectImagePicker';
import { loadSavedImage, resolveElementImageUrl, saveImage, useProjectAssets } from '../lib/explore-images';
import { useBrowserMode } from '../store/browser-mode';
import { ExplorerPanel } from '../components/ExplorerPanel';
import { WorkbenchToolbar } from '../components/WorkbenchToolbar';
import { overviewContent } from '../lib/overview-content';
import { NewDocumentWizard } from '../dhf/NewDocumentWizard';
import { createWorkbenchDocuments } from '../dhf/workbench-documents';
import { isDHF } from '../dhf/template-utils';
import { requestDocumentAdd } from '../store/ws-client';
import { designHistoryFile, documentName } from '../lib/design-history-view';
import { attributeLabel } from '../lib/ontology-labels';
import { releaseDocuments } from '../lib/design-history-view';
import { savedRef } from '../lib/element-refs';
import { diagramUrl, elementUrl } from '../router';
import { viewpointDashboardId } from '../dashboard/viewpoint-dashboard';
import { releaseRecords } from '../lib/releases-view';
import { confirmDocumentDelete } from '../components/confirm-destructive';
import { sortViewpointsByOntologyLayer, stripSharedLabelPrefix } from '../components/ExplorerPanel';
import {
    classifyBucket,
    classifyTier,
    exploreAssurance,
    exploreBreadcrumb,
    exploreDirectChildren,
    exploreFunctionsTreeForNode,
    exploreHardwareOverview,
    exploreBehaviorOverview,
    exploreLogicalOverview,
    exploreSoftwareOverview,
    exploreViewReferences,
    exploreGroupedSystems,
    systemShelves,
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
import { ExplorePosterStage, posterImage, TierCardIcon, TierHeroSchematic } from './ExploreVisuals';
import './symmetric-explore.css';

type AssuranceSubTab =
    | 'user-needs'
    | 'system-reqs'
    | 'software-reqs'
    | 'hardware-reqs'
    | 'risk-analysis'
    | 'verification'
    | 'soup';

type SymmetricTab =
    | 'overview'
    | 'structure'
    | 'capabilities'
    | 'features'
    | 'behavior'
    | 'logical'
    | 'hardware'
    | 'software'
    | 'interfaces'
    | 'relations'
    | 'properties'
    | 'viewpoints'
    | 'assurance'
    | 'documents';

interface ClubbedLevelViewpoint {
    id: string;
    label: string;
    description?: string;
    views: { view: ExploreViewItem; subKey: string; subLabel?: string }[];
    subGroups: { key: string; label: string; count: number }[];
}

const V_CYCLE_PHASES = [
    { key: 'needs', label: 'User Needs & Operational', match: /need|use spec|operational|human factor|usability|clinical|context/i },
    { key: 'reqs-risk', label: 'Requirements & Risk', match: /requirement|risk|hazard|fmea|cyber|security|safety/i },
    { key: 'arch-design', label: 'Architecture & Design', match: /arch|design|interface|icd|sdd|sad|spec/i },
    { key: 'impl-soup', label: 'Implementation & SOUP', match: /soup|software|hardware|impl|bom|third.?party|component/i },
    { key: 'vv', label: 'Verification & Validation', match: /verif|valid|test|trace|matrix|protocol|report/i },
    { key: 'governance', label: 'Release & Governance', match: /.*/ },
] as const;

function classifyVCyclePhase(title: string, group?: string): (typeof V_CYCLE_PHASES)[number] {
    const hay = `${group ?? ''} ${title}`;
    for (const phase of V_CYCLE_PHASES) {
        if (phase.key !== 'governance' && phase.match.test(hay)) return phase;
    }
    return V_CYCLE_PHASES[V_CYCLE_PHASES.length - 1];
}

/** Stable dashboard id for a node's editable Overview Markdown writeup. */
function overviewDashboardId(nodeId: string): string {
    const slug = nodeId
        .replace(/::/g, '-')
        .replace(/[^a-zA-Z0-9_-]+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '')
        .toLowerCase();
    return `overview-${slug}`;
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
    const updateElementField = useModelStore(s => s.updateElementField);
    const updateElementAttribute = useModelStore(s => s.updateElementAttribute);
    const applyEdit = useModelStore(s => s.applyEdit);
    const createRelationship = useModelStore(s => s.createRelationship);
    const removeDhfDocument = useModelStore(s => s.removeDhfDocument);
    const deleteModelElement = useModelStore(s => s.deleteModelElement);
    const connected = useModelStore(s => s.connected);
    const saving = useModelStore(s => s.elementSave);
    const wholeModel = useModelStore(s => s.model);
    const scopedModel = useScopedModel();
    const model: MemoModelDTO | null = wholeModel ?? scopedModel;
    const validation = useModelStore(s => s.validation);
    const dhfDocuments = useModelStore(s => s.dhfDocuments);
    const dhfSettings = useModelStore(s => s.dhfSettings);
    const dashboards = useModelStore(s => s.dashboards);
    const setActiveView = useModelStore(s => s.setActiveView);
    const setActiveMode = useModelStore(s => s.setActiveMode);
    const navigate = useNavigate();
    const location = useLocation();

    // Resolve root starting node automatically when no nodeId is provided
    const resolvedNodeId = useMemo(() => {
        if (nodeId) return nodeId;
        if (!model) return null;
        return exploreRoots(model)[0]?.targetId ?? null;
    }, [nodeId, model]);

    const VALID_TABS: ReadonlySet<SymmetricTab> = useMemo(() => new Set<SymmetricTab>([
        'overview', 'structure', 'capabilities', 'features',
        'behavior', 'logical', 'hardware', 'software', 'interfaces', 'relations', 'properties', 'viewpoints',
        'assurance', 'documents',
    ]), []);

    const [activeTab, setActiveTab] = useState<SymmetricTab>('overview');
    const prevNodeIdRef = useRef<string | null>(resolvedNodeId);
    const [lastArchTab, setLastArchTab] = useState<'behavior' | 'logical' | 'hardware' | 'software' | 'interfaces' | 'relations' | 'properties' | 'viewpoints'>('behavior');
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [assuranceSubTab, setAssuranceSubTab] = useState<AssuranceSubTab>('user-needs');
    const [newDocument, setNewDocument] = useState(false);
    const [newDocStep, setNewDocStep] = useState<'definition' | 'wizard' | null>(null);
    const [defTitle, setDefTitle] = useState('');
    const [defNumber, setDefNumber] = useState('');
    const [defKind, setDefKind] = useState('');
    const [defMode, setDefMode] = useState<'reference' | 'memo'>('reference');
    const [defSaving, setDefSaving] = useState(false);
    const [defError, setDefError] = useState<string | null>(null);
    const addDocument = useModelStore(s => s.addDhfDocument);
    const [docKind, setDocKind] = useState('all');
    const [activeDocPhase, setActiveDocPhase] = useState<string>('all');
    const [docVersion, setDocVersion] = useState<string>('working');
    const [docSourceFilter, setDocSourceFilter] = useState<'all' | 'memo' | 'external'>('all');
    const [docSearch, setDocSearch] = useState('');
    const [structureView, setStructureView] = useState<'cards' | 'table'>('cards');
    const [structureGroupByPkg, setStructureGroupByPkg] = useState(false);
    const [ifaceGroupByPkg, setIfaceGroupByPkg] = useState(false);
    const [hwSection, setHwSection] = useState<'tiles' | 'breakdown' | 'ibd' | 'interfaces' | 'bom' | 'rollups'>('tiles');
    const [hwBomSearch, setHwBomSearch] = useState('');
    const [hwBomGroupByPkg, setHwBomGroupByPkg] = useState(false);
    const [hwRollups, setHwRollups] = useState<{ key: string; agg: 'sum' | 'max' | 'min' | 'avg' }[]>([]);
    const [newRollupKey, setNewRollupKey] = useState('');
    const [newRollupAgg, setNewRollupAgg] = useState<'sum' | 'max' | 'min' | 'avg'>('sum');
    const [logicalSection, setLogicalSection] = useState<'tiles' | 'breakdown' | 'ibd' | 'interfaces'>('tiles');
    const [swSection, setSwSection] = useState<'tiles' | 'modules' | 'breakdown' | 'ibd' | 'interfaces' | 'sbom' | 'rollups' | 'soup' | 'cybersecurity' | 'deployment' | 'containment'>('tiles');
    const browserOpen = useBrowserMode(s => s.systems);
    const explorerTool = (
        activeTab === 'software' && swSection === 'cybersecurity' ? 'cybersecurity'
        : activeTab === 'assurance' && assuranceSubTab === 'risk-analysis' ? 'risk-analysis'
        : 'explore-home'
    );
    const [swSbomSearch, setSwSbomSearch] = useState('');
    const [swSbomGroupByPkg, setSwSbomGroupByPkg] = useState(false);
    const [swRollups, setSwRollups] = useState<{ key: string; agg: 'sum' | 'max' | 'min' | 'avg' }[]>([]);
    const [newSwRollupKey, setNewSwRollupKey] = useState('');
    const [newSwRollupAgg, setNewSwRollupAgg] = useState<'sum' | 'max' | 'min' | 'avg'>('sum');
    const [selectedViewRefId, setSelectedViewRefId] = useState<string | null>(null);
    const [behPage, setBehPage] = useState<'tiles' | 'context' | 'tree' | 'functions' | 'flows' | 'scenarios'>('tiles');
    const [selectedFlowId, setSelectedFlowId] = useState<string | null>(null);
    const [selectedScenarioId, setSelectedScenarioId] = useState<string | null>(null);
    const [pickerCollapsed, setPickerCollapsed] = useState(false);
    useEffect(() => {
        setPickerCollapsed(behPage === 'flows');
    }, [resolvedNodeId, activeTab, behPage]);
    const [behView, setBehView] = useState<'cards' | 'table'>('table');
    const [behGroupByPkg, setBehGroupByPkg] = useState(false);
    const [fnTreeMode, setFnTreeMode] = useState<'tree' | 'diagram'>('tree');
    const [addingFn, setAddingFn] = useState(false);
    const [newFnName, setNewFnName] = useState('');
    const [fnBusy, setFnBusy] = useState(false);
    const [fnError, setFnError] = useState<string | null>(null);
    const [addingCapFeat, setAddingCapFeat] = useState<'capability' | 'feature' | null>(null);
    const [capFeatName, setCapFeatName] = useState('');
    const [capFeatDoc, setCapFeatDoc] = useState('');
    const [capFeatBusy, setCapFeatBusy] = useState(false);
    const [capFeatError, setCapFeatError] = useState<string | null>(null);
    const [expandedFnIds, setExpandedFnIds] = useState<Set<string>>(() => new Set());
    const [docView, setDocView] = useState<'table' | 'cards'>('table');
    const [activeDomain, setActiveDomain] = useState<ExploreSubDomain | null>(null);
    const [originFilter, setOriginFilter] = useState<'all' | 'internal' | 'external'>('all');
    const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
    const [selectedViewpointId, setSelectedViewpointId] = useState<string | null>(null);
    const [activeSubVp, setActiveSubVp] = useState<string>('all');
    const [trail, setTrail] = useState<string[]>([]);
    const [fnSearch, setFnSearch] = useState('');
    const [toolsOpen, setToolsOpen] = useState(false);

    // Inline Jira-style hover-to-edit SysML Hero description state
    const [editingHeroDoc, setEditingHeroDoc] = useState(false);
    const [heroDocDraft, setHeroDocDraft] = useState('');

    // Relations tab filter & inline Add Relation composer state
    const [relTypeFilter, setRelTypeFilter] = useState('all');
    const [relSearch, setRelSearch] = useState('');
    const [addingRelation, setAddingRelation] = useState(false);
    const [newRelType, setNewRelType] = useState('');
    const [newRelDirection, setNewRelDirection] = useState<'outgoing' | 'incoming'>('outgoing');
    const [newRelPeerQuery, setNewRelPeerQuery] = useState('');
    const [newRelPeerId, setNewRelPeerId] = useState('');
    const [relError, setRelError] = useState<string | null>(null);
    const [relSaving, setRelSaving] = useState(false);

    // Inline Properties tab edit state
    const [editingPropKey, setEditingPropKey] = useState<string | null>(null);
    const [propDraft, setPropDraft] = useState('');
    const [addingProp, setAddingProp] = useState(false);
    const [newPropKey, setNewPropKey] = useState('');
    const [newPropVal, setNewPropVal] = useState('');

    // Inline Jira-style hover-to-edit Dashboard Markdown state
    const [editingOverview, setEditingOverview] = useState(false);
    const [overviewDraft, setOverviewDraft] = useState('');
    const [savingOverview, setSavingOverview] = useState(false);
    const [saveError, setSaveError] = useState<string | null>(null);
    const [embedPickerOpen, setEmbedPickerOpen] = useState(false);
    const [embedQuery, setEmbedQuery] = useState('');
    const overviewTextareaRef = useRef<HTMLTextAreaElement>(null);

    // Asset image picker state
    const assets = useProjectAssets();
    const [pickerTargetId, setPickerTargetId] = useState<string | null>(null);
    const [imageVersion, setImageVersion] = useState(0);

    // Navigate to a section by pushing a history entry so Back/Forward step through tabs cleanly
    const navigateToTab = (tab: SymmetricTab) => {
        if (!VALID_TABS.has(tab)) return;
        setActiveTab(tab);
        const params = new URLSearchParams(location.search);
        params.delete('sub');
        params.delete('tab');
        params.delete('domain');
        params.delete('mode');
        if (tab === 'overview') params.delete('section');
        else params.set('section', tab);
        const search = params.toString();
        const nextUrl = `${location.pathname}${search ? `?${search}` : ''}${location.hash}`;
        const curUrl = `${location.pathname}${location.search}${location.hash}`;
        if (nextUrl !== curUrl) {
            navigate(nextUrl);
        }
    };
    // Reset transient sub-page & filters cleanly when recursing to a *different* node
    useEffect(() => {
        prevNodeIdRef.current = resolvedNodeId;
        setActiveDomain(null);
        setCategoryFilter(null);
        setSelectedViewpointId(null);
        setActiveSubVp('all');
        setHwSection('tiles');
        setLogicalSection('tiles');
        setSwSection('tiles');
        setBehPage('tiles');
        setSelectedFlowId(null);
        setSelectedScenarioId(null);
        setDocVersion('working');
        setSelectedViewRefId(null);
        setFnSearch('');
        setEditingOverview(false);
        setEmbedPickerOpen(false);
        setSaveError(null);
        setEditingHeroDoc(false);
        setAddingRelation(false);
        setRelTypeFilter('all');
        setRelSearch('');
        setRelError(null);
        setEditingPropKey(null);
        setAddingProp(false);
    }, [resolvedNodeId]);

    // Sync activeTab (and optional ?sub= deep-link) whenever URL query changes
    useEffect(() => {
        const params = new URLSearchParams(location.search);
        const tab = params.get('tab');
        const fallback = tab === 'functions' ? 'behavior' : tab === 'views' ? 'viewpoints'
            : tab || params.get('domain') || params.get('mode');
        const sec = (params.get('section') || fallback) as SymmetricTab | null;
        const sub = params.get('sub');
        const targetTab: SymmetricTab = sec && VALID_TABS.has(sec)
            ? sec
            : (params.get('mode') === 'documents' ? 'documents' : 'overview');
        setActiveTab(prev => (prev === targetTab ? prev : targetTab));
        if (targetTab === 'behavior' && tab === 'functions') {
            setBehView('table');
            setBehPage('functions');
        }
        if (targetTab === 'software' && sub === 'cybersecurity') {
            setSwSection('cybersecurity');
        }
        if (targetTab === 'assurance' && (sub === 'risk' || sub === 'risk-analysis')) {
            setAssuranceSubTab('risk-analysis');
        }
    }, [location.search, VALID_TABS, resolvedNodeId]);

    const node = useMemo(
        () => (model && resolvedNodeId ? exploreNodeInfo(model, resolvedNodeId) : null),
        [model, resolvedNodeId],
    );
    const breadcrumbs = useMemo(
        () => (model && node ? exploreBreadcrumb(model, node.id, trail) : []),
        [model, node, trail],
    );

    // Keep workspace scope synced to the current SoS / System so linked workbenches stay contextual
    const setWorkspace = useModelStore(s => s.setWorkspace);
    useEffect(() => {
        if (node?.workspaceRoot) {
            setWorkspace(node.workspaceRoot);
        }
    }, [node?.workspaceRoot, setWorkspace]);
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

    // Architecture layers (Hardware, Software, Deployment) at SoS or System level
    const sysArch = useMemo(
        () => (model && node && (node.level === 'system' || node.level === 'sos') ? exploreSystemArchitecture(model, node.id) : null),
        [model, node],
    );

    const hardwareItems = useMemo(() => {
        if (!model || !node) return [];
        if (sysArch && sysArch.hardware.length > 0) return sysArch.hardware;
        if (node.level === 'sos') {
            // Aggregate hardware roots across constituent systems if SoS has none directly
            const seen = new Set<string>();
            const all: ExploreCardItem[] = [];
            for (const g of sosGroupedRaw?.internalGroups ?? []) {
                for (const sys of g.systems) {
                    const arch = exploreSystemArchitecture(model, sys.targetId);
                    for (const hw of arch.hardware) {
                        if (!seen.has(hw.id)) { seen.add(hw.id); all.push(hw); }
                    }
                }
            }
            return all;
        }
        return [];
    }, [model, node, sysArch, sosGroupedRaw]);

    const softwareItems = useMemo(() => {
        if (!model || !node) return [];
        if (sysArch) {
            const combined = [...sysArch.softwareModules, ...sysArch.softwareRuntime, ...sysArch.uiElements];
            if (combined.length > 0) return combined;
        }
        if (node.level === 'sos') {
            const seen = new Set<string>();
            const all: ExploreCardItem[] = [];
            for (const g of sosGroupedRaw?.internalGroups ?? []) {
                for (const sys of g.systems) {
                    const arch = exploreSystemArchitecture(model, sys.targetId);
                    for (const sw of [...arch.softwareModules, ...arch.softwareRuntime, ...arch.uiElements]) {
                        if (!seen.has(sw.id)) { seen.add(sw.id); all.push(sw); }
                    }
                }
            }
            return all;
        }
        return [];
    }, [model, node, sysArch, sosGroupedRaw]);

    // Capabilities & Features contextual to this node PLUS rolled up from its children (grouped by child)
    const { capabilities, featuresList, capabilityGroups, featureGroups } = useMemo(() => {
        type CapFeatGroup = { groupId: string; groupLabel: string; isOwn: boolean; items: MemoElement[] };
        if (!model || !node) {
            return {
                capabilities: [] as MemoElement[],
                featuresList: [] as MemoElement[],
                capabilityGroups: [] as CapFeatGroup[],
                featureGroups: [] as CapFeatGroup[],
            };
        }
        const home = model.workspaceMembership?.home;
        const defOf = model.workspaceMembership?.definitionOf ?? {};
        const byName = (a: MemoElement, b: MemoElement) => (a.attributes?.label || a.name).localeCompare(b.attributes?.label || b.name);

        const matchSetFor = (targetId: string, defId?: string) => {
            const set = new Set<string>([targetId]);
            if (defId) set.add(defId);
            const targetDef = defOf[targetId];
            if (targetDef) set.add(targetDef);
            for (const [usageId, dId] of Object.entries(defOf)) {
                if (set.has(dId)) set.add(usageId);
            }
            return set;
        };

        const collectFor = (targetId: string, defId: string | undefined, allowUnhomed: boolean, includeLevel: boolean) => {
            const matchIds = matchSetFor(targetId, defId);
            const neighbors = new Set<string>();
            for (const rel of model.relationships ?? []) {
                if (matchIds.has(rel.sourceId)) neighbors.add(rel.targetId);
                if (matchIds.has(rel.targetId)) neighbors.add(rel.sourceId);
            }
            const caps: MemoElement[] = [];
            const feats: MemoElement[] = [];
            for (const el of Object.values(model.elements)) {
                let inScope = neighbors.has(el.id);
                if (!inScope && includeLevel) {
                    const h = home?.[el.id];
                    if (h && matchIds.has(h)) inScope = true;
                    else if (allowUnhomed && !h) inScope = true;
                }
                if (!inScope) continue;
                const k = el.kind.toLowerCase();
                if (k.includes('capability')) caps.push(el);
                else if (k === 'feature' || k.includes('systemfeature') || k.includes('productfeature') || k.endsWith('feature')) feats.push(el);
            }
            return { caps: caps.sort(byName), feats: feats.sort(byName) };
        };

        const own = collectFor(node.id, node.definitionId, node.level === 'sos', node.level === 'sos' || node.level === 'system');
        const seenCaps = new Set(own.caps.map(c => c.id));
        const seenFeats = new Set(own.feats.map(f => f.id));

        const capGroups: CapFeatGroup[] = [];
        const featGroups: CapFeatGroup[] = [];
        if (own.caps.length > 0) capGroups.push({ groupId: node.id, groupLabel: node.name, isOwn: true, items: own.caps });
        if (own.feats.length > 0) featGroups.push({ groupId: node.id, groupLabel: node.name, isOwn: true, items: own.feats });

        const childItems = node.level === 'sos' && sosGroupedRaw
            ? sosGroupedRaw.internalGroups.flatMap(g => g.systems)
            : (directChildren?.items ?? []);

        const allCaps = [...own.caps];
        const allFeats = [...own.feats];

        for (const child of childItems) {
            const res = collectFor(child.targetId, defOf[child.targetId], false, true);
            const childCaps = res.caps.filter(c => !seenCaps.has(c.id));
            const childFeats = res.feats.filter(f => !seenFeats.has(f.id));
            if (childCaps.length > 0) {
                childCaps.forEach(c => { seenCaps.add(c.id); allCaps.push(c); });
                capGroups.push({ groupId: child.targetId, groupLabel: child.name, isOwn: false, items: childCaps });
            }
            if (childFeats.length > 0) {
                childFeats.forEach(f => { seenFeats.add(f.id); allFeats.push(f); });
                featGroups.push({ groupId: child.targetId, groupLabel: child.name, isOwn: false, items: childFeats });
            }
        }

        return {
            capabilities: allCaps,
            featuresList: allFeats,
            capabilityGroups: capGroups,
            featureGroups: featGroups,
        };
    }, [model, node, sosGroupedRaw, directChildren]);

    // Architecture now owns Logical, Hardware, and Software tabs directly; keep Structure strictly hierarchical.
    const exploreByDomains = useMemo(
        (): { key: ExploreSubDomain; label: string; count: number; items: ExploreCardItem[]; tier: ExploreTier }[] => [],
        [],
    );

    // Symmetric tabs data
    const fnData = useMemo(
        () => (model && node ? exploreFunctionsTreeForNode(model, node.id) : { tree: [], totalCount: 0 }),
        [model, node],
    );
    const hwOverview = useMemo(
        () => (model && node ? exploreHardwareOverview(model, node.id) : { directBreakdown: [], hardwareIbds: [], hardwareInterfaces: [], bomRows: [] }),
        [model, node],
    );
    const behOverview = useMemo(
        () => (model && node ? exploreBehaviorOverview(model, node.id) : { contextDiagram: null, functionalTree: null, directFunctions: [], functionalFlows: [], clinicalScenarios: [] }),
        [model, node],
    );
    const logicalOverview = useMemo(
        () => (model && node ? exploreLogicalOverview(model, node.id) : { directBreakdown: [], blockDiagram: null, interfaces: [] }),
        [model, node],
    );
    const swOverview = useMemo(
        () => (model && node ? exploreSoftwareOverview(model, node.id) : {
            modules: [],
            directBreakdown: [],
            blockDiagram: null,
            interfaces: [],
            sbomRows: [],
            soupItems: [],
            cybersecurityItems: [],
            deploymentRows: [],
            deploymentDiagram: null,
            containmentItems: [],
            containmentDiagram: null,
            uiScreens: [],
        }),
        [model, node],
    );
    const viewReferences = useMemo(
        () => (model && node ? exploreViewReferences(model, node.id) : []),
        [model, node],
    );

    const interfaces = useMemo(
        () => (model && node ? exploreInterfaces(model, node.id) : []),
        [model, node],
    );

    // All model relationships touching this element, segregated by CANONICAL ONTOLOGY TYPE
    // (e.g. System, Subsystem, Function, Requirement, Hardware, Software, Risk, Verification — never project part-def instance names)
    const relationGroups = useMemo(() => {
        if (!model || !node) return [];
        const matchIds = new Set<string>([node.id]);
        if (node.definitionId) matchIds.add(node.definitionId);
        const defOf = model.workspaceMembership?.definitionOf ?? {};
        for (const [usageId, defId] of Object.entries(defOf)) {
            if (matchIds.has(defId)) matchIds.add(usageId);
        }

        const labelByRelType = new Map<string, string>();
        for (const def of model.registries?.relationships ?? []) {
            labelByRelType.set(def.name, def.label);
            labelByRelType.set(def.name.toLowerCase(), def.label);
        }

        const canonicalTypeOf = (peer: MemoElement | undefined): { key: string; label: string } => {
            if (!peer) return { key: 'other', label: 'Other Elements' };
            const k = peer.kind.toLowerCase();
            if (k.includes('userneed') || k === 'need') return { key: 'user-need', label: 'User Needs' };
            if (k.includes('softwarerequirement')) return { key: 'sw-req', label: 'Software Requirements' };
            if (k.includes('hardwarerequirement')) return { key: 'hw-req', label: 'Hardware Requirements' };
            if (k.includes('requirement')) return { key: 'requirement', label: 'Requirements' };
            if (k.includes('hazard') || k.includes('harm') || k.includes('riskcontrol') || k.includes('failuremode') || k.includes('sequenceofevents')) {
                return { key: 'risk', label: 'Risks & Hazards' };
            }
            if (k.includes('verification') || k.includes('validation') || k.includes('testcase') || k.includes('testrun') || k.includes('test')) {
                return { key: 'verification', label: 'Verification & Validation' };
            }
            if (k.includes('soup')) return { key: 'soup', label: 'SOUP' };
            if (k.includes('capability')) return { key: 'capability', label: 'Capabilities' };
            if (k === 'feature' || k.endsWith('feature')) return { key: 'feature', label: 'Features' };
            if (peer.construct === 'port' || k.includes('port') || k.includes('interface')) {
                return { key: 'interface', label: 'Interfaces & Ports' };
            }

            const bucket = classifyBucket(model, peer);
            const tier = classifyTier(model, peer);
            if (bucket === 'sos') return { key: 'sos', label: 'System of Systems' };
            if (bucket === 'system') return { key: 'system', label: 'Systems' };
            if (tier === 'subsystem') return { key: 'subsystem', label: 'Subsystems' };
            if (bucket === 'logical') return { key: 'component', label: 'Logical Components' };
            if (bucket === 'functional') return { key: 'function', label: 'Functions' };
            if (bucket === 'hardware') return { key: 'hardware', label: 'Hardware' };
            if (bucket === 'software-module' || bucket === 'software-runtime' || bucket === 'ui') {
                return { key: 'software', label: 'Software' };
            }
            if (bucket === 'realization') return { key: 'deployment', label: 'Deployment' };
            if (bucket === 'operational') return { key: 'operational', label: 'Operational Context' };
            return { key: 'other', label: 'Other Elements' };
        };

        const byCanonicalType = new Map<string, {
            type: string;
            label: string;
            rows: {
                id: string;
                relType: string;
                relLabel: string;
                direction: 'outgoing' | 'incoming';
                peerId: string;
                peerName: string;
                peerKind: string;
                peerShortId?: string;
            }[];
        }>();

        const seen = new Set<string>();
        for (const rel of model.relationships ?? []) {
            const isOut = matchIds.has(rel.sourceId);
            const isIn = matchIds.has(rel.targetId);
            if (!isOut && !isIn) continue;
            const direction: 'outgoing' | 'incoming' = isOut ? 'outgoing' : 'incoming';
            const peerId = isOut ? rel.targetId : rel.sourceId;
            if (matchIds.has(peerId)) continue;
            const dedupeKey = `${rel.type}:${direction}:${peerId}`;
            if (seen.has(dedupeKey)) continue;
            seen.add(dedupeKey);

            const peer = model.elements[peerId];
            const canon = canonicalTypeOf(peer);
            const relLabel = labelByRelType.get(rel.type) ?? labelByRelType.get(rel.type.toLowerCase()) ?? rel.type;

            const group = byCanonicalType.get(canon.key) ?? { type: canon.key, label: canon.label, rows: [] };
            group.rows.push({
                id: rel.id,
                relType: rel.type,
                relLabel,
                direction,
                peerId,
                peerName: peer?.attributes?.label || peer?.name || peerId,
                peerKind: peer?.kind || 'Element',
                peerShortId: peer?.shortId,
            });
            byCanonicalType.set(canon.key, group);
        }

        return [...byCanonicalType.values()]
            .map(g => ({ ...g, rows: g.rows.sort((a, b) => a.peerName.localeCompare(b.peerName)) }))
            .sort((a, b) => {
                const aOther = a.type === 'other' || a.label.toLowerCase() === 'other';
                const bOther = b.type === 'other' || b.label.toLowerCase() === 'other';
                if (aOther !== bOther) return aOther ? 1 : -1;
                return a.label.localeCompare(b.label);
            });
    }, [model, node]);

    const totalRelations = useMemo(
        () => relationGroups.reduce((sum, g) => sum + g.rows.length, 0),
        [relationGroups],
    );

    const availableRelTypes = useMemo(() => {
        const defs = model?.registries?.relationships ?? [];
        return [...defs]
            .map(d => ({ name: d.name, label: d.label }))
            .sort((a, b) => a.label.localeCompare(b.label));
    }, [model]);

    const levelViews = useMemo(
        () => (model && node ? exploreViews(model, node.id) : []),
        [model, node],
    );

    const libraryLink = useMemo(() => {
        if (!model || !node || (node.level === 'node' && node.tier !== 'subsystem')) return null;
        const membership = model.workspaceMembership;
        const subsystemId = node.tier === 'subsystem' ? node.id : undefined;
        const systemId = listsBySystem(membership)
            ? node.workspaceRoot ?? membership.home?.[node.id] ?? membership.home?.[node.definitionId ?? '']
            : model.workspaceMembership?.workspaces.find(w => w.scope === 'system')?.root;
        return bookLink(systemId, subsystemId);
    }, [model, node]);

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

    const openElementDetail = (elementId: string) => {
        if (!model?.elements[elementId]) return;
        const workspace = node?.workspaceRoot;
        const query = workspace ? '?' + new URLSearchParams({ workspace: savedRef(model, workspace) }) : '';
        navigate(elementUrl(model.elements[elementId]) + query);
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

    // Contextual releases for the document version selector
    const nodeReleases = useMemo(() => {
        if (!model || !node) return [];
        const all = releaseRecords(model, validation, node.workspaceRoot ?? null);
        if (node.level === 'sos') return all;
        return all.filter(r => !r.item || r.item.id === node.id || r.item.id === node.definitionId);
    }, [model, node, validation]);

    const documentEntries = useMemo(() => {
        if (!model || !node) return [];
        const releaseId = docVersion === 'working' ? '' : docVersion;
        const release = nodeReleases.find(r => r.id === releaseId);
        const systemIds = new Set([node.id, node.definitionId, release?.item?.id].filter((id): id is string => !!id));
        // Use the same definitions, list membership and release revisions as SOUP.
        const records = [...systemIds].flatMap(id => releaseDocuments(model, id, releaseId, undefined).rows);
        const unique = new Map(records.map(row => [row.id, row]));
        const matchesVersion = (doc: { systemId?: string; versionId?: string }) => documentInRelease(doc, {
            systemId: doc.systemId && systemIds.has(doc.systemId) ? doc.systemId : undefined,
            recordId: docVersion, draft: !!release && !release.modelCommit,
        });
        const authored = new Map(dhfDocuments.map(doc => [doc.id, doc]));
        const written = new Map((assurance?.documents ?? []).map(doc => [doc.id, doc]));
        const entries: {
            id: string; title: string; group: string; dhf: boolean; source: 'memo' | 'external';
            phaseKey: string; revision?: string; uri?: string; workbenchId?: string; definitionId?: string;
        }[] = [];
        for (const record of unique.values()) {
            const doc = record.templateId ? authored.get(record.templateId) : undefined;
            if (doc && !matchesVersion(doc)) continue;
            if (doc) written.delete(doc.id);
            const group = record.kind || doc?.group || 'General';
            const rev = record.revisions[0];
            const defEl = model.elements[record.id];
            const displayId = record.number || defEl?.shortId || defEl?.attributes?.providedId || doc?.id || record.name;
            entries.push({
                id: displayId, title: record.title, group,
                dhf: records.some(row => row.id === record.id && row.listed),
                source: doc ? 'memo' : 'external', definitionId: record.id, workbenchId: doc?.id,
                revision: rev?.revision, uri: rev?.uri, phaseKey: classifyVCyclePhase(record.title, group).key,
            });
        }
        for (const doc of written.values()) {
            if (!matchesVersion(doc)) continue;
            entries.push({
                id: doc.id, title: doc.title, group: doc.group || 'General', source: 'memo',
                workbenchId: doc.id, dhf: isDHF(doc.content), phaseKey: classifyVCyclePhase(doc.title, doc.group).key,
            });
        }
        return entries;
    }, [assurance, dhfDocuments, docVersion, nodeReleases, model, node]);

    const documentsByPhase = useMemo(() => {
        return V_CYCLE_PHASES
            .map(phase => ({
                key: phase.key,
                label: phase.label,
                items: documentEntries.filter(e => e.phaseKey === phase.key),
            }))
            .filter(p => p.items.length > 0);
    }, [documentEntries]);

    if (!model || !node) {
        return (
            <div className="se-page" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <p style={{ color: '#64748B', fontSize: 14 }}>Loading architecture…</p>
            </div>
        );
    }

    const heroImageUrl = (() => {
        void imageVersion;
        const sysmlImage = resolveElementImageUrl(model, node.id) ?? resolveElementImageUrl(model, node.definitionId);
        const projectPicture = node.id === exploreRoots(model)[0]?.targetId
            ? assets.find(asset => asset.folder === '')?.url : undefined;
        return sysmlImage ?? loadSavedImage(node.id) ?? projectPicture;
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
                    className="se-visual-edit-icon"
                    onClick={() => setPickerTargetId(node.id)}
                    title={heroImageUrl ? 'Change image' : 'Choose image from project assets'}
                    aria-label={heroImageUrl ? 'Change image' : 'Choose image from project assets'}
                >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 20h9" />
                        <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                    </svg>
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
            : (directChildren?.items.length ?? 0);

    const assuranceTabs: Record<AssuranceSubTab, { title: string; items: MemoElement[]; empty: string; action?: { label: string; onClick: () => void } }> | null = assurance ? {
        'user-needs': {
            title: 'User Needs',
            items: assurance.userNeeds,
            empty: 'No user needs are scoped to this level.',
            action: { label: 'Traceability Matrix ↗', onClick: () => { setActiveView({ type: 'traceability' }); navigate('/traceability'); } },
        },
        'system-reqs': {
            title: 'System Requirements',
            items: assurance.systemRequirements,
            empty: 'No system requirements are scoped to this level.',
            action: { label: 'Traceability Matrix ↗', onClick: () => { setActiveView({ type: 'traceability' }); navigate('/traceability'); } },
        },
        'software-reqs': {
            title: 'Software Requirements',
            items: assurance.softwareRequirements,
            empty: 'No software requirements are scoped to this level.',
            action: { label: 'Traceability Matrix ↗', onClick: () => { setActiveView({ type: 'traceability' }); navigate('/traceability'); } },
        },
        'hardware-reqs': {
            title: 'Hardware Requirements',
            items: assurance.hardwareRequirements,
            empty: 'No hardware requirements are scoped to this level.',
            action: { label: 'Traceability Matrix ↗', onClick: () => { setActiveView({ type: 'traceability' }); navigate('/traceability'); } },
        },
        'risk-analysis': {
            title: 'Risk Analysis',
            items: assurance.riskItems,
            empty: 'No hazards, failure modes, or risk controls are scoped to this level.',
            action: { label: 'Traceability Matrix ↗', onClick: () => { setActiveView({ type: 'traceability' }); navigate('/traceability'); } },
        },
        'verification': {
            title: 'Verification & Validation',
            items: assurance.verifications,
            empty: 'No test cases, test runs, or verification records are scoped to this level.',
            action: { label: 'Traceability Matrix ↗', onClick: () => { setActiveView({ type: 'traceability' }); navigate('/traceability'); } },
        },
        'soup': {
            title: 'SOUP',
            items: assurance.soupItems,
            empty: 'No SOUP components are scoped to this level.',
            action: { label: 'Open SOUP workbench ↗', onClick: () => { setActiveView({ type: 'soup' }); navigate('/soup'); } },
        },
    } : null;
    const assuranceTotal = assuranceTabs ? Object.values(assuranceTabs).reduce((n, t) => n + t.items.length, 0) : 0;
    function openDocument(docId: string, initialMode: 'preview' | 'edit' | 'split' = 'preview') {
        setActiveMode('dhf');
        setActiveView({ type: 'dhf-document', docId, initialMode });
        navigate(`/documents/${encodeURIComponent(docId)}?mode=${initialMode}`);
    }

    function openDiagram(diagram: { id: string; diagramType?: string }) {
        setActiveView({ type: 'diagram', diagramId: diagram.id });
        navigate(`/viewpoints/${encodeURIComponent(diagram.diagramType || 'diagram')}/${encodeURIComponent(diagram.id)}`);
    }

    function renderDiagramList(label: string, diagrams: DiagramDTO[]) {
        const selected = diagrams.find(d => d.id === selectedViewRefId) ?? diagrams[0];
        if (!model || !selected) return <p className="se-muted">No diagrams for this selection.</p>;
        const preview = <InlineDiagramWithWriteup key={selected.id} diagramRef={selected.id}
            model={model} height="560" connected={connected} dhfSettings={dhfSettings} onSaveAttr={updateElementAttribute} />;
        return <section className="se-group">
            {diagrams.length === 1 ? preview : <CollapsibleDiagramPicker label={label}
                items={diagrams.map(d => ({
                    id: d.id, title: d.name || d.id,
                    subtitle: (d.diagramType || 'diagram').toUpperCase() + (d.elementIds?.length ? ' · ' + d.elementIds.length + ' elements' : ''),
                }))}
                activeId={selected.id} collapsed={pickerCollapsed}
                onToggleCollapse={() => setPickerCollapsed(c => !c)} onSelect={id => {
                    setSelectedViewRefId(id);
                    if (window.matchMedia('(max-width: 900px)').matches) setPickerCollapsed(true);
                }}>
                {preview}
            </CollapsibleDiagramPicker>}
        </section>;
    }

    const isArchitectureTab = (['behavior', 'logical', 'hardware', 'software', 'interfaces', 'relations', 'properties', 'viewpoints'] as SymmetricTab[]).includes(activeTab);

    const selectArchTab = (tab: 'behavior' | 'logical' | 'hardware' | 'software' | 'interfaces' | 'relations' | 'properties' | 'viewpoints') => {
        setLastArchTab(tab);
        navigateToTab(tab);
        if (tab === 'behavior') setBehPage('tiles');
        if (tab === 'logical') setLogicalSection('tiles');
        if (tab === 'hardware') setHwSection('tiles');
        if (tab === 'software') setSwSection('tiles');
    };

    const isFunctionNode = node.bucket === 'functional';
    const showLogicalTab = node ? (!isFunctionNode && (node.tier === 'sos' || node.tier === 'system' || node.tier === 'subsystem')) : false;

    const architectureTotal =
        behOverview.directFunctions.length + hwOverview.bomRows.length + swOverview.sbomRows.length + totalRelations + viewReferences.length;

    const article = overviewContent(node.element, node.summary);
    const heroLead = article.summary;
    const selectedViewpoint = selectedViewpointId
        ? clubbedViewpoints.find(vp => vp.id === selectedViewpointId) ?? null
        : null;

    // Drawer visibility is independent of navigation, including browser history.
    const hasHistory = window.history.state?.idx > 0;
    const canGoBack = hasHistory || activeTab !== 'overview' || breadcrumbs.length > 1 || activeDomain !== null;
    const backButton = canGoBack && (
        <button
            type="button"
            className="se-back-btn"
            onClick={() => {
                if (activeTab === 'behavior' && behPage !== 'tiles') {
                    setBehPage('tiles');
                    return;
                }
                if (activeTab === 'logical' && logicalSection !== 'tiles') {
                    setLogicalSection('tiles');
                    return;
                }
                if (activeTab === 'hardware' && hwSection !== 'tiles') {
                    setHwSection('tiles');
                    return;
                }
                if (activeTab === 'software' && swSection !== 'tiles') {
                    setSwSection('tiles');
                    return;
                }
                if (activeTab === 'viewpoints' && selectedViewpointId) {
                    setSelectedViewpointId(null);
                    return;
                }
                if (activeDomain) {
                    setActiveDomain(null);
                    return;
                }
                if (hasHistory) {
                    navigate(-1);
                    return;
                }
                if (activeTab !== 'overview') {
                    navigateToTab('overview');
                    return;
                }
                if (breadcrumbs.length > 1) {
                    openNode(breadcrumbs[breadcrumbs.length - 2].id);
                    return;
                }
            }}
            title="Go back"
            aria-label="Go back"
        >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <line x1="19" y1="12" x2="5" y2="12" />
                <polyline points="12 19 5 12 12 5" />
            </svg>
        </button>
    );

    return (
        <div className="se-page" data-testid="symmetric-explore-page">
            <WorkbenchToolbar explorerTool={explorerTool}
                drawerButton={
                    <button
                        type="button"
                        className={`se-drawer-trigger ${drawerOpen ? 'se-drawer-trigger--open' : ''}`}
                        onClick={() => setDrawerOpen(o => !o)}
                        aria-label={drawerOpen ? 'Close navigation drawer' : 'Open navigation drawer'}
                        aria-expanded={drawerOpen}
                        aria-controls="explorer-sections"
                        title={drawerOpen ? 'Close navigation drawer' : 'Open navigation drawer'}
                    >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <line x1="3" y1="6" x2="21" y2="6" />
                            <line x1="3" y1="12" x2="21" y2="12" />
                            <line x1="3" y1="18" x2="21" y2="18" />
                        </svg>
                    </button>
                }
            />

            {newDocStep === 'definition' && (() => {
                const systemTargetId = node.definitionId || node.id;
                const artifactKinds = model.enumerations?.find(e => e.name === 'ArtifactKind')?.literals ?? [];
                const targetFile = designHistoryFile(model, nodeReleases[0]?.id ?? '', systemTargetId);
                const handleDefSubmit = async (e: React.FormEvent) => {
                    e.preventDefault();
                    if (!defTitle.trim()) return;
                    setDefSaving(true);
                    setDefError(null);
                    try {
                        const res = await requestDocumentAdd({
                            systemId: systemTargetId,
                            file: targetFile,
                            document: {
                                name: documentName(model, defTitle),
                                title: defTitle.trim(),
                                number: defNumber.trim() || undefined,
                                kind: defKind || undefined,
                            },
                        });
                        if (!res.success) {
                            setDefError(res.error ?? 'Could not add DocumentDefinition.');
                            setDefSaving(false);
                            return;
                        }
                        if (defMode === 'memo') {
                            setNewDocStep('wizard');
                            setNewDocument(true);
                        } else {
                            setNewDocStep(null);
                            setDefTitle('');
                            setDefNumber('');
                            setDefKind('');
                        }
                    } catch (err) {
                        setDefError(err instanceof Error ? err.message : String(err));
                    } finally {
                        setDefSaving(false);
                    }
                };
                return (
                    <div
                        className="se-modal-backdrop"
                        role="dialog"
                        aria-modal="true"
                        aria-label="New Document Definition"
                        onClick={ev => { if (ev.target === ev.currentTarget) setNewDocStep(null); }}
                    >
                        <form className="se-modal" onSubmit={ev => void handleDefSubmit(ev)}>
                            <div className="se-modal-head">
                                <div>
                                    <h3 className="se-modal-title">New Document Definition</h3>
                                    <p className="se-muted" style={{ margin: '2px 0 0', fontSize: 12.5 }}>
                                        Registers a <code>DocumentDefinition</code> linked via <code>#InDesignHistoryOf</code> to <strong>{node.name}</strong>.
                                    </p>
                                </div>
                                <button type="button" className="se-drawer-close" aria-label="Close" onClick={() => setNewDocStep(null)}>✕</button>
                            </div>

                            <div className="se-modal-body">
                                <label className="se-field-label">
                                    <span>Title *</span>
                                    <input
                                        className="se-field-input"
                                        required
                                        autoFocus
                                        placeholder="e.g. Software Architecture Specification"
                                        value={defTitle}
                                        onChange={e => setDefTitle(e.target.value)}
                                    />
                                </label>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                                    <label className="se-field-label">
                                        <span>Document Number</span>
                                        <input
                                            className="se-field-input"
                                            placeholder="e.g. DOC-SAS-001"
                                            value={defNumber}
                                            onChange={e => setDefNumber(e.target.value)}
                                        />
                                    </label>
                                    <label className="se-field-label">
                                        <span>Artifact Kind</span>
                                        <select className="se-field-input" value={defKind} onChange={e => setDefKind(e.target.value)}>
                                            <option value="">Not specified</option>
                                            {artifactKinds.map(k => (
                                                <option key={k} value={k}>{attributeLabel(k)}</option>
                                            ))}
                                        </select>
                                    </label>
                                </div>

                                <div className="se-doc-mode-grid">
                                    <button
                                        type="button"
                                        className={`se-doc-mode-card${defMode === 'reference' ? ' is-active' : ''}`}
                                        onClick={() => setDefMode('reference')}
                                    >
                                        <strong>DocumentDefinition (Reference only)</strong>
                                        <span>Record the expected controlled document in the model (content held externally or authored later).</span>
                                    </button>
                                    <button
                                        type="button"
                                        className={`se-doc-mode-card${defMode === 'memo' ? ' is-active' : ''}`}
                                        onClick={() => setDefMode('memo')}
                                    >
                                        <strong>DocumentDefinition + Author in MEMO</strong>
                                        <span>Create the definition and immediately author the Markdown document from a template in MEMO.</span>
                                    </button>
                                </div>

                                {defError && <div className="se-error-inline">{defError}</div>}
                            </div>

                            <div className="se-modal-foot">
                                <span className="se-muted" style={{ fontSize: 11.5, marginRight: 'auto' }}>
                                    Written to <code>{targetFile}</code>
                                </span>
                                <button type="button" className="se-btn-secondary" onClick={() => setNewDocStep(null)}>Cancel</button>
                                <button type="submit" className="se-btn-primary" disabled={defSaving || !defTitle.trim()}>
                                    {defSaving ? 'Saving…' : defMode === 'memo' ? 'Continue to Author Document →' : 'Create DocumentDefinition'}
                                </button>
                            </div>
                        </form>
                    </div>
                );
            })()}

            {newDocument && <NewDocumentWizard
                initialSystemId={node.definitionId || node.id}
                initialVersionId={nodeReleases.find(row => row.id === docVersion && row.item?.id === (node.definitionId || node.id))?.id ?? 'working'} initialDHF={docKind === 'dhf'}
                existingDocs={dhfDocuments} numberingPrefix={dhfSettings.documentNumberingPrefix || 'DOC'}
                onClose={() => { setNewDocument(false); setNewDocStep(null); }}
                onCreate={specs => {
                    const created = createWorkbenchDocuments(dhfDocuments, dhfSettings.documentNumberingPrefix || 'DOC', specs);
                    created.forEach(addDocument);
                    setNewDocument(false);
                    setNewDocStep(null);
                    setDefTitle('');
                    setDefNumber('');
                    setDefKind('');
                    if (created.length) openDocument(created[0].id, 'split');
                }}
            />}
            <div className="se-workspace">
                {browserOpen && <ExplorerPanel browser="catalog" />}
                <aside id="explorer-sections" className="se-drawer-dock" aria-label="Node sections" hidden={!drawerOpen}>
                    <div className="se-drawer-head">
                        {drawerOpen && backButton}
                        <button
                            type="button"
                            className="se-drawer-title se-drawer-title-btn"
                            title={`${node.name} home`}
                            onClick={() => {
                                setActiveDomain(null);
                                setSelectedViewpointId(null);
                                navigateToTab('overview');
                                setDrawerOpen(false);
                            }}
                        >
                            {node.name}
                        </button>
                    </div>
                    <nav className="se-sidenav-list">
                        <button
                            type="button"
                            className={`se-nav-item ${activeTab === 'overview' ? 'se-nav-item--active' : ''}`}
                            onClick={() => { navigateToTab('overview'); setDrawerOpen(false); }}
                        >
                            <span className="se-nav-label">Overview</span>
                        </button>
                        <button
                            type="button"
                            className={`se-nav-item ${activeTab === 'structure' ? 'se-nav-item--active' : ''}`}
                            disabled={structureCount === 0}
                            title={structureCount === 0 ? `No ${structureTabLabel.toLowerCase()} at this level` : undefined}
                            onClick={() => { navigateToTab('structure'); setDrawerOpen(false); }}
                        >
                            <span className="se-nav-label">{structureTabLabel}</span>
                            {structureCount > 0 && <span className="se-tab-count">{structureCount}</span>}
                        </button>
                        {!isFunctionNode && (
                            <>
                                <button
                                    type="button"
                                    className={`se-nav-item ${activeTab === 'capabilities' ? 'se-nav-item--active' : ''}`}
                                    disabled={capabilities.length === 0 && !(connected && !useModelStore.getState().pinned)}
                                    title={capabilities.length === 0 ? 'Add or view capabilities' : undefined}
                                    onClick={() => { navigateToTab('capabilities'); setDrawerOpen(false); }}
                                >
                                    <span className="se-nav-label">Capabilities</span>
                                    {capabilities.length > 0 && <span className="se-tab-count">{capabilities.length}</span>}
                                </button>
                                <button
                                    type="button"
                                    className={`se-nav-item ${activeTab === 'features' ? 'se-nav-item--active' : ''}`}
                                    disabled={featuresList.length === 0 && !(connected && !useModelStore.getState().pinned)}
                                    title={featuresList.length === 0 ? 'Add or view features' : undefined}
                                    onClick={() => { navigateToTab('features'); setDrawerOpen(false); }}
                                >
                                    <span className="se-nav-label">Features</span>
                                    {featuresList.length > 0 && <span className="se-tab-count">{featuresList.length}</span>}
                                </button>
                            </>
                        )}

                        <div className="se-nav-divider" />

                        <button
                            type="button"
                            className={`se-nav-item ${activeTab === 'documents' ? 'se-nav-item--active' : ''}`}
                            onClick={() => { navigateToTab('documents'); setDrawerOpen(false); }}
                        >
                            <span className="se-nav-label">Documents</span>
                            {documentEntries.length > 0 && <span className="se-tab-count">{documentEntries.length}</span>}
                        </button>

                        {/* Architecture — opens horizontal tabs (Behavior, Logical, Hardware, Software, Relations, Properties, View references) */}
                        <button
                            type="button"
                            className={`se-nav-item ${isArchitectureTab ? 'se-nav-item--active' : ''}`}
                            onClick={() => { navigateToTab(lastArchTab); setDrawerOpen(false); }}
                        >
                            <span className="se-nav-label">Architecture</span>
                            {architectureTotal > 0 && <span className="se-tab-count">{architectureTotal}</span>}
                        </button>

                        <button
                            type="button"
                            className={`se-nav-item ${activeTab === 'assurance' ? 'se-nav-item--active' : ''}`}
                            disabled={assuranceTotal === 0}
                            title={assuranceTotal === 0 ? 'No assurance records at this level' : undefined}
                            onClick={() => { navigateToTab('assurance'); setDrawerOpen(false); }}
                        >
                            <span className="se-nav-label">Assurance</span>
                            {assuranceTotal > 0 && <span className="se-tab-count">{assuranceTotal}</span>}
                        </button>
                    </nav>
                </aside>

                <main className="se-main">
                    {(breadcrumbs.length > 1 || activeDomainObj || (!drawerOpen && canGoBack)) && (
                        <div className="se-path">
                            {!drawerOpen && backButton}
                            <nav className="se-breadcrumbs" aria-label="Architecture path">
                                {breadcrumbs.map((crumb, idx) => {
                                    const isLast = idx === breadcrumbs.length - 1 && !activeDomainObj;
                                    return (
                                        <span key={crumb.id} className="se-crumb-wrap">
                                            {idx > 0 && <span className="se-crumb-sep">/</span>}
                                            <button
                                                type="button"
                                                className={`se-crumb${isLast ? ' se-crumb--current' : ''}`}
                                                title={crumb.id === node.id ? `${crumb.name} home` : `Go to ${crumb.name}`}
                                                onClick={() => {
                                                    if (crumb.id === node.id) {
                                                        setActiveDomain(null);
                                                        setSelectedViewpointId(null);
                                                        navigateToTab('overview');
                                                    } else {
                                                        openNode(crumb.id);
                                                    }
                                                }}
                                            >
                                                {crumb.name}
                                            </button>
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
                        </div>
                    )}
                    {/* 3. Symmetric Hero */}
                <section className={activeTab === 'overview' ? 'se-hero se-hero--overview' : 'se-hero'}>
                    <div className="se-hero-text">
                        <div className="se-eyebrow">
                            {activeDomainObj ? `${activeDomainObj.label.toUpperCase()} ARCHITECTURE` : node.eyebrow}
                        </div>
                        <h1 className="se-title">
                            {activeDomainObj ? `${node.name} — ${activeDomainObj.label}` : node.name}
                        </h1>
                        {!activeDomainObj ? (
                            heroLead ? (
                                !editingHeroDoc ? (
                                    <div
                                        className="se-hero-doc-wrap"
                                        onDoubleClick={connected ? () => {
                                            setHeroDocDraft(node.element.attributes?.shortDescription ?? node.element.doc ?? '');
                                            setEditingHeroDoc(true);
                                        } : undefined}
                                    >
                                        <p className="se-summary">{heroLead}</p>
                                        {connected && (
                                            <button
                                                type="button"
                                                className="se-hero-doc-edit"
                                                title="Edit description"
                                                aria-label="Edit description"
                                                onClick={() => {
                                                    setHeroDocDraft(node.element.attributes?.shortDescription ?? node.element.doc ?? '');
                                                    setEditingHeroDoc(true);
                                                }}
                                            >
                                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                    <path d="M12 20h9" />
                                                    <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                                                </svg>
                                            </button>
                                        )}
                                    </div>
                                ) : (
                                    <div className="se-hero-doc-editor">
                                        <textarea
                                            className="se-md-textarea"
                                            style={{ minHeight: 84 }}
                                            value={heroDocDraft}
                                            onChange={e => setHeroDocDraft(e.target.value)}
                                            placeholder="Enter description…"
                                            autoFocus
                                        />
                                        <div className="se-md-editor-actions">
                                            <button
                                                type="button"
                                                className="se-btn-primary"
                                                onClick={() => {
                                                    if (node.element.attributes?.shortDescription !== undefined) {
                                                        updateElementAttribute(node.id, 'shortDescription', heroDocDraft);
                                                    } else {
                                                        updateElementField(node.id, 'doc', heroDocDraft);
                                                    }
                                                    applyEdit(node.id);
                                                    setEditingHeroDoc(false);
                                                }}
                                            >
                                                Save
                                            </button>
                                            <button
                                                type="button"
                                                className="se-btn-secondary"
                                                onClick={() => setEditingHeroDoc(false)}
                                            >
                                                Cancel
                                            </button>
                                        </div>
                                    </div>
                                )
                            ) : null
                        ) : (
                            <p className="se-summary">
                                Explore the {activeDomainObj.label.toLowerCase()} structure realizing {node.name}.
                            </p>
                        )}
                        {activeTab === 'overview' && (() => {
                            const hasClinical = (() => {
                                const c = clinicalProcedures(model);
                                return c.families.length > 0 || c.roots.length > 0 || c.workflows.length > 0;
                            })();
                            if (!hasClinical && !libraryLink) return null;
                            return (
                                <nav className="se-crosslinks" aria-label="Explore spaces">
                                    {hasClinical && (
                                        <Link
                                            className="se-crosslink"
                                            to="/clinical"
                                            onClick={() => { setActiveMode('diagram'); setActiveView({ type: 'clinical' }); }}
                                            title="Explore clinical procedures and workflows"
                                        >
                                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
                                            </svg>
                                            Clinical
                                        </Link>
                                    )}
                                    {libraryLink && (
                                        <Link
                                            className="se-crosslink"
                                            to={libraryLink}
                                            onClick={() => { setActiveMode('diagram'); setActiveView({ type: 'welcome' }); }}
                                            title="Browse viewpoint books"
                                        >
                                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
                                                <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
                                            </svg>
                                            Books
                                        </Link>
                                    )}
                                    <button
                                        type="button"
                                        className="se-crosslink"
                                        title="Toggle System Explorer tree"
                                        onClick={() => {
                                            useModelStore.getState().setExplorerTab('model');
                                            useBrowserMode.setState(s => ({ systems: !s.systems }));
                                        }}
                                    >
                                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                            <rect x="3" y="3" width="7" height="5" rx="1" />
                                            <rect x="14" y="16" width="7" height="5" rx="1" />
                                            <path d="M6.5 8v10.5H14" />
                                        </svg>
                                        System Explorer
                                    </button>
                                </nav>
                            );
                        })()}
                        {saving?.elementId === node.id && (
                            <p className="se-muted" style={{ fontSize: 12, marginTop: 6 }} role="status">{saving.message}</p>
                        )}

                        {!activeDomainObj && node.crossLinks.length > 0 && (
                            <div className="se-crosslinks">
                                {node.crossLinks.slice(0, 3).map(link => (
                                    <button
                                        key={`${link.relation}-${link.targetId}`}
                                        type="button"
                                        className="se-crosslink"
                                        onClick={() => openNode(link.targetId)}
                                    >
                                        {link.label} ↗
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    {activeTab !== 'overview' && visual}
                </section>

                {isArchitectureTab && <SectionTabs label="Architecture" tabs={([
                            ['behavior', 'Behavior', Number(!!behOverview.functionalTree) + behOverview.directFunctions.length + behOverview.functionalFlows.length + behOverview.clinicalScenarios.length],
                            ...(showLogicalTab ? [['logical', 'Logical', logicalOverview.directBreakdown.length] as const] : []),
                            ...(!isFunctionNode ? [
                                ['hardware', 'Hardware', hwOverview.bomRows.length] as const,
                                ['software', 'Software', swOverview.sbomRows.length] as const,
                            ] : []),
                            ['relations', 'Relations', totalRelations],
                            ['properties', 'Properties', Object.keys(node.element.attributes ?? {}).length],
                            ['viewpoints', 'View references', viewReferences.length],
                        ] as readonly (readonly ['behavior' | 'logical' | 'hardware' | 'software' | 'relations' | 'properties' | 'viewpoints', string, number])[])}
                    active={activeTab} onSelect={selectArchTab} />}
                {activeTab === 'assurance' && assuranceTabs && <SectionTabs label="Assurance"
                    tabs={(Object.keys(assuranceTabs) as AssuranceSubTab[]).map(key =>
                        [key, assuranceTabs[key].title, assuranceTabs[key].items.length] as const)}
                    active={assuranceSubTab} onSelect={setAssuranceSubTab} />}

                {/* 4. Tab Content */}
                <div className="se-content">
                    {/* ── OVERVIEW TAB: Editable Dashboard-Style Markdown Article ─── */}
                    {activeTab === 'overview' && (() => {
                        const overviewDashId = overviewDashboardId(node.id);
                        const savedDash = dashboards.find(d => d.id === overviewDashId && d.scope === 'shared')
                            ?? dashboards.find(d => d.id === overviewDashId);
                        const activeMarkdown = savedDash?.content ?? (
                            article.markdown.trim()
                                ? article.markdown
                                : '_No overview article written yet. Hover and click the edit icon to author a Markdown writeup with live embedded views._'
                        );
                        const renderedHtml = renderDashboardHtml(
                            editingOverview ? overviewDraft : activeMarkdown,
                            model,
                            dhfSettings,
                        );
                        const startEdit = () => {
                            setOverviewDraft(savedDash?.content ?? article.markdown);
                            setSaveError(null);
                            setEmbedPickerOpen(false);
                            setEditingOverview(true);
                        };
                        const insertAtCursor = (snippet: string) => {
                            const ta = overviewTextareaRef.current;
                            if (!ta) {
                                setOverviewDraft(prev => prev + snippet);
                                return;
                            }
                            const start = ta.selectionStart ?? ta.value.length;
                            const end = ta.selectionEnd ?? ta.value.length;
                            const next = ta.value.slice(0, start) + snippet + ta.value.slice(end);
                            setOverviewDraft(next);
                            setEmbedPickerOpen(false);
                            requestAnimationFrame(() => {
                                ta.focus();
                                ta.setSelectionRange(start + snippet.length, start + snippet.length);
                            });
                        };
                        const filteredDiagrams = (model.diagrams ?? []).filter(d => {
                            const q = embedQuery.trim().toLowerCase();
                            if (!q) return true;
                            return d.name.toLowerCase().includes(q) || (d.shortId?.toLowerCase().includes(q) ?? false);
                        });
                        const handleSave = async () => {
                            setSavingOverview(true);
                            setSaveError(null);
                            try {
                                await saveDashboard(overviewDashId, savedDash?.scope ?? 'shared', overviewDraft);
                                setEditingOverview(false);
                                setEmbedPickerOpen(false);
                            } catch (err) {
                                setSaveError(err instanceof Error ? err.message : 'Failed to save overview');
                            } finally {
                                setSavingOverview(false);
                            }
                        };

                        return (
                            <div className="se-overview-stack">
                                <div className="se-overview-tiles" role="navigation" aria-label="Explore sections">
                                    <button
                                        type="button"
                                        className="se-overview-tile"
                                        disabled={structureCount === 0}
                                        title={structureCount === 0 ? `No ${structureTabLabel.toLowerCase()} at this level` : undefined}
                                        onClick={() => { navigateToTab('structure'); setDrawerOpen(false); }}
                                    >
                                        <span className="se-overview-tile-icon se-overview-tile-icon--teal" aria-hidden="true">
                                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                                <path d="M12 2 2 7l10 5 10-5-10-5Z" />
                                                <path d="m2 17 10 5 10-5" />
                                                <path d="m2 12 10 5 10-5" />
                                            </svg>
                                        </span>
                                        <span className="se-overview-tile-title">{structureTabLabel}</span>
                                        {structureCount > 0 && <span className="se-overview-tile-count">{structureCount}</span>}
                                    </button>
                                    {!isFunctionNode && (
                                        <>
                                            <button
                                                type="button"
                                                className="se-overview-tile"
                                                disabled={capabilities.length === 0 && !(connected && !useModelStore.getState().pinned)}
                                                title={capabilities.length === 0 ? 'Open Capabilities to add one' : undefined}
                                                onClick={() => { navigateToTab('capabilities'); setDrawerOpen(false); }}
                                            >
                                                <span className="se-overview-tile-icon se-overview-tile-icon--blue" aria-hidden="true">
                                                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                                        <circle cx="12" cy="12" r="9" />
                                                        <circle cx="12" cy="12" r="5" />
                                                        <circle cx="12" cy="12" r="1.5" fill="currentColor" />
                                                    </svg>
                                                </span>
                                                <span className="se-overview-tile-title">Capabilities</span>
                                                {capabilities.length > 0 && <span className="se-overview-tile-count">{capabilities.length}</span>}
                                            </button>
                                            <button
                                                type="button"
                                                className="se-overview-tile"
                                                disabled={featuresList.length === 0 && !(connected && !useModelStore.getState().pinned)}
                                                title={featuresList.length === 0 ? 'Open Features to add one' : undefined}
                                                onClick={() => { navigateToTab('features'); setDrawerOpen(false); }}
                                            >
                                                <span className="se-overview-tile-icon se-overview-tile-icon--violet" aria-hidden="true">
                                                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                                        <path d="m12 3 2.5 5.5L20 11l-5.5 2.5L12 19l-2.5-5.5L4 11l5.5-2.5L12 3Z" />
                                                    </svg>
                                                </span>
                                                <span className="se-overview-tile-title">Features</span>
                                                {featuresList.length > 0 && <span className="se-overview-tile-count">{featuresList.length}</span>}
                                            </button>
                                        </>
                                    )}
                                    <button
                                        type="button"
                                        className="se-overview-tile"
                                        onClick={() => { navigateToTab('documents'); setDrawerOpen(false); }}
                                    >
                                        <span className="se-overview-tile-icon se-overview-tile-icon--amber" aria-hidden="true">
                                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
                                                <path d="M14 2v6h6" />
                                                <path d="M8 13h8" />
                                                <path d="M8 17h6" />
                                            </svg>
                                        </span>
                                        <span className="se-overview-tile-title">Documents</span>
                                        {documentEntries.length > 0 && <span className="se-overview-tile-count">{documentEntries.length}</span>}
                                    </button>
                                    <button
                                        type="button"
                                        className="se-overview-tile"
                                        onClick={() => { navigateToTab(lastArchTab); setDrawerOpen(false); }}
                                    >
                                        <span className="se-overview-tile-icon se-overview-tile-icon--cyan" aria-hidden="true">
                                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                                <rect x="3" y="3" width="7" height="7" rx="1.5" />
                                                <rect x="14" y="3" width="7" height="7" rx="1.5" />
                                                <rect x="14" y="14" width="7" height="7" rx="1.5" />
                                                <rect x="3" y="14" width="7" height="7" rx="1.5" />
                                            </svg>
                                        </span>
                                        <span className="se-overview-tile-title">Architecture</span>
                                        {architectureTotal > 0 && <span className="se-overview-tile-count">{architectureTotal}</span>}
                                    </button>
                                    <button
                                        type="button"
                                        className="se-overview-tile"
                                        disabled={assuranceTotal === 0}
                                        title={assuranceTotal === 0 ? 'No assurance records at this level' : undefined}
                                        onClick={() => { navigateToTab('assurance'); setDrawerOpen(false); }}
                                    >
                                        <span className="se-overview-tile-icon se-overview-tile-icon--emerald" aria-hidden="true">
                                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
                                                <path d="m9 12 2 2 4-4" />
                                            </svg>
                                        </span>
                                        <span className="se-overview-tile-title">Assurance</span>
                                        {assuranceTotal > 0 && <span className="se-overview-tile-count">{assuranceTotal}</span>}
                                    </button>
                                </div>

                                <div className="se-article-layout">
                                <article className="se-article-body">
                                    {!editingOverview ? (
                                        <div
                                            className="se-md-surface"
                                            onDoubleClick={connected ? startEdit : undefined}
                                        >
                                            {connected && (
                                                <button
                                                    type="button"
                                                    className="se-md-edit-icon"
                                                    onClick={startEdit}
                                                    title="Edit overview (Dashboard Markdown)"
                                                    aria-label="Edit overview markdown"
                                                >
                                                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                        <path d="M12 20h9" />
                                                        <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                                                    </svg>
                                                </button>
                                            )}
                                            <MemoMarkdownView
                                                html={renderedHtml}
                                                model={model}
                                                className="se-md-prose"
                                            />
                                        </div>
                                    ) : (
                                        <div className="se-md-editor">
                                            <div className="se-md-editor-head">
                                                <span className="se-md-editor-title">Edit Overview (Dashboard Markdown)</span>
                                                <span className="se-md-editor-hint">Supports headings, lists, tables, and live {'{{diagram:id}}'} embeds</span>
                                            </div>
                                            <textarea
                                                ref={overviewTextareaRef}
                                                className="se-md-textarea"
                                                value={overviewDraft}
                                                onChange={e => setOverviewDraft(e.target.value)}
                                                placeholder="Write an architecture overview in Markdown. Use Embed diagram to insert live views."
                                                rows={14}
                                                autoFocus
                                            />
                                            {saveError && <p className="se-md-error">{saveError}</p>}
                                            <div className="se-md-editor-actions">
                                                <button
                                                    type="button"
                                                    className="se-btn-primary"
                                                    onClick={handleSave}
                                                    disabled={savingOverview}
                                                >
                                                    {savingOverview ? 'Saving…' : 'Save'}
                                                </button>
                                                <button
                                                    type="button"
                                                    className="se-btn-secondary"
                                                    onClick={() => {
                                                        setEditingOverview(false);
                                                        setEmbedPickerOpen(false);
                                                        setSaveError(null);
                                                    }}
                                                    disabled={savingOverview}
                                                >
                                                    Cancel
                                                </button>
                                                <button
                                                    type="button"
                                                    className="se-btn-secondary"
                                                    onClick={() => insertAtCursor(overviewDraft ? '\n\n## ' : '## ')}
                                                >
                                                    + Section
                                                </button>
                                                {(model.diagrams?.length ?? 0) > 0 && (
                                                    <button
                                                        type="button"
                                                        className="se-btn-secondary"
                                                        onClick={() => {
                                                            setEmbedQuery('');
                                                            setEmbedPickerOpen(o => !o);
                                                        }}
                                                    >
                                                        + Embed diagram
                                                    </button>
                                                )}
                                            </div>
                                            {embedPickerOpen && (
                                                <div className="se-embed-picker">
                                                    <input
                                                        type="search"
                                                        className="se-inline-search"
                                                        style={{ width: '100%', marginBottom: 8 }}
                                                        placeholder="Search views to embed live…"
                                                        value={embedQuery}
                                                        onChange={e => setEmbedQuery(e.target.value)}
                                                        autoFocus
                                                    />
                                                    <div className="se-embed-list">
                                                        {filteredDiagrams.slice(0, 40).map(d => (
                                                            <button
                                                                key={d.id}
                                                                type="button"
                                                                className="se-embed-item"
                                                                onClick={() => insertAtCursor(`\n\n{{diagram:${d.id}}}\n`)}
                                                            >
                                                                <span>{d.name}</span>
                                                                {d.shortId && <span className="se-muted">{d.shortId}</span>}
                                                            </button>
                                                        ))}
                                                        {filteredDiagrams.length === 0 && (
                                                            <div className="se-muted" style={{ padding: 8, fontSize: 12.5 }}>No matching views.</div>
                                                        )}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    )}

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

                                {(() => {
                                    const parentCrumb = breadcrumbs.length > 1 ? breadcrumbs[breadcrumbs.length - 2] : null;
                                    const isSoS = node.tier === 'sos';
                                    const childItems = isSoS && sosGrouped
                                        ? sosGrouped.internalGroups.flatMap(g => g.systems)
                                        : (directChildren?.items ?? []);
                                    const branches = childItems.map(item => ({
                                        id: item.targetId,
                                        label: item.name,
                                        children: buildElementDecomposition(model, item.targetId),
                                    }));
                                    const guideLayers = useModelStore.getState().guide?.layers ?? [];
                                    const addTarget = isFeatureEnabled('guide') ? (() => {
                                        if (node.bucket === 'functional') {
                                            const layer = guideLayers.find(l => l.workbench === 'functional')?.name ?? 'layerFunctional';
                                            return { label: '+ Function', layer };
                                        }
                                        if (node.bucket === 'hardware') {
                                            const layer = guideLayers.find(l => l.workbench === 'hardware' || l.name.toLowerCase().includes('hardware'))?.name ?? 'layerHardware';
                                            return { label: '+ Hardware', layer };
                                        }
                                        if (node.bucket === 'software-module' || node.bucket === 'software-runtime') {
                                            const layer = guideLayers.find(l => l.workbench === 'software' || l.name.toLowerCase().includes('software'))?.name ?? 'layerSoftware';
                                            return { label: '+ Software', layer };
                                        }
                                        const layer = guideLayers.find(l => l.workbench === 'logical' || l.name.toLowerCase().includes('logical'))?.name ?? 'layerLogical';
                                        return { label: isSoS ? '+ System' : '+ Component', layer };
                                    })() : null;
                                    if (!parentCrumb && branches.length === 0 && !addTarget) return null;
                                    return (
                                        <section className="se-article-section" aria-label={`${node.name} breakdown`} style={{ marginTop: 28 }}>
                                            <h2 className="se-article-h2">Breakdown</h2>
                                            <DecompositionTree
                                                parent={parentCrumb ? { id: parentCrumb.id, label: parentCrumb.name } : null}
                                                rootLabel={node.name}
                                                branches={branches}
                                                onSelect={id => openNode(id)}
                                                addAction={addTarget ? {
                                                    label: addTarget.label,
                                                    onClick: () => {
                                                        setActiveMode('diagram');
                                                        setActiveView({ type: 'pathway', layer: addTarget.layer });
                                                        navigate(`/method/${encodeURIComponent(addTarget.layer)}`);
                                                    },
                                                } : null}
                                            />
                                        </section>
                                    );
                                })()}
                            </div>
                        );
                    })()}

                    {/* ── SYSTEMS / SUBSYSTEMS / STRUCTURE TAB (Apple TV+ shelves) ── */}
                    {activeTab === 'structure' && (
                        <>
                            {activeDomainObj ? (
                                <SymmetricCardGroup
                                    heading={activeDomainObj.label}
                                    items={activeDomainObj.items}
                                    imageVersion={imageVersion}
                                    viewMode={structureView}
                                    onChangeViewMode={setStructureView}
                                    groupByPackage={structureGroupByPkg}
                                    onChangeGroupByPackage={setStructureGroupByPkg}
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
                                        <div className="se-group-actions">
                                            <ViewModeToggle mode={structureView} onChange={setStructureView} />
                                            {structureView === 'table' && (
                                                <PackageGroupToggle grouped={structureGroupByPkg} onChange={setStructureGroupByPkg} />
                                            )}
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
                                    </div>

                                    {structureView === 'cards' ? (
                                        <>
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
                                        </>
                                    ) : (
                                        <div className="se-rel-groups">
                                            {[
                                                ...((originFilter === 'all' || originFilter === 'internal') && sosGrouped.internalGroups.length > 0
                                                    ? [{ key: 'internal', label: 'Internal systems', groups: sosGrouped.internalGroups }]
                                                    : []),
                                                ...((originFilter === 'all' || originFilter === 'external') && sosGrouped.externalGroups.length > 0
                                                    ? [{ key: 'external', label: 'External systems', groups: sosGrouped.externalGroups }]
                                                    : []),
                                            ].map(section => {
                                                const systems = section.groups.flatMap(g => g.systems.map(sys => ({ sys, groupLabel: g.label })));
                                                const groups: [string, typeof systems][] = structureGroupByPkg
                                                    ? groupByPackagePath(systems, row => row.sys.id)
                                                    : [['', systems]];
                                                return groups.map(([pkg, rows]) => (
                                                    <div key={section.key + pkg} className="se-rel-group">
                                                        <div className="se-rel-group-head">
                                                            <span className="se-vp-title">{section.label}</span>
                                                            {pkg && <PackageHeading label={pkg} />}
                                                            <span className="se-tab-count">{rows.length}</span>
                                                        </div>
                                                        <div className="se-table-wrap">
                                                            <table className="se-table">
                                                                <thead>
                                                                    <tr>
                                                                        <th style={{ width: 120 }}>ID</th>
                                                                        <th style={{ width: 240 }}>Name</th>
                                                                        <th style={{ width: 220 }}>Category</th>
                                                                        <th>Description</th>
                                                                    </tr>
                                                                </thead>
                                                                <tbody>
                                                                    {rows.map(({ sys, groupLabel }) => (
                                                                        <tr key={sys.id}>
                                                                            <td><code>{sys.shortId || '—'}</code></td>
                                                                            <td className="se-td-strong">
                                                                                <button
                                                                                    type="button"
                                                                                    className="se-inline-link"
                                                                                    onClick={() => openNode(sys.targetId)}
                                                                                >
                                                                                    {sys.name}
                                                                                </button>
                                                                            </td>
                                                                            <td>
                                                                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'flex-start' }}>
                                                                                    {(sys.categories && sys.categories.length > 0 ? sys.categories : [groupLabel]).map(cat => (
                                                                                        <button
                                                                                            key={cat}
                                                                                            type="button"
                                                                                            className={`se-pill se-pill-btn${categoryFilter === cat ? ' se-pill--active' : ''}`}
                                                                                            onClick={() => toggleCategoryFilter(cat)}
                                                                                        >
                                                                                            {cat}
                                                                                        </button>
                                                                                    ))}
                                                                                </div>
                                                                            </td>
                                                                            <td className="se-muted">{sys.doc || sys.subtitle || '—'}</td>
                                                                        </tr>
                                                                    ))}
                                                                </tbody>
                                                            </table>
                                                        </div>
                                                    </div>
                                                ));
                                            })}
                                        </div>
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
                                        <>
                                            <div style={{ marginBottom: 20 }}>
                                                <DecompositionTree
                                                    rootLabel={node.name}
                                                    branches={directChildren.items.map(item => ({
                                                        id: item.targetId,
                                                        label: item.name,
                                                        children: buildElementDecomposition(model, item.targetId),
                                                    }))}
                                                    onSelect={id => openNode(id)}
                                                />
                                            </div>
                                            <SymmetricCardGroup
                                                heading={directChildren.heading}
                                                items={directChildren.items}
                                                imageVersion={imageVersion}
                                                viewMode={structureView}
                                                onChangeViewMode={setStructureView}
                                                groupByPackage={structureGroupByPkg}
                                                onChangeGroupByPackage={setStructureGroupByPkg}
                                                onSelect={item => openNode(item.targetId)}
                                                onEditImage={id => setPickerTargetId(id)}
                                            />
                                        </>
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

                    {/* ── CAPABILITIES & FEATURES TABS (grouped by child + inline add) ─── */}
                    {(activeTab === 'capabilities' || activeTab === 'features') && (() => {
                        const isCap = activeTab === 'capabilities';
                        const title = isCap ? 'Capabilities' : 'Features';
                        const groups = isCap ? capabilityGroups : featureGroups;
                        const flat = isCap ? capabilities : featuresList;
                        const canAdd = connected && !useModelStore.getState().pinned;
                        const addKey: 'capability' | 'feature' = isCap ? 'capability' : 'feature';
                        const submitCapFeat = async (e: React.FormEvent) => {
                            e.preventDefault();
                            const trimmed = capFeatName.trim();
                            if (!trimmed) return;
                            const targetFile = flat[0]?.file || node.element.file;
                            if (!targetFile) {
                                setCapFeatError('No writable SysML file found for this element.');
                                return;
                            }
                            setCapFeatBusy(true);
                            setCapFeatError(null);
                            try {
                                const res = await sendElementCreate({
                                    id: '',
                                    name: trimmed,
                                    kind: isCap ? 'OperationalCapability' : 'ProductFeature',
                                    construct: 'part',
                                    file: targetFile,
                                    ...(capFeatDoc.trim() ? { doc: capFeatDoc.trim() } : {}),
                                });
                                if (!res.success) {
                                    setCapFeatError(res.error ?? `Could not create ${addKey}.`);
                                } else {
                                    setCapFeatName('');
                                    setCapFeatDoc('');
                                    setAddingCapFeat(null);
                                }
                            } catch (err) {
                                setCapFeatError(err instanceof Error ? err.message : String(err));
                            } finally {
                                setCapFeatBusy(false);
                            }
                        };
                        const openItem = (el: MemoElement) => {
                            if (isCap) {
                                openNode(el.id);
                            } else {
                                setActiveView({ type: 'feature', featureId: el.id });
                                navigate(`/features/${encodeURIComponent(el.id)}`);
                            }
                        };
                        const addAction = canAdd
                            ? {
                                label: isCap ? '+ Add capability' : '+ Add feature',
                                onClick: () => { setAddingCapFeat(addKey); setCapFeatError(null); },
                            }
                            : undefined;

                        return (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                                {addingCapFeat === addKey && (
                                    <form
                                        onSubmit={e => void submitCapFeat(e)}
                                        style={{
                                            display: 'flex',
                                            flexWrap: 'wrap',
                                            alignItems: 'center',
                                            gap: 8,
                                            padding: '12px 14px',
                                            borderRadius: 10,
                                            border: '1px solid #cbd5e1',
                                            background: '#f8fafc',
                                        }}
                                    >
                                        <input
                                            type="text"
                                            value={capFeatName}
                                            onChange={e => setCapFeatName(e.target.value)}
                                            placeholder={isCap ? 'Capability name…' : 'Feature name…'}
                                            disabled={capFeatBusy}
                                            autoFocus
                                            style={{
                                                flex: '1 1 200px',
                                                padding: '8px 10px',
                                                borderRadius: 7,
                                                border: '1px solid #cbd5e1',
                                                background: '#ffffff',
                                                fontSize: 13.5,
                                            }}
                                        />
                                        <input
                                            type="text"
                                            value={capFeatDoc}
                                            onChange={e => setCapFeatDoc(e.target.value)}
                                            placeholder="Short description (optional)…"
                                            disabled={capFeatBusy}
                                            style={{
                                                flex: '2 1 240px',
                                                padding: '8px 10px',
                                                borderRadius: 7,
                                                border: '1px solid #cbd5e1',
                                                background: '#ffffff',
                                                fontSize: 13.5,
                                            }}
                                        />
                                        <button
                                            type="submit"
                                            disabled={capFeatBusy || !capFeatName.trim()}
                                            style={{
                                                padding: '8px 14px',
                                                borderRadius: 7,
                                                border: 'none',
                                                background: '#0d9488',
                                                color: '#ffffff',
                                                fontWeight: 600,
                                                fontSize: 13.5,
                                                cursor: capFeatBusy ? 'wait' : 'pointer',
                                            }}
                                        >
                                            {capFeatBusy ? 'Adding…' : 'Add'}
                                        </button>
                                        <button
                                            type="button"
                                            disabled={capFeatBusy}
                                            onClick={() => { setAddingCapFeat(null); setCapFeatName(''); setCapFeatDoc(''); setCapFeatError(null); }}
                                            style={{
                                                padding: '8px 12px',
                                                borderRadius: 7,
                                                border: '1px solid #cbd5e1',
                                                background: '#ffffff',
                                                color: '#334155',
                                                fontSize: 13.5,
                                                cursor: 'pointer',
                                            }}
                                        >
                                            Cancel
                                        </button>
                                        {capFeatError && (
                                            <div style={{ width: '100%', color: '#b91c1c', fontSize: 12.5 }}>
                                                {capFeatError}
                                            </div>
                                        )}
                                    </form>
                                )}
                                {groups.length <= 1 ? (
                                    <FilterableElementTable
                                        title={groups.length === 1 && !groups[0].isOwn ? `${title} · ${groups[0].groupLabel}` : title}
                                        items={flat}
                                        emptyMessage={isCap ? 'No capabilities are defined at this level or its children yet.' : 'No features are defined at this level or its children yet.'}
                                        action={addAction}
                                        onSelect={openItem}
                                    />
                                ) : (
                                    groups.map((grp, idx) => (
                                        <FilterableElementTable
                                            key={grp.groupId}
                                            title={grp.isOwn ? `${title} · ${grp.groupLabel}` : grp.groupLabel}
                                            items={grp.items}
                                            emptyMessage=""
                                            action={idx === 0 ? addAction : { label: `Open ${grp.groupLabel} ↗`, onClick: () => openNode(grp.groupId) }}
                                            onSelect={openItem}
                                        />
                                    ))
                                )}
                            </div>
                        );
                    })()}

                    {/* ── BEHAVIOR / FUNCTIONS TAB (Schematic tiles → dedicated Functions / Functional Flows pages) ── */}
                    {activeTab === 'behavior' && (() => {
                        const q = fnSearch.trim().toLowerCase();
                        const oneLevelFns = behOverview.directFunctions.filter(fn =>
                            !q || fn.name.toLowerCase().includes(q) || fn.kindLabel.toLowerCase().includes(q) || (fn.allocatedTo ?? '').toLowerCase().includes(q),
                        );
                        const hasContext = !!behOverview.contextDiagram;
                        const hasFns = behOverview.directFunctions.length > 0;
                        const hasFlows = behOverview.functionalFlows.length > 0;
                        const hasScenarios = behOverview.clinicalScenarios.length > 0;

                        const hasTree = !!behOverview.functionalTree || hasFns;
                        if (behPage === 'tree') {
                            const fnWorkspace = node.workspaceRoot ?? useModelStore.getState().workspace ?? null;
                            const fnStruct = fnWorkspace ? functionalStructure(model, fnWorkspace) : null;
                            const parentCrumb = isFunctionNode && breadcrumbs.length > 1 ? breadcrumbs[breadcrumbs.length - 2] : null;
                            const fnBranches = isFunctionNode
                                ? buildElementDecomposition(model, node.element.id)
                                : behOverview.directFunctions.length > 0
                                    ? behOverview.directFunctions.map(fn => ({
                                        id: fn.id,
                                        label: fn.name,
                                        children: buildElementDecomposition(model, fn.id),
                                    }))
                                    : fnStruct?.root
                                        ? buildElementDecomposition(model, fnStruct.root.id)
                                        : [];
                            const canAddFn = connected && !useModelStore.getState().pinned && Boolean(fnWorkspace);
                            const parentFunctionId = isFunctionNode ? node.element.id : fnStruct?.root?.id;
                            const submitNewFn = async (e: React.FormEvent) => {
                                e.preventDefault();
                                const trimmed = newFnName.trim();
                                if (!trimmed || !fnWorkspace) return;
                                setFnBusy(true);
                                setFnError(null);
                                try {
                                    await writeFunctionalWork(
                                        parentFunctionId
                                            ? { workspace: fnWorkspace, operation: 'system-function', parentFunctionId }
                                            : { workspace: fnWorkspace, operation: 'root' },
                                        trimmed,
                                    );
                                    setNewFnName('');
                                    setAddingFn(false);
                                } catch (err) {
                                    setFnError(err instanceof Error ? err.message : String(err));
                                } finally {
                                    setFnBusy(false);
                                }
                            };
                            const showDiagram = fnTreeMode === 'diagram' && !!behOverview.functionalTree;
                            return (
                                <section className="se-group">
                                    <div className="se-group-head">
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                            <h2 className="se-group-title">Functional tree</h2>
                                        </div>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                            {behOverview.functionalTree && (
                                                <div className="se-segmented" role="tablist" aria-label="Functional tree view">
                                                    <button
                                                        type="button"
                                                        className={`se-seg-btn${!showDiagram ? ' is-active' : ''}`}
                                                        onClick={() => setFnTreeMode('tree')}
                                                    >
                                                        Tree
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className={`se-seg-btn${showDiagram ? ' is-active' : ''}`}
                                                        onClick={() => setFnTreeMode('diagram')}
                                                    >
                                                        Diagram
                                                    </button>
                                                </div>
                                            )}
                                            {showDiagram && behOverview.functionalTree && model.diagrams?.includes(behOverview.functionalTree) && (
                                                <button type="button" className="se-crosslink" onClick={() => openDiagram(behOverview.functionalTree!)}>
                                                    Open in diagram editor ↗
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                    {showDiagram && behOverview.functionalTree ? (
                                        <InlineDiagramWithWriteup
                                            diagramRef={behOverview.functionalTree.id}
                                            model={model}
                                            height="600"
                                            connected={connected}
                                            dhfSettings={dhfSettings}
                                            onSaveAttr={updateElementAttribute}
                                        />
                                    ) : (
                                        <>
                                            <DecompositionTree
                                                parent={parentCrumb ? { id: parentCrumb.id, label: parentCrumb.name } : null}
                                                rootLabel={isFunctionNode ? node.name : (fnStruct?.root?.name ?? node.name)}
                                                branches={fnBranches}
                                                onSelect={id => openNode(id)}
                                                addAction={canAddFn ? {
                                                    label: isFunctionNode ? '+ Subfunction' : '+ Function',
                                                    onClick: () => { setAddingFn(true); setFnError(null); },
                                                } : null}
                                            />
                                            {addingFn && (
                                                <form
                                                    onSubmit={e => void submitNewFn(e)}
                                                    style={{
                                                        marginTop: 14,
                                                        display: 'flex',
                                                        flexWrap: 'wrap',
                                                        alignItems: 'center',
                                                        gap: 8,
                                                        padding: '12px 14px',
                                                        borderRadius: 10,
                                                        border: '1px solid #cbd5e1',
                                                        background: '#f8fafc',
                                                    }}
                                                >
                                                    <input
                                                        type="text"
                                                        value={newFnName}
                                                        onChange={e => setNewFnName(e.target.value)}
                                                        placeholder={isFunctionNode ? 'New subfunction name…' : 'New function name…'}
                                                        disabled={fnBusy}
                                                        autoFocus
                                                        style={{
                                                            flex: '1 1 240px',
                                                            padding: '8px 10px',
                                                            borderRadius: 7,
                                                            border: '1px solid #cbd5e1',
                                                            background: '#ffffff',
                                                            fontSize: 13.5,
                                                        }}
                                                    />
                                                    <button
                                                        type="submit"
                                                        disabled={fnBusy || !newFnName.trim()}
                                                        style={{
                                                            padding: '8px 14px',
                                                            borderRadius: 7,
                                                            border: 'none',
                                                            background: '#0d9488',
                                                            color: '#ffffff',
                                                            fontWeight: 600,
                                                            fontSize: 13.5,
                                                            cursor: fnBusy ? 'wait' : 'pointer',
                                                        }}
                                                    >
                                                        {fnBusy ? 'Adding…' : 'Add'}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={fnBusy}
                                                        onClick={() => { setAddingFn(false); setNewFnName(''); setFnError(null); }}
                                                        style={{
                                                            padding: '8px 12px',
                                                            borderRadius: 7,
                                                            border: '1px solid #cbd5e1',
                                                            background: '#ffffff',
                                                            color: '#334155',
                                                            fontSize: 13.5,
                                                            cursor: 'pointer',
                                                        }}
                                                    >
                                                        Cancel
                                                    </button>
                                                    {fnError && (
                                                        <div style={{ width: '100%', color: '#b91c1c', fontSize: 12.5 }}>
                                                            {fnError}
                                                        </div>
                                                    )}
                                                </form>
                                            )}
                                        </>
                                    )}
                                </section>
                            );
                        }
                        const diagram = behPage === 'context' ? behOverview.contextDiagram : null;
                        if (diagram) {
                            return (
                                <section className="se-group">
                                    <div className="se-group-head">
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                            <h2 className="se-group-title">{diagram.name || 'Context diagram'}</h2>
                                        </div>
                                        {model.diagrams?.includes(diagram) && <button type="button" className="se-crosslink" onClick={() => openDiagram(diagram)}>
                                            Open in diagram editor ↗
                                        </button>}
                                    </div>
                                    <InlineDiagramWithWriteup
                                        diagramRef={diagram.id}
                                        model={model}
                                        height="600"
                                        connected={connected}
                                        dhfSettings={dhfSettings}
                                        onSaveAttr={updateElementAttribute}
                                    />
                                </section>
                            );
                        }

                        if (behPage === 'functions') {
                            // Compute functional hierarchy level for each function (explicit level attribute, else functional ancestor depth)
                            const fnParentMap = new Map<string, string>();
                            for (const rel of model.relationships ?? []) {
                                const rk = (rel.kind ?? '').toLowerCase();
                                if (rk === 'compose' || rk === 'contains' || rk === 'decomposes' || rk === 'subfunction') {
                                    const src = model.elements[rel.sourceId];
                                    const tgt = model.elements[rel.targetId];
                                    if (src && tgt && classifyBucket(model, src) === 'functional' && classifyBucket(model, tgt) === 'functional') {
                                        if (!fnParentMap.has(tgt.id)) fnParentMap.set(tgt.id, src.id);
                                    }
                                }
                            }
                            const levelForFn = (fnId: string): { order: number; label: string } => {
                                const el = model.elements[fnId];
                                if (!el) return { order: 1, label: 'Level 1' };
                                const explicit = (el.attributes?.level || el.attributes?.functionalLevel || '').trim();
                                if (explicit) {
                                    const num = parseInt(explicit.replace(/\D+/g, ''), 10);
                                    return {
                                        order: Number.isFinite(num) ? num : 50,
                                        label: /^\d+$/.test(explicit) ? `Level ${explicit}` : explicit,
                                    };
                                }
                                let depth = 0;
                                let cur: MemoElement | undefined = el;
                                const seen = new Set<string>([el.id]);
                                while (cur) {
                                    const parentId: string | undefined =
                                        (cur.owner && model.elements[cur.owner] && classifyBucket(model, model.elements[cur.owner]) === 'functional'
                                            ? cur.owner
                                            : fnParentMap.get(cur.id));
                                    if (!parentId || seen.has(parentId)) break;
                                    seen.add(parentId);
                                    depth += 1;
                                    cur = model.elements[parentId];
                                }
                                const k = el.kind.toLowerCase();
                                if (depth === 0 && (k.includes('operational') || k.includes('clinical'))) {
                                    return { order: 0, label: 'Level 0 · Operational' };
                                }
                                const lvl = depth + 1;
                                const suffix = lvl === 1 ? ' · Top-level' : lvl === 2 ? ' · Subfunctions' : '';
                                return { order: lvl, label: `Level ${lvl}${suffix}` };
                            };

                            const levelMap = new Map<string, { order: number; label: string; items: typeof oneLevelFns }>();
                            for (const fn of oneLevelFns) {
                                const info = levelForFn(fn.id);
                                const bucket = levelMap.get(info.label) ?? { order: info.order, label: info.label, items: [] };
                                bucket.items.push(fn);
                                levelMap.set(info.label, bucket);
                            }
                            const levelGroups = [...levelMap.values()].sort((a, b) => a.order - b.order || a.label.localeCompare(b.label));

                            const matchesFnTree = (fn: ExploreFunctionTreeNode, query: string): boolean => {
                                if (!query) return true;
                                if (
                                    fn.name.toLowerCase().includes(query)
                                    || fn.kindLabel.toLowerCase().includes(query)
                                    || (fn.allocatedTo ?? '').toLowerCase().includes(query)
                                ) return true;
                                return fn.children.some(child => matchesFnTree(child, query));
                            };

                            const filteredRoots = behOverview.directFunctions.filter(fn => matchesFnTree(fn, q));
                            const allExpandableIds: string[] = [];
                            const collectExpandable = (list: ExploreFunctionTreeNode[]) => {
                                for (const f of list) {
                                    if (f.children.length > 0) {
                                        allExpandableIds.push(f.id);
                                        collectExpandable(f.children);
                                    }
                                }
                            };
                            collectExpandable(filteredRoots);
                            const allExpanded = allExpandableIds.length > 0 && allExpandableIds.every(id => expandedFnIds.has(id));

                            const toggleFnExpand = (id: string) => {
                                setExpandedFnIds(prev => {
                                    const next = new Set(prev);
                                    if (next.has(id)) next.delete(id);
                                    else next.add(id);
                                    return next;
                                });
                            };

                            const flattenTreeRows = (
                                list: ExploreFunctionTreeNode[],
                                depth = 0,
                                out: { fn: ExploreFunctionTreeNode; depth: number; isExpanded: boolean }[] = [],
                            ) => {
                                for (const fn of list) {
                                    if (q && !matchesFnTree(fn, q)) continue;
                                    const hasKids = fn.children.length > 0;
                                    const isExpanded = hasKids && (Boolean(q) || expandedFnIds.has(fn.id));
                                    out.push({ fn, depth, isExpanded });
                                    if (isExpanded) {
                                        flattenTreeRows(fn.children, depth + 1, out);
                                    }
                                }
                                return out;
                            };

                            const renderFnTable = (rows: typeof oneLevelFns) => {
                                const treeRows = flattenTreeRows(rows);
                                return (
                                    <div className="se-table-wrap">
                                        <table className="se-table">
                                            <thead>
                                                <tr>
                                                    <th>Function</th>
                                                    <th style={{ width: 72 }}>Level</th>
                                                    <th style={{ width: 170 }}>Kind</th>
                                                    <th style={{ width: 110 }}>Subfunctions</th>
                                                    <th style={{ width: 220 }}>Allocated to</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {treeRows.map(({ fn, depth, isExpanded }) => {
                                                    const hasKids = fn.children.length > 0;
                                                    return (
                                                        <tr key={`${depth}:${fn.id}`} style={depth > 0 ? { background: depth % 2 === 1 ? '#FAFCFC' : '#FFFFFF' } : undefined}>
                                                            <td className="se-td-strong">
                                                                <div style={{ display: 'flex', alignItems: 'center', gap: 6, paddingLeft: depth * 22 }}>
                                                                    {hasKids ? (
                                                                        <DisclosureButton expanded={isExpanded}
                                                                            onClick={() => toggleFnExpand(fn.id)}
                                                                            aria-label={isExpanded ? `Collapse ${fn.name}` : `Expand ${fn.name}`}
                                                                            title={isExpanded ? 'Collapse subfunctions' : 'Expand subfunctions'}
                                                                            style={{ width: 20, height: 20, flexShrink: 0, cursor: 'pointer' }}
                                                                        />
                                                                    ) : (
                                                                        <span style={{ display: 'inline-block', width: 20, textAlign: 'center', color: '#CBD5E1', flexShrink: 0 }}>
                                                                            {depth > 0 ? '└' : '·'}
                                                                        </span>
                                                                    )}
                                                                    <button type="button" className="se-inline-link" onClick={() => openNode(fn.id)}>
                                                                        {fn.name}
                                                                    </button>
                                                                </div>
                                                            </td>
                                                            <td>
                                                                <span className="se-pill">L{depth + 1}</span>
                                                            </td>
                                                            <td><span className="se-pill">{fn.kindLabel}</span></td>
                                                            <td className="se-muted">{fn.children.length > 0 ? fn.children.length : '—'}</td>
                                                            <td className="se-muted">{fn.allocatedTo || node.name}</td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </div>
                                );
                            };
                            // Immediate parent function (for Function nodes)
                            const immediateParentFn: MemoElement | null = (() => {
                                if (!isFunctionNode) return null;
                                const curEl = node.element;
                                if (curEl.owner && model.elements[curEl.owner] && classifyBucket(model, model.elements[curEl.owner]) === 'functional') {
                                    return model.elements[curEl.owner];
                                }
                                const fromRel = fnParentMap.get(node.id) ?? (node.definitionId ? fnParentMap.get(node.definitionId) : undefined);
                                if (fromRel && model.elements[fromRel]) return model.elements[fromRel];
                                if (breadcrumbs.length > 1) {
                                    const prevCrumb = model.elements[breadcrumbs[breadcrumbs.length - 2].id];
                                    if (prevCrumb && classifyBucket(model, prevCrumb) === 'functional') return prevCrumb;
                                }
                                return null;
                            })();

                            return (
                                <div className="se-sos-hierarchy">
                                    {immediateParentFn && (
                                        <section className="se-group">
                                            <div className="se-group-head">
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                                    <h2 className="se-group-title">Parent function</h2>
                                                </div>
                                            </div>
                                            <div className="se-table-wrap">
                                                <table className="se-table">
                                                    <thead>
                                                        <tr>
                                                            <th>Function</th>
                                                            <th style={{ width: 170 }}>Kind</th>
                                                            <th>Description</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        <tr>
                                                            <td className="se-td-strong">
                                                                <button
                                                                    type="button"
                                                                    className="se-inline-link"
                                                                    onClick={() => openNode(immediateParentFn.id)}
                                                                >
                                                                    {immediateParentFn.attributes?.label || immediateParentFn.name}
                                                                </button>
                                                            </td>
                                                            <td><span className="se-pill">{immediateParentFn.kind}</span></td>
                                                            <td className="se-muted">
                                                                {(immediateParentFn.attributes?.shortDescription || immediateParentFn.doc || '—').replace(/\s+/g, ' ').trim()}
                                                            </td>
                                                        </tr>
                                                    </tbody>
                                                </table>
                                            </div>
                                        </section>
                                    )}
                                <section className="se-group">
                                    <div className="se-group-head">
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                            <h2 className="se-group-title">
                                                {node.bucket === 'functional' ? 'Subfunctions' : 'Allocated functions'}
                                            </h2>
                                            <span className="se-tab-count">{filteredRoots.length}</span>
                                        </div>
                                        <div className="se-group-actions">
                                            <ViewModeToggle mode={behView} onChange={setBehView} />
                                            {behView === 'table' && (
                                                <PackageGroupToggle grouped={behGroupByPkg} onChange={setBehGroupByPkg} />
                                            )}
                                            {behView === 'table' && allExpandableIds.length > 0 && (
                                                <button
                                                    type="button"
                                                    className="se-btn"
                                                    onClick={() => setExpandedFnIds(allExpanded ? new Set() : new Set(allExpandableIds))}
                                                >
                                                    {allExpanded ? 'Collapse all' : 'Expand all'}
                                                </button>
                                            )}
                                            {hasFns && (
                                                <input
                                                    type="search"
                                                    className="se-inline-search"
                                                    placeholder={`Filter ${behOverview.directFunctions.length} functions…`}
                                                    value={fnSearch}
                                                    onChange={e => setFnSearch(e.target.value)}
                                                />
                                            )}
                                        </div>
                                    </div>
                                    {filteredRoots.length > 0 ? (
                                        behView === 'cards' ? (
                                            <div className="se-rel-groups">
                                                {levelGroups.map(grp => (
                                                    <div key={grp.label} className="se-rel-group">
                                                        <div className="se-rel-group-head">
                                                            <span className="se-rel-group-title">{grp.label}</span>
                                                            <span className="se-tab-count">{grp.items.length}</span>
                                                        </div>
                                                        <div className="se-grid">
                                                            {grp.items.map(fn => (
                                                                <button key={fn.id} type="button" className="se-card" onClick={() => openNode(fn.id)}>
                                                                    <div className="se-card-thumb"><TierCardIcon tier="function" /></div>
                                                                    <div className="se-card-body">
                                                                        <div className="se-card-title">{fn.name}</div>
                                                                        <div className="se-card-sub">
                                                                            {fn.kindLabel}{fn.children.length > 0 ? ` · ${fn.children.length} sub` : ''}
                                                                        </div>
                                                                    </div>
                                                                    <span className="se-card-chevron">›</span>
                                                                </button>
                                                            ))}
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        ) : behGroupByPkg ? (
                                            <div className="se-rel-groups">
                                                {groupByPackagePath(filteredRoots, f => f.id).map(([pkgName, rows]) => (
                                                    <div key={pkgName} className="se-rel-group">
                                                        <div className="se-rel-group-head">
                                                            <PackageHeading label={pkgName} />
                                                            <span className="se-tab-count">{rows.length}</span>
                                                        </div>
                                                        {renderFnTable(rows)}
                                                    </div>
                                                ))}
                                            </div>
                                        ) : renderFnTable(filteredRoots)
                                    ) : (
                                        <div className="se-empty">
                                            {fnSearch.trim()
                                                ? `No functions match "${fnSearch.trim()}".`
                                                : `No functions are directly allocated to ${node.name}.`}
                                        </div>
                                    )}
                                </section>
                                </div>
                            );
                        }

                        if (behPage === 'flows') {
                            const activeFlow = behOverview.functionalFlows.find(d => d.id === selectedFlowId)
                                ?? behOverview.functionalFlows[0]
                                ?? null;
                            return (
                                <section className="se-group">
                                    <div className="se-group-head">
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                            <h2 className="se-group-title">Functional flows</h2>
                                            <span className="se-tab-count">{behOverview.functionalFlows.length}</span>
                                        </div>
                                        {activeFlow && model.diagrams?.includes(activeFlow) && (
                                            <button type="button" className="se-crosslink" onClick={() => openDiagram(activeFlow)}>
                                                Open in diagram editor ↗
                                            </button>
                                        )}
                                    </div>
                                    {hasFlows ? (
                                        <CollapsibleDiagramPicker
                                            label="Functional flows"
                                            items={behOverview.functionalFlows.map(d => ({
                                                id: d.id,
                                                title: d.name || d.id,
                                                subtitle: d.diagramType === 'ffd' ? 'Functional flow' : d.diagramType.toUpperCase(),
                                            }))}
                                            activeId={activeFlow?.id ?? null}
                                            collapsed={pickerCollapsed}
                                            onToggleCollapse={() => setPickerCollapsed(c => !c)}
                                            onSelect={id => {
                                                setSelectedFlowId(id);
                                                setPickerCollapsed(true);
                                            }}
                                        >
                                            {activeFlow && (
                                                <InlineDiagramWithWriteup
                                                    key={activeFlow.id}
                                                    diagramRef={activeFlow.id}
                                                    preview={model.diagrams?.includes(activeFlow) ? undefined : activeFlow}
                                                    model={model}
                                                    height="540"
                                                    connected={connected}
                                                    dhfSettings={dhfSettings}
                                                    onSaveAttr={updateElementAttribute}
                                                />
                                            )}
                                        </CollapsibleDiagramPicker>
                                    ) : (
                                        <div className="se-empty">No functional flow diagrams are linked to {node.name} yet.</div>
                                    )}
                                </section>
                            );
                        }

                        if (behPage === 'scenarios') {
                            const activeScenario = behOverview.clinicalScenarios.find(s => s.id === selectedScenarioId)
                                ?? behOverview.clinicalScenarios[0]
                                ?? null;
                            return (
                                <section className="se-group">
                                    <div className="se-group-head">
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                            <h2 className="se-group-title">Clinical scenarios</h2>
                                            <span className="se-tab-count">{behOverview.clinicalScenarios.length}</span>
                                        </div>
                                        {activeScenario?.diagramId ? (
                                            <button
                                                type="button"
                                                className="se-crosslink"
                                                onClick={() => openDiagram({ id: activeScenario.diagramId!, diagramType: activeScenario.diagramType })}
                                            >
                                                Open in diagram editor ↗
                                            </button>
                                        ) : activeScenario && (
                                            <button
                                                type="button"
                                                className="se-crosslink"
                                                onClick={() => {
                                                    setActiveView({ type: 'scenario-editor' });
                                                    navigate('/scenarios');
                                                }}
                                            >
                                                Open Scenario Editor ↗
                                            </button>
                                        )}
                                    </div>
                                    {hasScenarios ? (
                                        <CollapsibleDiagramPicker
                                            label="Clinical scenarios"
                                            items={behOverview.clinicalScenarios.map(sc => ({
                                                id: sc.id,
                                                title: sc.name,
                                                subtitle: `${sc.shortId ? `${sc.shortId} · ` : ''}${sc.diagramId ? (sc.diagramType || 'Scenario diagram') : 'Scenario'}`,
                                            }))}
                                            activeId={activeScenario?.id ?? null}
                                            collapsed={pickerCollapsed}
                                            onToggleCollapse={() => setPickerCollapsed(c => !c)}
                                            onSelect={id => {
                                                setSelectedScenarioId(id);
                                                setPickerCollapsed(true);
                                            }}
                                        >
                                            {activeScenario?.diagramId ? (
                                                <InlineDiagramWithWriteup
                                                    diagramRef={activeScenario.diagramId}
                                                    model={model}
                                                    height="540"
                                                    connected={connected}
                                                    dhfSettings={dhfSettings}
                                                    onSaveAttr={updateElementAttribute}
                                                />
                                            ) : activeScenario ? (
                                                <div className="se-flow-canvas" style={{ padding: 24 }}>
                                                    <h3 style={{ margin: '0 0 8px', fontSize: 16, color: '#0F172A' }}>{activeScenario.name}</h3>
                                                    {activeScenario.doc && (
                                                        <p style={{ margin: '0 0 16px', fontSize: 13.5, color: '#475569', lineHeight: 1.6 }}>{activeScenario.doc}</p>
                                                    )}
                                                    <p className="se-muted" style={{ fontSize: 13 }}>
                                                        No saved scenario diagram is attached to this scenario yet.
                                                    </p>
                                                </div>
                                            ) : null}
                                        </CollapsibleDiagramPicker>
                                    ) : (
                                        <div className="se-empty">No clinical scenarios reference {node.name} or its direct children yet.</div>
                                    )}
                                </section>
                            );
                        }

                        // Default Behavior landing: clean schematic tiles only
                        return (
                            <div className="se-workbench-tiles">
                                {!isFunctionNode && (
                                    <button
                                        type="button"
                                        className={`se-wb-tile${hasContext ? ' is-available' : ' is-disabled'}`}
                                        disabled={!hasContext}
                                        title={hasContext ? `View ${behOverview.contextDiagram!.name || 'Context diagram'}` : 'No context diagram defined for this system'}
                                        onClick={() => setBehPage('context')}
                                    >
                                        <div className="se-wb-schematic" aria-hidden="true">
                                            <svg viewBox="0 0 180 78" fill="none">
                                                <circle cx="24" cy="24" r="9" fill="#F8FAFC" stroke="#64748B" strokeWidth="1.2" />
                                                <circle cx="24" cy="54" r="9" fill="#F8FAFC" stroke="#64748B" strokeWidth="1.2" />
                                                <rect x="64" y="20" width="52" height="38" rx="6" fill="#DBEAFE" stroke="#3B82F6" strokeWidth="1.3" />
                                                <rect x="138" y="16" width="28" height="16" rx="3" fill="#F8FAFC" stroke="#64748B" strokeWidth="1.2" />
                                                <rect x="138" y="46" width="28" height="16" rx="3" fill="#F8FAFC" stroke="#64748B" strokeWidth="1.2" />
                                                <path d="M33 24L64 33M33 54L64 45M116 33L138 24M116 45L138 54" stroke="#0D9488" strokeWidth="1.2" />
                                            </svg>
                                        </div>
                                        <div className="se-wb-tile-title">Context diagram</div>
                                        <div className="se-wb-tile-sub">
                                            {hasContext ? (behOverview.contextDiagram!.name || 'View system context') : 'No context diagram defined'}
                                        </div>
                                    </button>
                                )}

                                {(() => {
                                    const canAddFunctions = !hasTree && connected && !useModelStore.getState().pinned && Boolean(node.workspaceRoot ?? useModelStore.getState().workspace);
                                    return (
                                        <button
                                            type="button"
                                            className={`se-wb-tile${hasTree || canAddFunctions ? ' is-available' : ' is-disabled'}`}
                                            disabled={!hasTree && !canAddFunctions}
                                            title={hasTree ? `View functional tree for ${node.name}` : canAddFunctions ? `Open functional tree to add functions for ${node.name}` : 'No child functions modeled yet'}
                                            onClick={() => {
                                                setFnTreeMode('tree');
                                                setBehPage('tree');
                                            }}
                                        >
                                            <div className="se-wb-schematic" aria-hidden="true">
                                                <svg viewBox="0 0 180 78" fill="none">
                                                    <rect x="64" y="8" width="52" height="18" rx="4" fill="#EFF6FF" stroke="#64748B" strokeWidth="1.2" />
                                                    <path d="M90 26V38M34 38H146M34 38V48M90 38V48M146 38V48" stroke="#94A3B8" strokeWidth="1.2" />
                                                    <rect x="12" y="48" width="44" height="18" rx="4" fill="#F0FDFA" stroke="#0D9488" strokeWidth="1.2" />
                                                    <rect x="68" y="48" width="44" height="18" rx="4" fill="#F0FDFA" stroke="#0D9488" strokeWidth="1.2" />
                                                    <rect x="124" y="48" width="44" height="18" rx="4" fill="#F0FDFA" stroke="#0D9488" strokeWidth="1.2" />
                                                </svg>
                                            </div>
                                            <div className="se-wb-tile-title">Functional tree</div>
                                            <div className="se-wb-tile-sub">
                                                {behOverview.functionalTree ? 'View function decomposition' : (hasFns
                                                    ? isFunctionNode
                                                        ? `${behOverview.directFunctions.length} child ${behOverview.directFunctions.length === 1 ? 'subfunction' : 'subfunctions'}`
                                                        : `${behOverview.directFunctions.length} top-level ${behOverview.directFunctions.length === 1 ? 'function' : 'functions'}`
                                                    : canAddFunctions ? '+ Add functions' : 'Not modeled yet')}
                                            </div>
                                        </button>
                                    );
                                })()}

                                {!isFunctionNode && (
                                    <button
                                        type="button"
                                        className={`se-wb-tile${hasFns ? ' is-available' : ' is-disabled'}`}
                                        disabled={!hasFns}
                                        title={hasFns ? `View functions allocated to ${node.name}` : 'No functions allocated to this element yet'}
                                        onClick={() => {
                                            setBehView('table');
                                            setBehPage('functions');
                                        }}
                                    >
                                        <div className="se-wb-schematic" aria-hidden="true">
                                            <svg viewBox="0 0 180 78" fill="none">
                                                <rect x="14" y="14" width="50" height="14" rx="4" fill="#F0FDFA" stroke="#0D9488" strokeWidth="1.2" />
                                                <rect x="14" y="34" width="50" height="14" rx="4" fill="#F0FDFA" stroke="#0D9488" strokeWidth="1.2" />
                                                <rect x="14" y="54" width="50" height="14" rx="4" fill="#F0FDFA" stroke="#0D9488" strokeWidth="1.2" />
                                                <path d="M64 21H104M64 41H104M64 61H104" stroke="#94A3B8" strokeWidth="1.2" strokeDasharray="3 2" />
                                                <path d="M100 37L105 41L100 45" stroke="#0D9488" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
                                                <rect x="108" y="18" width="58" height="44" rx="6" fill="#EFF6FF" stroke="#3B82F6" strokeWidth="1.3" />
                                                <line x1="118" y1="36" x2="156" y2="36" stroke="#64748B" strokeWidth="1.8" strokeLinecap="round" />
                                                <line x1="124" y1="45" x2="150" y2="45" stroke="#94A3B8" strokeWidth="1.6" strokeLinecap="round" />
                                            </svg>
                                        </div>
                                        <div className="se-wb-tile-title">Allocated functions</div>
                                        <div className="se-wb-tile-sub">
                                            {hasFns ? `${behOverview.directFunctions.length} allocated to ${node.name}` : 'None allocated yet'}
                                        </div>
                                    </button>
                                )}

                                <button
                                    type="button"
                                    className={`se-wb-tile${hasFlows ? ' is-available' : ' is-disabled'}`}
                                    disabled={!hasFlows}
                                    title={hasFlows ? 'Open functional flows explorer' : 'No functional flow diagrams linked yet'}
                                    onClick={() => {
                                        setSelectedFlowId(behOverview.functionalFlows[0]?.id ?? null);
                                        setBehPage('flows');
                                    }}
                                >
                                    <div className="se-wb-schematic" aria-hidden="true">
                                        <svg viewBox="0 0 180 78" fill="none">
                                            <rect x="12" y="28" width="38" height="22" rx="5" fill="#EFF6FF" stroke="#3B82F6" strokeWidth="1.2" />
                                            <rect x="71" y="28" width="38" height="22" rx="5" fill="#F0FDFA" stroke="#0D9488" strokeWidth="1.2" />
                                            <rect x="130" y="28" width="38" height="22" rx="5" fill="#EFF6FF" stroke="#3B82F6" strokeWidth="1.2" />
                                            <path d="M50 39H69M65 35L70 39L65 43M109 39H128M124 35L129 39L124 43" stroke="#64748B" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
                                        </svg>
                                    </div>
                                    <div className="se-wb-tile-title">Functional flows</div>
                                    <div className="se-wb-tile-sub">
                                        {hasFlows ? `${behOverview.functionalFlows.length} flow ${behOverview.functionalFlows.length === 1 ? 'diagram' : 'diagrams'}` : 'Not modeled yet'}
                                    </div>
                                </button>

                                <button
                                    type="button"
                                    className={`se-wb-tile${hasScenarios ? ' is-available' : ' is-disabled'}`}
                                    disabled={!hasScenarios}
                                    title={hasScenarios ? `View clinical scenarios referencing ${node.name} or its direct children` : 'Not referenced in any clinical scenario yet'}
                                    onClick={() => {
                                        setSelectedScenarioId(behOverview.clinicalScenarios[0]?.id ?? null);
                                        setBehPage('scenarios');
                                    }}
                                >
                                    <div className="se-wb-schematic" aria-hidden="true">
                                        <svg viewBox="0 0 180 78" fill="none">
                                            <rect x="18" y="10" width="32" height="14" rx="3" fill="#EFF6FF" stroke="#3B82F6" strokeWidth="1.2" />
                                            <rect x="74" y="10" width="32" height="14" rx="3" fill="#F0FDFA" stroke="#0D9488" strokeWidth="1.2" />
                                            <rect x="130" y="10" width="32" height="14" rx="3" fill="#EFF6FF" stroke="#64748B" strokeWidth="1.2" />
                                            <line x1="34" y1="24" x2="34" y2="68" stroke="#CBD5E1" strokeWidth="1.2" strokeDasharray="3 2" />
                                            <line x1="90" y1="24" x2="90" y2="68" stroke="#CBD5E1" strokeWidth="1.2" strokeDasharray="3 2" />
                                            <line x1="146" y1="24" x2="146" y2="68" stroke="#CBD5E1" strokeWidth="1.2" strokeDasharray="3 2" />
                                            <path d="M34 36H88M84 32L89 36L84 40" stroke="#0D9488" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
                                            <path d="M90 50H144M140 46L145 50L140 54" stroke="#3B82F6" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
                                            <path d="M146 62H36M40 58L35 62L40 66" stroke="#64748B" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
                                        </svg>
                                    </div>
                                    <div className="se-wb-tile-title">Clinical scenarios</div>
                                    <div className="se-wb-tile-sub">
                                        {hasScenarios ? `${behOverview.clinicalScenarios.length} ${behOverview.clinicalScenarios.length === 1 ? 'scenario' : 'scenarios'}` : 'Not referenced yet'}
                                    </div>
                                </button>
                            </div>
                        );
                    })()}

                    {/* ── LOGICAL TAB (SoS / System / Subsystem only: Breakdown, Block diagram, Interfaces) ── */}
                    {activeTab === 'logical' && showLogicalTab && (() => {
                        const hasBreakdown = logicalOverview.directBreakdown.length > 0;
                        const hasIbd = !!logicalOverview.blockDiagram;
                        const hasIfaces = logicalOverview.interfaces.length > 0;

                        if (logicalSection === 'breakdown') {
                            return (
                                <SymmetricCardGroup
                                    heading="Logical breakdown"
                                    items={logicalOverview.directBreakdown}
                                    imageVersion={imageVersion}
                                    viewMode={structureView}
                                    onChangeViewMode={setStructureView}
                                    groupByPackage={structureGroupByPkg}
                                    onChangeGroupByPackage={setStructureGroupByPkg}
                                    onSelect={item => openNode(item.targetId)}
                                    onEditImage={id => setPickerTargetId(id)}
                                />
                            );
                        }

                        if (logicalSection === 'ibd' && logicalOverview.blockDiagram) {
                            const ibd = logicalOverview.blockDiagram;
                            return (
                                <section className="se-group">
                                    <div className="se-group-head">
                                        <h2 className="se-group-title">{ibd.name || 'Block diagram'}</h2>
                                        <button type="button" className="se-crosslink" onClick={() => openDiagram(ibd)}>
                                            Open in diagram editor ↗
                                        </button>
                                    </div>
                                    <InlineDiagramWithWriteup
                                        diagramRef={ibd.id}
                                        model={model}
                                        height="600"
                                        connected={connected}
                                        dhfSettings={dhfSettings}
                                        onSaveAttr={updateElementAttribute}
                                    />
                                </section>
                            );
                        }

                        if (logicalSection === 'interfaces') {
                            return (
                                <section className="se-group">
                                    <div className="se-group-head">
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                            <h2 className="se-group-title">Logical interfaces</h2>
                                            <span className="se-tab-count">{logicalOverview.interfaces.length}</span>
                                        </div>
                                        <div className="se-group-actions">
                                            {hasIfaces && <PackageGroupToggle grouped={ifaceGroupByPkg} onChange={setIfaceGroupByPkg} />}
                                            <button type="button" className="se-crosslink" onClick={() => { setActiveView({ type: 'interfaces' }); navigate('/interfaces'); }}>
                                                Open full Interfaces table ↗
                                            </button>
                                        </div>
                                    </div>
                                    {hasIfaces ? (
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
                                                    {logicalOverview.interfaces.map(iface => (
                                                        <tr key={iface.id}>
                                                            <td className="se-td-strong">{iface.name}</td>
                                                            <td><span className="se-pill">{iface.direction ?? iface.relationType}</span></td>
                                                            <td>
                                                                {iface.peerId ? (
                                                                    <button type="button" className="se-inline-link" onClick={() => openNode(iface.peerId!)}>
                                                                        {iface.peerName ?? iface.peerId} →
                                                                    </button>
                                                                ) : '—'}
                                                            </td>
                                                            <td className="se-muted">{iface.portType ?? iface.flowItem ?? '—'}</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    ) : (
                                        <div className="se-empty">No logical interfaces declared on {node.name}.</div>
                                    )}
                                </section>
                            );
                        }

                        return (
                            <div className="se-workbench-tiles">
                                <button
                                    type="button"
                                    className={`se-wb-tile${hasBreakdown ? ' is-available' : ' is-disabled'}`}
                                    disabled={!hasBreakdown}
                                    onClick={() => setLogicalSection('breakdown')}
                                >
                                    <div className="se-wb-schematic" aria-hidden="true">
                                        <svg viewBox="0 0 180 78" fill="none">
                                            <rect x="64" y="8" width="52" height="18" rx="4" fill="#EFF6FF" stroke="#3B82F6" strokeWidth="1.2" />
                                            <path d="M90 26V38M34 38H146M34 38V48M90 38V48M146 38V48" stroke="#94A3B8" strokeWidth="1.2" />
                                            <rect x="12" y="48" width="44" height="18" rx="4" fill="#EFF6FF" stroke="#64748B" strokeWidth="1.2" />
                                            <rect x="68" y="48" width="44" height="18" rx="4" fill="#EFF6FF" stroke="#64748B" strokeWidth="1.2" />
                                            <rect x="124" y="48" width="44" height="18" rx="4" fill="#EFF6FF" stroke="#64748B" strokeWidth="1.2" />
                                        </svg>
                                    </div>
                                    <div className="se-wb-tile-title">Breakdown</div>
                                    <div className="se-wb-tile-sub">
                                        {hasBreakdown ? `${logicalOverview.directBreakdown.length} direct ${logicalOverview.directBreakdown.length === 1 ? 'child' : 'children'}` : 'Not modeled yet'}
                                    </div>
                                </button>

                                <button
                                    type="button"
                                    className={`se-wb-tile${hasIbd ? ' is-available' : ' is-disabled'}`}
                                    disabled={!hasIbd}
                                    onClick={() => setLogicalSection('ibd')}
                                >
                                    <div className="se-wb-schematic" aria-hidden="true">
                                        <svg viewBox="0 0 180 78" fill="none">
                                            <rect x="10" y="10" width="160" height="58" rx="5" stroke="#CBD5E1" strokeWidth="1.2" />
                                            <rect x="18" y="18" width="32" height="13" rx="3" fill="#EFF6FF" stroke="#64748B" strokeWidth="1" />
                                            <rect x="18" y="46" width="32" height="13" rx="3" fill="#EFF6FF" stroke="#64748B" strokeWidth="1" />
                                            <rect x="70" y="18" width="40" height="42" rx="4" fill="#DBEAFE" stroke="#3B82F6" strokeWidth="1.2" />
                                            <rect x="130" y="22" width="32" height="13" rx="3" fill="#EFF6FF" stroke="#64748B" strokeWidth="1" />
                                            <rect x="130" y="44" width="32" height="13" rx="3" fill="#EFF6FF" stroke="#64748B" strokeWidth="1" />
                                            <path d="M50 25H70M50 52H70M110 29H130M110 50H130" stroke="#64748B" strokeWidth="1.1" />
                                        </svg>
                                    </div>
                                    <div className="se-wb-tile-title">Block diagram</div>
                                    <div className="se-wb-tile-sub">
                                        {hasIbd ? (logicalOverview.blockDiagram!.name || 'View interconnection') : 'Not created yet'}
                                    </div>
                                </button>

                                <button
                                    type="button"
                                    className={`se-wb-tile${hasIfaces ? ' is-available' : ' is-disabled'}`}
                                    disabled={!hasIfaces}
                                    onClick={() => setLogicalSection('interfaces')}
                                >
                                    <div className="se-wb-schematic" aria-hidden="true">
                                        <svg viewBox="0 0 180 78" fill="none">
                                            <rect x="16" y="14" width="148" height="50" rx="4" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="1.2" />
                                            <rect x="16" y="14" width="148" height="13" rx="3" fill="#CBD5E1" />
                                            <rect x="17" y="39" width="146" height="12" fill="#EFF6FF" />
                                            <line x1="65" y1="14" x2="65" y2="64" stroke="#CBD5E1" strokeWidth="1" />
                                            <line x1="115" y1="14" x2="115" y2="64" stroke="#CBD5E1" strokeWidth="1" />
                                        </svg>
                                    </div>
                                    <div className="se-wb-tile-title">Interfaces</div>
                                    <div className="se-wb-tile-sub">
                                        {hasIfaces ? `${logicalOverview.interfaces.length} ${logicalOverview.interfaces.length === 1 ? 'interface' : 'interfaces'}` : 'Not modeled yet'}
                                    </div>
                                </button>
                            </div>
                        );
                    })()}

                    {/* ── HARDWARE TAB (Schematic tiles → dedicated Breakdown / IBD / Interfaces / BOM pages) ── */}
                    {activeTab === 'hardware' && (() => {
                        const hasBreakdown = hwOverview.directBreakdown.length > 0;
                        const hasIbd = hwOverview.hardwareIbds.length > 0;
                        const hasIfaces = hwOverview.hardwareInterfaces.length > 0;
                        const hasBom = hwOverview.bomRows.length > 0;
                        const bq = hwBomSearch.trim().toLowerCase();
                        const filteredBom = hwOverview.bomRows.filter(row =>
                            !bq
                            || row.name.toLowerCase().includes(bq)
                            || (row.shortId ?? '').toLowerCase().includes(bq)
                            || row.kindLabel.toLowerCase().includes(bq)
                            || (row.parentName ?? '').toLowerCase().includes(bq),
                        );

                        if (hwSection === 'rollups') {
                            const parseNum = (raw: string | undefined): { value: number; unit: string } | null => {
                                if (!raw) return null;
                                const cleaned = raw.trim().replace(/^[$€£]\s*/, '');
                                const m = cleaned.match(/^(-?\d+(?:\.\d+)?)\s*(.*)$/);
                                if (!m) return null;
                                const value = Number(m[1]);
                                if (!Number.isFinite(value)) return null;
                                const unit = raw.trim().startsWith('$') ? '$' : m[2].trim();
                                return { value, unit };
                            };

                            // Collect all attribute keys across BOM items (prioritizing numeric ones)
                            const attrCounts = new Map<string, { numeric: number; total: number }>();
                            for (const row of hwOverview.bomRows) {
                                for (const [k, v] of Object.entries(row.attributes ?? {})) {
                                    if (!v || k === 'label' || k === 'shortDescription' || k === 'providedId' || k === 'status') continue;
                                    const entry = attrCounts.get(k) ?? { numeric: 0, total: 0 };
                                    entry.total += 1;
                                    if (parseNum(v)) entry.numeric += 1;
                                    attrCounts.set(k, entry);
                                }
                            }
                            const autoKeys = [...attrCounts.entries()]
                                .filter(([, c]) => c.numeric > 0)
                                .sort((a, b) => b[1].numeric - a[1].numeric || a[0].localeCompare(b[0]))
                                .map(([k]) => k);
                            const allCandidateKeys = [...attrCounts.keys()].sort();

                            const activeRollups = hwRollups.length > 0
                                ? hwRollups
                                : autoKeys.map(k => ({ key: k, agg: 'sum' as const }));

                            const computeRollup = (key: string, agg: 'sum' | 'max' | 'min' | 'avg') => {
                                const vals: { v: number; qty: number; unit: string }[] = [];
                                for (const row of hwOverview.bomRows) {
                                    const parsed = parseNum(row.attributes?.[key]);
                                    if (parsed) vals.push({ v: parsed.value, qty: row.qty, unit: parsed.unit });
                                }
                                if (vals.length === 0) return { total: null as number | null, unit: '', covered: 0 };
                                const unit = vals.find(x => x.unit)?.unit ?? '';
                                let total = 0;
                                if (agg === 'sum') total = vals.reduce((s, x) => s + x.v * x.qty, 0);
                                else if (agg === 'max') total = Math.max(...vals.map(x => x.v));
                                else if (agg === 'min') total = Math.min(...vals.map(x => x.v));
                                else {
                                    const qtySum = vals.reduce((s, x) => s + x.qty, 0);
                                    total = qtySum > 0 ? vals.reduce((s, x) => s + x.v * x.qty, 0) / qtySum : 0;
                                }
                                return { total, unit, covered: vals.length };
                            };

                            const fmtVal = (n: number | null, unit: string) => {
                                if (n === null) return '—';
                                const rounded = Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
                                if (unit === '$') return `$${rounded}`;
                                return unit ? `${rounded} ${unit}` : rounded;
                            };

                            const addRollup = () => {
                                const key = newRollupKey.trim();
                                if (!key) return;
                                const base = hwRollups.length > 0 ? hwRollups : activeRollups;
                                if (base.some(r => r.key === key)) {
                                    setHwRollups(base.map(r => (r.key === key ? { ...r, agg: newRollupAgg } : r)));
                                } else {
                                    setHwRollups([...base, { key, agg: newRollupAgg }]);
                                }
                                setNewRollupKey('');
                            };

                            return (
                                <section className="se-group">
                                    <div className="se-group-head">
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                            <h2 className="se-group-title">Hardware Roll-ups</h2>
                                            <span className="se-tab-count">{activeRollups.length}</span>
                                        </div>
                                    </div>

                                    {/* Add roll-up bar */}
                                    <div className="se-filter-bar" style={{ marginBottom: 16 }}>
                                        <input
                                            type="text"
                                            list="se-bom-attr-list"
                                            className="se-inline-search"
                                            style={{ flex: '1 1 200px', width: 'auto' }}
                                            placeholder="Attribute to roll up (e.g. mass, power, cost)…"
                                            value={newRollupKey}
                                            onChange={e => setNewRollupKey(e.target.value)}
                                            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addRollup(); } }}
                                        />
                                        <datalist id="se-bom-attr-list">
                                            {allCandidateKeys.map(k => <option key={k} value={k} />)}
                                        </datalist>
                                        <select
                                            className="se-select"
                                            aria-label="Aggregation"
                                            value={newRollupAgg}
                                            onChange={e => setNewRollupAgg(e.target.value as 'sum' | 'max' | 'min' | 'avg')}
                                        >
                                            <option value="sum">Sum (× Qty)</option>
                                            <option value="max">Max</option>
                                            <option value="min">Min</option>
                                            <option value="avg">Average</option>
                                        </select>
                                        <button type="button" className="se-btn-primary" disabled={!newRollupKey.trim()} onClick={addRollup}>
                                            + Add roll-up
                                        </button>
                                    </div>

                                    {/* Summary Roll-up Cards */}
                                    {activeRollups.length > 0 ? (
                                        <>
                                            <div className="se-rollup-cards">
                                                {activeRollups.map(r => {
                                                    const res = computeRollup(r.key, r.agg);
                                                    const aggLabel = r.agg === 'sum' ? 'Sum × Qty' : r.agg === 'max' ? 'Max' : r.agg === 'min' ? 'Min' : 'Average';
                                                    return (
                                                        <div key={r.key} className="se-rollup-card">
                                                            <div className="se-rollup-card-head">
                                                                <span className="se-rollup-card-key">{r.key}</span>
                                                                <button
                                                                    type="button"
                                                                    className="se-rollup-remove"
                                                                    title={`Remove ${r.key} roll-up`}
                                                                    aria-label={`Remove ${r.key} roll-up`}
                                                                    onClick={() => setHwRollups(activeRollups.filter(x => x.key !== r.key))}
                                                                >
                                                                    ×
                                                                </button>
                                                            </div>
                                                            <div className="se-rollup-card-val">{fmtVal(res.total, res.unit)}</div>
                                                            <div className="se-rollup-card-meta">
                                                                <span>{aggLabel}</span>
                                                                <span>· {res.covered}/{hwOverview.bomRows.length} BOM parts</span>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>

                                            {/* Per-part BOM Roll-up Breakdown Table */}
                                            <div className="se-table-wrap">
                                                <table className="se-table">
                                                    <thead>
                                                        <tr>
                                                            <th style={{ width: 110 }}>ID</th>
                                                            <th style={{ width: 220 }}>Part / Element</th>
                                                            <th style={{ width: 64 }}>Qty</th>
                                                            {activeRollups.map(r => (
                                                                <th key={r.key}>{r.key}</th>
                                                            ))}
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {hwOverview.bomRows.map(row => (
                                                            <tr key={row.id}>
                                                                <td><code>{row.shortId || '—'}</code></td>
                                                                <td className="se-td-strong">
                                                                    <button type="button" className="se-inline-link" onClick={() => openNode(row.targetId)}>
                                                                        {row.name}
                                                                    </button>
                                                                </td>
                                                                <td><strong>{row.qty}</strong></td>
                                                                {activeRollups.map(r => {
                                                                    const raw = row.attributes?.[r.key];
                                                                    const p = parseNum(raw);
                                                                    return (
                                                                        <td key={r.key} className={p ? undefined : 'se-muted'}>
                                                                            {p ? (
                                                                                <>
                                                                                    {fmtVal(p.value, p.unit)}
                                                                                    {row.qty > 1 && r.agg === 'sum' && (
                                                                                        <span className="se-muted"> ({fmtVal(p.value * row.qty, p.unit)})</span>
                                                                                    )}
                                                                                </>
                                                                            ) : (raw || '—')}
                                                                        </td>
                                                                    );
                                                                })}
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                    <tfoot>
                                                        <tr style={{ background: '#F8FAFC', fontWeight: 700 }}>
                                                            <td colSpan={2}>Rolled-up Total</td>
                                                            <td>{hwOverview.bomRows.reduce((s, r) => s + r.qty, 0)}</td>
                                                            {activeRollups.map(r => {
                                                                const res = computeRollup(r.key, r.agg);
                                                                return <td key={r.key}>{fmtVal(res.total, res.unit)}</td>;
                                                            })}
                                                        </tr>
                                                    </tfoot>
                                                </table>
                                            </div>
                                        </>
                                    ) : (
                                        <div className="se-empty">
                                            No numeric attributes detected on BOM parts yet. Type an attribute name above (e.g. <code>mass</code>, <code>power</code>, <code>cost</code>) and click <strong>+ Add roll-up</strong>.
                                        </div>
                                    )}
                                </section>
                            );
                        }

                        if (hwSection === 'interfaces') {
                            return (
                                <section className="se-group">
                                    <div className="se-group-head">
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                            <h2 className="se-group-title">Hardware interfaces</h2>
                                            <span className="se-tab-count">{hwOverview.hardwareInterfaces.length}</span>
                                        </div>
                                        <div className="se-group-actions">
                                            {hasIfaces && <PackageGroupToggle grouped={ifaceGroupByPkg} onChange={setIfaceGroupByPkg} />}
                                            <button type="button" className="se-crosslink" onClick={() => { setActiveView({ type: 'interfaces' }); navigate('/interfaces'); }}>
                                                Open full Interfaces table ↗
                                            </button>
                                        </div>
                                    </div>
                                    {hasIfaces ? (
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
                                                    {hwOverview.hardwareInterfaces.map(iface => (
                                                        <tr key={iface.id}>
                                                            <td className="se-td-strong">{iface.name}</td>
                                                            <td><span className="se-pill">{iface.direction ?? iface.relationType}</span></td>
                                                            <td>
                                                                {iface.peerId ? (
                                                                    <button type="button" className="se-inline-link" onClick={() => openNode(iface.peerId!)}>
                                                                        {iface.peerName ?? iface.peerId} →
                                                                    </button>
                                                                ) : '—'}
                                                            </td>
                                                            <td className="se-muted">{iface.portType ?? iface.flowItem ?? '—'}</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    ) : (
                                        <div className="se-empty">No hardware interfaces declared on {node.name}.</div>
                                    )}
                                </section>
                            );
                        }

                        if (hwSection === 'ibd' && hasIbd) {
                            return renderDiagramList('Hardware diagrams', hwOverview.hardwareIbds);
                        }

                        if (hwSection === 'breakdown') {
                            return (
                                <SymmetricCardGroup
                                    heading="Hardware breakdown (direct)"
                                    items={hwOverview.directBreakdown}
                                    imageVersion={imageVersion}
                                    viewMode={structureView}
                                    onChangeViewMode={setStructureView}
                                    groupByPackage={structureGroupByPkg}
                                    onChangeGroupByPackage={setStructureGroupByPkg}
                                    onSelect={item => openNode(item.targetId)}
                                    onEditImage={id => setPickerTargetId(id)}
                                />
                            );
                        }

                        if (hwSection === 'bom') {
                            const renderBomTable = (rows: typeof filteredBom) => (
                                <div className="se-table-wrap">
                                    <table className="se-table">
                                        <thead>
                                            <tr>
                                                <th style={{ width: 115 }}>ID</th>
                                                <th style={{ width: 220 }}>Part / Element</th>
                                                <th style={{ width: 155 }}>Kind</th>
                                                <th style={{ width: 64 }}>Qty</th>
                                                <th style={{ width: 180 }}>Parent</th>
                                                <th>Description</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {rows.map(row => (
                                                <tr key={row.id}>
                                                    <td><code>{row.shortId || '—'}</code></td>
                                                    <td className="se-td-strong">
                                                        <button type="button" className="se-inline-link" onClick={() => openNode(row.targetId)}>
                                                            {row.name}
                                                        </button>
                                                    </td>
                                                    <td><span className="se-pill">{row.kindLabel}</span></td>
                                                    <td><strong>{row.qty}</strong></td>
                                                    <td className="se-muted">{row.parentName || '—'}</td>
                                                    <td className="se-muted">{row.doc || '—'}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            );
                            return (
                                <section className="se-group">
                                    <div className="se-group-head">
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                            <h2 className="se-group-title">Bill of Materials (BOM)</h2>
                                            <span className="se-tab-count">{filteredBom.length}</span>
                                        </div>
                                        <div className="se-group-actions">
                                            {hasBom && (
                                                <>
                                                    <PackageGroupToggle grouped={hwBomGroupByPkg} onChange={setHwBomGroupByPkg} />
                                                    <input
                                                        type="search"
                                                        className="se-inline-search"
                                                        placeholder={`Filter ${hwOverview.bomRows.length} BOM items…`}
                                                        value={hwBomSearch}
                                                        onChange={e => setHwBomSearch(e.target.value)}
                                                    />
                                                </>
                                            )}
                                        </div>
                                    </div>
                                    {filteredBom.length > 0 ? (
                                        hwBomGroupByPkg ? (
                                            <div className="se-rel-groups">
                                                {groupByPackagePath(filteredBom, r => r.id).map(([pkgName, rows]) => (
                                                    <div key={pkgName} className="se-rel-group">
                                                        <div className="se-rel-group-head">
                                                            <PackageHeading label={pkgName} />
                                                            <span className="se-tab-count">{rows.length}</span>
                                                        </div>
                                                        {renderBomTable(rows)}
                                                    </div>
                                                ))}
                                            </div>
                                        ) : renderBomTable(filteredBom)
                                    ) : (
                                        <div className="se-empty">
                                            {hwBomSearch.trim()
                                                ? `No BOM items match "${hwBomSearch.trim()}".`
                                                : 'No hardware assemblies or components are rolled up under this element yet.'}
                                        </div>
                                    )}
                                </section>
                            );
                        }

                        // Default Hardware landing: clean 4 schematic tiles only
                        return (
                            <div className="se-workbench-tiles">
                                <button
                                    type="button"
                                    className={`se-wb-tile${hasBreakdown ? ' is-available' : ' is-disabled'}`}
                                    disabled={!hasBreakdown}
                                    title={hasBreakdown ? 'View direct hardware children' : 'No direct hardware breakdown modeled yet'}
                                    onClick={() => setHwSection('breakdown')}
                                >
                                    <div className="se-wb-schematic" aria-hidden="true">
                                        <svg viewBox="0 0 180 78" fill="none">
                                            <rect x="64" y="8" width="52" height="18" rx="4" fill="#EFF6FF" stroke="#3B82F6" strokeWidth="1.2" />
                                            <path d="M90 26V38M34 38H146M34 38V48M90 38V48M146 38V48" stroke="#94A3B8" strokeWidth="1.2" />
                                            <rect x="12" y="48" width="44" height="18" rx="4" fill="#EFF6FF" stroke="#64748B" strokeWidth="1.2" />
                                            <rect x="68" y="48" width="44" height="18" rx="4" fill="#EFF6FF" stroke="#64748B" strokeWidth="1.2" />
                                            <rect x="124" y="48" width="44" height="18" rx="4" fill="#EFF6FF" stroke="#64748B" strokeWidth="1.2" />
                                        </svg>
                                    </div>
                                    <div className="se-wb-tile-title">Breakdown</div>
                                    <div className="se-wb-tile-sub">
                                        {hasBreakdown ? `${hwOverview.directBreakdown.length} direct ${hwOverview.directBreakdown.length === 1 ? 'child' : 'children'}` : 'Not modeled yet'}
                                    </div>
                                </button>

                                <button
                                    type="button"
                                    className={`se-wb-tile${hasIbd ? ' is-available' : ' is-disabled'}`}
                                    disabled={!hasIbd}
                                    title={hasIbd ? 'View hardware diagrams' : 'No block diagram created yet'}
                                    onClick={() => setHwSection('ibd')}
                                >
                                    <div className="se-wb-schematic" aria-hidden="true">
                                        <svg viewBox="0 0 180 78" fill="none">
                                            <rect x="10" y="10" width="160" height="58" rx="5" stroke="#CBD5E1" strokeWidth="1.2" />
                                            <rect x="18" y="18" width="32" height="13" rx="3" fill="#EFF6FF" stroke="#64748B" strokeWidth="1" />
                                            <rect x="18" y="46" width="32" height="13" rx="3" fill="#EFF6FF" stroke="#64748B" strokeWidth="1" />
                                            <rect x="70" y="18" width="40" height="42" rx="4" fill="#DBEAFE" stroke="#3B82F6" strokeWidth="1.2" />
                                            <rect x="130" y="22" width="32" height="13" rx="3" fill="#EFF6FF" stroke="#64748B" strokeWidth="1" />
                                            <rect x="130" y="44" width="32" height="13" rx="3" fill="#EFF6FF" stroke="#64748B" strokeWidth="1" />
                                            <path d="M50 25H70M50 52H70M110 29H130M110 50H130" stroke="#64748B" strokeWidth="1.1" />
                                        </svg>
                                    </div>
                                    <div className="se-wb-tile-title">Block diagram</div>
                                    <div className="se-wb-tile-sub">
                                        {hasIbd ? (hwOverview.hardwareIbds.length === 1 ? hwOverview.hardwareIbds[0].name : hwOverview.hardwareIbds.length + ' diagrams') : 'Not created yet'}
                                    </div>
                                </button>

                                <button
                                    type="button"
                                    className={`se-wb-tile${hasIfaces ? ' is-available' : ' is-disabled'}`}
                                    disabled={!hasIfaces}
                                    title={hasIfaces ? 'Open hardware interfaces & connections' : 'No hardware interfaces declared yet'}
                                    onClick={() => setHwSection('interfaces')}
                                >
                                    <div className="se-wb-schematic" aria-hidden="true">
                                        <svg viewBox="0 0 180 78" fill="none">
                                            <rect x="16" y="14" width="148" height="50" rx="4" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="1.2" />
                                            <rect x="16" y="14" width="148" height="13" rx="3" fill="#CBD5E1" />
                                            <rect x="17" y="39" width="146" height="12" fill="#EFF6FF" />
                                            <line x1="65" y1="14" x2="65" y2="64" stroke="#CBD5E1" strokeWidth="1" />
                                            <line x1="115" y1="14" x2="115" y2="64" stroke="#CBD5E1" strokeWidth="1" />
                                        </svg>
                                    </div>
                                    <div className="se-wb-tile-title">Interfaces</div>
                                    <div className="se-wb-tile-sub">
                                        {hasIfaces ? `${hwOverview.hardwareInterfaces.length} ${hwOverview.hardwareInterfaces.length === 1 ? 'interface' : 'interfaces'}` : 'Not modeled yet'}
                                    </div>
                                </button>

                                <button
                                    type="button"
                                    className={`se-wb-tile${hasBom ? ' is-available' : ' is-disabled'}`}
                                    disabled={!hasBom}
                                    title={hasBom ? 'Open rolled-up Bill of Materials' : 'No hardware parts to roll up yet'}
                                    onClick={() => setHwSection('bom')}
                                >
                                    <div className="se-wb-schematic" aria-hidden="true">
                                        <svg viewBox="0 0 180 78" fill="none">
                                            <rect x="16" y="14" width="148" height="50" rx="4" fill="#FFFFFF" stroke="#0D9488" strokeWidth="1.2" />
                                            <rect x="16" y="14" width="148" height="13" rx="3" fill="#CCFBF1" />
                                            <line x1="26" y1="36" x2="96" y2="36" stroke="#64748B" strokeWidth="2" strokeLinecap="round" />
                                            <line x1="138" y1="36" x2="152" y2="36" stroke="#0D9488" strokeWidth="2" strokeLinecap="round" />
                                            <line x1="26" y1="48" x2="112" y2="48" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
                                            <line x1="138" y1="48" x2="152" y2="48" stroke="#0D9488" strokeWidth="2" strokeLinecap="round" />
                                            <line x1="26" y1="58" x2="84" y2="58" stroke="#CBD5E1" strokeWidth="2" strokeLinecap="round" />
                                        </svg>
                                    </div>
                                    <div className="se-wb-tile-title">BOM</div>
                                    <div className="se-wb-tile-sub">
                                        {hasBom ? `${hwOverview.bomRows.length} rolled-up ${hwOverview.bomRows.length === 1 ? 'item' : 'items'}` : 'No hardware items'}
                                    </div>
                                </button>

                                <button
                                    type="button"
                                    className={`se-wb-tile${hasBom ? ' is-available' : ' is-disabled'}`}
                                    disabled={!hasBom}
                                    title={hasBom ? 'Configure and view attribute roll-ups from the BOM' : 'Add hardware BOM items first to roll up attributes'}
                                    onClick={() => setHwSection('rollups')}
                                >
                                    <div className="se-wb-schematic" aria-hidden="true">
                                        <svg viewBox="0 0 180 78" fill="none">
                                            <rect x="18" y="14" width="144" height="50" rx="6" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1.2" />
                                            <path d="M46 26H74L58 39L74 52H46" stroke="#0D9488" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                                            <rect x="92" y="42" width="12" height="14" rx="2" fill="#99F6E4" />
                                            <rect x="110" y="34" width="12" height="22" rx="2" fill="#5EEAD4" />
                                            <rect x="128" y="24" width="12" height="32" rx="2" fill="#0D9488" />
                                        </svg>
                                    </div>
                                    <div className="se-wb-tile-title">Roll-ups</div>
                                    <div className="se-wb-tile-sub">
                                        {hasBom ? 'BOM attribute roll-ups' : 'No BOM items yet'}
                                    </div>
                                </button>
                            </div>
                        );
                    })()}

                    {/* ── SOFTWARE TAB (Modules, Breakdown, Block diagram, Interfaces, SBOM, Roll-ups, SOUP) ── */}
                    {activeTab === 'software' && (() => {
                        const hasModules = swOverview.modules.length > 0;
                        const hasBreakdown = swOverview.directBreakdown.length > 0;
                        const hasIbd = !!swOverview.blockDiagram;
                        const hasIfaces = swOverview.interfaces.length > 0;
                        const hasSbom = swOverview.sbomRows.length > 0;
                        const hasSoup = swOverview.soupItems.length > 0;
                        const hasCyber = swOverview.cybersecurityItems.length > 0;
                        const hasDeploy = swOverview.deploymentRows.length > 0 || !!swOverview.deploymentDiagram;
                        const hasContain = swOverview.containmentItems.length > 0 || !!swOverview.containmentDiagram;
                        const swKindLower = node.element.kind.toLowerCase();
                        const showSwUiTile = node.bucket === 'software-module'
                            || node.bucket === 'software-runtime'
                            || swKindLower.includes('softwaresystem')
                            || swKindLower.includes('softwaresubsystem')
                            || swKindLower.includes('softwareitem')
                            || swKindLower.includes('softwaremodule');
                        const hasUiScreens = swOverview.uiScreens.length > 0;

                        if (swSection === 'modules') {
                            return (
                                <SymmetricCardGroup
                                    heading="Software modules"
                                    items={swOverview.modules}
                                    imageVersion={imageVersion}
                                    viewMode={structureView}
                                    onChangeViewMode={setStructureView}
                                    groupByPackage={structureGroupByPkg}
                                    onChangeGroupByPackage={setStructureGroupByPkg}
                                    onSelect={item => openNode(item.targetId)}
                                    onEditImage={id => setPickerTargetId(id)}
                                />
                            );
                        }

                        if (swSection === 'breakdown') {
                            return (
                                <SymmetricCardGroup
                                    heading="Software breakdown (direct)"
                                    items={swOverview.directBreakdown}
                                    imageVersion={imageVersion}
                                    viewMode={structureView}
                                    onChangeViewMode={setStructureView}
                                    groupByPackage={structureGroupByPkg}
                                    onChangeGroupByPackage={setStructureGroupByPkg}
                                    onSelect={item => openNode(item.targetId)}
                                    onEditImage={id => setPickerTargetId(id)}
                                />
                            );
                        }

                        if (swSection === 'ibd' && swOverview.blockDiagram) {
                            const ibd = swOverview.blockDiagram;
                            return (
                                <section className="se-group">
                                    <div className="se-group-head">
                                        <h2 className="se-group-title">{ibd.name || 'Software block diagram'}</h2>
                                        <button type="button" className="se-crosslink" onClick={() => openDiagram(ibd)}>
                                            Open in diagram editor ↗
                                        </button>
                                    </div>
                                    <InlineDiagramWithWriteup
                                        diagramRef={ibd.id}
                                        model={model}
                                        height="600"
                                        connected={connected}
                                        dhfSettings={dhfSettings}
                                        onSaveAttr={updateElementAttribute}
                                    />
                                </section>
                            );
                        }

                        if (swSection === 'interfaces') {
                            return (
                                <section className="se-group">
                                    <div className="se-group-head">
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                            <h2 className="se-group-title">Software interfaces</h2>
                                            <span className="se-tab-count">{swOverview.interfaces.length}</span>
                                        </div>
                                        <div className="se-group-actions">
                                            {hasIfaces && <PackageGroupToggle grouped={ifaceGroupByPkg} onChange={setIfaceGroupByPkg} />}
                                            <button type="button" className="se-crosslink" onClick={() => { setActiveView({ type: 'interfaces' }); navigate('/interfaces'); }}>
                                                Open full Interfaces table ↗
                                            </button>
                                        </div>
                                    </div>
                                    {hasIfaces ? (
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
                                                    {swOverview.interfaces.map(iface => (
                                                        <tr key={iface.id}>
                                                            <td className="se-td-strong">{iface.name}</td>
                                                            <td><span className="se-pill">{iface.direction ?? iface.relationType}</span></td>
                                                            <td>
                                                                {iface.peerId ? (
                                                                    <button type="button" className="se-inline-link" onClick={() => openNode(iface.peerId!)}>
                                                                        {iface.peerName ?? iface.peerId} →
                                                                    </button>
                                                                ) : '—'}
                                                            </td>
                                                            <td className="se-muted">{iface.portType ?? iface.flowItem ?? '—'}</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    ) : (
                                        <div className="se-empty">No software interfaces declared on {node.name}.</div>
                                    )}
                                </section>
                            );
                        }

                        if (swSection === 'sbom') {
                            const sq = swSbomSearch.trim().toLowerCase();
                            const filteredSbom = swOverview.sbomRows.filter(row =>
                                !sq
                                || row.name.toLowerCase().includes(sq)
                                || (row.shortId ?? '').toLowerCase().includes(sq)
                                || row.kindLabel.toLowerCase().includes(sq)
                                || (row.version ?? '').toLowerCase().includes(sq)
                                || (row.parentName ?? '').toLowerCase().includes(sq),
                            );
                            const renderSbomTable = (rows: typeof filteredSbom) => (
                                <div className="se-table-wrap">
                                    <table className="se-table">
                                        <thead>
                                            <tr>
                                                <th style={{ width: 110 }}>ID</th>
                                                <th style={{ width: 220 }}>Component / Package</th>
                                                <th style={{ width: 155 }}>Kind</th>
                                                <th style={{ width: 95 }}>Version</th>
                                                <th style={{ width: 60 }}>Qty</th>
                                                <th style={{ width: 170 }}>Parent</th>
                                                <th>Description</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {rows.map(row => (
                                                <tr key={row.id}>
                                                    <td><code>{row.shortId || '—'}</code></td>
                                                    <td className="se-td-strong">
                                                        <button type="button" className="se-inline-link" onClick={() => openNode(row.targetId)}>
                                                            {row.name}
                                                        </button>
                                                    </td>
                                                    <td><span className="se-pill">{row.kindLabel}</span></td>
                                                    <td className="se-muted">{row.version || '—'}</td>
                                                    <td><strong>{row.qty}</strong></td>
                                                    <td className="se-muted">{row.parentName || '—'}</td>
                                                    <td className="se-muted">{row.doc || '—'}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            );
                            return (
                                <section className="se-group">
                                    <div className="se-group-head">
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                            <h2 className="se-group-title">Software Bill of Materials (SBOM)</h2>
                                            <span className="se-tab-count">{filteredSbom.length}</span>
                                        </div>
                                        <div className="se-group-actions">
                                            {hasSbom && (
                                                <>
                                                    <PackageGroupToggle grouped={swSbomGroupByPkg} onChange={setSwSbomGroupByPkg} />
                                                    <input
                                                        type="search"
                                                        className="se-inline-search"
                                                        placeholder={`Filter ${swOverview.sbomRows.length} SBOM items…`}
                                                        value={swSbomSearch}
                                                        onChange={e => setSwSbomSearch(e.target.value)}
                                                    />
                                                </>
                                            )}
                                        </div>
                                    </div>
                                    {filteredSbom.length > 0 ? (
                                        swSbomGroupByPkg ? (
                                            <div className="se-rel-groups">
                                                {groupByPackagePath(filteredSbom, r => r.id).map(([pkgName, rows]) => (
                                                    <div key={pkgName} className="se-rel-group">
                                                        <div className="se-rel-group-head">
                                                            <PackageHeading label={pkgName} />
                                                            <span className="se-tab-count">{rows.length}</span>
                                                        </div>
                                                        {renderSbomTable(rows)}
                                                    </div>
                                                ))}
                                            </div>
                                        ) : renderSbomTable(filteredSbom)
                                    ) : (
                                        <div className="se-empty">
                                            {swSbomSearch.trim() ? `No SBOM items match "${swSbomSearch.trim()}".` : 'No software components rolled up yet.'}
                                        </div>
                                    )}
                                </section>
                            );
                        }

                        if (swSection === 'rollups') {
                            const parseNum = (raw: string | undefined): { value: number; unit: string } | null => {
                                if (!raw) return null;
                                const cleaned = raw.trim().replace(/^[$€£]\s*/, '');
                                const m = cleaned.match(/^(-?\d+(?:\.\d+)?)\s*(.*)$/);
                                if (!m) return null;
                                const value = Number(m[1]);
                                if (!Number.isFinite(value)) return null;
                                const unit = raw.trim().startsWith('$') ? '$' : m[2].trim();
                                return { value, unit };
                            };
                            const attrCounts = new Map<string, { numeric: number; total: number }>();
                            for (const row of swOverview.sbomRows) {
                                for (const [k, v] of Object.entries(row.attributes ?? {})) {
                                    if (!v || k === 'label' || k === 'shortDescription' || k === 'providedId' || k === 'status') continue;
                                    const entry = attrCounts.get(k) ?? { numeric: 0, total: 0 };
                                    entry.total += 1;
                                    if (parseNum(v)) entry.numeric += 1;
                                    attrCounts.set(k, entry);
                                }
                            }
                            const autoKeys = [...attrCounts.entries()]
                                .filter(([, c]) => c.numeric > 0)
                                .sort((a, b) => b[1].numeric - a[1].numeric || a[0].localeCompare(b[0]))
                                .map(([k]) => k);
                            const allCandidateKeys = [...attrCounts.keys()].sort();
                            const activeRollups = swRollups.length > 0 ? swRollups : autoKeys.map(k => ({ key: k, agg: 'sum' as const }));
                            const computeRollup = (key: string, agg: 'sum' | 'max' | 'min' | 'avg') => {
                                const vals: { v: number; qty: number; unit: string }[] = [];
                                for (const row of swOverview.sbomRows) {
                                    const parsed = parseNum(row.attributes?.[key]);
                                    if (parsed) vals.push({ v: parsed.value, qty: row.qty, unit: parsed.unit });
                                }
                                if (vals.length === 0) return { total: null as number | null, unit: '', covered: 0 };
                                const unit = vals.find(x => x.unit)?.unit ?? '';
                                let total = 0;
                                if (agg === 'sum') total = vals.reduce((s, x) => s + x.v * x.qty, 0);
                                else if (agg === 'max') total = Math.max(...vals.map(x => x.v));
                                else if (agg === 'min') total = Math.min(...vals.map(x => x.v));
                                else {
                                    const qtySum = vals.reduce((s, x) => s + x.qty, 0);
                                    total = qtySum > 0 ? vals.reduce((s, x) => s + x.v * x.qty, 0) / qtySum : 0;
                                }
                                return { total, unit, covered: vals.length };
                            };
                            const fmtVal = (n: number | null, unit: string) => {
                                if (n === null) return '—';
                                const rounded = Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
                                if (unit === '$') return `$${rounded}`;
                                return unit ? `${rounded} ${unit}` : rounded;
                            };
                            const addSwRollup = () => {
                                const key = newSwRollupKey.trim();
                                if (!key) return;
                                const base = swRollups.length > 0 ? swRollups : activeRollups;
                                if (base.some(r => r.key === key)) {
                                    setSwRollups(base.map(r => (r.key === key ? { ...r, agg: newSwRollupAgg } : r)));
                                } else {
                                    setSwRollups([...base, { key, agg: newSwRollupAgg }]);
                                }
                                setNewSwRollupKey('');
                            };
                            return (
                                <section className="se-group">
                                    <div className="se-group-head">
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                            <h2 className="se-group-title">Software Roll-ups</h2>
                                            <span className="se-tab-count">{activeRollups.length}</span>
                                        </div>
                                    </div>
                                    <div className="se-filter-bar" style={{ marginBottom: 16 }}>
                                        <input
                                            type="text"
                                            list="se-sbom-attr-list"
                                            className="se-inline-search"
                                            style={{ flex: '1 1 200px', width: 'auto' }}
                                            placeholder="Attribute to roll up (e.g. memoryMB, cpuPct, loc)…"
                                            value={newSwRollupKey}
                                            onChange={e => setNewSwRollupKey(e.target.value)}
                                            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addSwRollup(); } }}
                                        />
                                        <datalist id="se-sbom-attr-list">
                                            {allCandidateKeys.map(k => <option key={k} value={k} />)}
                                        </datalist>
                                        <select className="se-select" aria-label="Aggregation" value={newSwRollupAgg} onChange={e => setNewSwRollupAgg(e.target.value as 'sum' | 'max' | 'min' | 'avg')}>
                                            <option value="sum">Sum (× Qty)</option>
                                            <option value="max">Max</option>
                                            <option value="min">Min</option>
                                            <option value="avg">Average</option>
                                        </select>
                                        <button type="button" className="se-btn-primary" disabled={!newSwRollupKey.trim()} onClick={addSwRollup}>
                                            + Add roll-up
                                        </button>
                                    </div>
                                    {activeRollups.length > 0 ? (
                                        <>
                                            <div className="se-rollup-cards">
                                                {activeRollups.map(r => {
                                                    const res = computeRollup(r.key, r.agg);
                                                    const aggLabel = r.agg === 'sum' ? 'Sum × Qty' : r.agg === 'max' ? 'Max' : r.agg === 'min' ? 'Min' : 'Average';
                                                    return (
                                                        <div key={r.key} className="se-rollup-card">
                                                            <div className="se-rollup-card-head">
                                                                <span className="se-rollup-card-key">{r.key}</span>
                                                                <button type="button" className="se-rollup-remove" onClick={() => setSwRollups(activeRollups.filter(x => x.key !== r.key))}>×</button>
                                                            </div>
                                                            <div className="se-rollup-card-val">{fmtVal(res.total, res.unit)}</div>
                                                            <div className="se-rollup-card-meta">
                                                                <span>{aggLabel}</span>
                                                                <span>· {res.covered}/{swOverview.sbomRows.length} SBOM items</span>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                            <div className="se-table-wrap">
                                                <table className="se-table">
                                                    <thead>
                                                        <tr>
                                                            <th style={{ width: 110 }}>ID</th>
                                                            <th style={{ width: 220 }}>Component</th>
                                                            <th style={{ width: 64 }}>Qty</th>
                                                            {activeRollups.map(r => <th key={r.key}>{r.key}</th>)}
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {swOverview.sbomRows.map(row => (
                                                            <tr key={row.id}>
                                                                <td><code>{row.shortId || '—'}</code></td>
                                                                <td className="se-td-strong">
                                                                    <button type="button" className="se-inline-link" onClick={() => openNode(row.targetId)}>{row.name}</button>
                                                                </td>
                                                                <td><strong>{row.qty}</strong></td>
                                                                {activeRollups.map(r => {
                                                                    const raw = row.attributes?.[r.key];
                                                                    const p = parseNum(raw);
                                                                    return <td key={r.key} className={p ? undefined : 'se-muted'}>{p ? fmtVal(p.value, p.unit) : (raw || '—')}</td>;
                                                                })}
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                    <tfoot>
                                                        <tr style={{ background: '#F8FAFC', fontWeight: 700 }}>
                                                            <td colSpan={2}>Rolled-up Total</td>
                                                            <td>{swOverview.sbomRows.reduce((s, r) => s + r.qty, 0)}</td>
                                                            {activeRollups.map(r => {
                                                                const res = computeRollup(r.key, r.agg);
                                                                return <td key={r.key}>{fmtVal(res.total, res.unit)}</td>;
                                                            })}
                                                        </tr>
                                                    </tfoot>
                                                </table>
                                            </div>
                                        </>
                                    ) : (
                                        <div className="se-empty">
                                            No numeric attributes detected on SBOM items yet. Type an attribute name above and click <strong>+ Add roll-up</strong>.
                                        </div>
                                    )}
                                </section>
                            );
                        }

                        if (swSection === 'soup') {
                            return (
                                <FilterableElementTable
                                    title="SOUP"
                                    items={swOverview.soupItems}
                                    emptyMessage="No SOUP items associated with this element."
                                    action={{ label: 'Open SOUP workbench ↗', onClick: () => { setActiveView({ type: 'soup' }); navigate('/soup'); } }}
                                    onSelect={el => openNode(el.id)}
                                />
                            );
                        }

                        if (swSection === 'cybersecurity') {
                            return (
                                <FilterableElementTable
                                    title="Cybersecurity"
                                    items={swOverview.cybersecurityItems}
                                    emptyMessage="No cybersecurity threats, controls, or security requirements modeled here yet."
                                    onSelect={el => openNode(el.id)}
                                />
                            );
                        }

                        if (swSection === 'deployment') {
                            return (
                                <div className="se-sos-hierarchy">
                                    {swOverview.deploymentDiagram && (
                                        <section className="se-group">
                                            <div className="se-group-head">
                                                <h2 className="se-group-title">{swOverview.deploymentDiagram.name || 'HW deployment diagram'}</h2>
                                                <button type="button" className="se-crosslink" onClick={() => openDiagram(swOverview.deploymentDiagram!)}>
                                                    Open in diagram editor ↗
                                                </button>
                                            </div>
                                            <InlineDiagramWithWriteup
                                                diagramRef={swOverview.deploymentDiagram.id}
                                                model={model}
                                                height="520"
                                                connected={connected}
                                                dhfSettings={dhfSettings}
                                                onSaveAttr={updateElementAttribute}
                                            />
                                        </section>
                                    )}
                                    <section className="se-group">
                                        <div className="se-group-head">
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                                <h2 className="se-group-title">HW deployment mapping</h2>
                                                <span className="se-tab-count">{swOverview.deploymentRows.length}</span>
                                            </div>
                                        </div>
                                        {swOverview.deploymentRows.length > 0 ? (
                                            <div className="se-table-wrap">
                                                <table className="se-table">
                                                    <thead>
                                                        <tr>
                                                            <th style={{ width: 240 }}>Software element</th>
                                                            <th style={{ width: 160 }}>Kind</th>
                                                            <th style={{ width: 140 }}>Relation</th>
                                                            <th>Deployed on (Hardware)</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {swOverview.deploymentRows.map(row => (
                                                            <tr key={row.id}>
                                                                <td className="se-td-strong">
                                                                    <button type="button" className="se-inline-link" onClick={() => openNode(row.swId)}>{row.swName}</button>
                                                                </td>
                                                                <td><span className="se-pill">{row.swKind}</span></td>
                                                                <td className="se-muted">{row.relation}</td>
                                                                <td>
                                                                    {row.hwId ? (
                                                                        <button type="button" className="se-inline-link" onClick={() => openNode(row.hwId!)}>{row.hwName}</button>
                                                                    ) : <span className="se-muted">{row.hwName}</span>}
                                                                </td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        ) : (
                                            <div className="se-empty">No software-to-hardware deployment allocations modeled here yet.</div>
                                        )}
                                    </section>
                                </div>
                            );
                        }

                        if (swSection === 'containment') {
                            return (
                                <div className="se-sos-hierarchy">
                                    {swOverview.containmentDiagram && (
                                        <section className="se-group">
                                            <div className="se-group-head">
                                                <h2 className="se-group-title">{swOverview.containmentDiagram.name || 'Containment & segregation'}</h2>
                                                <button type="button" className="se-crosslink" onClick={() => openDiagram(swOverview.containmentDiagram!)}>
                                                    Open in diagram editor ↗
                                                </button>
                                            </div>
                                            <InlineDiagramWithWriteup
                                                diagramRef={swOverview.containmentDiagram.id}
                                                model={model}
                                                height="520"
                                                connected={connected}
                                                dhfSettings={dhfSettings}
                                                onSaveAttr={updateElementAttribute}
                                            />
                                        </section>
                                    )}
                                    <FilterableElementTable
                                        title="Containment & segregation"
                                        items={swOverview.containmentItems}
                                        emptyMessage="No containment boundaries or safety-class segregated software items modeled here yet."
                                        onSelect={el => openNode(el.id)}
                                    />
                                </div>
                            );
                        }

                        // Default Software landing: 7 clean schematic tiles
                        return (
                            <div className="se-workbench-tiles">
                                <button type="button" className={`se-wb-tile${hasModules ? ' is-available' : ' is-disabled'}`} disabled={!hasModules} onClick={() => setSwSection('modules')}>
                                    <div className="se-wb-schematic" aria-hidden="true">
                                        <svg viewBox="0 0 180 78" fill="none">
                                            <rect x="20" y="14" width="60" height="22" rx="4" fill="#F0FDFA" stroke="#0D9488" strokeWidth="1.2" />
                                            <rect x="100" y="14" width="60" height="22" rx="4" fill="#EFF6FF" stroke="#3B82F6" strokeWidth="1.2" />
                                            <rect x="20" y="44" width="60" height="22" rx="4" fill="#EFF6FF" stroke="#3B82F6" strokeWidth="1.2" />
                                            <rect x="100" y="44" width="60" height="22" rx="4" fill="#F0FDFA" stroke="#0D9488" strokeWidth="1.2" />
                                        </svg>
                                    </div>
                                    <div className="se-wb-tile-title">Modules</div>
                                    <div className="se-wb-tile-sub">{hasModules ? `${swOverview.modules.length} ${swOverview.modules.length === 1 ? 'module' : 'modules'}` : 'Not modeled yet'}</div>
                                </button>

                                <button type="button" className={`se-wb-tile${hasBreakdown ? ' is-available' : ' is-disabled'}`} disabled={!hasBreakdown} onClick={() => setSwSection('breakdown')}>
                                    <div className="se-wb-schematic" aria-hidden="true">
                                        <svg viewBox="0 0 180 78" fill="none">
                                            <rect x="64" y="8" width="52" height="18" rx="4" fill="#EFF6FF" stroke="#3B82F6" strokeWidth="1.2" />
                                            <path d="M90 26V38M34 38H146M34 38V48M90 38V48M146 38V48" stroke="#94A3B8" strokeWidth="1.2" />
                                            <rect x="12" y="48" width="44" height="18" rx="4" fill="#EFF6FF" stroke="#64748B" strokeWidth="1.2" />
                                            <rect x="68" y="48" width="44" height="18" rx="4" fill="#EFF6FF" stroke="#64748B" strokeWidth="1.2" />
                                            <rect x="124" y="48" width="44" height="18" rx="4" fill="#EFF6FF" stroke="#64748B" strokeWidth="1.2" />
                                        </svg>
                                    </div>
                                    <div className="se-wb-tile-title">Breakdown</div>
                                    <div className="se-wb-tile-sub">{hasBreakdown ? `${swOverview.directBreakdown.length} direct ${swOverview.directBreakdown.length === 1 ? 'child' : 'children'}` : 'Not modeled yet'}</div>
                                </button>

                                <button type="button" className={`se-wb-tile${hasIbd ? ' is-available' : ' is-disabled'}`} disabled={!hasIbd} onClick={() => setSwSection('ibd')}>
                                    <div className="se-wb-schematic" aria-hidden="true">
                                        <svg viewBox="0 0 180 78" fill="none">
                                            <rect x="10" y="10" width="160" height="58" rx="5" stroke="#CBD5E1" strokeWidth="1.2" />
                                            <rect x="18" y="18" width="32" height="13" rx="3" fill="#EFF6FF" stroke="#64748B" strokeWidth="1" />
                                            <rect x="18" y="46" width="32" height="13" rx="3" fill="#EFF6FF" stroke="#64748B" strokeWidth="1" />
                                            <rect x="70" y="18" width="40" height="42" rx="4" fill="#DBEAFE" stroke="#3B82F6" strokeWidth="1.2" />
                                            <rect x="130" y="22" width="32" height="13" rx="3" fill="#EFF6FF" stroke="#64748B" strokeWidth="1" />
                                            <rect x="130" y="44" width="32" height="13" rx="3" fill="#EFF6FF" stroke="#64748B" strokeWidth="1" />
                                            <path d="M50 25H70M50 52H70M110 29H130M110 50H130" stroke="#64748B" strokeWidth="1.1" />
                                        </svg>
                                    </div>
                                    <div className="se-wb-tile-title">Block diagram</div>
                                    <div className="se-wb-tile-sub">{hasIbd ? (swOverview.blockDiagram!.name || 'View interconnection') : 'Not created yet'}</div>
                                </button>

                                <button type="button" className={`se-wb-tile${hasIfaces ? ' is-available' : ' is-disabled'}`} disabled={!hasIfaces} onClick={() => setSwSection('interfaces')}>
                                    <div className="se-wb-schematic" aria-hidden="true">
                                        <svg viewBox="0 0 180 78" fill="none">
                                            <rect x="16" y="14" width="148" height="50" rx="4" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="1.2" />
                                            <rect x="16" y="14" width="148" height="13" rx="3" fill="#CBD5E1" />
                                            <rect x="17" y="39" width="146" height="12" fill="#EFF6FF" />
                                            <line x1="65" y1="14" x2="65" y2="64" stroke="#CBD5E1" strokeWidth="1" />
                                            <line x1="115" y1="14" x2="115" y2="64" stroke="#CBD5E1" strokeWidth="1" />
                                        </svg>
                                    </div>
                                    <div className="se-wb-tile-title">Interfaces</div>
                                    <div className="se-wb-tile-sub">{hasIfaces ? `${swOverview.interfaces.length} ${swOverview.interfaces.length === 1 ? 'interface' : 'interfaces'}` : 'Not modeled yet'}</div>
                                </button>

                                <button type="button" className={`se-wb-tile${hasSbom ? ' is-available' : ' is-disabled'}`} disabled={!hasSbom} onClick={() => setSwSection('sbom')}>
                                    <div className="se-wb-schematic" aria-hidden="true">
                                        <svg viewBox="0 0 180 78" fill="none">
                                            <rect x="16" y="14" width="148" height="50" rx="4" fill="#FFFFFF" stroke="#0D9488" strokeWidth="1.2" />
                                            <rect x="16" y="14" width="148" height="13" rx="3" fill="#CCFBF1" />
                                            <line x1="26" y1="36" x2="96" y2="36" stroke="#64748B" strokeWidth="2" strokeLinecap="round" />
                                            <line x1="138" y1="36" x2="152" y2="36" stroke="#0D9488" strokeWidth="2" strokeLinecap="round" />
                                            <line x1="26" y1="48" x2="112" y2="48" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
                                            <line x1="138" y1="48" x2="152" y2="48" stroke="#0D9488" strokeWidth="2" strokeLinecap="round" />
                                            <line x1="26" y1="58" x2="84" y2="58" stroke="#CBD5E1" strokeWidth="2" strokeLinecap="round" />
                                        </svg>
                                    </div>
                                    <div className="se-wb-tile-title">SBOM</div>
                                    <div className="se-wb-tile-sub">{hasSbom ? `${swOverview.sbomRows.length} rolled-up ${swOverview.sbomRows.length === 1 ? 'item' : 'items'}` : 'No software items'}</div>
                                </button>

                                <button type="button" className={`se-wb-tile${hasSbom ? ' is-available' : ' is-disabled'}`} disabled={!hasSbom} onClick={() => setSwSection('rollups')}>
                                    <div className="se-wb-schematic" aria-hidden="true">
                                        <svg viewBox="0 0 180 78" fill="none">
                                            <rect x="18" y="14" width="144" height="50" rx="6" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1.2" />
                                            <path d="M46 26H74L58 39L74 52H46" stroke="#0D9488" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                                            <rect x="92" y="42" width="12" height="14" rx="2" fill="#99F6E4" />
                                            <rect x="110" y="34" width="12" height="22" rx="2" fill="#5EEAD4" />
                                            <rect x="128" y="24" width="12" height="32" rx="2" fill="#0D9488" />
                                        </svg>
                                    </div>
                                    <div className="se-wb-tile-title">Roll-ups</div>
                                    <div className="se-wb-tile-sub">{hasSbom ? 'SBOM attribute roll-ups' : 'No SBOM items yet'}</div>
                                </button>

                                <button type="button" className={`se-wb-tile${hasSoup ? ' is-available' : ' is-disabled'}`} disabled={!hasSoup} onClick={() => setSwSection('soup')}>
                                    <div className="se-wb-schematic" aria-hidden="true">
                                        <svg viewBox="0 0 180 78" fill="none">
                                            <rect x="26" y="18" width="44" height="42" rx="6" fill="#FFFBEB" stroke="#F59E0B" strokeWidth="1.2" />
                                            <rect x="78" y="18" width="76" height="18" rx="4" fill="#F8FAFC" stroke="#94A3B8" strokeWidth="1.2" />
                                            <rect x="78" y="42" width="76" height="18" rx="4" fill="#F8FAFC" stroke="#94A3B8" strokeWidth="1.2" />
                                        </svg>
                                    </div>
                                    <div className="se-wb-tile-title">SOUP</div>
                                    <div className="se-wb-tile-sub">{hasSoup ? `${swOverview.soupItems.length} SOUP ${swOverview.soupItems.length === 1 ? 'item' : 'items'}` : 'No SOUP items'}</div>
                                </button>

                                <button type="button" className={`se-wb-tile${hasCyber ? ' is-available' : ' is-disabled'}`} disabled={!hasCyber} onClick={() => setSwSection('cybersecurity')}>
                                    <div className="se-wb-schematic" aria-hidden="true">
                                        <svg viewBox="0 0 180 78" fill="none">
                                            <path d="M90 12L122 24V42C122 56 108 64 90 69C72 64 58 56 58 42V24L90 12Z" fill="#EFF6FF" stroke="#3B82F6" strokeWidth="1.4" />
                                            <path d="M80 40L87 47L101 33" stroke="#0D9488" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                                        </svg>
                                    </div>
                                    <div className="se-wb-tile-title">Cybersecurity</div>
                                    <div className="se-wb-tile-sub">{hasCyber ? `${swOverview.cybersecurityItems.length} ${swOverview.cybersecurityItems.length === 1 ? 'item' : 'items'}` : 'Not modeled yet'}</div>
                                </button>

                                <button type="button" className={`se-wb-tile${hasDeploy ? ' is-available' : ' is-disabled'}`} disabled={!hasDeploy} onClick={() => setSwSection('deployment')}>
                                    <div className="se-wb-schematic" aria-hidden="true">
                                        <svg viewBox="0 0 180 78" fill="none">
                                            <rect x="20" y="14" width="54" height="20" rx="4" fill="#F0FDFA" stroke="#0D9488" strokeWidth="1.2" />
                                            <rect x="106" y="14" width="54" height="20" rx="4" fill="#F0FDFA" stroke="#0D9488" strokeWidth="1.2" />
                                            <path d="M47 34V46M133 34V46" stroke="#64748B" strokeWidth="1.3" strokeDasharray="3 2" />
                                            <rect x="28" y="46" width="124" height="20" rx="4" fill="#EFF6FF" stroke="#3B82F6" strokeWidth="1.3" />
                                        </svg>
                                    </div>
                                    <div className="se-wb-tile-title">HW deployment</div>
                                    <div className="se-wb-tile-sub">{hasDeploy ? `${swOverview.deploymentRows.length} ${swOverview.deploymentRows.length === 1 ? 'mapping' : 'mappings'}` : 'Not modeled yet'}</div>
                                </button>

                                <button type="button" className={`se-wb-tile${hasContain ? ' is-available' : ' is-disabled'}`} disabled={!hasContain} onClick={() => setSwSection('containment')}>
                                    <div className="se-wb-schematic" aria-hidden="true">
                                        <svg viewBox="0 0 180 78" fill="none">
                                            <rect x="16" y="12" width="148" height="54" rx="6" fill="#F8FAFC" stroke="#64748B" strokeWidth="1.2" strokeDasharray="4 3" />
                                            <rect x="26" y="22" width="58" height="34" rx="4" fill="#F0FDFA" stroke="#0D9488" strokeWidth="1.2" />
                                            <rect x="96" y="22" width="58" height="34" rx="4" fill="#FEF2F2" stroke="#EF4444" strokeWidth="1.2" />
                                        </svg>
                                    </div>
                                    <div className="se-wb-tile-title">Containment</div>
                                    <div className="se-wb-tile-sub">{hasContain ? `${swOverview.containmentItems.length} ${swOverview.containmentItems.length === 1 ? 'boundary' : 'boundaries'}` : 'Not modeled yet'}</div>
                                </button>

                                {showSwUiTile && (
                                    <button
                                        type="button"
                                        className={`se-wb-tile${hasUiScreens ? ' is-available' : ' is-disabled'}`}
                                        disabled={!hasUiScreens}
                                        title={hasUiScreens ? `Open UI screens for ${node.name}` : 'No UI screens associated yet'}
                                        onClick={() => {
                                            const url = new URL(window.location.href);
                                            url.searchParams.set('section', 'software');
                                            window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
                                            setActiveMode('ui-screens');
                                            setActiveView({ type: 'ui-screens' });
                                            navigate('/ui-screens');
                                        }}
                                    >
                                        <div className="se-wb-schematic" aria-hidden="true">
                                            <svg viewBox="0 0 180 78" fill="none">
                                                <rect x="20" y="10" width="140" height="58" rx="6" fill="#FFFFFF" stroke="#3B82F6" strokeWidth="1.3" />
                                                <rect x="20" y="10" width="140" height="12" rx="4" fill="#EFF6FF" />
                                                <circle cx="30" cy="16" r="2" fill="#94A3B8" />
                                                <circle cx="37" cy="16" r="2" fill="#94A3B8" />
                                                <rect x="28" y="28" width="36" height="32" rx="3" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1" />
                                                <rect x="70" y="28" width="82" height="14" rx="3" fill="#F0FDFA" stroke="#0D9488" strokeWidth="1.1" />
                                                <rect x="70" y="46" width="82" height="14" rx="3" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1" />
                                            </svg>
                                        </div>
                                        <div className="se-wb-tile-title">UI</div>
                                        <div className="se-wb-tile-sub">
                                            {hasUiScreens ? `${swOverview.uiScreens.length} UI ${swOverview.uiScreens.length === 1 ? 'screen' : 'screens'}` : 'Not modeled yet'}
                                        </div>
                                    </button>
                                )}
                            </div>
                        );
                    })()}

                    {/* ── INTERFACES TAB ───────────────────────────────────────── */}
                    {activeTab === 'interfaces' && (
                        <section className="se-group">
                            <div className="se-group-head">
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                    <h2 className="se-group-title">Interfaces &amp; connections</h2>
                                    <span className="se-tab-count">{interfaces.length}</span>
                                </div>
                                <div className="se-group-actions">
                                    {interfaces.length > 0 && (
                                        <PackageGroupToggle grouped={ifaceGroupByPkg} onChange={setIfaceGroupByPkg} />
                                    )}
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
                            </div>
                            {interfaces.length > 0 ? (
                                ifaceGroupByPkg ? (
                                    <div className="se-rel-groups">
                                        {groupByPackagePath(interfaces, i => i.peerId || i.id).map(([pkgName, groupIfaces]) => (
                                            <div key={pkgName} className="se-rel-group">
                                                <div className="se-rel-group-head">
                                                    <PackageHeading label={pkgName} />
                                                    <span className="se-tab-count">{groupIfaces.length}</span>
                                                </div>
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
                                                            {groupIfaces.map(iface => (
                                                                <tr key={iface.id}>
                                                                    <td className="se-td-strong">{iface.name}</td>
                                                                    <td><span className="se-pill">{iface.direction ?? iface.relationType}</span></td>
                                                                    <td>
                                                                        {iface.peerId ? (
                                                                            <button type="button" className="se-inline-link" onClick={() => openNode(iface.peerId!)}>
                                                                                {iface.peerName ?? iface.peerId} →
                                                                            </button>
                                                                        ) : '—'}
                                                                    </td>
                                                                    <td className="se-muted">{iface.portType ?? iface.flowItem ?? '—'}</td>
                                                                </tr>
                                                            ))}
                                                        </tbody>
                                                    </table>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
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
                                )
                            ) : (
                                <div className="se-empty">No ports or interface connections declared directly on this element.</div>
                            )}
                        </section>
                    )}

                    {/* ── RELATIONS TAB (Tabular, segregated by type, with + Add relation) ── */}
                    {activeTab === 'relations' && (() => {
                        const q = relSearch.trim().toLowerCase();
                        const visibleRelGroups = relationGroups
                            .filter(g => relTypeFilter === 'all' || g.type === relTypeFilter)
                            .map(g => ({
                                ...g,
                                rows: !q ? g.rows : g.rows.filter(r =>
                                    r.peerName.toLowerCase().includes(q)
                                    || r.peerKind.toLowerCase().includes(q)
                                    || (r.peerShortId?.toLowerCase().includes(q) ?? false)
                                    || g.label.toLowerCase().includes(q),
                                ),
                            }))
                            .filter(g => g.rows.length > 0);

                        const peerQuery = newRelPeerQuery.trim().toLowerCase();
                        const peerCandidates = addingRelation
                            ? Object.values(model.elements)
                                .filter(el => el.id !== node.id && el.id !== node.definitionId)
                                .filter(el => {
                                    if (!peerQuery) return true;
                                    const label = (el.attributes?.label || el.name || '').toLowerCase();
                                    return label.includes(peerQuery)
                                        || el.kind.toLowerCase().includes(peerQuery)
                                        || (el.shortId?.toLowerCase().includes(peerQuery) ?? false);
                                })
                                .slice(0, 40)
                            : [];

                        const handleCreateRelation = async () => {
                            const relType = newRelType || availableRelTypes[0]?.name;
                            if (!relType || !newRelPeerId) {
                                setRelError('Select both a relationship type and a target element.');
                                return;
                            }
                            setRelSaving(true);
                            setRelError(null);
                            try {
                                const sourceId = newRelDirection === 'outgoing' ? node.id : newRelPeerId;
                                const targetId = newRelDirection === 'outgoing' ? newRelPeerId : node.id;
                                const outcome = await createRelationship({
                                    type: relType,
                                    sourceId,
                                    targetId,
                                    direction: newRelDirection,
                                    selectedElementId: node.id,
                                });
                                if (!outcome.success) {
                                    setRelError(outcome.error || 'Could not create relationship.');
                                } else {
                                    setAddingRelation(false);
                                    setNewRelPeerId('');
                                    setNewRelPeerQuery('');
                                }
                            } catch (err) {
                                setRelError(err instanceof Error ? err.message : 'Failed to create relationship.');
                            } finally {
                                setRelSaving(false);
                            }
                        };

                        return (
                            <section className="se-group">
                                <div className="se-group-head">
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                        <h2 className="se-group-title">Relations</h2>
                                        <span className="se-tab-count">{totalRelations}</span>
                                    </div>
                                    <div className="se-group-actions">
                                        {relationGroups.length > 1 && (
                                            <select
                                                className="se-select"
                                                aria-label="Filter by relation type"
                                                value={relTypeFilter}
                                                onChange={e => setRelTypeFilter(e.target.value)}
                                            >
                                                <option value="all">All element types</option>
                                                {relationGroups.map(g => (
                                                    <option key={g.type} value={g.type}>
                                                        {g.label} ({g.rows.length})
                                                    </option>
                                                ))}
                                            </select>
                                        )}
                                        <input
                                            type="search"
                                            className="se-inline-search"
                                            placeholder="Search relations…"
                                            value={relSearch}
                                            onChange={e => setRelSearch(e.target.value)}
                                        />
                                        {connected && (
                                            <button
                                                type="button"
                                                className="se-btn-primary"
                                                onClick={() => {
                                                    setAddingRelation(o => !o);
                                                    setRelError(null);
                                                    if (!newRelType && availableRelTypes.length > 0) {
                                                        setNewRelType(availableRelTypes[0].name);
                                                    }
                                                }}
                                            >
                                                {addingRelation ? 'Close' : '+ Add relation'}
                                            </button>
                                        )}
                                    </div>
                                </div>

                                {addingRelation && (() => {
                                    const registries = getRegistries(model);
                                    const allRels = getRelationshipsForElement(model, node.element.id);
                                    return (
                                        <AddRelationshipDialog
                                            element={node.element}
                                            model={model}
                                            registries={registries}
                                            relationships={allRels}
                                            onCancel={() => setAddingRelation(false)}
                                            onConfirm={async request => {
                                                const outcome = await createRelationship({
                                                    ...request,
                                                    selectedElementId: node.element.id,
                                                });
                                                return outcome.success
                                                    ? { success: true }
                                                    : { success: false, error: outcome.error ?? 'The relationship could not be created.' };
                                            }}
                                            onRemove={async relationshipId => {
                                                const outcome = await useModelStore.getState().deleteRelationship(relationshipId);
                                                return outcome.success
                                                    ? { success: true }
                                                    : { success: false, error: outcome.error ?? 'The relationship could not be removed.' };
                                            }}
                                        />
                                    );
                                })()}

                                {visibleRelGroups.length > 0 ? (
                                    <div className="se-rel-groups">
                                        {visibleRelGroups.map(group => (
                                            <div key={group.type} className="se-rel-group">
                                                <div className="se-rel-group-head">
                                                    <span className="se-vp-title">{group.label}</span>
                                                    <span className="se-tab-count">{group.rows.length}</span>
                                                </div>
                                                <div className="se-table-wrap">
                                                    <table className="se-table">
                                                        <thead>
                                                            <tr>
                                                                <th>Related element</th>
                                                                <th style={{ width: 180 }}>Relation</th>
                                                                <th style={{ width: 130 }}>Direction</th>
                                                                <th style={{ width: 130 }}>ID</th>
                                                            </tr>
                                                        </thead>
                                                        <tbody>
                                                            {group.rows.map(row => (
                                                                <tr key={`${group.type}-${row.id}-${row.peerId}`}>
                                                                    <td className="se-td-strong">
                                                                        <button
                                                                            type="button"
                                                                            className="se-inline-link"
                                                                            onClick={() => openNode(row.peerId)}
                                                                        >
                                                                            {row.peerName}
                                                                        </button>
                                                                    </td>
                                                                    <td><span className="se-pill">{row.relLabel}</span></td>
                                                                    <td className="se-muted">
                                                                        {row.direction === 'outgoing' ? 'Outgoing →' : '← Incoming'}
                                                                    </td>
                                                                    <td className="se-muted">
                                                                        {row.peerShortId ? <code>{row.peerShortId}</code> : '—'}
                                                                    </td>
                                                                </tr>
                                                            ))}
                                                        </tbody>
                                                    </table>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="se-empty">
                                        {totalRelations === 0
                                            ? 'No relationships are attached to this element yet. Click "+ Add relation" to link one.'
                                            : 'No relations match your current filter.'}
                                    </div>
                                )}
                            </section>
                        );
                    })()}

                    {/* ── PROPERTIES TAB (Seamless inline SysML attribute editing) ── */}
                    {activeTab === 'properties' && (() => {
                        const el = node.element;
                        const attrEntries = Object.entries(el.attributes ?? {})
                            .filter(([, v]) => v !== undefined && v !== null)
                            .sort(([a], [b]) => a.localeCompare(b));

                        // Discover declared attributes from the ontology kind registry for `+ Add property`
                        const kindDef = model.registries?.kinds?.find(
                            k => k.name === el.kind || k.name.toLowerCase() === el.kind.toLowerCase(),
                        );
                        const existingKeys = new Set(attrEntries.map(([k]) => k));
                        const declaredAttrs = (kindDef?.attributes ?? [])
                            .map(a => a.name)
                            .filter(name => !existingKeys.has(name))
                            .sort((a, b) => a.localeCompare(b));

                        const saveProperty = (key: string, value: string) => {
                            if (key === '__name__') {
                                updateElementField(node.id, 'name', value);
                            } else {
                                updateElementAttribute(node.id, key, value);
                            }
                            applyEdit(node.id);
                            setEditingPropKey(null);
                        };

                        return (
                            <section className="se-group">
                                <div className="se-group-head">
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                        <h2 className="se-group-title">Properties</h2>
                                        <span className="se-tab-count">{attrEntries.length}</span>
                                    </div>
                                    {connected && (
                                        <button
                                            type="button"
                                            className="se-btn-primary"
                                            onClick={() => {
                                                setAddingProp(o => !o);
                                                setNewPropKey(declaredAttrs[0] ?? '');
                                                setNewPropVal('');
                                            }}
                                        >
                                            {addingProp ? 'Close' : '+ Add property'}
                                        </button>
                                    )}
                                </div>

                                {addingProp && (
                                    <div className="se-rel-composer">
                                        <div className="se-rel-composer-grid">
                                            <label className="se-rel-field">
                                                <span>Attribute</span>
                                                {declaredAttrs.length > 0 ? (
                                                    <select
                                                        className="se-select"
                                                        value={newPropKey}
                                                        onChange={e => setNewPropKey(e.target.value)}
                                                    >
                                                        {declaredAttrs.map(name => (
                                                            <option key={name} value={name}>{name}</option>
                                                        ))}
                                                    </select>
                                                ) : (
                                                    <input
                                                        type="text"
                                                        className="se-inline-search"
                                                        style={{ width: '100%' }}
                                                        placeholder="Attribute name (e.g. shortDescription)"
                                                        value={newPropKey}
                                                        onChange={e => setNewPropKey(e.target.value)}
                                                    />
                                                )}
                                            </label>
                                            <label className="se-rel-field se-rel-field--wide">
                                                <span>Value</span>
                                                <input
                                                    type="text"
                                                    className="se-inline-search"
                                                    style={{ width: '100%' }}
                                                    placeholder="Enter value…"
                                                    value={newPropVal}
                                                    onChange={e => setNewPropVal(e.target.value)}
                                                />
                                            </label>
                                        </div>
                                        <div className="se-md-editor-actions">
                                            <button
                                                type="button"
                                                className="se-btn-primary"
                                                disabled={!newPropKey.trim()}
                                                onClick={() => {
                                                    saveProperty(newPropKey.trim(), newPropVal);
                                                    setAddingProp(false);
                                                    setNewPropKey('');
                                                    setNewPropVal('');
                                                }}
                                            >
                                                Save to SysML
                                            </button>
                                            <button
                                                type="button"
                                                className="se-btn-secondary"
                                                onClick={() => setAddingProp(false)}
                                            >
                                                Cancel
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {/* Tabular Properties segregated by section */}
                                <div className="se-rel-groups">
                                    {/* Section 1: Identity */}
                                    <div className="se-rel-group">
                                        <div className="se-rel-group-head">
                                            <span className="se-vp-title">Identity</span>
                                        </div>
                                        <div className="se-table-wrap">
                                            <table className="se-table">
                                                <thead>
                                                    <tr>
                                                        <th style={{ width: 220 }}>Property</th>
                                                        <th>Value</th>
                                                        <th style={{ width: 64 }} />
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    <tr className="se-prop-row">
                                                        <td className="se-td-strong">Name</td>
                                                        <td>
                                                            {editingPropKey === '__name__' ? (
                                                                <div className="se-prop-edit-inline">
                                                                    <input
                                                                        type="text"
                                                                        className="se-inline-search"
                                                                        style={{ flex: 1, width: 'auto' }}
                                                                        value={propDraft}
                                                                        onChange={e => setPropDraft(e.target.value)}
                                                                        autoFocus
                                                                    />
                                                                    <button type="button" className="se-btn-primary" onClick={() => saveProperty('__name__', propDraft)}>Save</button>
                                                                    <button type="button" className="se-btn-secondary" onClick={() => setEditingPropKey(null)}>Cancel</button>
                                                                </div>
                                                            ) : (
                                                                <span>{el.name}</span>
                                                            )}
                                                        </td>
                                                        <td>
                                                            {connected && editingPropKey !== '__name__' && (
                                                                <button
                                                                    type="button"
                                                                    className="se-prop-edit-btn"
                                                                    title="Edit name"
                                                                    aria-label="Edit name"
                                                                    onClick={() => { setEditingPropKey('__name__'); setPropDraft(el.name); }}
                                                                >
                                                                    ✎
                                                                </button>
                                                            )}
                                                        </td>
                                                    </tr>
                                                    {node.shortId && (
                                                        <tr>
                                                            <td className="se-td-strong">Identifier</td>
                                                            <td><code>{node.shortId}</code></td>
                                                            <td />
                                                        </tr>
                                                    )}
                                                    <tr>
                                                        <td className="se-td-strong">Kind</td>
                                                        <td><span className="se-pill">{el.kind}</span></td>
                                                        <td />
                                                    </tr>
                                                    <tr>
                                                        <td className="se-td-strong">Element ID</td>
                                                        <td className="se-muted"><code>{el.id}</code></td>
                                                        <td />
                                                    </tr>
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>

                                    {/* Section 2: Attributes */}
                                    <div className="se-rel-group">
                                        <div className="se-rel-group-head">
                                            <span className="se-vp-title">Attributes</span>
                                            <span className="se-tab-count">{attrEntries.length}</span>
                                        </div>
                                        {attrEntries.length > 0 ? (
                                            <div className="se-table-wrap">
                                                <table className="se-table">
                                                    <thead>
                                                        <tr>
                                                            <th style={{ width: 220 }}>Attribute</th>
                                                            <th>Value</th>
                                                            <th style={{ width: 64 }} />
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {attrEntries.map(([key, val]) => {
                                                            const rawVal = String(val);
                                                            const isEnum = rawVal.includes('::');
                                                            const displayVal = isEnum ? rawVal.split('::').pop()! : rawVal;
                                                            return (
                                                                <tr key={key} className="se-prop-row">
                                                                    <td className="se-td-strong">{key}</td>
                                                                    <td>
                                                                        {editingPropKey === key ? (
                                                                            <div className="se-prop-edit-inline">
                                                                                <input
                                                                                    type="text"
                                                                                    className="se-inline-search"
                                                                                    style={{ flex: 1, width: 'auto' }}
                                                                                    value={propDraft}
                                                                                    onChange={e => setPropDraft(e.target.value)}
                                                                                    autoFocus
                                                                                />
                                                                                <button type="button" className="se-btn-primary" onClick={() => saveProperty(key, propDraft)}>Save</button>
                                                                                <button type="button" className="se-btn-secondary" onClick={() => setEditingPropKey(null)}>Cancel</button>
                                                                            </div>
                                                                        ) : isEnum ? (
                                                                            <span className="se-pill">{displayVal}</span>
                                                                        ) : (
                                                                            <span>{displayVal}</span>
                                                                        )}
                                                                    </td>
                                                                    <td>
                                                                        {connected && editingPropKey !== key && (
                                                                            <button
                                                                                type="button"
                                                                                className="se-prop-edit-btn"
                                                                                title={`Edit ${key}`}
                                                                                aria-label={`Edit ${key}`}
                                                                                onClick={() => {
                                                                                    setEditingPropKey(key);
                                                                                    setPropDraft(rawVal);
                                                                                }}
                                                                            >
                                                                                ✎
                                                                            </button>
                                                                        )}
                                                                    </td>
                                                                </tr>
                                                            );
                                                        })}
                                                    </tbody>
                                                </table>
                                            </div>
                                        ) : (
                                            <div className="se-empty">No SysML attributes set on {node.name} yet.</div>
                                        )}
                                    </div>
                                </div>
                            </section>
                        );
                    })()}

                    {activeTab === 'viewpoints' && renderDiagramList('View references', viewReferences)}

                    {/* ── ASSURANCE SUBMENU TABS (Tabular with filters) ────────── */}
                    {activeTab === 'assurance' && assuranceTabs && (() => {
                        const active = assuranceTabs[assuranceSubTab];
                        return (
                            <FilterableElementTable
                                key={assuranceSubTab}
                                title={active.title}
                                items={active.items}
                                emptyMessage={active.empty}
                                action={active.action}
                                onSelect={el => openNode(el.id)}
                            />
                        );
                    })()}

                    {/* ── DOCUMENTS TAB: Version Selector + V-Cycle Segregated Table ── */}
                    {activeTab === 'documents' && assurance && (() => {
                        const q = docSearch.trim().toLowerCase();
                        const visiblePhases = documentsByPhase
                            .filter(phase => activeDocPhase === 'all' || phase.key === activeDocPhase)
                            .map(phase => ({
                                ...phase,
                                items: phase.items.filter(doc => {
                                    if (docKind !== 'all' && doc.dhf !== (docKind === 'dhf')) return false;
                                    if (docSourceFilter !== 'all' && doc.source !== docSourceFilter) return false;
                                    if (!q) return true;
                                    return doc.title.toLowerCase().includes(q)
                                        || doc.id.toLowerCase().includes(q)
                                        || doc.group.toLowerCase().includes(q)
                                        || phase.label.toLowerCase().includes(q);
                                }),
                            }))
                            .filter(phase => phase.items.length > 0);

                        const visibleCount = visiblePhases.reduce((n, p) => n + p.items.length, 0);

                        const hasActiveFilter = docKind !== 'all'
                            || docVersion !== 'working'
                            || activeDocPhase !== 'all'
                            || docSourceFilter !== 'all'
                            || q.length > 0;

                        return (
                            <section className="se-group">
                                <div className="se-group-head">
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                                        <h2 className="se-group-title">Documents</h2>
                                        <span className="se-tab-count">{visibleCount}</span>
                                    </div>
                                    <div className="se-group-actions">
                                        <ViewModeToggle mode={docView} onChange={setDocView} />
                                        <button
                                            type="button"
                                            className="se-icon-btn"
                                            disabled={!connected}
                                            title={connected ? 'New document definition or MEMO document' : 'Connect to the project to add a document'}
                                            aria-label="New document"
                                            onClick={() => {
                                                setDefError(null);
                                                setNewDocStep('definition');
                                            }}
                                        >
                                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                                                <polyline points="14 2 14 8 20 8" />
                                                <line x1="12" y1="18" x2="12" y2="12" />
                                                <line x1="9" y1="15" x2="15" y2="15" />
                                            </svg>
                                        </button>
                                    </div>
                                </div>

                                {/* Cohesive filter toolbar below header */}
                                <div className="se-filter-bar" role="search" aria-label="Filter documents">
                                    <div className="se-filter-search-wrap">
                                        <svg className="se-filter-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                            <circle cx="11" cy="11" r="8" />
                                            <line x1="21" y1="21" x2="16.65" y2="16.65" />
                                        </svg>
                                        <input
                                            type="search"
                                            className="se-filter-search"
                                            placeholder="Filter documents…"
                                            value={docSearch}
                                            onChange={e => setDocSearch(e.target.value)}
                                        />
                                    </div>

                                    <span className="se-filter-divider" aria-hidden="true" />

                                    <div className={`se-filter-field${docVersion !== 'working' ? ' is-active' : ''}`}>
                                        <svg className="se-filter-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                            <line x1="6" y1="3" x2="6" y2="15" />
                                            <circle cx="18" cy="6" r="3" />
                                            <circle cx="6" cy="18" r="3" />
                                            <path d="M18 9a9 9 0 0 1-9 9" />
                                        </svg>
                                        <select
                                            className="se-filter-select"
                                            aria-label={`Select version of ${node.name}`}
                                            value={docVersion}
                                            onChange={e => setDocVersion(e.target.value)}
                                        >
                                            <option value="working">{node.name} — Current</option>
                                            {nodeReleases.map(rel => (
                                                <option key={rel.id} value={rel.id}>
                                                    {rel.label}{rel.revision ? ` · rev ${rel.revision}` : ''}{rel.status ? ` (${rel.status})` : ''}
                                                </option>
                                            ))}
                                        </select>
                                        <svg className="se-filter-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                            <polyline points="6 9 12 15 18 9" />
                                        </svg>
                                    </div>

                                    <div className={`se-filter-field${docKind !== 'all' ? ' is-active' : ''}`}>
                                        <svg className="se-filter-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                                            <polyline points="14 2 14 8 20 8" />
                                        </svg>
                                        <select
                                            className="se-filter-select"
                                            aria-label="Document classification"
                                            value={docKind}
                                            onChange={e => setDocKind(e.target.value)}
                                        >
                                            <option value="all">All documents</option>
                                            <option value="dhf">DHF</option>
                                            <option value="general">General</option>
                                        </select>
                                        <svg className="se-filter-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                            <polyline points="6 9 12 15 18 9" />
                                        </svg>
                                    </div>

                                    {documentsByPhase.length > 1 && (
                                        <div className={`se-filter-field${activeDocPhase !== 'all' ? ' is-active' : ''}`}>
                                            <svg className="se-filter-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                <polygon points="12 2 2 7 12 12 22 7 12 2" />
                                                <polyline points="2 17 12 22 22 17" />
                                                <polyline points="2 12 12 17 22 12" />
                                            </svg>
                                            <select
                                                className="se-filter-select"
                                                aria-label="Filter by V-Cycle phase"
                                                value={activeDocPhase}
                                                onChange={e => setActiveDocPhase(e.target.value)}
                                            >
                                                <option value="all">All phases</option>
                                                {documentsByPhase.map(p => (
                                                    <option key={p.key} value={p.key}>
                                                        {p.label} ({p.items.length})
                                                    </option>
                                                ))}
                                            </select>
                                            <svg className="se-filter-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                <polyline points="6 9 12 15 18 9" />
                                            </svg>
                                        </div>
                                    )}

                                    <div className={`se-filter-field${docSourceFilter !== 'all' ? ' is-active' : ''}`}>
                                        <svg className="se-filter-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                            <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                                        </svg>
                                        <select
                                            className="se-filter-select"
                                            aria-label="Filter by document source"
                                            value={docSourceFilter}
                                            onChange={e => setDocSourceFilter(e.target.value as 'all' | 'memo' | 'external')}
                                        >
                                            <option value="all">All sources</option>
                                            <option value="memo">MEMO authored</option>
                                            <option value="external">External / controlled</option>
                                        </select>
                                        <svg className="se-filter-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                            <polyline points="6 9 12 15 18 9" />
                                        </svg>
                                    </div>

                                    {hasActiveFilter && (
                                        <button
                                            type="button"
                                            className="se-filter-reset"
                                            title="Clear all filters"
                                            onClick={() => {
                                                setDocKind('all');
                                                setDocVersion('working');
                                                setActiveDocPhase('all');
                                                setDocSourceFilter('all');
                                                setDocSearch('');
                                            }}
                                        >
                                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                <line x1="18" y1="6" x2="6" y2="18" />
                                                <line x1="6" y1="6" x2="18" y2="18" />
                                            </svg>
                                            Clear
                                        </button>
                                    )}
                                </div>

                                {visiblePhases.length > 0 ? (
                                    <div className="se-rel-groups">
                                        {visiblePhases.map(phase => (
                                            <div key={phase.key} className="se-rel-group">
                                                <div className="se-rel-group-head">
                                                    <span className="se-vp-title">{phase.label}</span>
                                                    <span className="se-tab-count">{phase.items.length}</span>
                                                </div>
                                                {docView === 'cards' ? (
                                                    <div className="se-doc-grid">
                                                        {phase.items.map(doc => (
                                                            <div
                                                                key={doc.definitionId ?? doc.id}
                                                                className="se-doc-card"
                                                                onClick={() => {
                                                                    if (doc.workbenchId) openDocument(doc.workbenchId, 'preview');
                                                                    else if (doc.definitionId && model.elements[doc.definitionId]) {
                                                                        openElementDetail(doc.definitionId);
                                                                    }
                                                                }}
                                                            >
                                                                <div className="se-doc-card-top">
                                                                    <div className="se-doc-card-icon" aria-hidden="true">
                                                                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                                                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                                                                            <polyline points="14 2 14 8 20 8" />
                                                                            <line x1="16" y1="13" x2="8" y2="13" />
                                                                            <line x1="16" y1="17" x2="8" y2="17" />
                                                                        </svg>
                                                                    </div>
                                                                    <div className="se-row-actions" onClick={e => e.stopPropagation()}>
                                                                        {(doc.workbenchId || (doc.definitionId && model.elements[doc.definitionId])) && (
                                                                            <button
                                                                                type="button"
                                                                                className="se-row-icon-btn"
                                                                                title={`View ${doc.title}`}
                                                                                aria-label={`View ${doc.title}`}
                                                                                onClick={() => {
                                                                                    if (doc.workbenchId) {
                                                                                        openDocument(doc.workbenchId, 'preview');
                                                                                    } else if (doc.definitionId && model.elements[doc.definitionId]) {
                                                                                        openElementDetail(doc.definitionId);
                                                                                    }
                                                                                }}
                                                                            >
                                                                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                                                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                                                                    <circle cx="12" cy="12" r="3" />
                                                                                </svg>
                                                                            </button>
                                                                        )}
                                                                        {connected && (doc.workbenchId || doc.definitionId) && (
                                                                            <button
                                                                                type="button"
                                                                                className="se-row-delete-btn"
                                                                                title={`Delete ${doc.title}`}
                                                                                aria-label={`Delete ${doc.title}`}
                                                                                onClick={async () => {
                                                                                    if (!(await confirmDocumentDelete(doc.title || doc.id))) return;
                                                                                    if (doc.workbenchId) removeDhfDocument(doc.workbenchId);
                                                                                    if (doc.definitionId) await deleteModelElement(doc.definitionId);
                                                                                }}
                                                                            >
                                                                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                                                    <polyline points="3 6 5 6 21 6" />
                                                                                    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                                                                                    <path d="M10 11v6" />
                                                                                    <path d="M14 11v6" />
                                                                                    <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                                                                                </svg>
                                                                            </button>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                                <code className="se-doc-card-id">{doc.id}</code>
                                                                <div className="se-doc-card-title">{doc.title}</div>
                                                                <div className="se-doc-card-meta">
                                                                    <span className="se-pill">{doc.dhf ? 'DHF' : 'General'}</span>
                                                                    <span className="se-muted">{doc.group}</span>
                                                                    <span className="se-muted">· {doc.revision ? 'Rev ' + doc.revision : doc.workbenchId ? 'MEMO' : 'Model'}</span>
                                                                </div>
                                                            </div>
                                                        ))}
                                                    </div>
                                                ) : (
                                                <div className="se-table-wrap">
                                                    <table className="se-table">
                                                        <thead>
                                                            <tr>
                                                                <th style={{ width: 130 }}>Document ID</th>
                                                                <th>Title</th>
                                                                <th style={{ width: 180 }}>Category</th>
                                                                <th>Classification</th>
                                                                <th>Source</th>
                                                                <th style={{ width: 140 }} />
                                                            </tr>
                                                        </thead>
                                                        <tbody>
                                                            {phase.items.map(doc => (
                                                            <tr key={doc.definitionId ?? doc.id}>
                                                                <td><code>{doc.id}</code></td>
                                                                <td className="se-td-strong">
                                                                    {doc.workbenchId ? <button type="button" className="se-inline-link"
                                                                        onClick={() => openDocument(doc.workbenchId!)}>{doc.title}</button>
                                                                        : doc.definitionId && model.elements[doc.definitionId]
                                                                            ? <button type="button" className="se-inline-link" onClick={() => { openElementDetail(doc.definitionId!); }}>{doc.title}</button>
                                                                            : doc.title}
                                                                </td>
                                                                <td className="se-muted">{doc.group}</td>
                                                                <td><span className="se-pill">{doc.dhf ? 'DHF' : 'General'}</span></td>
                                                                <td>{doc.revision ? 'Rev ' + doc.revision : doc.workbenchId ? 'MEMO' : 'Model'}</td>
                                                                <td style={{ textAlign: 'right' }}>
                                                                    <div className="se-row-actions">
                                                                        {(doc.workbenchId || (doc.definitionId && model.elements[doc.definitionId])) && (
                                                                            <button
                                                                                type="button"
                                                                                className="se-row-icon-btn"
                                                                                title={`View ${doc.title}`}
                                                                                aria-label={`View ${doc.title}`}
                                                                                onClick={() => {
                                                                                    if (doc.workbenchId) {
                                                                                        openDocument(doc.workbenchId, 'preview');
                                                                                    } else if (doc.definitionId && model.elements[doc.definitionId]) {
                                                                                        openElementDetail(doc.definitionId);
                                                                                    }
                                                                                }}
                                                                            >
                                                                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                                                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                                                                    <circle cx="12" cy="12" r="3" />
                                                                                </svg>
                                                                            </button>
                                                                        )}
                                                                        {doc.uri && /^(https?:|[^:/]+\/)/i.test(doc.uri) && (
                                                                            <a href={doc.uri} target="_blank" rel="noreferrer" className="se-inline-link">
                                                                                Open ↗
                                                                            </a>
                                                                        )}
                                                                        {connected && (doc.workbenchId || doc.definitionId) && (
                                                                            <button
                                                                                type="button"
                                                                                className="se-row-delete-btn"
                                                                                title={`Delete ${doc.title}`}
                                                                                aria-label={`Delete ${doc.title}`}
                                                                                onClick={async () => {
                                                                                    if (!(await confirmDocumentDelete(doc.title || doc.id))) return;
                                                                                    if (doc.workbenchId) removeDhfDocument(doc.workbenchId);
                                                                                    if (doc.definitionId) await deleteModelElement(doc.definitionId);
                                                                                }}
                                                                            >
                                                                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                                                    <polyline points="3 6 5 6 21 6" />
                                                                                    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                                                                                    <path d="M10 11v6" />
                                                                                    <path d="M14 11v6" />
                                                                                    <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                                                                                </svg>
                                                                            </button>
                                                                        )}
                                                                    </div>
                                                                </td>
                                                            </tr>
                                                        ))}
                                                        </tbody>
                                                    </table>
                                                </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="se-empty">No documents match the selected version or filters.</div>
                                )}
                            </section>
                        );
                    })()}
                </div>
            </main>
            </div>

            {pickerTargetId && <ProjectImagePicker assets={assets} onClose={() => setPickerTargetId(null)}
                onSelect={url => {
                    saveImage(pickerTargetId, url);
                    if (connected && model.elements[pickerTargetId]?.attributes?.image !== undefined) {
                        updateElementAttribute(pickerTargetId, 'image', url?.replace(/^\//, '') ?? '');
                        applyEdit(pickerTargetId);
                    }
                    setImageVersion(v => v + 1);
                    setPickerTargetId(null);
                }} />}
        </div>
    );
}

/** Reusable filterable tabular view for Assurance submenus, Capabilities, and Features */
function FilterableElementTable({
    title,
    items,
    emptyMessage,
    action,
    onSelect,
}: {
    title: string;
    items: readonly MemoElement[];
    emptyMessage: string;
    action?: { label: string; onClick: () => void };
    onSelect: (el: MemoElement) => void;
}) {
    const [search, setSearch] = useState('');
    const [kindFilter, setKindFilter] = useState('all');
    const [statusFilter, setStatusFilter] = useState('all');
    const [groupByPackage, setGroupByPackage] = useState(false);

    const kinds = useMemo(() => [...new Set(items.map(i => i.kind))].sort(), [items]);
    const statuses = useMemo(
        () => [...new Set(items.map(i => i.attributes?.status?.split('::').pop()).filter((s): s is string => Boolean(s)))].sort(),
        [items],
    );

    const q = search.trim().toLowerCase();
    const filtered = useMemo(() => {
        return items.filter(el => {
            if (kindFilter !== 'all' && el.kind !== kindFilter) return false;
            const st = el.attributes?.status?.split('::').pop() ?? '';
            if (statusFilter !== 'all' && st !== statusFilter) return false;
            if (!q) return true;
            const label = (el.attributes?.label || el.name || '').toLowerCase();
            const id = (el.displayId || el.shortId || el.attributes?.providedId || '').toLowerCase();
            const doc = (el.doc || el.attributes?.shortDescription || '').toLowerCase();
            return label.includes(q) || id.includes(q) || doc.includes(q) || el.kind.toLowerCase().includes(q);
        });
    }, [items, kindFilter, statusFilter, q]);

    return (
        <section className="se-group">
            <div className="se-group-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <h2 className="se-group-title">{title}</h2>
                    <span className="se-tab-count">{filtered.length}</span>
                </div>
                <div className="se-group-actions">
                    {items.length > 0 && (
                        <PackageGroupToggle grouped={groupByPackage} onChange={setGroupByPackage} />
                    )}
                    {kinds.length > 1 && (
                        <select className="se-select" aria-label={`Filter ${title} by kind`} value={kindFilter} onChange={e => setKindFilter(e.target.value)}>
                            <option value="all">All types</option>
                            {kinds.map(k => <option key={k} value={k}>{k}</option>)}
                        </select>
                    )}
                    {statuses.length > 0 && (
                        <select className="se-select" aria-label={`Filter ${title} by status`} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
                            <option value="all">All statuses</option>
                            {statuses.map(s => <option key={s} value={s}>{s}</option>)}
                        </select>
                    )}
                    {items.length > 0 && (
                        <input
                            type="search"
                            className="se-inline-search"
                            placeholder={`Filter ${title.toLowerCase()}…`}
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                        />
                    )}
                    {action && (
                        <button type="button" className="se-crosslink" onClick={action.onClick}>
                            {action.label}
                        </button>
                    )}
                </div>
            </div>

            {filtered.length > 0 ? (
                groupByPackage ? (
                    <div className="se-rel-groups">
                        {groupByPackagePath(filtered.slice(0, 200), el => el.id).map(([pkgName, pkgItems]) => (
                            <div key={pkgName} className="se-rel-group">
                                <div className="se-rel-group-head">
                                    <PackageHeading label={pkgName} />
                                    <span className="se-tab-count">{pkgItems.length}</span>
                                </div>
                                <div className="se-table-wrap">
                                    <table className="se-table">
                                        <thead>
                                            <tr>
                                                <th style={{ width: 130 }}>ID</th>
                                                <th style={{ width: 260 }}>Name</th>
                                                <th style={{ width: 170 }}>Kind</th>
                                                {statuses.length > 0 && <th style={{ width: 120 }}>Status</th>}
                                                <th>Description</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {pkgItems.map(el => {
                                                const id = el.displayId || el.attributes?.providedId || el.shortId;
                                                const label = el.attributes?.label || el.name;
                                                const st = el.attributes?.status?.split('::').pop();
                                                const desc = (el.attributes?.shortDescription || el.doc || '').replace(/\s+/g, ' ').trim();
                                                return (
                                                    <tr key={el.id}>
                                                        <td>{id ? <code>{id}</code> : <span className="se-muted">—</span>}</td>
                                                        <td className="se-td-strong">
                                                            <button type="button" className="se-inline-link" onClick={() => onSelect(el)}>
                                                                {label}
                                                            </button>
                                                        </td>
                                                        <td><span className="se-pill">{el.kind}</span></td>
                                                        {statuses.length > 0 && <td className="se-muted">{st || '—'}</td>}
                                                        <td className="se-muted">
                                                            {desc.length > 140 ? `${desc.slice(0, 140)}…` : (desc || '—')}
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        ))}
                    </div>
                ) : (
                <div className="se-table-wrap">
                    <table className="se-table">
                        <thead>
                            <tr>
                                <th style={{ width: 130 }}>ID</th>
                                <th style={{ width: 260 }}>Name</th>
                                <th style={{ width: 170 }}>Kind</th>
                                {statuses.length > 0 && <th style={{ width: 120 }}>Status</th>}
                                <th>Description</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filtered.slice(0, 200).map(el => {
                                const id = el.displayId || el.attributes?.providedId || el.shortId;
                                const label = el.attributes?.label || el.name;
                                const st = el.attributes?.status?.split('::').pop();
                                const desc = (el.attributes?.shortDescription || el.doc || '').replace(/\s+/g, ' ').trim();
                                return (
                                    <tr key={el.id}>
                                        <td>{id ? <code>{id}</code> : <span className="se-muted">—</span>}</td>
                                        <td className="se-td-strong">
                                            <button type="button" className="se-inline-link" onClick={() => onSelect(el)}>
                                                {label}
                                            </button>
                                        </td>
                                        <td><span className="se-pill">{el.kind}</span></td>
                                        {statuses.length > 0 && <td className="se-muted">{st || '—'}</td>}
                                        <td className="se-muted">
                                            {desc.length > 140 ? `${desc.slice(0, 140)}…` : (desc || '—')}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
                )
            ) : (
                <div className="se-empty">
                    {items.length === 0 ? emptyMessage : `No ${title.toLowerCase()} match your current filter.`}
                </div>
            )}
        </section>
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
    return (
        <div className={`se-origin-section ${tone === 'external' ? 'se-origin-section--external' : ''}`}>
            <div className="se-origin-banner">
                <span className={`se-origin-dot se-origin-dot--${tone}`} />
                <span className="se-origin-label">{label}</span>
                <span className="se-tab-count">{totalCount}</span>
            </div>

            {systemShelves(groups, tone).map(group => (
                <SymmetricShelf key={group.key} heading={group.label} count={group.systems.length}>
                    {group.systems.map(item => (
                        <AppleTvCard
                            key={item.id}
                            item={item}
                            eyebrowOverride={group.packed ? item.categoryLabel : undefined}
                            excludeTag={group.packed ? undefined : group.label}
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
    const img = posterImage(item.id, item.targetId);
    const snippet = item.doc || item.subtitle;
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
                <ExplorePosterStage image={img} name={item.name} tier={item.tier}>
                    {item.badge && (
                        <span className={`se-poster-badge se-poster-badge--${item.badgeTone ?? 'slate'}`}>
                            {item.badge}
                        </span>
                    )}
                    {item.childCount > 0 && (
                        <span className="se-poster-pill">{item.childCount}</span>
                    )}
                </ExplorePosterStage>
                <div className="se-poster-meta">
                    <div className="se-poster-eyebrow">{eyebrowOverride ?? item.kindLabel}</div>
                    <div className="se-poster-title">{item.name}</div>
                    {snippet && snippet !== item.kindLabel && <p className="se-poster-desc">{snippet}</p>}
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
                className="se-poster-edit-icon"
                title={img ? 'Change image' : 'Choose image from project assets'}
                aria-label={`Edit image for ${item.name}`}
                onClick={e => {
                    e.stopPropagation();
                    onEditImage();
                }}
            >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                </svg>
            </button>
        </div>
    );
}

/** Reusable symmetric Apple TV+ shelf for any level's children */
function ViewModeToggle({
    mode,
    onChange,
}: {
    mode: 'cards' | 'table';
    onChange: (mode: 'cards' | 'table') => void;
}) {
    return (
        <div className="se-view-toggle" role="group" aria-label="View layout">
            <button
                type="button"
                className={`se-view-toggle-btn${mode === 'cards' ? ' is-active' : ''}`}
                title="Icon / card view"
                aria-label="Icon view"
                aria-pressed={mode === 'cards'}
                onClick={() => onChange('cards')}
            >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="7" height="7" rx="1" />
                    <rect x="14" y="3" width="7" height="7" rx="1" />
                    <rect x="3" y="14" width="7" height="7" rx="1" />
                    <rect x="14" y="14" width="7" height="7" rx="1" />
                </svg>
            </button>
            <button
                type="button"
                className={`se-view-toggle-btn${mode === 'table' ? ' is-active' : ''}`}
                title="Table view"
                aria-label="Table view"
                aria-pressed={mode === 'table'}
                onClick={() => onChange('table')}
            >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="3" y1="6" x2="21" y2="6" />
                    <line x1="3" y1="12" x2="21" y2="12" />
                    <line x1="3" y1="18" x2="21" y2="18" />
                </svg>
            </button>
        </div>
    );
}

function packagePathOf(qualifiedId: string): string {
    const idx = qualifiedId.lastIndexOf('::');
    return idx > 0 ? qualifiedId.slice(0, idx) : 'Root';
}

function groupByPackagePath<T>(items: readonly T[], getId: (item: T) => string): [string, T[]][] {
    const map = new Map<string, T[]>();
    for (const item of items) {
        const pkg = packagePathOf(getId(item));
        const list = map.get(pkg);
        if (list) list.push(item);
        else map.set(pkg, [item]);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}

function PackageHeading({ label }: { label: string }) {
    return (
        <span className="se-vp-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#0F766E" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
            </svg>
            <span style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace', fontSize: 13 }}>{label}</span>
        </span>
    );
}

function PackageGroupToggle({
    grouped,
    onChange,
}: {
    grouped: boolean;
    onChange: (grouped: boolean) => void;
}) {
    return (
        <div className="se-view-toggle" role="group" aria-label="Package grouping">
            <button
                type="button"
                className={`se-view-toggle-btn${grouped ? ' is-active' : ''}`}
                title="Group by package"
                aria-label="Group by package"
                aria-pressed={grouped}
                onClick={() => onChange(!grouped)}
            >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                </svg>
            </button>
        </div>
    );
}

function SymmetricCardGroup({
    heading,
    items,
    imageVersion,
    viewMode = 'cards',
    onChangeViewMode,
    groupByPackage = false,
    onChangeGroupByPackage,
    onSelect,
    onEditImage,
}: {
    heading: string;
    items: readonly ExploreCardItem[];
    imageVersion: number;
    viewMode?: 'cards' | 'table';
    onChangeViewMode?: (mode: 'cards' | 'table') => void;
    groupByPackage?: boolean;
    onChangeGroupByPackage?: (grouped: boolean) => void;
    onSelect: (item: ExploreCardItem) => void;
    onEditImage: (id: string) => void;
}) {
    if (items.length === 0) return null;

    const renderTable = (rows: readonly ExploreCardItem[]) => (
        <div className="se-table-wrap">
            <table className="se-table">
                <thead>
                    <tr>
                        <th style={{ width: 120 }}>ID</th>
                        <th style={{ width: 240 }}>Name</th>
                        <th style={{ width: 180 }}>Type</th>
                        <th>Description</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map(item => (
                        <tr key={item.id}>
                            <td><code>{item.shortId || '—'}</code></td>
                            <td className="se-td-strong">
                                <button type="button" className="se-inline-link" onClick={() => onSelect(item)}>
                                    {item.name}
                                </button>
                            </td>
                            <td><span className="se-pill">{item.kindLabel || item.tier}</span></td>
                            <td className="se-muted">{item.doc || item.subtitle || '—'}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );

    const renderRows = (rows: readonly ExploreCardItem[]) => {
        if (viewMode === 'cards') return (
            <div className="se-grid se-poster-grid">
                {rows.map(item => (
                    <AppleTvCard
                        key={item.id}
                        item={item}
                        imageVersion={imageVersion}
                        onSelect={() => onSelect(item)}
                        onEditImage={() => onEditImage(item.targetId)}
                    />
                ))}
            </div>
        );
        if (!groupByPackage) return renderTable(rows);
        return groupByPackagePath(rows, item => item.id).map(([pkg, members]) => (
            <div key={pkg} className="se-rel-group">
                <div className="se-rel-group-head">
                    <PackageHeading label={pkg} />
                    <span className="se-tab-count">{members.length}</span>
                </div>
                {renderTable(members)}
            </div>
        ));
    };
    const groups = [
        { label: 'Internal', rows: items.filter(item => !item.external) },
        { label: 'External', rows: items.filter(item => item.external) },
    ].filter(group => group.rows.length);
    return (
        <section className="se-group">
            <div className="se-group-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <h2 className="se-group-title">{heading}</h2>
                    <span className="se-tab-count">{items.length}</span>
                </div>
                <div className="se-group-actions">
                    {onChangeViewMode && <ViewModeToggle mode={viewMode} onChange={onChangeViewMode} />}
                    {viewMode === 'table' && onChangeGroupByPackage && (
                        <PackageGroupToggle grouped={groupByPackage} onChange={onChangeGroupByPackage} />
                    )}
                </div>
            </div>
            <div className="se-rel-groups">
                {groups.map(({ label, rows }) => (
                    <div className="se-rel-group" key={label}>
                        {(groups.length > 1 || label === 'External') && <div className="se-rel-group-head">
                            <span className="se-vp-title">{label}</span>
                            <span className="se-tab-count">{rows.length}</span>
                        </div>}
                        {renderRows(rows)}
                    </div>
                ))}
            </div>
        </section>
    );
}

function SectionTabs<K extends string>({ label, tabs, active, onSelect }: {
    label: string;
    tabs: readonly (readonly [K, string, number])[];
    active: string;
    onSelect: (key: K) => void;
}) {
    return (
        <nav className="se-tabs" aria-label={label + ' sections'}>
            {tabs.map(([key, title, count]) => (
                <button key={key} type="button" className={`se-tab ${active === key ? 'se-tab--active' : ''}`}
                    aria-current={active === key ? 'page' : undefined} onClick={() => onSelect(key)}>
                    {title}
                    {count > 0 && <span className="se-tab-count">{count}</span>}
                </button>
            ))}
        </nav>
    );
}

function CollapsibleDiagramPicker({
    label,
    items,
    activeId,
    collapsed,
    onToggleCollapse,
    onSelect,
    children,
}: {
    label: string;
    items: { id: string; title: string; subtitle: string }[];
    activeId: string | null;
    collapsed: boolean;
    onToggleCollapse: () => void;
    onSelect: (id: string) => void;
    children: React.ReactNode;
}) {
    return (
        <div className={`se-flow-split${collapsed ? ' se-flow-split--collapsed' : ''}`}>
            {collapsed ? (
                <button
                    type="button"
                    className="se-flow-rail"
                    onClick={onToggleCollapse}
                    title={`Expand ${label.toLowerCase()} (${items.length})`}
                    aria-label={`Expand ${label.toLowerCase()}`}
                >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="3" y="3" width="18" height="18" rx="2" />
                        <path d="M9 3v18" />
                        <path d="m14 9 3 3-3 3" />
                    </svg>
                    <span className="se-flow-rail-label">{label} · {items.length}</span>
                </button>
            ) : (
                <aside className="se-flow-list" aria-label={label}>
                    <div className="se-flow-list-head">
                        <span className="se-flow-list-title">{label} ({items.length})</span>
                        <button
                            type="button"
                            className="se-flow-collapse-btn"
                            onClick={onToggleCollapse}
                            title="Minimize list"
                            aria-label="Minimize list"
                        >
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <rect x="3" y="3" width="18" height="18" rx="2" />
                                <path d="M9 3v18" />
                                <path d="m16 15-3-3 3-3" />
                            </svg>
                        </button>
                    </div>
                    {items.map(item => (
                        <button
                            key={item.id}
                            type="button"
                            className={`se-flow-item${activeId === item.id ? ' is-active' : ''}`}
                            onClick={() => onSelect(item.id)}
                        >
                            <span className="se-flow-item-title">{item.title}</span>
                            <span className="se-flow-item-sub">{item.subtitle}</span>
                        </button>
                    ))}
                </aside>
            )}
            <div className="se-flow-main">
                {children}
            </div>
        </div>
    );
}

function InlineDiagramWithWriteup({
    preview,
    diagramRef,
    model,
    height = '560',
    connected,
    dhfSettings,
    onSaveAttr,
}: {
    preview?: DiagramDTO;
    diagramRef: string;
    model: MemoModelDTO;
    height?: string;
    connected: boolean;
    dhfSettings: ReturnType<typeof useModelStore.getState>['dhfSettings'];
    onSaveAttr: (elId: string, key: string, value: string) => void;
}) {
    const diagram = useMemo(
        () => model.diagrams?.find(d => d.id === diagramRef || d.shortId === diagramRef) ?? null,
        [model.diagrams, diagramRef],
    );
    const { viewEl, shortDesc, longDesc } = viewWriteup(model, diagram, diagramRef);

    const [editingShort, setEditingShort] = useState(false);
    const [shortDraft, setShortDraft] = useState(shortDesc);
    const [editingLong, setEditingLong] = useState(false);
    const [longDraft, setLongDraft] = useState(longDesc);

    useEffect(() => {
        setEditingShort(false);
        setEditingLong(false);
        setShortDraft(shortDesc);
        setLongDraft(longDesc);
    }, [diagramRef, shortDesc, longDesc]);

    const canEdit = connected && Boolean(viewEl);
    const writeupHtml = useMemo(
        () => (longDesc ? renderDashboardHtml(longDesc, model, dhfSettings) : ''),
        [longDesc, model, dhfSettings],
    );

    return (
        <div className="se-diagram-stack">
            <div className="se-flow-canvas">
                <LiveDiagramEmbed
                    preview={preview}
                    diagramRef={diagramRef}
                    model={model}
                    options={{ height }}
                />
            </div>

            {!preview && <div className="se-view-writeup">
                {/* Short Description (shortDescription) */}
                <div className="se-view-writeup-block">
                    <div className="se-view-writeup-head">
                        <span className="se-view-writeup-label">Description</span>
                        <span className="se-view-writeup-attr">shortDescription</span>
                        {canEdit && !editingShort && (
                            <button
                                type="button"
                                className="se-view-writeup-edit"
                                title="Edit short description"
                                onClick={() => {
                                    setShortDraft(shortDesc);
                                    setEditingShort(true);
                                }}
                            >
                                ✎
                            </button>
                        )}
                    </div>
                    {editingShort ? (
                        <div className="se-view-writeup-editor">
                            <input
                                type="text"
                                className="se-prop-input"
                                value={shortDraft}
                                onChange={e => setShortDraft(e.target.value)}
                                placeholder="Concise one-line summary of this view…"
                                autoFocus
                                onKeyDown={e => {
                                    if (e.key === 'Enter' && viewEl) {
                                        onSaveAttr(viewEl.id, 'shortDescription', shortDraft.trim());
                                        setEditingShort(false);
                                    } else if (e.key === 'Escape') {
                                        setEditingShort(false);
                                    }
                                }}
                            />
                            <div className="se-view-writeup-actions">
                                <button
                                    type="button"
                                    className="se-btn se-btn--primary"
                                    onClick={() => {
                                        if (viewEl) onSaveAttr(viewEl.id, 'shortDescription', shortDraft.trim());
                                        setEditingShort(false);
                                    }}
                                >
                                    Save
                                </button>
                                <button type="button" className="se-btn" onClick={() => setEditingShort(false)}>
                                    Cancel
                                </button>
                            </div>
                        </div>
                    ) : shortDesc ? (
                        <p className="se-view-writeup-short">{shortDesc}</p>
                    ) : (
                        <p className="se-view-writeup-empty">
                            No short description yet.
                            {canEdit && (
                                <button
                                    type="button"
                                    className="se-inline-link"
                                    style={{ marginLeft: 8 }}
                                    onClick={() => {
                                        setShortDraft('');
                                        setEditingShort(true);
                                    }}
                                >
                                    + Add description
                                </button>
                            )}
                        </p>
                    )}
                </div>

                {/* Long Description / View Writeup (longDescription) */}
                <div className="se-view-writeup-block">
                    <div className="se-view-writeup-head">
                        <span className="se-view-writeup-label">View writeup</span>
                        <span className="se-view-writeup-attr">longDescription</span>
                        {canEdit && !editingLong && (
                            <button
                                type="button"
                                className="se-view-writeup-edit"
                                title="Edit view writeup (Markdown)"
                                onClick={() => {
                                    setLongDraft(longDesc);
                                    setEditingLong(true);
                                }}
                            >
                                ✎
                            </button>
                        )}
                    </div>
                    {editingLong ? (
                        <div className="se-view-writeup-editor">
                            <textarea
                                className="se-view-writeup-textarea"
                                rows={6}
                                value={longDraft}
                                onChange={e => setLongDraft(e.target.value)}
                                placeholder="Detailed architecture writeup for this view (supports Markdown)…"
                                autoFocus
                            />
                            <div className="se-view-writeup-actions">
                                <button
                                    type="button"
                                    className="se-btn se-btn--primary"
                                    onClick={() => {
                                        if (viewEl) onSaveAttr(viewEl.id, 'longDescription', longDraft.trim());
                                        setEditingLong(false);
                                    }}
                                >
                                    Save writeup
                                </button>
                                <button type="button" className="se-btn" onClick={() => setEditingLong(false)}>
                                    Cancel
                                </button>
                            </div>
                        </div>
                    ) : longDesc ? (
                        <div className="se-view-writeup-body">
                            <MemoMarkdownView html={writeupHtml} model={model} />
                        </div>
                    ) : (
                        <p className="se-view-writeup-empty">
                            No view writeup authored yet.
                            {canEdit && (
                                <button
                                    type="button"
                                    className="se-inline-link"
                                    style={{ marginLeft: 8 }}
                                    onClick={() => {
                                        setLongDraft('');
                                        setEditingLong(true);
                                    }}
                                >
                                    + Add writeup
                                </button>
                            )}
                        </p>
                    )}
                </div>
            </div>}
        </div>
    );
}
