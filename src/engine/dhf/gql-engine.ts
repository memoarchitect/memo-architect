// ─── In-memory ISO GQL / openCypher Query Engine ─────────────────────────────
//
// Parses and evaluates a strict subset of ISO GQL / openCypher directly over
// MemoModelDTO (or MemoModel) in TypeScript — works identically in the CLI
// and in the browser. Unrecognized syntax throws `GqlQueryError` rather than
// silently returning an unfiltered table.
//
// Supported grammar:
//   MATCH (a:KindA)-[r:RelType]->(b:KindB)[-[:Rel2]->(c:KindC)...]
//   [WHERE <boolean expression with =, !=, <, <=, >, >=, CONTAINS, STARTS WITH,
//          ENDS WITH, IS NULL, IS NOT NULL, AND, OR, NOT, $param>]
//   RETURN [DISTINCT] <proj> [AS <Alias>], ...
//   [ORDER BY <col> [ASC|DESC]]
//   [LIMIT <n>]
//
// COUNT(r) counts each element or link once, COUNT(r.attribute) those that have a value,
// COUNT(DISTINCT r.attribute) the different values and COUNT(*) the rows.
// As in ISO GQL, a comparison with a missing value is neither true nor false, so it selects nothing.
//
// A name that nothing declares is an error: an empty table would read as if the model had none.
//
// Node labels respect ontology specialization (`kindConformsTo`), so
// `(r:Requirement)` matches `SafetyRequirement`, `SystemRequirement`, etc.
// ─────────────────────────────────────────────────────────────────────────────

import {
    indexKinds, kindAttributes, kindConformsTo,
    type KindDefinitionDTO, type MemoElement, type MemoModelDTO, type MemoRelationship,
} from '@memoarchitect/tools/browser';
import { MemoQueryError, unknownDirectives, type MemoQuerySpec } from './query-rows.js';

export class GqlQueryError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'GqlQueryError';
    }
}

export type GqlDisplayFormat =
    | 'auto'
    | 'table'
    | 'list'
    | 'grouped'
    | 'matrix'
    | 'cards'
    | 'graph'
    | 'chart'
    | 'bar'
    | 'line'
    | 'count'
    | 'json'
    | 'csv';

export interface GqlNodePattern {
    variable: string;
    label?: string;
}

export interface GqlEdgePattern {
    variable?: string;
    type?: string;
    direction: 'out' | 'in' | 'both';
}

export interface GqlPathPattern {
    nodes: GqlNodePattern[];
    edges: GqlEdgePattern[];
}

export interface GqlReturnItem {
    expr: string;
    alias: string;
    aggregate?: 'count';
    /** `COUNT(DISTINCT …)`. */
    distinct?: boolean;
}

export interface ParsedGqlQuery {
    patterns: GqlPathPattern[];
    where?: string;
    distinct: boolean;
    returns: GqlReturnItem[];
    orderBy?: { field: string; desc: boolean };
    limit?: number;
}

export interface GqlQueryResult {
    columns: string[];
    rows: Record<string, string | number | boolean | null>[];
}

export interface GqlFormatOptions {
    empty?: string;
    groupBy?: string;
    label?: string;
    title?: string;
    /** Hint from the query AST (true when MATCH included at least one relationship hop). */
    hasEdges?: boolean;
}

// ─── Parser ──────────────────────────────────────────────────────────────────

function splitTopLevel(input: string, sep: string): string[] {
    const parts: string[] = [];
    let depth = 0;
    let quote: string | null = null;
    let start = 0;
    for (let i = 0; i < input.length; i++) {
        const ch = input[i];
        if (quote) {
            if (ch === '\\') { i++; continue; }
            if (ch === quote) quote = null;
            continue;
        }
        if (ch === "'" || ch === '"') { quote = ch; continue; }
        if (ch === '(' || ch === '[') depth++;
        else if (ch === ')' || ch === ']') depth--;
        else if (depth === 0 && input.slice(i, i + sep.length) === sep) {
            parts.push(input.slice(start, i).trim());
            start = i + sep.length;
            i += sep.length - 1;
        }
    }
    const tail = input.slice(start).trim();
    if (tail) parts.push(tail);
    return parts;
}

function parseNodePattern(raw: string): GqlNodePattern {
    const inner = raw.trim().replace(/^\(/, '').replace(/\)$/, '').trim();
    const match = /^([A-Za-z_]\w*)?(?:\s*:\s*([A-Za-z_]\w*))?$/.exec(inner);
    if (!match || (!match[1] && !match[2])) {
        throw new GqlQueryError(`Invalid node pattern "${raw}". Expected "(var)" or "(var:Kind)".`);
    }
    return { variable: match[1] ?? `_n${Math.random().toString(36).slice(2, 6)}`, label: match[2] };
}

