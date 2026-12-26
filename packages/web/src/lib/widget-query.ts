// ─── Simplified MEMO Widget Query Parser & Evaluator ─────────────────────────
//
// A concise, JQL-like query language for dashboards and custom pages over
// MemoModelDTO. Supports:
//
//   Requirement
//   Requirement where type=software and unverified
//   Risk where unmitigated or acceptability in (alarp, unacceptable)
//   FailureMode where discipline=hardware and rpn >= 20
//   use: open-hw-fmea
//
// Scoping:
//   When `systemId` is provided (or `scope` is set), results are automatically
//   scoped to that system via `scopeElements` (`workspaceMembership.home`),
//   matching the rest of MEMO Architect. Writing `system = all` (or `system = *`)
//   in the `where` clause opts out to the whole model; `system = $system`
//   explicitly binds to the active system.
// ─────────────────────────────────────────────────────────────────────────────

import { relationshipsOfType, type MemoElement, type MemoModelDTO } from '@engine/browser';
import { readModel } from '../diagram/adapters/reading';
import { byShortId, scopeElements, type ElementScope } from './system-scope';

// ─── Saved Queries Registry ──────────────────────────────────────────────────

const globalSavedQueries = new Map<string, string>();

export function registerSavedQuery(name: string, query: string): void {
    globalSavedQueries.set(name.trim().toLowerCase(), query.trim());
}

export function unregisterSavedQuery(name: string): void {
    globalSavedQueries.delete(name.trim().toLowerCase());
}

export function getSavedQuery(name: string, extra?: Readonly<Record<string, string>>): string | undefined {
    const key = name.trim().toLowerCase();
    if (extra) {
        for (const [k, v] of Object.entries(extra)) {
            if (k.trim().toLowerCase() === key) return v.trim();
        }
    }
    return globalSavedQueries.get(key);
}

export function listSavedQueries(extra?: Readonly<Record<string, string>>): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [k, v] of globalSavedQueries.entries()) out[k] = v;
    if (extra) {
        for (const [k, v] of Object.entries(extra)) out[k.trim().toLowerCase()] = v.trim();
    }
    return out;
}

// ─── AST Types ───────────────────────────────────────────────────────────────

export type ComparisonOp = '=' | '!=' | '>=' | '<=' | '>' | '<' | '~' | 'in' | 'not in';

export type BuiltinPredicateName =
    | 'verified'
    | 'unverified'
    | 'mitigated'
    | 'unmitigated'
    | 'satisfied'
    | 'unsatisfied';

export const BUILTIN_PREDICATES: readonly BuiltinPredicateName[] = [
    'verified',
    'unverified',
    'mitigated',
    'unmitigated',
    'satisfied',
    'unsatisfied',
];

export type QueryExpr =
    | { type: 'and'; left: QueryExpr; right: QueryExpr }
    | { type: 'or'; left: QueryExpr; right: QueryExpr }
    | { type: 'not'; expr: QueryExpr }
    | { type: 'predicate'; name: BuiltinPredicateName }
    | { type: 'compare'; field: string; op: ComparisonOp; value: string | string[] };

export interface ParsedWidgetQuery {
    /** Ontology kind name (e.g. "Requirement", "Risk"), or undefined / "*" for any element. */
    kind?: string;
    /** Optional filter AST from the `where` clause. */
    where?: QueryExpr;
    /** Optional system override extracted from `system = ...` if present. */
    systemOverride?: string;
    /** Original query string (after resolving `use:`). */
    source: string;
}

export interface ParseResult {
    ast?: ParsedWidgetQuery;
    error?: string;
}

export interface WidgetQueryOptions {
    /** Active concrete system ID (binds `$system` and enables default concrete-system scoping). */
    systemId?: string;
    /** Scoping mode when `systemId` is provided (defaults to `'concrete-system'`). */
    scope?: ElementScope;
    /** Additional saved queries map (`use: <name>`). */
    savedQueries?: Readonly<Record<string, string>>;
    /** Include shared elements when scoping to a concrete system. */
    includeShared?: boolean;
    /** Include shared SOUP requirements when scoping to a concrete system. */
    includeSharedSoup?: boolean;
    /** Include definitions (default: false, matching `scopeElements`). */
    includeDefinitions?: boolean;
}

export interface WidgetQueryResult {
    elements: MemoElement[];
    total: number;
    query: string;
    ast?: ParsedWidgetQuery;
    systemId?: string;
    error?: string;
}

