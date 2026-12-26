import { mergeRefused, stillRefused, valuesBefore, withoutEdit, type RefusedEdit } from './refused-edits';
import { prepareDiagramCreation } from '@engine/browser';
import { retainRendererModel } from '../diagram/renderer-model';
// ─── Model Store (Zustand) ────────────────────────────────────────────────────
//
// Central state for the web app. Receives model, validation, and completeness
// updates from the CLI dev server via WebSocket.
// ─────────────────────────────────────────────────────────────────────────────

import { elementWithPatch } from '../lib/write-preview';
import { create } from 'zustand';
import type {
    MemoModelDTO,
    MemoElement,
    MemoRelationship,
    DiagramDTO,
    DiagramLayout,
    RestartRequiredMessage,
    SourceCoherenceMessage,
    EditConflictMessage,
    PackageMutationResultMessage,
} from '@engine/browser';
import { elementIdOf, savedRef } from '../lib/element-refs';
import type { ValidationResult, CompletenessReport, HealthHistory, LlmSettingsStatus, UserToolchainStatus, QueuedProposal, AiClientStatus, DashboardDTO, DashboardScope, ClauseFact, FavoriteDTO, UserPreferencesDTO } from '@engine/browser';
import type {
    OntologyRegistriesDTO,
    RelationshipCreateRequest,
    RelationshipDefinitionDTO,
    RelationshipDiagnostic,
    RelationshipDirection,
} from '@engine/browser';
import { FEATURE_FLAGS, setUserFeatures } from '../config/feature-flags';
import { affectingFiles, changeAffects, definitionNameFor, findRelationshipDefinition, usageNameFor, type RelationshipEndScopes } from '@engine/browser';
import {
    sendElementUpdate, sendElementCreate, sendDiagramCreate, sendDiagramUpdate, sendDiagramDelete,
    requestRelationshipCreate, requestRelationshipCreateBatch, requestRelationshipDelete, requestElementDelete, sendPackageMutation,
    sendUserPreferencesSave, sendProjectPreferencesSave, requestDiagramCreate, requestDiagramUpdate,
} from './ws-client';
import type { OntologyPackageInfo, OntologySaveResult, OrphanedElement } from '../types/ontology';
import type { ViewpointDTO, PinnedInfo, MatrixDefinitionDTO } from '@engine/browser';

const USER_VPS_KEY = 'memo:userViewpoints';
const ACTIVE_VIEW_KEY = 'memo:activeView';

/** Restore only stable, project-addressable navigation across browser reloads. */
export function restoreActiveView(): ActiveView {
    try {
        const value = JSON.parse(sessionStorage.getItem(ACTIVE_VIEW_KEY) ?? 'null') as ActiveView | null;
        if (value?.type === 'diagram' && typeof value.diagramId === 'string') return value;
        if (value?.type === 'guide') return { type: 'guide' };
        if (value?.type === 'pathway' && typeof value.layer === 'string' && value.layer.trim()) {
            return { type: 'pathway', layer: value.layer, ...(typeof value.diagramId === 'string' ? { diagramId: value.diagramId } : {}),
                ...(value.work === 'clinical' || value.work === 'operational' ? { work: value.work } : {}),
                ...(typeof value.artifactId === 'string' ? { artifactId: value.artifactId } : {}),
                ...(typeof value.page === 'string' ? { page: value.page } : {}),
                ...(value.createCase === true ? { createCase: true } : {}) };
        }
    } catch { /* unavailable storage or stale value */ }
    return { type: 'welcome' };
}

export function persistActiveView(view: ActiveView): void {
    try {
        if (view.type === 'diagram') sessionStorage.setItem(ACTIVE_VIEW_KEY, JSON.stringify(view));
        else sessionStorage.removeItem(ACTIVE_VIEW_KEY);
    } catch { /* unavailable storage */ }
}

/** One-time migration: read any legacy localStorage viewpoints and wipe the key. */
function migrateLegacyViewpoints(): ViewpointDTO[] {
    try {
        const raw = localStorage.getItem(USER_VPS_KEY);
        if (raw) {
            const vps = JSON.parse(raw) as ViewpointDTO[];
            localStorage.removeItem(USER_VPS_KEY);
            if (vps.length > 0) {
                console.warn(
                    `[MEMO] Migrated ${vps.length} user viewpoint(s) from localStorage. ` +
                    'Save them to memo.viewpoints.yaml to persist across sessions.'
                );
            }
            return vps;
        }
    } catch { /* ignore */ }
    return [];
}

/**
 * What a containment change answers with.
 *
 * Containment lives in project source as SysML package membership, so the
 * server is the only party that can report what happened; the client never
 * moves an element locally and hopes the write agrees.
 */
export type PackageMutationResult = PackageMutationResultMessage['payload'];

// ─── Relationship authoring types ───────────────────────────────────────────

/** What the UI supplies to create a relationship; requestId is added by the client. */
export type RelationshipCreateInput = Omit<RelationshipCreateRequest, 'requestId'>;

/** A relationship shown in the UI while the server decides its fate. */
export interface PendingRelationship {
    /** Client-side identity, distinct from any model relationship ID. */
    pendingId: string;
    type: string;
    label: string;
    sourceId: string;
    targetId: string;
    direction: RelationshipDirection;
    status: 'saving' | 'failed';
    /** Server diagnostic, set when status is 'failed'. */
    error?: string;
}

export interface RelationshipCreateOutcome {
    success: boolean;
    relationshipId?: string;
    sourceFile?: string;
    error?: string;
    diagnostics?: RelationshipDiagnostic[];
}

export interface RelationshipDeleteOutcome {
    success: boolean;
    sourceFile?: string;
    error?: string;
}

// ─── Source change tracking ─────────────────────────────────────────────────

/**
 * The most recent set of source files the server reported as changed.
 *
 * `model:update` says what the model is now; this says what moved, which is
 * what an open editor or a rendered view needs to decide whether it is showing
 * stale content. Each notification replaces the last — it is an event, not a
 * log — and `seq` increments so a consumer can react to a repeat change to the
 * same file.
 */
export interface SourceChange {
    files: string[];
    revision: number;
    at: number;
    /** Client-side counter, distinct from the server's model revision. */
    seq: number;
}

/** Primary navigation modes, which the sidebar opens. */
export type AppMode = 'dashboard' | 'catalog' | 'diagram' | 'ui-screens' | 'scenario' | 'ontology' | 'dsm' | 'dhf' | 'import' | 'ai' | 'analysis' | 'rules';

/** Active view in the unified canvas */
export type ActiveView =
    | { type: 'diagram'; diagramId: string }
    | { type: 'element-detail'; elementId: string }
    | { type: 'dsm'; definitionId?: string }   // definitionId: the element id of a MemoDependencyMatrixView
    | { type: 'ontology' }
    | { type: 'ontology-detail'; packageName: string; layerId?: string }
    | { type: 'traceability'; definitionId?: string }   // definitionId: the element id of a MemoTraceabilityMatrixView
    | { type: 'interfaces'; a?: string; b?: string; ports?: string; doc?: string }   // the interfaces of a part, or between two (qualified ids), on one port family or all; `doc` is the interface document showing them
    | { type: 'feature'; featureId: string }   // one feature: what it is, its analysis, the views it shows
    | { type: 'variability' }          // features, design options and what each release selects (A7)
    | { type: 'capabilities' }            // dedicated Operational Capabilities viewer
    | { type: 'features' }                // dedicated Product Features viewer
    | { type: 'capabilities-features' }   // legacy alias for capabilities
    | { type: 'context'; system?: string } // dedicated System Context viewpoint page
    | { type: 'requirements' }            // dedicated Requirements viewer (tree, tiles, table, filters)
    | { type: 'risk'; view?: string }     // dedicated Safety & Risk (ISO 14971) page; `view` is one of its parts: FMEA, libraries, documents…
    | { type: 'human-factors' }           // dedicated Human Factors (IEC 62366-1) page
    | { type: 'cybersecurity'; view?: string }   // the cybersecurity layer; `view` is one of its readings: STRIDE, attack surface, triage…
    | { type: 'verification'; view?: string } // dedicated Verification & Validation page
    | { type: 'functions' }               // dedicated System Functions page
    | { type: 'suspect-links' }       // links to imported records that moved or left their source (A9)
    | { type: 'tabular'; viewpointId?: string; diagramId?: string }  // #14: element spreadsheet
    | { type: 'scenario-editor' }
    | { type: 'model-diff' }
    | { type: 'statistics' }
    | { type: 'dhf-dashboard' }
    | { type: 'dhf-document'; docId: string; initialMode?: 'edit' | 'preview' | 'split' }
    | { type: 'ai' }                     // E: AI workspace landing (gated: ai-tools)
    | { type: 'ask' }                    // E: model Q&A (#52) (gated: ai-tools)
    | { type: 'sysml-generator' }        // E: NL → SysML (#54) (gated: ai-tools)
    | { type: 'ai-pending' }             // E: proposals from AI coding tools, waiting for approval (gated: ai-tools)
    | { type: 'dashboard' }           // N1: home dashboard (replaces welcome after model loads)
    | { type: 'systems' }     // the systems of the model: each system of systems with its constituent systems
    | { type: 'logical' }     // the logical architecture of the model, separate from Guided Pathways
    | { type: 'software' }    // the software of the model, as designed and as deployed
    | { type: 'hardware' }    // the same page for its hardware
    | { type: 'sbom' }        // the software bill of materials of the whole model
    | { type: 'bom' }         // the bill of materials of its hardware
    | { type: 'clinical' }    // the care team's work, whatever system it uses, read like a book
    | { type: 'operational' } // the same page for the work done with the system as a black box
    | { type: 'functional' }  // the same page for what the system does inside
    | { type: 'explore'; nodeId?: string; tab?: 'overview' | 'functions' | 'interfaces' | 'views' | 'assurance'; mode?: 'architecture' | 'operational' | 'assurance' | 'documents'; domain?: 'hardware' | 'software' | 'deployment' } // hierarchical SoS & systems explorer
    | { type: 'dashboards' }          // custom dashboards: list
    | { type: 'apps-directory' }      // all apps & tools directory with guidance
    | { type: 'nested-system-explorer' } // infinite-depth HW/SW/Logical drill-down IBD explorer
    | { type: 'custom-dashboard'; dashboardId: string; scope?: DashboardScope } // one markdown dashboard
    | { type: 'review-dashboard' }    // N1: first-review "money shot" view (#132)
    | { type: 'pathway'; layer: string; diagramId?: string; work?: 'clinical' | 'operational'; artifactId?: string; createCase?: boolean; /** A page of the layer's workbench (`layerPages`). */ page?: string }
    | { type: 'guide' }               // the method map (Pathways): the method's rows, and where to start
    | { type: 'import' }
    | { type: 'analysis' }
    | { type: 'ui-screens' }
    | { type: 'rules' }                // the rules the project is checked against, and the means to change them
    | { type: 'change' }               // projects and their impact (placeholder until A10)
    | { type: 'releases' }             // the design history of each release
    | { type: 'soup'; tab?: 'library' | 'system'; system?: string; item?: string; section?: 'by-soup' | 'by-requirement' | 'defects' | 'traceability' | 'risk' | 'dhf' }   // SOUP library and SOUP in one system's release
    | { type: 'settings'; section?: string }  // the choices about how Architect shows the model; `section` is the tab
    | { type: 'welcome' };

/** A presentation patch the canvas can apply to its current selection. */
export interface SelectionStylePatch {
    color?: string;
    opacity?: number;
    borderColor?: string;
    textColor?: string;
    fontSize?: number;
    fontWeight?: number;
    textAlign?: 'left' | 'center' | 'right';
    verticalAlign?: 'top' | 'middle' | 'bottom';
    /** Which way the label runs. `auto` clears the choice; on a connector that lets the label follow its line. */
    textOrientation?: 'horizontal' | 'vertical' | 'auto';
    /** A connector's label: shown or hidden, and back to where routing puts it. */
    labelVisible?: boolean;
    resetLabelPosition?: boolean;
    /** Clears every override above, so the selection is drawn as the notation draws it. */
    resetStyle?: boolean;
}