function parseEdgePattern(raw: string): GqlEdgePattern {
    const trimmed = raw.trim();
    const leftArrow = trimmed.startsWith('<-');
    const rightArrow = trimmed.endsWith('->');
    const direction: GqlEdgePattern['direction'] = leftArrow && !rightArrow ? 'in' : rightArrow && !leftArrow ? 'out' : 'both';
    const bracket = /\[([^\]]*)\]/.exec(trimmed);
    if (!bracket) return { direction };
    const inner = bracket[1].trim();
    if (!inner) return { direction };
    const match = /^([A-Za-z_]\w*)?(?:\s*:\s*([A-Za-z_]\w*))?$/.exec(inner);
    if (!match) {
        throw new GqlQueryError(`Invalid relationship pattern "${raw}". Expected "-[r:Type]->" or "-[:Type]->".`);
    }
    return { variable: match[1], type: match[2], direction };
}

function parsePathPattern(raw: string): GqlPathPattern {
    const nodes: GqlNodePattern[] = [];
    const edges: GqlEdgePattern[] = [];
    let cursor = raw.trim();
    const nodeRe = /^\([^)]+\)/;
    const edgeRe = /^<?-(?:\[[^\]]*\])?->?/;
    const first = nodeRe.exec(cursor);
    if (!first) throw new GqlQueryError(`Expected a node pattern at "${cursor}".`);
    nodes.push(parseNodePattern(first[0]));
    cursor = cursor.slice(first[0].length).trim();

    while (cursor.length > 0) {
        const edge = edgeRe.exec(cursor);
        if (!edge) throw new GqlQueryError(`Expected a relationship pattern near "${cursor}".`);
        edges.push(parseEdgePattern(edge[0]));
        cursor = cursor.slice(edge[0].length).trim();

        const nextNode = nodeRe.exec(cursor);
        if (!nextNode) throw new GqlQueryError(`Expected a target node pattern near "${cursor}".`);
        nodes.push(parseNodePattern(nextNode[0]));
        cursor = cursor.slice(nextNode[0].length).trim();
    }
    return { nodes, edges };
}

export function parseGqlQuery(query: string): ParsedGqlQuery {
    const normalized = query.replace(/\s+/g, ' ').trim().replace(/;$/, '');
    if (!/^MATCH\b/i.test(normalized)) {
        throw new GqlQueryError('A graph query must start with MATCH.');
    }

    const clauses = /^MATCH\s+([\s\S]+?)(?:\s+WHERE\s+([\s\S]+?))?\s+RETURN\s+([\s\S]+?)(?:\s+ORDER\s+BY\s+([\s\S]+?))?(?:\s+LIMIT\s+(\d+))?$/i.exec(normalized);
    if (!clauses) {
        throw new GqlQueryError(`Could not parse GQL query. Expected "MATCH ... [WHERE ...] RETURN ... [ORDER BY ...] [LIMIT n]".`);
    }

    const [, matchPart, wherePart, returnPartRaw, orderPart, limitPart] = clauses;
    const patterns = splitTopLevel(matchPart, ',').map(parsePathPattern);

    let returnPart = returnPartRaw.trim();
    let distinct = false;
    if (/^DISTINCT\b/i.test(returnPart)) {
        distinct = true;
        returnPart = returnPart.replace(/^DISTINCT\s+/i, '').trim();
    }

    const returns: GqlReturnItem[] = splitTopLevel(returnPart, ',').map(item => {
        const asMatch = /^([\s\S]+?)\s+AS\s+([A-Za-z_][\w\s-]*)$/i.exec(item);
        const expr = (asMatch ? asMatch[1] : item).trim();
        const alias = (asMatch ? asMatch[2] : expr).trim().replace(/^["'`]|["'`]$/g, '');
        const countMatch = /^COUNT\s*\(\s*([^)]+)\s*\)$/i.exec(expr);
        if (countMatch) {
            const distinctCount = /^DISTINCT\s+/i.test(countMatch[1]);
            return { expr: countMatch[1].replace(/^DISTINCT\s+/i, '').trim(), alias, aggregate: 'count', distinct: distinctCount };
        }
        return { expr, alias };
    });

    if (returns.length === 0) throw new GqlQueryError('RETURN clause must list at least one projection.');

    let orderBy: ParsedGqlQuery['orderBy'];
    if (orderPart) {
        const m = /^([A-Za-z_][\w.]*)(?:\s+(ASC|DESC))?$/i.exec(orderPart.trim());
        if (!m) throw new GqlQueryError(`Invalid ORDER BY clause "${orderPart}".`);
        orderBy = { field: m[1], desc: (m[2] ?? 'ASC').toUpperCase() === 'DESC' };
    }

    const limit = limitPart !== undefined ? Number.parseInt(limitPart, 10) : undefined;
    return { patterns, where: wherePart?.trim(), distinct, returns, orderBy, limit };
}

// ─── Evaluator ───────────────────────────────────────────────────────────────

type Binding = Record<string, MemoElement | MemoRelationship>;

function readProp(target: MemoElement | MemoRelationship | undefined, prop: string): string | number | boolean | null {
    if (!target) return null;
    if ('sourceId' in target) {
        if (prop === 'id') return target.id;
        if (prop === 'type') return target.type;
        if (prop === 'source' || prop === 'sourceId') return target.sourceId;
        if (prop === 'target' || prop === 'targetId') return target.targetId;
        return target.attributes?.[prop] ?? null;
    }
    if (prop === 'id') return target.id;
    if (prop === 'name') return target.name;
    if (prop === 'kind') return target.kind;
    if (prop === 'layer') return target.layer;
    if (prop === 'doc') return target.doc || null;
    if (prop === 'file') return target.file;
    if (prop === 'package') return target.package || null;
    if (prop === 'shortId') return target.shortId ?? target.id;
    const raw = target.attributes?.[prop];
    if (raw === undefined || String(raw).trim() === '') return null;
    return unqualified(String(raw).trim());
}

/** `SafetyClassKind::C` as `C`, and each value of a list of them; any other text as it is. */
function unqualified(value: string): string {
    if (!value.includes('::') || !/^[\w:']+(?:\s*,\s*[\w:']+)*$/.test(value)) return value;
    return value.split(/\s*,\s*/).map(one => one.split('::').pop()!.replace(/^'|'$/g, '')).join(', ');
}

