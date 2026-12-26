// ─── DHF Query Executor ───────────────────────────────────────────────────────
//
// Parses and executes `memo-query` fenced code blocks embedded in DHF markdown
// templates. Query syntax:
//
//   ```memo-query
//   kind: Hazard
//   where: layer == "risk"
//   traverse: outgoing mitigates
//   display: table
//   columns: name, layer, doc
//   sort: name
//   empty: "No hazards found."
//   group_by: layer
//   ```
//
// A column that holds a quantity (`20 [milli*second]`) can be shown in one unit,
// whatever each row wrote it in: `columns: name, wcetMs in milli*second`. The
// cell is the number; the header names the unit. A value in another dimension,
// or not a quantity, is an error, not a blank.
//
// A query selects elements by default. `select: relationships` selects links
// instead — the shape every clause-traceability and allocation table has, where
// a row is the edge and the columns come from both of its ends:
//
//   ```memo-query
//   select: relationships
//   kind: conformsTo
//   where: target.package == "memo_artifacts_standards_iec_62304"
//   columns: source, target.clauseNumber, target.title
//   ```
//
// The block is replaced with rendered markdown (table / list / matrix / grouped).
// Reuses QueryContext from query-engine.ts so all model access is consistent.
// ─────────────────────────────────────────────────────────────────────────────

import { unitTable, convertQuantity, parseQuantity } from '@memoarchitect/tools';
import type { QueryContext } from './query-engine.js';
import { interfacesDocument } from '../analysis/interfaces-document.js';
import { exchangesDocument } from '../analysis/spectra-document.js';
import { diagramEmbedFromQuery, diagramNote, diagramTextMarkdown, resolveDiagramRef } from './diagram-embed.js';
import {
    MemoQueryError, executeQuery as selectRows, htmlCommentRanges, interfacesLayoutOf, isCommentedOut, parseColumn, parseMemoQuery, enumInWords,
    resolveColumns, rowField, selectsDiagram, selectsExchanges, selectsInterfaces, selectsRelationships, validateExchangesSpec, validateInterfacesSpec,
    validateQuerySpec as validateRows, type MemoQuerySpec, type QueryRow, type RowContext,
} from './query-rows.js';
import { executeGqlQuery, formatGqlResult, parseGqlQuery, type GqlDisplayFormat } from './gql-engine.js';

export * from './query-rows.js';
export * from './gql-engine.js';

/** The problems with the units a block's columns name, read against the library's unit table. */
function unitProblems(spec: MemoQuerySpec): string[] {
    if (selectsInterfaces(spec) || selectsExchanges(spec) || selectsDiagram(spec)) return [];
    return resolveColumns(spec).flatMap(column => {
        const { unit } = parseColumn(column);
        if (unit === undefined) return [];
        try { parseQuantity(`1 [${unit}]`); return []; } catch (e) { return [`column \`${column}\` — ${e instanceof Error ? e.message : String(e)}`]; }
    });
}

/** `validateQuerySpec` of query-rows.ts, and the units its columns name. */
export function validateQuerySpec(spec: MemoQuerySpec): string[] {
    return [...validateRows(spec), ...unitProblems(spec)];
}

/** The rows a block selects. Throws when any of it cannot be done as written. */
export function executeQuery(spec: MemoQuerySpec, ctx: RowContext, source?: string): QueryRow[] {
    const problems = validateQuerySpec(spec);
    if (problems.length > 0) throw new MemoQueryError(problems.join('; '), source);
    return selectRows(spec, ctx, source);
}

// ─── Render query results as markdown ─────────────────────────────────────────

export function renderQueryResult(
    spec: MemoQuerySpec,
    rows: QueryRow[],
    ctx: QueryContext,
): string {
    const display = spec.display || 'table';
    // None is a count too: "0 hazards" is an answer, unless the author wrote what to say instead.
    if (rows.length === 0 && (spec.empty || display !== 'count')) {
        return `\n_${spec.empty || 'No results found.'}_\n`;
    }

    const read = (row: QueryRow, field: string) => rowField(row, field, ctx);

    switch (display) {
        case 'table': return renderTable(spec, rows, read);
        case 'list': return renderList(spec, rows, read);
        case 'grouped': return renderGrouped(spec, rows, read);
        case 'matrix': return renderMatrix(spec, rows, read);
        case 'count': return spec.label
            ? `\n**${spec.label}:** ${rows.length}\n`
            : `\n**${rows.length}** ${spec.kind || (selectsRelationships(spec) ? 'relationships' : 'elements')}\n`;
        case 'metric': return renderMetric(spec, rows, read);
        default: return renderTable(spec, rows, read);
    }
}

/** Read one field off one row — the only way the renderers touch a row. */
type ReadField = (row: QueryRow, field: string) => unknown;

/** A quantity's number in `unit`, trimmed of floating-point noise. */
function inUnit(value: string, unit: string, field: string): string {
    try {
        return String(convertQuantity(value, unit, unitTable()));
    } catch (e) {
        throw new MemoQueryError(`column \`${field}\`: ${e instanceof Error ? e.message : String(e)}`);
    }
}

