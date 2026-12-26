// ─── Widget Presentation Registry & Declarative YAML Presets ─────────────────
//
// Two levels of extensibility for `memo-widget` presentations:
//
// 1. Declarative YAML presentation presets (`registerYamlPresentation`,
//    `parsePresentationYaml`): zero-code, Git-versioned definitions (e.g.
//    `dashboards/presentations/*.yaml`) that extend a built-in Layer 1/2
//    presentation (`sheet`, `table`, `explorer`, `kpi`, `bars`, `donut`,
//    `matrix`, `graph`, `ibd`) with preset columns, groupHeaders, badgeRules,
//    sortBy, groupBy, or title.
//
// 2. Code / plugin presentations (`registerPresentation`): custom React
//    renderers consuming the standardized `PresentationRenderContext` that
//    automatically appear in the visual `+ Add Widget` picker and can be
//    referenced via `view: <type>`.
// ─────────────────────────────────────────────────────────────────────────────

import type { ReactNode } from 'react';
import type { MemoElement, MemoModelDTO } from '@engine/browser';

export type BuiltinViewType =
    | 'table'
    | 'sheet'
    | 'list'
    | 'explorer'
    | 'kpi'
    | 'bars'
    | 'donut'
    | 'matrix'
    | 'graph'
    | 'ibd';

export const BUILTIN_VIEW_TYPES: readonly BuiltinViewType[] = [
    'table',
    'sheet',
    'list',
    'explorer',
    'kpi',
    'bars',
    'donut',
    'matrix',
    'graph',
    'ibd',
];

export interface BadgeRule {
    /** Enum member or value to match (case-insensitive). */
    match: string;
    /** Semantic tone (`good` | `warn` | `bad` | `muted`). */
    tone?: 'good' | 'warn' | 'bad' | 'muted';
    /** Explicit hex/CSS color override. */
    color?: string;
}

export interface GroupHeaderDef {
    label: string;
    columns: string[];
}

export interface YamlPresentationPreset {
    name: string;
    label?: string;
    description?: string;
    icon?: string;
    extends: BuiltinViewType;
    columns?: string[];
    groupHeaders?: GroupHeaderDef[];
    badgeRules?: Record<string, BadgeRule[]>;
    sortBy?: { column: string; direction?: 'asc' | 'desc' } | string;
    groupBy?: string;
    title?: string;
    query?: string;
    rows?: string;
    cols?: string;
    relation?: string;
    matrixMode?: 'risk' | 'trace';
}

export interface PresentationOptionField {
    key: string;
    label: string;
    type: 'string' | 'number' | 'boolean' | 'select' | 'columns';
    placeholder?: string;
    options?: readonly string[];
    required?: boolean;
}

export interface MemoWidgetKpiItem {
    label: string;
    query: string;
    tone?: 'good' | 'warn' | 'bad' | 'danger' | 'warning' | 'success';
    note?: string;
}

export interface MemoWidgetSpec {
    view: string;
    title?: string;
    query?: string;
    columns?: string[];
    groupHeaders?: GroupHeaderDef[];
    badgeRules?: Record<string, BadgeRule[]>;
    groupBy?: string;
    sortBy?: { column: string; direction?: 'asc' | 'desc' } | string;
    rows?: string;
    cols?: string;
    relation?: string;
    matrixMode?: 'risk' | 'trace';
    root?: string;
    branch?: 'logical' | 'hardware' | 'software';
    items?: MemoWidgetKpiItem[];
    empty?: string;
    /** Any additional key-value options from the widget block. */
    options: Record<string, string>;
}

export interface PresentationRenderContext {
    model: MemoModelDTO | null;
    elements: readonly MemoElement[];
    query: string;
    spec: MemoWidgetSpec;
    systemId?: string;
    onSelect?: (element: MemoElement) => void;
    onOpen?: (element: MemoElement) => void;
}

export interface RegisterPresentationInput {
    type: string;
    label: string;
    description?: string;
    icon?: string;
    optionsSchema?: readonly PresentationOptionField[];
    render: (ctx: PresentationRenderContext) => ReactNode;
}

export interface RegisteredPresentation {
    type: string;
    label: string;
    description?: string;
    icon?: string;
    source: 'builtin' | 'yaml' | 'plugin';
    extends?: BuiltinViewType;
    preset?: YamlPresentationPreset;
    optionsSchema?: readonly PresentationOptionField[];
    render?: (ctx: PresentationRenderContext) => ReactNode;
}

// ─── Built-in Presentation Definitions ───────────────────────────────────────

