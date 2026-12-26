// ─── MEMO MCP Tools ──────────────────────────────────────────────────────────
//
// The tool surface exposed to MCP clients (Cursor, Claude Code, Windsurf, …),
// and the read tools of Architect's Model Assistant: one registry, so an IDE
// agent and the assistant answer the same question the same way.
//
// Read tools are always available. Proposal tools appear only when the server is
// started with `--write`, and even then a proposal is never applied here: the
// engineer applies it in Architect.
// ─────────────────────────────────────────────────────────────────────────────

import { loadProject, type LoadedProject } from './model-loader.js';
import { evaluateWorkspaceGuide } from '../methodology/guide-service.js';
import { computeChangeImpact } from '../model/impact.js';
import { architectAddress } from './architect-address.js';
import type { QueryContext } from '../dhf/query-engine.js';
import { executeGqlQuery, formatGqlResult, type GqlDisplayFormat } from '../dhf/gql-engine.js';
import { resolveTransitiveVerification } from '../model/test-trace.js';
import {
    parseRosIdl,
    emitRosMessagesSysml,
    exportRosMessageToIdl,
    exportRosMessageToMsg,
} from '../model/ros-idl.js';
import type {
    OntologyView,
    WorkspaceScopeKind,
    MemoElement,
    OntologyRegistriesDTO,
    DiagramDTO,
} from '@memoarchitect/tools';
import { stageProposal, writeTools } from '../llm/chat-engine.js';
import type { GuideResult } from '../methodology/guide-service.js';
import type { ImpactReport } from '../model/impact.js';
import { appendProposals, readProposalQueue } from '../llm/proposal-queue.js';

/** An MCP tool as advertised in `tools/list`. */
export interface McpTool {
    name: string;
    description: string;
    inputSchema: Record<string, unknown>;
}

/**
 * What the caller can do beyond reading the model it holds. Each is optional: a tool that needs one the
 * caller lacks says so instead of answering from less.
 */
export interface ToolServices {
    /** Where an element opens in MEMO Architect. */
    link?: (element: { id: string; shortId?: string; idFamily?: string }) => string;
    /** Where a view opens in MEMO Architect. */
    viewLink?: (view: { id: string; diagramType: string }) => string;
    /** Where the model stands against its method, for the workspace the context is scoped to. */
    guide?: () => GuideResult;
    /** What the working tree's change reaches, measured from where it branched from `target`. */
    impact?: (target?: string) => Promise<ImpactReport>;
    /** The systems and systems of systems the model declares, and the one the answers are scoped to. */
    systems?: () => { systems: { id: string; name: string; scope: WorkspaceScopeKind }[]; selected?: string };
}

/** A declared view as the tools read it: what identifies it and what it shows. */
export type ViewSummary = Pick<DiagramDTO, 'id' | 'shortId' | 'name' | 'diagramType' | 'viewKind' | 'elementIds' | 'matrix' | 'elementId' | 'sourceFile' | 'description'>;

/** What a read tool sees: the loaded model and its ontology, nothing on disk. */
export interface ReadToolContext {
    ctx: QueryContext;
    /** Kinds and relationships from the resolved ontology. */
    ontology: OntologyView;
    /** The ontology's definitions, ends and SysML constructs included. */
    registries?: OntologyRegistriesDTO;
    services?: ToolServices;
    /** The model's declared views (diagrams). */
    views?: readonly ViewSummary[];
}

/** An element as the tools report it: what identifies it, and where it opens in Architect. */
function brief(element: MemoElement, services?: ToolServices): Record<string, unknown> {
    return {
        id: element.id, shortId: element.shortId, name: element.name, kind: element.kind, layer: element.layer,
        ...(services?.link ? { link: services.link(element) } : {}),
    };
}

function unavailable(what: string): never {
    throw new Error(`${what} is not available from this caller.`);
}

/**
 * The SysML construct a relationship is written with: a typed usage's (`allocation def`, `interface def`,
 * `flow def`), or the language statement's (`allocate` is an allocation). Read from each definition in the
 * ontology, never from a list of relationship names here.
 */
function constructOfDefinition(def: { sysmlConstruct?: string; nativeKeyword?: string }): string | undefined {
    if (def.sysmlConstruct) return def.sysmlConstruct;
    return def.nativeKeyword === 'allocate' ? 'allocation def' : undefined;
}

