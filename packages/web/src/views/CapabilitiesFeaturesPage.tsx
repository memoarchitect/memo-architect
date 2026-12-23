// ─── Dedicated Features & Capabilities viewer ────────────────────────────────
//
// Shows every OperationalCapability and ProductFeature in the model, with a
// collapsible decomposition tree and a clean list view. Clicking a feature
// opens its FeaturePage (value, target users, curated views); clicking a
// capability opens its element view.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { indexKinds, kindConformsTo, relationshipsOfType, type MemoElement, type MemoModelDTO } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { requestRelationshipCreate, requestRelationshipDelete } from '../store/ws-client';
import { DecompositionTree, type DecompositionNode } from '../components/ui/DecompositionTree';
import { GLYPHS, ListRow } from '../components/ui/Cards';
import { PageEmpty, PageFrame, PageSection } from '../components/ui/PageFrame';
import { ViewSwitch } from '../components/TileViews';
import { ontologyLabel } from '../lib/ontology-labels';
import { COLOR, FONT } from '../styles/tokens';

type Scope = 'all' | 'capabilities' | 'features';
type Layout = 'diagram' | 'tiles';

const LAYOUTS: readonly Layout[] = ['diagram', 'tiles'];
const LAYOUT_LABELS: Record<Layout, string> = { diagram: 'Tree', tiles: 'List' };

const SCOPES: { id: Scope; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'capabilities', label: 'Capabilities' },
    { id: 'features', label: 'Features' },
];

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

