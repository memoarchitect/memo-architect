// ─── Standalone Requirements viewer (/requirements) ──────────────────────────
//
// Dedicated Requirements page decoupled from Guided Pathways:
//   - System selector (Whole model or a specific system; SoS rolls up children)
//   - Separate Requirement Type tabs (All, User needs, System, Software, Hardware, IFU)
//   - Separate Filters row (No test, Not allocated, Kind)
//   - Tiles, Table, Side Explorer, and Tree (derivation / composition) views
//   - Contextual + Add need / + Add requirement authoring
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { indexKinds, kindConformsTo, relationshipsOfType, type MemoElement } from '@engine/browser';
import { useModelStore, getRegistries } from '../store/model-store';
import { Table, TableLink, TileList, ViewSwitch, type TileItem } from '../components/TileViews';
import { SearchField, Segmented, ToolButton } from '../components/ui/Controls';
import { SystemSelect } from '../components/ui/SystemSelect';
import { DecompositionTree, type DecompositionNode } from '../components/ui/DecompositionTree';
import { GLYPHS } from '../components/ui/Cards';
import { PageEmpty, PageFrame, PageSection } from '../components/ui/PageFrame';
import { NewElementForm } from './NewElementForm';
import { ExplorerFolderRow, FolderIcon } from '../components/ExplorerFolderRow';
import { ExplorerTreeRow } from '../components/ExplorerTreeRow';
import { ExplorerElementIdentity } from '../components/ExplorerElementIdentity';
import { elementColor } from '../lib/element-colors';
import { ontologyKindOf } from '../lib/element-presentation';
import { ontologyLabel } from '../lib/ontology-labels';
import { buildPackageForest, type ForestNode } from '../lib/explorer-package-forest';
import { elementUrl } from '../router';
import { COLOR, FONT } from '../styles/tokens';

type ReqLayout = 'tiles' | 'table' | 'explorer' | 'diagram';
type GapFilter = 'all' | 'unverified' | 'unsatisfied';
type DetailTab = 'description' | 'properties' | 'relations';
type ReqBucket =
    | 'all'
    | 'user-needs'
    | 'system'
    | 'software'
    | 'soup'
    | 'hardware'
    | 'firmware'
    | 'security'
    | 'usability'
    | 'ifu'
    | 'labeling'
    | 'regulatory'
    | 'other';

const REQ_ROOT_KINDS = ['Requirement', 'Need', 'NotificationSpec', 'SystemConstant'] as const;

function isSoupRequirement(el: MemoElement): boolean {
    const rawType = String(el.attributes?.requirementType ?? '').split('::').pop()?.toLowerCase();
    if (rawType === 'soup') return true;
    if (el.kind.toLowerCase().includes('soup')) return true;
    const file = (el.file ?? '').replace(/\\/g, '/').toLowerCase();
    if (file.includes('/soup/')) return true;
    const id = String(el.shortId ?? el.attributes?.providedId ?? el.name ?? '').toUpperCase();
    if (id.startsWith('SOUP-REQ') || id.startsWith('SOUPREQ')) return true;
    return false;
}

function reqBucketOf(el: MemoElement, registry: ReturnType<typeof indexKinds>): Exclude<ReqBucket, 'all'> {
    if (kindConformsTo(el.kind, 'Need', registry) || kindConformsTo(el.kind, 'MemoNeed', registry)) return 'user-needs';
    if (isSoupRequirement(el)) return 'soup';
    const rawType = String(el.attributes?.requirementType ?? '').split('::').pop()?.toLowerCase();
    if (rawType === 'userneed' || rawType === 'user-need') return 'user-needs';
    if (rawType === 'system') return 'system';
    if (rawType === 'software') return 'software';
    if (rawType === 'hardware') return 'hardware';
    if (rawType === 'firmware') return 'firmware';
    if (rawType === 'security') return 'security';
    if (rawType === 'usability') return 'usability';
    if (rawType === 'ifu') return 'ifu';
    if (rawType === 'labeling') return 'labeling';
    if (rawType === 'regulatory') return 'regulatory';
    const k = el.kind.toLowerCase();
    if (k.includes('security') || k.includes('cyber')) return 'security';
    if (k.includes('usability')) return 'usability';
    if (k.includes('firmware')) return 'firmware';
    if (k.includes('software')) return 'software';
    if (k.includes('hardware')) return 'hardware';
    if (k.includes('system') && !k.includes('constant')) return 'system';
    return 'other';
}

const BUCKET_LABELS: Record<ReqBucket, string> = {
    all: 'All',
    'user-needs': 'User needs',
    system: 'System requirements',
    software: 'Software requirements',
    soup: 'SOUP requirements',
    hardware: 'Hardware requirements',
    firmware: 'Firmware requirements',
    security: 'Security requirements',
    usability: 'Usability requirements',
    ifu: 'IFU',
    labeling: 'Labeling',
    regulatory: 'Regulatory',
    other: 'Other',
};

const EXTRA_BUCKETS: readonly Exclude<ReqBucket, 'all' | 'user-needs' | 'system' | 'software' | 'soup' | 'hardware'>[] = [
    'firmware', 'security', 'usability', 'ifu', 'labeling', 'regulatory', 'other',
];

function firstLine(text?: string): string {
    if (!text) return '';
    const line = text.trim().split(/\r?\n/)[0]?.trim() ?? '';
    return line.length > 140 ? `${line.slice(0, 137)}…` : line;
}

interface ReqForestNode extends ForestNode {
    element?: MemoElement;
    children: ReqForestNode[];
}

function countForestItems(node: ReqForestNode): number {
    if (node.type === 'element') return 1;
    return node.children.reduce((sum, child) => sum + countForestItems(child), 0);
}