/** The relationships touching an element (or a feature of it, such as a port) written with the given constructs. */
function relationsByConstruct(context: ReadToolContext, id: string, constructs: readonly string[]) {
    const { ctx, registries } = context;
    if (!registries) unavailable('The ontology\'s relationship definitions');
    const constructOf = new Map(registries.relationships.map(def => [def.name, constructOfDefinition(def)]));
    const touches = (end: string) => end === id || end.startsWith(`${id}::`);
    const element = ctx.element(id);
    if (!element) throw new Error(`No element with id "${id}". Use memo_search_elements to find it.`);
    return ctx.allRelationships()
        .filter(rel => constructs.includes(constructOf.get(rel.type) ?? '') && (touches(rel.sourceId) || touches(rel.targetId)))
        .map(rel => {
            const outgoing = touches(rel.sourceId);
            const other = outgoing ? rel.targetId : rel.sourceId;
            const otherElement = ctx.element(other);
            return {
                relationshipId: rel.id, type: rel.type, construct: constructOf.get(rel.type),
                direction: outgoing ? 'outgoing' : 'incoming',
                end: outgoing ? rel.sourceId : rel.targetId,
                other: otherElement ? brief(otherElement, context.services) : { id: other },
            };
        });
}

interface Registered {
    tool: McpTool;
    handler: (input: Record<string, any>, context: ReadToolContext) => unknown;
}

const registry: Registered[] = [];

function define(tool: McpTool, handler: (input: Record<string, any>, context: ReadToolContext) => unknown): void {
    registry.push({ tool, handler });
}

// ─── Read tools ──────────────────────────────────────────────────────────────

define({
    name: 'memo_project_summary',
    description: 'Overview of the MEMO model: project name, element and relationship counts, per-layer completeness, and validation error/warning totals. Call this first to orient yourself in an unfamiliar project.',
    inputSchema: { type: 'object', properties: {} },
}, (_input, { ctx, services }) => ({
    project: ctx.modelName,
    elements: ctx.totalElements(),
    relationships: ctx.totalRelationships(),
    completeness: ctx.overallCompleteness(),
    errors: ctx.errorCount(),
    warnings: ctx.warningCount(),
    unmitigatedHazards: ctx.unmitigatedCount(),
    ...(services?.systems?.().selected ? { scopedTo: services.systems!().selected } : {}),
    layers: ctx.layerSummary().map(l => ({
        id: l.id, label: l.label, elements: l.count, completeness: l.completeness,
    })),
}));

define({
    name: 'memo_search_elements',
    description: 'Search model elements by name/id substring, kind, or layer. Use this to find the exact element id before calling memo_get_element.',
    inputSchema: {
        type: 'object',
        properties: {
            query: { type: 'string', description: 'Case-insensitive substring matched against element id and name.' },
            kind: { type: 'string', description: 'Restrict to one ontology kind, e.g. "Hazard".' },
            layer: { type: 'string', description: 'Restrict to one architecture layer, e.g. "risk".' },
            limit: { type: 'number', description: 'Maximum results (default 50).' },
        },
    },
}, (input, { ctx, services }) => {
    const limit = typeof input.limit === 'number' ? input.limit : 50;
    const query = typeof input.query === 'string' ? input.query.toLowerCase() : undefined;
    let elements = input.kind ? ctx.elementsByKind(input.kind) : ctx.allElements();
    if (input.layer) elements = elements.filter(e => e.layer === input.layer);
    if (query) {
        elements = elements.filter(e =>
            e.id.toLowerCase().includes(query) || e.name.toLowerCase().includes(query));
    }
    return {
        total: elements.length,
        results: elements.slice(0, limit).map(e => ({ ...brief(e, services), file: e.file })),
    };
});

define({
    name: 'memo_get_element',
    description: 'Full detail for one element: attributes, documentation, source file, every incoming and outgoing relationship, and its validation violations.',
    inputSchema: {
        type: 'object',
        properties: { id: { type: 'string', description: 'The element id.' } },
        required: ['id'],
    },
}, (input, { ctx, services }) => {
    const id = String(input.id);
    const el = ctx.element(id);
    if (!el) throw new Error(`No element with id "${id}". Use memo_search_elements to find it.`);
    return {
        ...brief(el, services),
        construct: el.construct,
        file: el.file,
        package: el.package,
        attributes: el.attributes,
        doc: el.doc,
        outgoing: ctx.outgoing(id).map(r => ({
            relationshipId: r.id, type: r.type, target: r.targetId, targetName: ctx.elementName(r.targetId),
        })),
        incoming: ctx.incoming(id).map(r => ({
            relationshipId: r.id, type: r.type, source: r.sourceId, sourceName: ctx.elementName(r.sourceId),
        })),
        violations: ctx.violationsFor(id).map(v => ({
            severity: v.severity, rule: v.ruleId, description: v.description,
        })),
    };
});