function evalAtom(expr: string, binding: Binding, params: Record<string, string | number | boolean>): string | number | boolean | null {
    const trimmed = expr.trim();
    if (/^'(?:[^'\\]|\\.)*'$/.test(trimmed) || /^"(?:[^"\\]|\\.)*"$/.test(trimmed)) {
        return trimmed.slice(1, -1).replace(/\\(['"\\])/g, '$1');
    }
    if (/^true$/i.test(trimmed)) return true;
    if (/^false$/i.test(trimmed)) return false;
    if (/^null$/i.test(trimmed)) return null;
    if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) return Number(trimmed);
    if (trimmed.startsWith('$')) {
        const key = trimmed.slice(1);
        return key in params ? params[key] : null;
    }
    const dot = trimmed.indexOf('.');
    if (dot > 0) {
        const variable = trimmed.slice(0, dot);
        const prop = trimmed.slice(dot + 1);
        return readProp(binding[variable], prop);
    }
    const bound = binding[trimmed];
    if (!bound) return null;
    return 'name' in bound ? bound.name : bound.type;
}

/** Whether the condition holds; null when a value it compares is missing. */
function evalWhere(expr: string, binding: Binding, params: Record<string, string | number | boolean>): boolean | null {
    const trimmed = expr.trim();
    if (trimmed.startsWith('(') && trimmed.endsWith(')')) {
        let depth = 0;
        let wrapsAll = true;
        for (let i = 0; i < trimmed.length - 1; i++) {
            if (trimmed[i] === '(') depth++;
            else if (trimmed[i] === ')') depth--;
            if (depth === 0) { wrapsAll = false; break; }
        }
        if (wrapsAll) return evalWhere(trimmed.slice(1, -1), binding, params);
    }

    // Split on top-level OR, then AND
    const orParts = splitKeywordTopLevel(trimmed, 'OR');
    if (orParts.length > 1) {
        const values = orParts.map(p => evalWhere(p, binding, params));
        return values.includes(true) ? true : values.includes(null) ? null : false;
    }

    const andParts = splitKeywordTopLevel(trimmed, 'AND');
    if (andParts.length > 1) {
        const values = andParts.map(p => evalWhere(p, binding, params));
        return values.includes(false) ? false : values.includes(null) ? null : true;
    }

    if (/^NOT\s+/i.test(trimmed)) {
        const value = evalWhere(trimmed.replace(/^NOT\s+/i, ''), binding, params);
        return value === null ? null : !value;
    }

    const isNull = /^([\s\S]+?)\s+IS\s+(NOT\s+)?NULL$/i.exec(trimmed);
    if (isNull) {
        const val = evalAtom(isNull[1], binding, params);
        return isNull[2] ? val !== null : val === null;
    }

    const cmp = /^([\s\S]+?)\s*(==|!=|<>|<=|>=|=|<|>|\bCONTAINS\b|\bSTARTS\s+WITH\b|\bENDS\s+WITH\b)\s*([\s\S]+)$/i.exec(trimmed);
    if (!cmp) {
        throw new GqlQueryError(`Unsupported WHERE predicate "${trimmed}".`);
    }
    const left = evalAtom(cmp[1], binding, params);
    const op = cmp[2].toUpperCase().replace(/\s+/g, ' ');
    const right = evalAtom(cmp[3], binding, params);

    if (left === null || right === null) return null;

    // A literal may name the enumeration too (`'SafetyClassKind::C'`).
    const equal = () => String(left) === String(right) || (/^\w+Kind::/.test(String(right)) && String(left) === unqualified(String(right)));
    if (op === '=' || op === '==') return equal();
    if (op === '!=' || op === '<>') return !equal();
    if (op === 'CONTAINS') return String(left).toLowerCase().includes(String(right).toLowerCase());
    if (op === 'STARTS WITH') return String(left).toLowerCase().startsWith(String(right).toLowerCase());
    if (op === 'ENDS WITH') return String(left).toLowerCase().endsWith(String(right).toLowerCase());

    const ln = Number(left);
    const rn = Number(right);
    if (Number.isNaN(ln) || Number.isNaN(rn)) return false;
    if (op === '<') return ln < rn;
    if (op === '<=') return ln <= rn;
    if (op === '>') return ln > rn;
    if (op === '>=') return ln >= rn;
    return false;
}

