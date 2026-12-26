// ─── Standalone Requirements viewer (/requirements) ──────────────────────────
//
// Dedicated Requirements page composed over Layer 2 widgets:
//   - Concrete-system scoping via useSystemScopedElements (with shared SOUP)
//   - Requirement type buckets (All, User needs, System, Software, SOUP, Hardware, ...)
//   - FilterWorkbenchBar (System picker, coverage gap filters, ViewSwitch, + Add need / + Add requirement)
//   - Explorer (packageNodes + wrapping uc-tree + tabbed inspector), ModelSheetTable, Tiles, and Tree views
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { indexKinds, kindConformsTo, relationshipsOfType, type MemoElement } from '@engine/browser';
import { useModelStore, getRegistries } from '../store/model-store';
import { useSystemScopedElements } from '../hooks/useSystemScopedElements';
import { FilterWorkbenchBar, filtered, type ElementFilter } from '../components/widgets/FilterWorkbenchBar';
import { packageNodes } from '../components/widgets/ModelExplorerList';
import { describe as describeElement } from '../components/widgets/ElementInspector';
import { ModelSheetTable, type ModelColumn } from '../components/widgets/ModelSheetTable';
import { FoldingSections, PropertyGrid, type FoldingSection, type Property, type TreeNode } from '../components/ui-core';
import { TileList, type TileItem } from '../components/TileViews';
import { SearchField, Segmented, ToolButton } from '../components/ui/Controls';
import { DecompositionTree, type DecompositionNode } from '../components/ui/DecompositionTree';
import { GLYPHS } from '../components/ui/Cards';
import { PageEmpty, PageFrame, PageSection } from '../components/ui/PageFrame';
import { ExplorerFolderRow, FolderIcon } from '../components/ExplorerFolderRow';
import { ExplorerTreeRow } from '../components/ExplorerTreeRow';
import { ExplorerElementIdentity } from '../components/ExplorerElementIdentity';
import { elementColor } from '../lib/element-colors';
import { ontologyKindOf } from '../lib/element-presentation';
import { ontologyLabel } from '../lib/ontology-labels';
import { isSoupRequirement } from '../lib/system-scope';
import { elementUrl } from '../router';
import { COLOR, FONT } from '../styles/tokens';

type ReqLayout = 'tiles' | 'table' | 'explorer' | 'diagram';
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

const countTreeItems = (nodes: readonly TreeNode<MemoElement>[] = []): number =>
    nodes.reduce((sum, node) => sum + (node.item === undefined ? 0 : 1) + countTreeItems(node.children), 0);

