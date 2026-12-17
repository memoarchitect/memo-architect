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
import { saveDashboard } from '../store/ws-client';
import { renderDashboardHtml } from '../dhf/document-renderer';
import { MemoMarkdownView } from '../components/memo-markdown/MemoMarkdownView';
import { overviewContent } from '../lib/overview-content';
import { NewDocumentWizard } from '../dhf/NewDocumentWizard';
import { createWorkbenchDocuments } from '../dhf/workbench-documents';
import { isDHF } from '../dhf/template-utils';
import { requestDocumentAdd } from '../store/ws-client';
import { designHistoryFile, documentName } from '../lib/design-history-view';
import { attributeLabel } from '../lib/ontology-labels';
import { releaseDocuments } from '../lib/design-history-view';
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
    | 'hardware'
    | 'software'
    | 'interfaces'
    | 'relations'
    | 'properties'
    | 'viewpoints'
    | 'assurance'
    | 'documents';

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

function resolveElementImageUrl(model: MemoModelDTO | null, elementId: string | undefined): string | null {
    if (!model || !elementId) return null;
    const raw = model.elements[elementId]?.attributes?.image?.trim()
        || model.elements[elementId]?.attributes?.imageUri?.trim();
    if (!raw) return null;
    if (/^(https?:|\/|data:)/i.test(raw)) return raw;
    return `/${raw.replace(/^\.?\//, '')}`;
}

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

    // Resolve root starting node automatically when no nodeId is provided
    const resolvedNodeId = useMemo(() => {
        if (nodeId) return nodeId;
        if (!model) return null;
        return exploreRoots(model)[0]?.targetId ?? null;
    }, [nodeId, model]);

    const VALID_TABS: ReadonlySet<SymmetricTab> = useMemo(() => new Set<SymmetricTab>([
        'overview', 'structure', 'capabilities', 'features',
        'behavior', 'hardware', 'software', 'interfaces', 'relations', 'properties', 'viewpoints',
        'assurance', 'documents',
    ]), []);

    const [activeTab, setActiveTab] = useState<SymmetricTab>(() => {
        const params = new URLSearchParams(window.location.search);
        const sec = params.get('section') as SymmetricTab | null;
        if (sec && (['overview', 'structure', 'capabilities', 'features', 'behavior', 'hardware', 'software', 'interfaces', 'relations', 'properties', 'viewpoints', 'assurance', 'documents'] as string[]).includes(sec)) {
            return sec;
        }
        if (params.get('mode') === 'documents') return 'documents';
        return 'overview';
    });
    const prevNodeIdRef = useRef<string | null>(resolvedNodeId);
    const [lastArchTab, setLastArchTab] = useState<'behavior' | 'hardware' | 'software' | 'interfaces' | 'relations' | 'properties' | 'viewpoints'>('behavior');
    const [drawerOpen, setDrawerOpen] = useState(true);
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
    const [assets, setAssets] = useState<ProjectAsset[]>([]);
    const [pickerTargetId, setPickerTargetId] = useState<string | null>(null);
    const [imageVersion, setImageVersion] = useState(0);

    // Reset tab & filters cleanly when recursing to a *different* node (preserve URL section on initial mount / Back)
    useEffect(() => {
        const changed = prevNodeIdRef.current !== null && prevNodeIdRef.current !== resolvedNodeId;
        prevNodeIdRef.current = resolvedNodeId;
        if (changed) {
            setActiveTab('overview');
        }
        setActiveDomain(null);
        setCategoryFilter(null);
        setSelectedViewpointId(null);
        setActiveSubVp('all');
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

    // Capabilities & Features strictly contextual to this SoS / System / node
    const { capabilities, featuresList } = useMemo(() => {
        if (!model || !node) return { capabilities: [] as MemoElement[], featuresList: [] as MemoElement[] };
        const home = model.workspaceMembership?.home;
        const matchIds = new Set<string>([node.id]);
        if (node.definitionId) matchIds.add(node.definitionId);
        const defOf = model.workspaceMembership?.definitionOf ?? {};
        for (const [usageId, defId] of Object.entries(defOf)) {
            if (matchIds.has(defId)) matchIds.add(usageId);
        }

        // Direct relationship neighbors (e.g. ScopedTo, Realizes, Allocates)
        const neighbors = new Set<string>();
        for (const rel of model.relationships ?? []) {
            if (matchIds.has(rel.sourceId)) neighbors.add(rel.targetId);
            if (matchIds.has(rel.targetId)) neighbors.add(rel.sourceId);
        }

        const caps: MemoElement[] = [];
        const feats: MemoElement[] = [];
        const inScope = (el: MemoElement) => {
            if (neighbors.has(el.id)) return true;
            if (node.level === 'sos' || node.level === 'system') {
                const h = home?.[el.id];
                if (h && matchIds.has(h)) return true;
                // Un-homed capabilities/features belong at the SoS level only
                return node.level === 'sos' && !h;
            }
            return false;
        };
        for (const el of Object.values(model.elements)) {
            if (!inScope(el)) continue;
            const k = el.kind.toLowerCase();
            if (k.includes('capability')) caps.push(el);
            else if (k === 'feature' || k.includes('systemfeature') || k.includes('productfeature') || k.endsWith('feature')) feats.push(el);
        }
        const byName = (a: MemoElement, b: MemoElement) => (a.attributes?.label || a.name).localeCompare(b.attributes?.label || b.name);
        return { capabilities: caps.sort(byName), featuresList: feats.sort(byName) };
    }, [model, node]);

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
            .sort((a, b) => a.label.localeCompare(b.label));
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
        const authored = new Map(dhfDocuments.map(doc => [doc.id, doc]));
        const written = new Map((assurance?.documents ?? []).map(doc => [doc.id, doc]));
        const entries: {
            id: string; title: string; group: string; dhf: boolean; source: 'memo' | 'external';
            phaseKey: string; revision?: string; uri?: string; workbenchId?: string; definitionId?: string;
        }[] = [];
        for (const record of unique.values()) {
            const doc = record.templateId ? authored.get(record.templateId) : undefined;
            if (doc) written.delete(doc.id);
            const group = record.kind || doc?.group || 'General';
            const rev = record.revisions[0];
            entries.push({
                id: record.number || doc?.id || record.name, title: record.title, group,
                dhf: records.some(row => row.id === record.id && row.listed),
                source: doc ? 'memo' : 'external', definitionId: record.id, workbenchId: doc?.id,
                revision: rev?.revision, uri: rev?.uri, phaseKey: classifyVCyclePhase(record.title, group).key,
            });
        }
        for (const doc of written.values()) {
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
            : (directChildren?.items.length ?? 0) + exploreByDomains.length;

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
        },
        'verification': {
            title: 'Verification & Validation',
            items: assurance.verifications,
            empty: 'No test cases, test runs, or verification records are scoped to this level.',
        },
        'soup': {
            title: 'SOUP',
            items: assurance.soupItems,
            empty: 'No SOUP components are scoped to this level.',
            action: { label: 'Open SOUP workbench ↗', onClick: () => { setActiveView({ type: 'soup' }); navigate('/soup'); } },
        },
    } : null;
    const assuranceTotal = assuranceTabs ? Object.values(assuranceTabs).reduce((n, t) => n + t.items.length, 0) : 0;
    // Keep the active section in the URL query string so browser Back from a Document (or any view) returns to the exact tab.
    useEffect(() => {
        if (!VALID_TABS.has(activeTab)) return;
        const url = new URL(window.location.href);
        if (activeTab === 'overview') url.searchParams.delete('section');
        else url.searchParams.set('section', activeTab);
        const next = `${url.pathname}${url.search}${url.hash}`;
        const cur = `${window.location.pathname}${window.location.search}${window.location.hash}`;
        if (next !== cur) {
            window.history.replaceState(window.history.state, '', next);
        }
    }, [activeTab, VALID_TABS]);

    function openDocument(docId: string, initialMode: 'preview' | 'edit' | 'split' = 'preview') {
        // Ensure current history entry records the active tab (e.g. documents) before navigating away
        const url = new URL(window.location.href);
        if (activeTab !== 'overview') url.searchParams.set('section', activeTab);
        window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
        setActiveMode('dhf');
        setActiveView({ type: 'dhf-document', docId, initialMode });
        navigate(`/documents/${encodeURIComponent(docId)}?mode=${initialMode}`);
    }

    const isArchitectureTab = (['behavior', 'hardware', 'software', 'interfaces', 'relations', 'properties', 'viewpoints'] as SymmetricTab[]).includes(activeTab);

    const selectArchTab = (tab: 'behavior' | 'hardware' | 'software' | 'interfaces' | 'relations' | 'properties' | 'viewpoints') => {
        setLastArchTab(tab);
        setActiveTab(tab);
    };

    const architectureTotal =
        fnData.totalCount + hardwareItems.length + softwareItems.length + interfaces.length + totalRelations + clubbedViewpoints.length;

    const article = overviewContent(node.element, node.summary);
    const heroLead = article.summary;
    const selectedViewpoint = selectedViewpointId
        ? clubbedViewpoints.find(vp => vp.id === selectedViewpointId) ?? null
        : null;

    return (
        <div className="se-page" data-testid="symmetric-explore-page">
            {/* 1. Minimalist MEMO Explore Header with Drawer Toggle */}
            <header className="se-topbar">
                <div className="se-topbar-left">
                    <button
                        type="button"
                        className={`se-drawer-trigger ${drawerOpen ? 'se-drawer-trigger--open' : ''}`}
                        onClick={() => setDrawerOpen(o => !o)}
                        aria-label={drawerOpen ? 'Close navigation drawer' : 'Open navigation drawer'}
                        aria-expanded={drawerOpen}
                        title="Toggle navigation menu"
                    >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <line x1="3" y1="6" x2="21" y2="6" />
                            <line x1="3" y1="12" x2="21" y2="12" />
                            <line x1="3" y1="18" x2="21" y2="18" />
                        </svg>
                    </button>
                    <button
                        type="button"
                        className="se-back-btn"
                        onClick={() => window.history.back()}
                        title="Go back"
                        aria-label="Go back"
                    >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                            <line x1="19" y1="12" x2="5" y2="12" />
                            <polyline points="12 19 5 12 12 5" />
                        </svg>
                    </button>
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
                </div>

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
                                            setActiveTab('overview');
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
                initialSystemId={node.definitionId || node.id} initialDHF={docKind === 'dhf'}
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
                {/* 2. Collapsible Left Drawer Sidebar (264px roomy, zero label truncation) */}
                {drawerOpen ? (
                    <aside className="se-drawer-dock" aria-label="Node sections">
                        <div className="se-drawer-head">
                            <button
                                type="button"
                                className="se-drawer-title se-drawer-title-btn"
                                title={`${node.name} home`}
                                onClick={() => {
                                    setActiveDomain(null);
                                    setSelectedViewpointId(null);
                                    setActiveTab('overview');
                                }}
                            >
                                {node.name}
                            </button>
                            <button
                                type="button"
                                className="se-drawer-close"
                                onClick={() => setDrawerOpen(false)}
                                title="Collapse menu"
                                aria-label="Collapse navigation drawer"
                            >
                                ‹
                            </button>
                        </div>
                        <nav className="se-sidenav-list">
                            <button
                                type="button"
                                className={`se-nav-item ${activeTab === 'overview' ? 'se-nav-item--active' : ''}`}
                                onClick={() => setActiveTab('overview')}
                            >
                                <span className="se-nav-label">Overview</span>
                            </button>
                            <button
                                type="button"
                                className={`se-nav-item ${activeTab === 'structure' ? 'se-nav-item--active' : ''}`}
                                onClick={() => setActiveTab('structure')}
                            >
                                <span className="se-nav-label">{structureTabLabel}</span>
                                {structureCount > 0 && <span className="se-tab-count">{structureCount}</span>}
                            </button>
                            <button
                                type="button"
                                className={`se-nav-item ${activeTab === 'capabilities' ? 'se-nav-item--active' : ''}`}
                                onClick={() => setActiveTab('capabilities')}
                            >
                                <span className="se-nav-label">Capabilities</span>
                                {capabilities.length > 0 && <span className="se-tab-count">{capabilities.length}</span>}
                            </button>
                            <button
                                type="button"
                                className={`se-nav-item ${activeTab === 'features' ? 'se-nav-item--active' : ''}`}
                                onClick={() => setActiveTab('features')}
                            >
                                <span className="se-nav-label">Features</span>
                                {featuresList.length > 0 && <span className="se-tab-count">{featuresList.length}</span>}
                            </button>

                            <div className="se-nav-divider" />

                            <button
                                type="button"
                                className={`se-nav-item ${activeTab === 'documents' ? 'se-nav-item--active' : ''}`}
                                onClick={() => setActiveTab('documents')}
                            >
                                <span className="se-nav-label">Documents</span>
                                {documentEntries.length > 0 && <span className="se-tab-count">{documentEntries.length}</span>}
                            </button>

                            {/* Architecture — opens horizontal tabs (Behavior, Hardware, Software, Interfaces, Relations, Properties, Viewpoints) */}
                            <button
                                type="button"
                                className={`se-nav-item ${isArchitectureTab ? 'se-nav-item--active' : ''}`}
                                onClick={() => setActiveTab(lastArchTab)}
                            >
                                <span className="se-nav-label">Architecture</span>
                                {architectureTotal > 0 && <span className="se-tab-count">{architectureTotal}</span>}
                            </button>

                            <button
                                type="button"
                                className={`se-nav-item ${activeTab === 'assurance' ? 'se-nav-item--active' : ''}`}
                                onClick={() => setActiveTab('assurance')}
                            >
                                <span className="se-nav-label">Assurance</span>
                                {assuranceTotal > 0 && <span className="se-tab-count">{assuranceTotal}</span>}
                            </button>
                        </nav>
                    </aside>
                ) : (
                    <button
                        type="button"
                        className="se-drawer-rail"
                        onClick={() => setDrawerOpen(true)}
                        title="Expand menu"
                        aria-label="Expand navigation drawer"
                    >
                        <span style={{ fontSize: 18, lineHeight: 1 }}>›</span>
                        <span className="se-drawer-rail-label">Menu</span>
                    </button>
                )}

                <main className="se-main">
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
                            ['behavior', 'Behavior', fnData.totalCount],
                            ['hardware', 'Hardware', hardwareItems.length],
                            ['software', 'Software', softwareItems.length],
                            ['interfaces', 'Interfaces', interfaces.length],
                            ['relations', 'Relations', totalRelations],
                            ['properties', 'Properties', Object.keys(node.element.attributes ?? {}).length],
                            ['viewpoints', 'Viewpoints', clubbedViewpoints.length],
                        ] as const)}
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
                                                const rows = section.groups.flatMap(g => g.systems.map(sys => ({ sys, groupLabel: g.label })));
                                                return (
                                                    <div key={section.key} className="se-rel-group">
                                                        <div className="se-rel-group-head">
                                                            <span className="se-vp-title">{section.label}</span>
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
                                                );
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
                                        <SymmetricCardGroup
                                            heading={directChildren.heading}
                                            items={directChildren.items}
                                            imageVersion={imageVersion}
                                            viewMode={structureView}
                                            onChangeViewMode={setStructureView}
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

                    {/* ── CAPABILITIES TAB ─────────────────────────────────────── */}
                    {activeTab === 'capabilities' && (
                        <FilterableElementTable
                            title="Capabilities"
                            items={capabilities}
                            emptyMessage="No capabilities are defined at this level yet."
                            onSelect={el => openNode(el.id)}
                        />
                    )}

                    {/* ── FEATURES TAB ─────────────────────────────────────────── */}
                    {activeTab === 'features' && (
                        <FilterableElementTable
                            title="Features"
                            items={featuresList}
                            emptyMessage="No features are defined at this level yet."
                            onSelect={el => {
                                setActiveView({ type: 'feature', featureId: el.id });
                                navigate(`/features/${encodeURIComponent(el.id)}`);
                            }}
                        />
                    )}

                    {/* ── BEHAVIOR / FUNCTIONS TAB ─────────────────────────────── */}
                    {activeTab === 'behavior' && (
                        <section className="se-group">
                            <div className="se-group-head">
                                <h2 className="se-group-title">
                                    {node.bucket === 'functional' ? 'Subfunctions' : 'Behavior & functions'}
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
                                        : 'No functions or behaviors are directly allocated to this element.'}
                                </div>
                            )}
                        </section>
                    )}

                    {/* ── HARDWARE TAB ─────────────────────────────────────────── */}
                    {activeTab === 'hardware' && (
                        hardwareItems.length > 0 ? (
                            <SymmetricCardGroup
                                heading="Hardware"
                                items={hardwareItems}
                                imageVersion={imageVersion}
                                onSelect={item => openNode(item.targetId)}
                                onEditImage={id => setPickerTargetId(id)}
                            />
                        ) : (
                            <div className="se-empty">No hardware assemblies or components are realized at this level.</div>
                        )
                    )}

                    {/* ── SOFTWARE TAB ─────────────────────────────────────────── */}
                    {activeTab === 'software' && (
                        softwareItems.length > 0 ? (
                            <SymmetricCardGroup
                                heading="Software"
                                items={softwareItems}
                                imageVersion={imageVersion}
                                onSelect={item => openNode(item.targetId)}
                                onEditImage={id => setPickerTargetId(id)}
                            />
                        ) : (
                            <div className="se-empty">No software systems, modules, or runtime components are realized at this level.</div>
                        )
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

                                {addingRelation && (
                                    <div className="se-rel-composer">
                                        <div className="se-rel-composer-grid">
                                            <label className="se-rel-field">
                                                <span>Relation type</span>
                                                <select
                                                    className="se-select"
                                                    value={newRelType}
                                                    onChange={e => setNewRelType(e.target.value)}
                                                >
                                                    {availableRelTypes.map(t => (
                                                        <option key={t.name} value={t.name}>{t.label} ({t.name})</option>
                                                    ))}
                                                </select>
                                            </label>
                                            <label className="se-rel-field">
                                                <span>Direction</span>
                                                <select
                                                    className="se-select"
                                                    value={newRelDirection}
                                                    onChange={e => setNewRelDirection(e.target.value as 'outgoing' | 'incoming')}
                                                >
                                                    <option value="outgoing">Outgoing ({node.name} → Target)</option>
                                                    <option value="incoming">Incoming (Source → {node.name})</option>
                                                </select>
                                            </label>
                                            <label className="se-rel-field se-rel-field--wide">
                                                <span>{newRelDirection === 'outgoing' ? 'Target element' : 'Source element'}</span>
                                                <input
                                                    type="search"
                                                    className="se-inline-search"
                                                    style={{ width: '100%' }}
                                                    placeholder="Search element by name, ID, or kind…"
                                                    value={newRelPeerQuery}
                                                    onChange={e => setNewRelPeerQuery(e.target.value)}
                                                />
                                            </label>
                                        </div>

                                        <div className="se-embed-list" style={{ marginTop: 8, maxHeight: 150 }}>
                                            {peerCandidates.map(el => {
                                                const selected = newRelPeerId === el.id;
                                                return (
                                                    <button
                                                        key={el.id}
                                                        type="button"
                                                        className={`se-embed-item ${selected ? 'se-embed-item--selected' : ''}`}
                                                        onClick={() => setNewRelPeerId(el.id)}
                                                    >
                                                        <span>
                                                            <strong>{el.attributes?.label || el.name}</strong>
                                                            <span className="se-muted"> · {el.kind}</span>
                                                        </span>
                                                        {el.shortId && <span className="se-muted">{el.shortId}</span>}
                                                    </button>
                                                );
                                            })}
                                        </div>

                                        {relError && <p className="se-md-error">{relError}</p>}

                                        <div className="se-md-editor-actions">
                                            <button
                                                type="button"
                                                className="se-btn-primary"
                                                disabled={relSaving || !newRelPeerId}
                                                onClick={handleCreateRelation}
                                            >
                                                {relSaving ? 'Saving to SysML…' : 'Create relation'}
                                            </button>
                                            <button
                                                type="button"
                                                className="se-btn-secondary"
                                                disabled={relSaving}
                                                onClick={() => setAddingRelation(false)}
                                            >
                                                Cancel
                                            </button>
                                        </div>
                                    </div>
                                )}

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

                                <div className="se-table-wrap">
                                    <table className="se-table">
                                        <thead>
                                            <tr>
                                                <th style={{ width: 240 }}>Property</th>
                                                <th>Value</th>
                                                <th style={{ width: 64 }} />
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {/* Identity rows */}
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
                                                            onClick={() => {
                                                                setEditingPropKey('__name__');
                                                                setPropDraft(el.name);
                                                            }}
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

                                            {/* SysML Attributes */}
                                            {attrEntries.map(([key, val]) => (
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
                                                        ) : (
                                                            <span>{String(val)}</span>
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
                                                                    setPropDraft(String(val));
                                                                }}
                                                            >
                                                                ✎
                                                            </button>
                                                        )}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </section>
                        );
                    })()}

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
                                                                        window.location.href = elementUrl(model.elements[doc.definitionId]);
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
                                                                        {doc.workbenchId && (
                                                                            <button
                                                                                type="button"
                                                                                className="se-row-icon-btn"
                                                                                title={`View ${doc.title}`}
                                                                                aria-label={`View ${doc.title}`}
                                                                                onClick={() => openDocument(doc.workbenchId!, 'preview')}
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
                                                                            ? <a className="se-inline-link" href={elementUrl(model.elements[doc.definitionId])}>{doc.title}</a>
                                                                            : doc.title}
                                                                </td>
                                                                <td className="se-muted">{doc.group}</td>
                                                                <td><span className="se-pill">{doc.dhf ? 'DHF' : 'General'}</span></td>
                                                                <td>{doc.revision ? 'Rev ' + doc.revision : doc.workbenchId ? 'MEMO' : 'Model'}</td>
                                                                <td style={{ textAlign: 'right' }}>
                                                                    <div className="se-row-actions">
                                                                        {doc.workbenchId && (
                                                                            <button
                                                                                type="button"
                                                                                className="se-row-icon-btn"
                                                                                title={`View ${doc.title}`}
                                                                                aria-label={`View ${doc.title}`}
                                                                                onClick={() => openDocument(doc.workbenchId!, 'preview')}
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
                                            if (connected && model.elements[pickerTargetId]?.attributes?.image !== undefined) {
                                                updateElementAttribute(pickerTargetId, 'image', asset.url.replace(/^\//, ''));
                                                applyEdit(pickerTargetId);
                                            }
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
                                    if (connected && model.elements[pickerTargetId]?.attributes?.image !== undefined) {
                                        updateElementAttribute(pickerTargetId, 'image', '');
                                        applyEdit(pickerTargetId);
                                    }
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

function SymmetricCardGroup({
    heading,
    items,
    imageVersion,
    viewMode = 'cards',
    onChangeViewMode,
    onSelect,
    onEditImage,
}: {
    heading: string;
    items: readonly ExploreCardItem[];
    imageVersion: number;
    viewMode?: 'cards' | 'table';
    onChangeViewMode?: (mode: 'cards' | 'table') => void;
    onSelect: (item: ExploreCardItem) => void;
    onEditImage: (id: string) => void;
}) {
    if (items.length === 0) return null;

    if (viewMode === 'table') {
        return (
            <section className="se-group">
                <div className="se-group-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <h2 className="se-group-title">{heading}</h2>
                        <span className="se-tab-count">{items.length}</span>
                    </div>
                    {onChangeViewMode && <ViewModeToggle mode={viewMode} onChange={onChangeViewMode} />}
                </div>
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
                            {items.map(item => (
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
            </section>
        );
    }

    return (
        <section className="se-group">
            <div className="se-group-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <h2 className="se-group-title">{heading}</h2>
                    <span className="se-tab-count">{items.length}</span>
                </div>
                {onChangeViewMode && <ViewModeToggle mode={viewMode} onChange={onChangeViewMode} />}
            </div>
            <div className="se-shelf-row">
                {items.map(item => (
                    <AppleTvCard
                        key={item.id}
                        item={item}
                        imageVersion={imageVersion}
                        onSelect={() => onSelect(item)}
                        onEditImage={() => onEditImage(item.targetId)}
                    />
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