function renderTable(spec: MemoQuerySpec, rows: QueryRow[], read: ReadField): string {
    const cols = resolveColumns(spec).map(parseColumn);
    const header = '| ' + cols.map(c => columnHeader(c.field) + (c.unit ? ` (${c.unit})` : '')).join(' | ') + ' |';
    const sep = '| ' + cols.map(() => '---').join(' | ') + ' |';
    const body = rows.map(row => {
        const cells = cols.map(c => {
            const val = read(row, c.field);
            if (!val) return '—';
            const text = c.unit ? inUnit(String(val), c.unit, c.field) : enumInWords(String(val));
            return text.replace(/\|/g, '\\|');
        });
        return '| ' + cells.join(' | ') + ' |';
    });
    return '\n' + [header, sep, ...body].join('\n') + '\n';
}

function renderList(spec: MemoQuerySpec, rows: QueryRow[], read: ReadField): string {
    const line = (row: QueryRow) => selectsRelationships(spec)
        ? `- **${read(row, 'source')}** → **${read(row, 'target')}** _(${read(row, 'type')})_`
        : `- **${read(row, 'name')}** _(${read(row, 'kind')})_ — ${read(row, 'doc') || read(row, 'layer') || ''}`;
    return '\n' + rows.map(line).join('\n') + '\n';
}

function renderGrouped(spec: MemoQuerySpec, rows: QueryRow[], read: ReadField): string {
    const groupField = spec.group_by || (selectsRelationships(spec) ? 'type' : 'layer');
    const groups = new Map<string, QueryRow[]>();

    for (const row of rows) {
        const key = String(read(row, groupField) ?? 'Other');
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key)!.push(row);
    }

    const parts: string[] = [];
    for (const [key, group] of groups) {
        parts.push(`\n**${enumInWords(key)}** (${group.length})\n`);
        parts.push(renderTable(spec, group, read));
    }
    return parts.join('');
}

function renderMatrix(spec: MemoQuerySpec, rows: QueryRow[], read: ReadField): string {
    // Row/col breakdown by two fields
    const rowField = spec.row_kind || 'kind';
    const colField = spec.col_kind || 'layer';
    const rowVals = [...new Set(rows.map(r => String(read(r, rowField) ?? '?')))].sort();
    const colVals = [...new Set(rows.map(r => String(read(r, colField) ?? '?')))].sort();

    const header = '| | ' + colVals.map(enumInWords).join(' | ') + ' |';
    const sep = '| --- | ' + colVals.map(() => '---').join(' | ') + ' |';
    const body = rowVals.map(rv => {
        const cells = colVals.map(cv => {
            const count = rows.filter(r =>
                String(read(r, rowField) ?? '?') === rv &&
                String(read(r, colField) ?? '?') === cv
            ).length;
            return count > 0 ? String(count) : '—';
        });
        return `| **${enumInWords(rv)}** | ${cells.join(' | ')} |`;
    });
    return '\n' + [header, sep, ...body].join('\n') + '\n';
}

function renderMetric(spec: MemoQuerySpec, rows: QueryRow[], read: ReadField): string {
    const label = spec.label || 'Count';
    const value = spec.value ? rows.reduce((sum, row) => {
        const v = Number(read(row, spec.value!) ?? 0);
        return sum + (isNaN(v) ? 0 : v);
    }, 0) : rows.length;
    return `\n**${label}:** ${value}\n`;
}

function capitalize(s: string): string {
    return s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ');
}

/**
 * Header text for a column. A dotted endpoint path becomes readable words
 * ("target.clauseNumber" → "Target Clause Number"), which is why relationship
 * tables need no column aliases. Flat column headers are left exactly as they
 * were, so no existing document's tables change.
 */
function columnHeader(col: string): string {
    if (!col.includes('.')) return capitalize(col);
    return col
        .split('.')
        .map(seg => capitalize(seg.replace(/([a-z0-9])([A-Z])/g, '$1 $2')))
        .join(' ');
}

// ─── Process all memo-query blocks in a markdown string ───────────────────────

const QUERY_BLOCK_RE = /```memo-query\n([\s\S]*?)```/g;

export interface ProcessQueryOptions {
    /** Template id or path, used to make error messages locatable. */
    source?: string;
    /**
     * How to handle a block the engine cannot execute.
     * `throw` (default) fails the compile — correct for a DHF export, where
     * a wrong table is worse than no document. `annotate` renders the error into
     * the output instead, for previews where partial output beats none.
     */
    onError?: 'throw' | 'annotate';
}