/** What the properties panel needs to style the canvas selection. */
export interface SelectionStyleHandle {
    /** What the change lands on: boxes, connectors' labels, or one port's name. */
    target: 'boxes' | 'connectors' | 'port';
    /** How many of them. */
    count: number;
    /** Current fill opacity, so the slider opens where the selection is. */
    opacity: number;
    apply: (patch: SelectionStylePatch) => void;
}

/** A DHF document created by the user in the DHF Workbench */
export interface DhfDoc {
    id: string;         // e.g. "RMP-001"
    title: string;
    group: string;      // e.g. "Risk Management"
    /**
     * Element id of the system this document is the design history file for.
     * Absent means project-wide; the explorer files those under "Global".
     */
    systemId?: string;
    versionId?: string;
    templateId: string; // e.g. "iso-14971/rmp"
    content: string;
    createdAt: number;
    // Per-document authors / approvers (one "Name | Role" entry per line)
    authors: string;
    approvers: string;
}

/**
 * Global DHF settings — project metadata, look & feel, and export config.
 * Values resolve {{project.*}} directives in templates.
 */
export interface DhfSettings {
    systemId?: string;
    versionId?: string;
    // Project identity
    company: string;
    product: string;
    deviceType: string;
    version: string;
    phase: 'concept' | 'design' | 'verification' | 'production' | '';
    // Branding
    logoUrl: string;          // URL or data URI for full logo
    compactLogoUrl: string;   // URL or data URI for compact/icon logo
    primaryColor: string;     // Hex color used in headers/badges
    // Document layout
    compactMode: boolean;     // Tighter line spacing & smaller headings
    paperSize?: 'letter' | 'a4' | 'legal' | 'tabloid'; // Page dimensions for preview & print (default: 'letter')
    showPageBreaks?: boolean; // Show page-break guides in document preview (default: true)
    headerTemplate: string;   // Markdown template for page header ({{title}}, {{id}}, etc.)
    footerTemplate: string;   // Markdown template for page footer
    fontFamily?: string;      // Body & heading font family (default: Arial)
    tableHeaderFill?: string; // Table header shading hex color (default: #C8C8C8)
    confidentialityNotice?: string; // Left footer confidentiality notice
    uncontrolledNotice?: string;    // Right footer uncontrolled-when-printed notice
    // Numbering
    documentNumberingPrefix: string; // e.g. "DOC" → "DOC-RMP-001"
}

/** Which explorer tab is active in the left panel */
import type { AllocationFilter, ExplorerMode } from '../lib/explorer-modes';
export type ExplorerTab = 'model' | 'views' | 'worksets' | 'ontologies';

/** Generic analysis issue surfaced by tools (DSM, traceability, etc.) */
export interface AnalysisIssue {
    id: string;
    source: string;        // e.g. 'DSM'
    severity: 'warning' | 'info';
    elementId: string;
    elementName: string;
    message: string;
    tag?: string;          // short label, e.g. 'unallocated'
}

export type GroupBy = 'layer' | 'kind' | 'construct' | 'source';
export type CatalogGroupBy = 'semantic';  // V-Cycle is the only sensible top-level grouping

export interface ContextMenuState {
    x: number;
    y: number;
    elementId?: string;
    folderId?: string;
    kind?: string;
    type: 'element' | 'folder' | 'kind' | 'group';
}

export interface ModelState {
    // ─── Data ─────────────────────────────────────────────────────────────
    model: MemoModelDTO | null;
    validation: ValidationResult | null;
    completeness: CompletenessReport | null;
    /** The model's numbers at each merge to the main line; null until a source records them (KANBAN.md, "Home numbers over time"). */
    healthHistory: HealthHistory | null;
    connected: boolean;
    restartRequired: RestartRequiredMessage | null;
    /**
     * Set while the project source does not parse.
     *
     * The server withholds the degraded model in that state, so `model` above
     * is the last one that compiled and the canvas keeps drawing it. This is
     * what tells the UI to say so rather than presenting stale content as
     * current. Cleared by the next clean rebuild; never requires a restart.
     */
    sourceCoherence: SourceCoherenceMessage['payload'] | null;
    editConflict: EditConflictMessage['payload'] | null;
    methodology: import('@engine/browser').MethodologyDescriptor | null;
    /**
     * The effective rule set: identity, disposition, severity, policy chain.
     *
     * Governance data, not enforcement evidence (section 10.4). It says which
     * rules are active and how they got that way; whether a predicate fires is
     * a separate question.
     */
    effectiveRules: any[];
    ruleDiagnostics: any[];
    /** Every clause of every standard the model carries, to name and choose what a rule enforces. */
    ruleClauses: ClauseFact[];
    /** The project's own source files: where a rule of the user's may be written. */
    ruleProjectFiles: string[];
    /** Last source-change notification from the dev server, or null. */
    lastSourceChange: SourceChange | null;

    // ─── UI State ─────────────────────────────────────────────────────────
    activeMode: AppMode;
    activeView: ActiveView;
    explorerTab: ExplorerTab;
    /** How the Model explorer groups its rows (plan A6). */
    /** The grouping the person picked; null until they do, when the model decides (store/explorer-mode.ts). */
    explorerMode: ExplorerMode | null;
    setExplorerMode: (mode: ExplorerMode) => void;
    /** Transient canvas port selection; never serialized into a diagram layout. */
    canvasPortSelection: string | null;
    selectedElementId: string | null;
    selectedRelationshipId: string | null;
    selectedElementIds: Set<string>;
    /** The elements this person opened last, most recent first (memo.user.yaml). */
    recentlyVisited: string[];
    /** The views this person opened last, most recent first (memo.user.yaml). */
    recentViews: string[];
    /** What this person marked as favorites (memo.user.yaml). */
    favorites: FavoriteDTO[];
    /** Add a favorite, or remove it when it is one already. */
    toggleFavorite: (favorite: FavoriteDTO) => void;
    /** The person's saved choices arrived; nothing is saved before, so an early save cannot wipe them. */
    preferencesLoaded: boolean;
    selectedViewpointId: string | null;
    selectedDiagramId: string | null;
    searchTerm: string;
    sidebarCollapsed: boolean;
    propertiesPanelCollapsed: boolean;
    hiddenLayers: Set<string>;
    ontologyGroupBy: GroupBy;
    collapsedGroups: Set<string>;

    // ─── Ontology selection state (Phase C2) ──────────────────────────────────
    availableOntologies: OntologyPackageInfo[];
    selectedOntologies: Set<string>;        // package names currently selected
    focusedOntologyId: string | null;       // package name shown in detail panel
    selectedOntologyKind: string | null;    // bidirectional selection sync (issues 4+8)
    ontologyViewMode: 'visual' | 'table';   // LayerGrid vs LayerTable
    showOntologyRelationships: boolean;     // collapsible relationships section
    highlightedRelationshipType: string | null; // highlighted rel type in detail
    hiddenEdgeTypes: Set<string>;           // edge type ids hidden in the ontology decomposition diagram
    ontologyInstallStatus: { installing: boolean; lastInstalled?: string; error?: string };

    // Gap bar
    gapBarExpanded: boolean;
    gapBarHeight: number;

    // ─── Catalog State ────────────────────────────────────────────────────
    catalogGroupBy: CatalogGroupBy;
    catalogCollapsed: Set<string>;
    contextMenu: ContextMenuState | null;
    attributeFilter: { key: string; value: string } | null;
    labelFilter: string | null;
    tagFilters: string[];  // active tag filters (AND logic)

    // ─── Sidecar layouts (per diagramId) ─────────────────────────────
    diagramLayouts: Record<string, DiagramLayout>;
    mergeDiagramLayouts: (layouts: Record<string, DiagramLayout>) => void;
    setNodeLayout: (diagramId: string, nodeId: string, pos: { x: number; y: number; width?: number; height?: number; color?: string; opacity?: number }) => void;

    /**
     * The style controls for whatever the open canvas has selected.
     *
     * The canvas owns the action — it knows which React Flow nodes are
     * selected and how a style patch reaches both the sidecar layout and the
     * live node — and the properties panel owns the surface. Colour belongs in
     * a panel the user can leave open and expand, not on a bar that floats over
     * the diagram it is meant to be recolouring.
     *
     * Null when no diagram is open or nothing is selected.
     */
    selectionStyle: SelectionStyleHandle | null;
    setSelectionStyle: (handle: SelectionStyleHandle | null) => void;

    // ─── Diagram parse errors (per diagramId) ─────────────────────────
    diagramParseErrors: Record<string, string[]>;

    // ─── Analysis issues (from tools: DSM, traceability, etc.) ───────────
    analysisIssues: AnalysisIssue[];
    setAnalysisIssues: (issues: AnalysisIssue[]) => void;

    // ─── Editing ──────────────────────────────────────────────────────────
    editingElementId: string | null;
    pendingEdits: Map<string, Partial<{ name: string; doc: string; attributes: Record<string, string> }>>;

    // ─── Relationship authoring ───────────────────────────────────────────
    /**
     * Relationships awaiting a server answer, keyed by a client-side pending
     * ID. They render as pending rows and are never treated as model facts —
     * the canonical relationship only arrives with the rebuilt model.
     */
    pendingRelationships: PendingRelationship[];
    createRelationship: (request: RelationshipCreateInput) => Promise<RelationshipCreateOutcome>;
    /** Several relationships in one save. One that is refused does not stop the others. */
    createRelationships: (requests: RelationshipCreateInput[]) => Promise<{ created: number; failed: { sourceId: string; targetId: string; error: string }[] }>;
    deleteRelationship: (relationshipId: string) => Promise<RelationshipDeleteOutcome>;
    deleteModelElement: (elementId: string) => Promise<{ success: boolean; error?: string }>;
    /**
     * Delete several elements, one at a time (each write waits for the previous recompile),
     * carrying on past a refusal and reporting which ones could not be deleted.
     */
    /**
     * Delete a viewpoint and the views bound to it. The views go first: if any cannot be deleted
     * the viewpoint is kept, because removing it would leave the survivors referring to nothing.
     * The viewpoint's own declaration takes its nested viewpoints with it.
     */
    deleteViewpoint: (viewpointElementId: string, viewElementIds: string[]) =>
        Promise<{ success: boolean; deletedViews: number; error?: string }>;
    deleteModelElements: (elementIds: string[]) => Promise<{ deleted: number; failed: { id: string; error: string }[] }>;
    dismissPendingRelationship: (pendingId: string) => void;