// ─── Tokenizer ───────────────────────────────────────────────────────────────

type TokenKind =
    | 'ident'
    | 'string'
    | 'number'
    | 'op'
    | 'lparen'
    | 'rparen'
    | 'comma'
    | 'eof';

interface Token {
    kind: TokenKind;
    value: string;
    pos: number;
}

function tokenize(input: string): { tokens: Token[]; error?: string } {
    const tokens: Token[] = [];
    let i = 0;
    const len = input.length;

    while (i < len) {
        const ch = input[i];
        if (/\s/.test(ch)) { i++; continue; }

        if (ch === '(') { tokens.push({ kind: 'lparen', value: '(', pos: i++ }); continue; }
        if (ch === ')') { tokens.push({ kind: 'rparen', value: ')', pos: i++ }); continue; }
        if (ch === ',') { tokens.push({ kind: 'comma', value: ',', pos: i++ }); continue; }

        // Two-character operators
        const two = input.slice(i, i + 2);
        if (two === '!=' || two === '>=' || two === '<=' || two === '==') {
            tokens.push({ kind: 'op', value: two === '==' ? '=' : two, pos: i });
            i += 2;
            continue;
        }
        // Single-character operators
        if (ch === '=' || ch === '>' || ch === '<' || ch === '~') {
            tokens.push({ kind: 'op', value: ch, pos: i++ });
            continue;
        }

        // Quoted string
        if (ch === '"' || ch === "'") {
            const quote = ch;
            const start = i++;
            let str = '';
            while (i < len && input[i] !== quote) {
                if (input[i] === '\\' && i + 1 < len) {
                    str += input[i + 1];
                    i += 2;
                } else {
                    str += input[i++];
                }
            }
            if (i >= len) return { tokens, error: `Unterminated string starting at position ${start}` };
            i++; // closing quote
            tokens.push({ kind: 'string', value: str, pos: start });
            continue;
        }

        // Number (including negative numbers when not immediately after an ident/number)
        if (/[0-9]/.test(ch) || (ch === '-' && /[0-9]/.test(input[i + 1] ?? ''))) {
            const start = i;
            if (ch === '-') i++;
            while (i < len && /[0-9.]/.test(input[i])) i++;
            tokens.push({ kind: 'number', value: input.slice(start, i), pos: start });
            continue;
        }

        // Identifier / wildcard / $system / hyphenated or dotted value
        if (/[A-Za-z0-9_$*:]/.test(ch)) {
            const start = i;
            while (i < len && /[A-Za-z0-9_$*.:/-]/.test(input[i])) i++;
            tokens.push({ kind: 'ident', value: input.slice(start, i), pos: start });
            continue;
        }

        return { tokens, error: `Unexpected character "${ch}" at position ${i}` };
    }

    tokens.push({ kind: 'eof', value: '', pos: len });
    return { tokens };
}

// ─── Recursive-Descent Parser ────────────────────────────────────────────────

const PREDICATE_SET = new Set<string>(BUILTIN_PREDICATES);