/** What tells two values apart: the element or link itself for a variable, else the value. Two elements can share a name. */
function identityOf(expr: string, binding: Binding, params: Record<string, string | number | boolean>): string | number | boolean | null {
    return binding[expr.trim()]?.id ?? evalAtom(expr, binding, params);
}

function countOf(item: GqlReturnItem, group: Binding[], params: Record<string, string | number | boolean>): number {
    if (item.expr === '*') return group.length;
    const valued = group.filter(b => identityOf(item.expr, b, params) !== null);
    const counted = item.distinct ? item.expr : item.expr.split('.')[0];
    return new Set(valued.map(b => identityOf(counted, b, params))).size;
}

function splitKeywordTopLevel(input: string, keyword: 'AND' | 'OR'): string[] {
    const parts: string[] = [];
    let depth = 0;
    let quote: string | null = null;
    let start = 0;
    const re = new RegExp(`\\b${keyword}\\b`, 'iy');
    for (let i = 0; i < input.length; i++) {
        const ch = input[i];
        if (quote) {
            if (ch === '\\') { i++; continue; }
            if (ch === quote) quote = null;
            continue;
        }
        if (ch === "'" || ch === '"') { quote = ch; continue; }
        if (ch === '(') depth++;
        else if (ch === ')') depth--;
        else if (depth === 0) {
            re.lastIndex = i;
            if (re.test(input) && (i === 0 || /\s/.test(input[i - 1]))) {
                parts.push(input.slice(start, i).trim());
                start = re.lastIndex;
                i = re.lastIndex - 1;
            }
        }
    }
    const tail = input.slice(start).trim();
    if (tail) parts.push(tail);
    return parts;
}

// ─── Names ───────────────────────────────────────────────────────────────────

/** What a query may name: the kinds and relationships of the ontology and the project. Either may be unknown. */
export interface GqlVocabulary {
    kinds?: readonly KindDefinitionDTO[];
    relationships?: readonly { name: string }[];
}

const ELEMENT_FIELDS = ['id', 'name', 'kind', 'layer', 'doc', 'file', 'package', 'shortId'];
const LINK_FIELDS = ['id', 'type', 'source', 'sourceId', 'target', 'targetId'];
// Every element has these, and no kind in the registry declares them: `MemoElement` and `@MemoIdentity` do.
const SHARED_ATTRIBUTES = ['status', 'label', 'shortDescription', 'providedId'];
const WHERE_WORDS = /^(?:AND|OR|NOT|IS|NULL|CONTAINS|STARTS|ENDS|WITH|TRUE|FALSE)$/i;

/** The variables, properties and `$parameters` an expression names. */
function namesIn(expr: string): string[] {
    const text = expr.replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g, ' ');
    return [...text.matchAll(/(?<![\w.])\$?[A-Za-z_]\w*(?:\.\w+)*/g)].map(m => m[0]).filter(name => !WHERE_WORDS.test(name));
}

/**
 * The names a query uses that nothing declares. `model`, when there is one, adds the attributes and links its
 * elements have, and `params` the parameters that have a value.
 */
