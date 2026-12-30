import { LayoutSaveObservation } from '../diagram/layout-save-observation';
// ─── WebSocket Client ─────────────────────────────────────────────────────────
//
// Connects to the CLI dev server WebSocket and dispatches messages
// to the Zustand store. Auto-reconnects on disconnect.
//
// For static builds (memo build), model data is embedded in the HTML as
// window.__MEMO_DATA__. If present, we load from that instead of WebSocket.
// ─────────────────────────────────────────────────────────────────────────────

import { useModelStore } from './model-store';
import type { DhfDoc, DhfSettings } from './model-store';
import { isReadOnlyMessage } from '@engine/browser';
import type { DefinitionVersion } from '@engine/browser';
import type { ServerMessage, RestartRequiredMessage, SourceCoherenceMessage, EditConflictMessage, ModelMutationPrecondition, DiagramCreateMessage, DiagramUpdateMessage, DiagramDeleteMessage, DiagramParseMessage, DiagramLayout, CsvImportMessage, DiagramSourceResultMessage, DhfDocDTO, DhfRepoTemplateInfo, ScreenCaptureUploadResultMessage, WorkspaceRevision, ElementMutationResultMessage, ElementSourceResultMessage, PackageMutationResultMessage, MethodologySourceResultMessage, DashboardScope, RuleFormPayload, RulePreviewResultMessage, RuleCreateResultMessage, SourceImportPayload, SourceImportResultMessage, SbomImportResultMessage, BomImportResultMessage, SuspectReviewResultMessage, ReleaseCreateResultMessage, ReleaseDiffResultMessage, DeviceDhfResultMessage, ReleaseDhfResultMessage, DocumentAddResultMessage, DocumentAddRequest, GuideResultMessage, HealthResultMessage, ImpactResultMessage, DiagramResultMessage, QueryResultMessage } from '@engine/browser';
import type {
    RelationshipCreateRequest, RelationshipCreateBatchResultMessage, RelationshipCreateResultMessage,
    RelationshipDeleteRequest, RelationshipDeleteResultMessage,
    RelationshipUpdateRequest, RelationshipUpdateResultMessage,
    ElementDeleteResultMessage,
} from '@engine/browser';
import type { DashboardDTO, ChatMessage, MemoElement, ProposedChange, UserPreferencesDTO } from '@engine/browser';

type ExtendedServerMessage = ServerMessage | {
    type: 'dhf:template:save:result';
    payload: { requestId: string; path?: string; error?: string };
};

/** Embedded data injected by `memo build` */
interface EmbeddedData {
    dashboards?: DashboardDTO[];
    model: any;
    validation: any;
    completeness: any;
}

declare global {
    interface Window {
        __MEMO_DATA__?: EmbeddedData;
    }
}

const layoutSaveObservation = new LayoutSaveObservation();
export const getDiagramLayoutSaveObservation = (id: string) => layoutSaveObservation.read(id);
let ws: WebSocket | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let reconnectAttempts = 0;
const MAX_RECONNECT_DELAY = 10000;
/** Block model updates after restart-required until the page reloads */
let restartPending = false;
/** Ontology hash received from the first ontology:packages message this session */
let currentOntologyHash: string | null = null;
let workspaceSessionId: string | null = null;
let workspaceRevision: number | null = null;
let awaitingWorkspaceSnapshot = false;
const diagramSourceRequests = new Map<string, {
    resolve: (payload: DiagramSourceResultMessage['payload']) => void;
    reject: (error: Error) => void;
    timer: ReturnType<typeof setTimeout>;
}>();

function settleDiagramSourceRequest(payload: DiagramSourceResultMessage['payload']): void {
    const pending = diagramSourceRequests.get(payload.requestId);
    if (!pending) return;
    clearTimeout(pending.timer);
    diagramSourceRequests.delete(payload.requestId);
    // A conflict is an answer, not a failure: it carries the current file so
    // the caller can show both sides. Only real errors reject.
    if (payload.success || payload.conflict) pending.resolve(payload);
    else pending.reject(new Error(payload.error || `Could not ${payload.operation} diagram source.`));
}

function rejectDiagramSourceRequests(message: string): void {
    for (const pending of diagramSourceRequests.values()) {
        clearTimeout(pending.timer);
        pending.reject(new Error(message));
    }
    diagramSourceRequests.clear();
}

/** Apply a publication only if it continues the current workspace revision. */
function acceptsWorkspaceRevision(revision: WorkspaceRevision | undefined): boolean {
    // Static exports and older servers remain readable; live Tools servers
    // attach this envelope to all model/validation/completeness publications.
    if (!revision) return true;
    if (revision.snapshot) {
        workspaceSessionId = revision.workspaceSessionId;
        workspaceRevision = revision.revision;
        awaitingWorkspaceSnapshot = false;
        return true;
    }
    if (awaitingWorkspaceSnapshot) return false;
    if (workspaceSessionId !== revision.workspaceSessionId || workspaceRevision === null) {
        awaitingWorkspaceSnapshot = true;
        requestRefresh();
        return false;
    }
    // The state triplet from one rebuild all bears this revision.
    if (revision.revision === workspaceRevision) return true;
    if (revision.baseRevision === workspaceRevision && revision.revision === workspaceRevision + 1) {
        workspaceRevision = revision.revision;
        return true;
    }
    awaitingWorkspaceSnapshot = true;
    requestRefresh();
    return false;
}

// ─── Relationship authoring requests ────────────────────────────────────────

/** One in-flight relationship mutation, keyed by requestId. */
interface PendingRequest<T> {
    resolve: (payload: T) => void;
    reject: (error: Error) => void;
    timer: ReturnType<typeof setTimeout>;
}

type RelationshipCreatePayload = RelationshipCreateResultMessage['payload'];
type RelationshipDeletePayload = RelationshipDeleteResultMessage['payload'];
type RelationshipUpdatePayload = RelationshipUpdateResultMessage['payload'];

const relationshipCreateRequests = new Map<string, PendingRequest<RelationshipCreatePayload>>();
const relationshipBatchRequests = new Map<string, PendingRequest<RelationshipCreateBatchResultMessage['payload']>>();
const relationshipDeleteRequests = new Map<string, PendingRequest<RelationshipDeletePayload>>();
const relationshipUpdateRequests = new Map<string, PendingRequest<RelationshipUpdatePayload>>();
const elementDeleteRequests = new Map<string, PendingRequest<ElementDeleteResultMessage['payload']>>();
const elementMutationRequests = new Map<string, PendingRequest<ElementMutationResultMessage['payload']>>();
const packageMutationRequests = new Map<string, PendingRequest<PackageMutationResultMessage['payload']>>();
const methodologySourceRequests = new Map<string, PendingRequest<MethodologySourceResultMessage['payload']>>();
const rulePolicyWriteRequests = new Map<string, PendingRequest<any>>();
const rulePreviewRequests = new Map<string, PendingRequest<RulePreviewResultMessage['payload']>>();
const ruleCreateRequests = new Map<string, PendingRequest<RuleCreateResultMessage['payload']>>();
const screenCaptureUploadRequests = new Map<string, PendingRequest<ScreenCaptureUploadResultMessage['payload']>>();
const sourceImportRequests = new Map<string, PendingRequest<SourceImportResultMessage['payload']>>();
const sbomImportRequests = new Map<string, PendingRequest<{ requestId: string; path?: string; error?: string }>>();
const bomImportRequests = new Map<string, PendingRequest<{ requestId: string; path?: string; error?: string }>>();
const suspectReviewRequests = new Map<string, PendingRequest<SuspectReviewResultMessage['payload']>>();
const releaseCreateRequests = new Map<string, PendingRequest<ReleaseCreateResultMessage['payload'] & { requestId: string }>>();
const documentAddRequests = new Map<string, PendingRequest<DocumentAddResultMessage['payload'] & { requestId: string }>>();
const healthRequests = new Map<string, PendingRequest<HealthResultMessage['payload'] & { requestId: string }>>();
const guideRequests = new Map<string, PendingRequest<GuideResultMessage['payload'] & { requestId: string }>>();
const impactRequests = new Map<string, PendingRequest<ImpactResultMessage['payload'] & { requestId: string }>>();
const diagramRequests = new Map<string, PendingRequest<DiagramResultMessage['payload'] & { requestId: string }>>();
const queryRequests = new Map<string, PendingRequest<QueryResultMessage['payload'] & { requestId: string }>>();
const releaseDhfRequests = new Map<string, PendingRequest<ReleaseDhfResultMessage['payload'] & { requestId: string }>>();
const deviceDhfRequests = new Map<string, PendingRequest<DeviceDhfResultMessage['payload'] & { requestId: string }>>();
type DefinitionHistoryResult = { requestId: string; error?: string; versions?: DefinitionVersion[] };
const releaseDiffRequests = new Map<string, PendingRequest<ReleaseDiffResultMessage['payload'] & { requestId: string }>>();
const definitionHistoryRequests = new Map<string, PendingRequest<DefinitionHistoryResult>>();
const elementSourceRequests = new Map<string, PendingRequest<ElementSourceResultMessage['payload']>>();

