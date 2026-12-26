// ─── Model-Bound Dashboard Widgets (`memo-widget`) ───────────────────────────
//
// Parses fenced ```memo-widget``` blocks and renders them through MEMO's
// Layer 1/2 widgets (`ModelSheetTable`, `ModelExplorerList`, `ElementInspector`,
// `KpiStrip`, `Bars`, `Donut`, `ModelMatrixWidget`, `ModelDrillDownCanvas`) as
// well as declarative YAML presentation presets and `registerPresentation`
// plugins.
//
// Wire into `DashboardPage` or `DhfWorkbench` via `modelWidgetRegistry(model, systemId)`.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState, type ReactNode } from 'react';
import type { MemoElement, MemoModelDTO } from '@engine/browser';
import type { WidgetRegistry } from '../components/memo-markdown/MemoMarkdownView';
import { KpiStrip, type Kpi, type SheetSort } from '../components/ui-core';
import { Bar, Bars } from '../components/ui/Cards';
import { Donut } from '../components/ui/Donut';
import {
    ElementInspector,
    ModelDrillDownCanvas,
    ModelExplorerList,
    ModelMatrixWidget,
    ModelSheetTable,
    type ModelColumn,
} from '../components/widgets';
import { ontologyLabel } from '../lib/ontology-labels';
import { elementFieldValue, evaluateWidgetQuery, normalizeEnumValue } from '../lib/widget-query';
import { COLOR, STAT_COLOR, type StatTone } from '../styles/tokens';
import {
    resolvePresentation,
    type BadgeRule,
    type BuiltinViewType,
    type GroupHeaderDef,
    type MemoWidgetKpiItem,
    type MemoWidgetSpec,
    type YamlPresentationPreset,
} from './presentations';

export {
    listPresentations,
    parsePresentationYaml,
    registerPresentation,
    registerYamlPresentation,
    resolvePresentation,
    unregisterPresentation,
} from './presentations';
export type {
    BadgeRule,
    BuiltinViewType,
    GroupHeaderDef,
    MemoWidgetKpiItem,
    MemoWidgetSpec,
    PresentationOptionField,
    PresentationRenderContext,
    RegisteredPresentation,
    RegisterPresentationInput,
    YamlPresentationPreset,
} from './presentations';

// ─── Block Encoding & YAML-like Parser ───────────────────────────────────────

function stripQuotes(s: string): string {
    const t = s.trim();
    if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
        return t.slice(1, -1);
    }
    return t;
}

function parseInlineList(raw: string): string[] {
    const t = raw.trim();
    const inner = t.startsWith('[') && t.endsWith(']') ? t.slice(1, -1) : t;
    return inner.split(',').map(s => stripQuotes(s)).filter(Boolean);
}

function indentOf(line: string): number {
    let n = 0;
    while (n < line.length && line[n] === ' ') n++;
    return n;
}

/**
 * Parse a fenced `memo-widget` YAML-like block into a structured `MemoWidgetSpec`.
 */
