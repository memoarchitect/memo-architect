// ─── GridView ────────────────────────────────────────────────────────────────
//
// Renderer for the Grid view template (KK-7): the standard table/matrix
// surface for grid-kind views (FMEA, allocation, traceability, risk).
// Table mode shows per-kind sections with sortable, auto-derived columns;
// matrix mode marks the relationships among the view's elements. Element
// names link to the element detail view.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState } from 'react';
import type { DiagramDTO, MemoElement, MemoModelDTO } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { REL_COLORS, VIEW_KIND_META } from '../constants';
import { FONT } from '../styles/tokens';
import {
    buildGridTable, buildGridMatrix, gridRows, sortSection, GRID_CELL_MAX,
    type GridRelatedColumn, type GridSection,
} from './templates/grid-view';
import { attributeLabel, inSentence, ontologyLabel } from '../lib/ontology-labels';
import { systemChoices, usedBy } from '../lib/system-filter';
import * as elementColors from '../lib/element-colors';

interface GridViewProps {
    diagram: DiagramDTO;
    model: MemoModelDTO;
    viewpointFilter?: (el: MemoElement) => boolean;
}

type GridMode = 'table' | 'matrix';

const HEADER_CELL: React.CSSProperties = {
    padding: '6px 10px',
    fontSize: FONT.xs,
    fontWeight: 600,
    color: '#374151',
    textAlign: 'left',
    borderBottom: '2px solid #E5E5E0',
    background: '#FAFAF8',
    position: 'sticky',
    top: 0,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    userSelect: 'none',
};

const BODY_CELL: React.CSSProperties = {
    padding: '5px 10px',
    fontSize: FONT.xs,
    color: '#374151',
    borderBottom: '1px solid #F0F0ED',
    verticalAlign: 'top',
};

/** "Release of", or for the other end "SOUP version (release of)": MEMO names a relationship one way only. */
function relatedLabel(registries: MemoModelDTO['registries'], column: GridRelatedColumn): string {
    const label = ontologyLabel(registries, column.type);
    return column.direction === 'out' ? label : `${column.kind ? ontologyLabel(registries, column.kind) : 'From'} (${inSentence(label)})`;
}

function clip(v: string): string {
    return v.length > GRID_CELL_MAX ? `${v.slice(0, GRID_CELL_MAX - 1)}…` : v;
}

// ─── Table section ───────────────────────────────────────────────────────────