/**
 * Resolve an in-flight mutation with the server's answer.
 *
 * Both outcomes resolve — a rejected relationship is a normal result the UI
 * renders as a diagnostic, not an exception. Only transport failures reject.
 */
function settleRelationshipRequest<T extends { requestId: string }>(
    payload: T,
    pending: Map<string, PendingRequest<T>>,
): void {
    const request = pending.get(payload.requestId);
    if (!request) return;
    clearTimeout(request.timer);
    pending.delete(payload.requestId);
    request.resolve(payload);
}

/**
 * How long a mutating request may wait for its answer.
 *
 * Every write is answered only AFTER the server has recompiled the whole
 * project through the selected lowering provider — `writeElement` lowers before
 * replying, deliberately, so the identity the client edits next is the one the
 * write produced. On a large model that lowering is seconds, not milliseconds:
 * measured 10-14s on a ~6,000-element project, and longer when queued behind
 * another rebuild. The previous 15s expired on writes that were succeeding, and
 * reported "the server did not answer" for an edit already on disk.
 *
 * This is not an estimate of the recompile. It is "long enough that a write is
 * bounded by the write, not by this number" — a request timeout that fires
 * early does not fail safe, it reports a lie.
 */
const WRITE_REQUEST_TIMEOUT_MS = 300_000;

/** Fail every in-flight mutation, so no pending row is left waiting forever. */
function rejectRelationshipRequests(message: string): void {
    for (const map of [healthRequests, definitionHistoryRequests, elementSourceRequests, relationshipCreateRequests, relationshipBatchRequests, relationshipDeleteRequests, relationshipUpdateRequests, elementDeleteRequests, screenCaptureUploadRequests, packageMutationRequests, sourceImportRequests, sbomImportRequests, bomImportRequests, suspectReviewRequests, releaseCreateRequests, documentAddRequests, releaseDiffRequests, deviceDhfRequests, releaseDhfRequests, guideRequests, impactRequests, diagramRequests, queryRequests] as Map<string, PendingRequest<any>>[]) {
        for (const pending of map.values()) {
            clearTimeout(pending.timer);
            pending.reject(new Error(message));
        }
        map.clear();
    }
    for (const pending of elementMutationRequests.values()) {
        clearTimeout(pending.timer);
        pending.reject(new Error(message));
    }
    elementMutationRequests.clear();
    for (const pending of rulePolicyWriteRequests.values()) {
        clearTimeout(pending.timer);
        pending.reject(new Error('The development server disconnected.'));
    }
    rulePolicyWriteRequests.clear();
    for (const requests of [rulePreviewRequests, ruleCreateRequests]) {
        for (const pending of requests.values()) {
            clearTimeout(pending.timer);
            pending.reject(new Error('The development server disconnected.'));
        }
        requests.clear();
    }
    for (const pending of methodologySourceRequests.values()) {
        clearTimeout(pending.timer);
        pending.reject(new Error(message));
    }
    methodologySourceRequests.clear();
}

function sendRelationshipRequest<T extends { requestId: string }>(
    type: 'relationship:create' | 'relationship:create:batch' | 'relationship:delete' | 'relationship:update' | 'element:delete'
        | 'import:preview' | 'import:apply' | 'sbom:import' | 'bom:import' | 'suspect:review' | 'release:create' | 'dhf:document:add' | 'release:diff' | 'definition:history' | 'dhf:device:generate' | 'dhf:release:generate' | 'dhf:release:read' | 'guide:evaluate' | 'health:history' | 'health:record' | 'impact:compute'
        | 'diagram:create' | 'diagram:update' | 'query:run' | 'element:source:request' | 'element:source:save',
    request: Record<string, unknown>,
    pending: Map<string, PendingRequest<T>>,
): Promise<T> {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
        return Promise.reject(new Error('The development server is not connected.'));
    }
    const requestId = `${type}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => {
            pending.delete(requestId);
            reject(new Error('The server did not answer the relationship request.'));
        }, WRITE_REQUEST_TIMEOUT_MS);
        pending.set(requestId, { resolve, reject, timer });
        ws!.send(JSON.stringify({ type, payload: { ...request, requestId } }));
    });
}

/**
 * The IR identity of an element in the revision currently on screen.
 *
 * What a write is addressed to (§6.2). Quoting it is how a write made against a
 * model that has since changed is *detected* rather than applied to whatever
 * now answers to the same name — the server refuses a stale one outright.
 * Undefined for an element the current revision does not project, in which case
 * the server falls back to its own lookup.
 */
function irIdentityOf(elementId: string): string | undefined {
    return useModelStore.getState().model?.irIdentities?.[elementId];
}

function sourcePrecondition(sourceFile: string, targetElementIds: string[]): ModelMutationPrecondition | undefined {
    const model = useModelStore.getState().model;
    if (!workspaceSessionId || workspaceRevision === null || !model) return undefined;
    return {
        workspaceSessionId,
        baseRevision: workspaceRevision,
        sourceFile,
        expectedSourceHash: model.sourceHashes?.[sourceFile] ?? '',
        targetElementIds,
    };
}

/**
 * Load embedded data if available (static build), otherwise connect WebSocket.
 */
export function loadEmbeddedData(): boolean {
    const data = window.__MEMO_DATA__;
    if (!data) return false;

    const store = useModelStore.getState();
    store.setConnected(true);
    store.setDashboards(data.dashboards ?? []);
    if (data.model) store.setModel(data.model);
    if (data.validation) store.setValidation(data.validation);
    if (data.completeness) store.setCompleteness(data.completeness);
    return true;
}

export function connectWebSocket(url?: string): void {
    // If running as a static build, don't connect WebSocket
    if (window.__MEMO_DATA__) return;

    installDhfPersistence();

    const wsUrl = url || `ws://${window.location.host}`;

    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        return; // Already connected
    }

    ws = new WebSocket(wsUrl);
    const store = useModelStore.getState();
    // A pinned view sends only reads. The server refuses the rest by name; this keeps the refusal from
    // being the first the person learns of, and stops a save of a role or workspace being sent at all.
    const send = ws.send.bind(ws);
    ws.send = (data: Parameters<WebSocket['send']>[0]) => {
        if (useModelStore.getState().pinned && typeof data === 'string') {
            let type = '';
            try { type = JSON.parse(data).type; } catch { /* sent as is */ }
            if (type && !isReadOnlyMessage(type)) {
                store.setVersionError('This is a pinned, read-only view; nothing can be changed in it. Open the working version to edit.');
                return;
            }
        }
        send(data);
    };

    ws.onopen = () => {
        store.setConnected(true);
        reconnectAttempts = 0;
        currentOntologyHash = null; // reset on each fresh connection
        restartPending = false;
        workspaceSessionId = null;
        workspaceRevision = null;
        awaitingWorkspaceSnapshot = false;
        store.setRestartRequired(null);
        sendVersionsList();
        if (reconnectTimer) {
            clearTimeout(reconnectTimer);
            reconnectTimer = null;
        }
    };

    let receivedPreferences = false;
    ws.onmessage = (event) => {
        try {
            const msg: ExtendedServerMessage = JSON.parse(event.data);
            // The server echoes each save. Applying an older echo can move the
            // user back to a scope they already left.
            if (msg.type === 'user-preferences') {
                if (receivedPreferences) return;
                receivedPreferences = true;
            }
            handleMessage(msg);
        } catch {
            // Ignore malformed messages
        }
    };

    ws.onclose = () => {
        store.setConnected(false);
        rejectDiagramSourceRequests('The development server disconnected.');
        rejectRelationshipRequests('The development server disconnected.');
        ws = null;
        // Exponential backoff: 2s, 4s, 8s, capped at 10s
        reconnectAttempts++;
        const delay = Math.min(2000 * Math.pow(2, reconnectAttempts - 1), MAX_RECONNECT_DELAY);
        reconnectTimer = setTimeout(() => connectWebSocket(url), delay);
    };

    ws.onerror = () => {
        // onclose will fire after this
    };
}

