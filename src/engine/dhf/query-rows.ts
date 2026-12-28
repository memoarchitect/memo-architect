// ─── The rows a memo-query block selects ─────────────────────────────────────
//
// Reading, checking and running a block, up to its rows. Browser-safe: the preview in the app and the exported
// document select their rows here, so they cannot disagree on what a document contains. The syntax is described
// in query-executor.ts, which renders the rows as Markdown.
// ─────────────────────────────────────────────────────────────────────────────

import { indexKinds, kindConformsTo, toModelType, type KindDefinitionDTO, type MemoElement, type MemoRelationship } from '@memoarchitect/tools/browser';
import type { QueryContext } from './query-engine.js';
import * as yaml from 'yaml';
import { interfacesLayout } from '../analysis/interfaces-document.js';
import { diagramEmbedFromQuery, type DiagramInclude } from './diagram-embed.js';

/** What selecting rows reads from a model: the element and link queries of a `QueryContext`, and no more. */
export type RowContext = Pick<QueryContext, 'allElements' | 'elementsByKinds' | 'element' | 'elementName'
    | 'allRelationships' | 'relationshipsByType' | 'related' | 'outgoing' | 'incoming' | 'kindConforms' | 'kindsRead'>;

// ─── Query Block Schema ───────────────────────────────────────────────────────

/** What a query selects. Relationship rows carry `source.*` / `target.*` paths. */
export type QuerySelect = 'elements' | 'relationships' | 'interfaces' | 'exchanges' | 'diagram';

/** One row of a result set — an element, or a relationship under `select: relationships`. */
export type QueryRow = MemoElement | MemoRelationship;

export interface MemoQuerySpec {
    /**
     * What the rows are. `elements` (the default) selects model elements and
     * `kind:` names element definitions; `relationships` selects links and
     * `kind:` names relationship types.
     */
    select?: QuerySelect;
    /** Element kind(s), each with every kind that specializes it — or relationship type(s) under `select: relationships` */
    kind?: string | string[];
    /** Element kind(s) to leave out, each with every kind that specializes it. */
    except?: string | string[];
    /** Filter expression: "field op value" (==, !=, contains), or "kind is Kind" for a kind and its specializations */
    where?: string;
    /** Traverse relationships: "outgoing|incoming <relType>", further steps after `then` */
    traverse?: string;
    /** ISO GQL / openCypher graph query (`MATCH ... [WHERE ...] RETURN ...`). */
    query?: string;
    /** Output display format (`auto` chooses table, graph, chart, or count based on the returned data shape). */
    display?: 'auto' | 'table' | 'list' | 'matrix' | 'grouped' | 'cards' | 'graph' | 'chart' | 'bar' | 'line' | 'count' | 'metric' | 'json' | 'csv';
    /** Columns to include (for table/grouped) */
    columns?: string | string[];
    /** Sort field */
    sort?: string;
    /** Message when result is empty */
    empty?: string;
    /** Group by field (for grouped display) */
    group_by?: string;
    /** Max rows to show (default: unlimited) */
    limit?: number;
    /** For matrix: row kind and column kind */
    row_kind?: string;
    col_kind?: string;
    /** For metric: label + value field */
    label?: string;
    value?: string;
    /** `select: interfaces`: the part whose boundary is asked about (a qualified id). `select: exchanges`: the scope or system, when not each one. */
    of?: string;
    /** `select: interfaces`: only the interfaces to this part. */
    with?: string;
    /** `select: interfaces`: only interfaces with an end in this port family (a port definition under the root). */
    ports?: string;
    /** `select: interfaces`: which sections, in order (overview, ports, port-details, connected-parts, open-items). */
    sections?: string | string[];
    /** `select: interfaces`: how port details are grouped (`type`, the default, or `none`). */
    group?: string;
    /** `select: diagram`: diagram id, shortId, or name. */
    ref?: string;
    /** `select: diagram`: what to include — `diagram` (default), `both`, `description`, or `full`. */
    include?: DiagramInclude;
    /** `select: diagram`: whether to show the diagram title/caption (default true). */
    caption?: boolean;
    /** `select: diagram`: optional preview height in pixels. */
    height?: number;
}

/** The columns a block shows: the ones it names, or the usual ones for its rows. */
export function resolveColumns(spec: MemoQuerySpec): string[] {
    if (spec.columns) {
        if (Array.isArray(spec.columns)) return spec.columns;
        return spec.columns.split(',').map(c => c.trim());
    }
    // A relationship row has no name/layer of its own; what it has is two ends.
    return selectsRelationships(spec)
        ? ['source', 'type', 'target']
        : ['name', 'kind', 'layer', 'doc'];
}