define({
    name: 'memo_trace',
    description: 'Follow relationship chains from an element, for traceability questions — requirement to verification, hazard to risk control, and so on. A relationship points one way in the source, so ask for "upstream" (edges into the element, e.g. what verifies or satisfies it) or "both" when "downstream" finds nothing.',
    inputSchema: {
        type: 'object',
        properties: {
            id: { type: 'string', description: 'Element id to trace from.' },
            maxDepth: { type: 'number', description: 'Hops to follow (default 3).' },
            direction: {
                type: 'string', enum: ['downstream', 'upstream', 'both'],
                description: 'downstream follows edges out of the element, upstream edges into it (default both).',
            },
        },
        required: ['id'],
    },
}, (input, { ctx, services }) => {
    const id = String(input.id);
    if (!ctx.element(id)) throw new Error(`No element with id "${id}". Use memo_search_elements to find it.`);
    const depth = typeof input.maxDepth === 'number' ? input.maxDepth : 3;
    const direction = input.direction === 'downstream' || input.direction === 'upstream' ? input.direction : 'both';
    return {
        from: id,
        direction,
        chain: ctx.traceChain(id, depth, direction).map(step => ({
            depth: step.depth,
            direction: step.direction,
            via: step.relationship.type,
            ...brief(step.element, services),
        })),
    };
});

define({
    name: 'memo_validate',
    description: 'Run the project\'s rules, the set memo validate and Architect run, and return the violations: the compliance, traceability and coverage gaps. Filter to one element to see what it still lacks (a requirement with no verification, a hazard with no control), or to one rule. Call this after editing SysML to check your work.',
    inputSchema: {
        type: 'object',
        properties: {
            severity: { type: 'string', enum: ['error', 'warning', 'info'], description: 'Filter by severity. Omit for errors and warnings.' },
            element: { type: 'string', description: 'Only the findings about this element id.' },
            rule: { type: 'string', description: 'Only the findings of this rule id.' },
            limit: { type: 'number', description: 'Maximum results (default 100).' },
        },
    },
}, (input, { ctx, services }) => {
    const limit = typeof input.limit === 'number' ? input.limit : 100;
    const severities: Array<'error' | 'warning' | 'info'> = input.severity
        ? [input.severity]
        : input.element ? ['error', 'warning', 'info'] : ['error', 'warning'];
    const violations = severities.flatMap(s => ctx.violationsBySeverity(s))
        .filter(v => !input.element || v.elementId === input.element)
        .filter(v => !input.rule || v.ruleId === input.rule);
    return {
        total: violations.length,
        errors: ctx.errorCount(),
        warnings: ctx.warningCount(),
        violations: violations.slice(0, limit).map(v => ({
            severity: v.severity,
            rule: v.ruleId,
            description: v.description,
            element: v.elementId,
            elementKind: v.elementKind,
            layer: v.layer,
            ...(services?.link && ctx.element(v.elementId) ? { link: services.link(ctx.element(v.elementId)!) } : {}),
        })),
    };
});

define({
    name: 'memo_ontology',
    description: 'The vocabulary this project models in: every legal element kind with its SysML v2 construct and layer, and every legal relationship type. Read this before writing or editing any .sysml file so you use terms the ontology actually defines.',
    inputSchema: { type: 'object', properties: {} },
}, (_input, { ontology }) => ({
    kinds: Object.entries(ontology.kinds).map(([name, def]) => ({
        name, label: def.label, layer: def.layer, construct: def.sysmlConstruct,
    })),
    relationshipTypes: ontology.relationshipTypes.map(r => ({
        name: r.name, label: r.label, layer: r.layer,
    })),
}));

define({
    name: 'memo_allocation',
    description: 'What is allocated to an element and what it is allocated to: every allocation the model holds that touches it, read from the ontology\'s allocation definitions. Use it for function-to-component, requirement-to-element and similar questions.',
    inputSchema: {
        type: 'object',
        properties: { id: { type: 'string', description: 'The element id.' } },
        required: ['id'],
    },
}, (input, context) => {
    const id = String(input.id);
    const allocations = relationsByConstruct(context, id, ['allocation def']);
    return {
        element: id,
        allocatedTo: allocations.filter(a => a.direction === 'outgoing'),
        allocatedFrom: allocations.filter(a => a.direction === 'incoming'),
    };
});

