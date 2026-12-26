// `memo-architect repl`: interactive web REPL for querying a compiled SysML v2 model.
//
// Supports three query forms in one loopback-only browser session:
//   1. Slash commands   (/summary, /kinds, /layers, /rels, /find, /show, /trace, /violations, /untraced, /help)
//   2. MEMO Query DSL   (kind: Requirement, layer: risk, select: relationships, ...)
//   3. JS expressions   (read-only sandboxed vm over elements, relationships, violations, layers, helpers)

import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { dirname, resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import type { MemoElement, MemoRelationship } from '@memoarchitect/tools';
import {
    computeCompleteness,
    createQueryContext,
    executeQuery,
    findConfigFile,
    loadAndResolveConfig,
    loadProjectModel,
    MemoQueryError,
    parseMemoQuery,
    serializeForInlineScript,
    validateProject,
    type QueryContext,
    type TraceDirection,
} from '../engine/index.js';
import { refuseForeign } from '../engine/server/request-origin.js';
import { renderReplHtml } from './repl-ui.js';

export type ReplMode = 'command' | 'memo-query' | 'js' | 'error';

export interface ReplEvalResult {
    ok: boolean;
    mode: ReplMode;
    summary?: string;
    data?: unknown;
    error?: string;
    durationMs: number;
}

function summarizeElement(el: MemoElement): Record<string, unknown> {
    return {
        id: el.id,
        name: el.name,
        kind: el.kind,
        layer: el.layer,
        ...(el.doc ? { doc: el.doc.length > 140 ? `${el.doc.slice(0, 140)}…` : el.doc } : {}),
    };
}

function summarizeRelationship(rel: MemoRelationship, ctx: QueryContext): Record<string, unknown> {
    return {
        type: rel.type,
        source: ctx.elementName(rel.sourceId),
        sourceId: rel.sourceId,
        target: ctx.elementName(rel.targetId),
        targetId: rel.targetId,
    };
}

function resolveElement(ctx: QueryContext, query: string): MemoElement | undefined {
    const trimmed = query.trim();
    if (!trimmed) return undefined;
    const direct = ctx.element(trimmed);
    if (direct) return direct;
    const lower = trimmed.toLowerCase();
    return ctx.allElements().find(
        e => e.id.toLowerCase() === lower || e.name.toLowerCase() === lower,
    ) ?? ctx.allElements().find(
        e => e.name.toLowerCase().includes(lower) || e.id.toLowerCase().includes(lower),
    );
}

function evalSlashCommand(input: string, ctx: QueryContext): Omit<ReplEvalResult, 'durationMs'> {
    const [rawCmd, ...rest] = input.trim().split(/\s+/);
    const cmd = rawCmd.toLowerCase();
    const arg = rest.join(' ').trim();

    if (cmd === '/help') {
        return {
            ok: true,
            mode: 'command',
            summary: 'Available commands, MEMO Query DSL, and JS helpers:',
            data: [
                { syntax: '/summary', description: 'Model counts, completeness, and validation summary' },
                { syntax: '/kinds', description: 'List every element kind and its count' },
                { syntax: '/layers', description: 'List every architecture layer with count and completeness' },
                { syntax: '/rels', description: 'List every relationship type and its count' },
                { syntax: '/find <text>', description: 'Search elements by ID, name, kind, layer, or doc' },
                { syntax: '/show <id-or-name>', description: 'Inspect an element, its attributes, relationships, and violations' },
                { syntax: '/trace <id-or-name> [downstream|upstream|both]', description: 'Follow traceability chains from an element' },
                { syntax: '/violations [error|warning|info]', description: 'List validation violations' },
                { syntax: '/untraced', description: 'List requirements without trace relationships' },
                { syntax: 'kind: <Kind> / layer: <layer>', description: 'Run MEMO Query DSL directives (one per line)' },
                { syntax: '<js expression>', description: 'Sandboxed JS over elements, relationships, violations, layers, byKind(), byLayer(), find(), outgoing(), incoming(), trace()' },
            ],
        };
    }

    if (cmd === '/summary') {
        return {
            ok: true,
            mode: 'command',
            summary: `${ctx.modelName}: ${ctx.totalElements()} elements, ${ctx.totalRelationships()} relationships, ${ctx.overallCompleteness()}% complete`,
            data: {
                modelName: ctx.modelName,
                elements: ctx.totalElements(),
                relationships: ctx.totalRelationships(),
                overallCompleteness: `${ctx.overallCompleteness()}%`,
                errors: ctx.errorCount(),
                warnings: ctx.warningCount(),
                unmitigatedHazards: ctx.unmitigatedCount(),
                untracedRequirements: ctx.untracedRequirements().length,
                layers: ctx.layerSummary().map(l => ({ layer: l.id, label: l.label, count: l.count, completeness: `${l.completeness}%` })),
            },
        };
    }

    if (cmd === '/kinds') {
        const counts = new Map<string, number>();
        for (const el of ctx.allElements()) counts.set(el.kind, (counts.get(el.kind) ?? 0) + 1);
        const rows = [...counts.entries()]
            .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
            .map(([kind, count]) => ({ kind, count }));
        return { ok: true, mode: 'command', summary: `${rows.length} element kinds`, data: rows };
    }

    if (cmd === '/layers') {
        const rows = ctx.layerSummary().map(l => ({
            layer: l.id,
            label: l.label,
            elements: l.count,
            completeness: `${l.completeness}%`,
        }));
        return { ok: true, mode: 'command', summary: `${rows.length} layers`, data: rows };
    }

    if (cmd === '/rels') {
        const counts = new Map<string, number>();
        for (const rel of ctx.allRelationships()) counts.set(rel.type, (counts.get(rel.type) ?? 0) + 1);
        const rows = [...counts.entries()]
            .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
            .map(([type, count]) => ({ type, count }));
        return { ok: true, mode: 'command', summary: `${rows.length} relationship types (${ctx.totalRelationships()} total)`, data: rows };
    }

    if (cmd === '/find') {
        if (!arg) return { ok: false, mode: 'error', error: 'Usage: /find <text>' };
        const q = arg.toLowerCase();
        const matches = ctx.allElements().filter(e =>
            e.id.toLowerCase().includes(q)
            || e.name.toLowerCase().includes(q)
            || e.kind.toLowerCase().includes(q)
            || e.layer.toLowerCase().includes(q)
            || (e.doc ?? '').toLowerCase().includes(q),
        );
        return {
            ok: true,
            mode: 'command',
            summary: `${matches.length} element(s) matching "${arg}"`,
            data: matches.map(summarizeElement),
        };
    }

    if (cmd === '/show') {
        if (!arg) return { ok: false, mode: 'error', error: 'Usage: /show <id-or-name>' };
        const el = resolveElement(ctx, arg);
        if (!el) return { ok: false, mode: 'error', error: `No element found matching "${arg}".` };
        return {
            ok: true,
            mode: 'command',
            summary: `${el.name} (${el.kind}, ${el.layer})`,
            data: {
                id: el.id,
                name: el.name,
                kind: el.kind,
                layer: el.layer,
                doc: el.doc ?? '',
                attributes: el.attributes ?? {},
                outgoing: ctx.outgoing(el.id).map(r => ({ type: r.type, target: ctx.elementName(r.targetId), targetId: r.targetId })),
                incoming: ctx.incoming(el.id).map(r => ({ type: r.type, source: ctx.elementName(r.sourceId), sourceId: r.sourceId })),
                violations: ctx.violationsFor(el.id).map(v => ({ ruleId: v.ruleId, severity: v.severity, description: v.description })),
            },
        };
    }

    if (cmd === '/trace') {
        if (!arg) return { ok: false, mode: 'error', error: 'Usage: /trace <id-or-name> [downstream|upstream|both]' };
        const parts = arg.split(/\s+/);
        const last = parts[parts.length - 1]?.toLowerCase();
        let direction: TraceDirection = 'both';
        let targetText = arg;
        if (last === 'downstream' || last === 'upstream' || last === 'both') {
            direction = last;
            targetText = parts.slice(0, -1).join(' ');
        }
        const el = resolveElement(ctx, targetText);
        if (!el) return { ok: false, mode: 'error', error: `No element found matching "${targetText}".` };
        const chain = ctx.traceChain(el.id, 6, direction).map(step => ({
            depth: step.depth,
            direction: step.direction,
            via: step.relationship.type,
            id: step.element.id,
            name: step.element.name,
            kind: step.element.kind,
            layer: step.element.layer,
        }));
        return {
            ok: true,
            mode: 'command',
            summary: `${chain.length} reachable element(s) from ${el.name} (${direction})`,
            data: chain,
        };
    }

    if (cmd === '/violations') {
        const sev = arg.toLowerCase();
        const rows = sev === 'error' || sev === 'warning' || sev === 'info'
            ? ctx.violationsBySeverity(sev)
            : [...ctx.violationsBySeverity('error'), ...ctx.violationsBySeverity('warning'), ...ctx.violationsBySeverity('info')];
        return {
            ok: true,
            mode: 'command',
            summary: `${rows.length} violation(s)`,
            data: rows.map(v => ({
                severity: v.severity,
                ruleId: v.ruleId,
                elementId: v.elementId ?? '',
                description: v.description,
            })),
        };
    }

    if (cmd === '/untraced') {
        const rows = ctx.untracedRequirements();
        return {
            ok: true,
            mode: 'command',
            summary: `${rows.length} untraced requirement(s)`,
            data: rows.map(summarizeElement),
        };
    }

    return { ok: false, mode: 'error', error: `Unknown command "${cmd}". Run /help to see all commands.` };
}

function isLikelyMemoQuery(input: string): boolean {
    const firstLine = input.trim().split(/\r?\n/)[0]?.trim() ?? '';
    return /^(kind|kinds|layer|layers|select|where|filter|from|to|via|depth|limit|sort|rel|relationship)\s*:/i.test(firstLine);
}

export function evaluateReplQuery(input: string, ctx: QueryContext): ReplEvalResult {
    const started = Date.now();
    const trimmed = input.trim();
    if (!trimmed) {
        return { ok: false, mode: 'error', error: 'Query is empty.', durationMs: 0 };
    }

    if (trimmed.startsWith('/')) {
        return { ...evalSlashCommand(trimmed, ctx), durationMs: Date.now() - started };
    }

    if (isLikelyMemoQuery(trimmed)) {
        const spec = parseMemoQuery(trimmed);
        if (!spec) {
            return { ok: false, mode: 'error', error: 'Invalid MEMO query syntax. Example: `kind: Requirement`', durationMs: Date.now() - started };
        }
        try {
            const rows = executeQuery(spec, ctx);
            const formatted = rows.map(row => {
                if (row && typeof row === 'object' && 'sourceId' in row && 'targetId' in row) {
                    return summarizeRelationship(row as MemoRelationship, ctx);
                }
                if (row && typeof row === 'object' && 'kind' in row && 'layer' in row) {
                    return summarizeElement(row as MemoElement);
                }
                return row;
            });
            return {
                ok: true,
                mode: 'memo-query',
                summary: `${formatted.length} result(s)`,
                data: formatted,
                durationMs: Date.now() - started,
            };
        } catch (err) {
            const message = err instanceof MemoQueryError || err instanceof Error ? err.message : String(err);
            return { ok: false, mode: 'error', error: message, durationMs: Date.now() - started };
        }
    }

    // Sandboxed JavaScript expression mode
    const expr = trimmed.replace(/^js\s*:/i, '').trim();
    const allElements = ctx.allElements();
    const allRelationships = ctx.allRelationships();
    const allViolations = [
        ...ctx.violationsBySeverity('error'),
        ...ctx.violationsBySeverity('warning'),
        ...ctx.violationsBySeverity('info'),
    ];
    const sandbox = {
        elements: allElements,
        relationships: allRelationships,
        violations: allViolations,
        layers: ctx.layerSummary(),
        modelName: ctx.modelName,
        byKind: (kind: string) => ctx.elementsByKind(kind),
        byLayer: (layer: string) => ctx.elementsByLayer(layer),
        find: (q: string) => resolveElement(ctx, q),
        outgoing: (id: string) => ctx.outgoing(id),
        incoming: (id: string) => ctx.incoming(id),
        trace: (id: string, depth = 6, direction: TraceDirection = 'both') => ctx.traceChain(id, depth, direction),
    };

    try {
        const value = runInNewContext(`(${expr})`, sandbox, { timeout: 1000 });
        const normalized = Array.isArray(value)
            ? value.map(item => (item && typeof item === 'object' && 'id' in item && 'kind' in item && 'layer' in item
                ? summarizeElement(item as MemoElement)
                : item))
            : value;
        const summary = Array.isArray(normalized) ? `${normalized.length} item(s)` : undefined;
        return {
            ok: true,
            mode: 'js',
            summary,
            data: normalized ?? null,
            durationMs: Date.now() - started,
        };
    } catch (err) {
        return {
            ok: false,
            mode: 'error',
            error: err instanceof Error ? err.message : String(err),
            durationMs: Date.now() - started,
        };
    }
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
    return new Promise((resolveBody, reject) => {
        let raw = '';
        req.on('data', chunk => {
            raw += chunk.toString();
            if (raw.length > 64 * 1024) reject(new Error('Request body too large.'));
        });
        req.on('end', () => {
            if (!raw.trim()) { resolveBody({}); return; }
            try { resolveBody(JSON.parse(raw) as Record<string, unknown>); } catch { reject(new Error('Invalid JSON body.')); }
        });
        req.on('error', reject);
    });
}

export interface StartedReplServer {
    url: string;
    port: number;
    token: string;
    close(): Promise<void>;
}

export interface StartReplServerOptions {
    port?: number;
    loadContext?: () => Promise<QueryContext>;
}

async function defaultLoadContext(cwd: string = process.cwd()): Promise<QueryContext> {
    const configPath = findConfigFile(cwd);
    if (!configPath) throw new Error(`No MEMO project found in ${cwd}.`);
    const projectRoot = dirname(configPath);
    const config = await loadAndResolveConfig(configPath);
    const project = await loadProjectModel({ projectRoot, config });
    const { validation } = await validateProject(projectRoot, project);
    const completeness = computeCompleteness(project.model, validation);
    return createQueryContext(project.model, validation, completeness, config, undefined, undefined, project.registries?.kindRegistry);
}

export interface ExportStaticReplResult {
    outputPath: string;
    modelName: string;
    elements: number;
    relationships: number;
    errors: number;
    warnings: number;
    overallCompleteness: number;
}

/** Export a 100% static browser-side SysML Query REPL (no backend server required). */
export async function exportStaticRepl(options: {
    outputDir: string;
    projectRoot?: string;
    loadContext?: () => Promise<QueryContext>;
}): Promise<ExportStaticReplResult> {
    const ctx = options.loadContext
        ? await options.loadContext()
        : await defaultLoadContext(options.projectRoot ?? process.cwd());
    const outDir = resolve(options.outputDir);
    mkdirSync(outDir, { recursive: true });
    const violations = [
        ...ctx.violationsBySeverity('error'),
        ...ctx.violationsBySeverity('warning'),
        ...ctx.violationsBySeverity('info'),
    ].map(v => ({
        severity: v.severity,
        ruleId: v.ruleId,
        elementId: v.elementId ?? '',
        description: v.description,
    }));
    const payload = serializeForInlineScript({
        modelName: ctx.modelName,
        overallCompleteness: ctx.overallCompleteness(),
        errors: ctx.errorCount(),
        warnings: ctx.warningCount(),
        unmitigatedCount: ctx.unmitigatedCount(),
        untracedIds: ctx.untracedRequirements().map(e => e.id),
        layers: ctx.layerSummary().map(l => ({ id: l.id, label: l.label, count: l.count, completeness: l.completeness })),
        elements: ctx.allElements().map(e => ({
            id: e.id,
            name: e.name,
            kind: e.kind,
            layer: e.layer,
            doc: e.doc ?? '',
            attributes: e.attributes ?? {},
        })),
        relationships: ctx.allRelationships().map(r => ({
            type: r.type,
            sourceId: r.sourceId,
            targetId: r.targetId,
        })),
        violations,
    });
    const outputPath = resolve(outDir, 'index.html');
    writeFileSync(outputPath, renderReplHtml({ staticPayload: payload }), 'utf-8');
    return {
        outputPath,
        modelName: ctx.modelName,
        elements: ctx.totalElements(),
        relationships: ctx.totalRelationships(),
        errors: ctx.errorCount(),
        warnings: ctx.warningCount(),
        overallCompleteness: ctx.overallCompleteness(),
    };
}

export async function startReplServer(options: StartReplServerOptions = {}): Promise<StartedReplServer> {
    const loader = options.loadContext ?? defaultLoadContext;
    let ctx = await loader();
    const token = randomBytes(24).toString('hex');
    const html = renderReplHtml(token);

    const server = createServer(async (req, res) => {
        if (refuseForeign(req, res)) return;
        const url = new URL(req.url ?? '/', 'http://127.0.0.1');
        const method = req.method ?? 'GET';

        if (method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
            res.end(html);
            return;
        }

        if (method === 'GET' && url.pathname === '/api/info') {
            sendJson(res, 200, {
                modelName: ctx.modelName,
                elements: ctx.totalElements(),
                relationships: ctx.totalRelationships(),
                errors: ctx.errorCount(),
                warnings: ctx.warningCount(),
            });
            return;
        }

        if (method === 'POST') {
            if (req.headers['x-repl-token'] !== token) {
                sendJson(res, 403, { error: 'Forbidden: missing or invalid REPL token.' });
                return;
            }
            try {
                if (url.pathname === '/api/eval') {
                    const body = await readJsonBody(req);
                    const result = evaluateReplQuery(String(body.input ?? ''), ctx);
                    sendJson(res, 200, result);
                    return;
                }
                if (url.pathname === '/api/reload') {
                    ctx = await loader();
                    sendJson(res, 200, { ok: true, elements: ctx.totalElements(), relationships: ctx.totalRelationships() });
                    return;
                }
            } catch (err) {
                sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
                return;
            }
        }

        sendJson(res, 404, { error: 'Not found.' });
    });

    const requestedPort = options.port ?? 3000;
    await new Promise<void>((resolveListen, reject) => {
        server.once('error', reject);
        server.listen(requestedPort, '127.0.0.1', () => resolveListen());
    });
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : requestedPort;
    const url = `http://127.0.0.1:${port}`;

    return {
        url,
        port,
        token,
        close() {
            return new Promise<void>(resolveClose => server.close(() => resolveClose()));
        },
    };
}

function openInBrowser(url: string): void {
    const [command, args] = process.platform === 'darwin' ? ['open', [url]]
        : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
            : ['xdg-open', [url]];
    spawn(command, args, { stdio: 'ignore', detached: true }).on('error', () => {
        console.log(`Open ${url} in a browser.`);
    }).unref();
}

export interface ArchitectReplOptions {
    port?: number;
    open?: boolean;
    output?: string;
}

export async function architectReplCommand(options: ArchitectReplOptions = {}): Promise<void> {
    if (options.output) {
        const res = await exportStaticRepl({ outputDir: options.output });
        console.log(`Static SysML Query REPL written to ${res.outputPath} (${res.elements} elements, ${res.relationships} relationships).`);
        return;
    }
    const started = await startReplServer({ port: options.port ?? 3000 });
    console.log(`\n  MEMO SysML Query REPL\n  ➜ ${started.url}\n  Press Ctrl-C to stop.\n`);
    if (options.open !== false) openInBrowser(started.url);

    await new Promise<void>(resolveStop => {
        for (const signal of ['SIGINT', 'SIGTERM'] as const) {
            process.once(signal, () => resolveStop());
        }
    });
    await started.close();
}