function buildReqPackageForest(items: readonly MemoElement[], activeSystemId: string, home: Record<string, string>): ReqForestNode[] {
    const leaves: ReqForestNode[] = items.map(el => ({
        id: el.id,
        name: el.name,
        type: 'element',
        element: el,
        children: [],
    }));
    const roots = buildPackageForest<ReqForestNode>(leaves, {
        packageFolders: true,
        packageOf: node => node.element?.package ?? node.element?.attributes?.elementPackage,
        kindOf: node => node.element?.kind ?? '',
        kindRank: () => 0,
        kindLabel: (kind, count) => `${kind} (${count})`,
        folder: (id, name, children) => ({ id, name, type: 'folder', children }),
        folderPathOf: node => {
            const raw = String(node.element?.attributes?.sourceFolder ?? '').trim();
            if (!raw) return undefined;
            const parts = raw.split(/\s*\|\s*/).map(s => s.trim()).filter(Boolean);
            return parts.length > 0 ? parts : undefined;
        },
    });
    // Put packages owned directly by the active system ahead of shared (e.g. SOUP) packages.
    const ownsAny = (node: ReqForestNode): boolean =>
        node.type === 'element'
            ? Boolean(node.element && home[node.element.id] === activeSystemId)
            : node.children.some(ownsAny);
    return [...roots].sort((a, b) => {
        const aOwn = ownsAny(a) ? 0 : 1;
        const bOwn = ownsAny(b) ? 0 : 1;
        return aOwn - bOwn || a.name.localeCompare(b.name, undefined, { numeric: true });
    });
}