define({
    name: 'memo_interfaces',
    description: 'The interfaces and flows of an element and its ports: every connection the ontology defines as an interface or a flow, with the element at the other end. Use it to see what a part exchanges and with whom.',
    inputSchema: {
        type: 'object',
        properties: { id: { type: 'string', description: 'The element id, usually a part.' } },
        required: ['id'],
    },
}, (input, context) => {
    const id = String(input.id);
    const connections = relationsByConstruct(context, id, ['interface def', 'flow def']);
    return {
        element: id,
        interfaces: connections.filter(c => c.construct === 'interface def'),
        flows: connections.filter(c => c.construct === 'flow def'),
    };
});

define({
    name: 'memo_guide',
    description: 'Where the model stands against its method, layer by layer: each step\'s objective, entry and exit criteria, the element kinds it uses and produces, the rules that mark it done and linked to other layers, and what is still open or waiting. Read this before working on a layer, and again afterwards to see what your change completed.',
    inputSchema: {
        type: 'object',
        properties: { stage: { type: 'string', description: 'Only the steps of this stage (layer), as the method names it.' } },
    },
}, (input, { ontology, services }) => {
    const result = services?.guide ? services.guide() : unavailable('The method guide');
    if (result.error) throw new Error(result.error);
    const stage = typeof input.stage === 'string' ? input.stage.toLowerCase() : undefined;
    const steps = result.steps.filter(step => !stage || step.stage?.toLowerCase() === stage
        || step.label?.toLowerCase() === stage || step.name.toLowerCase() === stage);
    if (stage && steps.length === 0) {
        throw new Error(`No step of stage "${input.stage}". Stages: ${[...new Set(result.steps.map(s => s.stage).filter(Boolean))].join(', ')}.`);
    }
    const kind = (name: string) => ({ kind: name, label: ontology.kinds[name]?.label, layer: ontology.kinds[name]?.layer });
    return {
        scopedTo: result.workspace,
        next: result.next,
        layers: result.layers
            .filter(layer => !stage || layer.stages.some(s => steps.some(step => step.stage === s)))
            .map(layer => ({ label: layer.label, purpose: layer.purpose, stages: layer.stages })),
        steps: steps.map(step => ({
            id: step.id, label: step.label ?? step.name, stage: step.stage, level: step.level, state: step.state,
            objective: step.objective, entryCriteria: step.entryCriteria, exitCriteria: step.exitCriteria,
            uses: step.inputKinds.map(kind), produces: step.outputKinds.map(kind),
            outputs: step.outputs, doneWhen: step.rules, linkedWhen: step.links.map(link => ({
                rule: link.rule, state: link.state, waitingFor: link.waitingFor, unlinked: link.unlinked,
            })),
            todo: step.reasons, waiting: step.waiting, after: step.predecessors,
        })),
    };
});

define({
    name: 'memo_change_impact',
    description: 'What the uncommitted change in this model reaches, measured from where it branched from a git ref (default: the main branch): the elements changed, the elements reached in each layer, interface contracts broken, the systems touched, releases that need a new release, and method steps it reopens. Call it after editing to see what else needs attention.',
    inputSchema: {
        type: 'object',
        properties: { target: { type: 'string', description: 'The git ref the change is measured from.' } },
    },
}, async (input, { ctx, services }) => {
    const report = services?.impact ? await services.impact(typeof input.target === 'string' ? input.target : undefined) : unavailable('Change impact');
    // A removed element is no longer in the model, so only the ones still there get a link.
    const items = (list: { id: string }[]) => list.map(item => {
        const element = ctx.element(item.id);
        return { ...item, ...(element && services?.link ? { link: services.link(element) } : {}) };
    });
    return {
        base: report.base,
        changed: { ...report.changed, elements: items(report.changed.elements) },
        contract: report.contract,
        reached: Object.fromEntries(Object.entries(report.reached).map(([layer, list]) => [layer, items(list)])),
        systems: report.systems,
        releases: report.releases,
        reopened: report.reopened,
        limits: report.limits,
    };
});

