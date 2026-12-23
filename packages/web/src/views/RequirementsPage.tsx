// ─── Standalone Requirements viewer (/requirements) ──────────────────────────
//
// Dedicated Requirements page decoupled from Guided Pathways:
//   - System selector (Whole model or a specific system)
//   - Kind & coverage filters + text search
//   - Table, Tiles, and Tree (derivation / composition hierarchy) views
//   - Contextual + Add requirement / + Add need authoring
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { indexKinds, kindConformsTo, relationshipsOfType, type MemoElement } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { Table, TableLink, TileList, ViewSwitch, type TileItem } from '../components/TileViews';
import { SearchField } from '../components/ui/Controls';
import { SystemSelect } from '../components/ui/SystemSelect';
import { DecompositionTree, type DecompositionNode } from '../components/ui/DecompositionTree';
import { GLYPHS } from '../components/ui/Cards';
import { PageEmpty, PageFrame, PageSection } from '../components/ui/PageFrame';
import { NewElementForm } from './NewElementForm';
import { ontologyLabel } from '../lib/ontology-labels';
import { elementUrl } from '../router';
import { COLOR, FONT } from '../styles/tokens';

type ReqLayout = 'table' | 'tiles' | 'diagram';
type GapFilter = 'all' | 'unverified' | 'unsatisfied';
type ReqBucket = 'all' | 'user-needs' | 'system' | 'software' | 'hardware' | 'ifu' | 'other';

const REQ_ROOT_KINDS = ['Requirement', 'Need', 'NotificationSpec', 'SystemConstant'] as const;

function reqBucketOf(el: MemoElement, registry: ReturnType<typeof indexKinds>): Exclude<ReqBucket, 'all'> {
    if (kindConformsTo(el.kind, 'Need', registry) || kindConformsTo(el.kind, 'MemoNeed', registry)) return 'user-needs';
    const rawType = String(el.attributes?.requirementType ?? '').split('::').pop()?.toLowerCase();
    if (rawType === 'system') return 'system';
    if (rawType === 'software') return 'software';
    if (rawType === 'hardware') return 'hardware';
    if (rawType === 'ifu') return 'ifu';
    const k = el.kind.toLowerCase();
    if (k.includes('software') || k.includes('soup')) return 'software';
    if (k.includes('hardware')) return 'hardware';
    if (k.includes('system') && !k.includes('constant')) return 'system';
    return 'other';
}

const BUCKET_LABELS: Record<ReqBucket, string> = {
    all: 'All',
    'user-needs': 'User needs',
    system: 'System',
    software: 'Software',
    hardware: 'Hardware',
    ifu: 'IFU',
    other: 'Other',
};

function firstLine(text?: string): string {
    if (!text) return '';
    const line = text.trim().split(/\r?\n/)[0]?.trim() ?? '';
    return line.length > 140 ? `${line.slice(0, 137)}…` : line;
}