function TableSection({ section, search }: { section: GridSection; search: string }) {
    const selectElement = useModelStore(s => s.selectElement);
    const registries = useModelStore(s => s.model?.registries);
    // Sort key: -1 = element name column
    const [sortCol, setSortCol] = useState(-1);
    const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

    const rows = useMemo(() => {
        const sorted = sortSection(section, sortCol, sortDir);
        if (!search) return sorted;
        const lower = search.toLowerCase();
        return sorted.filter(r =>
            r.element.name.toLowerCase().includes(lower)
            || r.values.some(v => v?.toLowerCase().includes(lower)));
    }, [section, sortCol, sortDir, search]);

    if (rows.length === 0) return null;
    const color = elementColors.elementColor(section.rows[0]?.element);

    const toggleSort = (col: number) => {
        if (sortCol === col) setSortDir(d => (d === 'asc' ? 'desc' : 'asc'));
        else { setSortCol(col); setSortDir('asc'); }
    };
    const arrow = (col: number) =>
        sortCol === col ? (sortDir === 'asc' ? ' ↑' : ' ↓') : '';

    return (
        <div style={{ marginBottom: 28 }}>
            <div className="flex items-center gap-2 mb-1">
                <span style={{ width: 8, height: 8, borderRadius: 2, background: color, display: 'inline-block' }} />
                <span style={{ fontSize: FONT.sm, fontWeight: 700, color: '#1B3A4B' }}>{ontologyLabel(registries, section.kind)}</span>
                <span style={{ fontSize: FONT.xs, color: '#9CA3AF' }}>{rows.length}</span>
            </div>
            <table style={{ borderCollapse: 'collapse', width: '100%', background: '#FFFFFF', borderRadius: 8, overflow: 'hidden', border: '1px solid #E5E5E0' }}>
                <thead>
                    <tr>
                        <th style={HEADER_CELL} onClick={() => toggleSort(-1)}>Name{arrow(-1)}</th>
                        {[...section.columns.map(attributeLabel), ...section.related.map(c => relatedLabel(registries, c))].map((c, ci) => (
                            <th key={ci} style={HEADER_CELL} onClick={() => toggleSort(ci)}>
                                {c}{arrow(ci)}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {rows.map(r => (
                        <tr key={r.element.id}
                            onMouseEnter={e => { e.currentTarget.style.background = '#F7F7F5'; }}
                            onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}>
                            <td style={{ ...BODY_CELL, whiteSpace: 'nowrap', paddingLeft: 10 + r.depth * 18 }}>
                                <button
                                    onClick={() => selectElement(r.element.id)}
                                    style={{
                                        background: 'none', border: 'none', padding: 0,
                                        fontSize: FONT.xs, fontWeight: 600, color: '#1B6FD9',
                                        cursor: 'pointer', textDecoration: 'none',
                                    }}
                                    title="Open element detail"
                                >
                                    {r.element.name}
                                </button>
                            </td>
                            {r.values.map((v, vi) => (
                                <td key={vi} style={BODY_CELL} title={v && v.length > GRID_CELL_MAX ? v : undefined}>
                                    {v ? clip(v) : <span style={{ color: '#D1D5DB' }}>—</span>}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

// ─── Matrix ──────────────────────────────────────────────────────────────────

function MatrixTable({ elements, model, relationshipTypes }: {
    elements: MemoElement[];
    model: MemoModelDTO;
    relationshipTypes?: string[];
}) {
    const selectElement = useModelStore(s => s.selectElement);
    const matrix = useMemo(
        () => buildGridMatrix(elements, model.relationships, relationshipTypes),
        [elements, model.relationships, relationshipTypes],
    );

    if (!matrix) {
        return (
            <div style={{ color: '#9CA3AF', fontSize: FONT.sm, padding: 24 }}>
                No relationships among this view's elements.
            </div>
        );
    }

    const nameBtn = (el: MemoElement, vertical = false): React.ReactNode => (
        <button
            onClick={() => selectElement(el.id)}
            style={{
                background: 'none', border: 'none', padding: 0, cursor: 'pointer',
                fontSize: '10px', fontWeight: 600, color: '#374151',
                ...(vertical ? { writingMode: 'vertical-rl' as const, transform: 'rotate(180deg)', maxHeight: 120 } : {}),
                whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 180,
            }}
            title={`${el.kind} · open detail`}
        >
            {el.name}
        </button>
    );

    return (
        <div>
            <div className="flex gap-3 mb-2" style={{ fontSize: FONT.xs, color: '#6B7280' }}>
                {matrix.relTypes.map(t => (
                    <span key={t} className="flex items-center gap-1">
                        <span style={{ width: 8, height: 8, borderRadius: '50%', background: REL_COLORS[t] || '#6B7280', display: 'inline-block' }} />
                        {t}
                    </span>
                ))}
            </div>
            <table style={{ borderCollapse: 'collapse', background: '#FFFFFF', border: '1px solid #E5E5E0' }}>
                <thead>
                    <tr>
                        <th style={{ ...HEADER_CELL, cursor: 'default' }} />
                        {matrix.cols.map(c => (
                            <th key={c.id} style={{ ...HEADER_CELL, cursor: 'default', verticalAlign: 'bottom', padding: '8px 4px' }}>
                                {nameBtn(c, true)}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {matrix.rows.map(r => (
                        <tr key={r.id}>
                            <td style={{ ...BODY_CELL, whiteSpace: 'nowrap', background: '#FAFAF8' }}>{nameBtn(r)}</td>
                            {matrix.cols.map(c => {
                                const types = matrix.cells.get(`${r.id}|${c.id}`);
                                return (
                                    <td key={c.id} style={{ ...BODY_CELL, textAlign: 'center', padding: '4px 6px' }}
                                        title={types?.join(', ')}>
                                        {types?.map(t => (
                                            <span key={t} style={{
                                                width: 9, height: 9, borderRadius: '50%', margin: 1,
                                                background: REL_COLORS[t] || '#6B7280', display: 'inline-block',
                                            }} />
                                        ))}
                                    </td>
                                );
                            })}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

// ─── Main ────────────────────────────────────────────────────────────────────

export function GridView({ diagram, model, viewpointFilter }: GridViewProps) {
    const [mode, setMode] = useState<GridMode>('table');
    const [search, setSearch] = useState('');

    const wholeModel = useModelStore(s => s.model);
    const workspace = useModelStore(s => s.workspace);
    const tableSystem = useModelStore(s => s.tableSystem);
    const setTableSystem = useModelStore(s => s.setTableSystem);

    const selected = useMemo(() => {
        const all = Object.values(model.elements);
        return gridRows(viewpointFilter ? all.filter(viewpointFilter) : all);
    }, [model, viewpointFilter]);
    const systems = useMemo(() => systemChoices(wholeModel, workspace, selected, tableSystem), [wholeModel, workspace, selected, tableSystem]);
    const system = systems.some(choice => choice.value === tableSystem) ? tableSystem : null;
    const elements = useMemo(
        () => (system && wholeModel ? selected.filter(el => usedBy(wholeModel, el.id, system)) : selected),
        [selected, system, wholeModel],
    );

    const sections = useMemo(() => {
        const all = wholeModel ?? model;
        const byName = new Map<string, MemoElement | undefined>();
        for (const el of Object.values(all.elements)) {
            const name = el.shortName ?? el.name;
            // Two elements with one name: which of them a value is taken from is not known here.
            byName.set(name, byName.has(name) ? undefined : el);
        }
        return buildGridTable(elements, {
            relationships: model.relationships, element: id => model.elements[id], declared: diagram.relationshipTypes,
            named: name => byName.get(name),
        });
    }, [elements, model, wholeModel, diagram.relationshipTypes]);
    const kindMeta = VIEW_KIND_META.grid;

    return (
        <div className="flex-1 overflow-auto" style={{ background: '#F7F7F5' }}>
            <div style={{ padding: '16px 20px', maxWidth: 1240 }}>
                {/* ── Header ── */}
                <div className="flex items-center gap-2 mb-4">
                    <span className="px-1.5 py-0.5 rounded font-semibold"
                        style={{ background: kindMeta.color + '20', color: kindMeta.color, fontSize: FONT.badge }}
                        title={kindMeta.fullName}>
                        {kindMeta.label}
                    </span>
                    <span style={{ fontSize: FONT.md, fontWeight: 700, color: '#1a1a1a' }}>{diagram.name}</span>
                    <span style={{ fontSize: FONT.xs, color: '#9CA3AF' }}>{elements.length} elements</span>
                    <div className="flex rounded overflow-hidden ml-2" style={{ border: '1px solid #E5E5E0' }}>
                        {(['table', 'matrix'] as GridMode[]).map(m => (
                            <button key={m}
                                onClick={() => setMode(m)}
                                className="px-2 py-0.5 text-xs font-medium capitalize"
                                style={{
                                    background: mode === m ? '#1B3A4B' : '#FFFFFF',
                                    color: mode === m ? '#FFFFFF' : '#6B7280',
                                    border: 'none', cursor: 'pointer',
                                }}>
                                {m}
                            </button>
                        ))}
                    </div>
                    {systems.length > 0 && (
                        <select
                            value={system ?? ''}
                            onChange={e => setTableSystem(e.target.value || null)}
                            aria-label="Used by system"
                            title="Show what one system uses"
                            className="px-2 py-1 rounded focus:outline-none ml-auto"
                            style={{ fontSize: FONT.xs, border: '1px solid #E5E5E0', background: '#FFFFFF', color: '#1a1a1a', maxWidth: 280 }}
                        >
                            <option value="">All systems ({selected.length})</option>
                            {systems.map(choice => <option key={choice.value} value={choice.value}>{choice.label} ({choice.count})</option>)}
                        </select>
                    )}
                    {mode === 'table' && (
                        <input
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                            placeholder="Filter rows…"
                            className={`px-2 py-1 rounded focus:outline-none${systems.length > 0 ? '' : ' ml-auto'}`}
                            style={{ fontSize: FONT.xs, border: '1px solid #E5E5E0', background: '#FFFFFF', color: '#1a1a1a', width: 200 }}
                        />
                    )}
                </div>

                {/* ── Body ── */}
                {mode === 'table'
                    ? sections.map(s => <TableSection key={s.kind} section={s} search={search} />)
                    : <MatrixTable elements={elements} model={model} relationshipTypes={diagram.relationshipTypes} />}

                {mode === 'table' && sections.length === 0 && (
                    <div style={{ color: '#9CA3AF', fontSize: FONT.sm, padding: 24 }}>
                        {system ? 'This system uses nothing in this table.' : 'This view selects no elements.'}
                    </div>
                )}
            </div>
        </div>
    );
}