define({
    name: 'memo_views',
    description: 'The views (diagrams) the model declares: what each is, how many elements it shows, and where it opens. Give an element to list only the views that show it, or a view to list the elements it shows.',
    inputSchema: {
        type: 'object',
        properties: {
            element: { type: 'string', description: 'Only the views that show this element id.' },
            view: { type: 'string', description: 'One view, by id or short id: list the elements it shows.' },
            query: { type: 'string', description: 'Case-insensitive substring of the view name.' },
        },
    },
}, (input, { ctx, views, services }) => {
    if (!views) unavailable('The list of views');
    const describe = (view: ViewSummary) => ({
        id: view.id, shortId: view.shortId, name: view.name, viewKind: view.viewKind ?? view.diagramType,
        elements: view.elementIds?.length ?? 0, ...(view.matrix ? { matrix: true } : {}), file: view.sourceFile,
        ...(services?.viewLink ? { link: services.viewLink(view) } : {}),
    });
    if (typeof input.view === 'string') {
        const view = views.find(v => v.id === input.view || v.shortId === input.view);
        if (!view) throw new Error(`No view "${input.view}".`);
        return { ...describe(view), description: view.description, shows: (view.elementIds ?? []).map(id => {
            const element = ctx.element(id);
            return element ? brief(element, services) : { id };
        }) };
    }
    const query = typeof input.query === 'string' ? input.query.toLowerCase() : undefined;
    return {
        views: views
            .filter(view => !input.element || view.elementIds?.includes(String(input.element)))
            .filter(view => !query || view.name.toLowerCase().includes(query))
            .map(describe),
    };
});

define({
    name: 'memo_systems',
    description: 'The systems and systems of systems this model declares, and the one your answers are scoped to, if any. Each is a workspace a team works in.',
    inputSchema: { type: 'object', properties: {} },
}, (_input, { services }) => (services?.systems ? services.systems() : unavailable('The list of systems')));

// ─── EventCatalog & PlotJuggler-inspired analysis & visualization tools ──────

define({
    name: 'memo_interface_impact',
    description: 'EventCatalog-style interface and message impact analysis: given a DataItem, RosMessage, RosTopicInterface, ComponentExchange, or port/component id or name, returns producers, consumers, field mappings, and downstream dependents affected by a schema or contract change.',
    inputSchema: {
        type: 'object',
        required: ['target'],
        properties: {
            target: { type: 'string', description: 'Element id, short id, or name of a DataItem, RosMessage, interface, exchange, or component.' },
        },
    },
}, (input, { ctx, services }) => {
    const query = String(input.target ?? '').trim().toLowerCase();
    const all = ctx.allElements();
    const el = ctx.element(String(input.target ?? ''))
        ?? all.find(e => e.shortId?.toLowerCase() === query || e.name.toLowerCase() === query || e.id.toLowerCase().endsWith(`::${query}`));
    if (!el) throw new Error(`No element "${input.target}".`);

    const rels = ctx.allRelationships();
    const producers: Record<string, unknown>[] = [];
    const consumers: Record<string, unknown>[] = [];
    const exchanges: Record<string, unknown>[] = [];
    const mappings: Record<string, unknown>[] = [];
    const seen = new Set<string>();

    for (const rel of rels) {
        const touchesTarget = rel.sourceId === el.id || rel.targetId === el.id
            || rel.sourceId.startsWith(`${el.id}::`) || rel.targetId.startsWith(`${el.id}::`);
        if (!touchesTarget) continue;
        const otherId = (rel.sourceId === el.id || rel.sourceId.startsWith(`${el.id}::`)) ? rel.targetId : rel.sourceId;
        const other = ctx.element(otherId);
        if (!other) continue;
        const key = `${rel.type}:${rel.sourceId}:${rel.targetId}`;
        if (seen.has(key)) continue;
        seen.add(key);

        const entry = { relation: rel.type, ...brief(other, services) };
        const normType = rel.type.toLowerCase();
        if (normType.includes('mapping')) {
            mappings.push(entry);
        } else if (normType.includes('exchange') || normType.includes('interface') || normType.includes('flow') || normType.includes('topic')) {
            exchanges.push(entry);
            if (rel.sourceId === el.id || rel.sourceId.startsWith(`${el.id}::`)) consumers.push(entry);
            else producers.push(entry);
        } else if (rel.targetId === el.id || rel.targetId.startsWith(`${el.id}::`)) {
            producers.push(entry);
        } else {
            consumers.push(entry);
        }
    }

    const attrs = (el.attributes ?? {}) as Record<string, unknown>;
    return {
        target: brief(el, services),
        rosTypeName: attrs.rosTypeName ?? undefined,
        attributes: attrs,
        producers,
        consumers,
        exchanges,
        mappings,
        breakingChangeRisk: producers.length + consumers.length + exchanges.length > 0 ? 'high' : 'low',
    };
});