export function gqlNameProblems(
    parsed: ParsedGqlQuery, vocabulary: GqlVocabulary,
    model?: Pick<MemoModelDTO, 'elements' | 'relationships'>, params?: Record<string, unknown>,
): string[] {
    const problems = new Set<string>();
    const kinds = vocabulary.kinds ?? [];
    const kindNames = new Set(kinds.map(kind => kind.name));
    const kindIndex = indexKinds([...kinds]);
    const links = new Set([
        ...(vocabulary.relationships ?? []).map(({ name }) => name.toLowerCase()), ...(model?.relationships ?? []).map(({ type }) => type.toLowerCase()),
    ]);

    const labels = new Map<string, Set<string>>();
    const edges = new Set<string>();
    for (const { nodes, edges: hops } of parsed.patterns) {
        for (const { variable, label } of nodes) {
            const known = labels.get(variable) ?? new Set();
            labels.set(variable, label ? known.add(label) : known);
            if (label && kinds.length && !kindNames.has(label)) problems.add(`\`${label}\` is not a kind in the ontology or the project`);
        }
        for (const { variable, type } of hops) {
            if (variable) edges.add(variable);
            if (type && vocabulary.relationships?.length && !links.has(type.toLowerCase())) problems.add(`\`${type}\` is not a relationship in the ontology or the project`);
        }
    }

    // A query on a kind reads its specializations too, so it may name what one of them declares.
    const attributesOf = new Map<string, ReadonlySet<string>>();
    const declaredFor = (variable: string): ReadonlySet<string> => {
        let names = attributesOf.get(variable) as Set<string> | undefined;
        if (names) return names;
        attributesOf.set(variable, names = new Set([...ELEMENT_FIELDS, ...SHARED_ATTRIBUTES]));
        const wanted = [...labels.get(variable)!];
        const reads = (kind: string) => wanted.every(label => kind === label || kindConformsTo(kind, label, kindIndex));
        for (const kind of kinds) {
            if (!reads(kind.name)) continue;
            for (const { attribute } of kindAttributes(kinds, kind.name)) names.add(attribute.name);
            for (let at: KindDefinitionDTO | undefined = kind, seen = new Set<string>(); at && !seen.has(at.name); at = kindIndex.get(at.superType ?? '')) {
                seen.add(at.name);
                for (const { name } of [...(at.items ?? []), ...(at.parts ?? [])]) names.add(name);
            }
        }
        for (const element of Object.values(model?.elements ?? {})) {
            if (reads(element.kind)) for (const key of Object.keys(element.attributes ?? {})) names.add(key).add(key.split('.')[0]);
        }
        return names;
    };
    const describesAttributes = kinds.some(kind => kind.attributes?.length);

    for (const name of [...parsed.returns.filter(({ expr }) => expr !== '*').flatMap(({ expr }) => namesIn(expr)), ...namesIn(parsed.where ?? '')]) {
        if (name.startsWith('$')) {
            if (params && !(name.slice(1) in params)) problems.add(`the parameter \`${name}\` has no value`);
            continue;
        }
        const [variable, ...path] = name.split('.');
        if (!labels.has(variable) && !edges.has(variable)) {
            problems.add(`\`${variable}\` is not a variable of the MATCH pattern; write a text in quotes`);
        } else if (path.length && labels.has(variable) && describesAttributes && !declaredFor(variable).has(path[0]) && !declaredFor(variable).has(path.join('.'))) {
            problems.add(`\`${name}\`: no ${[...labels.get(variable)!].join(' or ') || 'kind'} has an attribute \`${path[0]}\``);
        }
    }
    const order = parsed.orderBy?.field;
    if (order && !parsed.returns.some(({ alias, expr }) => alias === order || expr === order)) problems.add(`ORDER BY \`${order}\` is not a column of RETURN`);
    return [...problems];
}

