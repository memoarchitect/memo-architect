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
import { useModelStore } from '../store/model-store';
import { Table, TableLink, TileList, ViewSwitch, type TileItem } from '../components/TileViews';
import { SearchField, Segmented } from '../components/ui/Controls';
import { SystemSelect } from '../components/ui/SystemSelect';
import { DecompositionTree, type DecompositionNode } from '../components/ui/DecompositionTree';
import { GLYPHS } from '../components/ui/Cards';
import { PageEmpty, PageFrame, PageSection } from '../components/ui/PageFrame';
import { NewElementForm } from './NewElementForm';
import { ontologyLabel } from '../lib/ontology-labels';
import { scopePath, scopeTree } from '../lib/pathways';
import { elementUrl } from '../router';
import { COLOR, FONT } from '../styles/tokens';

type ReqLayout = 'tiles' | 'table' | 'explorer' | 'diagram';
type GapFilter = 'all' | 'unverified' | 'unsatisfied';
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

function collectScopeRoots(model: NonNullable<ReturnType<typeof useModelStore.getState>['model']>, rootId: string): Set<string> {
    const ids = new Set<string>([rootId]);
    const path = scopePath(scopeTree(model), rootId);
    const node = path.at(-1);
    const walk = (n: typeof node) => {
        if (!n) return;
        ids.add(n.root);
        for (const child of n.children) walk(child);
    };
    walk(node);
    return ids;
}