export function parseWidgetQuery(
    rawQuery: string,
    savedQueries?: Readonly<Record<string, string>>,
    depth = 0,
): ParseResult {
    const trimmed = rawQuery.trim();
    if (!trimmed) return { error: 'Query is empty' };
    if (depth > 8) return { error: 'Saved query reference cycle detected' };

    // Saved query: `use: <name>` or `use:<name>`
    const useMatch = trimmed.match(/^use\s*:\s*([A-Za-z0-9_.:-]+)(?:\s+(and|where)\s+([\s\S]+))?$/i);
    if (useMatch) {
        const refName = useMatch[1];
        const resolved = getSavedQuery(refName, savedQueries);
        if (!resolved) return { error: `Unknown saved query "${refName}"` };
        const base = parseWidgetQuery(resolved, savedQueries, depth + 1);
        if (base.error || !base.ast) return base;
        if (!useMatch[3]) return base;
        // Combine extra filter with saved query's where clause
        const extra = parseWidgetQuery(`${base.ast.kind ?? '*'} where ${useMatch[3]}`, savedQueries, depth + 1);
        if (extra.error || !extra.ast) return extra;
        const combinedWhere: QueryExpr | undefined = base.ast.where && extra.ast.where
            ? { type: 'and', left: base.ast.where, right: extra.ast.where }
            : extra.ast.where ?? base.ast.where;
        return {
            ast: {
                ...base.ast,
                where: combinedWhere,
                systemOverride: extra.ast.systemOverride ?? base.ast.systemOverride,
                source: trimmed,
            },
        };
    }

    const { tokens, error: lexError } = tokenize(trimmed);
    if (lexError) return { error: lexError };

    let pos = 0;
    const peek = (): Token => tokens[pos] ?? { kind: 'eof', value: '', pos: trimmed.length };
    const next = (): Token => tokens[pos++] ?? { kind: 'eof', value: '', pos: trimmed.length };
    const isKw = (tok: Token, kw: string) => tok.kind === 'ident' && tok.value.toLowerCase() === kw;

    // Leading kind (or `*` / `all`), unless query starts directly with `where`
    let kind: string | undefined;
    if (!isKw(peek(), 'where')) {
        const first = next();
        if (first.kind !== 'ident' && first.kind !== 'string') {
            return { error: `Expected element kind at position ${first.pos}` };
        }
        const v = first.value.trim();
        kind = (v === '*' || v.toLowerCase() === 'all') ? undefined : v;
    }

    let where: QueryExpr | undefined;
    if (isKw(peek(), 'where')) {
        next(); // consume `where`
        if (peek().kind === 'eof') {
            return { error: 'Expected condition after "where"' };
        }
        try {
            where = parseOr();
        } catch (err) {
            return { error: err instanceof Error ? err.message : String(err) };
        }
    }

    if (peek().kind !== 'eof') {
        const extra = peek();
        return { error: `Unexpected token "${extra.value}" at position ${extra.pos}` };
    }

    const systemOverride = extractSystemOverride(where);

    return {
        ast: { kind, where, systemOverride, source: trimmed },
    };

    function parseOr(): QueryExpr {
        let left = parseAnd();
        while (isKw(peek(), 'or')) {
            next();
            const right = parseAnd();
            left = { type: 'or', left, right };
        }
        return left;
    }

    function parseAnd(): QueryExpr {
        let left = parseNot();
        while (isKw(peek(), 'and')) {
            next();
            const right = parseNot();
            left = { type: 'and', left, right };
        }
        return left;
    }

    function parseNot(): QueryExpr {
        if (isKw(peek(), 'not')) {
            next();
            return { type: 'not', expr: parseNot() };
        }
        return parsePrimary();
    }

    function parsePrimary(): QueryExpr {
        if (peek().kind === 'lparen') {
            next();
            const inner = parseOr();
            if (peek().kind !== 'rparen') {
                throw new Error(`Expected ")" at position ${peek().pos}`);
            }
            next();
            return inner;
        }

        const tok = next();
        if (tok.kind !== 'ident' && tok.kind !== 'string') {
            throw new Error(`Expected field or predicate at position ${tok.pos}`);
        }

        const lower = tok.value.toLowerCase();
        const after = peek();

        // Standalone built-in predicate (e.g., `unverified`, `unmitigated`, `satisfied`)
        const followedByOperator =
            after.kind === 'op' ||
            isKw(after, 'in') ||
            (isKw(after, 'not') && tokens[pos + 1] && isKw(tokens[pos + 1], 'in'));

        if (!followedByOperator && PREDICATE_SET.has(lower)) {
            return { type: 'predicate', name: lower as BuiltinPredicateName };
        }

        // `field in (a, b, c)` or `field not in (a, b, c)`
        if (isKw(after, 'in') || (isKw(after, 'not') && tokens[pos + 1] && isKw(tokens[pos + 1], 'in'))) {
            let op: ComparisonOp = 'in';
            if (isKw(after, 'not')) {
                next(); // not
                next(); // in
                op = 'not in';
            } else {
                next(); // in
            }
            if (peek().kind !== 'lparen') {
                throw new Error(`Expected "(" after "${op}" at position ${peek().pos}`);
            }
            next(); // (
            const values: string[] = [];
            if (peek().kind !== 'rparen') {
                while (true) {
                    const valTok = next();
                    if (valTok.kind !== 'ident' && valTok.kind !== 'string' && valTok.kind !== 'number') {
                        throw new Error(`Expected value in list at position ${valTok.pos}`);
                    }
                    values.push(valTok.value);
                    if (peek().kind === 'comma') { next(); continue; }
                    break;
                }
            }
            if (peek().kind !== 'rparen') {
                throw new Error(`Expected ")" at position ${peek().pos}`);
            }
            next(); // )
            return { type: 'compare', field: tok.value, op, value: values };
        }

        // Binary comparison: `field op value`
        if (after.kind === 'op') {
            next();
            const valTok = next();
            if (valTok.kind !== 'ident' && valTok.kind !== 'string' && valTok.kind !== 'number') {
                throw new Error(`Expected value after "${after.value}" at position ${valTok.pos}`);
            }
            return {
                type: 'compare',
                field: tok.value,
                op: after.value as ComparisonOp,
                value: valTok.value,
            };
        }

        throw new Error(`Expected operator after "${tok.value}" at position ${after.pos}`);
    }
}