define({
    name: 'memo_domain_glossary',
    description: 'Ubiquitous-language glossary for the model (or a specific package/layer/query): returns domain terms, their MEMO kind, owning package, and definitions from @MemoIdentity and SysML doc comments.',
    inputSchema: {
        type: 'object',
        properties: {
            query: { type: 'string', description: 'Optional substring filter on term name or definition.' },
            layer: { type: 'string', description: 'Optional layer filter (e.g. operational, functional, logical, implementation, assurance).' },
            limit: { type: 'number', description: 'Maximum terms to return (default 50).' },
        },
    },
}, (input, { ctx, services }) => {
    const q = typeof input.query === 'string' ? input.query.trim().toLowerCase() : '';
    const layer = typeof input.layer === 'string' ? input.layer.trim().toLowerCase() : '';
    const limit = typeof input.limit === 'number' && input.limit > 0 ? Math.min(input.limit, 200) : 50;

    const terms = ctx.allElements()
        .filter(e => !layer || (e.layer ?? '').toLowerCase() === layer)
        .map(e => {
            const attrs = (e.attributes ?? {}) as Record<string, unknown>;
            const definition = String(e.doc ?? attrs.shortDescription ?? attrs.rationale ?? '').trim();
            return {
                term: String(attrs.label ?? e.name),
                name: e.name,
                id: e.id,
                shortId: e.shortId,
                kind: e.kind,
                layer: e.layer,
                definition,
                ...(services?.link ? { link: services.link(e) } : {}),
            };
        })
        .filter(t => t.definition.length > 0 || (q.length > 0 && t.term.toLowerCase().includes(q)))
        .filter(t => !q || t.term.toLowerCase().includes(q) || t.definition.toLowerCase().includes(q) || t.kind.toLowerCase().includes(q))
        .slice(0, limit);

    return { count: terms.length, terms };
});

define({
    name: 'memo_test_coverage',
    description: 'Direct (VerifiedBy) and transitive (TestWorkflow / TestScenario / VerificationCase -> Function -> Requirement) verification coverage, including telemetry log evidence attached to TestRun records.',
    inputSchema: {
        type: 'object',
        properties: {
            requirementId: { type: 'string', description: 'Optional requirement id to filter coverage.' },
            testId: { type: 'string', description: 'Optional test element id to filter coverage.' },
        },
    },
}, (input, { ctx }) => {
    const allElements = ctx.allElements();
    const allRelationships = ctx.allRelationships();
    const result = resolveTransitiveVerification(allElements, allRelationships);
    const reqFilter = typeof input.requirementId === 'string' ? input.requirementId : undefined;
    const testFilter = typeof input.testId === 'string' ? input.testId : undefined;

    const telemetryRuns = allElements
        .filter(e => e.kind === 'TestRun')
        .map(e => {
            const attrs = (e.attributes ?? {}) as Record<string, unknown>;
            return {
                id: e.id,
                name: e.name,
                verdict: attrs.verdict,
                telemetryUri: attrs.telemetryUri,
                telemetryFormat: attrs.telemetryFormat,
                plotLayoutRef: attrs.plotLayoutRef,
                anomalySummary: attrs.anomalySummary,
            };
        })
        .filter(r => r.telemetryUri || r.plotLayoutRef || r.anomalySummary);

    return {
        directCount: result.direct.length,
        transitiveCount: result.transitive.length,
        direct: result.direct.filter(l => (!reqFilter || l.requirementId === reqFilter) && (!testFilter || l.testId === testFilter)),
        transitive: result.transitive.filter(l => (!reqFilter || l.requirementId === reqFilter) && (!testFilter || l.testId === testFilter)),
        telemetryRuns,
    };
});

define({
    name: 'memo_query_visualize',
    description: 'Run an ISO GQL / openCypher graph query against the MEMO model and render the result in the requested display format (auto, table, graph Mermaid flowchart, chart/bar/line Mermaid xychart-beta, matrix, list, json, csv).',
    inputSchema: {
        type: 'object',
        required: ['query'],
        properties: {
            query: { type: 'string', description: 'ISO GQL query string, e.g. "MATCH (f:Function)-[:satisfies]->(r:Requirement) RETURN f.name, r.name".' },
            display: { type: 'string', description: 'Display format: auto | table | graph | chart | bar | line | list | matrix | count | json | csv (default: auto).' },
            title: { type: 'string', description: 'Optional chart/diagram title.' },
        },
    },
}, (input, { ctx, registries }) => {
    const query = String(input.query ?? '').trim();
    if (!query) throw new Error('query is required.');
    const display = (typeof input.display === 'string' ? input.display : 'auto') as GqlDisplayFormat;
    const modelInput = {
        elements: Object.fromEntries(ctx.allElements().map(e => [e.id, e])),
        relationships: ctx.allRelationships(),
        registries,
    };
    const result = executeGqlQuery(query, modelInput as any);
    const rendered = formatGqlResult(result, display, {
        ...(typeof input.title === 'string' ? { title: input.title } : {}),
    });
    return {
        columns: result.columns,
        rowCount: result.rows.length,
        display,
        rendered,
        rows: result.rows.slice(0, 100),
    };
});

