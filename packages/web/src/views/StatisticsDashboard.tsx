import { useMemo } from 'react';
import { useModelStore } from '../store/model-store';
import { useScopedModel, useScopedValidation } from '../store/scoped-model';
import type { MemoModelDTO, MemoElement, CompletenessReport } from '@engine/browser';
import { ontologyLabel } from '../lib/ontology-labels';
import { PageEmpty, PageFrame, PageSection } from '../components/ui/PageFrame';
import { Bar, Bars } from '../components/ui/Cards';
import { STAT_COLOR, statTone } from '../styles/tokens';
import { SystemArtwork } from './SystemArtwork';
import './home-dashboard.css';
import './review-dashboard.css';
import * as elementColors from '../lib/element-colors';

// ─── Statistics Computation ─────────────────────────────────────────────────

interface LayerStats {
    layer: string;
    label: string;
    color: string;
    count: number;
    kinds: Map<string, number>;
}

interface RelStats {
    type: string;
    count: number;
}

interface ModelStats {
    totalElements: number;
    totalRelationships: number;
    totalDiagrams: number;
    layers: LayerStats[];
    topKinds: { kind: string; count: number; layer: string }[];
    relTypes: RelStats[];
    avgRelsPerElement: number;
    orphanCount: number;
    coverage: { layer: string; label: string; color: string; percent: number }[];
    density: number;
}

/** The layers the ontology defines, in its order, with their labels: from the completeness report the server computes. */
function ontologyLayers(completeness: CompletenessReport | null | undefined): { id: string; label: string }[] {
    return (completeness?.layers ?? []).map(layer => ({ id: layer.layerId, label: layer.layerLabel }));
}