function handleMessage(msg: ExtendedServerMessage): void {
    const store = useModelStore.getState();

    switch (msg.type) {
        case 'app:restart-required':
            restartPending = true;
            store.setRestartRequired(msg as RestartRequiredMessage);
            return;
        case 'app:edit-conflict':
            store.setEditConflict((msg as EditConflictMessage).payload);
            return;
        case 'model:update':
            if (restartPending) return; // ignore stale updates from old server
            if (!acceptsWorkspaceRevision(msg.revision)) return;
            if (msg.revision?.modelDelta && !msg.revision.snapshot && store.model) {
                const elements = { ...store.model.elements, ...msg.revision.modelDelta.upsertElements };
                for (const id of msg.revision.modelDelta.removeElementIds) delete elements[id];
                store.setModel({ ...store.model, ...msg.revision.modelDelta.patch, elements });
            } else {
                store.setModel(msg.payload);
            }
            break;
        case 'source:coherence':
            // Deliberately not gated on restartPending: this is how a client
            // learns the canvas it is showing is the last good one, and how it
            // learns the source parses again. Neither involves a restart.
            store.setSourceCoherence((msg as SourceCoherenceMessage).payload);
            break;
        case 'source:changed':
            if (restartPending) return;
            store.applySourceChange(msg.payload);
            break;
        case 'validation:update':
            if (restartPending) return;
            if (!acceptsWorkspaceRevision(msg.revision)) return;
            store.setValidation(msg.payload);
            break;
        case 'completeness:update':
            if (restartPending) return;
            if (!acceptsWorkspaceRevision(msg.revision)) return;
            store.setCompleteness(msg.payload);
            break;
        case 'methodology:update':
            if (restartPending) return;
            store.setMethodology(msg.payload);
            break;
        case 'rules:update':
            if (restartPending) return;
            store.setEffectiveRules(msg.payload.rules, msg.payload.diagnostics, msg.payload.clauses, msg.payload.projectFiles, msg.payload.relationshipEndScopes);
            break;
        case 'rule:policy:write:result':
            settleRelationshipRequest(msg.payload, rulePolicyWriteRequests);
            break;
        case 'rule:preview:result':
            settleRelationshipRequest(msg.payload, rulePreviewRequests);
            break;
        case 'rule:create:result':
            settleRelationshipRequest(msg.payload, ruleCreateRequests);
            break;
        case 'error':
            console.error('[MEMO] Server error:', msg.payload.message);
            break;
        case 'diagram:parse:result':
            store.applyDiagramParseResult(msg.payload.diagramId, msg.payload.elementIds, msg.payload.errors);
            break;
        case 'diagram:source:result':
            settleDiagramSourceRequest(msg.payload);
            break;
        case 'relationship:create:result':
            settleRelationshipRequest(msg.payload, relationshipCreateRequests);
            break;
        case 'relationship:create:batch:result':
            settleRelationshipRequest(msg.payload, relationshipBatchRequests);
            break;
        case 'relationship:delete:result':
            settleRelationshipRequest(msg.payload, relationshipDeleteRequests);
            break;
        case 'relationship:update:result':
            settleRelationshipRequest(msg.payload, relationshipUpdateRequests);
            break;
        case 'release:create:result':
            settleRelationshipRequest(msg.payload as ReleaseCreateResultMessage['payload'] & { requestId: string }, releaseCreateRequests);
            break;
        case 'dhf:document:add:result':
            settleRelationshipRequest(msg.payload as DocumentAddResultMessage['payload'] & { requestId: string }, documentAddRequests);
            break;
        case 'diagram:result':
            settleRelationshipRequest(msg.payload as DiagramResultMessage['payload'] & { requestId: string }, diagramRequests);
            break;
        case 'query:result':
            settleRelationshipRequest(msg.payload as QueryResultMessage['payload'] & { requestId: string }, queryRequests);
            break;
        case 'impact:result':
            settleRelationshipRequest(msg.payload as ImpactResultMessage['payload'] & { requestId: string }, impactRequests);
            break;
        case 'health:result':
            settleRelationshipRequest(msg.payload as HealthResultMessage['payload'] & { requestId: string }, healthRequests);
            break;
        case 'guide:result':
            settleRelationshipRequest(msg.payload as GuideResultMessage['payload'] & { requestId: string }, guideRequests);
            break;
        case 'dhf:device:result':
            settleRelationshipRequest(msg.payload as DeviceDhfResultMessage['payload'] & { requestId: string }, deviceDhfRequests);
            break;
        case 'dhf:release:result':
            settleRelationshipRequest(msg.payload as ReleaseDhfResultMessage['payload'] & { requestId: string }, releaseDhfRequests);
            break;
        case 'release:diff:result':
            settleRelationshipRequest(msg.payload as ReleaseDiffResultMessage['payload'] & { requestId: string }, releaseDiffRequests);
            break;
        case 'element:source:result':
            settleRelationshipRequest(msg.payload, elementSourceRequests);
            break;
        case 'definition:history:result':
            settleRelationshipRequest(msg.payload as DefinitionHistoryResult, definitionHistoryRequests);
            break;
        case 'source-import:result':
            settleRelationshipRequest(msg.payload, sourceImportRequests);
            break;
        case 'sbom:import:result':
            settleRelationshipRequest(msg.payload as { requestId: string; path?: string; error?: string }, sbomImportRequests);
            break;
        case 'bom:import:result':
            settleRelationshipRequest(msg.payload as { requestId: string; path?: string; error?: string }, bomImportRequests);
            break;
        case 'suspect:review:result':
            settleRelationshipRequest(msg.payload, suspectReviewRequests);
            break;
        case 'element:delete:result':
            settleRelationshipRequest(msg.payload, elementDeleteRequests);
            break;
        case 'element:mutation:result':
            settleRelationshipRequest(msg.payload, elementMutationRequests);
            break;
        case 'package:mutation:result':
            settleRelationshipRequest(msg.payload, packageMutationRequests);
            break;
        case 'methodology:source:result':
            settleRelationshipRequest(msg.payload, methodologySourceRequests);
            break;
        case 'screen-capture:upload:result':
            settleRelationshipRequest(msg.payload, screenCaptureUploadRequests);
            break;
        case 'ontology:packages': {
            const hash = (msg.payload as any).ontologyHash as string | undefined;
            if (hash) {
                if (currentOntologyHash === null) {
                    currentOntologyHash = hash;
                } else if (currentOntologyHash !== hash) {
                    // Hash mismatch — stale server messages after a restart race
                    restartPending = true;
                    store.setRestartRequired({
                        type: 'app:restart-required',
                        reason: 'ontology-source-changed',
                        changedFile: '(server restarted with different ontology)',
                        instruction: 'Reload the page to connect to the new server.',
                    } as RestartRequiredMessage);
                    return;
                }
            }
            store.setAvailableOntologies(msg.payload.packages);
            break;
        }
        case 'ontology:install:result':
            store.setOntologyInstallStatus({
                installing: false,
                lastInstalled: msg.payload.success ? msg.payload.packageName : undefined,
                error: msg.payload.error,
            });
            break;
        case 'ontology:remove:result':
            store.setOntologyInstallStatus({ installing: false });
            break;
        case 'diagram:layout':
            store.mergeDiagramLayouts(Object.fromEntries(Object.entries(msg.payload.layouts)
                .filter(([id, layout]) => layoutSaveObservation.accept(id, layout))));
            break;
        case 'diagram:layout:saved':
            layoutSaveObservation.observed(msg.payload.diagramId, msg.payload.requestId, msg.payload.error);
            break;
        case 'import:result':
            store.setImportResult(msg.payload);
            break;
        case 'llm:status':
            store.setLlmStatus(msg.payload.available, msg.payload.provider, msg.payload.model);
            break;
        case 'llm:settings':
            store.setLlmSettings(msg.payload.settings);
            break;
        case 'ai:proposals':
            store.setAiProposals(msg.payload.proposals);
            break;
        case 'llm:chat:delta':
            store.appendLlmStream(msg.payload.requestId, msg.payload.text);
            break;
        case 'ai:clients':
            store.setAiClients(msg.payload.clients, msg.payload.error, msg.payload.projectRoot);
            break;
        case 'ai:clients:check:result':
            store.resolveLlmRequest(msg.payload.requestId, msg.payload.check);
            break;
        case 'ai:proposals:result':
            if (msg.payload.error) {
                store.rejectLlmRequest(msg.payload.requestId, msg.payload.error);
            } else {
                store.resolveLlmRequest(msg.payload.requestId, {
                    applied: msg.payload.applied ?? [],
                    failed: msg.payload.failed ?? [],
                });
            }
            break;
        case 'toolchain:settings':
            store.setToolchainSettings(msg.payload.settings);
            break;
        case 'toolchain:settings:save:result':
            // Requests share the pending-request registry the LLM calls use.
            if (msg.payload.error) {
                store.rejectLlmRequest(msg.payload.requestId, msg.payload.error);
            } else {
                store.resolveLlmRequest(msg.payload.requestId, msg.payload);
            }
            break;
        case 'llm:ask:result':
            if (msg.payload.error) {
                store.rejectLlmRequest(msg.payload.requestId, msg.payload.error);
            } else {
                store.resolveLlmRequest(msg.payload.requestId, msg.payload.answer);
            }
            break;
        case 'llm:chat:result':
            if (msg.payload.error) {
                store.rejectLlmRequest(msg.payload.requestId, msg.payload.error);
            } else {
                store.resolveLlmRequest(msg.payload.requestId, {
                    answer: msg.payload.answer,
                    proposedChanges: msg.payload.proposedChanges ?? [],
                    messages: msg.payload.messages ?? [],
                    truncated: msg.payload.truncated,
                });
            }
            break;
        case 'llm:chat:apply:result':
            if (msg.payload.error) {
                store.rejectLlmRequest(msg.payload.requestId, msg.payload.error);
            } else {
                store.resolveLlmRequest(msg.payload.requestId, {
                    applied: msg.payload.applied ?? [],
                    failed: msg.payload.failed ?? [],
                });
            }
            break;
        case 'llm:settings:save:result':
            if (msg.payload.error) {
                store.rejectLlmRequest(msg.payload.requestId, msg.payload.error);
            } else {
                store.resolveLlmRequest(msg.payload.requestId, msg.payload.settings);
            }
            break;
        case 'llm:generate:result':
            if (msg.payload.error) {
                store.rejectLlmRequest(msg.payload.requestId, msg.payload.error);
            } else {
                // The browser package can be older than the server during a
                // rolling upgrade. Keep this additive protocol extension
                // readable while the published tools types catch up.
                const generated = msg.payload as typeof msg.payload & {
                    initialSysml?: string; attempts?: number; diagnostics?: any[];
                    changeRecord?: { guidanceVersion: string; compiler: { id: string; version?: string } };
                };
                store.resolveLlmRequest(generated.requestId, {
                    sysml: generated.sysml,
                    initialSysml: generated.initialSysml,
                    explanation: generated.explanation,
                    suggestedFile: generated.suggestedFile,
                    attempts: generated.attempts,
                    diagnostics: generated.diagnostics ?? [],
                    changeRecord: generated.changeRecord,
                });
            }
            break;
        case 'llm:draft:result':
            if (msg.payload.error) {
                store.rejectLlmRequest(msg.payload.requestId, msg.payload.error);
            } else {
                store.resolveLlmRequest(msg.payload.requestId, {
                    markdown: msg.payload.markdown,
                    summary: msg.payload.summary,
                });
            }
            break;
        case 'llm:suggest:result':
            if (msg.payload.error) {
                store.rejectLlmRequest(msg.payload.requestId, msg.payload.error);
            } else {
                store.resolveLlmRequest(msg.payload.requestId, msg.payload.suggestions);
            }
            break;
        case 'user-preferences':
            store.applyUserPreferences(msg.payload, msg.projectDefaults);
            break;
        case 'pinned:info':
            store.setPinned(msg.payload);
            // A release of one system opens on that system, for this session only (a pinned view saves nothing).
            if (msg.payload.workspace) useModelStore.setState({ workspace: msg.payload.workspace });
            break;
        case 'versions:notice':
            useModelStore.setState({ versionNotice: msg.payload.message });
            break;
        case 'versions:update':
            store.setVersionRefs(msg.payload.refs);
            break;
        case 'version:ready':
            // The pinned view is a server of its own: go there.
            store.setVersionOpening(null);
            window.location.assign(msg.payload.url);
            break;
        case 'version:error':
            store.setVersionOpening(null);
            store.setVersionError(msg.payload.error);
            break;
        case 'dashboards':
            store.setDashboards(msg.payload.dashboards);
            break;
        case 'dashboard:result': {
            const pending = msg.payload.requestId ? dashboardRequests.get(msg.payload.requestId) : undefined;
            if (pending) {
                dashboardRequests.delete(msg.payload.requestId!);
                clearTimeout(pending.timer);
                if (msg.payload.ok) pending.resolve();
                else pending.reject(new Error(msg.payload.error ?? 'The dashboard could not be written.'));
            }
            break;
        }
        case 'dhf:docs':
            applyServerDhfSnapshot(() => store.setDhfDocuments(msg.payload.docs as DhfDoc[]));
            break;
        case 'dhf:settings':
            applyServerDhfSnapshot(() => store.hydrateDhfSettings(msg.payload.settings as Partial<DhfSettings>));
            break;
        case 'dhf:templates:result':
            store.resolveLlmRequest(msg.payload.requestId, msg.payload.templates);
            break;
        case 'dhf:template:content':
            if (msg.payload.error) {
                store.rejectLlmRequest(msg.payload.requestId, msg.payload.error);
            } else {
                store.resolveLlmRequest(msg.payload.requestId, msg.payload.content);
            }
            break;
        case 'dhf:template:save:result':
            if (msg.payload.error) {
                store.rejectLlmRequest(msg.payload.requestId, msg.payload.error);
            } else {
                store.resolveLlmRequest(msg.payload.requestId, { path: msg.payload.path });
            }
            break;
        case 'dhf:asset:save:result':
            if (msg.payload.error) {
                store.rejectLlmRequest(msg.payload.requestId, msg.payload.error);
            } else {
                store.resolveLlmRequest(msg.payload.requestId, { url: msg.payload.url });
            }
            break;
    }
}