/** A column is a field, optionally shown in one unit: `wcetMs in milli*second`. */
export function parseColumn(column: string): { field: string; unit?: string } {
    const m = column.match(/^(\S+)\s+in\s+(.+)$/i);
    return m ? { field: m[1], unit: m[2].trim() } : { field: column };
}

// ─── Parse a memo-query block ─────────────────────────────────────────────────

export function parseMemoQuery(blockContent: string): MemoQuerySpec | null {
    try {
        const parsed = yaml.parse(blockContent);
        if (typeof parsed !== 'object' || parsed === null) return null;
        return parsed as MemoQuerySpec;
    } catch {
        return null;
    }
}

// ─── Strict validation ────────────────────────────────────────────────────────
//
// A query directive this engine does not understand must never be ignored.
// `where:` used to fall through to `return elements` when no pattern matched,
// so a filter the parser could not read produced the FULL, unfiltered set —
// a compliance table that looks authoritative and is not. Everything below
// exists to turn that class of silence into an error.
//
// Validation is deliberately separate from execution so the DHF template lint can
// check a template without loading a model.
// ──────────────────────────────────────────────────────────────────────────────

/** A query directive that cannot be executed as written. */
export class MemoQueryError extends Error {
    constructor(message: string, readonly source?: string) {
        super(source ? `${source}: ${message}` : message);
        this.name = 'MemoQueryError';
    }
}

const KNOWN_KEYS = new Set([
    'select', 'kind', 'except', 'where', 'traverse', 'display', 'columns', 'sort', 'empty',
    'group_by', 'limit', 'row_kind', 'col_kind', 'label', 'value',
]);

const KNOWN_DISPLAYS = new Set(['table', 'list', 'matrix', 'grouped', 'count', 'metric']);

const KNOWN_SELECTS = new Set<QuerySelect>(['elements', 'relationships', 'interfaces', 'exchanges', 'diagram']);

/** What a `select: interfaces` block may say, and how it may display. */
const INTERFACE_KEYS = new Set(['select', 'of', 'with', 'ports', 'display', 'sections', 'group', 'empty', 'limit']);

/** True when this spec asks for a diagram embed (`select: diagram`). */
export function selectsDiagram(spec: MemoQuerySpec): boolean {
    return spec.select === 'diagram';
}

/** True when this spec asks for interfaces (`select: interfaces`), which the interfaces document renders. */
export function selectsInterfaces(spec: MemoQuerySpec): boolean {
    return spec.select === 'interfaces';
}

const EXCHANGE_KEYS = new Set(['select', 'of', 'empty', 'limit']);

/** True when this spec asks for what crosses the links of a system (`select: exchanges`). */
export function selectsExchanges(spec: MemoQuerySpec): boolean {
    return spec.select === 'exchanges';
}

/** The problems with a `select: exchanges` block, checked without a model. */
export function validateExchangesSpec(spec: MemoQuerySpec): string[] {
    const problems = Object.keys(spec).filter(key => !EXCHANGE_KEYS.has(key)).map(key => `\`${key}:\` does not apply to \`select: exchanges\` (known: ${[...EXCHANGE_KEYS].sort().join(', ')})`);
    if (spec.of !== undefined && (typeof spec.of !== 'string' || !spec.of.trim())) problems.push('`of:` must be the qualified id of a security assessment scope or a system');
    if (spec.limit !== undefined && !(Number.isInteger(spec.limit) && spec.limit > 0)) problems.push('`limit:` must be a whole number above 0');
    return problems;
}

/** The layout a `select: interfaces` block asks for; `sections:` may be a list or a comma-separated line. */
export function interfacesLayoutOf(spec: MemoQuerySpec) {
    const value = (v: unknown) => (v === undefined || v === null ? undefined : Array.isArray(v) ? v.join(',') : String(v));
    return interfacesLayout(key => value((spec as Record<string, unknown>)[key]));
}