    // ─── Actions ──────────────────────────────────────────────────────────
    setModel: (model: MemoModelDTO) => void;
    setValidation: (validation: ValidationResult) => void;
    setCompleteness: (completeness: CompletenessReport) => void;
    setHealthHistory: (history: HealthHistory | null) => void;
    setConnected: (connected: boolean) => void;
    setRestartRequired: (msg: RestartRequiredMessage | null) => void;
    setSourceCoherence: (payload: SourceCoherenceMessage['payload']) => void;
    setEditConflict: (conflict: EditConflictMessage['payload'] | null) => void;
    /** Record which source files the server just rebuilt from. */
    applySourceChange: (change: Omit<SourceChange, 'seq'>) => void;
    setMethodology: (m: import('@engine/browser').MethodologyDescriptor | null) => void;
    /** The kinds the rules refuse at each end of a relation; an authoring surface leaves them out. */
    relationshipEndScopes?: RelationshipEndScopes;
    setEffectiveRules: (rules: any[], diagnostics: any[], clauses?: ClauseFact[], projectFiles?: string[], endScopes?: RelationshipEndScopes) => void;
    setActiveMode: (mode: AppMode) => void;
    setActiveView: (view: ActiveView) => void;
    setExplorerTab: (tab: ExplorerTab) => void;
    selectElement: (id: string | null) => void;
    inspectElement: (id: string | null) => void;
    /** Where a diagram opened from a guided page returns to; its page offers the way back while that diagram is open. */
    diagramReturn: { diagramId: string; label: string; path: string } | null;
    setDiagramReturn: (target: { diagramId: string; label: string; path: string } | null) => void;
    inspectRelationship: (id: string | null) => void;
    toggleElementSelection: (id: string) => void;
    selectAllElements: (ids: string[]) => void;
    clearElementSelection: () => void;
    updateElementKind: (elementId: string, newKind: string) => void;
    bulkUpdateAttributes: (elementIds: string[], attributes: Record<string, string>) => void;
    selectViewpoint: (id: string | null) => void;
    selectDiagram: (id: string | null) => void;
    setSearchTerm: (term: string) => void;
    toggleSidebar: () => void;
    togglePropertiesPanel: () => void;
    toggleLayerVisibility: (layer: string) => void;
    setOntologyGroupBy: (groupBy: GroupBy) => void;
    toggleGroupCollapsed: (groupId: string) => void;

    // ─── Ontology selection actions (Phase C2) ────────────────────────────────
    setAvailableOntologies: (ontologies: OntologyPackageInfo[]) => void;
    toggleOntologySelection: (packageName: string) => void;
    setFocusedOntology: (packageName: string | null) => void;
    setSelectedOntologyKind: (kind: string | null) => void;
    setOntologyViewMode: (mode: 'visual' | 'table') => void;
    toggleOntologyRelationships: () => void;
    setHighlightedRelationshipType: (type: string | null) => void;
    toggleHiddenEdgeType: (type: string) => void;
    saveOntologySelection: () => OntologySaveResult;
    setOntologyInstallStatus: (status: { installing: boolean; lastInstalled?: string; error?: string }) => void;

    // Gap bar actions
    toggleGapBar: () => void;
    setGapBarHeight: (height: number) => void;

    // Catalog actions
    setCatalogGroupBy: (groupBy: CatalogGroupBy) => void;
    toggleCatalogCollapsed: (groupId: string) => void;
    setCatalogCollapsedAll: (collapsed: boolean) => void;
    setContextMenu: (menu: ContextMenuState | null) => void;
    setAttributeFilter: (filter: { key: string; value: string } | null) => void;
    setLabelFilter: (label: string | null) => void;
    toggleTagFilter: (tag: string) => void;
    clearTagFilters: () => void;

    // Editing actions
    setEditingElement: (id: string | null) => void;
    updateElementField: (elementId: string, field: 'name' | 'doc', value: string) => void;
    updateElementAttribute: (elementId: string, key: string, value: string) => void;
    /** Move an element's declaration into a package; no package = the file's top level. */
    moveElementToPackage: (elementId: string, targetPackage: string) => Promise<PackageMutationResult>;
    /** Place a part under the part it belongs to: its declaration moves into that part's body. */
    moveElementIntoPart: (elementId: string, targetPart: string) => Promise<PackageMutationResult>;
    /** Declare a new package, nested in `parent` when one is given. */
    createPackage: (name: string, parent?: string) => Promise<PackageMutationResult>;
    /** Rename a package declaration in place. */
    renamePackage: (qualifiedName: string, name: string) => Promise<PackageMutationResult>;
    /** Re-parent a package, moving everything it declares with it. */
    movePackage: (qualifiedName: string, targetParent: string) => Promise<PackageMutationResult>;
    /**
     * Remove a package declaration. By default its members are lifted into the
     * enclosing scope; `deleteContents` removes them with it.
     */
    deletePackage: (qualifiedName: string, options?: { deleteContents?: boolean }) => Promise<PackageMutationResult>;
    addElement: (kind: string, name: string, targetPackage: string) => void;
    createModelElement: (element: Omit<MemoElement, 'id'> & { id?: string; package?: string }, options?: { select?: boolean }) => string;
    /** Why a created element's write failed, by element id. The optimistic copy is gone by then. */
    failedCreates: Record<string, string>;
    persistElementAttributes: (elementId: string, attributes: Record<string, string>) => void;
    cancelEdit: (elementId: string) => void;
    /** Write what is pending for an element. Resolves to whether it was saved. */
    applyEdit: (elementId: string) => Promise<boolean>;
    /** Edits the server refused, by element: no longer pending, and kept with the reason until they are dealt with. */
    refusedEdits: Record<string, RefusedEdit>;
    retryRefusedEdit: (elementId: string) => Promise<void>;
    dismissRefusedEdit: (elementId: string) => void;
    /**
     * The edit being written, or why it was refused. A write recompiles the model first, so on a large model it is
     * most of a minute: without this the panel says nothing while it runs, and nothing at all when it fails.
     */
    elementSave: { elementId: string; state: 'saving' | 'error'; message: string } | null;

    // ─── User-created viewpoints (#8, #9) ─────────────────────────────
    userViewpoints: ViewpointDTO[];
    addUserViewpoint: (vp: ViewpointDTO) => void;
    updateUserViewpoint: (vp: ViewpointDTO) => void;
    deleteUserViewpoint: (id: string) => void;

    // ─── Diagram actions ──────────────────────────────────────────────
    createDiagram: (opts: {
        viewDefinition?: string;
        id?: string;
        name: string;
        diagramType: string;
        viewKind?: string;
        viewpointId: string;
        elementIds?: string[];
        /** Kinds the view selects by, written as `includeElementKinds`. */
        elementKinds?: string[];
        properties?: Record<string, string>;
        /** Relations it draws, written as `includeRelationshipKinds`. */
        relationshipTypes?: string[];
        activate?: boolean;
        /** Report compiler or persistence diagnostics to an embedding creation flow. */
        onError?: (message: string) => void;
    }) => string | Promise<string | undefined>;
    updateDiagramElementIds: (diagramId: string, elementIds: string[]) => void;
    addElementToDiagram: (diagramId: string, elementId: string) => void;
    deleteDiagram: (diagramId: string) => void;
    /**
     * Declare a traceability matrix or DSM in a package. Sends no id: the
     * declaration's qualified name is the answer, and it is returned once the
     * rebuilt model lists the view.
     */
    createMatrixView: (request: { name: string; viewDefinition: string; package?: string; matrix?: MatrixDefinitionDTO }) =>
        Promise<{ success: boolean; elementId?: string; error?: string }>;
    /** Rewrite a matrix view's label or definition in its own declaration. */
    updateMatrixView: (elementId: string, change: { name?: string; matrix?: MatrixDefinitionDTO }) =>
        Promise<{ success: boolean; error?: string }>;
    applyDiagramParseResult: (diagramId: string, elementIds: string[], errors: string[]) => void;

    // ─── The Guide: the method's steps evaluated for a workspace ───
    guide: import('../lib/guide-view').GuideResult | null;
    setGuide: (guide: import('../lib/guide-view').GuideResult | null) => void;

    // ─── Versions: the working model, a pinned release, or an unreleased ref ───
    /** Set when this server is a read-only view of a pinned release or ref. */
    pinned: PinnedInfo | null;
    /** The latest tag and the tip of the current branch, offered as unreleased versions. */
    versionRefs: { name: string; kind: 'tag' | 'branch'; commit: string; label: string }[];
    /** What is being opened (a record id or a ref), while the server prepares it. */
    versionOpening: string | null;
    versionError: string | null;
    setPinned: (info: PinnedInfo | null) => void;
    setVersionRefs: (refs: { name: string; kind: 'tag' | 'branch'; commit: string; label: string }[]) => void;
    setVersionOpening: (key: string | null) => void;
    setVersionError: (error: string | null) => void;

    // ─── The role this person works as (memo.user.yaml, git-ignored) ───
    /**
     * A stakeholder usage name (`safetyEngineer`) from the viewpoints'
     * `stakeholders`, or null for every role. It narrows the viewpoints the
     * views lists show; the server keeps it per person, per model.
     */
    role: string | null;
    /**
     * The workspace this person works in: the id of a system (or system of systems) definition from
     * `model.workspaceMembership`, or null for the whole model. Saved with the role.
     */
    workspace: string | null;
    /** The server's copy arrived (on connect, or after a save). */
    /** The attributes the SOUP page's master list has a column for, as the project names them; null is the default. */
    soupColumns: readonly string[] | null;
    /** The system a shared table is filtered by, kept from table to table in this visit; null shows every row (lib/system-filter.ts). */
    tableSystem: string | null;
    setTableSystem: (system: string | null) => void;
    applyUserPreferences: (preferences: UserPreferencesDTO, projectDefaults?: UserPreferencesDTO) => void;
    /** The method step this person last opened, by its qualified name, or null: where they continue. */
    lastStep: string | null;
    setLastStep: (step: string | null) => void;
    /** The method layers this person hid from the sidebar, by declared name (memo.user.yaml). */
    hiddenMethodLayers: string[];
    setLayerHidden: (layer: string, hidden: boolean) => void;
    /**
     * The sidebar groups folded or opened by hand during this visit, by key. Not saved: what a person keeps of the menu
     * is only which method layers it shows (`hiddenMethodLayers`). A group with no entry here is folded: nothing opens
     * on its own (docs/design/ui-guidelines.md).
     */
    groupFolds: Record<string, boolean>;
    setGroupOpen: (group: string, open: boolean) => void;
    /** The dashboard sections this person folded, as `<dashboard id>/<section>` (memo.user.yaml); every other one is open. */
    foldedSections: string[];
    setSectionFolded: (section: string, folded: boolean) => void;
    /** The built-in Home's sections this person hid, and the order they put them in, as `home/<section>` (memo.user.yaml). */
    hiddenSections: string[];
    setSectionHidden: (section: string, hidden: boolean) => void;
    sectionOrder: string[];
    setSectionOrder: (order: string[]) => void;
    /** The experimental features this person switched on in Settings. */
    /** Package folders in the Model Explorer: on by default; off lists elements by kind alone. */
    packageFolders: boolean;
    setPackageFolders: (on: boolean) => void;
    /** Whether built-in MEMO document templates are shown in the New Document wizard (default true; saved in memo.user.yaml). */
    memoTemplates: boolean;
    setMemoTemplates: (show: boolean) => void;
    /** Project-level default for built-in MEMO templates (`preferences.memoTemplates` in `memo.package.yaml`). */
    projectMemoTemplates: boolean;
    setProjectMemoTemplates: (show: boolean) => void;
    /** The one top-level domain the Model Explorer shows (architecture, assurance, ...); null shows them all. */
    explorerDomain: string | null;
    setExplorerDomain: (domain: string | null) => void;
    /** The systems the Model Explorer is filtered to (workspace roots, or 'unassigned'); none means no filter. */
    explorerSystems: string[];
    setExplorerSystems: (systems: string[]) => void;
    /** The element kinds the Model Explorer lists; none lists every kind. The sidebar sets it to open an extension. */
    explorerKinds: string[];
    setExplorerKinds: (kinds: string[]) => void;
    /** Architecture explorer: every element, only those allocated to a system, or only those allocated to none. */
    explorerAllocation: AllocationFilter;
    setExplorerAllocation: (filter: AllocationFilter) => void;
    features: string[];
    /** The features that are on by default and this person switched off. */
    featuresOff: string[];
    /** Switch a feature on or off for this person: an experimental one is listed when on, a default one when off. */
    setFeatureEnabled: (id: string, enabled: boolean) => void;
    /** The attribute the Model Explorer splits its folders by ('' for none); saved with the person's choices. */
    explorerSplit: string;
    setExplorerSplit: (attribute: string) => void;
    /** Choose a role and save it for this person. */
    setRole: (role: string | null) => void;
    /** Choose a workspace and save it for this person. */
    setWorkspace: (workspace: string | null) => void;