// ─── DHF persistence ─────────────────────────────────────────────────────────
//
// All DHF document/settings edits flow through the store; a subscription here
// diffs each state change and persists it to the dev server, so every UI call
// site (create, edit, delete, settings) is covered without extra plumbing.
// Server snapshots are applied under a flag so they are not echoed back.

let applyingServerSnapshot = false;
const DHF_SAVE_DEBOUNCE_MS = 600;
const pendingDocSaves = new Map<string, ReturnType<typeof setTimeout>>();
let pendingSettingsSave: ReturnType<typeof setTimeout> | null = null;

function applyServerDhfSnapshot(apply: () => void): void {
    applyingServerSnapshot = true;
    try { apply(); } finally { applyingServerSnapshot = false; }
}

function sendRaw(message: unknown): void {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(message));
    }
}

function scheduleDocSave(doc: DhfDoc): void {
    const prev = pendingDocSaves.get(doc.id);
    if (prev) clearTimeout(prev);
    pendingDocSaves.set(doc.id, setTimeout(() => {
        pendingDocSaves.delete(doc.id);
        const current = useModelStore.getState().dhfDocuments.find(d => d.id === doc.id);
        if (current) sendRaw({ type: 'dhf:doc:save', payload: { doc: current as DhfDocDTO } });
    }, DHF_SAVE_DEBOUNCE_MS));
}