export function RequirementsPage() {
    const model = useModelStore(s => s.model);
    const navigate = useNavigate();

    const scope = useSystemScopedElements({
        scope: 'concrete-system',
        kinds: REQ_ROOT_KINDS,
        includeSharedSoup: true,
        defaultToMostPopulated: true,
    });

    const [bucketFilter, setBucketFilter] = useState<ReqBucket>('all');
    const [gapFilter, setGapFilter] = useState<string | undefined>(undefined);
    const [search, setSearch] = useState('');
    const [layout, setLayout] = useState<ReqLayout>('explorer');
    const [detailTab, setDetailTab] = useState<DetailTab>('description');
    const [groupByFolder, setGroupByFolder] = useState(false);
    const [expandedFolders, setExpandedFolders] = useState<Set<string>>(() => new Set());
    const [selectedId, setSelectedId] = useState<string | null>(null);

    const allReqs = scope.elements;

    const { bucketById, verifiedBy, satisfiedBy, derivedFrom, derivedChildren } = useMemo(() => {
        if (!model) {
            return {
                bucketById: new Map<string, Exclude<ReqBucket, 'all'>>(),
                verifiedBy: new Map<string, MemoElement[]>(),
                satisfiedBy: new Map<string, MemoElement[]>(),
                derivedFrom: new Map<string, MemoElement[]>(),
                derivedChildren: new Map<string, MemoElement[]>(),
            };
        }
        const registry = indexKinds(model.registries?.kinds ?? []);
        const buckets = new Map<string, Exclude<ReqBucket, 'all'>>();
        for (const r of allReqs) buckets.set(r.id, reqBucketOf(r, registry));

        const byId = new Map(allReqs.map(r => [r.id, r]));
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

        return { bucketById: buckets, verifiedBy: ver, satisfiedBy: sat, derivedFrom: par, derivedChildren: kids };
    }, [model, allReqs]);

    const bucketCounts = useMemo(() => {
        const counts: Record<Exclude<ReqBucket, 'all'>, number> = {
            'user-needs': 0, system: 0, software: 0, soup: 0, hardware: 0,
            firmware: 0, security: 0, usability: 0, ifu: 0, labeling: 0, regulatory: 0, other: 0,
        };
        for (const r of allReqs) counts[bucketById.get(r.id) ?? 'other']++;
        return counts;
    }, [allReqs, bucketById]);

    const inBucket = useMemo(
        () => (bucketFilter === 'all' ? allReqs : allReqs.filter(r => bucketById.get(r.id) === bucketFilter)),
        [allReqs, bucketFilter, bucketById],
    );

    const gapFilters: ElementFilter[] = useMemo(() => [
        { id: 'unverified', label: 'No test', test: el => (verifiedBy.get(el.id)?.length ?? 0) === 0 },
        { id: 'unsatisfied', label: 'Not allocated', test: el => (satisfiedBy.get(el.id)?.length ?? 0) === 0 },
    ], [verifiedBy, satisfiedBy]);

    const term = search.trim().toLowerCase();
    const shown = useMemo(() => filtered(inBucket, gapFilters, gapFilter).filter(el => {
        if (!term) return true;
        return [el.shortId, el.attributes?.providedId, el.name, el.kind, el.doc, el.attributes?.text, el.attributes?.sourceFolder]
            .some(v => v && String(v).toLowerCase().includes(term));
    }), [inBucket, gapFilters, gapFilter, term]);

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

    const selectedEl = shown.find(el => el.id === selectedId) ?? shown[0] ?? null;

    const folderNodes = useMemo(() => {
        if (!model || !groupByFolder) return [];
        const leaf = (el: MemoElement): TreeNode<MemoElement> => ({
            id: el.id,
            label: el.name,
            item: el,
            color: elementColor(el, model),
            render: <ExplorerElementIdentity element={el} selected={selectedEl?.id === el.id} fontSize={FONT.explorer.item} />,
        });
        return packageNodes(model, shown, leaf, scope.systemId);
    }, [model, groupByFolder, shown, scope.systemId, selectedEl?.id]);

    const openProfile = (el: MemoElement) => {
        useModelStore.getState().selectElement(el.id);
        useModelStore.getState().setActiveMode('catalog');
        useModelStore.getState().setActiveView({ type: 'element-detail', elementId: el.id });
        navigate(elementUrl(el));
    };

    const sheetColumns: ModelColumn[] = useMemo(() => [
        { field: 'id', label: 'ID', width: 100 },
        {
            id: 'name',
            label: 'Requirement',
            value: el => el.name,
            render: el => {
                const text = firstLine(el.doc || (el.attributes?.text as string | undefined));
                return (
                    <div>
                        <button type="button" className="uc-link" onClick={() => openProfile(el)}>{el.name}</button>
                        {text && <div style={{ fontSize: FONT.xs, color: COLOR.muted, marginTop: 2 }}>{text}</div>}
                    </div>
                );
            },
        },
        {
            id: 'bucket',
            label: 'Type',
            value: el => {
                const bucket = bucketById.get(el.id) ?? 'other';
                return bucket === 'other' && model ? ontologyLabel(model.registries, el.kind) : BUCKET_LABELS[bucket];
            },
        },
        {
            id: 'derivedFrom',
            label: 'Derived from',
            value: el => (derivedFrom.get(el.id) ?? []).map(p => p.shortId ?? p.name).join(', ') || '—',
        },
        {
            id: 'satisfiedBy',
            label: 'Satisfied by',
            value: el => (satisfiedBy.get(el.id) ?? []).map(s => s.name).join(', ') || '—',
        },
        {
            id: 'verifiedBy',
            label: 'Verified by',
            value: el => {
                const ver = verifiedBy.get(el.id) ?? [];
                return ver.length ? ver.map(v => v.shortId ?? v.name).join(', ') : 'No test';
            },
            render: el => {
                const ver = verifiedBy.get(el.id) ?? [];
                return ver.length
                    ? ver.map(v => v.shortId ?? v.name).join(', ')
                    : <span style={{ color: '#B42318', fontSize: FONT.xs, fontWeight: 600 }}>No test</span>;
            },
        },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    ], [bucketById, derivedFrom, satisfiedBy, verifiedBy, model]);

    if (!model) return <p role="status" style={{ padding: 24 }}>Loading requirements…</p>;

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

    const renderTreeNode = (node: TreeNode<MemoElement>, depth: number): ReactNode => {
        const children = node.children ?? [];
        if (node.item === undefined) {
            const expanded = expandedFolders.has(node.id);
            return (
                <div key={node.id} role="none">
                    <ExplorerFolderRow
                        id={node.id}
                        pkg={node.pkg}
                        heading={depth === 0}
                        label={node.render ?? node.label}
                        ariaLabel={node.label}
                        count={countTreeItems(children)}
                        expanded={expanded}
                        depth={depth}
                        onToggle={() => toggleFolder(node.id)}
                    />
                    {expanded && children.length > 0 && <div role="group">{children.map(child => renderTreeNode(child, depth + 1))}</div>}
                </div>
            );
        }
        const el = node.item;
        const active = selectedEl?.id === el.id;
        return (
            <ExplorerTreeRow
                key={el.id}
                id={el.id}
                depth={depth}
                hasChildren={false}
                expanded={false}
                selected={active}
                color={node.color}
                label={node.render ?? node.label}
                labelStyle={{ fontSize: FONT.explorer.item }}
                onClick={() => setSelectedId(el.id)}
            />
        );
    };

    return (
        <div data-testid="requirements-page" style={{ display: 'contents' }}>
            <PageFrame
                wide
                title="Requirements"
                tone={3}
                about="User needs, system requirements, software and hardware specifications across the model, with derivation tree, satisfaction, and verification coverage."
                tools={
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, width: '100%' }}>
                        <Segmented
                            label="Requirement type"
                            wrap
                            options={bucketOptions}
                            value={bucketFilter}
                            onChange={setBucketFilter}
                        />
                        <FilterWorkbenchBar
                            label="Requirements filters"
                            scope={{ ...scope, elements: inBucket }}
                            search={{ value: search, onChange: setSearch, placeholder: 'Find by ID, name, or text…' }}
                            filters={gapFilters}
                            filter={gapFilter}
                            onFilter={setGapFilter}
                            view={{
                                value: layout,
                                onChange: v => setLayout(v as ReqLayout),
                                views: ['tiles', 'table', 'explorer', 'diagram'] as const,
                                labels: { tiles: 'Tiles', table: 'Table', explorer: 'Explorer', diagram: 'Tree' },
                            }}
                            add={[
                                { label: '+ Add need', kinds: ['Need'] },
                                { label: '+ Add requirement', kinds: ['Requirement'] },
                            ]}
                            onAdded={id => setSelectedId(id)}
                        />
                    </div>
                }
            >
                {allReqs.length === 0 ? (
                    <PageEmpty
                        title={scope.system ? `No requirements in ${scope.system.name} yet` : 'No requirements yet'}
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
                                <section className="uc-tree" aria-label="Requirements explorer">
                                    <div className="uc-tree-tools">
                                        <SearchField value={search} onChange={setSearch} placeholder="Find by ID, name, or text…" />
                                        <ToolButton
                                            label="Show packages as folders"
                                            pressed={groupByFolder}
                                            onClick={() => setGroupByFolder(v => !v)}
                                            title={groupByFolder ? 'Packages are folders. Click to show a flat list.' : 'Flat list. Click to show packages as folders.'}
                                        >
                                            <FolderIcon open={false} pkg />
                                        </ToolButton>
                                    </div>
                                    <div className="uc-tree-list" role="tree" aria-label="Requirements explorer">
                                        {groupByFolder
                                            ? folderNodes.map(root => renderTreeNode(root, 0))
                                            : shown.map(el => {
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
                                                        label={<ExplorerElementIdentity element={el} selected={active} fontSize={FONT.explorer.item} />}
                                                        labelStyle={{ fontSize: FONT.explorer.item }}
                                                        onClick={() => setSelectedId(el.id)}
                                                    />
                                                );
                                            })}
                                    </div>
                                    {shown.length === 0 && <p className="uc-empty" role="status">No requirements match the current filters.</p>}
                                </section>

                                <aside className="uc-inspector" aria-label="Requirement detail">
                                    {selectedEl ? (() => {
                                        const bucket = bucketById.get(selectedEl.id) ?? 'other';
                                        const parents = derivedFrom.get(selectedEl.id) ?? [];
                                        const children = derivedChildren.get(selectedEl.id) ?? [];
                                        const sat = satisfiedBy.get(selectedEl.id) ?? [];
                                        const ver = verifiedBy.get(selectedEl.id) ?? [];
                                        const { short, long: body, rationale } = describeElement(selectedEl);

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

                                        const properties: Property[] = [
                                            { label: 'ID', value: selectedEl.shortId ?? String(selectedEl.attributes?.providedId ?? '—') },
                                            { label: 'Kind', value: ontologyLabel(model.registries, selectedEl.kind) },
                                            { label: 'Category', value: BUCKET_LABELS[bucket] },
                                            ...(selectedEl.package ? [{ label: 'Package', value: selectedEl.package }] : []),
                                            ...(selectedEl.file ? [{ label: 'Source file', value: selectedEl.file }] : []),
                                            ...Object.entries(selectedEl.attributes ?? {})
                                                .filter(([k, v]) => v !== undefined && v !== null && String(v).trim() !== '' && k !== 'text' && k !== 'providedId')
                                                .map(([k, v]) => ({
                                                    label: k.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase()),
                                                    value: typeof v === 'string' ? v.replace(/^.*::/, '') : JSON.stringify(v),
                                                })),
                                        ];

                                        const totalRelCount = parents.length + children.length + sat.length + ver.length
                                            + [...extraRelGroups.values()].reduce((s, l) => s + l.length, 0);

                                        const registries = getRegistries(model);
                                        type RelRow = { key: string; item: MemoElement; relationLabel: string };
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
                                        const relSections: FoldingSection[] = [...byType.values()]
                                            .sort((a, b) => a.label.localeCompare(b.label))
                                            .map(group => ({
                                                id: group.label,
                                                label: group.label,
                                                count: group.rows.length,
                                                content: (
                                                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                                                        <thead>
                                                            <tr style={{ borderBottom: `1px solid ${COLOR.borderLight}`, background: '#FAFBFD' }}>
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
                                                                        <button type="button" className="uc-link" onClick={() => openProfile(row.item)}>
                                                                            {row.item.name}
                                                                        </button>
                                                                    </td>
                                                                    <td style={{ padding: '5px 10px' }}>
                                                                        <span style={{
                                                                            display: 'inline-block', fontSize: 11, fontWeight: 600,
                                                                            color: '#1D4ED8', background: '#EFF6FF', borderRadius: 999,
                                                                            padding: '2px 8px', whiteSpace: 'nowrap',
                                                                        }}>
                                                                            {row.relationLabel}
                                                                        </span>
                                                                    </td>
                                                                </tr>
                                                            ))}
                                                        </tbody>
                                                    </table>
                                                ),
                                            }));

                                        return (
                                            <>
                                                <header>
                                                    <div>
                                                        <span className="uc-badge" style={{ background: `color-mix(in srgb, ${elementColor(selectedEl, model)} 14%, transparent)`, color: COLOR.primary }}>
                                                            {BUCKET_LABELS[bucket]} · {ontologyLabel(model.registries, selectedEl.kind)}
                                                        </span>
                                                        <h2>{selectedEl.name}</h2>
                                                        {selectedEl.shortId && <p>{selectedEl.shortId}</p>}
                                                    </div>
                                                    <div className="uc-inspector-actions">
                                                        <button type="button" className="ui-pill" onClick={() => openProfile(selectedEl)}>
                                                            Open profile
                                                        </button>
                                                    </div>
                                                </header>

                                                <Segmented
                                                    label="Requirement profile tabs"
                                                    wrap
                                                    options={[
                                                        { value: 'description' as DetailTab, label: 'Description' },
                                                        { value: 'properties' as DetailTab, label: `Properties (${properties.length})` },
                                                        { value: 'relations' as DetailTab, label: `Relations (${totalRelCount})` },
                                                    ]}
                                                    value={detailTab}
                                                    onChange={setDetailTab}
                                                />

                                                <div className="uc-inspector-body">
                                                    {detailTab === 'description' && (
                                                        <div className="mw-description">
                                                            {short && <section aria-label="Short description"><h3>Short description</h3><p>{short}</p></section>}
                                                            <section aria-label="Statement">
                                                                <h3>Statement</h3>
                                                                {body ? <p style={{ whiteSpace: 'pre-line' }}>{body}</p> : <p className="mw-none">No statement text yet.</p>}
                                                            </section>
                                                            <section aria-label="Rationale">
                                                                <h3>Rationale</h3>
                                                                {rationale ? <p style={{ whiteSpace: 'pre-line' }}>{rationale}</p> : <p className="mw-none">No rationale recorded.</p>}
                                                            </section>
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

                                                    {detailTab === 'properties' && <PropertyGrid properties={properties} />}

                                                    {detailTab === 'relations' && (
                                                        <div style={{ display: 'grid', gap: 8 }}>
                                                            {ver.length === 0 && (
                                                                <div style={{ fontSize: 12, color: '#B42318', background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 8, padding: '6px 10px', fontWeight: 500 }}>
                                                                    No verification test linked yet.
                                                                </div>
                                                            )}
                                                            <FoldingSections sections={relSections} empty="No relationships yet." />
                                                        </div>
                                                    )}
                                                </div>
                                            </>
                                        );
                                    })() : (
                                        <p className="uc-empty">Select a requirement on the left.</p>
                                    )}
                                </aside>
                            </div>
                        ) : layout === 'table' ? (
                            <ModelSheetTable
                                label="Requirements sheet"
                                elements={shown}
                                columns={sheetColumns}
                                selectedId={selectedEl?.id}
                                onOpen={openProfile}
                                onOpenLinked={openProfile}
                                exportName="requirements"
                                empty="No requirements match the current filters."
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
                                rootLabel={scope.system ? `${scope.system.name} requirements` : 'Requirements'}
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