/** Extract the `systems/<group>/<name>` (or `systems/<name>`) prefix from a file path, if any. */
function systemFolderOf(file?: string): string | null {
    if (!file) return null;
    const norm = file.replace(/\\/g, '/').toLowerCase();
    const m = norm.match(/(?:^|\/)(systems\/[^/]+(?:\/[^/]+)?)\//);
    return m ? m[1] : null;
}

interface ReqFolderNode {
    path: string;
    name: string;
    folders: ReqFolderNode[];
    items: MemoElement[];
    totalCount: number;
}

function packageSegmentsOf(el: MemoElement): string[] {
    const pkgParts = el.id.split('::').slice(0, -1).filter(Boolean);
    return pkgParts.length > 0 ? pkgParts : ['Unfiled'];
}

function buildFolderTree(items: readonly MemoElement[]): ReqFolderNode[] {
    interface MutableNode { path: string; name: string; children: Map<string, MutableNode>; items: MemoElement[] }
    const roots = new Map<string, MutableNode>();
    for (const el of items) {
        const segs = packageSegmentsOf(el);
        let level = roots;
        let current: MutableNode | undefined;
        let acc = '';
        for (const seg of segs) {
            acc = acc ? `${acc}/${seg}` : seg;
            let next = level.get(seg);
            if (!next) {
                next = { path: acc, name: seg, children: new Map(), items: [] };
                level.set(seg, next);
            }
            current = next;
            level = next.children;
        }
        current?.items.push(el);
    }
    const finalize = (map: Map<string, MutableNode>): ReqFolderNode[] =>
        [...map.values()]
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
            .map(node => {
                const folders = finalize(node.children);
                const totalCount = node.items.length + folders.reduce((sum, f) => sum + f.totalCount, 0);
                return { path: node.path, name: node.name, folders, items: node.items, totalCount };
            });
    return finalize(roots);
}

export function RequirementsPage() {
    const model = useModelStore(s => s.model);
    const connected = useModelStore(s => s.connected);
    const pinned = useModelStore(s => s.pinned);
    const navigate = useNavigate();

    const [selectedSystem, setSelectedSystem] = useState<string>('');
    const [bucketFilter, setBucketFilter] = useState<ReqBucket>('all');
    const [gapFilter, setGapFilter] = useState<GapFilter>('all');
    const [search, setSearch] = useState('');
    const [layout, setLayout] = useState<ReqLayout>('explorer');
    const [groupByFolder, setGroupByFolder] = useState(false);
    const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(() => new Set());
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [addingKind, setAddingKind] = useState<string | null>(null);

    const writable = connected && !pinned;

    const realSystems = useMemo(() => {
        const ws = model?.workspaceMembership?.workspaces ?? [];
        const sos = ws
            .filter(w => w.scope === 'sos' && Boolean(model?.elements[w.root]))
            .sort((x, y) => x.name.localeCompare(y.name, undefined, { numeric: true }));
        const systems = ws
            .filter(w => w.scope === 'system' && Boolean(model?.elements[w.root]))
            .sort((x, y) => x.name.localeCompare(y.name, undefined, { numeric: true }));
        return [...sos, ...systems];
    }, [model]);

    const activeSystemId = selectedSystem && realSystems.some(w => w.root === selectedSystem)
        ? selectedSystem
        : (realSystems[0]?.root ?? '');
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
        const scopeRoots = activeSystemId ? collectScopeRoots(model, activeSystemId) : null;
        const allowedFolders = scopeRoots
            ? new Set([...scopeRoots].map(id => systemFolderOf(model.elements[id]?.file)).filter((f): f is string => Boolean(f)))
            : null;

        const reqs = Object.values(model.elements)
            .filter(el => {
                if (el.isDefinition) return false;
                const isReq = REQ_ROOT_KINDS.some(base => kindConformsTo(el.kind, base, registry));
                if (!isReq) return false;
                if (!scopeRoots) return true;
                const elFolder = systemFolderOf(el.file);
                // Never leak a requirement authored inside another system's folder into this system.
                if (elFolder && allowedFolders && allowedFolders.size > 0 && !allowedFolders.has(elFolder)) return false;
                if (elFolder && allowedFolders?.has(elFolder)) return true;
                const holders = membership[el.id] ?? [];
                return holders.some(h => scopeRoots.has(h));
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
    }, [model, activeSystemId]);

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

    const folderTree = useMemo(() => (groupByFolder ? buildFolderTree(shown) : []), [groupByFolder, shown]);
    const toggleFolder = (path: string) => {
        setCollapsedFolders(prev => {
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
                                <button
                                    type="button"
                                    className="op-pill"
                                    aria-pressed={groupByFolder}
                                    title="Nest requirements by SysML package"
                                    onClick={() => setGroupByFolder(v => !v)}
                                    style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                                >
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                        <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
                                    </svg>
                                    <span>Packages</span>
                                </button>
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
                                        depth: w.scope === 'sos' ? 0 : (realSystems.some(x => x.scope === 'sos') ? 1 : 0),
                                    }))}
                                    value={activeSystemId}
                                    onChange={setSelectedSystem}
                                />
                            )}
                            <SearchField value={search} onChange={setSearch} placeholder="Find by ID, name, or text…" />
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
                ) : shown.length === 0 ? (
                    <PageEmpty title="No requirements match the current filters." />
                ) : (
                    <PageSection
                        title={bucketFilter === 'all' ? 'Requirements' : BUCKET_LABELS[bucketFilter]}
                        note={shown.length === allReqs.length ? String(allReqs.length) : `${shown.length} of ${allReqs.length}`}
                    >
                        {layout === 'explorer' ? (
                            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 340px) minmax(0, 1fr)', gap: 16, alignItems: 'start' }}>
                                <aside
                                    aria-label="Requirements explorer"
                                    style={{
                                        border: `1px solid ${COLOR.border}`,
                                        borderRadius: 12,
                                        background: COLOR.surface,
                                        maxHeight: '70vh',
                                        overflowY: 'auto',
                                    }}
                                >
                                    <div style={{
                                        position: 'sticky', top: 0, zIndex: 2,
                                        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8,
                                        padding: '7px 10px',
                                        background: COLOR.surfaceAlt,
                                        borderBottom: `1px solid ${COLOR.border}`,
                                    }}>
                                        <span style={{ fontSize: 11, fontWeight: 600, color: COLOR.muted }}>
                                            {groupByFolder ? 'By package' : 'Flat list'} · {shown.length}
                                        </span>
                                        <button
                                            type="button"
                                            aria-label={groupByFolder ? 'Ungroup packages' : 'Group by package'}
                                            aria-pressed={groupByFolder}
                                            title={groupByFolder ? 'Show flat list (ungroup packages)' : 'Group by SysML package'}
                                            onClick={() => setGroupByFolder(v => !v)}
                                            style={{
                                                display: 'inline-flex', alignItems: 'center', gap: 4,
                                                padding: '3px 7px', borderRadius: 6, cursor: 'pointer',
                                                border: `1px solid ${groupByFolder ? '#2563EB' : COLOR.border}`,
                                                background: groupByFolder ? '#EFF6FF' : '#FFFFFF',
                                                color: groupByFolder ? '#1D4ED8' : COLOR.primary,
                                                fontSize: 11, fontWeight: 600,
                                            }}
                                        >
                                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
                                            </svg>
                                            <span>{groupByFolder ? 'Grouped' : 'Packages'}</span>
                                        </button>
                                    </div>
                                    {groupByFolder ? (
                                        (() => {
                                            const renderFolder = (node: ReqFolderNode, depth: number): React.ReactNode => {
                                                const collapsed = collapsedFolders.has(node.path);
                                                return (
                                                    <div key={node.path}>
                                                        <button
                                                            type="button"
                                                            onClick={() => toggleFolder(node.path)}
                                                            style={{
                                                                display: 'flex', alignItems: 'center', gap: 6, width: '100%', textAlign: 'left',
                                                                padding: `7px 10px 7px ${10 + depth * 14}px`, border: 0,
                                                                borderBottom: `1px solid ${COLOR.borderLight}`,
                                                                background: COLOR.surfaceAlt, cursor: 'pointer', fontSize: 12,
                                                                fontWeight: 600, color: COLOR.primary,
                                                            }}
                                                        >
                                                            <span style={{ fontSize: 10, color: COLOR.muted, width: 10 }}>{collapsed ? '▸' : '▾'}</span>
                                                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: COLOR.muted, flexShrink: 0 }}>
                                                                <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
                                                            </svg>
                                                            <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{node.name}</span>
                                                            <span style={{ fontSize: 10, color: COLOR.muted, fontWeight: 500 }}>{node.totalCount}</span>
                                                        </button>
                                                        {!collapsed && (
                                                            <>
                                                                {node.folders.map(child => renderFolder(child, depth + 1))}
                                                                {node.items.map(el => {
                                                                    const active = selectedEl?.id === el.id;
                                                                    const bucket = bucketById.get(el.id) ?? 'other';
                                                                    const verCount = verifiedBy.get(el.id)?.length ?? 0;
                                                                    return (
                                                                        <button
                                                                            key={el.id}
                                                                            type="button"
                                                                            onClick={() => setSelectedId(el.id)}
                                                                            style={{
                                                                                display: 'flex', flexDirection: 'column', gap: 3, width: '100%', textAlign: 'left',
                                                                                padding: `8px 12px 8px ${22 + depth * 14}px`, border: 0,
                                                                                borderBottom: `1px solid ${COLOR.borderLight}`,
                                                                                background: active ? '#EFF6FF' : 'transparent',
                                                                                cursor: 'pointer',
                                                                            }}
                                                                        >
                                                                            <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8, width: '100%' }}>
                                                                                <strong style={{ fontSize: 12.5, color: COLOR.primary }}>{el.name}</strong>
                                                                                <span style={{ fontSize: 11, color: COLOR.muted, fontFamily: 'monospace', flexShrink: 0 }}>{el.shortId ?? ''}</span>
                                                                            </span>
                                                                            <span style={{ fontSize: 11, color: COLOR.muted }}>
                                                                                {BUCKET_LABELS[bucket]} · {verCount > 0 ? `${verCount} test${verCount === 1 ? '' : 's'}` : 'No test'}
                                                                            </span>
                                                                        </button>
                                                                    );
                                                                })}
                                                            </>
                                                        )}
                                                    </div>
                                                );
                                            };
                                            return folderTree.map(root => renderFolder(root, 0));
                                        })()
                                    ) : shown.map(el => {
                                        const active = selectedEl?.id === el.id;
                                        const bucket = bucketById.get(el.id) ?? 'other';
                                        const verCount = verifiedBy.get(el.id)?.length ?? 0;
                                        return (
                                            <button
                                                key={el.id}
                                                type="button"
                                                aria-current={active ? 'true' : undefined}
                                                onClick={() => setSelectedId(el.id)}
                                                onDoubleClick={() => openProfile(el)}
                                                style={{
                                                    display: 'block',
                                                    width: '100%',
                                                    textAlign: 'left',
                                                    padding: '10px 12px',
                                                    border: 0,
                                                    borderBottom: `1px solid ${COLOR.borderLight}`,
                                                    background: active ? '#f0f7ff' : 'transparent',
                                                    cursor: 'pointer',
                                                }}
                                            >
                                                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
                                                    <strong style={{ fontSize: FONT.sm, color: COLOR.primary }}>{el.name}</strong>
                                                    {el.shortId && <span style={{ fontSize: FONT.xs, color: COLOR.muted, fontFamily: 'monospace', flexShrink: 0 }}>{el.shortId}</span>}
                                                </div>
                                                <div style={{ fontSize: FONT.xs, color: COLOR.muted, marginTop: 3 }}>
                                                    {BUCKET_LABELS[bucket]} · {verCount ? `${verCount} test${verCount === 1 ? '' : 's'}` : 'No test'}
                                                </div>
                                            </button>
                                        );
                                    })}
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
                                                {body ? (
                                                    <p style={{ margin: 0, fontSize: FONT.sm, lineHeight: 1.6, color: COLOR.secondary, whiteSpace: 'pre-line' }}>{body}</p>
                                                ) : (
                                                    <p style={{ margin: 0, fontSize: FONT.sm, color: COLOR.muted, fontStyle: 'italic' }}>No statement text yet.</p>
                                                )}
                                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, paddingTop: 10, borderTop: `1px solid ${COLOR.borderLight}` }}>
                                                    <div>
                                                        <div style={{ fontSize: FONT.xs, fontWeight: 600, color: COLOR.muted, marginBottom: 4 }}>Derived from ({parents.length})</div>
                                                        {parents.length ? parents.map(p => (
                                                            <div key={p.id}><TableLink onOpen={() => openProfile(p)}>{p.shortId ? `${p.shortId} · ${p.name}` : p.name}</TableLink></div>
                                                        )) : <span style={{ fontSize: FONT.xs, color: COLOR.muted }}>—</span>}
                                                    </div>
                                                    <div>
                                                        <div style={{ fontSize: FONT.xs, fontWeight: 600, color: COLOR.muted, marginBottom: 4 }}>Refined by ({children.length})</div>
                                                        {children.length ? children.map(c => (
                                                            <div key={c.id}><TableLink onOpen={() => openProfile(c)}>{c.shortId ? `${c.shortId} · ${c.name}` : c.name}</TableLink></div>
                                                        )) : <span style={{ fontSize: FONT.xs, color: COLOR.muted }}>—</span>}
                                                    </div>
                                                    <div>
                                                        <div style={{ fontSize: FONT.xs, fontWeight: 600, color: COLOR.muted, marginBottom: 4 }}>Satisfied by ({sat.length})</div>
                                                        {sat.length ? sat.map(s => (
                                                            <div key={s.id}><TableLink onOpen={() => openProfile(s)}>{s.name}</TableLink></div>
                                                        )) : <span style={{ fontSize: FONT.xs, color: COLOR.muted }}>—</span>}
                                                    </div>
                                                    <div>
                                                        <div style={{ fontSize: FONT.xs, fontWeight: 600, color: COLOR.muted, marginBottom: 4 }}>Verified by ({ver.length})</div>
                                                        {ver.length ? ver.map(v => (
                                                            <div key={v.id}><TableLink onOpen={() => openProfile(v)}>{v.shortId ? `${v.shortId} · ${v.name}` : v.name}</TableLink></div>
                                                        )) : <span style={{ fontSize: FONT.xs, color: '#B42318', fontWeight: 600 }}>No test</span>}
                                                    </div>
                                                </div>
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