// model-store imports this module (send helpers), so the subscription cannot
// run at module init — the store may not exist yet in the cycle. It is
// installed on the first connectWebSocket() call instead.
let dhfPersistenceInstalled = false;
function installDhfPersistence(): void {
    if (dhfPersistenceInstalled) return;
    dhfPersistenceInstalled = true;
    useModelStore.subscribe((state, prevState) => {
    if (applyingServerSnapshot) return;

    if (state.dhfDocuments !== prevState.dhfDocuments) {
        const prevById = new Map(prevState.dhfDocuments.map(d => [d.id, d]));
        for (const doc of state.dhfDocuments) {
            if (prevById.get(doc.id) !== doc) scheduleDocSave(doc);
            prevById.delete(doc.id);
        }
        for (const removedId of prevById.keys()) {
            const timer = pendingDocSaves.get(removedId);
            if (timer) { clearTimeout(timer); pendingDocSaves.delete(removedId); }
            sendRaw({ type: 'dhf:doc:delete', payload: { docId: removedId } });
        }
    }

    if (state.dhfSettings !== prevState.dhfSettings) {
        if (pendingSettingsSave) clearTimeout(pendingSettingsSave);
        pendingSettingsSave = setTimeout(() => {
            pendingSettingsSave = null;
            sendRaw({ type: 'dhf:settings:save', payload: { settings: useModelStore.getState().dhfSettings } });
        }, DHF_SAVE_DEBOUNCE_MS);
    }
    });
}

/** Request the repo's markdown files usable as custom templates */
export function sendDhfTemplatesList(requestId: string): void {
    sendRaw({ type: 'dhf:templates:list', payload: { requestId } });
}

/** Request the content of one repo template file */
export function sendDhfTemplateRead(requestId: string, path: string): void {
    sendRaw({ type: 'dhf:template:read', payload: { requestId, path } });
}

/** Add a reusable project template under dhf/templates. */
export function sendDhfTemplateSave(
    requestId: string,
    title: string,
    content: string,
    category?: string,
    standard?: string,
    extras?: { header?: string; footer?: string; logo?: string },
): void {
    sendRaw({
        type: 'dhf:template:save',
        payload: {
            requestId,
            title,
            content,
            ...(category ? { category } : {}),
            ...(standard !== undefined ? { standard } : {}),
            ...(extras?.header ? { header: extras.header } : {}),
            ...(extras?.footer ? { footer: extras.footer } : {}),
            ...(extras?.logo ? { logo: extras.logo } : {}),
        },
    });
}

/** Upload a branding image asset into assets/branding/. */
export function sendDhfAssetSave(requestId: string, filename: string, base64: string): void {
    sendRaw({ type: 'dhf:asset:save', payload: { requestId, filename, base64 } });
}

export type { DhfRepoTemplateInfo };

// ─── Custom dashboards ───────────────────────────────────────────────────────
//
// Writes go straight to the server and resolve on its `dashboard:result`; the
// list itself is never patched locally — the server's `dashboards` push that
// follows every write (and every external file edit) is the only source.

const dashboardRequests = new Map<string, { resolve: () => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> }>();

function sendDashboardRequest(type: 'dashboard:save' | 'dashboard:delete' | 'dashboard:move', payload: Record<string, unknown>): Promise<void> {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
        return Promise.reject(new Error('The development server is not connected.'));
    }
    const requestId = `dashboard-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            dashboardRequests.delete(requestId);
            reject(new Error('Timed out waiting for the server to write the dashboard.'));
        }, 10000);
        dashboardRequests.set(requestId, { resolve, reject, timer });
        ws!.send(JSON.stringify({ type, payload: { requestId, ...payload } }));
    });
}

export function saveDashboard(id: string, scope: DashboardScope, content: string): Promise<void> {
    return sendDashboardRequest('dashboard:save', { dashboard: { id, scope, content } });
}

export function deleteDashboard(id: string, scope: DashboardScope): Promise<void> {
    return sendDashboardRequest('dashboard:delete', { id, scope });
}

export function moveDashboard(id: string, from: DashboardScope, to: DashboardScope): Promise<void> {
    return sendDashboardRequest('dashboard:move', { id, from, to });
}

export function requestRefresh(): void {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'request:refresh' }));
    }
}

/** Send an element update. `from` is the element the edit started from, so the server writes only what the edit changed. */
export function sendElementUpdate(element: any, from: Partial<MemoElement>): Promise<ElementMutationResultMessage['payload']> {
    const { name, kind, doc, attributes, portSpec } = from;
    return sendElementMutation('element:update', { ...element,
        editedFrom: { name, kind, direction: portSpec?.direction, conjugated: portSpec?.isConjugated, doc, attributes } });
}

/** Send a new element creation to the CLI server */
export function sendElementCreate(element: any): Promise<ElementMutationResultMessage['payload']> {
    return sendElementMutation('element:create', element);
}

function sendElementMutation(
    type: 'element:update' | 'element:create', element: any,
): Promise<ElementMutationResultMessage['payload']> {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
        return Promise.reject(new Error('The development server is not connected.'));
    }
    const requestId = `${type}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const model = useModelStore.getState().model;
    const sourceFile = (element.file as string | undefined) ?? 'model/methodology/project.sysml';
    const expectedSourceHash = model?.sourceHashes?.[sourceFile] ?? '';
    const precondition = workspaceSessionId && workspaceRevision !== null
        ? { workspaceSessionId, baseRevision: workspaceRevision, sourceFile, expectedSourceHash, targetElementIds: [element.id] }
        : undefined;
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            elementMutationRequests.delete(requestId);
            reject(new Error('The server has not answered yet, so the change may still be on its way. Reload the page before making it again.'));
        }, WRITE_REQUEST_TIMEOUT_MS);
        elementMutationRequests.set(requestId, { resolve, reject, timer });
        ws!.send(JSON.stringify({
            type,
            payload: {
                ...element, file: sourceFile, requestId, precondition,
                // Creation has no identity to quote; an update always does.
                ...(type === 'element:update' ? { irIdentity: irIdentityOf(element.id) } : {}),
            },
        }));
    });
}

/**
 * Ask the server to change containment, and wait for its answer.
 *
 * Containment is package membership, and a package is a declaration in project
 * source — so all four operations are server writes, and none of them has a
 * local shortcut. A resolved promise means the source changed; the model the
 * rebuild publishes is what the tree then shows.
 */