export function RequirementsPage() {
    const model = useModelStore(s => s.model);
    const storeWorkspace = useModelStore(s => s.workspace);
    const connected = useModelStore(s => s.connected);
    const pinned = useModelStore(s => s.pinned);
    const navigate = useNavigate();

    const [selectedSystem, setSelectedSystem] = useState<string>('');
    const [bucketFilter, setBucketFilter] = useState<ReqBucket>('all');
    const [gapFilter, setGapFilter] = useState<GapFilter>('all');
    const [search, setSearch] = useState('');
    const [layout, setLayout] = useState<ReqLayout>('explorer');
    const [detailTab, setDetailTab] = useState<DetailTab>('description');
    const [groupByFolder, setGroupByFolder] = useState(false);
    const [expandedFolders, setExpandedFolders] = useState<Set<string>>(() => new Set());
    const [collapsedRelGroups, setCollapsedRelGroups] = useState<Set<string>>(() => new Set());
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [addingKind, setAddingKind] = useState<string | null>(null);

    const writable = connected && !pinned;

    // Assurance is always tied to a concrete system (never System of Systems or virtual groups).
    const realSystems = useMemo(() => {
        const ws = model?.workspaceMembership?.workspaces ?? [];
        const systems = ws
            .filter(w => w.scope === 'system' && Boolean(model?.elements[w.root]))
            .sort((x, y) => x.name.localeCompare(y.name, undefined, { numeric: true }));
        if (systems.length > 0) return systems;
        return ws
            .filter(w => Boolean(model?.elements[w.root]))
            .sort((x, y) => x.name.localeCompare(y.name, undefined, { numeric: true }));
    }, [model]);

    const defaultSystemId = useMemo(() => {
        if (storeWorkspace && realSystems.some(w => w.root === storeWorkspace)) return storeWorkspace;
        if (!model || realSystems.length === 0) return '';
        const home = model.workspaceMembership?.home ?? {};
        const registry = indexKinds(model.registries?.kinds ?? []);
        const counts = new Map<string, number>();
        for (const el of Object.values(model.elements)) {
            if (el.isDefinition) continue;
            if (!REQ_ROOT_KINDS.some(base => kindConformsTo(el.kind, base, registry))) continue;
            const h = home[el.id];
            if (h) counts.set(h, (counts.get(h) ?? 0) + 1);
        }
        const best = realSystems.reduce((top, w) => ((counts.get(w.root) ?? 0) > (counts.get(top.root) ?? 0) ? w : top), realSystems[0]);
        return best.root;
    }, [model, realSystems, storeWorkspace]);

    const activeSystemId = selectedSystem && realSystems.some(w => w.root === selectedSystem)
        ? selectedSystem
        : defaultSystemId;
    const activeSystem = realSystems.find(w => w.root === activeSystemId);

    const { allReqs, bucketById, verifiedBy, satisfiedBy, derivedFrom, derivedChildren } = useMemo(() => {
        if (!model) {
            return {
                allReqs: [] as MemoElement[],
                bucketById: new Map<string, Exclude<ReqBucket, 'all'>>(),
                verifiedBy: new Map<string, MemoElement[]>(),
                satisfiedBy: new Map<string, MemoElement[]>(),
                derivedFrom: new Map<string, MemoElement[]>(),
                derivedChildren: new Map<string, MemoElement[]>(),
            };
        }
        const registry = indexKinds(model.registries?.kinds ?? []);
        const membership = model.workspaceMembership?.membership ?? {};
        const home = model.workspaceMembership?.home ?? {};
        const concreteSystemIds = new Set(realSystems.map(w => w.root));

        const reqs = Object.values(model.elements)
            .filter(el => {
                if (el.isDefinition) return false;
                const isReq = REQ_ROOT_KINDS.some(base => kindConformsTo(el.kind, base, registry));
                if (!isReq) return false;
                if (!activeSystemId) return true;
                const elHome = home[el.id];
                // Directly owned by this system.
                if (elHome === activeSystemId) return true;
                // Owned by a different concrete system — never leak across systems.
                if (elHome && concreteSystemIds.has(elHome)) return false;
                // Shared catalog (e.g. SOUP with SoS home) or unhomed: include only if this system uses it.
                const holders = membership[el.id] ?? [];
                if (!holders.includes(activeSystemId)) return false;
                if (elHome) return isSoupRequirement(el);
                return true;
            })
            .sort((a, b) => (a.shortId ?? a.name).localeCompare(b.shortId ?? b.name, undefined, { numeric: true }));

        const buckets = new Map<string, Exclude<ReqBucket, 'all'>>();
        for (const r of reqs) buckets.set(r.id, reqBucketOf(r, registry));

        const byId = new Map(reqs.map(r => [r.id, r]));
        const addTo = (map: Map<string, MemoElement[]>, key: string, el: MemoElement) => {
            const list = map.get(key) ?? [];
            if (!list.some(x => x.id === el.id)) list.push(el);
            map.set(key, list);
        };

        const ver = new Map<string, MemoElement[]>();
        const sat = new Map<string, MemoElement[]>();
        const par = new Map<string, MemoElement[]>();
        const kids = new Map<string, MemoElement[]>();

        for (const rel of [...relationshipsOfType(model, 'verifiedBy'), ...relationshipsOfType(model, 'verifiedByCase')]) {
            if (byId.has(rel.sourceId) && model.elements[rel.targetId]) addTo(ver, rel.sourceId, model.elements[rel.targetId]);
            if (byId.has(rel.targetId) && model.elements[rel.sourceId]) addTo(ver, rel.targetId, model.elements[rel.sourceId]);
        }
        for (const rel of [...relationshipsOfType(model, 'satisfiedBy'), ...relationshipsOfType(model, 'allocatedTo'), ...relationshipsOfType(model, 'implements')]) {
            if (byId.has(rel.sourceId) && model.elements[rel.targetId]) addTo(sat, rel.sourceId, model.elements[rel.targetId]);
            if (byId.has(rel.targetId) && model.elements[rel.sourceId]) addTo(sat, rel.targetId, model.elements[rel.sourceId]);
        }
        const addParent = (child: MemoElement | undefined, parent: MemoElement | undefined) => {
            if (!child || !parent || child.id === parent.id) return;
            addTo(par, child.id, parent);
            addTo(kids, parent.id, child);
        };
        // `DerivesFrom` and `Composes` run from the parent to the child, a refinement from the child to the parent.
        for (const rel of relationshipsOfType(model, 'derivesFrom', 'composes')) addParent(byId.get(rel.targetId), byId.get(rel.sourceId));
        for (const rel of relationshipsOfType(model, 'realizes')) addParent(byId.get(rel.sourceId), byId.get(rel.targetId));

        return { allReqs: reqs, bucketById: buckets, verifiedBy: ver, satisfiedBy: sat, derivedFrom: par, derivedChildren: kids };
    }, [model, activeSystemId, realSystems]);

    const bucketCounts = useMemo(() => {
        const counts: Record<Exclude<ReqBucket, 'all'>, number> = {
            'user-needs': 0, system: 0, software: 0, soup: 0, hardware: 0,
            firmware: 0, security: 0, usability: 0, ifu: 0, labeling: 0, regulatory: 0, other: 0,
        };
        for (const r of allReqs) counts[bucketById.get(r.id) ?? 'other']++;
        return counts;
    }, [allReqs, bucketById]);

    const term = search.trim().toLowerCase();
    const shown = useMemo(() => allReqs.filter(el => {
        if (bucketFilter !== 'all' && bucketById.get(el.id) !== bucketFilter) return false;
        if (gapFilter === 'unverified' && (verifiedBy.get(el.id)?.length ?? 0) > 0) return false;
        if (gapFilter === 'unsatisfied' && (satisfiedBy.get(el.id)?.length ?? 0) > 0) return false;
        if (!term) return true;
        return [el.shortId, el.attributes?.providedId, el.name, el.kind, el.doc, el.attributes?.text, el.attributes?.sourceFolder]
            .some(v => v && String(v).toLowerCase().includes(term));
    }), [allReqs, bucketFilter, bucketById, gapFilter, term, verifiedBy, satisfiedBy]);

    const treeBranches: DecompositionNode[] = useMemo(() => {
        if (!model || layout !== 'diagram') return [];
        const shownIds = new Set(shown.map(r => r.id));
        const toNode = (el: MemoElement, seen: Set<string>): DecompositionNode => {
            const nextSeen = new Set([...seen, el.id]);
            const kids = (derivedChildren.get(el.id) ?? [])
                .filter(c => shownIds.has(c.id) && !nextSeen.has(c.id))
                .sort((a, b) => (a.shortId ?? a.name).localeCompare(b.shortId ?? b.name, undefined, { numeric: true }));
            const verCount = verifiedBy.get(el.id)?.length ?? 0;
            const satCount = satisfiedBy.get(el.id)?.length ?? 0;
            const meta = [
                el.shortId,
                ontologyLabel(model.registries, el.kind),
                verCount ? `${verCount} test${verCount === 1 ? '' : 's'}` : 'No test',
                satCount ? `${satCount} design` : undefined,
            ].filter((x): x is string => Boolean(x));
            return {
                id: el.id,
                label: el.name,
                meta,
                children: kids.map(c => toNode(c, nextSeen)),
            };
        };
        const roots = shown.filter(el => !(derivedFrom.get(el.id) ?? []).some(p => shownIds.has(p.id)));
        return roots.map(el => toNode(el, new Set()));
    }, [model, layout, shown, derivedChildren, derivedFrom, verifiedBy, satisfiedBy]);

    const homeMap = model?.workspaceMembership?.home;
    const folderTree = useMemo(
        () => (groupByFolder ? buildReqPackageForest(shown, activeSystemId, homeMap ?? {}) : []),
        [groupByFolder, shown, activeSystemId, homeMap],
    );

    if (!model) return <p role="status" style={{ padding: 24 }}>Loading requirements…</p>;

    const openProfile = (el: MemoElement) => {
        useModelStore.getState().selectElement(el.id);
        useModelStore.getState().setActiveMode('catalog');
        useModelStore.getState().setActiveView({ type: 'element-detail', elementId: el.id });
        navigate(elementUrl(el));
    };

    const inBucket = bucketFilter === 'all' ? allReqs : allReqs.filter(r => bucketById.get(r.id) === bucketFilter);
    const unverifiedCount = inBucket.filter(r => !(verifiedBy.get(r.id)?.length)).length;
    const unsatisfiedCount = inBucket.filter(r => !(satisfiedBy.get(r.id)?.length)).length;

    const visibleBuckets: ReqBucket[] = [
        'all', 'user-needs', 'system', 'software', 'soup', 'hardware',
        ...EXTRA_BUCKETS.filter(b => bucketCounts[b] > 0),
    ];
    const bucketOptions: { value: ReqBucket; label: string }[] = visibleBuckets.map(bucket => ({
        value: bucket,
        label: `${BUCKET_LABELS[bucket]} (${bucket === 'all' ? allReqs.length : bucketCounts[bucket]})`,
    }));

    const toggleFolder = (path: string) => {
        setExpandedFolders(prev => {
            const next = new Set(prev);
            if (next.has(path)) next.delete(path); else next.add(path);
            return next;
        });
    };

    const selectedEl = shown.find(el => el.id === selectedId) ?? shown[0] ?? null;

    return (
        <div data-testid="requirements-page" style={{ display: 'contents' }}>
            <PageFrame
                wide
                title="Requirements"
                tone={3}
                about="User needs, system requirements, software and hardware specifications across the model, with derivation tree, satisfaction, and verification coverage."
                tools={
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, width: '100%' }}>
                        {/* Row 1: Requirement type tabs (primary) + View switch & Add actions */}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                            <Segmented
                                label="Requirement type"
                                wrap
                                options={bucketOptions}
                                value={bucketFilter}
                                onChange={next => { setBucketFilter(next); }}
                            />
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                                <ViewSwitch
                                    views={['tiles', 'table', 'explorer', 'diagram'] as const}
                                    labels={{ tiles: 'Tiles', table: 'Table', explorer: 'Explorer', diagram: 'Tree' }}
                                    value={layout}
                                    onChange={setLayout}
                                />
                                {writable && (
                                    <>
                                        <button type="button" className="ui-pill" onClick={() => setAddingKind('Need')}>+ Add need</button>
                                        <button type="button" className="ui-pill" onClick={() => setAddingKind('Requirement')}>+ Add requirement</button>
                                    </>
                                )}
                            </div>
                        </div>

                        {/* Row 2: Filters (System, Search, Coverage gaps, Kind) — separate from Requirement types */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '8px 12px', borderRadius: 10, background: COLOR.surfaceAlt, border: `1px solid ${COLOR.border}` }}>
                            <span style={{ fontSize: FONT.xs, fontWeight: 600, color: COLOR.muted, textTransform: 'uppercase', letterSpacing: '0.04em' }}>Filters</span>
                            {realSystems.length > 0 && (
                                <SystemSelect
                                    label="System"
                                    choices={realSystems.map(w => ({
                                        key: w.root,
                                        value: w.root,
                                        label: w.name,
                                        depth: 0,
                                    }))}
                                    value={activeSystemId}
                                    onChange={setSelectedSystem}
                                />
                            )}
                            {layout !== 'explorer' && (
                                <SearchField value={search} onChange={setSearch} placeholder="Find by ID, name, or text…" />
                            )}
                            <button type="button" className="op-pill" aria-pressed={gapFilter === 'unverified'} onClick={() => setGapFilter(gapFilter === 'unverified' ? 'all' : 'unverified')}>
                                No test <small>{unverifiedCount}</small>
                            </button>
                            <button type="button" className="op-pill" aria-pressed={gapFilter === 'unsatisfied'} onClick={() => setGapFilter(gapFilter === 'unsatisfied' ? 'all' : 'unsatisfied')}>
                                Not allocated <small>{unsatisfiedCount}</small>
                            </button>
                        </div>
                    </div>
                }
            >
                {addingKind && (
                    <div style={{ marginBottom: 16 }}>
                        <NewElementForm
                            model={model}
                            kinds={[addingKind]}
                            addLabel={`Add ${addingKind.toLowerCase()}`}
                            initiallyOpen
                            onCreated={() => setAddingKind(null)}
                            onCancel={() => setAddingKind(null)}
                        />
                    </div>
                )}

                {allReqs.length === 0 ? (
                    <PageEmpty
                        title={activeSystem ? `No requirements in ${activeSystem.name} yet` : 'No requirements yet'}
                        text="Add a Need or Requirement to start tracking specifications and verification."
                    />
                ) : shown.length === 0 && layout !== 'explorer' ? (
                    <PageEmpty title="No requirements match the current filters." />
                ) : (
                    <PageSection
                        title={bucketFilter === 'all' ? 'Requirements' : BUCKET_LABELS[bucketFilter]}
                        note={shown.length === allReqs.length ? String(allReqs.length) : `${shown.length} of ${allReqs.length}`}
                    >
                        {layout === 'explorer' ? (
                            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(320px, 440px) minmax(0, 1fr)', gap: 16, alignItems: 'start' }}>
                                <style>{`
                                    .req-explorer-tree .ex-row { align-items: flex-start; padding-top: 2px; padding-bottom: 2px; }
                                    .req-explorer-tree .ex-row-chevron { margin-top: 4px; }
                                    .req-explorer-tree .ex-row-main { align-items: flex-start; }
                                    .req-explorer-tree .ex-row-main > svg { margin-top: 2px; }
                                    .req-explorer-tree .ex-row-label,
                                    .req-explorer-tree .ex-row-label .truncate {
                                        white-space: normal !important;
                                        overflow: visible !important;
                                        text-overflow: unset !important;
                                        overflow-wrap: anywhere;
                                        line-height: 1.35;
                                    }
                                `}</style>
                                <aside
                                    aria-label="Requirements explorer"
                                    className="req-explorer-tree"
                                    style={{
                                        border: `1px solid ${COLOR.border}`,
                                        borderRadius: 12,
                                        background: COLOR.surface,
                                        maxHeight: '72vh',
                                        overflowY: 'auto',
                                        overflowX: 'hidden',
                                    }}
                                >
                                    <div style={{
                                        position: 'sticky', top: 0, zIndex: 2,
                                        display: 'flex', alignItems: 'center', gap: 6,
                                        padding: '8px 10px',
                                        background: COLOR.surfaceAlt,
                                        borderBottom: `1px solid ${COLOR.border}`,
                                    }}>
                                        <div style={{ flex: 1, minWidth: 0 }}>
                                            <SearchField value={search} onChange={setSearch} placeholder="Find by ID, name, or text…" />
                                        </div>
                                        <ToolButton
                                            label="Show packages as folders"
                                            pressed={groupByFolder}
                                            onClick={() => setGroupByFolder(v => !v)}
                                            title={groupByFolder ? 'Packages are folders. Click to show a flat list.' : 'Flat list. Click to show packages as folders.'}
                                        >
                                            <FolderIcon open={false} pkg color={COLOR.secondary} />
                                        </ToolButton>
                                    </div>
                                    <div style={{ padding: '4px 8px 4px 4px' }}>
                                        {shown.length === 0 ? (
                                            <p style={{ margin: 12, fontSize: FONT.sm, color: COLOR.muted }}>No requirements match the current filters.</p>
                                        ) : groupByFolder ? (
                                            (() => {
                                                const renderNode = (node: ReqForestNode, depth: number): React.ReactNode => {
                                                    if (node.type === 'folder') {
                                                        const expanded = expandedFolders.has(node.id);
                                                        const total = countForestItems(node);
                                                        return (
                                                            <div key={node.id}>
                                                                <ExplorerFolderRow
                                                                    id={node.id}
                                                                    pkg
                                                                    heading={depth === 0}
                                                                    label={<span style={{ fontSize: 15, fontWeight: depth === 0 ? 600 : 500 }}>{node.name}</span>}
                                                                    ariaLabel={node.name}
                                                                    count={total}
                                                                    expanded={expanded}
                                                                    depth={depth}
                                                                    onToggle={() => toggleFolder(node.id)}
                                                                />
                                                                {expanded && node.children.map(child => renderNode(child, depth + 1))}
                                                            </div>
                                                        );
                                                    }
                                                    const el = node.element!;
                                                    const active = selectedEl?.id === el.id;
                                                    return (
                                                        <ExplorerTreeRow
                                                            key={el.id}
                                                            id={el.id}
                                                            depth={depth}
                                                            hasChildren={false}
                                                            expanded={false}
                                                            selected={active}
                                                            color={elementColor(el, model)}
                                                            label={<ExplorerElementIdentity element={el} selected={active} fontSize="14px" />}
                                                            onClick={() => setSelectedId(el.id)}
                                                        />
                                                    );
                                                };
                                                return folderTree.map(root => renderNode(root, 0));
                                            })()
                                        ) : shown.map(el => {
                                            const active = selectedEl?.id === el.id;
                                            return (
                                                <ExplorerTreeRow
                                                    key={el.id}
                                                    id={el.id}
                                                    depth={0}
                                                    hasChildren={false}
                                                    expanded={false}
                                                    selected={active}
                                                    color={elementColor(el, model)}
                                                    label={<ExplorerElementIdentity element={el} selected={active} fontSize="14px" />}
                                                    onClick={() => setSelectedId(el.id)}
                                                />
                                            );
                                        })}
                                    </div>
                                </aside>

                                <section
                                    aria-label="Requirement detail"
                                    style={{
                                        border: `1px solid ${COLOR.border}`,
                                        borderRadius: 12,
                                        background: COLOR.surface,
                                        padding: 20,
                                    }}
                                >
                                    {selectedEl ? (() => {
                                        const bucket = bucketById.get(selectedEl.id) ?? 'other';
                                        const parents = derivedFrom.get(selectedEl.id) ?? [];
                                        const children = derivedChildren.get(selectedEl.id) ?? [];
                                        const sat = satisfiedBy.get(selectedEl.id) ?? [];
                                        const ver = verifiedBy.get(selectedEl.id) ?? [];
                                        const body = selectedEl.doc || (selectedEl.attributes?.text as string | undefined) || '';
                                        const rationale = String(
                                            selectedEl.attributes?.rationale
                                            ?? selectedEl.attributes?.rationaleText
                                            ?? selectedEl.attributes?.assumptionSummary
                                            ?? '',
                                        ).trim();
                                        const allRels = model.relationships.filter(r => r.sourceId === selectedEl.id || r.targetId === selectedEl.id);
                                        const extraRelGroups = new Map<string, MemoElement[]>();
                                        const coveredTypes = new Set(['derivesFrom', 'composes', 'realizes', 'satisfiedBy', 'allocatedTo', 'implements', 'verifiedBy', 'verifiedByCase']);
                                        for (const rel of allRels) {
                                            if (coveredTypes.has(rel.type)) continue;
                                            const otherId = rel.sourceId === selectedEl.id ? rel.targetId : rel.sourceId;
                                            const other = model.elements[otherId];
                                            if (!other) continue;
                                            const dirLabel = rel.sourceId === selectedEl.id ? rel.type : `${rel.type} (incoming)`;
                                            const list = extraRelGroups.get(dirLabel) ?? [];
                                            if (!list.some(x => x.id === other.id)) list.push(other);
                                            extraRelGroups.set(dirLabel, list);
                                        }
                                        const propRows: { key: string; value: string }[] = [
                                            { key: 'ID', value: selectedEl.shortId ?? String(selectedEl.attributes?.providedId ?? '—') },
                                            { key: 'Kind', value: ontologyLabel(model.registries, selectedEl.kind) },
                                            { key: 'Category', value: BUCKET_LABELS[bucket] },
                                            ...(selectedEl.package ? [{ key: 'Package', value: selectedEl.package }] : []),
                                            ...(selectedEl.file ? [{ key: 'Source file', value: selectedEl.file }] : []),
                                            ...Object.entries(selectedEl.attributes ?? {})
                                                .filter(([k, v]) => v !== undefined && v !== null && String(v).trim() !== '' && k !== 'text' && k !== 'providedId')
                                                .map(([k, v]) => ({
                                                    key: k.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase()),
                                                    value: typeof v === 'string' ? v.replace(/^.*::/, '') : JSON.stringify(v),
                                                })),
                                        ];
                                        const totalRelCount = parents.length + children.length + sat.length + ver.length
                                            + [...extraRelGroups.values()].reduce((s, l) => s + l.length, 0);

                                        return (
                                            <div style={{ display: 'grid', gap: 14 }}>
                                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                                                    <div>
                                                        <div style={{ fontSize: FONT.xs, color: COLOR.muted, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                                                            {BUCKET_LABELS[bucket]} · {ontologyLabel(model.registries, selectedEl.kind)}
                                                            {selectedEl.shortId ? ` · ${selectedEl.shortId}` : ''}
                                                        </div>
                                                        <h3 style={{ margin: '4px 0 0', fontSize: 18, color: COLOR.primary }}>{selectedEl.name}</h3>
                                                    </div>
                                                    <button type="button" className="ui-pill" onClick={() => openProfile(selectedEl)}>
                                                        Open profile
                                                    </button>
                                                </div>

                                                <div style={{ borderBottom: `1px solid ${COLOR.borderLight}`, paddingBottom: 10 }}>
                                                    <Segmented
                                                        label="Requirement profile tabs"
                                                        options={[
                                                            { value: 'description' as DetailTab, label: 'Description' },
                                                            { value: 'properties' as DetailTab, label: `Properties (${propRows.length})` },
                                                            { value: 'relations' as DetailTab, label: `Relations (${totalRelCount})` },
                                                        ]}
                                                        value={detailTab}
                                                        onChange={setDetailTab}
                                                    />
                                                </div>

                                                {detailTab === 'description' && (
                                                    <div style={{ display: 'grid', gap: 16 }}>
                                                        <div>
                                                            <div style={{ fontSize: FONT.xs, fontWeight: 600, color: COLOR.muted, textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 6 }}>
                                                                Statement
                                                            </div>
                                                            {body ? (
                                                                <p style={{ margin: 0, fontSize: FONT.md, lineHeight: 1.6, color: COLOR.secondary, whiteSpace: 'pre-line' }}>{body}</p>
                                                            ) : (
                                                                <p style={{ margin: 0, fontSize: FONT.sm, color: COLOR.muted, fontStyle: 'italic' }}>No statement text yet.</p>
                                                            )}
                                                        </div>

                                                        <div style={{ paddingTop: 12, borderTop: `1px solid ${COLOR.borderLight}` }}>
                                                            <div style={{ fontSize: FONT.xs, fontWeight: 600, color: COLOR.muted, textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 6 }}>
                                                                Rationale
                                                            </div>
                                                            {rationale ? (
                                                                <p style={{ margin: 0, fontSize: FONT.md, lineHeight: 1.6, color: COLOR.secondary, whiteSpace: 'pre-line' }}>{rationale}</p>
                                                            ) : (
                                                                <p style={{ margin: 0, fontSize: FONT.sm, color: COLOR.muted, fontStyle: 'italic' }}>No rationale recorded.</p>
                                                            )}
                                                        </div>

                                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, paddingTop: 10, borderTop: `1px solid ${COLOR.borderLight}` }}>
                                                            <span style={{ fontSize: FONT.xs, padding: '3px 8px', borderRadius: 999, background: COLOR.surfaceAlt, color: COLOR.secondary }}>
                                                                Derived from: {parents.length}
                                                            </span>
                                                            <span style={{ fontSize: FONT.xs, padding: '3px 8px', borderRadius: 999, background: COLOR.surfaceAlt, color: COLOR.secondary }}>
                                                                Refined by: {children.length}
                                                            </span>
                                                            <span style={{ fontSize: FONT.xs, padding: '3px 8px', borderRadius: 999, background: COLOR.surfaceAlt, color: COLOR.secondary }}>
                                                                Satisfied by: {sat.length}
                                                            </span>
                                                            <span style={{
                                                                fontSize: FONT.xs, padding: '3px 8px', borderRadius: 999,
                                                                background: ver.length ? COLOR.surfaceAlt : '#FEF2F2',
                                                                color: ver.length ? COLOR.secondary : '#B42318',
                                                                fontWeight: ver.length ? 400 : 600,
                                                            }}>
                                                                {ver.length ? `Verified by: ${ver.length}` : 'No test'}
                                                            </span>
                                                        </div>
                                                    </div>
                                                )}

                                                {detailTab === 'properties' && (
                                                    <div style={{ display: 'grid', gap: 0, border: `1px solid ${COLOR.borderLight}`, borderRadius: 8, overflow: 'hidden' }}>
                                                        {propRows.map((row, i) => (
                                                            <div
                                                                key={row.key}
                                                                style={{
                                                                    display: 'grid',
                                                                    gridTemplateColumns: 'minmax(130px, 180px) minmax(0, 1fr)',
                                                                    gap: 12,
                                                                    padding: '8px 12px',
                                                                    background: i % 2 === 0 ? COLOR.surface : COLOR.surfaceAlt,
                                                                    borderTop: i === 0 ? 0 : `1px solid ${COLOR.borderLight}`,
                                                                    fontSize: FONT.sm,
                                                                }}
                                                            >
                                                                <span style={{ fontWeight: 600, color: COLOR.muted }}>{row.key}</span>
                                                                <span style={{ color: COLOR.primary, overflowWrap: 'anywhere' }}>{row.value}</span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}

                                                {detailTab === 'relations' && (() => {
                                                    type RelRow = { key: string; item: MemoElement; relationLabel: string };
                                                    const registries = getRegistries(model);
                                                    const byType = new Map<string, { kind: string; label: string; rows: RelRow[] }>();
                                                    const addRelRow = (item: MemoElement, relationLabel: string) => {
                                                        const rawKind = item.kind || 'Other';
                                                        const kind = ontologyKindOf(model, registries, rawKind) || rawKind;
                                                        const label = ontologyLabel(model.registries, kind);
                                                        const entry = byType.get(label) ?? { kind, label, rows: [] };
                                                        const key = `${item.id}|${relationLabel}`;
                                                        if (!entry.rows.some(r => r.key === key)) entry.rows.push({ key, item, relationLabel });
                                                        byType.set(label, entry);
                                                    };
                                                    for (const p of parents) addRelRow(p, 'Derived from');
                                                    for (const c of children) addRelRow(c, 'Refined by');
                                                    for (const s of sat) addRelRow(s, 'Satisfied by');
                                                    for (const v of ver) addRelRow(v, 'Verified by');
                                                    for (const [rawLabel, items] of extraRelGroups.entries()) {
                                                        const nice = rawLabel.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase());
                                                        for (const item of items) addRelRow(item, nice);
                                                    }
                                                    const typeGroups = [...byType.values()].sort((a, b) => a.label.localeCompare(b.label));
                                                    const toggleRelGroup = (key: string) => {
                                                        setCollapsedRelGroups(prev => {
                                                            const next = new Set(prev);
                                                            if (next.has(key)) next.delete(key); else next.add(key);
                                                            return next;
                                                        });
                                                    };
                                                    return (
                                                        <div style={{ display: 'grid', gap: 8 }}>
                                                            {ver.length === 0 && (
                                                                <div style={{ fontSize: 12, color: '#B42318', background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 8, padding: '6px 10px', fontWeight: 500 }}>
                                                                    No verification test linked yet.
                                                                </div>
                                                            )}
                                                            {typeGroups.length === 0 ? (
                                                                <p style={{ margin: 0, fontSize: FONT.sm, color: COLOR.muted, fontStyle: 'italic' }}>No relationships yet.</p>
                                                            ) : typeGroups.map(group => {
                                                                const collapsed = collapsedRelGroups.has(group.label);
                                                                const color = elementColor({ kind: group.kind }, model);
                                                                return (
                                                                    <div
                                                                        key={group.label}
                                                                        style={{
                                                                            border: `1px solid ${COLOR.borderLight}`,
                                                                            borderRadius: 8,
                                                                            overflow: 'hidden',
                                                                            background: COLOR.surface,
                                                                        }}
                                                                    >
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => toggleRelGroup(group.label)}
                                                                            aria-expanded={!collapsed}
                                                                            style={{
                                                                                display: 'flex',
                                                                                alignItems: 'center',
                                                                                gap: 8,
                                                                                width: '100%',
                                                                                padding: '7px 10px',
                                                                                border: 0,
                                                                                background: `linear-gradient(90deg, ${color}12, ${COLOR.surfaceAlt} 70%)`,
                                                                                cursor: 'pointer',
                                                                                textAlign: 'left',
                                                                                fontSize: 12.5,
                                                                                fontWeight: 600,
                                                                                color: COLOR.primary,
                                                                            }}
                                                                        >
                                                                            <svg
                                                                                width="14"
                                                                                height="14"
                                                                                viewBox="0 0 16 16"
                                                                                fill="none"
                                                                                stroke="currentColor"
                                                                                strokeWidth="2"
                                                                                strokeLinecap="round"
                                                                                strokeLinejoin="round"
                                                                                aria-hidden="true"
                                                                                style={{
                                                                                    color: COLOR.secondary,
                                                                                    flexShrink: 0,
                                                                                    transform: collapsed ? 'rotate(-90deg)' : 'rotate(0deg)',
                                                                                    transition: 'transform 120ms ease',
                                                                                }}
                                                                            >
                                                                                <path d="M4 6l4 4 4-4" />
                                                                            </svg>
                                                                            <span aria-hidden style={{ width: 8, height: 8, borderRadius: 999, background: color, flexShrink: 0 }} />
                                                                            <span style={{ flex: 1 }}>{group.label}</span>
                                                                            <span style={{
                                                                                fontSize: 11,
                                                                                fontWeight: 600,
                                                                                color: COLOR.muted,
                                                                                padding: '1px 7px',
                                                                                borderRadius: 999,
                                                                                background: '#E8EEF3',
                                                                            }}>
                                                                                {group.rows.length}
                                                                            </span>
                                                                        </button>
                                                                        {!collapsed && (
                                                                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                                                                                <thead>
                                                                                    <tr style={{ borderTop: `1px solid ${COLOR.borderLight}`, borderBottom: `1px solid ${COLOR.borderLight}`, background: '#FAFBFD' }}>
                                                                                        <th style={{ textAlign: 'left', padding: '5px 10px', fontSize: 11, fontWeight: 600, color: COLOR.muted, width: 115 }}>ID</th>
                                                                                        <th style={{ textAlign: 'left', padding: '5px 10px', fontSize: 11, fontWeight: 600, color: COLOR.muted }}>Name</th>
                                                                                        <th style={{ textAlign: 'left', padding: '5px 10px', fontSize: 11, fontWeight: 600, color: COLOR.muted, width: 145 }}>Relation</th>
                                                                                    </tr>
                                                                                </thead>
                                                                                <tbody>
                                                                                    {group.rows.map((row, idx) => (
                                                                                        <tr
                                                                                            key={row.key}
                                                                                            style={{
                                                                                                borderTop: idx === 0 ? 0 : `1px solid ${COLOR.borderLight}`,
                                                                                                background: idx % 2 === 0 ? COLOR.surface : '#FAFBFD',
                                                                                            }}
                                                                                        >
                                                                                            <td style={{ padding: '5px 10px', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: 11.5, color: COLOR.muted, whiteSpace: 'nowrap' }}>
                                                                                                {row.item.shortId ?? String(row.item.attributes?.providedId ?? '—')}
                                                                                            </td>
                                                                                            <td style={{ padding: '5px 10px' }}>
                                                                                                <button
                                                                                                    type="button"
                                                                                                    onClick={() => openProfile(row.item)}
                                                                                                    style={{
                                                                                                        border: 0,
                                                                                                        padding: 0,
                                                                                                        background: 'none',
                                                                                                        color: '#0F628B',
                                                                                                        cursor: 'pointer',
                                                                                                        textAlign: 'left',
                                                                                                        fontSize: 12.5,
                                                                                                        fontWeight: 500,
                                                                                                        lineHeight: 1.35,
                                                                                                    }}
                                                                                                >
                                                                                                    {row.item.name}
                                                                                                </button>
                                                                                            </td>
                                                                                            <td style={{ padding: '5px 10px' }}>
                                                                                                <span style={{
                                                                                                    display: 'inline-block',
                                                                                                    fontSize: 11,
                                                                                                    fontWeight: 600,
                                                                                                    color: '#1D4ED8',
                                                                                                    background: '#EFF6FF',
                                                                                                    borderRadius: 999,
                                                                                                    padding: '2px 8px',
                                                                                                    whiteSpace: 'nowrap',
                                                                                                }}>
                                                                                                    {row.relationLabel}
                                                                                                </span>
                                                                                            </td>
                                                                                        </tr>
                                                                                    ))}
                                                                                </tbody>
                                                                            </table>
                                                                        )}
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>
                                                    );
                                                })()}
                                            </div>
                                        );
                                    })() : (
                                        <p style={{ margin: 0, color: COLOR.muted }}>Select a requirement on the left.</p>
                                    )}
                                </section>
                            </div>
                        ) : layout === 'table' ? (
                            <Table
                                columns={['ID', 'Requirement', 'Type', 'Derived from', 'Satisfied by', 'Verified by']}
                                rows={shown.map(el => {
                                    const parents = derivedFrom.get(el.id) ?? [];
                                    const sat = satisfiedBy.get(el.id) ?? [];
                                    const ver = verifiedBy.get(el.id) ?? [];
                                    const text = firstLine(el.doc || (el.attributes?.text as string | undefined));
                                    const bucket = bucketById.get(el.id) ?? 'other';
                                    const levelText = bucket === 'other' ? ontologyLabel(model.registries, el.kind) : BUCKET_LABELS[bucket];
                                    return {
                                        id: el.id,
                                        onOpen: () => openProfile(el),
                                        cells: [
                                            el.shortId ?? '—',
                                            <div key="n">
                                                <TableLink onOpen={() => openProfile(el)}>{el.name}</TableLink>
                                                {text && <div style={{ fontSize: FONT.xs, color: COLOR.muted, marginTop: 2 }}>{text}</div>}
                                            </div>,
                                            levelText,
                                            parents.map(p => p.shortId ?? p.name).join(', ') || '—',
                                            sat.map(s => s.name).join(', ') || '—',
                                            ver.length ? ver.map(v => v.shortId ?? v.name).join(', ') : <span style={{ color: '#B42318', fontSize: FONT.xs, fontWeight: 600 }}>No test</span>,
                                        ],
                                    };
                                })}
                            />
                        ) : layout === 'tiles' ? (
                            <TileList
                                view="tiles"
                                label="Requirements"
                                columns={['ID', 'Requirement', 'Type']}
                                glyph={GLYPHS.page}
                                items={shown.map((el): TileItem => {
                                    const verCount = verifiedBy.get(el.id)?.length ?? 0;
                                    const satCount = satisfiedBy.get(el.id)?.length ?? 0;
                                    const bucket = bucketById.get(el.id) ?? 'other';
                                    return {
                                        id: el.id,
                                        title: el.shortId ? `${el.shortId} · ${el.name}` : el.name,
                                        meta: [
                                            BUCKET_LABELS[bucket],
                                            verCount ? `${verCount} test${verCount === 1 ? '' : 's'}` : 'No test',
                                            satCount ? `${satCount} design` : undefined,
                                        ].filter(Boolean).join(' · '),
                                        glyph: GLYPHS.page,
                                        cells: [el.shortId ?? '—', el.name, BUCKET_LABELS[bucket]],
                                        onOpen: () => openProfile(el),
                                    };
                                })}
                            />
                        ) : (
                            <DecompositionTree
                                fit
                                rootLabel={activeSystem ? `${activeSystem.name} requirements` : 'Requirements'}
                                branches={treeBranches}
                                onSelect={id => {
                                    const el = model.elements[id];
                                    if (el) openProfile(el);
                                }}
                            />
                        )}
                    </PageSection>
                )}
            </PageFrame>
        </div>
    );
}