export function executeGqlQuery(
    query: string,
    model: MemoModelDTO,
    params: Record<string, string | number | boolean> = {},
): GqlQueryResult {
    const parsed = parseGqlQuery(query);
    const problems = gqlNameProblems(parsed, model.registries ?? {}, model, params);
    if (problems.length) throw new GqlQueryError(problems.join('; '));
    const kinds = indexKinds(model.registries?.kinds ?? []);
    const allElements = Object.values(model.elements).filter(el => el.provenance?.declaration.origin !== 'dependency');

    const matchesNode = (el: MemoElement, pattern: GqlNodePattern): boolean => {
        if (!pattern.label) return true;
        return el.kind === pattern.label || kindConformsTo(el.kind, pattern.label, kinds);
    };

    const matchesEdge = (rel: MemoRelationship, edge: GqlEdgePattern, fromId: string): string | undefined => {
        if (edge.type && rel.type.toLowerCase() !== edge.type.toLowerCase()) return undefined;
        if (edge.direction === 'out' && rel.sourceId === fromId) return rel.targetId;
        if (edge.direction === 'in' && rel.targetId === fromId) return rel.sourceId;
        if (edge.direction === 'both') {
            if (rel.sourceId === fromId) return rel.targetId;
            if (rel.targetId === fromId) return rel.sourceId;
        }
        return undefined;
    };

    let bindings: Binding[] = [{}];

    for (const path of parsed.patterns) {
        const nextBindings: Binding[] = [];
        for (const existing of bindings) {
            const firstNode = path.nodes[0];
            const seeds = existing[firstNode.variable] && 'kind' in existing[firstNode.variable]
                ? [existing[firstNode.variable] as MemoElement].filter(el => matchesNode(el, firstNode))
                : allElements.filter(el => matchesNode(el, firstNode));

            const walk = (stepIndex: number, current: Binding, currentNode: MemoElement) => {
                if (stepIndex >= path.edges.length) {
                    nextBindings.push(current);
                    return;
                }
                const edgePat = path.edges[stepIndex];
                const nextNodePat = path.nodes[stepIndex + 1];
                for (const rel of model.relationships) {
                    const nextId = matchesEdge(rel, edgePat, currentNode.id);
                    if (!nextId) continue;
                    const nextEl = model.elements[nextId];
                    if (!nextEl || !matchesNode(nextEl, nextNodePat)) continue;
                    if (current[nextNodePat.variable] && current[nextNodePat.variable].id !== nextEl.id) continue;
                    const extended: Binding = {
                        ...current,
                        ...(edgePat.variable ? { [edgePat.variable]: rel } : {}),
                        [nextNodePat.variable]: nextEl,
                    };
                    walk(stepIndex + 1, extended, nextEl);
                }
            };

            for (const seed of seeds) {
                walk(0, { ...existing, [firstNode.variable]: seed }, seed);
            }
        }
        bindings = nextBindings;
    }

    if (parsed.where) {
        bindings = bindings.filter(b => evalWhere(parsed.where!, b, params) === true);
    }

    const columns = parsed.returns.map(r => r.alias);
    const hasAggregate = parsed.returns.some(r => r.aggregate);

    let rows: Record<string, string | number | boolean | null>[];
    if (hasAggregate) {
        const groupKeys = parsed.returns.filter(r => !r.aggregate);
        const groups = new Map<string, Binding[]>();
        for (const b of bindings) {
            const key = JSON.stringify(groupKeys.map(g => identityOf(g.expr, b, params)));
            const list = groups.get(key) ?? [];
            list.push(b);
            groups.set(key, list);
        }
        if (groups.size === 0 && groupKeys.length === 0) {
            groups.set('[]', []);
        }
        rows = [...groups.values()].map(group => {
            const row: Record<string, string | number | boolean | null> = {};
            for (const item of parsed.returns) {
                if (item.aggregate === 'count') {
                    row[item.alias] = countOf(item, group, params);
                } else {
                    row[item.alias] = group[0] ? evalAtom(item.expr, group[0], params) : null;
                }
            }
            return row;
        });
    } else {
        if (parsed.distinct) {
            const seen = new Set<string>();
            bindings = bindings.filter(b => {
                const key = JSON.stringify(parsed.returns.map(({ expr }) => identityOf(expr, b, params)));
                return seen.has(key) ? false : seen.add(key);
            });
        }
        rows = bindings.map(b => {
            const row: Record<string, string | number | boolean | null> = {};
            for (const item of parsed.returns) {
                row[item.alias] = evalAtom(item.expr, b, params);
            }
            return row;
        });
    }

    if (parsed.orderBy) {
        const { field, desc } = parsed.orderBy;
        const col = columns.includes(field) ? field : parsed.returns.find(r => r.expr === field)!.alias;
        rows.sort((a, b) => {
            const av = a[col];
            const bv = b[col];
            const cmp = typeof av === 'number' && typeof bv === 'number'
                ? av - bv
                : String(av ?? '').localeCompare(String(bv ?? ''));
            return desc ? -cmp : cmp;
        });
    }

    if (parsed.limit !== undefined && parsed.limit >= 0) {
        rows = rows.slice(0, parsed.limit);
    }

    return { columns, rows };
}

// ─── Multi-format Display Renderer ───────────────────────────────────────────