export function sendPackageMutation(
    type: 'package:create' | 'package:rename' | 'package:delete' | 'package:move' | 'element:move-package',
    request: Record<string, unknown>,
): Promise<PackageMutationResultMessage['payload']> {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
        return Promise.reject(new Error('The development server is not connected.'));
    }
    const requestId = `${type}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            packageMutationRequests.delete(requestId);
            reject(new Error('The server did not answer the containment change.'));
        }, WRITE_REQUEST_TIMEOUT_MS);
        packageMutationRequests.set(requestId, { resolve, reject, timer });
        ws!.send(JSON.stringify({ type, payload: { ...request, requestId } }));
    });
}

/**
 * Ask the server to create a model relationship, and wait for its answer.
 *
 * The server revalidates the request and writes it into project SysML before
 * responding, so a resolved promise means the relationship is on disk — never
 * assume success from having sent the request.
 */
export function requestRelationshipCreate(
    request: Omit<RelationshipCreateRequest, 'requestId'>,
): Promise<RelationshipCreateResultMessage['payload']> {
    return sendRelationshipRequest('relationship:create', guardedRelationship(request), relationshipCreateRequests);
}

/** Ask the server to create several relationships in one save, and wait for its answer on each. */
export function requestRelationshipCreateBatch(
    requests: Omit<RelationshipCreateRequest, 'requestId'>[],
): Promise<RelationshipCreateBatchResultMessage['payload']> {
    return sendRelationshipRequest('relationship:create:batch', { requests: requests.map(guardedRelationship) }, relationshipBatchRequests);
}

/** The request with the file it edits, the identities of its ends, and what that file is expected to hold. */
function guardedRelationship(request: Omit<RelationshipCreateRequest, 'requestId'>) {
    // The server honours `owningFile` ahead of its own resolution (an existing
    // relationships file in the endpoints' common package, else the source
    // element's file, else a canonical catalog as a LAST resort), so naming the
    // catalog here meant every authored link landed in the last resort — often
    // outside the project's configured source roots, where `memo validate` and
    // the selected compiler never look.
    //
    // The field cannot simply be dropped: the write is guarded by a precondition
    // carrying the expected hash of the file being edited, computed below from
    // this same value, and client and server must name the SAME file or the
    // guard would protect a file the write does not touch. So this keeps naming
    // one and changes WHICH — the source element's own file, which is what the
    // server's own rule picks.
    const owningFile = request.owningFile
        ?? useModelStore.getState().model?.elements[request.sourceId]?.file
        ?? 'model/catalog/relationships.sysml';
    return {
        ...request, owningFile,
        sourceIdentity: irIdentityOf(request.sourceId),
        targetIdentity: irIdentityOf(request.targetId),
        precondition: sourcePrecondition(owningFile, [request.sourceId, request.targetId]),
    };
}

/** Ask the server to delete one relationship usage, and wait for its answer. */
export function requestRelationshipDelete(
    request: Omit<RelationshipDeleteRequest, 'requestId'>,
): Promise<RelationshipDeleteResultMessage['payload']> {
    const relationship = useModelStore.getState().model?.relationships.find(rel => rel.id === request.relationshipId);
    const sourceFile = relationship?.file ?? request.sourceFile;
    return sendRelationshipRequest('relationship:delete', {
        ...request,
        precondition: sourceFile ? sourcePrecondition(sourceFile, [relationship?.sourceId, relationship?.targetId].filter(Boolean) as string[]) : undefined,
    }, relationshipDeleteRequests);
}

/**
 * Preview or apply an import from another system. A preview writes nothing; the
 * apply writes the one file the source owns. Both answer with the diff.
 */
export function requestSourceImport(
    mode: 'preview' | 'apply', request: Omit<SourceImportPayload, 'requestId' | 'precondition'>,
    /** The file the preview named and the hash it was computed from: an apply is refused if the file has changed since. */
    previewed?: { sourceFile: string; sourceHash: string },
): Promise<SourceImportResultMessage['payload']> {
    const base = mode === 'apply' && previewed ? sourcePrecondition(previewed.sourceFile, []) : undefined;
    const precondition = base && previewed ? { ...base, expectedSourceHash: previewed.sourceHash } : undefined;
    return sendRelationshipRequest(mode === 'preview' ? 'import:preview' : 'import:apply', { ...request, precondition }, sourceImportRequests);
}

/** Writes a bill to its own file. One from an earlier import is replaced only when asked to; `exists` names it. */
export function requestSbomImport(fileName: string, sysml: string, replace = false): Promise<SbomImportResultMessage['payload']> {
    return sendRelationshipRequest('sbom:import', { fileName, sysml, replace }, sbomImportRequests);
}

export function requestBomImport(fileName: string, sysml: string, replace = false): Promise<BomImportResultMessage['payload']> {
    return sendRelationshipRequest('bom:import', { fileName, sysml, replace }, bomImportRequests);
}

/** What the page sends to create a release record; the file it is written to is named by the page. */
export interface ReleaseCreateInput {
    name: string; label?: string; itemId: string; partNumber: string; revision: string;
    softwareVersion?: string; codeTag?: string; status?: string; modelCommit?: string;
    contains?: string[]; implements?: string[]; features?: string[]; verifiedBy?: string[];
    file: string;
}

/**
 * Create one release record and all its statements: one write, refused whole. Guarded by the hash of
 * the file it is written into, as every semantic write is.
 */
export function requestReleaseCreate(request: ReleaseCreateInput): Promise<ReleaseCreateResultMessage['payload'] & { requestId: string }> {
    return sendRelationshipRequest('release:create', { ...request, precondition: sourcePrecondition(request.file, [request.itemId]) }, releaseCreateRequests);
}

/** Put a document on a system's design history, with the revision a release contains when one is given. */
export function requestDocumentAdd(request: DocumentAddRequest): Promise<DocumentAddResultMessage['payload'] & { requestId: string }> {
    return sendRelationshipRequest('dhf:document:add', { ...request, precondition: sourcePrecondition(request.file, [request.systemId]) }, documentAddRequests);
}

/**
 * What the working tree's change reaches, measured from where it branched from `target` (a ref or commit; HEAD by
 * default). The server computes all of it; the page shows it as returned.
 */
export function requestImpact(target?: string): Promise<ImpactResultMessage['payload'] & { requestId: string }> {
    return sendRelationshipRequest('impact:compute', { target: target || undefined }, impactRequests);
}

/** Read the model's numbers over time; with `record`, first save today's in `memo.health.yaml`. Kept in the store for the Home. */
export async function requestHealthHistory(record = false): Promise<void> {
    const { history, error } = await sendRelationshipRequest(record ? 'health:record' : 'health:history', {}, healthRequests);
    if (error) throw new Error(error);
    useModelStore.getState().setHealthHistory(history ?? null);
}

/**
 * Where the model stands against its method, for one workspace (a system or the system of systems by name or id;
 * none for the whole model). The server judges each step; the answer is also kept in the store for the Dashboard.
 */
export async function requestGuide(workspace?: string | null): Promise<GuideResultMessage['payload'] & { requestId: string }> {
    const result = await sendRelationshipRequest('guide:evaluate', { workspace: workspace ?? undefined }, guideRequests);
    useModelStore.getState().setGuide(result);
    return result;
}

/**
 * Generate the design history of one regulated device (documents under dhf-output/, built from the releases
 * it covers). Not a model write: the answer names the folder and the documents.
 */
export function requestDeviceDhf(device: string): Promise<DeviceDhfResultMessage['payload'] & { requestId: string }> {
    return sendRelationshipRequest('dhf:device:generate', { device }, deviceDhfRequests);
}

/** Build and write the design history of one release, from the model at its commit. */
export function requestReleaseDhf(release: string): Promise<ReleaseDhfResultMessage['payload'] & { requestId: string }> {
    return sendRelationshipRequest('dhf:release:generate', { release }, releaseDhfRequests);
}

/** The design history last written for a release, or with `document` the text of one of its documents. */
export function readReleaseDhf(release: string, document?: string): Promise<ReleaseDhfResultMessage['payload'] & { requestId: string }> {
    return sendRelationshipRequest('dhf:release:read', { release, ...(document ? { document } : {}) }, releaseDhfRequests);
}

/** What changed in `release` since `against` (another record's id, or 'previous'). */
export function requestReleaseDiff(release: string, against: string): Promise<ReleaseDiffResultMessage['payload'] & { requestId: string }> {
    return sendRelationshipRequest('release:diff', { release, against }, releaseDiffRequests);
}

/** One definition in every release and the working version, newest first. */
export function requestDefinitionHistory(definition: string): Promise<DefinitionHistoryResult> {
    return sendRelationshipRequest('definition:history', { definition }, definitionHistoryRequests);
}

/**
 * Mark suspect links reviewed. One precondition per file the links are declared in,
 * from the hashes the model on screen carries; the server decides what is suspect.
 */
export function requestSuspectReview(
    reviews: { relationshipId: string; elementId: string }[],
): Promise<SuspectReviewResultMessage['payload']> {
    const model = useModelStore.getState().model;
    const preconditions: ModelMutationPrecondition[] = [];
    for (const file of new Set(reviews.map(r => model?.relationships.find(rel => rel.id === r.relationshipId)?.file).filter(Boolean) as string[])) {
        const precondition = sourcePrecondition(file, reviews.map(r => r.elementId));
        if (precondition) preconditions.push(precondition);
    }
    return sendRelationshipRequest('suspect:review', { reviews, preconditions }, suspectReviewRequests);
}

/** Atomically move one or both endpoints of a relationship usage. */
export function requestRelationshipUpdate(
    request: Omit<RelationshipUpdateRequest, 'requestId'>,
): Promise<RelationshipUpdateResultMessage['payload']> {
    const relationship = useModelStore.getState().model?.relationships.find(rel => rel.id === request.relationshipId);
    const sourceFile = relationship?.file;
    return sendRelationshipRequest('relationship:update', {
        ...request,
        sourceIdentity: irIdentityOf(request.sourceId),
        targetIdentity: irIdentityOf(request.targetId),
        precondition: sourceFile
            ? sourcePrecondition(sourceFile, [request.sourceId, request.targetId])
            : undefined,
    }, relationshipUpdateRequests);
}

/** Delete a project-owned element and every relationship connected to it. */
export function requestElementDelete(
    elementId: string,
): Promise<ElementDeleteResultMessage['payload']> {
    const element = useModelStore.getState().model?.elements[elementId];
    return sendRelationshipRequest('element:delete', {
        elementId,
        precondition: element?.file ? sourcePrecondition(element.file, [elementId]) : undefined,
    }, elementDeleteRequests);
}

/** Save a capture in model/assets/<viewName> and return its project-relative URI. */
export function requestScreenCaptureUpload(request: {
    viewName: string;
    fileName: string;
    base64: string;
    mediaType: 'image/png' | 'image/jpeg' | 'image/webp';
}): Promise<ScreenCaptureUploadResultMessage['payload']> {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
        return Promise.reject(new Error('The development server is not connected.'));
    }
    const requestId = `screen-capture-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            screenCaptureUploadRequests.delete(requestId);
            reject(new Error('The server did not answer the screen-capture upload request.'));
        }, WRITE_REQUEST_TIMEOUT_MS);
        screenCaptureUploadRequests.set(requestId, { resolve, reject, timer });
        ws!.send(JSON.stringify({ type: 'screen-capture:upload', payload: { ...request, requestId } }));
    });
}