define({
    name: 'memo_ros_idl',
    description: 'PlotJuggler/ROS 2 bridge: parse OMG IDL or ROS 2 .msg text into MEMO RosMessage SysML v2, or export RosMessage elements from the current model to OMG IDL or .msg format.',
    inputSchema: {
        type: 'object',
        required: ['mode'],
        properties: {
            mode: { type: 'string', enum: ['import', 'export_idl', 'export_msg'], description: 'Operation mode.' },
            source: { type: 'string', description: 'IDL or .msg source text (for mode=import).' },
            format: { type: 'string', enum: ['auto', 'idl', 'msg'], description: 'Input format for mode=import (default: auto).' },
            packageName: { type: 'string', description: 'ROS package name (default: custom_msgs).' },
            messageName: { type: 'string', description: 'Message name when importing a .msg file.' },
            elementId: { type: 'string', description: 'Optional RosMessage element id/name to export (defaults to all RosMessage elements).' },
        },
    },
}, (input, { ctx }) => {
    const mode = String(input.mode ?? 'import');
    if (mode === 'import') {
        const source = String(input.source ?? '');
        if (!source.trim()) throw new Error('source is required for mode="import".');
        const parsed = parseRosIdl(source, {
            format: (input.format as 'auto' | 'idl' | 'msg' | undefined) ?? 'auto',
            packageName: typeof input.packageName === 'string' ? input.packageName : undefined,
            messageName: typeof input.messageName === 'string' ? input.messageName : undefined,
        });
        return {
            parsed,
            sysml: emitRosMessagesSysml(parsed),
        };
    }

    const filter = typeof input.elementId === 'string' ? input.elementId.toLowerCase() : undefined;
    const messages = ctx.allElements()
        .filter(e => e.kind === 'RosMessage' || e.kind === 'DataItem')
        .filter(e => !filter || e.id.toLowerCase() === filter || e.name.toLowerCase() === filter)
        .map(e => {
            const attrs = (e.attributes ?? {}) as Record<string, unknown>;
            const rosTypeName = typeof attrs.rosTypeName === 'string' ? attrs.rosTypeName : `custom_msgs/msg/${e.name}`;
            const pkg = rosTypeName.split('/')[0] || 'custom_msgs';
            const fields = Object.entries(attrs)
                .filter(([k]) => !['rosTypeName', 'label', 'shortDescription', 'providedId', 'status', 'sourceReference'].includes(k))
                .map(([name, val]) => ({
                    name,
                    rawType: typeof val === 'number' ? 'float64' : typeof val === 'boolean' ? 'bool' : 'string',
                    sysmlType: typeof val === 'number' ? 'Real' : typeof val === 'boolean' ? 'Boolean' : 'String',
                    isArray: Array.isArray(val),
                }));
            const spec = { name: e.name, rosTypeName, fields };
            return {
                id: e.id,
                name: e.name,
                rosTypeName,
                output: mode === 'export_msg' ? exportRosMessageToMsg(spec) : exportRosMessageToIdl(spec, pkg),
            };
        });
    return { count: messages.length, messages };
});

// ─── Proposal tools (only with --write) ──────────────────────────────────────
//
// The Model Assistant's proposal tools (`writeTools` in llm/chat-engine.ts), so an IDE agent proposes
// a change exactly as the assistant does. A proposal is not applied: it waits in
// `memo.ai-proposals.json` until the engineer applies it in Architect (AI Tools › Pending changes).

function proposalTools(): McpTool[] {
    return writeTools().map(tool => ({
        name: tool.name,
        description: `${tool.description} The change waits for the engineer to apply it in MEMO Architect (AI Tools › Pending changes); it is not written to the model.`,
        inputSchema: tool.inputSchema,
    }));
}

// ─── Registry access ─────────────────────────────────────────────────────────

/**
 * The tool that scopes this server's answers to one system, which it keeps for the rest of the
 * session. Not in the registry: only a long-lived MCP session has a choice to keep.
 */
