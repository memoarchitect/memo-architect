// ─── WidgetInsertDialog ──────────────────────────────────────────────────────
//
// Jira-style visual "+ Add widget" builder dialog for DashboardPage edit mode.
// Lets authors:
//   1. Pick any built-in presentation (`sheet`, `table`, `explorer`, `list`,
//      `kpi`, `bars`, `donut`, `matrix`, `graph`, `ibd`) or custom registered
//      YAML preset / `registerPresentation` plugin.
//   2. Author a simplified MEMO query with live match-count preview against
//      the current model (and active `$system` scope).
//   3. Configure presentation options (title, columns, groupBy, KPI items,
//      matrix axes, diagram root, or custom plugin `optionsSchema` fields).
//   4. Insert a formatted ```memo-widget ... ``` block directly into markdown.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState } from 'react';
import type { MemoModelDTO } from '@engine/browser';
import { Sheet } from '../components/ui/Sheet';
import { evaluateWidgetQuery } from '../lib/widget-query';
import { COLOR, STAT_COLOR } from '../styles/tokens';
import { listPresentations, type MemoWidgetKpiItem, type RegisteredPresentation } from './presentations';

export interface WidgetInsertDialogProps {
    model: MemoModelDTO | null;
    systemId?: string;
    onInsert: (markdownBlock: string) => void;
    onClose: () => void;
}

const EXAMPLE_QUERIES = [
    { label: 'Unverified SW Reqs', query: 'Requirement where type=software and unverified' },
    { label: 'Unmitigated Risks', query: 'Risk where unmitigated' },
    { label: 'Elevated Risks', query: 'Risk where acceptability in (alarp, unacceptable)' },
    { label: 'High RPN HW FMEA', query: 'FailureMode where discipline=hardware and rpn >= 20' },
    { label: 'All Requirements', query: 'Requirement' },
];

export function formatMemoWidgetMarkdown(config: {
    view: string;
    title: string;
    query: string;
    columns: string;
    groupBy: string;
    matrixMode: 'risk' | 'trace';
    rowsQuery: string;
    colsQuery: string;
    relation: string;
    root: string;
    branch: string;
    kpiItems: readonly MemoWidgetKpiItem[];
    customOptions: Readonly<Record<string, string>>;
}): string {
    const lines: string[] = ['```memo-widget', `view: ${config.view}`];
    if (config.title.trim()) lines.push(`title: ${config.title.trim()}`);

    if (config.view === 'kpi') {
        const validItems = config.kpiItems.filter(it => it.label.trim() || it.query.trim());
        if (validItems.length > 0) {
            lines.push('items:');
            for (const it of validItems) {
                lines.push(`  - label: ${it.label.trim() || it.query.trim()}`);
                lines.push(`    query: ${it.query.trim() || '*'}`);
                if (it.tone) lines.push(`    tone: ${it.tone}`);
            }
        } else if (config.query.trim()) {
            lines.push(`query: ${config.query.trim()}`);
        }
    } else if (config.view === 'matrix' && config.matrixMode === 'trace') {
        lines.push('matrixMode: trace');
        if (config.rowsQuery.trim()) lines.push(`rows: ${config.rowsQuery.trim()}`);
        if (config.colsQuery.trim()) lines.push(`cols: ${config.colsQuery.trim()}`);
        if (config.relation.trim()) lines.push(`relation: ${config.relation.trim()}`);
    } else {
        if (config.query.trim()) lines.push(`query: ${config.query.trim()}`);
        if ((config.view === 'sheet' || config.view === 'table') && config.columns.trim()) {
            const cols = config.columns.split(',').map(s => s.trim()).filter(Boolean);
            if (cols.length > 0) lines.push(`columns: [${cols.join(', ')}]`);
        }
        if ((config.view === 'bars' || config.view === 'donut') && config.groupBy.trim()) {
            lines.push(`groupBy: ${config.groupBy.trim()}`);
        }
        if (config.view === 'matrix') {
            lines.push('matrixMode: risk');
        }
        if (config.view === 'graph' || config.view === 'ibd') {
            if (config.root.trim()) lines.push(`root: ${config.root.trim()}`);
            if (config.branch.trim()) lines.push(`branch: ${config.branch.trim()}`);
        }
    }

    for (const [k, v] of Object.entries(config.customOptions)) {
        if (v.trim()) lines.push(`${k}: ${v.trim()}`);
    }

    lines.push('```');
    return lines.join('\n');
}