/** A `select: interfaces` block, rendered by the interfaces document, the one the Architect preview uses. */
function renderInterfacesQuery(spec: MemoQuerySpec, ctx: QueryContext, where: string): string {
    const problems = validateInterfacesSpec(spec);
    if (problems.length > 0) throw new MemoQueryError(problems.join('; '), where);
    const model = ctx.modelView?.();
    if (!model) throw new MemoQueryError('`select: interfaces` needs the model view, which this caller did not provide', where);
    const result = interfacesDocument(model, {
        of: spec.of!.trim(), ...(spec.with ? { with: spec.with.trim() } : {}), ...(spec.ports ? { ports: spec.ports.trim() } : {}),
    }, { ...interfacesLayoutOf(spec), ...(typeof spec.limit === 'number' ? { limit: spec.limit } : {}) });
    if (result.error) throw new MemoQueryError(result.error, where);
    if (result.count === 0 && spec.empty) return `\n_${spec.empty}_\n`;
    return `\n${result.markdown}\n`;
}

/** A `select: exchanges` block, the same table as in the Architect preview. */
function renderExchangesQuery(spec: MemoQuerySpec, ctx: QueryContext, where: string): string {
    const problems = validateExchangesSpec(spec);
    if (problems.length > 0) throw new MemoQueryError(problems.join('; '), where);
    const model = ctx.modelView?.();
    if (!model) throw new MemoQueryError('`select: exchanges` needs the model view, which this caller did not provide', where);
    const result = exchangesDocument(model, { of: spec.of?.trim(), limit: spec.limit, foreign: ctx.foreign });
    if (result.error) throw new MemoQueryError(result.error, where);
    return result.count === 0 ? `\n_${spec.empty ?? 'No results found.'}_\n` : `\n${result.markdown}\n`;
}

/**
 * A `select: diagram` block. The picture is a note here (the command line draws
 * none); the description and elements table are the words every surface writes.
 */
function renderDiagramQuery(spec: MemoQuerySpec, ctx: QueryContext, where: string): string {
    const { embed, problems } = diagramEmbedFromQuery(spec as Record<string, unknown>);
    if (!embed) throw new MemoQueryError(problems.join('; '), where);

    const note = diagramNote(embed.ref);
    const model = ctx.modelView?.();
    // With no model view the picture is still a note an exporter may draw; nothing can be checked or described.
    if (!model) {
        if (embed.include === 'diagram') return note;
        throw new MemoQueryError('`select: diagram` needs the model view, which this caller did not provide', where);
    }
    const diagram = resolveDiagramRef(model, embed.ref);
    if (!diagram) throw new MemoQueryError(`diagram "${embed.ref}" not found`, where);
    if (embed.include === 'diagram') return note;

    const text = diagramTextMarkdown(model, diagram, embed);
    return embed.include === 'description' ? `\n\n${text}\n\n` : `${note}${text}\n\n`;
}

export function processMemoQueryBlocks(
    content: string,
    ctx: QueryContext,
    options: ProcessQueryOptions = {},
): string {
    const { source, onError = 'throw' } = options;
    const commented = htmlCommentRanges(content);
    let blockIndex = 0;

    return content.replace(QUERY_BLOCK_RE, (match, blockContent: string, offset: number) => {
        // Leave a parked block exactly as written — it is documentation of a
        // query the engine cannot run yet, not a query to run.
        if (isCommentedOut(commented, offset)) return match;
        blockIndex++;
        const where = source ? `${source} (memo-query block ${blockIndex})` : `memo-query block ${blockIndex}`;

        const spec = parseMemoQuery(blockContent);
        if (!spec) {
            if (onError === 'throw') throw new MemoQueryError('block is not valid YAML', where);
            return `\n> ⚠️ **${where}** — block is not valid YAML\n`;
        }

        try {
            if (spec.query && /^\s*MATCH\b/i.test(spec.query)) {
                const modelView = ctx.modelView?.();
                const elements = modelView?.elements ?? Object.fromEntries(ctx.allElements().map(e => [e.id, e]));
                const relationships = modelView?.relationships ?? ctx.allRelationships();
                const registries = modelView?.registries ?? { kinds: ctx.kindDefinitions?.() ?? [] };
                const gqlModel = { ...(modelView ?? {}), registries, elements, relationships } as import('@memoarchitect/tools').MemoModelDTO;
                const parsed = parseGqlQuery(spec.query);
                const hasEdges = parsed.patterns.some(p => p.edges.length > 0);
                const result = executeGqlQuery(spec.query, gqlModel);
                const format = (spec.display && spec.display !== 'metric' ? spec.display : 'table') as GqlDisplayFormat;
                return formatGqlResult(result, format, { empty: spec.empty, groupBy: spec.group_by, label: spec.label, hasEdges });
            }
            if (selectsInterfaces(spec)) return renderInterfacesQuery(spec, ctx, where);
            if (selectsExchanges(spec)) return renderExchangesQuery(spec, ctx, where);
            if (selectsDiagram(spec)) return renderDiagramQuery(spec, ctx, where);
            const elements = executeQuery(spec, ctx, where);
            return renderQueryResult(spec, elements, ctx);
        } catch (error) {
            if (onError === 'throw') throw error;
            const message = error instanceof Error ? error.message : String(error);
            return `\n> ⚠️ **${message}**\n`;
        }
    });
}