/** Extract top-level `system = <val>` override if authored in the query. */
function extractSystemOverride(expr?: QueryExpr): string | undefined {
    if (!expr) return undefined;
    if (expr.type === 'compare' && expr.field.toLowerCase() === 'system' && expr.op === '=' && typeof expr.value === 'string') {
        return expr.value;
    }
    if (expr.type === 'and') {
        return extractSystemOverride(expr.left) ?? extractSystemOverride(expr.right);
    }
    return undefined;
}

// ─── Field & Predicate Evaluation ────────────────────────────────────────────

/** Normalize an enum or raw attribute value for display/comparison (`Enum::val` → `val`). */
export function normalizeEnumValue(value: string): string {
    const trimmed = value.trim();
    const sep = trimmed.lastIndexOf('::');
    return sep >= 0 ? trimmed.slice(sep + 2).trim() : trimmed;
}

const FIELD_ALIASES: Readonly<Record<string, readonly string[]>> = {
    type: ['requirementType', 'type', 'componentType', 'fmeaType', 'hazardCategory'],
    discipline: ['discipline', 'domain', 'fmeaType', 'analysisDiscipline'],
    acceptability: ['residualAcceptability', 'acceptability', 'riskAcceptability', 'initialAcceptability'],
    rpn: ['rpn', 'residualRpn', 'initialRpn'],
    severity: ['severityEstimate', 'residualSeverityEstimate', 'severity'],
    probability: ['probabilityEstimate', 'residualProbabilityEstimate', 'probability'],
    providedid: ['providedId', 'externalId'],
    rbm: ['rbm', 'initialRiskLevel', 'riskBeforeMitigation'],
    ram: ['ram', 'residualRiskLevel', 'riskAfterMitigation'],
    status: ['status', 'verificationStatus', 'reviewStatus', 'triageStatus'],
};

/** Read a field or attribute from a `MemoElement` using friendly JQL aliases. */
export function elementFieldValue(element: MemoElement, rawField: string): string | undefined {
    const key = rawField.trim();
    const lower = key.toLowerCase();

    if (lower === 'id') return element.id;
    if (lower === 'name') return element.name;
    if (lower === 'shortid') return element.shortId ?? element.displayId;
    if (lower === 'displayid') return element.displayId ?? element.shortId ?? element.name;
    if (lower === 'kind') return element.kind;
    if (lower === 'layer') return element.layer;
    if (lower === 'package') return element.package;
    if (lower === 'doc' || lower === 'description') return element.doc ?? element.attributes?.description ?? element.attributes?.shortDescription;
    if (lower === 'file') return element.file;
    if (lower === 'providedid') {
        return element.attributes?.providedId ?? element.displayId ?? element.shortId;
    }

    const attrs = element.attributes;
    if (attrs) {
        if (attrs[key] !== undefined && attrs[key] !== '') return attrs[key];
        const aliases = FIELD_ALIASES[lower];
        if (aliases) {
            for (const alias of aliases) {
                if (attrs[alias] !== undefined && attrs[alias] !== '') return attrs[alias];
            }
        }
        // Case-insensitive attribute fallback
        for (const [k, v] of Object.entries(attrs)) {
            if (k.toLowerCase() === lower && v !== '') return v;
        }
    }

    if (lower === 'type') return element.kind;
    return undefined;
}

interface PredicateIndex {
    verified: Set<string>;
    mitigated: Set<string>;
    satisfied: Set<string>;
}

const predicateCache = new WeakMap<MemoModelDTO, PredicateIndex>();