export function WidgetInsertDialog({ model, systemId, onInsert, onClose }: WidgetInsertDialogProps) {
    const presentations = useMemo(() => listPresentations(), []);
    const [selectedType, setSelectedType] = useState<string>('sheet');
    const [title, setTitle] = useState<string>('');
    const [query, setQuery] = useState<string>('Requirement');
    const [columns, setColumns] = useState<string>('providedId, name, kind, doc');
    const [groupBy, setGroupBy] = useState<string>('kind');
    const [matrixMode, setMatrixMode] = useState<'risk' | 'trace'>('risk');
    const [rowsQuery, setRowsQuery] = useState<string>('Requirement');
    const [colsQuery, setColsQuery] = useState<string>('VerificationCase');
    const [relation, setRelation] = useState<string>('VerifiedBy');
    const [root, setRoot] = useState<string>('');
    const [branch, setBranch] = useState<string>('');
    const [kpiItems, setKpiItems] = useState<MemoWidgetKpiItem[]>([
        { label: 'Unmitigated Risks', query: 'Risk where unmitigated', tone: 'danger' },
        { label: 'Unverified Requirements', query: 'Requirement where unverified', tone: 'warning' },
    ]);
    const [customOptions, setCustomOptions] = useState<Record<string, string>>({});

    const activePresentation: RegisteredPresentation | undefined = presentations.find(p => p.type === selectedType);
    const effectiveView = activePresentation?.extends ?? selectedType;

    const previewResult = useMemo(
        () => evaluateWidgetQuery(model, query, { systemId }),
        [model, query, systemId],
    );

    const generatedMarkdown = useMemo(
        () => formatMemoWidgetMarkdown({
            view: selectedType,
            title,
            query,
            columns,
            groupBy,
            matrixMode,
            rowsQuery,
            colsQuery,
            relation,
            root,
            branch,
            kpiItems,
            customOptions,
        }),
        [selectedType, title, query, columns, groupBy, matrixMode, rowsQuery, colsQuery, relation, root, branch, kpiItems, customOptions],
    );

    const updateKpi = (idx: number, patch: Partial<MemoWidgetKpiItem>) => {
        setKpiItems(prev => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
    };

    const removeKpi = (idx: number) => {
        setKpiItems(prev => prev.filter((_, i) => i !== idx));
    };

    const addKpi = () => {
        setKpiItems(prev => [...prev, { label: 'Metric', query: 'Requirement', tone: 'good' }]);
    };

    return (
        <Sheet
            title="Add model widget"
            note="Choose a presentation, write a MEMO query, and insert a live widget block into your dashboard."
            onClose={onClose}
        >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {/* 1. Presentation picker */}
                <div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: COLOR.primary, marginBottom: 6 }}>
                        1. Presentation
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(124px, 1fr))', gap: 6 }}>
                        {presentations.map(p => {
                            const active = p.type === selectedType;
                            return (
                                <button
                                    key={p.type}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => setSelectedType(p.type)}
                                    title={p.description}
                                    style={{
                                        display: 'flex',
                                        flexDirection: 'column',
                                        alignItems: 'flex-start',
                                        gap: 2,
                                        padding: '8px 10px',
                                        borderRadius: 8,
                                        cursor: 'pointer',
                                        textAlign: 'left',
                                        border: active ? '2px solid #0E8F6E' : `1px solid ${COLOR.border}`,
                                        background: active ? '#ECFDF5' : COLOR.surface,
                                        color: COLOR.primary,
                                    }}
                                >
                                    <span style={{ fontSize: 13, fontWeight: 600 }}>
                                        {p.icon ? `${p.icon} ` : ''}{p.label}
                                    </span>
                                    {p.source !== 'builtin' && (
                                        <span style={{ fontSize: 10, color: COLOR.muted, textTransform: 'uppercase' }}>
                                            {p.source}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* 2. Title */}
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600, color: COLOR.primary }}>
                    Title (optional)
                    <input
                        type="text"
                        aria-label="Widget title"
                        value={title}
                        onChange={e => setTitle(e.target.value)}
                        placeholder="e.g. Elevated Risks"
                        style={INPUT_STYLE}
                    />
                </label>

                {/* 3. Query (for non-KPI, non-trace-matrix views) */}
                {effectiveView !== 'kpi' && !(effectiveView === 'matrix' && matrixMode === 'trace') && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                            <label htmlFor="widget-query-input" style={{ fontSize: 12, fontWeight: 600, color: COLOR.primary }}>
                                2. MEMO Query
                            </label>
                            <span
                                role="status"
                                style={{
                                    fontSize: 11,
                                    fontWeight: 600,
                                    color: previewResult.error ? STAT_COLOR.bad : '#0E8F6E',
                                }}
                            >
                                {previewResult.error
                                    ? previewResult.error
                                    : `${previewResult.total} matching ${previewResult.total === 1 ? 'element' : 'elements'}`}
                            </span>
                        </div>
                        <input
                            id="widget-query-input"
                            type="text"
                            aria-label="MEMO query"
                            value={query}
                            onChange={e => setQuery(e.target.value)}
                            placeholder="Requirement where type=software and unverified"
                            style={{ ...INPUT_STYLE, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}
                        />
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                            {EXAMPLE_QUERIES.map(ex => (
                                <button
                                    key={ex.label}
                                    type="button"
                                    onClick={() => setQuery(ex.query)}
                                    style={{
                                        fontSize: 11,
                                        padding: '2px 8px',
                                        borderRadius: 999,
                                        border: `1px solid ${COLOR.border}`,
                                        background: '#F8FAFC',
                                        color: COLOR.secondary,
                                        cursor: 'pointer',
                                    }}
                                >
                                    {ex.label}
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                {/* 4. Presentation-specific options */}
                {(effectiveView === 'sheet' || effectiveView === 'table') && (
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600, color: COLOR.primary }}>
                        Columns (comma-separated)
                        <input
                            type="text"
                            aria-label="Columns"
                            value={columns}
                            onChange={e => setColumns(e.target.value)}
                            placeholder="providedId, name, kind, acceptability, doc"
                            style={INPUT_STYLE}
                        />
                    </label>
                )}

                {(effectiveView === 'bars' || effectiveView === 'donut') && (
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600, color: COLOR.primary }}>
                        Group by field
                        <input
                            type="text"
                            aria-label="Group by"
                            value={groupBy}
                            onChange={e => setGroupBy(e.target.value)}
                            placeholder="kind, acceptability, requirementType, discipline, package"
                            style={INPUT_STYLE}
                        />
                    </label>
                )}

                {effectiveView === 'kpi' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                            <span style={{ fontSize: 12, fontWeight: 600, color: COLOR.primary }}>KPI Cards</span>
                            <button type="button" onClick={addKpi} style={SMALL_BTN_STYLE}>+ Add metric</button>
                        </div>
                        {kpiItems.map((it, idx) => {
                            const res = evaluateWidgetQuery(model, it.query, { systemId });
                            return (
                                <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr 88px auto', gap: 6, alignItems: 'center' }}>
                                    <input
                                        type="text"
                                        aria-label={`KPI ${idx + 1} label`}
                                        value={it.label}
                                        onChange={e => updateKpi(idx, { label: e.target.value })}
                                        placeholder="Label"
                                        style={INPUT_STYLE}
                                    />
                                    <input
                                        type="text"
                                        aria-label={`KPI ${idx + 1} query`}
                                        value={it.query}
                                        onChange={e => updateKpi(idx, { query: e.target.value })}
                                        placeholder="Query"
                                        style={{ ...INPUT_STYLE, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}
                                    />
                                    <select
                                        aria-label={`KPI ${idx + 1} tone`}
                                        value={it.tone ?? 'good'}
                                        onChange={e => updateKpi(idx, { tone: e.target.value as MemoWidgetKpiItem['tone'] })}
                                        style={INPUT_STYLE}
                                    >
                                        <option value="good">Good ({res.total})</option>
                                        <option value="warning">Warning ({res.total})</option>
                                        <option value="danger">Danger ({res.total})</option>
                                    </select>
                                    <button type="button" aria-label={`Remove KPI ${idx + 1}`} onClick={() => removeKpi(idx)} style={SMALL_BTN_STYLE}>
                                        ×
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                )}

                {effectiveView === 'matrix' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600, color: COLOR.primary }}>
                            Matrix mode
                            <select
                                aria-label="Matrix mode"
                                value={matrixMode}
                                onChange={e => setMatrixMode(e.target.value as 'risk' | 'trace')}
                                style={INPUT_STYLE}
                            >
                                <option value="risk">Risk Matrix (Severity × Probability)</option>
                                <option value="trace">Traceability Matrix (Rows × Columns)</option>
                            </select>
                        </label>
                        {matrixMode === 'trace' && (
                            <>
                                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600, color: COLOR.primary }}>
                                    Row query
                                    <input type="text" aria-label="Row query" value={rowsQuery} onChange={e => setRowsQuery(e.target.value)} style={INPUT_STYLE} />
                                </label>
                                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600, color: COLOR.primary }}>
                                    Column query
                                    <input type="text" aria-label="Column query" value={colsQuery} onChange={e => setColsQuery(e.target.value)} style={INPUT_STYLE} />
                                </label>
                                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600, color: COLOR.primary }}>
                                    Relationship type (optional)
                                    <input type="text" aria-label="Relationship type" value={relation} onChange={e => setRelation(e.target.value)} placeholder="VerifiedBy" style={INPUT_STYLE} />
                                </label>
                            </>
                        )}
                    </div>
                )}

                {(effectiveView === 'graph' || effectiveView === 'ibd') && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600, color: COLOR.primary }}>
                            Root element (ID or name)
                            <input type="text" aria-label="Root element" value={root} onChange={e => setRoot(e.target.value)} placeholder="Leave empty for active system" style={INPUT_STYLE} />
                        </label>
                        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600, color: COLOR.primary }}>
                            Branch filter
                            <select aria-label="Branch filter" value={branch} onChange={e => setBranch(e.target.value)} style={INPUT_STYLE}>
                                <option value="">All parts</option>
                                <option value="logical">Logical</option>
                                <option value="hardware">Hardware</option>
                                <option value="software">Software</option>
                            </select>
                        </label>
                    </div>
                )}

                {/* Custom plugin optionsSchema fields */}
                {activePresentation?.optionsSchema && activePresentation.optionsSchema.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {activePresentation.optionsSchema.map(field => (
                            <label key={field.key} style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600, color: COLOR.primary }}>
                                {field.label}
                                {field.type === 'select' && field.options ? (
                                    <select
                                        aria-label={field.label}
                                        value={customOptions[field.key] ?? ''}
                                        onChange={e => setCustomOptions(prev => ({ ...prev, [field.key]: e.target.value }))}
                                        style={INPUT_STYLE}
                                    >
                                        <option value="">Choose…</option>
                                        {field.options.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                                    </select>
                                ) : (
                                    <input
                                        type={field.type === 'number' ? 'number' : 'text'}
                                        aria-label={field.label}
                                        value={customOptions[field.key] ?? ''}
                                        placeholder={field.placeholder}
                                        onChange={e => setCustomOptions(prev => ({ ...prev, [field.key]: e.target.value }))}
                                        style={INPUT_STYLE}
                                    />
                                )}
                            </label>
                        ))}
                    </div>
                )}

                {/* Live Markdown Preview */}
                <div>
                    <div style={{ fontSize: 11, fontWeight: 600, color: COLOR.muted, marginBottom: 4 }}>Markdown block preview</div>
                    <pre style={{
                        margin: 0,
                        padding: '8px 10px',
                        borderRadius: 6,
                        background: '#F8FAFC',
                        border: `1px solid ${COLOR.borderLight}`,
                        fontSize: 11,
                        overflowX: 'auto',
                        color: COLOR.secondary,
                    }}>
                        <code>{generatedMarkdown}</code>
                    </pre>
                </div>

                {/* Actions */}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 4 }}>
                    <button type="button" onClick={onClose} style={SMALL_BTN_STYLE}>Cancel</button>
                    <button
                        type="button"
                        onClick={() => { onInsert(generatedMarkdown); onClose(); }}
                        style={{
                            padding: '7px 14px',
                            borderRadius: 7,
                            border: 'none',
                            background: '#1B3A4B',
                            color: '#FFFFFF',
                            fontSize: 12,
                            fontWeight: 600,
                            cursor: 'pointer',
                        }}
                    >
                        Insert widget
                    </button>
                </div>
            </div>
        </Sheet>
    );
}

const INPUT_STYLE = {
    padding: '6px 8px',
    borderRadius: 6,
    border: `1px solid ${COLOR.border}`,
    fontSize: 12,
    color: COLOR.primary,
    background: COLOR.surface,
} as const;

const SMALL_BTN_STYLE = {
    padding: '5px 10px',
    borderRadius: 6,
    border: `1px solid ${COLOR.border}`,
    background: COLOR.surface,
    color: COLOR.primary,
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer',
} as const;