const BUILTIN_PRESENTATIONS: readonly RegisteredPresentation[] = [
    {
        type: 'sheet',
        label: 'Sheet',
        description: 'Excel-style sortable table with grouped headers and CSV export',
        icon: '⊞',
        source: 'builtin',
        extends: 'sheet',
    },
    {
        type: 'table',
        label: 'Table',
        description: 'Compact tabular view over matched model elements',
        icon: '▤',
        source: 'builtin',
        extends: 'table',
    },
    {
        type: 'explorer',
        label: 'Explorer',
        description: 'Package/folder tree with inline Description, Properties & Relations inspector',
        icon: '◫',
        source: 'builtin',
        extends: 'explorer',
    },
    {
        type: 'list',
        label: 'List',
        description: 'Flat searchable list with inline element inspector',
        icon: '☰',
        source: 'builtin',
        extends: 'list',
    },
    {
        type: 'kpi',
        label: 'KPI Strip',
        description: 'Summary counter cards with status threshold tones',
        icon: '◔',
        source: 'builtin',
        extends: 'kpi',
    },
    {
        type: 'bars',
        label: 'Bar Chart',
        description: 'Horizontal bar breakdown grouped by an attribute or kind',
        icon: '▊',
        source: 'builtin',
        extends: 'bars',
    },
    {
        type: 'donut',
        label: 'Donut Chart',
        description: 'Percentage rings showing distribution across groups',
        icon: '◎',
        source: 'builtin',
        extends: 'donut',
    },
    {
        type: 'matrix',
        label: 'Matrix',
        description: 'Severity × Probability risk matrix or Row × Column traceability matrix',
        icon: '▦',
        source: 'builtin',
        extends: 'matrix',
    },
    {
        type: 'graph',
        label: 'Graph / IBD',
        description: 'Interactive drill-down internal block diagram from a root element',
        icon: '◈',
        source: 'builtin',
        extends: 'graph',
    },
    {
        type: 'ibd',
        label: 'IBD Drill-Down',
        description: 'Nested internal block diagram with breadcrumb navigation',
        icon: '⬡',
        source: 'builtin',
        extends: 'ibd',
    },
];

// ─── Registry Store ──────────────────────────────────────────────────────────

const customPresentations = new Map<string, RegisteredPresentation>();

function normalizeType(type: string): string {
    return type.trim().toLowerCase();
}

export function registerPresentation(input: RegisterPresentationInput): RegisteredPresentation {
    const key = normalizeType(input.type);
    if (!key) throw new Error('Presentation type must be non-empty');
    const entry: RegisteredPresentation = {
        type: key,
        label: input.label,
        description: input.description,
        icon: input.icon ?? '✦',
        source: 'plugin',
        optionsSchema: input.optionsSchema,
        render: input.render,
    };
    customPresentations.set(key, entry);
    return entry;
}

export function registerYamlPresentation(yamlOrPreset: string | YamlPresentationPreset): YamlPresentationPreset {
    const preset = typeof yamlOrPreset === 'string' ? parsePresentationYaml(yamlOrPreset) : yamlOrPreset;
    const key = normalizeType(preset.name);
    if (!key) throw new Error('YAML presentation preset must specify a non-empty `name`');
    if (!BUILTIN_VIEW_TYPES.includes(preset.extends)) {
        throw new Error(`YAML presentation preset "${preset.name}" extends unknown view "${preset.extends}"`);
    }
    const base = BUILTIN_PRESENTATIONS.find(p => p.type === preset.extends);
    customPresentations.set(key, {
        type: key,
        label: preset.label ?? preset.name,
        description: preset.description ?? `Preset extending ${preset.extends}`,
        icon: preset.icon ?? base?.icon ?? '⊞',
        source: 'yaml',
        extends: preset.extends,
        preset: { ...preset, name: key },
    });
    return { ...preset, name: key };
}

export function unregisterPresentation(type: string): void {
    customPresentations.delete(normalizeType(type));
}

export function resolvePresentation(type: string): RegisteredPresentation | undefined {
    const key = normalizeType(type);
    return customPresentations.get(key) ?? BUILTIN_PRESENTATIONS.find(p => p.type === key);
}

export function listPresentations(): RegisteredPresentation[] {
    const seen = new Set<string>();
    const out: RegisteredPresentation[] = [];
    for (const p of BUILTIN_PRESENTATIONS) {
        const overridden = customPresentations.get(p.type);
        out.push(overridden ?? p);
        seen.add(p.type);
    }
    for (const [key, p] of customPresentations.entries()) {
        if (!seen.has(key)) out.push(p);
    }
    return out;
}

// ─── Declarative YAML Presentation Parser ────────────────────────────────────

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
 * Parse a declarative YAML presentation preset (`dashboards/presentations/*.yaml`).
 * Supports `name`, `label`, `description`, `icon`, `extends`, `title`, `query`,
 * `groupBy`, `sortBy`, `columns`, `groupHeaders`, `badgeRules`, `rows`, `cols`,
 * `relation`, and `matrixMode`.
 */