function escapeCsvCell(value: string): string {
    return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function numericColumnIndex(result: GqlQueryResult): number {
    const { columns, rows } = result;
    if (rows.length === 0) return -1;
    return columns.findIndex(col => rows.every(r => {
        const v = r[col];
        return typeof v === 'number' || (typeof v === 'string' && /^-?\d+(?:\.\d+)?$/.test(v.trim()));
    }));
}

/** Pick the most informative display format based on the returned data shape. */
export function inferDisplayFormat(result: GqlQueryResult, options: GqlFormatOptions = {}): Exclude<GqlDisplayFormat, 'auto'> {
    const { columns, rows } = result;
    if (rows.length === 0) return 'table';
    const numIdx = numericColumnIndex(result);
    if (rows.length === 1 && columns.length === 1 && numIdx === 0) return 'count';
    if (columns.length === 2 && numIdx === 1 && rows.length >= 2) return 'chart';
    if (options.hasEdges && (columns.length === 2 || columns.length === 3) && numIdx === -1 && rows.length <= 25) return 'graph';
    return 'table';
}

function renderMermaidGraph(result: GqlQueryResult): string {
    const { columns, rows } = result;
    if (columns.length < 2) return formatGqlResult(result, 'table');
    const nodeIds = new Map<string, string>();
    const nodeLines: string[] = [];
    const ensureNode = (label: string): string => {
        const existing = nodeIds.get(label);
        if (existing) return existing;
        const id = `n${nodeIds.size}`;
        nodeIds.set(label, id);
        nodeLines.push(`    ${id}["${label.replace(/"/g, '\\"')}"]`);
        return id;
    };
    const edgeLines: string[] = [];
    const hasLabelCol = columns.length >= 3;
    const srcCol = columns[0];
    const lblCol = hasLabelCol ? columns[1] : undefined;
    const tgtCol = hasLabelCol ? columns[2] : columns[1];
    for (const row of rows) {
        const src = ensureNode(String(row[srcCol] ?? '—'));
        const tgt = ensureNode(String(row[tgtCol] ?? '—'));
        const lbl = lblCol ? String(row[lblCol] ?? '').replace(/"/g, '\\"') : '';
        edgeLines.push(lbl ? `    ${src} -->|"${lbl}"| ${tgt}` : `    ${src} --> ${tgt}`);
    }
    return `\n\`\`\`mermaid\nflowchart LR\n${nodeLines.join('\n')}\n${edgeLines.join('\n')}\n\`\`\`\n`;
}

function renderMermaidChart(result: GqlQueryResult, kind: 'bar' | 'line', options: GqlFormatOptions): string {
    const { columns, rows } = result;
    const numIdx = numericColumnIndex(result);
    if (numIdx < 0 || columns.length < 2) return formatGqlResult(result, 'table', options);
    const labelIdx = numIdx === 0 ? 1 : 0;
    const labelCol = columns[labelIdx];
    const valueCol = columns[numIdx];
    const labels = rows.map(r => JSON.stringify(String(r[labelCol] ?? '—')));
    const values = rows.map(r => Number(r[valueCol]));
    const maxVal = Math.max(...values, 1);
    const title = options.title || options.label || `${valueCol} by ${labelCol}`;
    return [
        '',
        '```mermaid',
        'xychart-beta',
        `    title ${JSON.stringify(title)}`,
        `    x-axis [${labels.join(', ')}]`,
        `    y-axis ${JSON.stringify(valueCol)} 0 --> ${Math.ceil(maxVal * 1.1)}`,
        `    ${kind} [${values.join(', ')}]`,
        '```',
        '',
    ].join('\n');
}

export function formatGqlResult(
    result: GqlQueryResult,
    format: GqlDisplayFormat = 'table',
    options: GqlFormatOptions = {},
): string {
    const { columns, rows } = result;
    const resolved = format === 'auto' ? inferDisplayFormat(result, options) : format;
    if (rows.length === 0 && resolved !== 'count' && resolved !== 'json') {
        return `\n_${options.empty || 'No results found.'}_\n`;
    }

    switch (resolved) {
        case 'graph':
            return renderMermaidGraph(result);
        case 'chart':
        case 'bar':
            return renderMermaidChart(result, 'bar', options);
        case 'line':
            return renderMermaidChart(result, 'line', options);
        case 'count': {
            // A query that already counted says the number; any other is counted by its rows.
            const only = rows.length === 1 && columns.length === 1 ? rows[0][columns[0]] : undefined;
            const count = typeof only === 'number' ? only : rows.length;
            return options.label
                ? `\n**${options.label}:** ${count}\n`
                : `\n**${count}** result(s)\n`;
        }
        case 'json':
            return `\n\`\`\`json\n${JSON.stringify(rows, null, 2)}\n\`\`\`\n`;
        case 'csv': {
            const header = columns.map(escapeCsvCell).join(',');
            const body = rows.map(r => columns.map(c => escapeCsvCell(String(r[c] ?? ''))).join(','));
            return [header, ...body].join('\n');
        }
        case 'list':
            return '\n' + rows.map(r => {
                const primary = String(r[columns[0]] ?? '—');
                const rest = columns.slice(1).map(c => `${c}: ${r[c] ?? '—'}`).join(' · ');
                return rest ? `- **${primary}** — ${rest}` : `- **${primary}**`;
            }).join('\n') + '\n';
        case 'cards':
            return '\n' + rows.map(r => {
                const title = String(r[columns[0]] ?? '—');
                const details = columns.slice(1).map(c => `- **${c}:** ${r[c] ?? '—'}`).join('\n');
                return `#### ${title}\n${details}`;
            }).join('\n\n') + '\n';
        case 'grouped': {
            const groupCol = options.groupBy && columns.includes(options.groupBy) ? options.groupBy : columns[0];
            const restCols = columns.filter(c => c !== groupCol);
            const groups = new Map<string, typeof rows>();
            for (const row of rows) {
                const key = String(row[groupCol] ?? 'Uncategorized');
                const list = groups.get(key) ?? [];
                list.push(row);
                groups.set(key, list);
            }
            return '\n' + [...groups.entries()].map(([group, items]) => {
                const sub = formatGqlResult({ columns: restCols.length ? restCols : columns, rows: items }, 'table', options);
                return `### ${group}\n${sub}`;
            }).join('\n') + '\n';
        }
        case 'matrix': {
            if (columns.length < 2) return formatGqlResult(result, 'table', options);
            const [rowCol, colCol, cellCol] = columns;
            const rowKeys = [...new Set(rows.map(r => String(r[rowCol] ?? '—')))];
            const colKeys = [...new Set(rows.map(r => String(r[colCol] ?? '—')))];
            const cells = new Map<string, string>();
            for (const r of rows) {
                cells.set(`${r[rowCol]}|${r[colCol]}`, cellCol ? String(r[cellCol] ?? '✓') : '✓');
            }
            const header = `| ${rowCol} | ${colKeys.join(' | ')} |`;
            const sep = `| --- | ${colKeys.map(() => '---').join(' | ')} |`;
            const body = rowKeys.map(rk => `| ${rk} | ${colKeys.map(ck => cells.get(`${rk}|${ck}`) ?? '—').join(' | ')} |`);
            return `\n${header}\n${sep}\n${body.join('\n')}\n`;
        }
        case 'table':
        default: {
            const header = `| ${columns.join(' | ')} |`;
            const sep = `| ${columns.map(() => '---').join(' | ')} |`;
            const body = rows.map(r => `| ${columns.map(c => String(r[c] ?? '—').replace(/\|/g, '\\|')).join(' | ')} |`);
            return `\n${header}\n${sep}\n${body.join('\n')}\n`;
        }
    }
}

// ─── A graph query in a memo-query block ─────────────────────────────────────

const GRAPH_KEYS = new Set(['query', 'display', 'empty', 'group_by', 'label']);
const GRAPH_DISPLAYS = new Set<string>(['auto', 'table', 'list', 'grouped', 'matrix', 'cards', 'graph', 'chart', 'bar', 'line', 'count', 'json', 'csv'] satisfies GqlDisplayFormat[]);

/** True when a block holds a graph query. */
export const selectsGraph = (spec: MemoQuerySpec): spec is MemoQuerySpec & { query: string } => typeof spec.query === 'string';

/** Why a graph query block cannot be done as written. With a vocabulary, the names it uses are checked too. */
export function validateGraphSpec(spec: MemoQuerySpec & { query: string }, vocabulary?: GqlVocabulary): string[] {
    const problems = unknownDirectives(spec, GRAPH_KEYS);
    if (spec.display !== undefined && !GRAPH_DISPLAYS.has(spec.display)) {
        problems.push(`unknown \`display: ${spec.display}\` for a graph query (known: ${[...GRAPH_DISPLAYS].sort().join(', ')})`);
    }
    try {
        const parsed = parseGqlQuery(spec.query);
        if (vocabulary) problems.push(...gqlNameProblems(parsed, vocabulary));
        if (spec.group_by !== undefined && !parsed.returns.some(({ alias }) => alias === spec.group_by)) {
            problems.push(`\`group_by: ${spec.group_by}\` is not a column of RETURN`);
        }
    } catch (error) {
        problems.push(error instanceof Error ? error.message : String(error));
    }
    return problems;
}

/** A graph query block as Markdown: what the export writes and the preview shows. */
export function renderGraphQuery(
    spec: MemoQuerySpec & { query: string }, model: Pick<MemoModelDTO, 'elements' | 'relationships' | 'registries'>, source?: string,
): string {
    const problems = validateGraphSpec(spec);
    if (problems.length) throw new MemoQueryError(problems.join('; '), source);
    try {
        const result = executeGqlQuery(spec.query, model as MemoModelDTO);
        return formatGqlResult(result, (spec.display ?? 'table') as GqlDisplayFormat, {
            empty: spec.empty, groupBy: spec.group_by, label: spec.label,
            hasEdges: parseGqlQuery(spec.query).patterns.some(({ edges }) => edges.length > 0),
        });
    } catch (error) {
        throw error instanceof GqlQueryError ? new MemoQueryError(error.message, source) : error;
    }
}