/** Send a new user diagram creation to the CLI server */
export function sendDiagramCreate(payload: DiagramCreateMessage['payload']): void {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'diagram:create', payload }));
    }
}

/**
 * Declare a matrix view in a package and wait for the answer. Sends no id: the
 * server names the declaration, and the model reports the element it made.
 */
export function requestDiagramCreate(
    payload: Omit<DiagramCreateMessage['payload'], 'requestId' | 'id'>,
): Promise<DiagramResultMessage['payload'] & { requestId: string }> {
    return sendRelationshipRequest('diagram:create', payload as Record<string, unknown>, diagramRequests);
}

/** Change a matrix view's name or definition, in its own declaration, and wait for the answer. */
export function requestDiagramUpdate(
    payload: Omit<DiagramUpdateMessage['payload'], 'requestId'>,
): Promise<DiagramResultMessage['payload'] & { requestId: string }> {
    return sendRelationshipRequest('diagram:update', payload as Record<string, unknown>, diagramRequests);
}

/** Which elements a memo-query selects: the count, a preview, and the ids when they fit. */
export function requestAxisQuery(
    query: string, limits: { idLimit?: number; previewLimit?: number; workspace?: string } = {},
): Promise<QueryResultMessage['payload'] & { requestId: string }> {
    return sendRelationshipRequest('query:run', { query, ...limits }, queryRequests);
}

/** Send a diagram update (elementIds, name, etc.) to the CLI server */
export function sendDiagramUpdate(payload: DiagramUpdateMessage['payload']): void {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'diagram:update', payload }));
    }
}

/** Send a diagram deletion to the CLI server */
export function sendDiagramDelete(id: string): void {
    if (ws && ws.readyState === WebSocket.OPEN) {
        const payload: DiagramDeleteMessage['payload'] = { id };
        ws.send(JSON.stringify({ type: 'diagram:delete', payload }));
    }
}

/** Send a SysML snippet to the CLI server for element-ID extraction */
export function sendDiagramParse(diagramId: string, text: string): void {
    if (ws && ws.readyState === WebSocket.OPEN) {
        const payload: DiagramParseMessage['payload'] = { diagramId, text };
        ws.send(JSON.stringify({ type: 'diagram:parse', payload }));
    }
}

function sendDiagramSourceRequest(
    operation: 'load' | 'save',
    diagramId: string,
    save?: { text: string; baseRevision: string },
): Promise<DiagramSourceResultMessage['payload']> {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
        return Promise.reject(new Error('The development server is not connected.'));
    }
    const requestId = `diagram-source-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            diagramSourceRequests.delete(requestId);
            reject(new Error(`Timed out while trying to ${operation} the SysML source.`));
        }, 10000);
        diagramSourceRequests.set(requestId, { resolve, reject, timer });
        ws!.send(JSON.stringify({
            type: operation === 'load' ? 'diagram:source:request' : 'diagram:source:save',
            payload: { requestId, diagramId, ...(operation === 'save' ? save : {}) },
        }));
    });
}

/** Load the exact .sysml file backing a source-derived diagram. */
export function loadDiagramSource(diagramId: string): Promise<DiagramSourceResultMessage['payload']> {
    return sendDiagramSourceRequest('load', diagramId);
}

/**
 * Persist the exact .sysml file backing a source-derived diagram.
 *
 * `baseRevision` is the revision the edit started from. The server refuses the
 * write when the file has moved on since, and answers with `conflict` plus the
 * current contents — passing it is what stops a stale editor from discarding
 * someone else's work. There is no unconditional overwrite route.
 */
export function saveDiagramSource(
    diagramId: string,
    text: string,
    baseRevision: string,
): Promise<DiagramSourceResultMessage['payload']> {
    return sendDiagramSourceRequest('save', diagramId, { text, baseRevision });
}

export function methodologySource(
    operation: 'load' | 'save', sourceFile: string,
    save?: { text: string; baseRevision: string },
): Promise<MethodologySourceResultMessage['payload']> {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
        return Promise.reject(new Error('The development server is not connected.'));
    }
    const requestId = `methodology-${operation}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            methodologySourceRequests.delete(requestId);
            reject(new Error(`Timed out while trying to ${operation} methodology source.`));
        }, WRITE_REQUEST_TIMEOUT_MS);
        methodologySourceRequests.set(requestId, { resolve, reject, timer });
        ws!.send(JSON.stringify({
            type: `methodology:source:${operation === 'load' ? 'request' : 'save'}`,
            payload: { requestId, sourceFile, ...save },
        }));
    });
}

/** Send kind remapping to server — replaces orphaned kind references in SysML files */
export function sendKindRemap(mappings: Record<string, string>): void {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'element:remap-kinds', payload: { mappings } }));
    }
}

/** Send selected ontology package names to server for persistence to memo.package.yaml */
export function sendOntologySelection(selected: string[]): void {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'ontology:save-selection', payload: { selected } }));
    }
}

/** Send ontology install request to server */
export function sendOntologyInstall(source: string): void {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'ontology:install', payload: { source } }));
    }
}

/**
 * Ask the CLI dev server to open a source file in the user's editor (N-ONTO §6.5).
 * Server-side handler resolves the path relative to the project root and invokes
 * the system-default opener. No-op if the WebSocket is not connected.
 */
export function sendOpenFile(path: string): void {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'open-file', payload: { path } }));
    }
}

/** Send ontology remove request to server */
export function sendOntologyRemove(packageName: string): void {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'ontology:remove', payload: { packageName } }));
    }
}

/** Save per-diagram positions/edge styles into the view's layout statements (the server writes them into the `view`). */
export function sendDiagramLayoutUpdate(diagramId: string, layout: DiagramLayout): void {
    if (ws && ws.readyState === WebSocket.OPEN) {
        const requestId = layoutSaveObservation.sent(diagramId, layout);
        ws.send(JSON.stringify({ type: 'diagram:layout:update', payload: { diagramId, layout, requestId } }));
    }
}

/** Send a bulk CSV import request to the CLI server */
export function sendCsvImport(payload: CsvImportMessage['payload']): void {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'csv:import', payload }));
    }
}

/** Send a model Q&A question to the LLM via the CLI server */
export function sendLlmAsk(requestId: string, question: string): void {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'llm:ask', payload: { requestId, question, workspace: useModelStore.getState().workspace ?? undefined } }));
    }
}

/**
 * Send one turn of a model conversation.
 *
 * `history` is the transcript the previous turn returned — the server keeps no
 * per-conversation state, so the client owns it.
 */
export function sendLlmChat(
    requestId: string,
    question: string,
    history: ChatMessage[],
    allowEdits: boolean,
): void {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'llm:chat', payload: { requestId, question, history, allowEdits, workspace: useModelStore.getState().workspace ?? undefined } }));
    }
}

/** Apply, or discard, proposals AI coding tools made over MCP. */
export function sendAiProposals(requestId: string, action: 'apply' | 'discard', ids: string[]): void {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: `ai:proposals:${action}`, payload: { requestId, ids } }));
    }
}

/** Connect or disconnect an AI coding tool, or change whether it may propose edits. */
export function sendAiClientsSet(id: string, connected: boolean, proposesEdits: boolean): void {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'ai:clients:set', payload: { requestId: `ai-clients-${Date.now()}`, id, connected, proposesEdits } }));
    }
}

/** Run one AI coding tool's entry as the tool would, and report what answers. */
export function sendAiClientsCheck(requestId: string, id: string): void {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'ai:clients:check', payload: { requestId, id } }));
    }
}