/** The problems with a `select: interfaces` block, checked without a model. */
export function validateInterfacesSpec(spec: MemoQuerySpec): string[] {
    const problems: string[] = [];
    for (const key of Object.keys(spec)) {
        if (!INTERFACE_KEYS.has(key)) problems.push(`\`${key}:\` does not apply to \`select: interfaces\` (known: ${[...INTERFACE_KEYS].sort().join(', ')})`);
    }
    if (typeof spec.of !== 'string' || !spec.of.trim()) problems.push('`select: interfaces` needs `of:`, the qualified id of a part');
    if (spec.with !== undefined && (typeof spec.with !== 'string' || !spec.with.trim())) problems.push('`with:` must be the qualified id of a part');
    if (spec.ports !== undefined && (typeof spec.ports !== 'string' || !spec.ports.trim())) problems.push('`ports:` must name a port family (a port definition)');
    problems.push(...interfacesLayoutOf(spec).problems.map(p => `interfaces: ${p}`));
    return problems;
}

/** True when this spec's rows are relationships rather than elements. */
export function selectsRelationships(spec: MemoQuerySpec): boolean {
    return spec.select === 'relationships';
}

/**
 * Fields a relationship row answers without consulting its attribute map.
 *
 * `source` and `target` are the endpoint *names*, which is what a table column
 * wants; `source.<field>` / `target.<field>` reach the endpoint element itself.
 */
export const RELATIONSHIP_FIELDS = new Set([
    'id', 'type', 'kind', 'source', 'target', 'sourceId', 'targetId',
    'sourceEnd', 'targetEnd', 'file', 'flowItem',
]);

/** The `source` / `target` prefix of a dotted path, or undefined if it has none. */
export function endpointOf(field: string): 'source' | 'target' | undefined {
    const dot = field.indexOf('.');
    if (dot === -1) return undefined;
    const head = field.slice(0, dot);
    return head === 'source' || head === 'target' ? head : undefined;
}

/** Comparison operators the filter engine can actually evaluate. */
export type WhereOperator = '==' | '!=' | 'contains' | 'is';

export interface WhereClause {
    field: string;
    op: WhereOperator;
    value: string;
}