function getPredicateIndex(model: MemoModelDTO): PredicateIndex {
    const cached = predicateCache.get(model);
    if (cached) return cached;

    const verified = new Set<string>();
    const mitigated = new Set<string>();
    const satisfied = new Set<string>();

    // Only call `relationshipsOfType` for types declared in the ontology (or when no registry is present)
    // to avoid spurious warnings on models that omit inverse relationship declarations.
    const declared = model.registries?.relationships
        ? new Set(model.registries.relationships.map(r => r.name))
        : null;
    const rels = (type: string) => (!declared || declared.has(type)) ? relationshipsOfType(model, type) : [];

    for (const rel of rels('VerifiedBy')) {
        verified.add(rel.sourceId);
        verified.add(rel.targetId);
    }
    for (const rel of rels('Verifies')) {
        verified.add(rel.targetId);
    }
    for (const rel of rels('Mitigates')) {
        mitigated.add(rel.targetId);
    }
    for (const rel of rels('MitigatedBy')) {
        mitigated.add(rel.sourceId);
    }
    for (const rel of rels('Satisfies')) {
        satisfied.add(rel.targetId);
    }
    for (const rel of rels('SatisfiedBy')) {
        satisfied.add(rel.sourceId);
    }

    // Also inspect all relationships for case-insensitive variants (e.g. Controls / ControlledBy)
    for (const rel of model.relationships) {
        const t = rel.type.toLowerCase();
        if (t === 'controls') mitigated.add(rel.targetId);
        else if (t === 'controlledby') mitigated.add(rel.sourceId);
        else if (t === 'verifiedby') { verified.add(rel.sourceId); verified.add(rel.targetId); }
        else if (t === 'verifies') verified.add(rel.targetId);
        else if (t === 'mitigates') mitigated.add(rel.targetId);
        else if (t === 'mitigatedby') mitigated.add(rel.sourceId);
        else if (t === 'satisfies') satisfied.add(rel.targetId);
        else if (t === 'satisfiedby') satisfied.add(rel.sourceId);
    }

    const index: PredicateIndex = { verified, mitigated, satisfied };
    predicateCache.set(model, index);
    return index;
}

function compareValues(actualRaw: string | undefined, op: ComparisonOp, expected: string | string[]): boolean {
    if (op === 'in' || op === 'not in') {
        const list = Array.isArray(expected) ? expected : [expected];
        const actualNorm = actualRaw !== undefined ? normalizeEnumValue(actualRaw).toLowerCase() : '';
        const actualFull = actualRaw !== undefined ? actualRaw.trim().toLowerCase() : '';
        const matched = actualRaw !== undefined && list.some(item => {
            const target = normalizeEnumValue(item).toLowerCase();
            return actualNorm === target || actualFull === item.trim().toLowerCase();
        });
        return op === 'in' ? matched : !matched;
    }

    const targetStr = Array.isArray(expected) ? expected[0] ?? '' : expected;

    if (op === '!=') {
        if (actualRaw === undefined) return true;
        const actualNorm = normalizeEnumValue(actualRaw).toLowerCase();
        const targetNorm = normalizeEnumValue(targetStr).toLowerCase();
        return actualNorm !== targetNorm && actualRaw.trim().toLowerCase() !== targetStr.trim().toLowerCase();
    }

    if (actualRaw === undefined) return false;

    const actualNorm = normalizeEnumValue(actualRaw);
    const targetNorm = normalizeEnumValue(targetStr);

    if (op === '=') {
        return actualNorm.toLowerCase() === targetNorm.toLowerCase() ||
            actualRaw.trim().toLowerCase() === targetStr.trim().toLowerCase();
    }

    if (op === '~') {
        return actualRaw.toLowerCase().includes(targetStr.toLowerCase()) ||
            actualNorm.toLowerCase().includes(targetNorm.toLowerCase());
    }

    // Numeric ordering when both sides parse cleanly as numbers
    const aNum = Number(actualNorm);
    const bNum = Number(targetNorm);
    const bothNumeric = actualNorm !== '' && targetNorm !== '' && Number.isFinite(aNum) && Number.isFinite(bNum);

    if (bothNumeric) {
        if (op === '>=') return aNum >= bNum;
        if (op === '<=') return aNum <= bNum;
        if (op === '>') return aNum > bNum;
        if (op === '<') return aNum < bNum;
    } else {
        const cmp = actualNorm.localeCompare(targetNorm, undefined, { numeric: true, sensitivity: 'base' });
        if (op === '>=') return cmp >= 0;
        if (op === '<=') return cmp <= 0;
        if (op === '>') return cmp > 0;
        if (op === '<') return cmp < 0;
    }

    return false;
}