function computeStats(model: MemoModelDTO, defined: readonly { id: string; label: string }[]): ModelStats {
    const elements = Object.values(model.elements);
    const totalElements = elements.length;
    const totalRelationships = model.relationships.length;
    const totalDiagrams = model.diagrams?.length ?? 0;

    // Layer stats
    const layerMap = new Map<string, { count: number; kinds: Map<string, number> }>();
    for (const el of elements) {
        const entry = layerMap.get(el.layer) || { count: 0, kinds: new Map() };
        entry.count++;
        entry.kinds.set(el.kind, (entry.kinds.get(el.kind) || 0) + 1);
        layerMap.set(el.layer, entry);
    }

    // In the ontology's order; a layer it does not define comes last, under its own id.
    const definedIds = defined.map(layer => layer.id);
    const order = [...definedIds.filter(id => layerMap.has(id)), ...[...layerMap.keys()].filter(id => !definedIds.includes(id))];
    const layers: LayerStats[] = order.map(l => {
        const known = defined.find(layer => layer.id === l);
        return {
            layer: l,
            label: known?.label ?? l,
            color: elementColors.layerColor(l),
            count: layerMap.get(l)!.count,
            kinds: layerMap.get(l)!.kinds,
        };
    });

    // Top kinds
    const kindCounts = new Map<string, { count: number; layer: string }>();
    for (const el of elements) {
        const entry = kindCounts.get(el.kind) || { count: 0, layer: el.layer };
        entry.count++;
        kindCounts.set(el.kind, entry);
    }
    const topKinds = [...kindCounts.entries()]
        .map(([kind, { count, layer }]) => ({ kind, count, layer }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 15);

    // Relationship types
    const relTypeCounts = new Map<string, number>();
    for (const rel of model.relationships) {
        relTypeCounts.set(rel.type, (relTypeCounts.get(rel.type) || 0) + 1);
    }
    const relTypes = [...relTypeCounts.entries()]
        .map(([type, count]) => ({ type, count }))
        .sort((a, b) => b.count - a.count);

    // Orphans (elements with no relationships)
    const connected = new Set<string>();
    for (const rel of model.relationships) {
        connected.add(rel.sourceId);
        connected.add(rel.targetId);
    }
    const orphanCount = elements.filter(e => !connected.has(e.id)).length;

    // Coverage: percentage of elements per layer
    const coverage = layers.map(l => ({
        layer: l.layer,
        label: l.label,
        color: l.color,
        percent: Math.round((l.count / totalElements) * 100),
    }));

    // Density: relationships / elements
    const density = totalElements > 0 ? totalRelationships / totalElements : 0;
    const avgRelsPerElement = totalElements > 0 ? totalRelationships / totalElements : 0;

    return {
        totalElements, totalRelationships, totalDiagrams,
        layers, topKinds, relTypes,
        avgRelsPerElement: Math.round(avgRelsPerElement * 10) / 10,
        orphanCount, coverage, density: Math.round(density * 100) / 100,
    };
}

// ─── Dashboard Component ────────────────────────────────────────────────────

export function StatisticsDashboard() {
    const model = useScopedModel();
    const validation = useScopedValidation();
    const completeness = useModelStore(s => s.completeness);

    const defined = useMemo(() => ontologyLayers(completeness), [completeness]);
    const stats = useMemo(() => model ? computeStats(model, defined) : null, [model, defined]);

    if (!stats) return <PageFrame title="Statistics"><PageEmpty title="The model is not loaded yet" /></PageFrame>;

    const violationCount = validation?.violations?.length ?? 0;
    const registries = model?.registries;
    const widestLayer = Math.max(1, ...stats.layers.map(l => l.count));
    const widestKind = Math.max(1, ...stats.topKinds.map(k => k.count));
    const widestRel = Math.max(1, ...stats.relTypes.map(r => r.count));
    const numbers: [string, string | number, string?][] = [
        ['Elements', stats.totalElements], ['Relationships', stats.totalRelationships], ['Diagrams', stats.totalDiagrams],
        ['Violations', violationCount], ['Links per element', stats.avgRelsPerElement], ['Not linked', stats.orphanCount, 'elements'],
        ['Layers used', stats.layers.length, defined.length ? `of ${defined.length}` : undefined], ['Kinds used', stats.topKinds.length],
    ];

    return (
        <PageFrame title="Statistics" tone={3} art={<SystemArtwork compact variant={3} />}
            about="How big the model is and how it is spread: elements and links by layer and kind, and how complete each layer is.">
            <div className="hd-stats rv-numbers">{numbers.map(([label, value, note]) =>
                <div key={label} className="hd-stat"><span className="hd-stat-label">{label}</span><span className="hd-stat-value">{value}</span>{note && <span className="hd-stat-note">{note}</span>}</div>)}
            </div>
            <div className="rv-two">
                <PageSection title="By layer">
                    <Bars title="Elements">{stats.layers.map(l =>
                        <Bar key={l.layer} label={l.label} count={l.count} share={l.count / widestLayer} color={l.color} />)}</Bars>
                </PageSection>
                <PageSection title="Complete by layer" note="Elements with no rule finding">
                    {completeness?.layers.some(layer => layer.totalElements > 0)
                        ? <Bars title="Complete" unit="%">{completeness.layers.filter(layer => layer.totalElements > 0).map(layer =>
                            <Bar key={layer.layerId} label={layer.layerLabel} count={Math.round(layer.percentage)} share={layer.percentage / 100}
                                color={STAT_COLOR[statTone(layer.percentage)]} />)}</Bars>
                        : <PageEmpty title="Not counted yet" text="Completeness is counted when the model has been checked." />}
                </PageSection>
                <PageSection title="Kinds" note="The fifteen most used">
                    <Bars title="Elements">{stats.topKinds.map(k =>
                        <Bar key={k.kind} label={ontologyLabel(registries, k.kind)} count={k.count} share={k.count / widestKind} color={elementColors.kindColor(k.kind)} />)}</Bars>
                </PageSection>
                <PageSection title="Links">
                    {stats.relTypes.length
                        ? <Bars title="Relationships">{stats.relTypes.map(r =>
                            <Bar key={r.type} label={ontologyLabel(registries, r.type)} count={r.count} share={r.count / widestRel} color={elementColors.layerColor(undefined)} />)}</Bars>
                        : <PageEmpty title="No links yet" />}
                </PageSection>
            </div>
        </PageFrame>
    );
}