export function RequirementsPage() {
    const model = useModelStore(s => s.model);
    const connected = useModelStore(s => s.connected);
    const pinned = useModelStore(s => s.pinned);
    const headerWorkspace = useModelStore(s => s.workspace);
    const navigate = useNavigate();

    const [selectedSystem, setSelectedSystem] = useState<string>('');
    const [bucketFilter, setBucketFilter] = useState<ReqBucket>('all');
    const [kindFilter, setKindFilter] = useState<string>('all');
    const [gapFilter, setGapFilter] = useState<GapFilter>('all');
    const [search, setSearch] = useState('');
    const [layout, setLayout] = useState<ReqLayout>('table');
    const [addingKind, setAddingKind] = useState<string | null>(null);

    const writable = connected && !pinned;

    const realSystems = useMemo(() => {
        const ws = model?.workspaceMembership?.workspaces ?? [];
        return ws
            .filter(w => w.scope !== 'virtual' && Boolean(model?.elements[w.root]))
            .sort((x, y) => Number(y.scope === 'sos') - Number(x.scope === 'sos') || x.name.localeCompare(y.name, undefined, { numeric: true }));
    }, [model]);

    const activeSystemId = selectedSystem || (headerWorkspace && realSystems.some(w => w.root === headerWorkspace) ? headerWorkspace : '');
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
        const reqs = Object.values(model.elements)
            .filter(el => {
                if (el.isDefinition) return false;
                const isReq = REQ_ROOT_KINDS.some(base => kindConformsTo(el.kind, base, registry));
                if (!isReq) return false;
                if (!activeSystemId) return true;
                const holders = membership[el.id] ?? [];
                return holders.includes(activeSystemId);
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
        for (const rel of [...relationshipsOfType(model, 'derivedFrom'), ...relationshipsOfType(model, 'refines')]) {
            const child = byId.get(rel.sourceId);
            const parent = byId.get(rel.targetId);
            if (child && parent && child.id !== parent.id) {
                addTo(par, child.id, parent);
                addTo(kids, parent.id, child);
            }
        }
        for (const rel of relationshipsOfType(model, 'composes')) {
            const parent = byId.get(rel.sourceId);
            const child = byId.get(rel.targetId);
            if (child && parent && child.id !== parent.id) {
                addTo(par, child.id, parent);
                addTo(kids, parent.id, child);
            }
        }

        return { allReqs: reqs, bucketById: buckets, verifiedBy: ver, satisfiedBy: sat, derivedFrom: par, derivedChildren: kids };
    }, [model, activeSystemId]);

    const bucketCounts = useMemo(() => {
        const counts: Record<Exclude<ReqBucket, 'all'>, number> = { 'user-needs': 0, system: 0, software: 0, hardware: 0, ifu: 0, other: 0 };
        for (const r of allReqs) counts[bucketById.get(r.id) ?? 'other']++;
        return counts;
    }, [allReqs, bucketById]);

    const kindCounts = useMemo(() => {
        const counts = new Map<string, number>();
        for (const r of allReqs) {
            if (bucketFilter !== 'all' && bucketById.get(r.id) !== bucketFilter) continue;
            counts.set(r.kind, (counts.get(r.kind) ?? 0) + 1);
        }
        return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    }, [allReqs, bucketFilter, bucketById]);

    const term = search.trim().toLowerCase();
    const shown = useMemo(() => allReqs.filter(el => {
        if (bucketFilter !== 'all' && bucketById.get(el.id) !== bucketFilter) return false;
        if (kindFilter !== 'all' && el.kind !== kindFilter) return false;
        if (gapFilter === 'unverified' && (verifiedBy.get(el.id)?.length ?? 0) > 0) return false;
        if (gapFilter === 'unsatisfied' && (satisfiedBy.get(el.id)?.length ?? 0) > 0) return false;
        if (!term) return true;
        return [el.shortId, el.name, el.kind, el.doc, el.attributes?.text]
            .some(v => v && String(v).toLowerCase().includes(term));
    }), [allReqs, bucketFilter, bucketById, kindFilter, gapFilter, term, verifiedBy, satisfiedBy]);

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

    const unverifiedCount = allReqs.filter(r => !(verifiedBy.get(r.id)?.length)).length;
    const unsatisfiedCount = allReqs.filter(r => !(satisfiedBy.get(r.id)?.length)).length;

    return (
        <div data-testid="requirements-page" style={{ display: 'contents' }}>
            <PageFrame
                wide
                title="Requirements"
                tone={3}
                about="Needs, system requirements, and design specifications across the model, with their derivation tree, satisfaction, and verification coverage."
                tools={
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: '100%' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                                {realSystems.length > 0 && (
                                    <SystemSelect
                                        tree
                                        label="System"
                                        leading={[{ value: '', label: 'Whole model' }]}
                                        choices={realSystems.map(w => ({ key: w.root, value: w.root, label: w.name, depth: w.scope === 'sos' ? 0 : 1 }))}
                                        value={activeSystemId}
                                        onChange={setSelectedSystem}
                                    />
                                )}
                                <SearchField value={search} onChange={setSearch} placeholder="Find requirement by ID, name, or text…" />
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                                <ViewSwitch
                                    views={['table', 'tiles', 'diagram'] as const}
                                    labels={{ table: 'Table', tiles: 'Tiles', diagram: 'Tree' }}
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

                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }} role="tablist" aria-label="Requirement level">
                            {(['all', 'user-needs', 'system', 'software', 'hardware', ...(bucketCounts.ifu > 0 ? ['ifu'] as const : []), ...(bucketCounts.other > 0 ? ['other'] as const : [])] as const).map(bucket => {
                                const count = bucket === 'all' ? allReqs.length : bucketCounts[bucket];
                                const active = bucketFilter === bucket;
                                return (
                                    <button
                                        key={bucket}
                                        type="button"
                                        role="tab"
                                        aria-selected={active}
                                        className="op-pill"
                                        aria-pressed={active}
                                        onClick={() => { setBucketFilter(bucket); setKindFilter('all'); }}
                                    >
                                        {BUCKET_LABELS[bucket]} <small>{count}</small>
                                    </button>
                                );
                            })}
                            <span style={{ width: 1, height: 18, background: COLOR.border, margin: '0 4px' }} aria-hidden="true" />
                            <button type="button" className="op-pill" aria-pressed={gapFilter === 'unverified'} onClick={() => setGapFilter(gapFilter === 'unverified' ? 'all' : 'unverified')}>
                                No test <small>{unverifiedCount}</small>
                            </button>
                            <button type="button" className="op-pill" aria-pressed={gapFilter === 'unsatisfied'} onClick={() => setGapFilter(gapFilter === 'unsatisfied' ? 'all' : 'unsatisfied')}>
                                Not allocated <small>{unsatisfiedCount}</small>
                            </button>
                        </div>
                        {kindCounts.length > 1 && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                <span style={{ fontSize: FONT.xs, color: COLOR.muted }}>Kind:</span>
                                <button type="button" className="op-pill" aria-pressed={kindFilter === 'all'} onClick={() => setKindFilter('all')}>
                                    All
                                </button>
                                {kindCounts.map(([kind, count]) => (
                                    <button key={kind} type="button" className="op-pill" aria-pressed={kindFilter === kind} onClick={() => setKindFilter(kind)}>
                                        {ontologyLabel(model.registries, kind)} <small>{count}</small>
                                    </button>
                                ))}
                            </div>
                        )}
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
                        title={bucketFilter === 'all' ? (kindFilter === 'all' ? 'Requirements' : ontologyLabel(model.registries, kindFilter)) : BUCKET_LABELS[bucketFilter]}
                        note={shown.length === allReqs.length ? String(allReqs.length) : `${shown.length} of ${allReqs.length}`}
                    >
                        {layout === 'table' ? (
                            <Table
                                columns={['ID', 'Requirement', 'Level', 'Derived from', 'Satisfied by', 'Verified by']}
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
                                columns={['ID', 'Requirement', 'Kind']}
                                glyph={GLYPHS.page}
                                items={shown.map((el): TileItem => {
                                    const verCount = verifiedBy.get(el.id)?.length ?? 0;
                                    const satCount = satisfiedBy.get(el.id)?.length ?? 0;
                                    return {
                                        id: el.id,
                                        title: el.shortId ? `${el.shortId} · ${el.name}` : el.name,
                                        meta: [
                                            ontologyLabel(model.registries, el.kind),
                                            verCount ? `${verCount} test${verCount === 1 ? '' : 's'}` : 'No test',
                                            satCount ? `${satCount} design` : undefined,
                                        ].filter(Boolean).join(' · '),
                                        glyph: GLYPHS.page,
                                        cells: [el.shortId ?? '—', el.name, ontologyLabel(model.registries, el.kind)],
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
