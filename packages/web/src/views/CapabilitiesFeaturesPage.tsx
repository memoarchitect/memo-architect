// ─── Dedicated Capabilities & Features viewers (separate pages) ──────────────
//
// Capabilities (/capabilities): OperationalCapability hierarchy, tiles, table,
// and realizing-system links (#RealizesCapability). Clicking a capability opens
// its element profile page (not the System/Parts explorer).
//
// Features (/features): ProductFeature hierarchy, tiles, table, and realizing-
// system links (#RealizesFeature). Clicking a feature opens its FeaturePage.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { indexKinds, kindConformsTo, relationshipsOfType, type MemoElement, type MemoModelDTO } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { requestRelationshipCreate, requestRelationshipDelete } from '../store/ws-client';
import { DecompositionTree, type DecompositionNode } from '../components/ui/DecompositionTree';
import { GLYPHS } from '../components/ui/Cards';
import { PageEmpty, PageFrame, PageSection } from '../components/ui/PageFrame';
import { Table, TableLink, TileList, ViewSwitch, type TileItem } from '../components/TileViews';
import { SystemSelect } from '../components/ui/SystemSelect';
import { ontologyLabel } from '../lib/ontology-labels';
import { elementUrl } from '../router';
import { COLOR, FONT } from '../styles/tokens';

type Mode = 'capabilities' | 'features';
type Layout = 'diagram' | 'tiles' | 'table';

const LAYOUTS: readonly Layout[] = ['tiles', 'table', 'diagram'];
const LAYOUT_LABELS: Record<Layout, string> = { tiles: 'Tiles', table: 'Table', diagram: 'Tree' };

function summarize(el: MemoElement): string | undefined {
    const raw = (el.attributes?.valueProposition ?? el.doc ?? '').toString().trim();
    if (!raw) return undefined;
    const first = raw.split(/\r?\n/)[0].trim();
    return first.length > 110 ? `${first.slice(0, 107)}…` : first;
}

function buildTree(model: MemoModelDTO, items: readonly MemoElement[], relType: string): DecompositionNode[] {
    const byId = new Map(items.map(el => [el.id, el]));
    const childrenOf = new Map<string, MemoElement[]>();
    const hasParent = new Set<string>();

    for (const rel of relationshipsOfType(model, 'composes')) {
        const parent = byId.get(rel.sourceId);
        const child = byId.get(rel.targetId);
        if (parent && child && parent.id !== child.id) {
            (childrenOf.get(parent.id) ?? childrenOf.set(parent.id, []).get(parent.id)!).push(child);
            hasParent.add(child.id);
        }
    }

    const linkCounts = new Map<string, number>();
    for (const rel of relationshipsOfType(model, relType)) {
        if (byId.has(rel.sourceId)) linkCounts.set(rel.sourceId, (linkCounts.get(rel.sourceId) ?? 0) + 1);
        if (byId.has(rel.targetId)) linkCounts.set(rel.targetId, (linkCounts.get(rel.targetId) ?? 0) + 1);
    }

    const toNode = (el: MemoElement, seen: Set<string>): DecompositionNode => {
        const nextSeen = new Set([...seen, el.id]);
        const kids = (childrenOf.get(el.id) ?? [])
            .filter(child => !nextSeen.has(child.id))
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        const links = linkCounts.get(el.id) ?? 0;
        const meta = [ontologyLabel(model.registries, el.kind)];
        if (links > 0) meta.push(`${links} ${links === 1 ? 'link' : 'links'}`);
        return {
            id: el.id,
            label: el.name,
            meta,
            children: kids.map(child => toNode(child, nextSeen)),
        };
    };

    return items
        .filter(el => !hasParent.has(el.id))
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
        .map(el => toNode(el, new Set()));
}

