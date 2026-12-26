// ─── Shared Design Constants ─────────────────────────────────────────────────
//
// Single source of truth for architecture layer colors and design tokens.
// ─────────────────────────────────────────────────────────────────────────────

import type { ViewKind } from '@engine/browser';
import { groupColors } from './lib/item-colors';

// A view has a colour of what displays information from the model (lib/item-colors.ts); its code tells it apart.
// Colours are not kept here: an element's is its kind's and a layer's is the ontology's (lib/element-colors.ts).

export const LAYER_LABELS: Record<string, string> = {
    operational: 'Operational Analysis',
    business: 'Business Analysis',
    requirements: 'Requirements',
    risk: 'Risk Management',
    functional: 'Functional Analysis',
    behavior: 'Behavior',
    logical: 'Logical Architecture',
    physical: 'Physical Architecture',
    software: 'Software Architecture',
    interfaces: 'Interfaces & Ports',
    verification: 'Verification',
    ui: 'UI Wireframe',
};

export const LAYER_ORDER = [
    'operational', 'business', 'requirements', 'risk', 'functional', 'behavior', 'logical',
    'physical', 'software', 'interfaces', 'verification', 'ui',
] as const;

export const REL_COLORS: Record<string, string> = {
    mitigates: '#E74C3C',
    causes: '#C0392B',
    leadsTo: '#E74C3C',
    identifies: '#D35400',
    traceTo: '#4A90D9',
    satisfiedBy: '#2ECC71',
    verifiedBy: '#27AE60',
    allocatedTo: '#E67E22',
    aggregation: '#7B68EE',
    composedOf: '#8E44AD',
    decomposedBy: '#D35400',
    flow: '#3498DB',
    succession: '#95A5A6',
};

/**
 * A stable colour for any relationship type, named in REL_COLORS or not.
 *
 * The ontology declares far more relationships than the palette above names,
 * and it grows: hardcoding the list would silently render every new relation
 * the same grey, which in a matrix reads as "one kind of link" when it is not.
 * Unnamed types hash into a fixed palette instead — arbitrary, but stable
 * across reloads and distinct between neighbours, which is all a legend needs.
 */
const FALLBACK_REL_COLORS = [
    '#2563EB', '#0891B2', '#7C3AED', '#DB2777', '#EA580C',
    '#0D9488', '#65A30D', '#9333EA', '#C2410C', '#1D4ED8',
];

export function relationshipColor(type: string): string {
    const named = REL_COLORS[type];
    if (named) return named;
    let hash = 0;
    for (let index = 0; index < type.length; index++) {
        hash = (hash * 31 + type.charCodeAt(index)) >>> 0;
    }
    return FALLBACK_REL_COLORS[hash % FALLBACK_REL_COLORS.length];
}

// ─── SysML v2 View Kind Metadata ────────────────────────────────────────────
// The eight standard spec view kinds — every diagram resolves to exactly one
// (Epic KK). The canonical diagramType → viewKind mapping lives in
// @memoarchitect/tools/browser (view-kinds.ts).

export interface ViewKindMeta {
    label: string;
    fullName: string;
    color: string;
}

const VIEW_COLORS = groupColors('information');

export const VIEW_KIND_META: Record<ViewKind, ViewKindMeta> = {
    general:         { label: 'GEN',  fullName: 'General View',          color: VIEW_COLORS[0] },
    interconnection: { label: 'INT',  fullName: 'Interconnection View',  color: VIEW_COLORS[1] },
    actionflow:      { label: 'ACT',  fullName: 'Action Flow View',      color: VIEW_COLORS[2] },
    statetransition: { label: 'STM',  fullName: 'State Transition View', color: VIEW_COLORS[3] },
    sequence:        { label: 'SEQ',  fullName: 'Sequence View',         color: VIEW_COLORS[0] },
    grid:            { label: 'GRID', fullName: 'Grid View',             color: VIEW_COLORS[1] },
    browser:         { label: 'BRW',  fullName: 'Browser View',          color: VIEW_COLORS[2] },
    geometry:        { label: 'GEO',  fullName: 'Geometry View',         color: VIEW_COLORS[3] },
};