const WHERE_PATTERNS: Array<{ re: RegExp; op: WhereOperator }> = [
    { re: /^([\w.]+)\s*==\s*["']?([^"']*)["']?$/, op: '==' },
    { re: /^([\w.]+)\s*!=\s*["']?([^"']*)["']?$/, op: '!=' },
    { re: /^([\w.]+)\s+contains\s+["']?([^"']*)["']?$/i, op: 'contains' },
    { re: /^((?:source\.|target\.)?kind)\s+is\s+["']?(\w+)["']?$/, op: 'is' },
];

/**
 * Parse a `where:` expression, or return null if this engine cannot evaluate it.
 *
 * Only a single comparison is supported. Boolean composition, parenthesised
 * groups and `starts with` are all unsupported — callers must treat null as an
 * error, never as "no filter". A dotted endpoint path (`target.layer`) parses,
 * but means nothing to an element query; `validateQuerySpec` rejects it there.
 */
export function parseWhereClause(where: string): WhereClause | null {
    const expr = where.trim();
    for (const { re, op } of WHERE_PATTERNS) {
        const m = expr.match(re);
        if (m) return { field: m[1], op, value: m[2] };
    }
    return null;
}

// ─── Enum-qualified values ────────────────────────────────────────────────────
//
// `builder.ts` stores an enum attribute as the reference the author wrote, and
// every enum-typed attribute in the ontology and its exemplars is written
// qualified — the model holds `"RequirementTypeKind::software"`, never `"software"`.
// So the qualified form is THE spelling, and a template writes
// `where: requirementType == "RequirementTypeKind::software"`.
//
// Comparison is exact. The alternative — accepting the bare member name too —
// buys two spellings for one value, which is the defect this area exists to
// remove, and it costs the reader the only clue to which enum is meant:
// `criticality == "high"` and `severity == "high"` are indistinguishable,
// `CriticalityKind::high` is not.
//
// Exact comparison alone would resurrect the silent failure, though: a bare
// value simply matches nothing and the section renders its `empty:` message.
// So a bare value that IS a member of the enum actually stored on that field is
// an error naming the qualified spelling — the filter is not evaluated on a
// guess. Same rule as everywhere else here: fail, never quietly narrow.
// ─────────────────────────────────────────────────────────────────────────────

/** The member name of an enum reference: `RequirementTypeKind::software` → `software`. */
export function unqualifyEnum(value: string): string {
    const sep = value.lastIndexOf('::');
    return sep === -1 ? value : value.slice(sep + 2);
}

/**
 * The qualified value stored on the compared field whose member name is
 * `queryValue`, if any row has one — i.e. the spelling the author meant to
 * write. Reads through the row's own field resolver so it works the same for a
 * relationship endpoint (`target.requirementType`) as for an element.
 */
function qualifiedSpellingOf<T>(rows: T[], read: (row: T) => unknown, queryValue: string): string | undefined {
    if (queryValue.includes('::')) return undefined;
    for (const row of rows) {
        const stored = String(read(row) ?? '');
        if (stored.includes('::') && unqualifyEnum(stored) === queryValue) return stored;
    }
    return undefined;
}

/** Explain why a `where:` expression is unsupported, for an actionable message. */
function diagnoseWhere(where: string): string {
    const expr = where.trim();
    if (/\b(and|or)\b/i.test(expr)) {
        return 'boolean composition (`and` / `or`) is not supported — use a single comparison, or narrow with `kind:`';
    }
    if (/\bstarts with\b|\bends with\b|\bmatches\b/i.test(expr)) {
        return 'only `==`, `!=`, `contains` and `is` are supported';
    }
    return 'expected `field == value`, `field != value`, `field contains value`, or `kind is Kind`';
}

/**
 * Why a dotted path cannot be used here, or undefined when it can.
 *
 * Dotted paths exist for relationship rows, which have no useful flat fields of
 * their own: everything a compliance table wants to show lives on one of the two
 * ends. An element row has no ends, so a dotted path there is a query that will
 * render "—" in every cell — the silence this engine exists to turn into errors.
 */
function diagnoseDottedPath(path: string, relationships: boolean): string | undefined {
    if (!path.includes('.')) return undefined;
    if (!relationships) {
        return 'a dotted path names a relationship endpoint, and this query selects elements — add `select: relationships`';
    }
    if (!endpointOf(path)) {
        return 'a dotted path must start with `source.` or `target.`';
    }
    return undefined;
}

/** The directives of a block that are not among the known ones. */
export function unknownDirectives(spec: MemoQuerySpec, known: ReadonlySet<string>): string[] {
    return Object.keys(spec).filter(key => !known.has(key))
        .map(key => `unknown directive \`${key}:\` (known: ${[...known].sort().join(', ')})`);
}

/**
 * Validate a query spec against what the engine can execute.
 * Returns a list of human-readable problems; empty means executable.
 */
export function validateQuerySpec(spec: MemoQuerySpec): string[] {
    if (selectsInterfaces(spec)) return validateInterfacesSpec(spec);
    if (selectsExchanges(spec)) return validateExchangesSpec(spec);
    if (selectsDiagram(spec)) return diagramEmbedFromQuery(spec as Record<string, unknown>).problems;
    const problems = unknownDirectives(spec, KNOWN_KEYS);
    const relationships = selectsRelationships(spec);

    if (spec.select !== undefined && !KNOWN_SELECTS.has(spec.select)) {
        problems.push(`unknown \`select: ${spec.select}\` (known: ${[...KNOWN_SELECTS].sort().join(', ')})`);
    }

    // A relationship type is stored lower-camel (`AllocatedTo` → `allocatedTo`)
    // and matched exactly, so the PascalCase name of the connection def selects
    // nothing at all. Same rule, and the same message, as `traverse:`.
    if (relationships) {
        for (const type of kindList(spec)) {
            if (/^[A-Z]/.test(type)) {
                problems.push(`\`kind: ${type}\` names a relationship type in PascalCase — use \`${pascalToCamel(type)}\``);
            }
        }
    }

    if (spec.except !== undefined) {
        if (relationships) problems.push('`except:` is about element kinds, so it cannot be combined with `select: relationships`');
        else if (exceptList(spec).length === 0) problems.push('`except:` must name the kinds to leave out');
    }

    if (spec.where !== undefined) {
        if (typeof spec.where !== 'string') {
            problems.push('`where:` must be a string');
        } else {
            const clause = parseWhereClause(spec.where);
            if (!clause) {
                problems.push(`cannot evaluate \`where: ${spec.where}\` — ${diagnoseWhere(spec.where)}`);
            } else {
                const why = diagnoseDottedPath(clause.field, relationships);
                if (why) problems.push(`cannot evaluate \`where: ${spec.where}\` — ${why}`);
            }
        }
    }

    if (spec.sort !== undefined) {
        if (typeof spec.sort !== 'string') {
            problems.push('`sort:` must be a string');
        } else if (/\s/.test(spec.sort.trim())) {
            problems.push(`cannot evaluate \`sort: ${spec.sort}\` — only a bare field name is supported (no \`asc\`/\`desc\`)`);
        } else {
            const why = diagnoseDottedPath(spec.sort.trim(), relationships);
            if (why) problems.push(`cannot evaluate \`sort: ${spec.sort}\` — ${why}`);
        }
    }

    for (const col of resolveColumns(spec)) {
        if (/\s+as\s+/i.test(col)) {
            problems.push(`column \`${col}\` uses an alias — \`as\` is not supported`);
            continue;
        }
        const { field } = parseColumn(col);
        const why = diagnoseDottedPath(field, relationships);
        if (why) problems.push(`column \`${col}\` — ${why}`);
    }

    if (spec.group_by !== undefined) {
        const why = diagnoseDottedPath(String(spec.group_by), relationships);
        if (why) problems.push(`\`group_by: ${spec.group_by}\` — ${why}`);
    }

    if (spec.display !== undefined && !KNOWN_DISPLAYS.has(spec.display)) {
        problems.push(`unknown \`display: ${spec.display}\` (known: ${[...KNOWN_DISPLAYS].sort().join(', ')})`);
    }

    if (spec.traverse !== undefined) {
        if (relationships) {
            // Traversal walks *from* an element along an edge. The rows here are
            // already the edges, so there is nothing to walk from — rather than
            // pick an end silently, say so.
            problems.push('`traverse:` selects elements reached from a seed, so it cannot be combined with `select: relationships`');
        } else for (const step of traverseSteps(String(spec.traverse))) {
            const parts = step.split(/\s+/);
            if (parts.length !== 2 || !['outgoing', 'incoming'].includes(parts[0])) {
                problems.push(`cannot evaluate \`traverse: ${spec.traverse}\` — expected \`outgoing <relType>\` or \`incoming <relType>\`, further steps after \`then\``);
                break;
            }
            if (parts[1] !== '*' && /^[A-Z]/.test(parts[1])) {
                problems.push(`\`traverse: ${spec.traverse}\` names a relationship type in PascalCase — use \`${pascalToCamel(parts[1])}\``);
            }
        }
    }

    return problems;
}

/** `kind:` as a list, whichever of the two spellings the block used. */
export function kindList(spec: MemoQuerySpec): string[] {
    if (spec.kind === undefined) return [];
    return Array.isArray(spec.kind) ? spec.kind : [spec.kind];
}

/** `except:` as a list, in the same two spellings. */
export function exceptList(spec: MemoQuerySpec): string[] {
    return [spec.except ?? []].flat().filter(kind => typeof kind === 'string' && kind !== '');
}

const pascalToCamel = toModelType;

/** `incoming satisfiedBy then outgoing verifiedBy` as its steps. */
const traverseSteps = (traverse: string): string[] => traverse.trim().split(/\s+then\s+/);

// ─── Commented-out blocks ─────────────────────────────────────────────────────
//
// A template may park a query it cannot run yet inside an HTML comment, with a
// visible TODO beside it — the honest way to ship a section whose query shape
// the engine does not support yet. A commented block renders nothing, so it
// must neither be executed nor linted; otherwise "park it until the engine
// catches up" is not available and the alternative is a table that renders
// empty and reads like a clean audit.
// ─────────────────────────────────────────────────────────────────────────────

const HTML_COMMENT_RE = /<!--[\s\S]*?-->/g;

/** Character ranges of the HTML comments in `content`. */
export function htmlCommentRanges(content: string): Array<[number, number]> {
    const ranges: Array<[number, number]> = [];
    for (const m of content.matchAll(HTML_COMMENT_RE)) {
        ranges.push([m.index!, m.index! + m[0].length]);
    }
    return ranges;
}

export function isCommentedOut(ranges: Array<[number, number]>, offset: number): boolean {
    return ranges.some(([start, end]) => offset >= start && offset < end);
}

/** Throw if the spec cannot be executed as written. */
export function assertExecutable(spec: MemoQuerySpec, source?: string): void {
    const problems = validateQuerySpec(spec);
    if (problems.length > 0) {
        throw new MemoQueryError(problems.join('; '), source);
    }
}

type SpecializedKind = Pick<KindDefinitionDTO, 'name' | 'superType' | 'additionalSuperTypes' | 'isAbstract'>;

/** The kinds a query on `kind` reads (`QueryContext.kindsRead`). */
export function kindsRead(kind: string, definitions: readonly SpecializedKind[], index = indexKinds([...definitions] as KindDefinitionDTO[])): readonly string[] {
    return [kind, ...definitions.filter(({ name }) => name !== kind && kindConformsTo(name, kind, index)).map(({ name }) => name)];
}

// ─── Execute a query against the model context ────────────────────────────────

export function executeQuery(spec: MemoQuerySpec, ctx: RowContext, source?: string): QueryRow[] {
    assertExecutable(spec, source);

    return selectsRelationships(spec)
        ? executeRelationshipQuery(spec, ctx)
        : executeElementQuery(spec, ctx);
}

function executeElementQuery(spec: MemoQuerySpec, ctx: RowContext): MemoElement[] {
    // 1. Select by kind(s)
    // Kinds that overlap (`[MemoPort, PhysicalPort]`) give an element once.
    let elements = spec.kind
        ? ctx.elementsByKinds([...new Set(kindList(spec).flatMap(kind => ctx.kindsRead?.(kind) ?? [kind]))])
        : ctx.allElements();
    if (spec.except) {
        const conforms = ctx.kindConforms;
        if (!conforms) throw new MemoQueryError('`except:` needs the kinds the model was built with');
        const left = exceptList(spec);
        elements = elements.filter(({ kind }) => !left.some(base => conforms(kind, base)));
    }

    // 2. Apply where filter
    if (spec.where) elements = applyFilter(elements, spec.where, ctx);

    // 3. Traverse relationships
    if (spec.traverse) {
        for (const step of traverseSteps(spec.traverse)) elements = applyTraverse(elements, step, ctx);
    }

    // 4. Sort
    if (spec.sort) elements = sortRows(elements, spec.sort, el => rowField(el, spec.sort!, ctx));

    // 5. Limit
    if (spec.limit && spec.limit > 0) elements = elements.slice(0, spec.limit);

    return elements;
}

/**
 * Rows are the links themselves.
 *
 * `kind:` names relationship types here, resolved through the same lower-camel
 * index the builder writes (`AllocatedTo` → `allocatedTo`) — the PascalCase
 * spelling is rejected in validation rather than silently matching nothing.
 */
function executeRelationshipQuery(spec: MemoQuerySpec, ctx: RowContext): MemoRelationship[] {
    let rels = spec.kind
        ? kindList(spec).flatMap(type => ctx.relationshipsByType(type))
        : ctx.allRelationships();

    if (spec.where) rels = applyFilter(rels, spec.where, ctx);
    if (spec.sort) rels = sortRows(rels, spec.sort, rel => getRelField(rel, spec.sort!, ctx));
    if (spec.limit && spec.limit > 0) rels = rels.slice(0, spec.limit);

    return rels;
}

function sortRows<T>(rows: T[], _field: string, read: (row: T) => unknown): T[] {
    // Numeric-aware, because the fields documents sort on are numbered: clause
    // "14" belongs after "9", and "REQ-CS-2" before "REQ-CS-10". Plain
    // lexicographic ordering put clause 14 at the top of a conformance matrix,
    // which reads as a broken table long before anyone works out why.
    return [...rows].sort((a, b) =>
        String(read(a) ?? '').localeCompare(String(read(b) ?? ''), undefined, { numeric: true }));
}

function applyFilter<T extends QueryRow>(rows: T[], where: string, ctx: RowContext): T[] {
    const clause = parseWhereClause(where);
    // Never fall through to the unfiltered set: a filter the engine cannot read
    // must fail, not quietly widen the result to everything.
    if (!clause) throw new MemoQueryError(`cannot evaluate \`where: ${where}\` — ${diagnoseWhere(where)}`);

    const { field, op, value } = clause;
    const read = (row: T) => rowField(row, field, ctx);

    // A bare enum member never matches, because the model stores the qualified
    // reference. Say so instead of returning an empty — or, for `!=`, a
    // complete — set that reads like a real answer.
    if (op === '==' || op === '!=') {
        const qualified = qualifiedSpellingOf(rows, read, value);
        if (qualified) {
            throw new MemoQueryError(
                `\`${field} ${op} "${value}"\` names an enum member without its enum, and the model stores `
                + `\`${qualified}\` — write \`${field} ${op} "${qualified}"\``,
            );
        }
    }

    switch (op) {
        case '==':
            return rows.filter(row => String(read(row) ?? '') === value);
        case '!=':
            return rows.filter(row => String(read(row) ?? '') !== value);
        case 'contains': {
            const lv = value.toLowerCase();
            return rows.filter(row => String(read(row) ?? '').toLowerCase().includes(lv));
        }
        // SysML conformance: the kind itself and everything that specializes it, a project's own kinds included.
        case 'is': {
            const conforms = ctx.kindConforms;
            if (!conforms) throw new MemoQueryError(`\`where: ${where}\` needs the ontology's kinds, which this model was loaded without`);
            return rows.filter(row => conforms(String(read(row) ?? ''), value));
        }
    }
}

function applyTraverse(
    seeds: MemoElement[],
    traverse: string,
    ctx: RowContext,
): MemoElement[] {
    // "outgoing mitigates" | "incoming derivedFrom" | "outgoing *"
    const parts = traverse.trim().split(/\s+/);
    const direction = (parts[0] === 'incoming' ? 'incoming' : 'outgoing') as 'outgoing' | 'incoming';
    const relType = parts[1] || '*';

    const seen = new Set<string>();
    const result: MemoElement[] = [];

    for (const seed of seeds) {
        const rels = relType === '*'
            ? (direction === 'outgoing' ? ctx.outgoing(seed.id) : ctx.incoming(seed.id))
            : ctx.related(seed.id, relType, direction);

        for (const rel of rels) {
            const targetId = direction === 'outgoing' ? rel.targetId : rel.sourceId;
            const target = ctx.element(targetId);
            if (target && !seen.has(target.id)) {
                seen.add(target.id);
                result.push(target);
            }
        }
    }

    return result;
}

function getField(el: MemoElement, field: string): unknown {
    // Built-in fields
    if (field === 'name') return el.name;
    if (field === 'id') return el.id;
    if (field === 'kind') return el.kind;
    // What the element is declared as (`constraint`, `requirement`, `state`), which `kind` is not: `kind`
    // is a MEMO kind where the element has one and the metaclass where it has not.
    if (field === 'construct') return el.construct;
    // The element that holds it: the function a constraint belongs to, the state a function runs in.
    if (field === 'owner') return el.owner ?? '';
    if (field === 'layer') return el.layer;
    // The declaring package. Structural, one per source file, and the fact that
    // says which standard a clause belongs to — the standards library is one
    // package per standard, so `target.package == "…_iec_62304"` is the exact
    // per-standard selector a clause-conformance table needs. Clause *numbers*
    // are not: "5" is a clause of seven different standards in this library.
    if (field === 'package') return el.package || '';
    if (field === 'doc' || field === 'description') return el.doc || '';
    // Try attributes map
    if (el.attributes) return el.attributes[field];
    return undefined;
}

/** True when a row is a relationship rather than an element. */
function isRelationshipRow(row: QueryRow): row is MemoRelationship {
    return 'sourceId' in row;
}

const ENUM_VALUES = /^\w+Kind::(\w+|'[^']+')(\s*,\s*\w+Kind::(\w+|'[^']+'))*$/;

/** A value as a document prints it: `ThreatCategoryKind::informationDisclosure` reads "information disclosure". */
export function enumInWords(raw: string): string {
    if (!ENUM_VALUES.test(raw)) return raw;
    return raw
        .replace(/\w+Kind::(?:'([^']+)'|(\w+))/g, (_, quoted?: string, plain?: string) => quoted ?? plain ?? '')
        .replace(/([a-z])([A-Z])/g, (_, a: string, b: string) => `${a} ${b.toLowerCase()}`);
}

/** Read `field` off a row, whichever kind of row it is. */
export function rowField(row: QueryRow, field: string, ctx: RowContext): unknown {
    if (isRelationshipRow(row)) return getRelField(row, field, ctx);
    return field === COMPONENT ? componentOf(row, ctx)?.name : getField(row, field);
}

/** The field that names the part an element sits in: for a port, the component it is a port of. */
const COMPONENT = 'component';

/**
 * The nearest part that holds an element, past the ports it may be nested in. A port declared beside the parts has no
 * owner of its own: the part that takes it in is at the other end of a `composes` link.
 */
function componentOf(el: MemoElement, ctx: RowContext): MemoElement | undefined {
    const seen = new Set<string>();
    for (let at: MemoElement | undefined = el; at && !seen.has(at.id);) {
        seen.add(at.id);
        const owner: MemoElement | undefined = at.owner ? ctx.element(at.owner) : undefined;
        const composer: MemoRelationship | undefined = ctx.related(at.id, 'composes', 'incoming')[0];
        const holder: MemoElement | undefined = owner && owner.construct !== 'package' ? owner
            : composer && ctx.element(composer.sourceId);
        if (holder && holder.construct !== 'port') return holder;
        at = holder;
    }
    return undefined;
}

/** A component's name, followed by as many of the parts above it as tell it from the others of that name. */
function componentLabels(holders: readonly MemoElement[], ctx: RowContext): Map<string, string> {
    const path = (holder: MemoElement) => {
        const names: string[] = [];
        const seen = new Set<string>();
        for (let at: MemoElement | undefined = holder; at && !seen.has(at.id); at = componentOf(at, ctx)) {
            seen.add(at.id);
            names.push(at.name);
        }
        return names;
    };
    const labels = new Map<string, string>();
    for (const name of new Set(holders.map(holder => holder.name))) {
        const same = holders.filter(holder => holder.name === name);
        const paths = same.map(path);
        const longest = Math.max(...paths.map(names => names.length));
        const cut = (names: string[], depth: number) => names.slice(1, depth).join(' in ');
        let depth = 1;
        while (depth < longest && new Set(paths.map(names => cut(names, depth))).size < same.length) depth++;
        const told = new Set(paths.map(names => cut(names, depth))).size === same.length;
        same.forEach((holder, i) => {
            const above = told ? cut(paths[i], depth) : holder.id;
            labels.set(holder.id, same.length > 1 && above ? `${holder.name} (${above})` : holder.name);
        });
    }
    return labels;
}

/**
 * The rows of a `display: grouped` block, by its `group_by:` field. Components are kept apart by id, listed by name,
 * and two of one name are told apart by what holds them.
 */
export function groupRows(spec: MemoQuerySpec, rows: readonly QueryRow[], ctx: RowContext): { label: string; rows: QueryRow[] }[] {
    const field = spec.group_by || (selectsRelationships(spec) ? 'type' : 'layer');
    const groups = new Map<string, { label: string; rows: QueryRow[]; holder?: MemoElement }>();
    for (const row of rows) {
        const holder = field === COMPONENT && !isRelationshipRow(row) ? componentOf(row, ctx) : undefined;
        const label = holder ? holder.name : String(rowField(row, field, ctx) ?? (field === COMPONENT ? 'In no component' : 'Other'));
        const key = holder?.id ?? label;
        const group = groups.get(key);
        if (group) group.rows.push(row);
        else groups.set(key, { label, rows: [row], ...(holder ? { holder } : {}) });
    }
    const list = [...groups.values()];
    if (field === COMPONENT) {
        const labels = componentLabels(list.flatMap(group => group.holder ?? []), ctx);
        for (const group of list) if (group.holder) group.label = labels.get(group.holder.id)!;
        list.sort((a, b) => Number(!a.holder) - Number(!b.holder) || a.label.localeCompare(b.label));
    }
    return list.map(({ label, rows: members }) => ({ label, rows: members }));
}

/**
 * Read a field off a relationship.
 *
 * Bare `source` / `target` are the endpoint names, which is what a table cell
 * wants. `source.<field>` / `target.<field>` resolve the endpoint element and
 * read the field off it — the reason relationship rows need dotted paths at
 * all, since a link carries almost nothing on itself.
 */
function getRelField(rel: MemoRelationship, field: string, ctx: RowContext): unknown {
    const endpoint = endpointOf(field);
    if (endpoint) {
        const el = ctx.element(endpoint === 'source' ? rel.sourceId : rel.targetId);
        return el ? getField(el, field.slice(field.indexOf('.') + 1)) : undefined;
    }

    switch (field) {
        case 'source': return ctx.elementName(rel.sourceId);
        case 'target': return ctx.elementName(rel.targetId);
        case 'id': return rel.id;
        // `kind` is the element word for "what is this"; a template that writes
        // it against a link means the link's type, and answering is kinder than
        // rendering a dash.
        case 'kind':
        case 'type': return rel.type;
        case 'sourceId': return rel.sourceId;
        case 'targetId': return rel.targetId;
        case 'sourceEnd': return rel.sourceEnd;
        case 'targetEnd': return rel.targetEnd;
        case 'file': return rel.file;
        case 'flowItem': return rel.flowItem;
        default: return rel.attributes?.[field];
    }
}