function DomainCatalogPage({ mode }: { mode: Mode }) {
    const model = useModelStore(s => s.model);
    const connected = useModelStore(s => s.connected);
    const pinned = useModelStore(s => s.pinned);
    const setActiveMode = useModelStore(s => s.setActiveMode);
    const setActiveView = useModelStore(s => s.setActiveView);
    const navigate = useNavigate();

    const [layout, setLayout] = useState<Layout>('diagram');
    const [query, setQuery] = useState('');
    const [busyId, setBusyId] = useState<string | null>(null);
    const [linkError, setLinkError] = useState<string | null>(null);
    const writable = connected && !pinned;

    const isCaps = mode === 'capabilities';
    const baseKind = isCaps ? 'OperationalCapability' : 'ProductFeature';
    const relType: 'realizesCapability' | 'realizesFeature' = isCaps ? 'realizesCapability' : 'realizesFeature';
    const title = isCaps ? 'Capabilities' : 'Features';
    const about = isCaps
        ? 'Operational capabilities across the model, their hierarchy, and the systems that realize them.'
        : 'Product features across the model, their hierarchy, value proposition, and the systems that realize them.';

    const { items, systems, realizers } = useMemo(() => {
        if (!model) {
            return {
                items: [] as MemoElement[],
                systems: [] as { id: string; name: string; isSos: boolean }[],
                realizers: new Map<string, { relId: string; sourceId: string; sourceName: string }[]>(),
            };
        }
        const registry = indexKinds(model.registries?.kinds ?? []);
        const all = Object.values(model.elements).filter(el => !el.isDefinition);
        const q = query.trim().toLowerCase();
        const matches = (el: MemoElement) => !q || el.name.toLowerCase().includes(q) || (el.doc ?? '').toLowerCase().includes(q);
        const filtered = all
            .filter(el => kindConformsTo(el.kind, baseKind, registry) && matches(el))
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        const sysList = (model.workspaceMembership?.workspaces ?? [])
            .filter(w => w.scope !== 'virtual' && Boolean(model.elements[w.root]))
            .map(w => ({ id: w.root, name: w.name, isSos: w.scope === 'sos' }))
            .sort((a, b) => Number(b.isSos) - Number(a.isSos) || a.name.localeCompare(b.name, undefined, { numeric: true }));

        const byTarget = new Map<string, { relId: string; sourceId: string; sourceName: string }[]>();
        for (const rel of relationshipsOfType(model, relType)) {
            const src = model.elements[rel.sourceId];
            if (!src) continue;
            const list = byTarget.get(rel.targetId) ?? [];
            list.push({ relId: rel.id, sourceId: rel.sourceId, sourceName: src.name });
            byTarget.set(rel.targetId, list);
        }

        return { items: filtered, systems: sysList, realizers: byTarget };
    }, [model, query, baseKind, relType]);

    const tree = useMemo(() => (model ? buildTree(model, items, relType) : []), [model, items, relType]);

    const linkSystem = async (targetId: string, systemId: string) => {
        if (!systemId || !writable) return;
        setBusyId(targetId);
        setLinkError(null);
        try {
            const res = await requestRelationshipCreate({ type: relType, sourceId: systemId, targetId, direction: 'outgoing' });
            if (!res.success) setLinkError(res.error ?? 'Could not link system.');
        } catch (err) {
            setLinkError(err instanceof Error ? err.message : String(err));
        } finally {
            setBusyId(null);
        }
    };

    const unlinkSystem = async (targetId: string, relId: string) => {
        if (!writable) return;
        setBusyId(targetId);
        setLinkError(null);
        try {
            const res = await requestRelationshipDelete({ relationshipId: relId });
            if (!res.success) setLinkError(res.error ?? 'Could not remove link.');
        } catch (err) {
            setLinkError(err instanceof Error ? err.message : String(err));
        } finally {
            setBusyId(null);
        }
    };

    const renderSystemLinks = (targetId: string, links: { relId: string; sourceId: string; sourceName: string }[]) => {
        const linkedIds = new Set(links.map(l => l.sourceId));
        const available = systems.filter(s => !linkedIds.has(s.id));
        return (
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                {links.map(l => (
                    <span
                        key={l.relId}
                        style={{
                            display: 'inline-flex', alignItems: 'center', gap: 4,
                            padding: '2px 8px', borderRadius: 999,
                            background: COLOR.surfaceAlt, border: `1px solid ${COLOR.border}`,
                            fontSize: FONT.xs, color: COLOR.primary,
                        }}
                    >
                        {l.sourceName}
                        {writable && (
                            <button
                                type="button"
                                disabled={busyId === targetId}
                                aria-label={`Unlink ${l.sourceName}`}
                                onClick={() => void unlinkSystem(targetId, l.relId)}
                                style={{ border: 0, background: 'none', cursor: 'pointer', color: COLOR.muted, padding: 0, fontSize: 12 }}
                            >×</button>
                        )}
                    </span>
                ))}
                {writable && available.length > 0 && (
                    <SystemSelect
                        tree
                        label={`Link system to ${model?.elements[targetId]?.name ?? targetId}`}
                        disabled={busyId === targetId}
                        leading={[{ value: '', label: '+ Link system' }]}
                        choices={available.map(s => ({ key: s.id, value: s.id, label: s.name, depth: s.isSos ? 0 : 1 }))}
                        value=""
                        onChange={id => { if (id) void linkSystem(targetId, id); }}
                        style={{ minWidth: 132, minHeight: 28, padding: '3px 10px', fontSize: FONT.xs, borderRadius: 999 }}
                    />
                )}
            </div>
        );
    };

    const openItem = (id: string) => {
        if (isCaps) {
            const el = model?.elements[id];
            if (!el) return;
            useModelStore.getState().selectElement(id);
            setActiveMode('catalog');
            setActiveView({ type: 'element-detail', elementId: id });
            navigate(elementUrl(el));
        } else {
            setActiveMode('diagram');
            setActiveView({ type: 'feature', featureId: id });
            navigate(`/features/${encodeURIComponent(id)}`);
        }
    };

    const countNote = isCaps
        ? `${items.length} operational ${items.length === 1 ? 'capability' : 'capabilities'}`
        : `${items.length} product ${items.length === 1 ? 'feature' : 'features'}`;

    return (
        <PageFrame title={title} tone={isCaps ? 1 : 2} about={about}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 16 }}>
                <span style={{ fontSize: FONT.sm, color: COLOR.muted }}>{countNote}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <input
                        type="search"
                        value={query}
                        onChange={e => setQuery(e.target.value)}
                        placeholder={isCaps ? 'Filter capabilities…' : 'Filter features…'}
                        aria-label={isCaps ? 'Filter capabilities' : 'Filter features'}
                        style={{
                            padding: '6px 10px',
                            borderRadius: 8,
                            border: `1px solid ${COLOR.border}`,
                            background: COLOR.surface,
                            color: COLOR.primary,
                            fontSize: FONT.xs,
                            minWidth: 210,
                        }}
                    />
                    <ViewSwitch views={LAYOUTS} labels={LAYOUT_LABELS} value={layout} onChange={setLayout} />
                </div>
            </div>

            {linkError && <p role="alert" style={{ fontSize: FONT.xs, color: '#B42318', margin: '0 0 12px' }}>{linkError}</p>}

            {!model ? (
                <div style={{ fontSize: FONT.sm, color: COLOR.muted }}>Loading the model…</div>
            ) : items.length === 0 ? (
                <PageEmpty
                    title={query ? `No matching ${title.toLowerCase()}` : `No ${title.toLowerCase()} yet`}
                    text={query ? 'Try a different filter.' : `Declare ${baseKind} elements in the model to see them here.`}
                />
            ) : (
                <PageSection title={title} note={countNote}>
                    {layout === 'diagram' ? (
                        <DecompositionTree fit rootLabel={title} branches={tree} onSelect={openItem} />
                    ) : layout === 'tiles' ? (
                        <TileList
                            view="tiles"
                            label={title}
                            columns={[isCaps ? 'Capability' : 'Feature', 'Realized by']}
                            glyph={GLYPHS.capability}
                            items={items.map((el): TileItem => {
                                const links = realizers.get(el.id) ?? [];
                                const summary = summarize(el);
                                const realized = links.length ? links.map(l => l.sourceName).join(', ') : undefined;
                                return {
                                    id: el.id,
                                    title: el.name,
                                    meta: [realized, summary].filter(Boolean).join(' · ') || ontologyLabel(model.registries, el.kind),
                                    glyph: GLYPHS.capability,
                                    cells: [el.name, realized ?? '—'],
                                    onOpen: () => openItem(el.id),
                                };
                            })}
                        />
                    ) : (
                        <Table
                            columns={[isCaps ? 'Capability' : 'Feature', 'Description', 'Realized by systems']}
                            rows={items.map(el => ({
                                id: el.id,
                                cells: [
                                    <TableLink key="n" onOpen={() => openItem(el.id)}>{el.name}</TableLink>,
                                    summarize(el) ?? '—',
                                    renderSystemLinks(el.id, realizers.get(el.id) ?? []),
                                ],
                            }))}
                        />
                    )}
                </PageSection>
            )}
        </PageFrame>
    );
}

export function CapabilitiesPage() {
    return <DomainCatalogPage mode="capabilities" />;
}

export function FeaturesPage() {
    return <DomainCatalogPage mode="features" />;
}

export function CapabilitiesFeaturesPage() {
    return <DomainCatalogPage mode="capabilities" />;
}