/** Apply the proposed changes the engineer approved. */
export function sendLlmApply(requestId: string, changes: ProposedChange[]): void {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'llm:chat:apply', payload: { requestId, changes } }));
    }
}

/**
 * Set (or, with no value, remove) a toolchain setting. By default it is the user's own, written to
 * their settings file; with `scope: 'project'` it is the project's, written to its checked-in file.
 */
export function sendToolchainSettingsSave(requestId: string, path: string, value?: string, scope: 'user' | 'project' = 'user'): void {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'toolchain:settings:save', payload: { requestId, path, scope, ...(value ? { value } : {}) } }));
    }
}

/** Ask for the unreleased refs the Version selector offers. */
export function sendVersionsList(): void {
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'versions:list', payload: {} }));
}

/** Open a release record (by element id) or an unreleased ref as a pinned, read-only view. */
export function sendVersionOpen(selection: { release?: string; ref?: string }): void {
    if (ws && ws.readyState === WebSocket.OPEN) {
        useModelStore.getState().setVersionOpening(selection.release ?? selection.ref ?? '');
        ws.send(JSON.stringify({ type: 'version:open', payload: { requestId: `ver-${Date.now()}`, ...selection } }));
    }
}

/** Save this person's own choices for the model (memo.user.yaml, ignored by git). */
export function sendUserPreferencesSave(preferences: UserPreferencesDTO): void {
    // A pinned view reads the choices from the working project and saves none: they last for the session.
    if (useModelStore.getState().pinned) return;
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'user-preferences:save', payload: preferences }));
    }
}

/** Update shared project defaults in memo.package.yaml (`preferences:`). */
export function sendProjectPreferencesSave(patch: { memoTemplates?: boolean }): void {
    if (useModelStore.getState().pinned) return;
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'project-preferences:save', payload: patch }));
    }
}

/** Save LLM settings. The key is written server-side, outside the project. */
export function sendLlmSettingsSave(
    requestId: string,
    payload: { provider?: string; model?: string; baseUrl?: string; apiKey?: string },
): void {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'llm:settings:save', payload: { requestId, ...payload } }));
    }
}

/** Send a SysML generation request to the LLM via the CLI server */
export function sendLlmGenerate(requestId: string, description: string): void {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'llm:generate', payload: { requestId, description } }));
    }
}

/** Send a DHF section draft request to the LLM via the CLI server */
export function sendLlmDraft(requestId: string, documentTypeId: string, targetSections?: string[]): void {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'llm:draft', payload: { requestId, documentTypeId, targetSections, workspace: useModelStore.getState().workspace ?? undefined } }));
    }
}

/** Send a completeness suggestion request to the LLM via the CLI server */
export function sendLlmSuggest(requestId: string): void {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'llm:suggest', payload: { requestId, workspace: useModelStore.getState().workspace ?? undefined } }));
    }
}


/**
 * Ask the server to write a RulePolicy into methodology source.
 *
 * The browser sends the decision, never the SysML. Tools renders the policy and
 * writes it through the same precondition-checked path as every other mutation,
 * so a rule tailored here is subject to the same conflict handling as one typed
 * in a text editor.
 */
export function writeRulePolicy(request: {
    /** Exactly one of a rule, a standard (qualified name) or a layer. */
    targetRuleType?: string;
    targetStandard?: string;
    targetCategory?: string;
    disposition: 'enabled' | 'disabled' | 'replaced';
    severityOverride?: 'error' | 'warning' | 'info';
    replacementRuleType?: string;
    rationaleText: string;
    authority?: string;
    approvalReference?: string;
    sourceFile: string;
    baseRevision: string;
}): Promise<{ success: boolean; error?: string; code?: string; revision?: string; conflict?: boolean }> {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
        return Promise.reject(new Error('The development server is not connected.'));
    }
    const requestId = `rule-policy-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            rulePolicyWriteRequests.delete(requestId);
            reject(new Error('Timed out while writing the rule policy.'));
        }, WRITE_REQUEST_TIMEOUT_MS);
        rulePolicyWriteRequests.set(requestId, { resolve, reject, timer });
        ws!.send(JSON.stringify({ type: 'rule:policy:write', payload: { requestId, ...request } }));
    });
}


/**
 * What a rule of the user's would flag in the model as it stands. The form
 * names the rule and a condition; the server builds the expression, checks the
 * rule and answers. Nothing is written.
 */
export function previewRule(form: Omit<RuleFormPayload, 'requestId'>): Promise<RulePreviewResultMessage['payload']> {
    return sendRuleRequest('rule:preview', 'rule-preview', form, rulePreviewRequests, 'previewing the rule');
}

/**
 * Write a rule of the user's. The server renders it, checks it, and writes it
 * through the compile-before-commit path; `baseRevision` is the file's revision
 * from the preview, so a file that changed since is refused, not overwritten.
 */
export function createRule(form: Omit<RuleFormPayload, 'requestId'> & { baseRevision: string }): Promise<RuleCreateResultMessage['payload']> {
    return sendRuleRequest('rule:create', 'rule-create', form, ruleCreateRequests, 'writing the rule');
}

function sendRuleRequest<T>(
    type: 'rule:preview' | 'rule:create', prefix: string, form: object,
    pending: Map<string, PendingRequest<T>>, doing: string,
): Promise<T> {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
        return Promise.reject(new Error('The development server is not connected.'));
    }
    const requestId = `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            pending.delete(requestId);
            reject(new Error(`Timed out while ${doing}.`));
        }, WRITE_REQUEST_TIMEOUT_MS);
        pending.set(requestId, { resolve, reject, timer });
        ws!.send(JSON.stringify({ type, payload: { requestId, ...form } }));
    });
}

/**
 * Record how a view shows itself (port and connection display, captions, animation) in the view's own declaration.
 *
 * These are what the view SAYS about itself, written as its attributes, the same place the canvas reads them from
 * on load. They used to be saved into the layout, which the canvas never read them back from, so a toggle held for
 * the session and was gone on reload. `display` names the choice in the canvas's terms; the SysML spelling of an
 * enum literal is the ontology's (`everything` and `hidden`, because `all` and `none` are keywords).
 */
export function saveViewDisplay(diagramId: string, patch: {
    portDisplay?: 'all' | 'ports' | 'none';
    connectionDisplay?: 'summary' | 'all' | 'none';
    flowAnimation?: boolean;
    bypassBindings?: boolean;
    showPortText?: boolean;
    showConnectionText?: boolean;
    /** A view hint, written whole: `edge=orthogonal`, say, beside whatever else the hint says. */
    styleHint?: string;
    layoutHint?: string;
}): Promise<unknown> {
    const literal: Record<string, string> = { all: 'everything', none: 'hidden' };
    const display: Record<string, string> = {};
    if (patch.portDisplay) display.portDisplay = `PortDisplayKind::${literal[patch.portDisplay] ?? patch.portDisplay}`;
    if (patch.connectionDisplay) display.connectionDisplay = `ConnectionDisplayKind::${patch.connectionDisplay === 'all' ? 'everything' : patch.connectionDisplay === 'none' ? 'hidden' : patch.connectionDisplay}`;
    for (const key of ['flowAnimation', 'bypassBindings', 'showPortText', 'showConnectionText'] as const) {
        if (patch[key] !== undefined) display[key] = String(patch[key]);
    }
    for (const key of ['styleHint', 'layoutHint'] as const) {
        if (patch[key] !== undefined) display[key] = `"${patch[key]!.replace(/[\\"]/g, '\\$&')}"`;
    }
    // Only the statements that change are written; the server edits the view's own declaration.
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'diagram:display:update', payload: { diagramId, display } }));
        return Promise.resolve();
    }
    return Promise.reject(new Error('The development server is not connected.'));
}

/** An element's declaration as its file states it, with its lines (the element page's SysML tab). */
export function requestElementSource(id: string): Promise<ElementSourceResultMessage['payload']> {
    return sendRelationshipRequest('element:source:request', { id }, elementSourceRequests);
}

/** Replace an element's declaration, checked by the selected compiler; with `preview`, only say what it would write. */
export function saveElementSource(request: { id: string; text: string; revision: string; preview?: boolean }): Promise<ElementSourceResultMessage['payload']> {
    return sendRelationshipRequest('element:source:save', request, elementSourceRequests);
}