export function CapabilitiesFeaturesPage() {
    const model = useModelStore(s => s.model);
    const connected = useModelStore(s => s.connected);
    const pinned = useModelStore(s => s.pinned);
    const setActiveMode = useModelStore(s => s.setActiveMode);
    const setActiveView = useModelStore(s => s.setActiveView);
    const navigate = useNavigate();

    const [scope, setScope] = useState<Scope>('all');
    const [layout, setLayout] = useState<Layout>('diagram');
    const [query, setQuery] = useState('');
    const [busyId, setBusyId] = useState<string | null>(null);
    const [linkError, setLinkError] = useState<string | null>(null);
    const writable = connected && !pinned;

    const { capabilities, features, systems, capRealizers, featRealizers } = useMemo(() => {
        if (!model) {
            return {
                capabilities: [] as MemoElement[],
                features: [] as MemoElement[],
                systems: [] as { id: string; name: string }[],
                capRealizers: new Map<string, { relId: string; sourceId: string; sourceName: string }[]>(),
                featRealizers: new Map<string, { relId: string; sourceId: string; sourceName: string }[]>(),
            };
        }
        const registry = indexKinds(model.registries?.kinds ?? []);
        const all = Object.values(model.elements).filter(el => !el.isDefinition);
        const q = query.trim().toLowerCase();
        const matches = (el: MemoElement) => !q || el.name.toLowerCase().includes(q) || (el.doc ?? '').toLowerCase().includes(q);
        const caps = all
            .filter(el => kindConformsTo(el.kind, 'OperationalCapability', registry) && matches(el))
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        const feats = all
            .filter(el => kindConformsTo(el.kind, 'ProductFeature', registry) && matches(el))
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        const sysList = (model.workspaceMembership?.workspaces ?? [])
            .filter(w => w.scope !== 'virtual' && Boolean(model.elements[w.root]))
            .map(w => ({ id: w.root, name: w.name }))
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

        const collectRealizers = (relType: string) => {
            const byTarget = new Map<string, { relId: string; sourceId: string; sourceName: string }[]>();
            for (const rel of relationshipsOfType(model, relType)) {
                const src = model.elements[rel.sourceId];
                if (!src) continue;
                const list = byTarget.get(rel.targetId) ?? [];
                list.push({ relId: rel.id, sourceId: rel.sourceId, sourceName: src.name });
                byTarget.set(rel.targetId, list);
            }
            return byTarget;
        };

        return {
            capabilities: caps,
            features: feats,
            systems: sysList,
            capRealizers: collectRealizers('realizesCapability'),
            featRealizers: collectRealizers('realizesFeature'),
        };
    }, [model, query]);

    const capTree = useMemo(() => (model ? buildTree(model, capabilities, 'realizesCapability') : []), [model, capabilities]);
    const featTree = useMemo(() => (model ? buildTree(model, features, 'realizesFeature') : []), [model, features]);

    const linkSystem = async (targetId: string, systemId: string, relType: 'realizesCapability' | 'realizesFeature') => {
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

    const renderSystemLinks = (targetId: string, relType: 'realizesCapability' | 'realizesFeature', links: { relId: string; sourceId: string; sourceName: string }[]) => {
        const linkedIds = new Set(links.map(l => l.sourceId));
        const available = systems.filter(s => !linkedIds.has(s.id));
        return (
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 6 }}>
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
                    <select
                        aria-label={`Link system to ${model?.elements[targetId]?.name ?? targetId}`}
                        disabled={busyId === targetId}
                        value=""
                        onChange={e => { if (e.target.value) void linkSystem(targetId, e.target.value, relType); }}
                        style={{
                            padding: '2px 6px', borderRadius: 6, border: `1px solid ${COLOR.border}`,
                            background: COLOR.surface, color: COLOR.secondary, fontSize: FONT.xs,
                        }}
                    >
                        <option value="">+ Link system…</option>
                        {available.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                )}
            </div>
        );
    };

    const openCapability = (id: string) => {
        setActiveMode('diagram');
        setActiveView({ type: 'explore', nodeId: id });
        navigate(`/explore?node=${encodeURIComponent(id)}`);
    };

    const openFeature = (id: string) => {
        setActiveMode('diagram');
        setActiveView({ type: 'feature', featureId: id });
        navigate(`/features/${encodeURIComponent(id)}`);
    };

    const showCaps = scope === 'all' || scope === 'capabilities';
    const showFeats = scope === 'all' || scope === 'features';

    return (
        <PageFrame
            title="Features & Capabilities"
            tone={1}
            about="Explore operational capabilities and product features across the model, their hierarchy, and what realizes them."
        >
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 16 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }} role="tablist" aria-label="Filter scope">
                    {SCOPES.map(tab => {
                        const active = scope === tab.id;
                        const count = tab.id === 'capabilities' ? capabilities.length : tab.id === 'features' ? features.length : capabilities.length + features.length;
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                role="tab"
                                aria-selected={active}
                                onClick={() => setScope(tab.id)}
                                style={{
                                    padding: '6px 12px',
                                    borderRadius: 999,
                                    border: `1px solid ${active ? COLOR.accent : COLOR.border}`,
                                    background: active ? COLOR.accent : COLOR.surface,
                                    color: active ? '#fff' : COLOR.primary,
                                    fontSize: FONT.xs,
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                }}
                            >
                                {tab.label} ({count})
                            </button>
                        );
                    })}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <input
                        type="search"
                        value={query}
                        onChange={e => setQuery(e.target.value)}
                        placeholder="Filter capabilities & features…"
                        aria-label="Filter capabilities and features"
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
            ) : capabilities.length === 0 && features.length === 0 ? (
                <PageEmpty
                    title={query ? 'No matching capabilities or features' : 'No capabilities or features yet'}
                    text={query ? 'Try a different filter.' : 'Declare OperationalCapability or ProductFeature elements in the model to see them here.'}
                />
            ) : (
                <div style={{ display: 'grid', gap: 20 }}>
                    {showCaps && (
                        <PageSection title="Capabilities" note={`${capabilities.length} operational ${capabilities.length === 1 ? 'capability' : 'capabilities'}`}>
                            {capabilities.length === 0 ? (
                                <p style={{ fontSize: FONT.sm, color: COLOR.muted, margin: 0 }}>No capabilities match.</p>
                            ) : layout === 'diagram' ? (
                                <DecompositionTree fit rootLabel="Capabilities" branches={capTree} onSelect={openCapability} />
                            ) : (
                                <div className="pf-grid">
                                    {capabilities.map(cap => (
                                        <div key={cap.id}>
                                            <ListRow
                                                icon={GLYPHS.capability}
                                                title={cap.name}
                                                caption={summarize(cap) ?? ontologyLabel(model.registries, cap.kind)}
                                                onOpen={() => openCapability(cap.id)}
                                            />
                                            {renderSystemLinks(cap.id, 'realizesCapability', capRealizers.get(cap.id) ?? [])}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </PageSection>
                    )}

                    {showFeats && (
                        <PageSection title="Features" note={`${features.length} product ${features.length === 1 ? 'feature' : 'features'}`}>
                            {features.length === 0 ? (
                                <p style={{ fontSize: FONT.sm, color: COLOR.muted, margin: 0 }}>No features match.</p>
                            ) : layout === 'diagram' ? (
                                <DecompositionTree fit rootLabel="Features" branches={featTree} onSelect={openFeature} />
                            ) : (
                                <div className="pf-grid">
                                    {features.map(feat => (
                                        <div key={feat.id}>
                                            <ListRow
                                                icon={GLYPHS.capability}
                                                title={feat.name}
                                                caption={summarize(feat) ?? ontologyLabel(model.registries, feat.kind)}
                                                onOpen={() => openFeature(feat.id)}
                                            />
                                            {renderSystemLinks(feat.id, 'realizesFeature', featRealizers.get(feat.id) ?? [])}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </PageSection>
                    )}
                </div>
            )}
        </PageFrame>
    );
}