export function parseMemoWidgetBlock(raw: string): MemoWidgetSpec {
    const lines = raw
        .split(/\r?\n/)
        .map(line => line.replace(/#(?=(?:[^"']*["'][^"']*["'])*[^"']*$).*$/, ''))
        .filter(line => line.trim().length > 0);

    const options: Record<string, string> = {};
    let view = 'table';
    let title: string | undefined;
    let query: string | undefined;
    let columns: string[] | undefined;
    let groupHeaders: GroupHeaderDef[] | undefined;
    let groupBy: string | undefined;
    let sortBy: MemoWidgetSpec['sortBy'];
    let rows: string | undefined;
    let cols: string | undefined;
    let relation: string | undefined;
    let matrixMode: 'risk' | 'trace' | undefined;
    let root: string | undefined;
    let branch: 'logical' | 'hardware' | 'software' | undefined;
    let items: MemoWidgetKpiItem[] | undefined;
    let empty: string | undefined;

    let i = 0;
    while (i < lines.length) {
        const line = lines[i];
        const indent = indentOf(line);
        const trimmed = line.trim();
        const kv = trimmed.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
        if (!kv || indent > 0) { i++; continue; }

        const key = kv[1];
        const val = kv[2].trim();

        if (key === 'columns') {
            if (val) {
                columns = parseInlineList(val);
                i++;
            } else {
                columns = [];
                i++;
                while (i < lines.length && indentOf(lines[i]) > indent) {
                    const item = lines[i].trim().match(/^-\s+(.+)$/);
                    if (item) columns.push(stripQuotes(item[1]));
                    i++;
                }
            }
            continue;
        }

        if (key === 'groupHeaders') {
            groupHeaders = [];
            i++;
            let current: GroupHeaderDef | null = null;
            while (i < lines.length && indentOf(lines[i]) > indent) {
                const t = lines[i].trim();
                const listItem = t.match(/^-\s+([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
                if (listItem) {
                    if (current && current.label) groupHeaders.push(current);
                    current = { label: '', columns: [] };
                    if (listItem[1] === 'label') current.label = stripQuotes(listItem[2]);
                    else if (listItem[1] === 'columns' && listItem[2].trim()) current.columns = parseInlineList(listItem[2]);
                } else if (current) {
                    const subKv = t.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
                    if (subKv) {
                        if (subKv[1] === 'label') current.label = stripQuotes(subKv[2]);
                        else if (subKv[1] === 'columns' && subKv[2].trim()) current.columns = parseInlineList(subKv[2]);
                    } else {
                        const colItem = t.match(/^-\s+(.+)$/);
                        if (colItem) current.columns.push(stripQuotes(colItem[1]));
                    }
                }
                i++;
            }
            if (current && current.label) groupHeaders.push(current);
            continue;
        }

        if (key === 'items') {
            items = [];
            i++;
            let current: Partial<MemoWidgetKpiItem> | null = null;
            while (i < lines.length && indentOf(lines[i]) > indent) {
                const t = lines[i].trim();
                const listItem = t.match(/^-\s+([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
                if (listItem) {
                    if (current && (current.label || current.query)) {
                        items.push({
                            label: current.label ?? current.query ?? 'Metric',
                            query: current.query ?? '*',
                            tone: current.tone,
                            note: current.note,
                        });
                    }
                    current = {};
                    assignKpiField(current, listItem[1], listItem[2]);
                } else if (current) {
                    const subKv = t.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
                    if (subKv) assignKpiField(current, subKv[1], subKv[2]);
                }
                i++;
            }
            if (current && (current.label || current.query)) {
                items.push({
                    label: current.label ?? current.query ?? 'Metric',
                    query: current.query ?? '*',
                    tone: current.tone,
                    note: current.note,
                });
            }
            continue;
        }

        if (key === 'sortBy') {
            if (val) {
                sortBy = stripQuotes(val);
                i++;
            } else {
                const obj: { column: string; direction?: 'asc' | 'desc' } = { column: '' };
                i++;
                while (i < lines.length && indentOf(lines[i]) > indent) {
                    const subKv = lines[i].trim().match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
                    if (subKv) {
                        if (subKv[1] === 'column') obj.column = stripQuotes(subKv[2]);
                        else if (subKv[1] === 'direction') {
                            const dir = stripQuotes(subKv[2]).toLowerCase();
                            if (dir === 'asc' || dir === 'desc') obj.direction = dir;
                        }
                    }
                    i++;
                }
                if (obj.column) sortBy = obj;
            }
            continue;
        }

        const clean = stripQuotes(val);
        options[key] = clean;
        if (key === 'view') view = clean.toLowerCase();
        else if (key === 'title') title = clean;
        else if (key === 'query') query = clean;
        else if (key === 'groupBy') groupBy = clean;
        else if (key === 'rows') rows = clean;
        else if (key === 'cols') cols = clean;
        else if (key === 'relation') relation = clean;
        else if (key === 'matrixMode' && (clean === 'risk' || clean === 'trace')) matrixMode = clean;
        else if (key === 'root') root = clean;
        else if (key === 'branch' && (clean === 'logical' || clean === 'hardware' || clean === 'software')) branch = clean;
        else if (key === 'empty') empty = clean;
        i++;
    }

    return {
        view,
        title,
        query,
        columns,
        groupHeaders,
        groupBy,
        sortBy,
        rows,
        cols,
        relation,
        matrixMode,
        root,
        branch,
        items,
        empty,
        options,
    };
}

function assignKpiField(item: Partial<MemoWidgetKpiItem>, key: string, rawVal: string): void {
    const v = stripQuotes(rawVal);
    if (key === 'label') item.label = v;
    else if (key === 'query') item.query = v;
    else if (key === 'note') item.note = v;
    else if (key === 'tone') {
        const t = v.toLowerCase();
        if (t === 'good' || t === 'warn' || t === 'bad' || t === 'danger' || t === 'warning' || t === 'success') {
            item.tone = t;
        }
    }
}

// ─── Column & Tone Helpers ───────────────────────────────────────────────────

function normalizeTone(tone?: string): StatTone | undefined {
    if (!tone) return undefined;
    const t = tone.toLowerCase();
    if (t === 'good' || t === 'success') return 'good';
    if (t === 'warn' || t === 'warning') return 'warn';
    if (t === 'bad' || t === 'danger') return 'bad';
    return undefined;
}

const DEFAULT_BADGE_TONE: Record<string, string> = {
    acceptable: STAT_COLOR.good,
    low: STAT_COLOR.good,
    negligible: STAT_COLOR.good,
    pass: STAT_COLOR.good,
    passed: STAT_COLOR.good,
    verified: STAT_COLOR.good,
    mitigated: STAT_COLOR.good,
    alarp: STAT_COLOR.warn,
    medium: STAT_COLOR.warn,
    moderate: STAT_COLOR.warn,
    marginal: STAT_COLOR.warn,
    pending: STAT_COLOR.warn,
    unacceptable: STAT_COLOR.bad,
    high: STAT_COLOR.bad,
    critical: STAT_COLOR.bad,
    catastrophic: STAT_COLOR.bad,
    fail: STAT_COLOR.bad,
    failed: STAT_COLOR.bad,
    unmitigated: STAT_COLOR.bad,
};

const ATTRIBUTE_COLUMN_ALIASES: Readonly<Record<string, readonly string[]>> = {
    acceptability: ['residualAcceptability', 'acceptability', 'riskAcceptability', 'initialAcceptability'],
    rpn: ['rpn', 'residualRpn', 'initialRpn'],
    rbm: ['rbm', 'initialRiskLevel', 'riskBeforeMitigation'],
    ram: ['ram', 'residualRiskLevel', 'riskAfterMitigation'],
    severity: ['severityEstimate', 'residualSeverityEstimate', 'severity'],
    probability: ['probabilityEstimate', 'residualProbabilityEstimate', 'probability'],
    type: ['requirementType', 'type', 'componentType', 'fmeaType'],
    discipline: ['discipline', 'domain', 'fmeaType'],
};

const LINK_COLUMN_DEFS: Readonly<Record<string, ModelColumn>> = {
    hazard: { label: 'Hazard', links: [{ type: 'HasHazard', direction: 'outgoing' }, { type: 'Causes', direction: 'incoming' }], none: '—' },
    harm: { label: 'Harm', links: [{ type: 'CausesHarm', direction: 'outgoing' }, { type: 'LeadsToHarm', direction: 'outgoing' }], none: '—' },
    mitigations: { label: 'Mitigations', links: [{ type: 'Mitigates', direction: 'incoming' }, { type: 'MitigatedBy', direction: 'outgoing' }], none: 'None' },
    controls: { label: 'Controls', links: [{ type: 'Mitigates', direction: 'incoming' }, { type: 'Controls', direction: 'incoming' }], none: 'None' },
    verifiedby: { label: 'Verified By', links: [{ type: 'VerifiedBy', direction: 'outgoing' }, { type: 'Verifies', direction: 'incoming' }], none: 'Unverified' },
    derivesfrom: { label: 'Derives From', links: [{ type: 'DerivesFrom', direction: 'outgoing' }], none: '—' },
    satisfies: { label: 'Satisfies', links: [{ type: 'Satisfies', direction: 'outgoing' }], none: '—' },
};

const BADGE_COLUMNS = new Set(['acceptability', 'rbm', 'ram', 'severity', 'probability', 'status', 'risklevel']);

function badgeColorFor(member: string, rules?: readonly BadgeRule[]): string | undefined {
    const norm = normalizeEnumValue(member).toLowerCase();
    if (rules) {
        const hit = rules.find(r => r.match.toLowerCase() === norm);
        if (hit) {
            if (hit.color) return hit.color;
            if (hit.tone === 'good') return STAT_COLOR.good;
            if (hit.tone === 'warn') return STAT_COLOR.warn;
            if (hit.tone === 'bad') return STAT_COLOR.bad;
            return COLOR.muted;
        }
    }
    return DEFAULT_BADGE_TONE[norm];
}

function buildModelColumns(
    columnNames: readonly string[],
    groupHeaders?: readonly GroupHeaderDef[],
    badgeRules?: Readonly<Record<string, BadgeRule[]>>,
): ModelColumn[] {
    const groupByCol = new Map<string, string>();
    if (groupHeaders) {
        for (const gh of groupHeaders) {
            for (const c of gh.columns) groupByCol.set(c.toLowerCase(), gh.label);
        }
    }

    return columnNames.map((rawName): ModelColumn => {
        const col = rawName.trim();
        const lower = col.toLowerCase();
        const group = groupByCol.get(lower);

        if (lower === 'id' || lower === 'name' || lower === 'kind' || lower === 'package' || lower === 'doc') {
            return { field: lower, group };
        }
        if (lower === 'providedid') {
            return {
                id: 'providedId',
                label: 'ID',
                group,
                value: el => el.attributes?.providedId ?? el.displayId ?? el.shortId ?? el.name,
            };
        }
        if (LINK_COLUMN_DEFS[lower]) {
            return { ...LINK_COLUMN_DEFS[lower], group };
        }

        const attrKeys = ATTRIBUTE_COLUMN_ALIASES[lower] ?? col;
        const customRules = badgeRules?.[col] ?? badgeRules?.[lower];
        if (customRules || BADGE_COLUMNS.has(lower)) {
            return {
                badge: attrKeys,
                group,
                colorOf: member => badgeColorFor(member, customRules),
            };
        }

        return { attribute: attrKeys, group };
    });
}

function resolveStartSort(sortBy?: MemoWidgetSpec['sortBy']): SheetSort | undefined {
    if (!sortBy) return undefined;
    if (typeof sortBy === 'string') {
        const parts = sortBy.trim().split(/\s+/);
        const col = parts[0];
        if (!col) return undefined;
        return { column: col, descending: parts[1]?.toLowerCase() === 'desc' };
    }
    if (!sortBy.column) return undefined;
    return { column: sortBy.column, descending: sortBy.direction === 'desc' };
}

const CHART_PALETTE = [
    '#0E8F6E',
    '#2563EB',
    '#D97706',
    '#DC2626',
    '#7C3AED',
    '#0891B2',
    '#4F46E5',
    '#64748B',
];

function groupElementsByField(
    elements: readonly MemoElement[],
    field: string,
    model: MemoModelDTO | null,
): Array<{ key: string; label: string; count: number; color: string }> {
    const counts = new Map<string, number>();
    for (const el of elements) {
        const raw = elementFieldValue(el, field);
        let label: string;
        if (raw === undefined || raw === '') {
            label = 'Unspecified';
        } else if (field.toLowerCase() === 'kind' && model?.registries) {
            label = ontologyLabel(model.registries, raw);
        } else {
            const norm = normalizeEnumValue(raw);
            label = norm.charAt(0).toUpperCase() + norm.slice(1);
        }
        counts.set(label, (counts.get(label) ?? 0) + 1);
    }

    return [...counts.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([label, count], idx) => ({
            key: label.toLowerCase(),
            label,
            count,
            color: DEFAULT_BADGE_TONE[label.toLowerCase()] ?? CHART_PALETTE[idx % CHART_PALETTE.length],
        }));
}

function mergePresetWithSpec(preset: YamlPresentationPreset, spec: MemoWidgetSpec): MemoWidgetSpec {
    return {
        ...spec,
        view: preset.extends,
        title: spec.title ?? preset.title ?? preset.label,
        query: spec.query ?? preset.query,
        columns: spec.columns ?? preset.columns,
        groupHeaders: spec.groupHeaders ?? preset.groupHeaders,
        badgeRules: spec.badgeRules ?? preset.badgeRules,
        sortBy: spec.sortBy ?? preset.sortBy,
        groupBy: spec.groupBy ?? preset.groupBy,
        rows: spec.rows ?? preset.rows,
        cols: spec.cols ?? preset.cols,
        relation: spec.relation ?? preset.relation,
        matrixMode: spec.matrixMode ?? preset.matrixMode,
    };
}

function resolveRootId(
    model: MemoModelDTO,
    spec: MemoWidgetSpec,
    matched: readonly MemoElement[],
    systemId?: string,
): string | undefined {
    if (spec.root) {
        if (model.elements[spec.root]) return spec.root;
        const target = spec.root.toLowerCase();
        const found = Object.values(model.elements).find(
            el => el.shortId?.toLowerCase() === target || el.name.toLowerCase() === target,
        );
        if (found) return found.id;
    }
    if (matched.length > 0) return matched[0].id;
    if (systemId && model.elements[systemId]) return systemId;
    return model.workspaceMembership?.workspaces?.[0]?.root;
}

// ─── Widget Frame & Built-in Renderers ───────────────────────────────────────

function WidgetFrame({ title, count, children }: { title?: string; count?: number; children: ReactNode }) {
    return (
        <section
            className="memo-widget memo-model-widget"
            aria-label={title ?? 'Model widget'}
            style={{
                margin: '16px 0',
                padding: '16px',
                borderRadius: '10px',
                border: `1px solid ${COLOR.borderLight}`,
                background: COLOR.surface,
            }}
        >
            {title && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                    <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: COLOR.primary }}>{title}</h3>
                    {count !== undefined && (
                        <span style={{ fontSize: 12, fontWeight: 600, color: COLOR.muted }}>{count}</span>
                    )}
                </div>
            )}
            {children}
        </section>
    );
}

function ExplorerWidgetBody({
    elements,
    label,
    systemId,
    startFolders,
    empty,
}: {
    elements: readonly MemoElement[];
    label: string;
    systemId?: string;
    startFolders: boolean;
    empty?: string;
}) {
    const [selectedId, setSelectedId] = useState<string | undefined>(() => elements[0]?.id);
    const activeId = elements.some(e => e.id === selectedId) ? selectedId : elements[0]?.id;

    return (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 360px) minmax(0, 1fr)', gap: 16, minHeight: 320 }}>
            <ModelExplorerList
                label={label}
                elements={elements}
                selectedId={activeId}
                onSelect={el => setSelectedId(el.id)}
                systemId={systemId}
                startFolders={startFolders}
                empty={empty ?? 'No matching elements.'}
            />
            <ElementInspector elementId={activeId} label={`${label} detail`} />
        </div>
    );
}

export interface MemoWidgetBlockProps {
    rawBlock?: string;
    spec?: MemoWidgetSpec;
    model: MemoModelDTO | null;
    systemId?: string;
    savedQueries?: Readonly<Record<string, string>>;
    onSelectElement?: (element: MemoElement) => void;
    onOpenElement?: (element: MemoElement) => void;
}

export function MemoWidgetBlock({
    rawBlock,
    spec: providedSpec,
    model,
    systemId,
    savedQueries,
    onSelectElement,
    onOpenElement,
}: MemoWidgetBlockProps) {
    const baseSpec = useMemo(
        () => providedSpec ?? parseMemoWidgetBlock(rawBlock ?? ''),
        [providedSpec, rawBlock],
    );

    const presentation = resolvePresentation(baseSpec.view);
    const effectiveSpec = useMemo(
        () => presentation?.source === 'yaml' && presentation.preset
            ? mergePresetWithSpec(presentation.preset, baseSpec)
            : baseSpec,
        [presentation, baseSpec],
    );

    const queryText = effectiveSpec.query ?? '*';
    const result = useMemo(
        () => evaluateWidgetQuery(model, queryText, { systemId, savedQueries }),
        [model, queryText, systemId, savedQueries],
    );

    // 1. Custom plugin presentation
    if (presentation?.source === 'plugin' && presentation.render) {
        if (result.error) {
            return (
                <div role="alert" className="directive-error" style={{ padding: '10px 14px', borderRadius: 8, margin: '12px 0' }}>
                    Widget query error: {result.error}
                </div>
            );
        }
        return (
            <WidgetFrame title={effectiveSpec.title} count={result.total}>
                {presentation.render({
                    model,
                    elements: result.elements,
                    query: queryText,
                    spec: effectiveSpec,
                    systemId,
                    onSelect: onSelectElement,
                    onOpen: onOpenElement,
                })}
            </WidgetFrame>
        );
    }

    if (!presentation) {
        return (
            <div role="alert" className="directive-error" style={{ padding: '10px 14px', borderRadius: 8, margin: '12px 0' }}>
                Unknown memo-widget view “{baseSpec.view}”.
            </div>
        );
    }

    if (!model) {
        return (
            <WidgetFrame title={effectiveSpec.title}>
                <p className="uc-empty" role="status">Loading model…</p>
            </WidgetFrame>
        );
    }

    const view = effectiveSpec.view as BuiltinViewType;

    // 2. KPI Strip (evaluates its own `items` queries if present)
    if (view === 'kpi') {
        const kpiItems: Kpi[] = (effectiveSpec.items && effectiveSpec.items.length > 0)
            ? effectiveSpec.items.map((item, idx) => {
                const res = evaluateWidgetQuery(model, item.query, { systemId, savedQueries });
                return {
                    id: `kpi-${idx}-${item.label}`,
                    label: item.label,
                    value: res.error ? '!' : res.total,
                    note: res.error ?? item.note,
                    tone: normalizeTone(item.tone),
                };
            })
            : [{
                id: 'kpi-0',
                label: effectiveSpec.title ?? queryText,
                value: result.error ? '!' : result.total,
                note: result.error,
                tone: normalizeTone(effectiveSpec.options.tone),
            }];

        return (
            <WidgetFrame title={effectiveSpec.title}>
                <KpiStrip label={effectiveSpec.title ?? 'Key metrics'} items={kpiItems} />
            </WidgetFrame>
        );
    }

    // 3. Matrix (`risk` or `trace`)
    if (view === 'matrix') {
        const isTrace = effectiveSpec.matrixMode === 'trace' || Boolean(effectiveSpec.rows || effectiveSpec.cols);
        if (isTrace) {
            const rowQuery = effectiveSpec.rows ?? queryText;
            const colQuery = effectiveSpec.cols ?? queryText;
            const rowRes = evaluateWidgetQuery(model, rowQuery, { systemId, savedQueries });
            const colRes = evaluateWidgetQuery(model, colQuery, { systemId, savedQueries });
            const err = rowRes.error ?? colRes.error;
            if (err) {
                return <div role="alert" className="directive-error">Matrix query error: {err}</div>;
            }
            const linkTypes = effectiveSpec.relation
                ? effectiveSpec.relation.split(',').map(s => s.trim()).filter(Boolean)
                : undefined;
            return (
                <WidgetFrame title={effectiveSpec.title}>
                    <ModelMatrixWidget
                        matrix="trace"
                        label={effectiveSpec.title ?? 'Traceability matrix'}
                        rowLabel={rowQuery}
                        columnLabel={colQuery}
                        rows={rowRes.elements}
                        columns={colRes.elements}
                        linkTypes={linkTypes}
                    />
                </WidgetFrame>
            );
        }
        if (result.error) {
            return <div role="alert" className="directive-error">Widget query error: {result.error}</div>;
        }
        return (
            <WidgetFrame title={effectiveSpec.title} count={result.total}>
                <ModelMatrixWidget
                    matrix="risk"
                    label={effectiveSpec.title ?? 'Risk matrix'}
                    risks={result.elements}
                />
            </WidgetFrame>
        );
    }

    if (result.error) {
        return (
            <div role="alert" className="directive-error" style={{ padding: '10px 14px', borderRadius: 8, margin: '12px 0' }}>
                Widget query error: {result.error}
            </div>
        );
    }

    // 4. Table / Sheet
    if (view === 'table' || view === 'sheet') {
        const colNames = effectiveSpec.columns && effectiveSpec.columns.length > 0
            ? effectiveSpec.columns
            : ['providedId', 'name', 'kind', 'doc'];
        const columns = buildModelColumns(colNames, effectiveSpec.groupHeaders, effectiveSpec.badgeRules);
        return (
            <WidgetFrame title={effectiveSpec.title} count={result.total}>
                <ModelSheetTable
                    label={effectiveSpec.title ?? queryText}
                    elements={result.elements}
                    columns={columns}
                    startSort={resolveStartSort(effectiveSpec.sortBy)}
                    onOpen={onOpenElement}
                    onOpenLinked={onOpenElement}
                    empty={effectiveSpec.empty ?? 'No matching elements.'}
                />
            </WidgetFrame>
        );
    }

    // 5. Explorer / List
    if (view === 'explorer' || view === 'list') {
        return (
            <WidgetFrame title={effectiveSpec.title} count={result.total}>
                <ExplorerWidgetBody
                    elements={result.elements}
                    label={effectiveSpec.title ?? queryText}
                    systemId={systemId}
                    startFolders={view === 'explorer'}
                    empty={effectiveSpec.empty}
                />
            </WidgetFrame>
        );
    }

    // 6. Bar Chart
    if (view === 'bars') {
        const groupBy = effectiveSpec.groupBy ?? 'kind';
        const groups = groupElementsByField(result.elements, groupBy, model);
        const maxCount = Math.max(1, ...groups.map(g => g.count));
        return (
            <WidgetFrame title={effectiveSpec.title} count={result.total}>
                {groups.length === 0 ? (
                    <p className="uc-empty" role="status">{effectiveSpec.empty ?? 'No matching elements.'}</p>
                ) : (
                    <Bars title={effectiveSpec.title ?? `By ${groupBy}`} unit={`${result.total} total`}>
                        {groups.map(g => (
                            <Bar
                                key={g.key}
                                label={g.label}
                                count={g.count}
                                share={g.count / maxCount}
                                color={g.color}
                            />
                        ))}
                    </Bars>
                )}
            </WidgetFrame>
        );
    }

    // 7. Donut Chart
    if (view === 'donut') {
        const groupBy = effectiveSpec.groupBy ?? 'kind';
        const groups = groupElementsByField(result.elements, groupBy, model);
        const total = Math.max(1, result.total);
        return (
            <WidgetFrame title={effectiveSpec.title} count={result.total}>
                {groups.length === 0 ? (
                    <p className="uc-empty" role="status">{effectiveSpec.empty ?? 'No matching elements.'}</p>
                ) : (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'center' }} role="group" aria-label={effectiveSpec.title ?? `Distribution by ${groupBy}`}>
                        {groups.map(g => (
                            <div key={g.key} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, minWidth: 92 }}>
                                <Donut percent={(g.count / total) * 100} color={g.color} label={g.label} size={68} />
                                <span style={{ fontSize: 12, fontWeight: 600, color: COLOR.primary, textAlign: 'center' }}>{g.label}</span>
                                <span style={{ fontSize: 11, color: COLOR.muted }}>{g.count} of {result.total}</span>
                            </div>
                        ))}
                    </div>
                )}
            </WidgetFrame>
        );
    }

    // 8. Graph / IBD Drill-Down
    const rootId = resolveRootId(model, effectiveSpec, result.elements, systemId);
    return (
        <WidgetFrame title={effectiveSpec.title}>
            {rootId ? (
                <div style={{ height: 420 }}>
                    <ModelDrillDownCanvas
                        label={effectiveSpec.title ?? 'Structure'}
                        rootId={rootId}
                        branch={effectiveSpec.branch}
                        onSelect={onSelectElement}
                    />
                </div>
            ) : (
                <p className="uc-empty" role="status">{effectiveSpec.empty ?? 'No root element found for diagram.'}</p>
            )}
        </WidgetFrame>
    );
}

// ─── WidgetRegistry Helper ───────────────────────────────────────────────────

/**
 * Build a `WidgetRegistry` entry for `memo-widget` fenced blocks (and
 * `{{widget:memo-widget ...}}` directives), wired to the live `model` and
 * optional active `systemId`.
 */
export function modelWidgetRegistry(
    model: MemoModelDTO | null,
    systemId?: string,
    savedQueries?: Readonly<Record<string, string>>,
): WidgetRegistry {
    return {
        'memo-widget': (options: Record<string, string>) => {
            if (options.block) {
                return (
                    <MemoWidgetBlock
                        rawBlock={options.block}
                        model={model}
                        systemId={systemId}
                        savedQueries={savedQueries}
                    />
                );
            }
            // Inline `{{widget:memo-widget view=kpi query=Risk}}` fallback
            const lines = Object.entries(options).map(([k, v]) => `${k}: ${v}`);
            return (
                <MemoWidgetBlock
                    rawBlock={lines.join('\n')}
                    model={model}
                    systemId={systemId}
                    savedQueries={savedQueries}
                />
            );
        },
    };
}