    // ─── Custom dashboards (plans/memo-custom-dashboards.md) ───────────
    /** Every dashboard file in both scopes, as last pushed by the server */
    dashboards: DashboardDTO[];
    /** False until the server's first `dashboards` push — "none yet" vs "not loaded" */
    dashboardsLoaded: boolean;
    setDashboards: (dashboards: DashboardDTO[]) => void;

    // ─── DHF document actions ─────────────────────────────────────────
    dhfDocuments: DhfDoc[];
    addDhfDocument: (doc: DhfDoc) => void;
    updateDhfDocumentContent: (docId: string, content: string) => void;
    removeDhfDocument: (docId: string) => void;
    /** Replace the document list from a server snapshot (no persistence echo) */
    setDhfDocuments: (docs: DhfDoc[]) => void;

    // ─── DHF global settings ──────────────────────────────────────────
    dhfSettings: DhfSettings;
    updateDhfSettings: (patch: Partial<DhfSettings>) => void;
    /** Merge settings loaded from the server (no persistence echo) */
    hydrateDhfSettings: (patch: Partial<DhfSettings>) => void;
    updateDhfDocumentMeta: (docId: string, patch: Partial<Pick<DhfDoc, 'authors' | 'approvers' | 'title' | 'systemId' | 'versionId'>>) => void;

    // ─── Bulk import state ────────────────────────────────────────────
    bulkImportOpen: boolean;
    importResult: { success: boolean; elementsImported: number; relationshipsImported: number; errors: string[]; warnings: string[]; generatedFile?: string } | null;
    setBulkImportOpen: (open: boolean) => void;
    setImportResult: (result: ModelState['importResult']) => void;
    clearImportResult: () => void;

    // ─── LLM state ────────────────────────────────────────────────────
    llmAvailable: boolean;
    llmProvider: string | undefined;
    llmModel: string | undefined;
    /** Pending LLM request IDs and their resolve/reject functions */
    llmPending: Map<string, { resolve: (value: any) => void; reject: (err: Error) => void }>;
    /** Provider/model/key-origin as resolved by the server. Never holds the key. */
    llmSettings: LlmSettingsStatus | null;
    setLlmSettings: (settings: LlmSettingsStatus) => void;
    /** The user's own toolchain settings (which compiler, where its tools are), and the layer that decided each. */
    toolchainSettings: UserToolchainStatus | null;
    setToolchainSettings: (settings: UserToolchainStatus) => void;
    setLlmStatus: (available: boolean, provider?: string, model?: string) => void;
    registerLlmRequest: (requestId: string, resolve: (v: any) => void, reject: (e: Error) => void) => void;
    resolveLlmRequest: (requestId: string, value: any) => void;
    rejectLlmRequest: (requestId: string, error: string) => void;
    /** The assistant's answer so far, per chat request, while the model is writing it. */
    llmStreams: Record<string, string>;
    appendLlmStream: (requestId: string, text: string) => void;
    /** Proposals AI coding tools made over MCP, waiting for the engineer (memo.ai-proposals.json). */
    aiProposals: QueuedProposal[];
    setAiProposals: (proposals: QueuedProposal[]) => void;
    /** The AI coding tools connected to this model, and why the last change to them failed, if it did. */
    aiClients: AiClientStatus[];
    aiClientsError: string | undefined;
    /** The model's folder on this machine, which an AI coding tool is opened on. */
    projectRoot: string | undefined;
    setAiClients: (clients: AiClientStatus[], error?: string, projectRoot?: string) => void;
}

const restoredActiveView = restoreActiveView();

/** How many recently opened views, and elements, are kept: the number memo-tools keeps. */
const RECENT_LIMIT = 10;

/** The choices one person keeps for this model, as they are saved. */
export function preferencesOf(state: {
    role: string | null; workspace: string | null; explorerSplit: string; features: string[]; featuresOff?: string[]; packageFolders: boolean;
    memoTemplates?: boolean;
    lastStep: string | null; favorites: FavoriteDTO[]; recentViews: string[]; recentlyVisited: string[];
    hiddenMethodLayers?: string[];
    foldedSections?: string[]; hiddenSections?: string[]; sectionOrder?: string[];
    model?: MemoModelDTO | null;
}): UserPreferencesDTO {
    return {
        ...(state.hiddenMethodLayers?.length ? { hiddenLayers: state.hiddenMethodLayers } : {}),
        ...(state.foldedSections?.length ? { foldedSections: state.foldedSections } : {}),
        ...(state.hiddenSections?.length ? { hiddenSections: state.hiddenSections } : {}),
        ...(state.sectionOrder?.length ? { sectionOrder: state.sectionOrder } : {}),
        ...(state.packageFolders ? {} : { packageFolders: false }),
        ...(state.memoTemplates === false ? { memoTemplates: false } : {}),
        ...(state.lastStep ? { lastStep: savedRef(state.model, state.lastStep) } : {}),
        ...(state.features.length > 0 ? { features: state.features } : {}),
        ...(state.featuresOff?.length ? { featuresOff: state.featuresOff } : {}),
        ...(state.role ? { role: state.role } : {}),
        ...(state.workspace ? { workspace: savedRef(state.model, state.workspace) } : {}),
        ...(state.explorerSplit ? { explorerSplit: state.explorerSplit } : {}),
        ...(state.favorites.length > 0 ? { favorites: state.favorites.map(favorite => favorite.type === 'element' ? { ...favorite, ref: savedRef(state.model, favorite.ref) } : favorite) } : {}),
        ...(state.recentViews.length > 0 ? { recentViews: state.recentViews.slice(0, RECENT_LIMIT) } : {}),
        ...(state.recentlyVisited.length > 0 ? { recentElements: state.recentlyVisited.slice(0, RECENT_LIMIT).map(id => savedRef(state.model, id)) } : {}),
    };
}

/** Whether two favorites point at the same thing. */
export function sameFavorite(a: FavoriteDTO, b: FavoriteDTO): boolean {
    return a.type === b.type && a.ref === b.ref && (a.packageName ?? '') === (b.packageName ?? '');
}

/** `id` first, then the rest without it, at most RECENT_LIMIT. */
const pushRecent = (list: readonly string[], id: string): string[] => [id, ...list.filter(x => x !== id)].slice(0, RECENT_LIMIT);

type SavedElements = Pick<ModelState, 'workspace' | 'lastStep' | 'favorites' | 'recentlyVisited'>;

/**
 * The choices that name elements, as element ids of `model`. Each goes through its short id in `previous`,
 * the model they were last read against, so an element renamed or moved by a rebuild is still found.
 * Unchanged parts stay the same objects.
 */
function savedElements(model: MemoModelDTO | null, saved: SavedElements, previous?: MemoModelDTO | null): SavedElements {
    const idOf = (ref: string) => elementIdOf(model, savedRef(previous, ref));
    const favorites = saved.favorites.map(favorite => {
        if (favorite.type !== 'element') return favorite;
        const ref = idOf(favorite.ref);
        return ref === favorite.ref ? favorite : { ...favorite, ref };
    });
    const recentlyVisited = saved.recentlyVisited.map(idOf);
    return {
        workspace: saved.workspace && idOf(saved.workspace),
        lastStep: saved.lastStep && idOf(saved.lastStep),
        favorites: favorites.every((favorite, i) => favorite === saved.favorites[i]) ? saved.favorites : favorites,
        recentlyVisited: recentlyVisited.every((id, i) => id === saved.recentlyVisited[i]) ? saved.recentlyVisited : recentlyVisited,
    };
}

/** Save the person's choices, all of them, once the saved ones have arrived. */
function saveChoices(state: ModelState): void {
    if (!state.preferencesLoaded) return;
    sendUserPreferencesSave(preferencesOf(state));
}

/**
 * The declared name and id a new element takes when its caller names none: from its label, by the one label-to-name
 * function (`usageNameFor`, `definitionNameFor` for a definition), unique in the container it is written into. The
 * id is the qualified name the model will give it (`container::name`), so the element is the same one once rebuilt.
 */
export function newElementName(
    model: MemoModelDTO,
    element: { name: string; kind: string; isDefinition?: boolean; package?: string; file?: string },
): { id: string; shortName: string } {
    const container = element.package
        ?? Object.values(model.elements).find(other => other.file === element.file && other.package && !other.owner)?.package;
    const taken = (name: string) => Boolean(model.elements[container ? `${container}::${name}` : name]);
    const nameFrom = element.isDefinition ? definitionNameFor : usageNameFor;
    const shortName = nameFrom(element.name, taken) ?? nameFrom(element.kind, taken) ?? usageNameFor('element', taken)!;
    return { id: container ? `${container}::${shortName}` : shortName, shortName };
}