// ─── Diagram Type Metadata ──────────────────────────────────────────────────
// Legacy diagram type labels and colors for UI badges. Each key carries the
// spec view kind it resolves to. Diagram instances now come from config
// viewpoints (via model DTO), not from this file.

export interface DiagramTypeMeta {
    code: string;
    label: string;
    fullName: string;
    color: string;
    viewKind: ViewKind;
}

export const DIAGRAM_TYPE_META: Record<string, DiagramTypeMeta> = {
    general: { code: 'GEN', label: 'GEN', fullName: 'General diagram', color: VIEW_KIND_META.general.color, viewKind: 'general' },
    tree: { code: 'TREE', label: 'TREE', fullName: 'Tree diagram', color: VIEW_KIND_META.general.color, viewKind: 'general' },
    ftd: { code: 'FTD', label: 'FTD', fullName: 'Functional tree', color: VIEW_KIND_META.general.color, viewKind: 'general' },
    browser: { code: 'BRW', label: 'BRW', fullName: 'Browser', color: VIEW_KIND_META.browser.color, viewKind: 'browser' },
    grid: { code: 'GRID', label: 'GRID', fullName: 'Grid', color: VIEW_KIND_META.grid.color, viewKind: 'grid' },
    trace: { code: 'TRC', label: 'TRC', fullName: 'Requirements trace', color: VIEW_KIND_META.grid.color, viewKind: 'grid' },
    bdd:  { code: 'BDD',  label: 'BDD',  fullName: 'Block Definition Diagram', color: VIEW_KIND_META.general.color, viewKind: 'general' },
    ibd:  { code: 'IBD',  label: 'IBD',  fullName: 'Internal Block Diagram',   color: VIEW_KIND_META.interconnection.color, viewKind: 'interconnection' },
    nested: { code: 'NSV', label: 'NSV', fullName: 'Nested System View', color: VIEW_KIND_META.interconnection.color, viewKind: 'interconnection' },
    btree: { code: 'BT', label: 'BT', fullName: 'Behavior Tree View', color: VIEW_KIND_META.general.color, viewKind: 'general' },
    containment: { code: 'CNT', label: 'CNT', fullName: 'Containment Diagram', color: VIEW_KIND_META.interconnection.color, viewKind: 'interconnection' },
    req:  { code: 'REQ',  label: 'REQ',  fullName: 'Requirements Diagram',     color: VIEW_KIND_META.general.color, viewKind: 'general' },
    ucd:  { code: 'UCD',  label: 'UCD',  fullName: 'Use Case Diagram',         color: VIEW_KIND_META.general.color, viewKind: 'general' },
    context: { code: 'CTX', label: 'CTX', fullName: 'System Context Diagram',  color: VIEW_KIND_META.general.color, viewKind: 'general' },
    act:  { code: 'ACT',  label: 'ACT',  fullName: 'Activity Diagram',         color: VIEW_KIND_META.actionflow.color, viewKind: 'actionflow' },
    afd:  { code: 'AFD',  label: 'AFD',  fullName: 'Action Flow Diagram',      color: VIEW_KIND_META.actionflow.color, viewKind: 'actionflow' },
    ofd:  { code: 'OFD',  label: 'OFD',  fullName: 'Operational Flow Diagram', color: VIEW_KIND_META.actionflow.color, viewKind: 'actionflow' },
    ffd:  { code: 'FFD',  label: 'FFD',  fullName: 'Functional Flow Diagram',  color: VIEW_KIND_META.actionflow.color, viewKind: 'actionflow' },
    pkg:  { code: 'PKG',  label: 'PKG',  fullName: 'Package Diagram',          color: VIEW_KIND_META.general.color, viewKind: 'general' },
    par:  { code: 'PAR',  label: 'PAR',  fullName: 'Parametric Diagram',       color: VIEW_KIND_META.interconnection.color, viewKind: 'interconnection' },
    risk: { code: 'RISK', label: 'RISK', fullName: 'Risk Diagram',             color: VIEW_KIND_META.general.color, viewKind: 'general' },
    stm:  { code: 'STM',  label: 'STM',  fullName: 'State Transition Diagram', color: VIEW_KIND_META.statetransition.color, viewKind: 'statetransition' },
    seq:  { code: 'SEQ',  label: 'SEQ',  fullName: 'Sequence Diagram',         color: VIEW_KIND_META.sequence.color, viewKind: 'sequence' },
    fmea: { code: 'FMEA', label: 'FMEA', fullName: 'FMEA Matrix',              color: VIEW_KIND_META.grid.color, viewKind: 'grid' },
    alloc: { code: 'ALLOC', label: 'ALLOC', fullName: 'Allocation Matrix',     color: VIEW_KIND_META.grid.color, viewKind: 'grid' },
    'threat-model': { code: 'THREAT', label: 'THREAT', fullName: 'Threat Model Diagram', color: VIEW_KIND_META.general.color, viewKind: 'general' },
};