export function parsePresentationYaml(yaml: string): YamlPresentationPreset {
    const rawLines = yaml.split(/\r?\n/);
    const lines = rawLines
        .map(line => line.replace(/#(?=(?:[^"']*["'][^"']*["'])*[^"']*$).*$/, ''))
        .filter(line => line.trim().length > 0);

    const scalars: Record<string, string> = {};
    let columns: string[] | undefined;
    let groupHeaders: GroupHeaderDef[] | undefined;
    let badgeRules: Record<string, BadgeRule[]> | undefined;
    let sortBy: YamlPresentationPreset['sortBy'];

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
                    if (current) groupHeaders.push(current);
                    current = { label: '', columns: [] };
                    const subKey = listItem[1];
                    const subVal = listItem[2].trim();
                    if (subKey === 'label') current.label = stripQuotes(subVal);
                    else if (subKey === 'columns' && subVal) current.columns = parseInlineList(subVal);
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

        if (key === 'badgeRules') {
            badgeRules = {};
            i++;
            let currentCol: string | null = null;
            let currentColIndent = -1;
            let currentRule: BadgeRule | null = null;
            while (i < lines.length && indentOf(lines[i]) > indent) {
                const curIndent = indentOf(lines[i]);
                const t = lines[i].trim();
                // Column heading under badgeRules (e.g. `  acceptability:`)
                const colMatch = t.match(/^([A-Za-z0-9_-]+)\s*:\s*$/);
                if (colMatch && (currentColIndent === -1 || curIndent <= currentColIndent)) {
                    if (currentCol && currentRule) {
                        badgeRules[currentCol].push(currentRule);
                        currentRule = null;
                    }
                    currentCol = colMatch[1];
                    currentColIndent = curIndent;
                    badgeRules[currentCol] = [];
                    i++;
                    continue;
                }
                if (currentCol) {
                    const listKv = t.match(/^-\s+([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
                    if (listKv) {
                        if (currentRule) badgeRules[currentCol].push(currentRule);
                        currentRule = { match: '' };
                        applyBadgeRuleField(currentRule, listKv[1], listKv[2]);
                    } else if (currentRule) {
                        const subKv = t.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
                        if (subKv) applyBadgeRuleField(currentRule, subKv[1], subKv[2]);
                    } else {
                        // Shorthand map: `  acceptability:\n    unacceptable: bad`
                        const shortKv = t.match(/^([A-Za-z0-9_ -]+)\s*:\s*(.+)$/);
                        if (shortKv) {
                            const toneOrColor = stripQuotes(shortKv[2]);
                            const rule: BadgeRule = { match: stripQuotes(shortKv[1]) };
                            if (toneOrColor === 'good' || toneOrColor === 'warn' || toneOrColor === 'bad' || toneOrColor === 'muted') {
                                rule.tone = toneOrColor;
                            } else {
                                rule.color = toneOrColor;
                            }
                            badgeRules[currentCol].push(rule);
                        }
                    }
                }
                i++;
            }
            if (currentCol && currentRule && currentRule.match) {
                badgeRules[currentCol].push(currentRule);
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

        scalars[key] = stripQuotes(val);
        i++;
    }

    const name = scalars.name ?? '';
    const ext = (scalars.extends ?? 'sheet').toLowerCase() as BuiltinViewType;
    if (!name) throw new Error('Presentation YAML is missing required `name` field');
    if (!BUILTIN_VIEW_TYPES.includes(ext)) {
        throw new Error(`Presentation YAML "${name}" has unsupported \`extends: ${ext}\``);
    }

    const matrixMode = scalars.matrixMode === 'risk' || scalars.matrixMode === 'trace'
        ? scalars.matrixMode
        : undefined;

    return {
        name,
        label: scalars.label,
        description: scalars.description,
        icon: scalars.icon,
        extends: ext,
        columns,
        groupHeaders,
        badgeRules,
        sortBy,
        groupBy: scalars.groupBy,
        title: scalars.title,
        query: scalars.query,
        rows: scalars.rows,
        cols: scalars.cols,
        relation: scalars.relation,
        matrixMode,
    };
}

function applyBadgeRuleField(rule: BadgeRule, key: string, rawValue: string): void {
    const v = stripQuotes(rawValue);
    if (key === 'match') rule.match = v;
    else if (key === 'tone' && (v === 'good' || v === 'warn' || v === 'bad' || v === 'muted')) rule.tone = v;
    else if (key === 'color') rule.color = v;
}