export const useModelStore = create<ModelState>((set, get) => ({
    // Data
    model: null,
    validation: null,
    completeness: null,
    healthHistory: null,
    connected: false,
    restartRequired: null,
    sourceCoherence: null,
    editConflict: null,
    methodology: null,
    effectiveRules: [],
    ruleDiagnostics: [],
    ruleClauses: [],
    ruleProjectFiles: [],
    lastSourceChange: null,

    // UI state
    activeMode: restoredActiveView.type === 'diagram' ? 'diagram' : 'catalog' as AppMode,
    activeView: restoredActiveView,
    explorerTab: 'model' as ExplorerTab,
    explorerMode: null as ExplorerMode | null,
    canvasPortSelection: null,
    selectedElementId: null,
    selectedRelationshipId: null,
    selectedElementIds: new Set<string>(),
    recentlyVisited: [],
    selectedViewpointId: null,
    selectedDiagramId: restoredActiveView.type === 'diagram' ? restoredActiveView.diagramId : null,
    searchTerm: '',
    sidebarCollapsed: true,
    propertiesPanelCollapsed: true,
    hiddenLayers: new Set<string>(),
    ontologyGroupBy: 'layer' as GroupBy,
    collapsedGroups: new Set<string>(),

    // Ontology selection (Phase C2)
    availableOntologies: [],
    selectedOntologies: new Set<string>(),
    focusedOntologyId: null,
    selectedOntologyKind: null,
    ontologyViewMode: 'visual' as const,
    showOntologyRelationships: false,
    highlightedRelationshipType: null,
    // Tracing edges hidden by default in the ontology decomposition diagram (N-ONTO §6.3).
    // `extends` is the only type hidden by default — toolbar toggle reveals it.
    hiddenEdgeTypes: new Set<string>(['extends']),
    ontologyInstallStatus: { installing: false },

    // Gap bar
    gapBarExpanded: false,
    gapBarHeight: 160,

    // Catalog state — collapsed by default for semantic grouping
    catalogGroupBy: 'semantic' as CatalogGroupBy,
    catalogCollapsed: new Set<string>(),
    contextMenu: null,
    attributeFilter: null,
    labelFilter: null,
    tagFilters: [],

    // User-created viewpoints (in-memory; migrates any legacy localStorage data on first load)
    userViewpoints: migrateLegacyViewpoints(),

    // Sidecar layouts
    selectionStyle: null,
    setSelectionStyle: (handle) => set({ selectionStyle: handle }),
    diagramLayouts: {},
    mergeDiagramLayouts: (layouts) => set((s) => ({
        diagramLayouts: { ...s.diagramLayouts, ...layouts },
    })),
    setNodeLayout: (diagramId, nodeId, pos) => set((s) => {
        const prev = s.diagramLayouts[diagramId] ?? { nodes: {}, edges: {} };
        return {
            diagramLayouts: {
                ...s.diagramLayouts,
                [diagramId]: {
                    ...prev,
                    nodes: { ...prev.nodes, [nodeId]: { ...(prev.nodes[nodeId] ?? {}), ...pos } },
                },
            },
        };
    }),

    // Diagram parse errors
    diagramParseErrors: {},

    guide: null,
    setGuide: (guide) => set({ guide }),
    pinned: null,
    versionRefs: [],
    versionOpening: null,
    versionError: null,
    setPinned: (pinned) => set({ pinned }),
    setVersionRefs: (versionRefs) => set({ versionRefs }),
    setVersionOpening: (versionOpening) => set({ versionOpening, versionError: null }),
    setVersionError: (versionError) => set({ versionError }),

    role: null,
    workspace: null,
    explorerSplit: '',
    explorerDomain: null,
    setExplorerDomain: (explorerDomain) => set({ explorerDomain }),
    explorerSystems: [],
    explorerKinds: [],
    setExplorerKinds: (explorerKinds) => set({ explorerKinds }),
    setExplorerSystems: (explorerSystems) => set({ explorerSystems }),
    explorerAllocation: 'all',
    setExplorerAllocation: (explorerAllocation) => set({ explorerAllocation }),
    packageFolders: true,
    setPackageFolders: (packageFolders) => {
        set({ packageFolders });
        saveChoices(get());
    },
    memoTemplates: true,
    setMemoTemplates: (memoTemplates) => {
        set({ memoTemplates });
        saveChoices(get());
    },
    projectMemoTemplates: true,
    setProjectMemoTemplates: (show) => {
        set({ projectMemoTemplates: show, memoTemplates: show });
        sendProjectPreferencesSave({ memoTemplates: show });
    },
    lastStep: null,
    setLastStep: (lastStep) => {
        if (get().lastStep === lastStep) return;
        set({ lastStep });
        saveChoices(get());
    },
    hiddenMethodLayers: [],
    setLayerHidden: (layer, hidden) => {
        const current = get().hiddenMethodLayers;
        if (current.includes(layer) === hidden) return;
        set({ hiddenMethodLayers: hidden ? [...current, layer] : current.filter(entry => entry !== layer) });
        saveChoices(get());
    },
    groupFolds: {},
    setGroupOpen: (group, open) => set({ groupFolds: { ...get().groupFolds, [group]: open } }),
    foldedSections: [],
    setSectionFolded: (section, folded) => {
        const current = get().foldedSections;
        if (current.includes(section) === folded) return;
        set({ foldedSections: folded ? [...current, section] : current.filter(entry => entry !== section) });
        saveChoices(get());
    },
    hiddenSections: [],
    setSectionHidden: (section, hidden) => {
        const current = get().hiddenSections;
        if (current.includes(section) === hidden) return;
        set({ hiddenSections: hidden ? [...current, section] : current.filter(entry => entry !== section) });
        saveChoices(get());
    },
    sectionOrder: [],
    setSectionOrder: (order) => {
        set({ sectionOrder: [...new Set(order)] });
        saveChoices(get());
    },
    features: [],
    featuresOff: [],
    favorites: [],
    recentViews: [],
    preferencesLoaded: false,
    soupColumns: null,
    tableSystem: null,
    setTableSystem: (tableSystem) => set({ tableSystem }),
    toggleFavorite: (favorite) => {
        const favorites = get().favorites;
        set({
            favorites: favorites.some(entry => sameFavorite(entry, favorite))
                ? favorites.filter(entry => !sameFavorite(entry, favorite))
                : [...favorites, favorite],
        });
        saveChoices(get());
    },
    applyUserPreferences: (preferences, projectDefaults) => {
        setUserFeatures(preferences.features ?? [], preferences.featuresOff ?? []);
        set(state => ({
            role: preferences.role ?? null, explorerSplit: preferences.explorerSplit ?? '',
            features: preferences.features ?? [],
            featuresOff: preferences.featuresOff ?? [],
            packageFolders: preferences.packageFolders !== false,
            memoTemplates: preferences.memoTemplates !== false,
            projectMemoTemplates: projectDefaults !== undefined ? projectDefaults.memoTemplates !== false : state.projectMemoTemplates,
            recentViews: preferences.recentViews ?? [],
            hiddenMethodLayers: preferences.hiddenLayers ?? [],
            foldedSections: preferences.foldedSections ?? [],
            hiddenSections: preferences.hiddenSections ?? [],
            sectionOrder: preferences.sectionOrder ?? [],
            soupColumns: (projectDefaults ?? preferences).soupColumns ?? state.soupColumns,
            preferencesLoaded: true,
            ...savedElements(get().model, {
                workspace: preferences.workspace ?? null, lastStep: preferences.lastStep ?? null,
                favorites: preferences.favorites ?? [], recentlyVisited: preferences.recentElements ?? [],
            }),
        }));
    },
    setFeatureEnabled: (id, enabled) => {
        const flag = FEATURE_FLAGS.find(entry => entry.id === id);
        let { features, featuresOff } = get();
        if (flag?.stage === 'stable') {
            if (!flag.canTurnOff) return;
            featuresOff = enabled ? featuresOff.filter(entry => entry !== id) : [...new Set([...featuresOff, id])];
            // A new list, so every component that re-renders on `features` sees the change.
            features = [...features];
        } else {
            features = enabled ? [...new Set([...features, id])] : features.filter(entry => entry !== id);
        }
        setUserFeatures(features, featuresOff);
        set({ features, featuresOff });
        saveChoices(get());
    },
    // A save replaces the person's choices, so every one is sent with the others.
    setRole: (role) => {
        set({ role });
        saveChoices(get());
    },
    setWorkspace: (workspace) => {
        set({ workspace });
        saveChoices(get());
    },
    setExplorerSplit: (explorerSplit) => {
        set({ explorerSplit });
        saveChoices(get());
    },

    dashboards: [],
    dashboardsLoaded: false,
    setDashboards: (dashboards) => set({ dashboards, dashboardsLoaded: true }),

    // DHF documents
    dhfDocuments: [],

    // DHF global settings
    dhfSettings: {
        company: '',
        product: '',
        deviceType: '',
        version: '0.1',
        phase: '',
        logoUrl: '',
        compactLogoUrl: '',
        primaryColor: '#1B3A4B',
        compactMode: false,
        headerTemplate: '**{{project.product}}** | {{id}} | Rev {{project.version}}',
        footerTemplate: 'Confidential — {{project.company}} | Page {{page}}',
        documentNumberingPrefix: 'DOC',
    },

    // Bulk import
    bulkImportOpen: false,
    importResult: null,

    // LLM
    llmAvailable: false,
    llmProvider: undefined,
    llmModel: undefined,
    llmPending: new Map(),
    toolchainSettings: null,
    setToolchainSettings: (settings) => set({ toolchainSettings: settings }),
    llmStreams: {},
    appendLlmStream: (requestId, text) => set(state => ({ llmStreams: { ...state.llmStreams, [requestId]: (state.llmStreams[requestId] ?? '') + text } })),
    aiProposals: [],
    setAiProposals: (proposals) => set({ aiProposals: proposals }),
    aiClients: [],
    aiClientsError: undefined,
    projectRoot: undefined,
    setAiClients: (clients, error, projectRoot) => set(state => ({ aiClients: clients, aiClientsError: error, projectRoot: projectRoot ?? state.projectRoot })),
    llmSettings: null,
    setLlmSettings: (settings) => set({
        llmSettings: settings,
        // Keep the coarse flags in step so existing consumers stay correct.
        llmAvailable: settings.configured,
        llmProvider: settings.provider,
        llmModel: settings.model,
    }),
    setLlmStatus: (available, provider, model) => set({ llmAvailable: available, llmProvider: provider, llmModel: model }),
    registerLlmRequest: (requestId, resolve, reject) => set((s) => {
        const next = new Map(s.llmPending);
        next.set(requestId, { resolve, reject });
        return { llmPending: next };
    }),
    resolveLlmRequest: (requestId, value) => set((s) => {
        const entry = s.llmPending.get(requestId);
        if (entry) {
            entry.resolve(value);
            const next = new Map(s.llmPending);
            next.delete(requestId);
            return { llmPending: next };
        }
        return {};
    }),
    rejectLlmRequest: (requestId, error) => set((s) => {
        const entry = s.llmPending.get(requestId);
        if (entry) {
            entry.reject(new Error(error));
            const next = new Map(s.llmPending);
            next.delete(requestId);
            return { llmPending: next };
        }
        return {};
    }),

    // Editing
    analysisIssues: [],
    editingElementId: null,
    pendingEdits: new Map(),
    elementSave: null,
    refusedEdits: {},

    // Relationship authoring
    pendingRelationships: [],
    failedCreates: {},

    /**
     * Create a model relationship through the server.
     *
     * A pending row appears immediately, but nothing about the model changes
     * until the server confirms: on success the pending row is dropped and the
     * canonical relationship arrives with the rebuilt model; on failure the row
     * is marked failed and the model and view are left exactly as they were.
     */
    createRelationship: async (request) => {
        const pendingId = `pending-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
        const definition = getRelationshipDefinition(get().model, request.type);

        set(s => ({
            pendingRelationships: [...s.pendingRelationships, {
                pendingId,
                type: request.type,
                label: definition?.label ?? request.type,
                sourceId: request.sourceId,
                targetId: request.targetId,
                direction: request.direction,
                status: 'saving' as const,
            }],
        }));

        const fail = (error: string, diagnostics?: RelationshipDiagnostic[]): RelationshipCreateOutcome => {
            set(s => ({
                pendingRelationships: s.pendingRelationships.map(p =>
                    p.pendingId === pendingId ? { ...p, status: 'failed' as const, error } : p),
            }));
            return { success: false, error, diagnostics };
        };

        try {
            const result = await requestRelationshipCreate(request);
            if (!result.success) {
                return fail(result.error ?? 'The relationship could not be created.', result.diagnostics);
            }
            // Confirmed: drop the pending row. The file watcher's rebuild
            // delivers the canonical relationship and its stable ID.
            set(s => ({
                pendingRelationships: s.pendingRelationships.filter(p => p.pendingId !== pendingId),
            }));
            return {
                success: true,
                relationshipId: result.relationshipId,
                sourceFile: result.sourceFile,
                diagnostics: result.diagnostics,
            };
        } catch (e) {
            return fail(e instanceof Error ? e.message : String(e));
        }
    },

    createRelationships: async (requests) => {
        const refused = (error: string) => ({ created: 0, failed: requests.map(({ sourceId, targetId }) => ({ sourceId, targetId, error })) });
        try {
            const { results, error } = await requestRelationshipCreateBatch(requests);
            if (error) return refused(error);
            const failed = results.filter(result => !result.success)
                .map(({ sourceId, targetId, error }) => ({ sourceId, targetId, error: error ?? 'The relationship could not be created.' }));
            return { created: results.length - failed.length, failed };
        } catch (e) {
            return refused(e instanceof Error ? e.message : String(e));
        }
    },

    /** Delete one relationship usage. Both endpoint elements are left alone. */
    deleteRelationship: async (relationshipId) => {
        try {
            const result = await requestRelationshipDelete({ relationshipId });
            if (!result.success) {
                return { success: false, error: result.error ?? 'The relationship could not be deleted.' };
            }
            // Drop it locally so the row disappears at once; the rebuild that
            // follows is what actually reconciles the model.
            set(s => (s.model
                ? {
                    model: {
                        ...s.model,
                        relationships: s.model.relationships.filter(rel => rel.id !== relationshipId),
                    },
                    selectedRelationshipId: s.selectedRelationshipId === relationshipId
                        ? null
                        : s.selectedRelationshipId,
                }
                : {}));
            return { success: true, sourceFile: result.sourceFile };
        } catch (e) {
            return { success: false, error: e instanceof Error ? e.message : String(e) };
        }
    },

    /** Delete one element and eagerly remove every local reference to it. */
    deleteModelElement: async (elementId) => {
        try {
            let result = await requestElementDelete(elementId);
            // A write is refused when the file changed after the model on screen was built: the
            // previous write is still being recompiled. Wait for the next model, then ask once more.
            if (!result.success && /changed on disk/.test(result.error ?? '')) {
                const revision = get().model?.revision;
                await new Promise<void>(resolve => {
                    const stop = useModelStore.subscribe(state => { if (state.model?.revision !== revision) { stop(); resolve(); } });
                    setTimeout(() => { stop(); resolve(); }, 90_000);
                });
                result = await requestElementDelete(elementId);
            }
            if (!result.success) {
                return { success: false, error: result.error ?? 'The element could not be deleted.' };
            }
            set(s => {
                if (!s.model) return {};
                const elements = { ...s.model.elements };
                delete elements[elementId];
                return {
                    model: {
                        ...s.model,
                        elements,
                        relationships: s.model.relationships.filter(rel =>
                            rel.sourceId !== elementId && rel.targetId !== elementId),
                        // A deleted view is gone from the list at once, not when the rebuild lands.
                        diagrams: (s.model.diagrams ?? []).filter(diagram => diagram.elementId !== elementId).map(diagram => ({
                            ...diagram,
                            elementIds: diagram.elementIds?.filter(id => id !== elementId),
                        })),
                    },
                    selectedElementId: s.selectedElementId === elementId ? null : s.selectedElementId,
                    selectedElementIds: new Set([...s.selectedElementIds].filter(id => id !== elementId)),
                };
            });
            return { success: true };
        } catch (e) {
            return { success: false, error: e instanceof Error ? e.message : String(e) };
        }
    },

    deleteModelElements: async (elementIds) => {
        let deleted = 0;
        const failed: { id: string; error: string }[] = [];
        for (const id of elementIds) {
            // An element removed with an earlier one (a view with its parent) is already gone.
            if (!get().model?.elements[id]) { deleted += 1; continue; }
            const result = await get().deleteModelElement(id);
            if (result.success) deleted += 1;
            else failed.push({ id, error: result.error ?? 'The element could not be deleted.' });
        }
        return { deleted, failed };
    },

    deleteViewpoint: async (viewpointElementId, viewElementIds) => {
        const views = await get().deleteModelElements(viewElementIds);
        if (views.failed.length > 0) {
            return {
                success: false, deletedViews: views.deleted,
                error: `${views.failed.length} view${views.failed.length === 1 ? '' : 's'} bound to the viewpoint could not be deleted, `
                    + `so the viewpoint was kept:\n${views.failed.slice(0, 5).map(f => `${f.id}: ${f.error}`).join('\n')}`,
            };
        }
        const result = await get().deleteModelElement(viewpointElementId);
        return result.success
            ? { success: true, deletedViews: views.deleted }
            : { success: false, deletedViews: views.deleted, error: result.error ?? 'The viewpoint could not be deleted.' };
    },

    dismissPendingRelationship: (pendingId) => set(s => ({
        pendingRelationships: s.pendingRelationships.filter(p => p.pendingId !== pendingId),
    })),

    // Actions
    setRestartRequired: (msg) => set({ restartRequired: msg }),
    setSourceCoherence: (payload) => set({ sourceCoherence: payload.coherent ? null : payload }),
    setEditConflict: (editConflict) => set({ editConflict }),
    applySourceChange: (change) => set(s => ({
        lastSourceChange: { ...change, seq: (s.lastSourceChange?.seq ?? 0) + 1 },
    })),
    setMethodology: (m) => set({ methodology: m }),
    setEffectiveRules: (rules, diagnostics, clauses, projectFiles, endScopes) =>
        set({
            effectiveRules: rules ?? [], ruleDiagnostics: diagnostics ?? [],
            ruleClauses: clauses ?? [], ruleProjectFiles: projectFiles ?? [],
            relationshipEndScopes: endScopes,
        }),
    setModel: (model) => set((s) => {
        retainRendererModel(s.model, model);
        let activeView = s.activeView;
        let selectedDiagramId = s.selectedDiagramId;
        let selectedViewpointId = s.selectedViewpointId;
        if (activeView.type === 'diagram') {
            const requestedDiagramId = activeView.diagramId;
            const exact = model.diagrams?.find(diagram => diagram.id === requestedDiagramId);
            const previous = s.model?.diagrams?.find(diagram => diagram.id === requestedDiagramId);
            const replacement = exact ?? (previous?.sourceFile
                ? model.diagrams?.find(diagram => diagram.sourceFile === previous.sourceFile)
                : undefined);
            if (replacement) {
                // Keep the active-view reference stable when a rebuild keeps
                // the same diagram. Replacing it here made source saves look
                // like navigation and refreshed the editor/canvas tree.
                if (replacement.id !== requestedDiagramId) {
                    activeView = { type: 'diagram', diagramId: replacement.id };
                    persistActiveView(activeView);
                }
                selectedDiagramId = replacement.id;
                selectedViewpointId = replacement.viewpointId === '__model' ? null : replacement.viewpointId;
            }
            // If a file is temporarily invalid while being edited, retain the
            // requested diagram instead of navigating elsewhere. The next
            // successful model update will reconcile it again.
        } else if ((activeView.type === 'welcome' || activeView.type === 'dashboard')
            && Object.keys(model.elements).length > 0) {
            activeView = { type: 'dashboard' };
        }
        return { model, activeView, selectedDiagramId, selectedViewpointId, ...savedElements(model, s, s.model) };
    }),
    setValidation: (validation) => set({ validation }),
    setCompleteness: (completeness) => set({ completeness }),
    setHealthHistory: (healthHistory) => set({ healthHistory }),
    setConnected: (connected) => set({ connected }),
    setAnalysisIssues: (issues) => set({ analysisIssues: issues }),
    setActiveMode: (mode) => set({ activeMode: mode }),
    setActiveView: (view) => {
        persistActiveView(view);
        set({ activeView: view });
        if (view.type === 'diagram') {
            set({ recentViews: pushRecent(get().recentViews, view.diagramId) });
            saveChoices(get());
        }
    },
    setExplorerTab: (tab) => set({ explorerTab: tab }),
    setExplorerMode: (mode) => set({ explorerMode: mode }),
    selectElement: (id) => {
        if (id) {
            set((s) => ({
                selectedElementId: id,
                activeView: { type: 'element-detail', elementId: id },
                recentlyVisited: pushRecent(s.recentlyVisited, id),
            }));
            saveChoices(get());
        } else {
            set({ selectedElementId: id });
        }
    },
    // Diagram selection updates the side properties browser without replacing
    // the active diagram with the full-page element detail route.
    diagramReturn: null,
    setDiagramReturn: (target) => set({ diagramReturn: target }),
    inspectElement: (id) => set((s) => ({
        selectedElementId: id,
        selectedRelationshipId: null,
        propertiesPanelCollapsed: id ? false : s.propertiesPanelCollapsed,
    })),
    inspectRelationship: (id) => set({
        selectedRelationshipId: id,
        selectedElementId: null,
        propertiesPanelCollapsed: id ? false : get().propertiesPanelCollapsed,
    }),
    toggleElementSelection: (id) => set((s) => {
        const next = new Set(s.selectedElementIds);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return { selectedElementIds: next };
    }),
    selectAllElements: (ids) => set({ selectedElementIds: new Set(ids) }),
    clearElementSelection: () => set({ selectedElementIds: new Set() }),
    updateElementKind: (elementId, newKind) => {
        const { model } = get();
        if (!model) return;
        const el = model.elements[elementId];
        if (!el) return;
        const updated = { ...el, kind: newKind };
        set((s) => ({
            model: s.model ? { ...s.model, elements: { ...s.model.elements, [elementId]: updated } } : null
        }));
        sendElementUpdate(updated, el);
    },
    bulkUpdateAttributes: (elementIds, attributes) => {
        const { model } = get();
        if (!model) return;
        const newElements = { ...model.elements };
        for (const id of elementIds) {
            const el = newElements[id];
            if (!el) continue;
            const updated = { ...el, attributes: { ...el.attributes, ...attributes } };
            newElements[id] = updated;
            sendElementUpdate(updated, el);
        }
        set((s) => ({
            model: s.model ? { ...s.model, elements: newElements } : null
        }));
    },
    selectViewpoint: (id) => set({ selectedViewpointId: id, selectedDiagramId: null }),
    selectDiagram: (id) => {
        if (!id) {
            set({ selectedDiagramId: null });
            return;
        }
        // When selecting a diagram, also set its viewpoint
        const { model } = get();
        const diagram = model?.diagrams?.find(d => d.id === id);
        if (diagram) {
            set({
                selectedDiagramId: id,
                selectedViewpointId: diagram.viewpointId === '__model' ? null : diagram.viewpointId,
            });
        } else {
            set({ selectedDiagramId: id });
        }
    },
    setSearchTerm: (term) => set({ searchTerm: term }),
    toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
    togglePropertiesPanel: () => set((s) => ({ propertiesPanelCollapsed: !s.propertiesPanelCollapsed })),
    toggleLayerVisibility: (layer) => set((s) => {
        const next = new Set(s.hiddenLayers);
        if (next.has(layer)) next.delete(layer);
        else next.add(layer);
        return { hiddenLayers: next };
    }),
    setOntologyGroupBy: (groupBy) => set({ ontologyGroupBy: groupBy, collapsedGroups: new Set() }),
    toggleGroupCollapsed: (groupId) => set((s) => {
        const next = new Set(s.collapsedGroups);
        if (next.has(groupId)) next.delete(groupId);
        else next.add(groupId);
        return { collapsedGroups: next };
    }),

    // Ontology selection actions (Phase C2)
    setAvailableOntologies: (ontologies) => set((s) => {
        // Auto-populate selectedOntologies from packages marked selected: true
        let selected = new Set<string>(ontologies.filter(o => o.selected).map(o => o.name));

        // Canonical foundation packages that must always be selected when available.
        // These are the base ontologies every project depends on.
        const FOUNDATION_PACKAGES = ['@memoarchitect/ontology'];
        for (const o of ontologies) {
            if (FOUNDATION_PACKAGES.includes(o.name)) selected.add(o.name);
        }

        // If still nothing selected (no config, no foundation), select all
        if (selected.size === 0 && ontologies.length > 0) {
            selected = new Set(ontologies.map(o => o.name));
        }

        // Default focus to first selected package
        const focused = s.focusedOntologyId ?? (selected.size > 0 ? [...selected][0] : null);
        return { availableOntologies: ontologies, selectedOntologies: selected, focusedOntologyId: focused };
    }),
    toggleOntologySelection: (packageName) => set((s) => {
        const next = new Set(s.selectedOntologies);
        if (next.has(packageName)) next.delete(packageName);
        else next.add(packageName);
        return { selectedOntologies: next };
    }),
    setFocusedOntology: (packageName) => set({ focusedOntologyId: packageName }),
    setSelectedOntologyKind: (kind) => set({ selectedOntologyKind: kind }),
    setOntologyViewMode: (mode) => set({ ontologyViewMode: mode }),
    toggleOntologyRelationships: () => set((s) => ({ showOntologyRelationships: !s.showOntologyRelationships })),
    setHighlightedRelationshipType: (type) => set((s) => ({
        highlightedRelationshipType: s.highlightedRelationshipType === type ? null : type,
    })),
    toggleHiddenEdgeType: (type) => set((s) => {
        const next = new Set(s.hiddenEdgeTypes);
        if (next.has(type)) next.delete(type);
        else next.add(type);
        return { hiddenEdgeTypes: next };
    }),
    saveOntologySelection: () => {
        const { model, availableOntologies, selectedOntologies } = get();
        if (!model) return { success: true };

        // Find kinds belonging to deselected ontologies
        const deselectedPackages = availableOntologies.filter(o => !selectedOntologies.has(o.name));
        const deselectedKinds = new Set<string>();
        for (const pkg of deselectedPackages) {
            for (const layer of pkg.layers) {
                for (const kind of layer.kinds) {
                    deselectedKinds.add(kind.name);
                }
            }
        }

        // Collect orphaned elements
        const orphanedElements: OrphanedElement[] = [];
        if (deselectedKinds.size > 0) {
            for (const el of Object.values(model.elements)) {
                if (deselectedKinds.has(el.kind)) {
                    const fromPkg = deselectedPackages.find(p =>
                        p.layers.some(l => l.kinds.some(k => k.name === el.kind))
                    );
                    orphanedElements.push({
                        elementId: el.id,
                        elementName: el.name,
                        kind: el.kind,
                        fromOntology: fromPkg?.name ?? 'unknown',
                    });
                }
            }
        }

        return { success: true, orphanedElements };
    },

    setOntologyInstallStatus: (status) => set({ ontologyInstallStatus: status }),

    // Gap bar actions
    toggleGapBar: () => set((s) => ({ gapBarExpanded: !s.gapBarExpanded })),
    setGapBarHeight: (height) => set({ gapBarHeight: Math.max(80, Math.min(400, height)) }),

    // Catalog actions
    setCatalogGroupBy: (groupBy) => set({ catalogGroupBy: groupBy, catalogCollapsed: new Set() }),
    toggleCatalogCollapsed: (groupId) => set((s) => {
        const next = new Set(s.catalogCollapsed);
        if (next.has(groupId)) next.delete(groupId);
        else next.add(groupId);
        return { catalogCollapsed: next };
    }),
    setCatalogCollapsedAll: (collapsed) => set((s) => {
        if (collapsed) {
            // Collapse all — we'll compute group keys externally and pass them
            return { catalogCollapsed: new Set(['__ALL__']) };
        }
        return { catalogCollapsed: new Set() };
    }),
    setContextMenu: (menu) => set({ contextMenu: menu }),
    setAttributeFilter: (filter) => set({ attributeFilter: filter }),
    setLabelFilter: (label) => set({ labelFilter: label }),
    toggleTagFilter: (tag) => set((s) => {
        const next = s.tagFilters.includes(tag)
            ? s.tagFilters.filter(t => t !== tag)
            : [...s.tagFilters, tag];
        return { tagFilters: next };
    }),
    clearTagFilters: () => set({ tagFilters: [] }),

    // Editing actions
    setEditingElement: (id) => set({ editingElementId: id }),
    updateElementField: (elementId, field, value) => set((s) => {
        const edits = new Map(s.pendingEdits);
        const current = edits.get(elementId) || {};
        edits.set(elementId, { ...current, [field]: value });
        return { pendingEdits: edits };
    }),
    updateElementAttribute: (elementId, key, value) => set((s) => {
        const edits = new Map(s.pendingEdits);
        const current = edits.get(elementId) || {};
        const attrs = { ...(current.attributes || {}), [key]: value };
        edits.set(elementId, { ...current, attributes: attrs });
        return { pendingEdits: edits };
    }),
    // ── Containment ───────────────────────────────────────────────────────
    //
    // A container in the explorer is a SysML package, so every one of these is
    // a source edit the server makes and the next rebuild publishes. None of
    // them touches local state: a package the client invented would disagree
    // with the model the moment the write failed, and containment is exactly
    // the thing that must not be guessed at.
    moveElementToPackage: (elementId, targetPackage) =>
        sendPackageMutation('element:move-package', { elementId, targetPackage }),
    moveElementIntoPart: (elementId, targetPart) =>
        sendPackageMutation('element:move-package', { elementId, targetPart }),
    createPackage: (name, parent) =>
        sendPackageMutation('package:create', { name, ...(parent ? { parent } : {}) }),
    renamePackage: (qualifiedName, name) =>
        sendPackageMutation('package:rename', { qualifiedName, name }),
    movePackage: (qualifiedName, targetParent) =>
        sendPackageMutation('package:move', { qualifiedName, targetParent }),
    deletePackage: (qualifiedName, options) =>
        sendPackageMutation('package:delete', { qualifiedName, ...(options?.deleteContents ? { deleteContents: true } : {}) }),
    addElement: (kind, name, targetPackage) => {
        const s = get();
        if (!s.model) return;
        const { id, shortName } = newElementName(s.model, { name, kind, package: targetPackage });
        const ref = Object.values(s.model.elements).find(e => e.kind === kind);
        // Place the declaration in the package the user pointed at, using a
        // file that already declares it. Falling back to a sibling of the same
        // kind keeps a first-of-its-kind element out of a file nobody imports.
        const inPackage = targetPackage
            ? Object.values(s.model.elements).find(e => e.package === targetPackage)
            : undefined;
        const newElement: MemoElement = {
            id, shortName, name, kind, construct: ref?.construct || 'part',
            layer: ref?.layer || 'Other', doc: '',
            attributes: {},
            ...(targetPackage ? { package: targetPackage } : {}),
            file: inPackage?.file || ref?.file || 'model/generated.sysml',
        };

        set((state) => ({
            model: state.model ? { ...state.model, elements: { ...state.model.elements, [id]: newElement } } : null,
            selectedElementId: id,
            activeView: { type: 'element-detail', elementId: id }
        }));

        sendElementCreate(newElement);
    },
    createModelElement: (element, { select = true } = {}) => {
        const named = element.id === undefined && get().model ? newElementName(get().model!, element) : undefined;
        const id = element.id ?? named?.id ?? element.name;
        const created: MemoElement = { ...element, id, ...(named ? { shortName: named.shortName } : {}) };
        set((state) => ({
            model: state.model
                ? { ...state.model, elements: { ...state.model.elements, [id]: created } }
                : null,
            ...(select ? { selectedElementId: id } : {}),
            failedCreates: Object.fromEntries(Object.entries(state.failedCreates).filter(([key]) => key !== id)),
        }));
        // The write is asynchronous and can be refused or never sent. Roll the optimistic copy back and record
        // why, so a caller waiting on the element learns of it instead of waiting for a model that will not arrive.
        const rollBack = (reason: string) => set((state) => {
            if (!state.model?.elements[id]) return { failedCreates: { ...state.failedCreates, [id]: reason } };
            const { [id]: _removed, ...rest } = state.model.elements;
            return { model: { ...state.model, elements: rest }, failedCreates: { ...state.failedCreates, [id]: reason } };
        });
        sendElementCreate(created)
            .then(result => { if (!result.success) rollBack(result.error ?? 'The server refused the new element.'); })
            .catch(error => rollBack(error instanceof Error ? error.message : String(error)));
        return id;
    },
    persistElementAttributes: (elementId, attributes) => {
        const element = get().model?.elements[elementId];
        if (!element) return;
        const updated = { ...element, attributes: { ...element.attributes, ...attributes } };
        set((state) => ({
            model: state.model
                ? { ...state.model, elements: { ...state.model.elements, [elementId]: updated } }
                : null,
        }));
        sendElementUpdate(updated, element);
    },
    addUserViewpoint: (vp) => set((s) => ({ userViewpoints: [...s.userViewpoints, vp] })),
    updateUserViewpoint: (vp) => set((s) => ({
        userViewpoints: s.userViewpoints.map(v => v.id === vp.id ? vp : v),
    })),
    deleteUserViewpoint: (id) => set((s) => ({
        userViewpoints: s.userViewpoints.filter(v => v.id !== id),
        selectedViewpointId: s.selectedViewpointId === id ? null : s.selectedViewpointId,
    })),
    createDiagram: ({ id: requestedId, viewDefinition, name, diagramType, viewKind, viewpointId, elementIds = [], elementKinds, properties, relationshipTypes, activate = true, onError }) => {
        const selection = {
            ...(elementKinds?.length ? { elementKinds } : {}),
            ...(relationshipTypes?.length ? { relationshipTypes } : {}),
        };
        const model = get().model;
        if (!model) return Promise.resolve(undefined);
        const prepared = prepareDiagramCreation(model, { name, viewDefinition, diagramType, viewKind, viewpointId, elementIds, properties, ...selection });
        if (!prepared.success) { onError?.(prepared.reason); return Promise.resolve(undefined); }
        const draft = prepared.diagram;
        if (requestedId === undefined) {
            // Architect generates no ids: the server declares the view and names
            // it, and the model then reports the element it made.
            return (async () => {
                try {
                    const result = await requestDiagramCreate(draft);
                    if (!result.success) { onError?.(result.error ?? 'The server refused the new view.'); return undefined; }
                    const elementId = result.qualifiedName;
                    const listed = () => get().model?.diagrams?.find(d => d.elementId === elementId);
                    if (elementId && !listed()) {
                        await new Promise<void>(resolve => {
                            const stop = useModelStore.subscribe(() => { if (listed()) { stop(); resolve(); } });
                            setTimeout(() => { stop(); resolve(); }, 120_000);
                        });
                    }
                    const diagram = listed();
                    if (diagram && activate) {
                        set({ selectedDiagramId: diagram.id, activeView: { type: 'diagram', diagramId: diagram.id } });
                    }
                    return diagram?.id;
                } catch (error) {
                    onError?.(error instanceof Error ? error.message : String(error));
                    return undefined;
                }
            })();
        }
        const id = requestedId;
        const diagram: DiagramDTO = {
            ...draft, id, auto: false,
        };
        set((s) => ({
            model: s.model ? { ...s.model, diagrams: [...(s.model.diagrams ?? []), diagram] } : null,
            selectedDiagramId: activate ? id : s.selectedDiagramId,
            activeView: activate ? { type: 'diagram', diagramId: id } : s.activeView,
        }));
        sendDiagramCreate({ ...draft, id });
        return id;
    },
    /**
     * Add one element to a view's selection.
     *
     * Only ever called from an explicit user confirmation — creating a
     * relationship never changes an authored view's selection on its own.
     */
    addElementToDiagram: (diagramId, elementId) => {
        const { model } = get();
        const diagram = model?.diagrams?.find(d => d.id === diagramId);
        if (!diagram) return;
        const elementIds = diagram.elementIds ?? [];
        if (elementIds.includes(elementId)) return;
        get().updateDiagramElementIds(diagramId, [...elementIds, elementId]);
    },
    updateDiagramElementIds: (diagramId, elementIds) => {
        const { model } = get();
        if (!model?.diagrams) return;
        const idx = model.diagrams.findIndex(d => d.id === diagramId);
        if (idx < 0) return;
        const updated = { ...model.diagrams[idx], elementIds };
        const diagrams = [...model.diagrams];
        diagrams[idx] = updated;
        set((s) => ({ model: s.model ? { ...s.model, diagrams } : null }));
        sendDiagramUpdate({ id: diagramId, elementIds });
    },
    createMatrixView: async ({ name, viewDefinition, package: packageName, matrix }) => {
        try {
            const result = await requestDiagramCreate({
                name, diagramType: 'alloc', viewKind: 'grid', viewpointId: '__unassigned',
                ...(packageName ? { package: packageName } : {}), viewDefinition, matrix: matrix ?? {},
            });
            if (!result.success) return { success: false, error: result.error ?? 'The matrix could not be declared.' };
            // The answer comes before the rebuilt model does; wait for the
            // view to be listed so the caller can open it.
            const elementId = result.qualifiedName;
            const listed = () => get().model?.diagrams?.some(d => d.elementId === elementId) ?? false;
            if (elementId && !listed()) {
                await new Promise<void>(resolve => {
                    const stop = useModelStore.subscribe(() => { if (listed()) { stop(); resolve(); } });
                    setTimeout(() => { stop(); resolve(); }, 120_000);
                });
            }
            return { success: true, elementId };
        } catch (e) {
            return { success: false, error: e instanceof Error ? e.message : String(e) };
        }
    },
    updateMatrixView: async (elementId, change) => {
        try {
            const result = await requestDiagramUpdate({ id: elementId, ...change });
            return result.success ? { success: true } : { success: false, error: result.error ?? 'The matrix could not be changed.' };
        } catch (e) {
            return { success: false, error: e instanceof Error ? e.message : String(e) };
        }
    },
    deleteDiagram: (diagramId) => {
        // A declared view is removed by deleting its declaration; the server
        // refuses `diagram:delete` for exactly that reason, and a view that
        // is not declared has nothing to remove.
        const declared = get().model?.diagrams?.find(d => d.id === diagramId)?.elementId;
        if (declared) void get().deleteModelElement(declared);
        set((s) => ({
            model: s.model ? { ...s.model, diagrams: (s.model.diagrams ?? []).filter(d => d.id !== diagramId) } : null,
            selectedDiagramId: s.selectedDiagramId === diagramId ? null : s.selectedDiagramId,
            activeView: (s.activeView.type === 'diagram' && s.activeView.diagramId === diagramId)
                ? { type: 'welcome' }
                : s.activeView,
        }));
        if (!declared) sendDiagramDelete(diagramId);
    },
    applyDiagramParseResult: (diagramId, elementIds, errors) => {
        const { model } = get();
        if (!model?.diagrams) return;
        const idx = model.diagrams.findIndex(d => d.id === diagramId);
        if (idx >= 0) {
            const updated = { ...model.diagrams[idx], elementIds };
            const diagrams = [...model.diagrams];
            diagrams[idx] = updated;
            set((s) => ({
                model: s.model ? { ...s.model, diagrams } : null,
                diagramParseErrors: { ...s.diagramParseErrors, [diagramId]: errors },
            }));
            sendDiagramUpdate({ id: diagramId, elementIds });
        } else {
            set((s) => ({ diagramParseErrors: { ...s.diagramParseErrors, [diagramId]: errors } }));
        }
    },
    addDhfDocument: (doc) => set((s) => ({ dhfDocuments: [...s.dhfDocuments, doc] })),
    setDhfDocuments: (docs) => set({ dhfDocuments: docs }),
    hydrateDhfSettings: (patch) => set((s) => ({ dhfSettings: { ...s.dhfSettings, ...patch } })),
    updateDhfSettings: (patch) => set((s) => ({ dhfSettings: { ...s.dhfSettings, ...patch } })),
    updateDhfDocumentMeta: (docId, patch) => set((s) => ({
        dhfDocuments: s.dhfDocuments.map(d => d.id === docId ? { ...d, ...patch } : d),
    })),
    updateDhfDocumentContent: (docId, content) => set((s) => ({
        dhfDocuments: s.dhfDocuments.map(d => d.id === docId ? { ...d, content } : d),
    })),
    removeDhfDocument: (docId) => set((s) => ({
        dhfDocuments: s.dhfDocuments.filter(d => d.id !== docId),
        activeView: s.activeView.type === 'dhf-document' && s.activeView.docId === docId
            ? { type: 'dhf-dashboard' }
            : s.activeView,
    })),
    setBulkImportOpen: (open) => set({ bulkImportOpen: open }),
    setImportResult: (result) => set({ importResult: result }),
    clearImportResult: () => set({ importResult: null }),
    cancelEdit: (elementId) => set((s) => {
        const newEdits = new Map(s.pendingEdits);
        newEdits.delete(elementId);
        return { pendingEdits: newEdits };
    }),
    applyEdit: async (elementId) => {
        const { pendingEdits, model } = get();
        const edit = pendingEdits.get(elementId);
        const el = model?.elements[elementId];
        if (!edit || !model || !el) return false;
        // One way to apply a change, the preview's: an attribute set to '' is removed, not stated empty.
        const updated = elementWithPatch(el, edit);

        // The page shows the edit at once. It is no longer pending: what is typed while it is on its way is an edit of its own.
        const pending = new Map(pendingEdits);
        pending.delete(elementId);
        const mine = { elementId, state: 'saving' as const, message: 'Saving: the model is rebuilt first, which can take a minute on a large model…' };
        set({ pendingEdits: pending, model: { ...model, elements: { ...model.elements, [elementId]: updated } }, elementSave: mine });
        let result: { success: boolean; error?: string };
        try {
            result = elementId.startsWith('new_')
                ? await sendElementCreate(updated)
                : await sendElementUpdate(updated, el);
        } catch (error) {
            result = { success: false, error: error instanceof Error ? error.message : String(error) };
        }

        set(state => {
            const refused = state.refusedEdits[elementId];
            const { [elementId]: _, ...others } = state.refusedEdits;
            if (result.success) {
                const left = refused && stillRefused(refused, edit);
                return { refusedEdits: left ? { ...others, [elementId]: left } : others, ...(state.elementSave === mine ? { elementSave: null } : {}) };
            }
            const reason = result.error ?? 'The server refused the edit.';
            const before = valuesBefore(el, edit, refused);
            return {
                // A model published since then never had the edit; its own values stand.
                model: state.model && state.model.sourceHashes === model.sourceHashes ? withoutEdit(state.model, elementId, edit, before) : state.model,
                refusedEdits: { ...others, [elementId]: mergeRefused(refused, { edit, before, reason }) },
                ...(state.elementSave === mine ? { elementSave: { elementId, state: 'error' as const, message: `Not saved. ${reason}` } } : {}),
            };
        });
        return result.success;
    },
    retryRefusedEdit: async (elementId) => {
        const refused = get().refusedEdits[elementId];
        if (!refused) return;
        get().dismissRefusedEdit(elementId);
        const { name, doc, attributes } = refused.edit;
        if (name !== undefined) get().updateElementField(elementId, 'name', name);
        if (doc !== undefined) get().updateElementField(elementId, 'doc', doc);
        for (const [key, value] of Object.entries(attributes ?? {})) get().updateElementAttribute(elementId, key, value);
        await get().applyEdit(elementId);
    },
    dismissRefusedEdit: (elementId) => set(state => {
        const { [elementId]: _, ...others } = state.refusedEdits;
        return { refusedEdits: others, ...(state.elementSave?.elementId === elementId && state.elementSave.state === 'error' ? { elementSave: null } : {}) };
    }),
}));

// ─── Derived selectors ──────────────────────────────────────────────────────

/** Empty registries, so callers can resolve legality before the model arrives. */
const EMPTY_REGISTRIES: OntologyRegistriesDTO = { relationships: [], kinds: [] };

/**
 * Ontology relationship and kind definitions shipped with the model.
 *
 * This is the only source of relationship legality in the web app — there is no
 * hardcoded relationship table behind it.
 */
export function getRegistries(model: MemoModelDTO | null): OntologyRegistriesDTO {
    return model?.registries ?? EMPTY_REGISTRIES;
}

/** Look up one relationship definition by camelCase or PascalCase name. */
export function getRelationshipDefinition(
    model: MemoModelDTO | null,
    type: string,
): RelationshipDefinitionDTO | undefined {
    return findRelationshipDefinition(type, getRegistries(model));
}

export function getElements(model: MemoModelDTO | null): MemoElement[] {
    if (!model) return [];
    return Object.values(model.elements);
}

export function getElementsByLayer(model: MemoModelDTO | null): Map<string, MemoElement[]> {
    const map = new Map<string, MemoElement[]>();
    if (!model) return map;
    for (const el of Object.values(model.elements)) {
        if (!map.has(el.layer)) map.set(el.layer, []);
        map.get(el.layer)!.push(el);
    }
    return map;
}

export function getElementsByKind(model: MemoModelDTO | null): Map<string, MemoElement[]> {
    const map = new Map<string, MemoElement[]>();
    if (!model) return map;
    for (const el of Object.values(model.elements)) {
        if (!map.has(el.kind)) map.set(el.kind, []);
        map.get(el.kind)!.push(el);
    }
    return map;
}

export function getRelationshipsForElement(
    model: MemoModelDTO | null,
    elementId: string
): MemoRelationship[] {
    if (!model) return [];
    return model.relationships.filter(
        r => r.sourceId === elementId || r.targetId === elementId
    );
}

/** Get all unique attribute keys across all elements */
export function getAllAttributeKeys(model: MemoModelDTO | null): string[] {
    if (!model) return [];
    const keys = new Set<string>();
    for (const el of Object.values(model.elements)) {
        for (const k of Object.keys(el.attributes)) {
            if (k !== 'name') keys.add(k);
        }
    }
    return [...keys].sort();
}

/** Get all unique labels (from 'labels' attribute) across all elements */
export function getAllLabels(model: MemoModelDTO | null): string[] {
    if (!model) return [];
    const labels = new Set<string>();
    for (const el of Object.values(model.elements)) {
        const lbl = el.attributes['labels'] || el.attributes['tags'];
        if (lbl) {
            for (const l of lbl.split(',').map(s => s.trim())) {
                if (l) labels.add(l);
            }
        }
    }
    return [...labels].sort();
}

/** Get tags for an element (from 'tags' attribute, comma-separated) */
export function getElementTags(el: MemoElement): string[] {
    const raw = el.attributes['tags'] || el.attributes['labels'] || '';
    return raw.split(',').map(s => s.trim()).filter(Boolean);
}

/** Get group for an element (from 'group' attribute) */
export function getElementGroup(el: MemoElement): string | null {
    return el.attributes['group'] || null;
}

/** Get all unique groups within a specific kind */
export function getGroupsForKind(model: MemoModelDTO | null, kind: string): string[] {
    if (!model) return [];
    const groups = new Set<string>();
    for (const el of Object.values(model.elements)) {
        if (el.kind === kind) {
            const g = el.attributes['group'];
            if (g) groups.add(g);
        }
    }
    return [...groups].sort();
}

/** Get all unique tags across all elements */
export function getAllTags(model: MemoModelDTO | null): string[] {
    if (!model) return [];
    const tags = new Set<string>();
    for (const el of Object.values(model.elements)) {
        for (const t of getElementTags(el)) tags.add(t);
    }
    return [...tags].sort();
}

/** Get a diagram by ID from the model */
export function getDiagram(model: MemoModelDTO | null, diagramId: string | null): DiagramDTO | null {
    if (!model || !diagramId || !model.diagrams) return null;
    return model.diagrams.find(d => d.id === diagramId) ?? null;
}

// ─── Source dependency selectors ────────────────────────────────────────────

/**
 * Files whose change can alter what a diagram renders.
 *
 * The server computes this closure during the build (own source + element
 * files + transitive imports) and ships it on the diagram. Falling back to the
 * diagram's own source file keeps older servers working, at the cost of missing
 * changes that arrive through an import.
 */
export function getDiagramSourceFiles(
    model: MemoModelDTO | null,
    diagramId: string | null,
): string[] {
    const diagram = getDiagram(model, diagramId);
    if (!diagram) return [];
    if (diagram.sourceFiles && diagram.sourceFiles.length > 0) return diagram.sourceFiles;
    return diagram.sourceFile ? [diagram.sourceFile] : [];
}

/** Files whose change can alter what one element means — its own and its imports. */
export function getElementSourceFiles(
    model: MemoModelDTO | null,
    elementId: string | null,
): string[] {
    const file = elementId ? model?.elements[elementId]?.file : undefined;
    if (!file) return [];
    return [...affectingFiles(file, model?.sourceGraph)];
}

/**
 * Whether the last source change touched anything the given files depend on.
 *
 * A surface with an unknown dependency set gets `false`: claiming every change
 * would make the indicator meaningless.
 */
export function sourceChangeAffects(
    change: SourceChange | null,
    dependencies: readonly string[],
): boolean {
    if (!change) return false;
    return changeAffects(change.files, dependencies);
}

/** Get diagrams for a specific viewpoint */
export function getDiagramsForViewpoint(model: MemoModelDTO | null, viewpointId: string): DiagramDTO[] {
    if (!model?.diagrams) return [];
    return model.diagrams.filter(d =>
        d.viewpointId === viewpointId
        || (d as DiagramDTO & { viewpointIds?: string[] }).viewpointIds?.includes(viewpointId)
    );
}