const SELECT_SYSTEM: McpTool = {
    name: 'memo_select_system',
    description: 'Scope every later answer in this session to one system or system of systems, by id, short id or name (memo_systems lists them): searches list its elements and validation judges its elements only. Pass no system to go back to the whole model.',
    inputSchema: { type: 'object', properties: { system: { type: 'string', description: 'The system; omit for the whole model.' } } },
};

/** What one MCP session keeps between calls. */
export interface McpSession {
    /** The system the answers are scoped to, as asked for. */
    system?: string;
}

export function listTools(allowWrites: boolean): McpTool[] {
    const read = [...registry.map(r => r.tool), SELECT_SYSTEM];
    return allowWrites ? [...read, ...proposalTools()] : read;
}

/** Where an element opens in the MEMO Architect at `base`, for answers to carry. */
export function architectLink(base: string) {
    const root = base.replace(/\/$/, '');
    return (element: { id: string; shortId?: string; idFamily?: string }) =>
        `${root}/catalog/${encodeURIComponent(element.idFamily ?? '_')}/${encodeURIComponent(element.shortId ?? element.id)}`;
}

/** The services a loaded project gives the tools: links, the Guide and change impact, scoped as the project is. */
export function projectServices(project: LoadedProject): ToolServices {
    const head = {
        model: project.model.model, registries: project.model.registries ?? {}, api: project.model.api,
        constraints: project.constraints, packages: project.methodologyPackages,
    };
    return {
        // The Architect running on this project, read per answer: it may have started after this session.
        link: element => architectLink(architectAddress(project.projectRoot))(element),
        viewLink: view => `${architectAddress(project.projectRoot).replace(/\/$/, '')}/viewpoints/${encodeURIComponent(view.diagramType)}/${encodeURIComponent(view.id)}`,
        guide: () => evaluateWorkspaceGuide({
            api: project.model.api, model: project.model.model, registries: project.model.registries ?? {},
            constraints: project.constraints, packages: project.methodologyPackages, workspace: project.workspace?.id,
        }),
        impact: target => computeChangeImpact({
            projectRoot: project.projectRoot, target, head, build: { config: { toolchain: project.config.toolchain } },
        }),
        systems: () => ({ systems: project.systems, selected: project.workspace?.name }),
    };
}

/** The read tools, which any caller holding a loaded model can run. */
export function readTools(): McpTool[] {
    return registry.map(r => r.tool);
}

/**
 * Run one read tool against a model the caller already holds. Returns undefined
 * when `name` is not a read tool, so a caller can try its own tools next.
 */
export async function runReadTool(
    name: string,
    input: Record<string, any>,
    context: ReadToolContext,
): Promise<unknown> {
    const entry = registry.find(r => r.tool.name === name);
    if (!entry) return undefined;
    return entry.handler(input ?? {}, context);
}

/** Run one tool against a freshly-loaded project, scoped as the session asked. */
export async function callTool(
    name: string,
    input: Record<string, any>,
    projectRoot: string,
    allowWrites: boolean,
    client?: string,
    session: McpSession = {},
): Promise<unknown> {
    if (name === SELECT_SYSTEM.name) {
        const system = typeof input?.system === 'string' && input.system.trim() ? input.system.trim() : undefined;
        // Loading it is what checks the name; a wrong one is refused and the scope stays as it was.
        const scoped = await loadProject(projectRoot, system);
        session.system = system;
        return { scopedTo: scoped.workspace ?? 'the whole model', elements: scoped.ctx.totalElements() };
    }
    const entry = registry.find(r => r.tool.name === name);
    const proposes = !entry && proposalTools().some(tool => tool.name === name);
    if (!entry && !proposes) throw new Error(`Unknown tool "${name}".`);
    if (proposes && !allowWrites) {
        throw new Error(`Tool "${name}" proposes a model change and this server is read-only. Turn on "Let AI tools propose edits" in the workbench (Settings › Jupyter and AI tools), or start the server with \`--write\`.`);
    }
    const project = await loadProject(projectRoot, session.system);
    const { ctx, ontology, registries } = project;
    if (entry) return entry.handler(input ?? {}, { ctx, ontology, registries, services: projectServices(project), views: project.views });

    const staged = stageProposal(name, input ?? {}, { ctx, ontology, registries, views: project.views, waiting: readProposalQueue(projectRoot) });
    if (!staged) throw new Error(`Unknown tool "${name}".`);
    if (staged.isError) throw new Error(staged.message);
    const queue = appendProposals(projectRoot, staged.added, client);
    return {
        proposed: staged.added.map(change => change.summary),
        waiting: queue.length,
        note: 'Not applied. The engineer reviews and applies it in MEMO Architect under AI Tools › Pending changes.',
    };
}