function evalExpr(
    expr: QueryExpr,
    element: MemoElement,
    model: MemoModelDTO,
    predicates: PredicateIndex,
    activeSystemId?: string,
): boolean {
    switch (expr.type) {
        case 'and':
            return evalExpr(expr.left, element, model, predicates, activeSystemId) &&
                evalExpr(expr.right, element, model, predicates, activeSystemId);
        case 'or':
            return evalExpr(expr.left, element, model, predicates, activeSystemId) ||
                evalExpr(expr.right, element, model, predicates, activeSystemId);
        case 'not':
            return !evalExpr(expr.expr, element, model, predicates, activeSystemId);
        case 'predicate': {
            switch (expr.name) {
                case 'verified': return predicates.verified.has(element.id);
                case 'unverified': return !predicates.verified.has(element.id);
                case 'mitigated': return predicates.mitigated.has(element.id);
                case 'unmitigated': return !predicates.mitigated.has(element.id);
                case 'satisfied': return predicates.satisfied.has(element.id);
                case 'unsatisfied': return !predicates.satisfied.has(element.id);
            }
        }
        case 'compare': {
            // Special handling for `system = ...`
            if (expr.field.toLowerCase() === 'system') {
                const rawTarget = typeof expr.value === 'string' ? expr.value : expr.value[0] ?? '';
                if (rawTarget === '*' || rawTarget.toLowerCase() === 'all') return true;
                const resolvedSys = rawTarget === '$system' ? activeSystemId : rawTarget;
                if (!resolvedSys) return true;
                const home = model.workspaceMembership?.home?.[element.id];
                const mem = model.workspaceMembership?.membership?.[element.id] ?? [];
                const sysEl = model.elements[resolvedSys];
                const matches = home === resolvedSys ||
                    mem.includes(resolvedSys) ||
                    (sysEl !== undefined && (home === sysEl.id || mem.includes(sysEl.id)));
                return expr.op === '!=' ? !matches : matches;
            }

            const actual = elementFieldValue(element, expr.field);
            const expected = typeof expr.value === 'string' && expr.value === '$system' && activeSystemId
                ? activeSystemId
                : expr.value;
            return compareValues(actual, expr.op, expected);
        }
    }
}

// ─── Main Evaluator ──────────────────────────────────────────────────────────

export function evaluateWidgetQuery(
    model: MemoModelDTO | null | undefined,
    rawQuery: string,
    options: WidgetQueryOptions = {},
): WidgetQueryResult {
    const parsed = parseWidgetQuery(rawQuery, options.savedQueries);
    if (parsed.error || !parsed.ast) {
        return { elements: [], total: 0, query: rawQuery, error: parsed.error ?? 'Invalid query' };
    }
    if (!model) {
        return { elements: [], total: 0, query: rawQuery, ast: parsed.ast, systemId: options.systemId };
    }

    const { ast } = parsed;
    const kinds = ast.kind ? [ast.kind] : undefined;

    // Determine effective system scoping
    let effectiveSystemId = options.systemId;
    const override = ast.systemOverride;
    if (override) {
        if (override === '*' || override.toLowerCase() === 'all') {
            effectiveSystemId = undefined;
        } else if (override === '$system') {
            effectiveSystemId = options.systemId;
        } else {
            // Allow matching by system id or system name
            const byId = model.elements[override]?.id;
            const byName = !byId
                ? Object.values(model.elements).find(e => e.name.toLowerCase() === override.toLowerCase())?.id
                : undefined;
            effectiveSystemId = byId ?? byName ?? override;
        }
    }

    let candidates: MemoElement[];
    const hasWorkspaces = (model.workspaceMembership?.workspaces?.length ?? 0) > 0;

    if (effectiveSystemId && hasWorkspaces && !options.includeDefinitions) {
        const scoped = scopeElements(
            model,
            {
                scope: options.scope ?? 'concrete-system',
                kinds,
                includeShared: options.includeShared,
                includeSharedSoup: options.includeSharedSoup,
                defaultToMostPopulated: false,
            },
            effectiveSystemId,
        );
        candidates = scoped.elements;
    } else {
        const read = readModel(model);
        candidates = read.elements
            .filter(el => (options.includeDefinitions || !el.isDefinition) && (!kinds || kinds.some(k => read.is(el, k))))
            .sort(byShortId);
    }

    if (!ast.where) {
        return {
            elements: candidates,
            total: candidates.length,
            query: rawQuery,
            ast,
            systemId: effectiveSystemId,
        };
    }

    const predicates = getPredicateIndex(model);
    const matched = candidates.filter(el => evalExpr(ast.where!, el, model, predicates, effectiveSystemId));

    return {
        elements: matched,
        total: matched.length,
        query: rawQuery,
        ast,
        systemId: effectiveSystemId,
    };
}