/**
 * How a view is named on a badge and a card: its own diagram type when it states one that is a kind of its view
 * kind (a context diagram is a general view), else the view kind. The SysML view kind is the broad family
 * (and the id prefix); the diagram type is what the author drew, so it is the more useful name.
 */
export function viewNaming(diagram: { viewKind?: string; diagramType: string }): { code: string; fullName: string; color: string } | undefined {
    const kind = diagram.viewKind ? VIEW_KIND_META[diagram.viewKind as ViewKind] : undefined;
    const type = DIAGRAM_TYPE_META[diagram.diagramType];
    if (type && (!kind || type.viewKind === diagram.viewKind)) return { code: type.code, fullName: type.fullName, color: type.color };
    if (kind) return { code: kind.label, fullName: kind.fullName, color: kind.color };
    return undefined;
}

export type ActionFlowDiagramType = 'afd' | 'ofd' | 'ffd';

/** One canonical resolver used by both the explorer badge and canvas header. */
export function resolveActionFlowDiagramType(
    diagram: { diagramType: string },
): ActionFlowDiagramType {
    const declared = diagram.diagramType.trim().toLowerCase();
    if (declared === 'ofd' || declared === 'ffd') return declared;
    return 'afd';
}

// ─── Containment Depth Colors ────────────────────────────────────────────────
// Background tints for nested containment diagram levels.

/**
 * One monotone ramp for nested containment: the outermost level is darkest and
 * each level inside it is lighter, ending white at a block that holds nothing.
 *
 * Depth reads as recession — an inner box looks lifted out of the one holding
 * it, and a leaf, being white, reads as the surface rather than another
 * container. The earlier ramp ran the other way, darkening as it went deeper,
 * which buried the parts a reader is actually looking for under the heaviest
 * tint. The one before that cycled hues — slate, sky, pink, green — so a pink
 * box inside a blue one read as a category rather than a level.
 *
 * A block with no children is always white regardless of how deep it sits;
 * these tints are for containers. The ramp is clamped, not cycled, so a level
 * can never take the colour of one outside it.
 *
 * It is deliberately shallow — the outermost tint is only a few percent off
 * white, and each step closer again. A container is a backdrop for the blocks
 * inside it, so it has to sit behind them; the first attempt started at
 * `#D9DDE4`, which read as a filled slab and competed with its own contents.
 */
export const CONTAINMENT_DEPTH_COLORS = [
    '#ECEEF1',   // L0 — the outermost container, darkest of the ramp
    '#F1F3F5',
    '#F6F7F9',
    '#FAFBFC',
    '#FDFDFE',   // deeper levels clamp here
];

/** A block that holds nothing sits on the surface. */
export const CONTAINMENT_LEAF_COLOR = '#FFFFFF';

// The explorer's taxonomy is NOT here. `ExplorerClassification` and
// `LayerRendering` in the ontology declare which domain and group a namespace
// belongs to, what each is called and what colour it takes; Architect reads
// them (see `explorerTaxonomy` in ExplorerPanel). Constants naming domains,
// groups, their order, labels or colours used to live here and were a copy of
// authored ontology content — a copy that drifted, and invented a `behavior`
// layer the ontology never declared while the ontology's own EXPL-011 said
// behavior belongs to architecture/functional.

/** `safety_risk`, `safety-risk` and `Safety Risk` are the same layer. */
export const normalizeLayerId = (layer: string): string =>
    layer.trim().toLowerCase().replace(/[\s_]+/g, '-');
