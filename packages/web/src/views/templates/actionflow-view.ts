// ─── Action Flow View Template (KK-4) ────────────────────────────────────────
//
// Standard renderer template for the SysML v2 `actionflow` view kind:
// actions as process boxes with typed parameter ports, object/item flows
// labeled with the transported item, succession (control flow) ordering
// with start/done pseudo-nodes, and optional swimlanes grouped by the
// action's allocation target. Replaces the ad-hoc ActionFlowDiagram.
// ─────────────────────────────────────────────────────────────────────────────

import type { NotationLayoutNode as Node, NotationLayoutEdge as Edge } from '../../diagram/notation-scene';
import type { ActivityNodeType, DiagramLayout, MemoElement, MemoModelDTO, MemoRelationship, OntologyRegistriesDTO } from '@engine/browser';
import { activityNodeType, canonicalFunctionId, carriedItem, isControlNode } from '@engine/browser';

import { EDGE, FONT } from '../../styles/tokens';
import { elk, type LayoutResult } from '../layout';
import { savedBoxes } from './layout-rules';
import type { ActionFlowNodeData } from '../ActionFlowNode';
import { CONTROL_IN, CONTROL_OUT } from '../ActionFlowNode';
import { COMPOSITION_REL_TYPES, definitionIndex, resolveDefinition } from './composition-tree';
import { relationshipsOfType, variantOverlay } from '@engine/browser';
import * as elementColors from '../../lib/element-colors';

/**
 * Which activity symbol an element draws as.
 *
 * The classification is not this view's to make. It used to be — a ladder of
 * `kind === 'decisionnodeusage'` comparisons lived here — which put a hardcoded
 * list of SysML spellings inside a renderer, against the standing rule that
 * memo-tools interprets and the ontology drives, and against §1.2.2's rule that
 * Architect calls the toolchain rather than reimplementing it.
 *
 * It now comes from `model/activity-notation.ts` in memo-tools, where it is
 * resolved against the generated SysML metamodel's generalization graph and the
 * ontology's declared kind chain. Re-exported under the same names so this
 * module's callers are unaffected.
 */
export type { ActivityNodeType };
export { activityNodeType, isControlNode };

/**
 * Behavioral steps with no modeled flow or succession connection.
 *
 * A composite action is a container for its OWN internal control flow (its
 * children's successions), not a step that needs an external one — the
 * top-level action of a whole flow has nothing pointing to or from it at its
 * own level by construction, and a nested composite like `process` may or may
 * not also participate in the flow around it. Either way, "floating" is a
 * question for the leaf steps that are supposed to sit in a succession chain,
 * so any action that is itself a parent (has children) is exempt.
 *
 * So is an action that a step performs: the step carries its place in the order.
 */
export function findFloatingActions(
    actions: MemoElement[],
    model: MemoModelDTO,
): MemoElement[] {
    const registries = model.registries;
    const actionIds = new Set(actions.filter(action => !isControlNode(action, registries)).map(action => action.id));
    const connected = new Set<string>();
    for (const relationship of relationshipsOfType(model, 'flow', 'succession')) {
        if (actionIds.has(relationship.sourceId)) connected.add(relationship.sourceId);
        if (actionIds.has(relationship.targetId)) connected.add(relationship.targetId);
    }
    const hasChildren = new Set(
        Object.values(model.elements)
            .map(el => el.parentAction)
            .filter((id): id is string => Boolean(id)),
    );
    const performed = new Set(relationshipsOfType(model, 'performs')
        .filter(relationship => actionIds.has(relationship.sourceId))
        .map(relationship => relationship.targetId));
    return actions.filter(action => !isControlNode(action, registries)
        && !connected.has(action.id) && !hasChildren.has(action.id) && !performed.has(action.id));
}

// ─── Element collection ──────────────────────────────────────────────────────

/**
 * The actions an Action Flow view renders: its visible action usages,
 * preferring nested actions (steps of a composite) over the composites
 * themselves so a flow shows steps, not wrappers.
 */
export function collectActionFlowActions(
    model: MemoModelDTO,
    viewpointFilter?: (el: MemoElement) => boolean,
    expandedActionIds: ReadonlySet<string> = new Set(),
    focusActionId?: string,
): MemoElement[] {
    const all = Object.values(model.elements);
    const visible = viewpointFilter ? all.filter(viewpointFilter) : all;
    const actions = visible.filter(el => activityNodeType(el, model.registries) !== undefined);
    const nested = actions.filter(el => el.parentAction);
    // A focused action is the flow being drawn: its steps are the actions, and one with no steps yet draws none.
    if (nested.length === 0) return focusActionId ? [] : actions;

    const actionById = new Map(actions.map(action => [action.id, action]));
    const projected: MemoElement[] = [];
    const include = (action: MemoElement) => {
        const children = actions.filter(candidate => candidate.parentAction === action.id);
        if (expandedActionIds.has(action.id) && children.length > 0) {
            for (const child of children) include(child);
            return;
        }
        projected.push(action);
    };
    if (focusActionId) {
        for (const child of actions.filter(action => action.parentAction === focusActionId)) include(child);
        return projected;
    }
    // A top-level composite is a wrapper for the view. Start with its direct
    // actions, then reveal deeper children only when their composite expands.
    for (const action of nested) {
        const parent = action.parentAction ? actionById.get(action.parentAction) : undefined;
        if (!parent?.parentAction) include(action);
    }
    return projected;
}

/**
 * Which rendered steps each expanded composite is responsible for, in flat mode.
 *
 * Flat expansion splices a composite out and lets its steps join the parent
 * succession inline. That left an expanded block with no representation on the
 * canvas — and so no way to collapse that one block again, because the `−`
 * button lives on the block. The composite is drawn back in as a boundary around
 * the steps it contributed, which is what this map identifies.
 *
 * Keyed by composite; the values are the *rendered* descendants, so a composite
 * whose own children are themselves expanded reaches through to the leaves that
 * actually reached the canvas.
 */
export function flatExpandedGroups(
    model: MemoModelDTO,
    viewpointFilter?: (el: MemoElement) => boolean,
    expandedActionIds: ReadonlySet<string> = new Set(),
    focusActionId?: string,
): Map<string, string[]> {
    if (expandedActionIds.size === 0) return new Map();
    const rendered = new Set(
        collectActionFlowActions(model, viewpointFilter, expandedActionIds, focusActionId)
            .map(action => action.id));
    const all = Object.values(model.elements);
    const visible = viewpointFilter ? all.filter(viewpointFilter) : all;
    const childrenOf = new Map<string, MemoElement[]>();
    for (const el of visible) {
        if (!el.parentAction) continue;
        if (!childrenOf.has(el.parentAction)) childrenOf.set(el.parentAction, []);
        childrenOf.get(el.parentAction)!.push(el);
    }

    const groups = new Map<string, string[]>();
    const descendantsRendered = (id: string, seen: Set<string>): string[] => {
        const out: string[] = [];
        for (const child of childrenOf.get(id) ?? []) {
            if (seen.has(child.id)) continue;
            seen.add(child.id);
            if (rendered.has(child.id)) out.push(child.id);
            else out.push(...descendantsRendered(child.id, seen));
        }
        return out;
    };
    for (const compositeId of expandedActionIds) {
        // An expanded composite that is itself still folded away inside another
        // collapsed one contributes nothing to draw around.
        if (rendered.has(compositeId)) continue;
        const members = descendantsRendered(compositeId, new Set([compositeId]));
        if (members.length > 0) groups.set(compositeId, members);
    }
    return groups;
}

/**
 * How a composite action reveals its steps.
 *
 * `flat` — the composite's steps join the parent flow inline, with the composite
 * retained as a boundary around them so it stays collapsible.
 * `nested` — the composite stays on the canvas as a frame and its steps are
 * drawn inside it, the way a state machine draws substates.
 */
export type ActionFlowNesting = 'flat' | 'nested';

export interface ActionFlowProjection {
    /** Actions rendered as nodes, parents before their children. */
    actions: MemoElement[];
    /** Child action → the composite frame that contains it. */
    parentOf: Map<string, string>;
    /** Composite frame → its contained child ids, in model order. */
    childrenOf: Map<string, string[]>;
}

/**
 * Nested projection: expanded composites are kept as frames and their direct
 * children nested inside them, recursively. Unlike the flat projection this
 * never drops the composite, so the flow keeps its structural context.
 */
export function collectNestedActionFlowActions(
    model: MemoModelDTO,
    viewpointFilter?: (el: MemoElement) => boolean,
    expandedActionIds: ReadonlySet<string> = new Set(),
    focusActionId?: string,
): ActionFlowProjection {
    const all = Object.values(model.elements);
    const visible = viewpointFilter ? all.filter(viewpointFilter) : all;
    const actions = visible.filter(el => activityNodeType(el, model.registries) !== undefined);

    const projected: MemoElement[] = [];
    const parentOf = new Map<string, string>();
    const childrenOf = new Map<string, string[]>();
    const childrenIn = (id: string) => actions.filter(candidate => candidate.parentAction === id);

    const include = (action: MemoElement, frameId?: string) => {
        projected.push(action);
        if (frameId) {
            parentOf.set(action.id, frameId);
            if (!childrenOf.has(frameId)) childrenOf.set(frameId, []);
            childrenOf.get(frameId)!.push(action.id);
        }
        const children = childrenIn(action.id);
        if (children.length === 0 || !expandedActionIds.has(action.id)) return;
        childrenOf.set(action.id, []);
        for (const child of children) include(child, action.id);
    };

    if (focusActionId) {
        for (const child of childrenIn(focusActionId)) include(child);
        return { actions: projected, parentOf, childrenOf };
    }
    const actionById = new Map(actions.map(action => [action.id, action]));
    const nested = actions.filter(el => el.parentAction);
    if (nested.length === 0) {
        return { actions, parentOf, childrenOf };
    }
    // Same entry point as the flat projection: a top-level composite is the
    // view wrapper, so the diagram starts at its direct steps.
    for (const action of nested) {
        const parent = action.parentAction ? actionById.get(action.parentAction) : undefined;
        if (!parent?.parentAction) include(action);
    }
    return { actions: projected, parentOf, childrenOf };
}

/**
 * Resolve an action usage's in/out parameter port names from the
 * ActionDefinition it is typed by (builder stores the type reference
 * in the `actionType` attribute) or its own parameters.
 */
export function actionPortNames(
    el: MemoElement,
    model: MemoModelDTO,
    definitions: ReadonlyMap<string, MemoElement> = definitionIndex(model.elements),
): { inPorts: string[]; outPorts: string[] } {
    // `actionType` is the type's own name and `model.elements` is keyed by qualified id, so the type is
    // resolved the way every other view resolves a usage's definition, not looked up by that name as an id.
    const def = resolveDefinition(el, definitions);
    const params = (def?.construct === 'action' && def !== el ? def.parameters : undefined) ?? el.parameters ?? [];
    return {
        inPorts: params.filter(p => p.direction === 'in' || p.direction === 'inout').map(p => p.name),
        outPorts: params.filter(p => p.direction === 'out' || p.direction === 'inout').map(p => p.name),
    };
}

/**
 * The parameter an action-flow pin handle names (`in:dose`, `out:result`), or undefined for a handle that is
 * not a pin. A pin is a parameter of the action, which the model holds as a feature of it and not as an element,
 * so a flow drawn between two pins is addressed by the action and the parameter's name.
 */
export function parameterOfHandle(handleId: string | null | undefined): string | undefined {
    const match = /^(?:in|out):([^:].*)$/.exec(handleId ?? '');
    return match?.[1];
}

// ─── Swimlanes ───────────────────────────────────────────────────────────────

export const UNALLOCATED_LANE = 'Unallocated';
export const UNSTAGED_LANE = 'Unstaged';
export type ActionFlowLaneGrouping = 'allocation' | 'stage' | 'allocation-stage';
/** Lanes run the length of the flow; boxes stop at their own members. */
export type ActionFlowLaneStyle = 'lanes' | 'boxes';

/** The rectangle a group takes around its own members. */
export function laneBoxRect(members: readonly { x: number; y: number; width: number; height: number }[], orientation: 'row' | 'column', outerBy = 0) {
    const column = orientation === 'column';
    const minX = Math.min(...members.map(m => m.x));
    const maxX = Math.max(...members.map(m => m.x + m.width));
    const minY = Math.min(...members.map(m => m.y));
    const maxY = Math.max(...members.map(m => m.y + m.height));
    // A group around groups stands clear of them and keeps a strip of its own for its name.
    const strip = outerBy > 0 ? 30 : 0;
    return {
        position: { x: (column ? minX - 36 : minX - 120) - outerBy - (column ? 0 : strip), y: (column ? minY - 32 : minY - 36) - outerBy - (column ? strip : 0) },
        width: maxX - minX + (column ? 72 : 156) + outerBy * 2 + (column ? 0 : strip),
        height: maxY - minY + (column ? 68 : 72) + outerBy * 2 + (column ? strip : 0),
    };
}

/** Room a lane keeps along the flow, before its first step and after its last, for the start and done circles. */
export interface LaneFlowRoom { before: number; after: number }

/**
 * The rectangle of a lane that runs the whole length of the flow: across the flow it holds its own members, along the
 * flow it holds every step (`all`) and the room for the start and done circles.
 */
export function laneTrackRect(
    members: readonly { x: number; y: number; width: number; height: number }[],
    all: readonly { x: number; y: number; width: number; height: number }[],
    orientation: 'row' | 'column',
    room: LaneFlowRoom = { before: 0, after: 0 },
) {
    const column = orientation === 'column';
    const sideways = column ? members : all, downwards = column ? all : members;
    const minX = Math.min(...sideways.map(m => m.x)), maxX = Math.max(...sideways.map(m => m.x + m.width));
    const minY = Math.min(...downwards.map(m => m.y)), maxY = Math.max(...downwards.map(m => m.y + m.height));
    return column
        ? { position: { x: minX - LANE_PADDING, y: minY - LANE_LABEL_HEIGHT - room.before }, width: maxX - minX + LANE_PADDING * 2, height: maxY - minY + LANE_LABEL_HEIGHT + LANE_PADDING + room.before + room.after }
        : { position: { x: minX - LANE_LABEL_WIDTH, y: minY - LANE_PADDING }, width: maxX - minX + LANE_LABEL_WIDTH + LANE_PADDING, height: maxY - minY + LANE_PADDING * 2 };
}

/** How far a group around groups stands out from them. */
export const LANE_OUTER_MARGIN = 14;
export type ActionFlowDisplayLevel = 'all' | number;

/** Resolve an allocated element to the ancestor displayed at a requested level. */
export function displayElementAtLevel(
    elementId: string,
    model: MemoModelDTO,
    requestedLevel: ActionFlowDisplayLevel = 'all',
): { id: string; level: number } {
    const parentOf = new Map<string, string>();
    for (const rel of model.relationships) {
        if (COMPOSITION_REL_TYPES.has(rel.type) && !parentOf.has(rel.targetId)) {
            parentOf.set(rel.targetId, rel.sourceId);
        }
    }
    const lineage = [elementId];
    const visited = new Set(lineage);
    let current = elementId;
    while (parentOf.has(current)) {
        const parent = parentOf.get(current)!;
        if (visited.has(parent)) break;
        lineage.unshift(parent);
        visited.add(parent);
        current = parent;
    }
    if (requestedLevel === 'all') return { id: elementId, level: lineage.length };
    const index = Math.min(Math.max(requestedLevel, 1), lineage.length) - 1;
    return { id: lineage[index], level: index + 1 };
}

export function displayNameAtLevel(
    elementId: string,
    model: MemoModelDTO,
    requestedLevel: ActionFlowDisplayLevel = 'all',
): string {
    const resolvedId = displayElementAtLevel(elementId, model, requestedLevel).id;
    return model.elements[resolvedId]?.name ?? resolvedId;
}

/** Levels that every displayed responsibility target can resolve to. */
export function commonDisplayLevels(
    elementIds: Iterable<string>,
    model: MemoModelDTO,
): number[] {
    const depths = [...new Set(elementIds)].map(id => displayElementAtLevel(id, model).level);
    if (depths.length === 0) return [];
    const commonDepth = Math.min(...depths);
    // With roots only, selecting L1 is identical to All levels, so there is
    // no meaningful hierarchy control to show.
    if (commonDepth <= 1) return [];
    return Array.from({ length: commonDepth }, (_, index) => index + 1);
}

export interface LaneInfo {
    id: string;
    label: string;
    color: string;
    inspectElementId?: string;
    /** The group this one sits inside, when groups are nested. */
    group?: { id: string; label: string };
}

/** Who or what does each of these actions, in model order: whoever performs it and whatever it is allocated to. A step can be done by a person and a system together. */
export function allocationTargets(actions: MemoElement[], model: MemoModelDTO): Map<string, string[]> {
    const direct = new Map<string, Set<string>>();
    const performedActions = new Map<string, string[]>();
    const addDirect = (actionId: string, targetId: string) => {
        let set = direct.get(actionId);
        if (!set) direct.set(actionId, set = new Set());
        set.add(targetId);
    };
    for (const edge of model.relationships) {
        if (edge.type === 'allocatedTo' && model.elements[edge.targetId]) addDirect(edge.sourceId, edge.targetId);
        if (edge.type === 'performs' && model.elements[edge.sourceId]) {
            if (model.elements[edge.sourceId].construct !== 'action') {
                addDirect(edge.targetId, edge.sourceId);
            } else if (model.elements[edge.targetId]?.construct === 'action') {
                let list = performedActions.get(edge.sourceId);
                if (!list) performedActions.set(edge.sourceId, list = []);
                list.push(edge.targetId);
            }
        }
    }
    return new Map(actions.map(el => {
        const own = [...(direct.get(el.id) ?? [])];
        if (own.length > 0) return [el.id, own];
        if (el.allocatedTo) return [el.id, [el.allocatedTo]];
        // A step that reuses a canonical activity (`action prescribe { perform oaPrescribe; }`) inherits its
        // canonical activity's performer/allocation when the usage itself has none.
        const seen = new Set<string>([el.id]);
        const inherited = new Set<string>();
        for (const at of seen) {
            const canonical = canonicalFunctionId(model, at);
            if (canonical && canonical !== at) seen.add(canonical);
            for (const target of performedActions.get(at) ?? []) seen.add(target);
            if (at === el.id) continue;
            for (const target of direct.get(at) ?? []) inherited.add(target);
            const targetEl = model.elements[at];
            if (!direct.get(at)?.size && targetEl?.allocatedTo) inherited.add(targetEl.allocatedTo);
        }
        return [el.id, [...inherited]];
    }));
}

/**
 * Group actions into swimlanes by their allocation target. A step several
 * performers share gets a lane that names them all. Lane labels resolve to the
 * allocated element's display name when it exists.
 */
export function assignLanes(
    actions: MemoElement[],
    model: MemoModelDTO,
    grouping: ActionFlowLaneGrouping = 'allocation',
    displayLevel: ActionFlowDisplayLevel = 'all',
): { laneOf: Map<string, string>; lanes: LaneInfo[] } {
    const laneOf = new Map<string, string>();
    const lanes: LaneInfo[] = [];
    const seen = new Map<string, LaneInfo>();
    const allocations = allocationTargets(actions, model);
    for (const el of actions) {
        // Fork/join bars sit between lanes; they never define one of their own.
        if (isControlNode(el, model.registries)) continue;
        const responsible = [...new Set(allocations.get(el.id)!
            .map(id => displayElementAtLevel(id, model, displayLevel).id))].sort();
        const allocatedLane = responsible.join(' + ') || UNALLOCATED_LANE;
        const allocatedLabel = responsible.map(id => model.elements[id]?.name ?? id).join(', ') || UNALLOCATED_LANE;
        const stage = el.attributes['stage'] || el.attributes['phase'] || UNSTAGED_LANE;
        const nested = grouping === 'allocation-stage';
        const laneId = grouping === 'stage' ? stage : nested ? `${allocatedLane} / ${stage}` : allocatedLane;
        laneOf.set(el.id, laneId);
        if (!seen.has(laneId)) {
            const lane: LaneInfo = {
                id: laneId,
                label: nested || grouping === 'stage' ? stage : allocatedLabel,
                ...(nested ? { group: { id: allocatedLane, label: allocatedLabel } } : {}),
                // The colour of who does it; a stage and an unallocated lane, of the steps they hold.
                color: elementColors.elementColor(grouping === 'stage' ? el : model.elements[responsible[0]] ?? el, model),
                inspectElementId: grouping !== 'stage' && responsible.length > 0
                    ? responsible[0]
                    : Object.values(model.elements).find(candidate => candidate.id === laneId || candidate.name === laneId)?.id
                        ?? el.id,
            };
            seen.set(laneId, lane);
            lanes.push(lane);
        }
    }
    return { laneOf, lanes };
}

// ─── Layout ──────────────────────────────────────────────────────────────────

const PORT_ROW_HEIGHT = 18;
const HEADER_HEIGHT = 36;
const ALLOC_BADGE_HEIGHT = 20;
/** Height of one more line of performers' names, and the width of one character of them. */
const ALLOC_LINE_HEIGHT = 14;
const ALLOC_CHAR_WIDTH = 5;
/** One variant's line on a step it refines. */
const VARIANT_ROW_HEIGHT = 20;

/** Colours for variants, in the order the overlay lists them. */
export const VARIANT_COLORS = ['#0F8F7A', '#B86E00', '#6B4FBB', '#B4357A', '#2B6CB0'] as const;
export const variantColor = (index: number) => VARIANT_COLORS[index % VARIANT_COLORS.length];
const LANE_PADDING = 36;
const LANE_GAP = 16;
const LANE_LABEL_WIDTH = 120;
/** Breathing room between a retained composite's boundary and its steps. */
const GROUP_PADDING = 18;
/** Height reserved above the steps for the boundary's name and controls. */
const GROUP_HEADER = 40;
const LANE_LABEL_HEIGHT = 32;

const CONTROL_BAR_LONG = 64;
const CONTROL_BAR_THICK = 10;
/** Drawn size of a start/done marker — the circle, not a block box. */
const PSEUDO_NODE_SIZE = 28;

/**
 * The lane's name as a node of its own, laid over the lane's header strip.
 *
 * Split out from the lane frame because that frame is background — `zIndex: -1`
 * — so a name drawn inside it is painted behind every block. This node sits
 * above them and takes no pointer events, leaving the lane itself clickable.
 */
function laneLabelNode(
    lane: LaneInfo,
    orientation: 'row' | 'column',
    position: { x: number; y: number },
    size: { width: number; height: number },
): Node {
    return {
        id: `__lane_label_${lane.id}`,
        type: 'actionFlowLaneLabel',
        position,
        data: { label: lane.label, color: lane.color, orientation, isFrame: true },
        // Transparent to the pointer at the *node* level, not just inside it.
        // This node covers the whole lane so the name can travel it; left
        // hit-testable, its wrapper sits over every card in the lane and steals
        // the hover, so cards lit up and went dark as the pointer crossed a
        // boundary that is not visible.
        style: { ...size, pointerEvents: 'none' as const },
        draggable: false,
        selectable: false,
        zIndex: 5,
    };
}

/** Card geometry: one dimension is uniform, the other absorbs the name. */
const CARD_MIN_WIDTH = 140;
/** Where a name stops widening the card and starts wrapping instead. Reading down, the lanes stand side by side, so a
 * card is kept narrower for the drawing to be legible on a page. */
const CARD_MAX_WIDTH = 240;
const CARD_MAX_WIDTH_DOWN = 190;
/** Room one button beside the title takes. */
const TITLE_BUTTON_WIDTH = 22;
/** The decision and merge glyph. */
const DIAMOND_SIZE = 64;
/** Width of one character of the card's title, near enough for line counting. */
const TITLE_CHAR_WIDTH = 9;
/** Height of one wrapped title line beyond the first. */
const TITLE_LINE_HEIGHT = 20;
/** Horizontal padding inside the card's header. */
const TITLE_PADDING = 36;

/** Width a name wants on a single line. */
function preferredCardWidth(el: MemoElement): number {
    return Math.max(el.name.length * TITLE_CHAR_WIDTH + TITLE_PADDING, CARD_MIN_WIDTH);
}

/** Lines a name takes on a card of this width, beside its buttons. */
const titleLines = (el: MemoElement, width: number, buttons: number) => Math.max(1, Math.ceil(
    (el.name.length * 7.5) / Math.max(1, width - TITLE_PADDING - buttons * TITLE_BUTTON_WIDTH)));
const cardWidthDown = (el: MemoElement, buttons: number) => Math.min(CARD_MAX_WIDTH_DOWN, preferredCardWidth(el) + buttons * TITLE_BUTTON_WIDTH);

/**
 * The card dimension every action shares, and which one it is.
 *
 * Reading left-to-right, every card is the same width and a long name makes its
 * card taller. Reading top-to-bottom every card is the same height, that of the
 * tallest, and a short name keeps a narrower card. Either way the steps line up
 * on the axis the eye follows.
 */
function uniformCardExtent(
    actions: MemoElement[],
    portsByAction: Map<string, { inPorts: string[]; outPorts: string[] }>,
    direction: 'horizontal' | 'vertical',
    registries?: OntologyRegistriesDTO,
    variantRows: ReadonlyMap<string, number> = new Map(),
    buttonsOf: (id: string) => number = () => 0,
    performersOf: (id: string) => string | undefined = () => undefined,
): number {
    const cards = actions.filter(el => {
        const type = activityNodeType(el, registries);
        return type !== 'decision' && type !== 'merge' && type !== 'fork'
            && type !== 'join' && type !== 'activityFinal' && type !== 'flowFinal';
    });
    if (cards.length === 0) return CARD_MIN_WIDTH;
    if (direction === 'horizontal') {
        return Math.min(CARD_MAX_WIDTH, Math.max(...cards.map(preferredCardWidth)));
    }
    return Math.max(...cards.map(el => cardBodyHeight(portsByAction.get(el.id), performersOf(el.id), cardWidthDown(el, buttonsOf(el.id)), variantRows.get(el.id)) + HEADER_HEIGHT
        + (titleLines(el, cardWidthDown(el, buttonsOf(el.id)), buttonsOf(el.id)) - 1) * TITLE_LINE_HEIGHT));
}

/** Height below the title: port rows and the allocation badge. */
function cardBodyHeight(
    ports: { inPorts: string[]; outPorts: string[] } | undefined,
    performers: string | undefined,
    width: number,
    variantRows = 0,
): number {
    const portCount = Math.max(ports?.inPorts.length ?? 0, ports?.outPorts.length ?? 0, 0);
    const rows = portCount * PORT_ROW_HEIGHT;
    const performerLines = Math.ceil(((performers?.length ?? 0) + 2) * ALLOC_CHAR_WIDTH / (width - 12));
    return rows + (rows > 0 ? 8 : 0) + (performers ? ALLOC_BADGE_HEIGHT + (performerLines - 1) * ALLOC_LINE_HEIGHT : 0)
        + (variantRows > 0 ? variantRows * VARIANT_ROW_HEIGHT + 8 : 0);
}

function nodeSize(
    el: MemoElement,
    ports: { inPorts: string[]; outPorts: string[] },
    direction: 'horizontal' | 'vertical',
    registries?: OntologyRegistriesDTO,
    uniformExtent?: number,
    variantRows = 0,
    buttons = 0,
    performers?: string,
) {
    const type = activityNodeType(el, registries);
    // The diamond is 64×64; the name is drawn below it (6px gap + ~16px per
    // line at font-size 13). ELK must reserve that space so adjacent nodes in
    // the same layer do not overlap the label. The label width (132px, centred)
    // extends 34px beyond each side of the diamond in the cross-axis for
    // vertical flow.
    if (type === 'decision' || type === 'merge') {
        const labelGap = 6;
        const labelCharWidth = 7.5;
        const labelLineHeight = 16;
        const labelAreaWidth = 132;
        const nameLen = el.name?.length ?? 0;
        const labelLines = Math.max(1, Math.ceil((nameLen * labelCharWidth) / labelAreaWidth));
        const labelHeight = labelGap + labelLines * labelLineHeight;
        return direction === 'vertical'
            ? { width: Math.max(64, labelAreaWidth), height: 64 + labelHeight }
            : { width: 64, height: 64 + labelHeight };
    }
    if (type === 'activityFinal' || type === 'flowFinal') return { width: 28, height: 28 };
    if (type === 'fork' || type === 'join') {
        // A bar drawn perpendicular to the reading direction.
        return direction === 'vertical'
            ? { width: CONTROL_BAR_LONG, height: CONTROL_BAR_THICK }
            : { width: CONTROL_BAR_THICK, height: CONTROL_BAR_LONG };
    }
    if (direction === 'vertical') {
        const width = cardWidthDown(el, buttons);
        return {
            width,
            height: uniformExtent ?? HEADER_HEIGHT + cardBodyHeight(ports, performers, width, variantRows),
        };
    }
    const width = uniformExtent ?? Math.min(CARD_MAX_WIDTH, preferredCardWidth(el));
    // A name too long for the shared width wraps, and the card grows downward
    // to hold the extra lines rather than widening out of alignment.
    const lines = Math.max(1, Math.ceil(
        (el.name.length * TITLE_CHAR_WIDTH) / Math.max(1, width - TITLE_PADDING)));
    return {
        width,
        height: HEADER_HEIGHT + (lines - 1) * TITLE_LINE_HEIGHT + cardBodyHeight(ports, performers, width, variantRows),
    };
}

export interface ActionFlowViewOptions {
    viewpointFilter?: (el: MemoElement) => boolean;
    /** Band the layout into responsibility/stage lanes, including a single resolved lane. */
    swimlanes?: boolean;
    /** Group/highlight actions by performer/component or modeled stage. */
    laneGrouping?: ActionFlowLaneGrouping;
    laneStyle?: ActionFlowLaneStyle;
    /** Presentation only: group/display the modeled target at L1/L2/L3 ancestry. */
    displayLevel?: ActionFlowDisplayLevel;
    expandedActionIds?: ReadonlySet<string>;
    onToggleAction?: (id: string) => void;
    /** Open a composite action as its own diagram (drill-down mode). */
    onDrillInAction?: (id: string) => void;
    focusActionId?: string;
    /** Draw an expanded composite's steps inline, or nested inside its frame. */
    nesting?: ActionFlowNesting;
    /** The boxes the view saved. When it saved every box this flow draws, the flow is drawn as saved. */
    saved?: Pick<DiagramLayout, 'nodes'>;
    /** Available width when fitting a functional flow into a read-only page. */
    previewWidth?: number;
    /** Left-to-right or top-to-bottom reading direction for the flow. */
    direction?: 'horizontal' | 'vertical';
    /** Visible connection categories. Omit to render all flow categories. */
    visibleFlowKinds?: ReadonlySet<ActionFlowKind>;
    /** Label each flow with the item it carries (its label, as `Sampled EGM`). Off unless asked. */
    showFlowItems?: boolean;
    /** Draw the flows and successions. Hidden, the steps keep the places the connectors gave them. */
    showConnectors?: boolean;
    layoutProviderId?: string;
    /** Whether an action opens steps the view does not draw (those of the definition it is typed by). */
    canDrillIn?: (actionId: string) => boolean;
    /** Navigate to a separate view whose subject is a given element. */
    onNavigateToView?: (diagramId: string) => void;
    /** Map from element ID to the diagram ID of a child view about that element. */
    childViewIds?: ReadonlyMap<string, string>;
}

/**
 * The way a saved arrangement reads: across when most steps that follow another stand to its right, down when they
 * stand below it. Undefined when the view saved no two steps in a row.
 */
export function savedFlowDirection(saved: DiagramLayout['nodes'] | undefined, model: MemoModelDTO): 'horizontal' | 'vertical' | undefined {
    let across = 0, down = 0;
    const steps = relationshipsOfType(model, 'succession'), back = findFeedbackSuccessionIds(steps, new Set(Object.keys(saved ?? {})));
    for (const edge of steps) {
        if (back.has(edge.id)) continue;
        const from = saved?.[edge.sourceId], to = saved?.[edge.targetId];
        if (!from || !to || from.parent !== to.parent) continue;
        if (to.x >= from.x + (from.width ?? CARD_MIN_WIDTH)) across++;
        if (to.y >= from.y + (from.height ?? 0)) down++;
    }
    return across + down === 0 ? undefined : down > across ? 'vertical' : 'horizontal';
}

export type ActionFlowKind = 'control' | 'data' | 'energy' | 'material';

/** The kind a flow declares, as its bare enum member: `FlowKind::power` is `power`. */
function declaredFlowKind(rel: Pick<MemoRelationship, 'attributes'>): string | undefined {
    const declared = rel.attributes?.flowKind ?? rel.attributes?.contentKind;
    return declared?.slice(declared.lastIndexOf(':') + 1);
}

const ENERGY_FLOW_KINDS: ReadonlySet<string> = new Set(['power', 'energy', 'mechanicalForce']);
const MATERIAL_FLOW_KINDS: ReadonlySet<string> = new Set(['material', 'fluid']);

/** The colour family of a flow, from the kind it declares. A flow that declares none is drawn as data. */
export function classifyFlow(rel: Pick<MemoRelationship, 'attributes'>): Exclude<ActionFlowKind, 'control'> {
    const kind = declaredFlowKind(rel);
    if (kind && ENERGY_FLOW_KINDS.has(kind)) return 'energy';
    if (kind && MATERIAL_FLOW_KINDS.has(kind)) return 'material';
    return 'data';
}

const FLOW_COLORS: Record<ActionFlowKind, string> = {
    control: '#4B5563',
    data: '#3498DB',
    energy: '#D97706',
    material: '#16A34A',
};

/**
 * Find control-flow edges that close a cycle.
 *
 * A layered layout must rank the forward path without treating a loop-back as
 * another prerequisite of the loop entry. We still render these relationships;
 * they are omitted only from ELK's dependency graph and drawn as routed
 * feedback connectors afterward.
 */
export function findFeedbackSuccessionIds(
    relationships: readonly MemoRelationship[],
    nodeIds: ReadonlySet<string>,
): Set<string> {
    const outgoing = new Map<string, MemoRelationship[]>();
    const incoming = new Map<string, number>();
    for (const id of nodeIds) incoming.set(id, 0);
    for (const relationship of relationships) {
        if (!nodeIds.has(relationship.sourceId) || !nodeIds.has(relationship.targetId)) continue;
        if (!outgoing.has(relationship.sourceId)) outgoing.set(relationship.sourceId, []);
        outgoing.get(relationship.sourceId)!.push(relationship);
        incoming.set(relationship.targetId, (incoming.get(relationship.targetId) ?? 0) + 1);
    }

    const feedback = new Set<string>();
    const state = new Map<string, 0 | 1 | 2>();
    const visit = (id: string) => {
        state.set(id, 1);
        for (const relationship of outgoing.get(id) ?? []) {
            const targetState = state.get(relationship.targetId) ?? 0;
            if (targetState === 1) {
                feedback.add(relationship.id);
            } else if (targetState === 0) {
                visit(relationship.targetId);
            }
        }
        state.set(id, 2);
    };

    // Start from graph entries so the authored forward path establishes the
    // ranks. Pure cycles have no entry, so the stable node order is the fallback.
    for (const id of nodeIds) {
        if ((incoming.get(id) ?? 0) === 0 && !state.has(id)) visit(id);
    }
    for (const id of nodeIds) {
        if (!state.has(id)) visit(id);
    }
    return feedback;
}

export async function computeActionFlowViewLayout(
    model: MemoModelDTO,
    options?: ActionFlowViewOptions,
): Promise<LayoutResult> {
    const nesting: ActionFlowNesting = options?.nesting ?? 'flat';
    const projection = nesting === 'nested'
        ? collectNestedActionFlowActions(
            model, options?.viewpointFilter, options?.expandedActionIds, options?.focusActionId)
        : {
            actions: collectActionFlowActions(
                model, options?.viewpointFilter, options?.expandedActionIds, options?.focusActionId),
            parentOf: new Map<string, string>(),
            childrenOf: new Map<string, string[]>(),
        };
    const actions = projection.actions;
    if (actions.length === 0) return { nodes: [], edges: [] };

    const actionIds = new Set(actions.map(a => a.id));
    const allocations = allocationTargets(actions, model);
    const { laneOf, lanes } = assignLanes(actions, model, options?.laneGrouping, options?.displayLevel);
    // A selected display level can legitimately roll every responsibility up
    // to one common system. Keep that single lane visible instead of dropping
    // the contextual background when the level changes.
    // Nested frames own their children's coordinates; swimlane banding rewrites
    // absolute positions, so the two cannot describe the same canvas. Nesting
    // wins — it is the mode the user asked for — and the lane colours survive
    // on the action cards.
    const swimlanes = nesting !== 'nested' && (options?.swimlanes ?? true)
        // One lane of steps that nobody performs says nothing about who does what.
        && lanes.some(lane => lane.id !== UNALLOCATED_LANE);

    // ── Pseudo start/done nodes (builder convention: <parent>__start/__done) ──
    const rawSuccRels = relationshipsOfType(model, 'succession');
    const rawFlowRels = relationshipsOfType(model, 'flow');
    // Flat mode splices an expanded composite out of the flow, so edges that
    // addressed it must move to its first/last step. Nested mode keeps the
    // composite as a frame, and edges stay attached to the frame itself.
    const expandedBoundaries = new Map<string, { first: string; last: string }>();
    for (const compositeId of nesting === 'nested' ? [] : options?.expandedActionIds ?? []) {
        const children = Object.values(model.elements).filter(el => el.parentAction === compositeId);
        if (children.length === 0) continue;
        const first = rawSuccRels.find(rel => rel.sourceId === `${compositeId}__start`)?.targetId
            ?? children[0].id;
        const last = rawSuccRels.find(rel => rel.targetId === `${compositeId}__done`)?.sourceId
            ?? children[children.length - 1].id;
        expandedBoundaries.set(compositeId, { first, last });
    }
    const projectRelationships = (rels: MemoRelationship[]) => rels.map(rel => ({
        ...rel,
        sourceId: expandedBoundaries.get(rel.sourceId)?.last ?? rel.sourceId,
        targetId: expandedBoundaries.get(rel.targetId)?.first ?? rel.targetId,
    }));
    const succRels = projectRelationships(rawSuccRels);
    const flowRels = projectRelationships(rawFlowRels);
    const pseudoIds = new Set<string>();
    for (const rel of succRels) {
        const startOwner = rel.sourceId.endsWith('__start') ? rel.sourceId.slice(0, -'__start'.length) : undefined;
        const doneOwner = rel.targetId.endsWith('__done') ? rel.targetId.slice(0, -'__done'.length) : undefined;
        if (startOwner && !expandedBoundaries.has(startOwner) && actionIds.has(rel.targetId)) pseudoIds.add(rel.sourceId);
        if (doneOwner && !expandedBoundaries.has(doneOwner) && actionIds.has(rel.sourceId)) pseudoIds.add(rel.targetId);
    }

    const graphIds = new Set([...actionIds, ...pseudoIds]);
    const visibleFlows = flowRels.filter(r =>
        graphIds.has(r.sourceId) && graphIds.has(r.targetId)
        && (!options?.visibleFlowKinds || options.visibleFlowKinds.has(classifyFlow(r))),
    );
    const visibleFlowPairs = new Set(visibleFlows.map(r => `${r.sourceId}\u0000${r.targetId}`));
    // When an object flow and succession connect the same actions, render the
    // object flow once. Two parallel arrows communicate no extra information
    // and were being read as contradictory behavior.
    const visibleSuccs = succRels.filter(r =>
        graphIds.has(r.sourceId) && graphIds.has(r.targetId)
        && (!options?.visibleFlowKinds || options.visibleFlowKinds.has('control'))
        && !visibleFlowPairs.has(`${r.sourceId}\u0000${r.targetId}`)
    );
    const feedbackSuccessionIds = findFeedbackSuccessionIds(visibleSuccs, graphIds);
    const layoutSuccs = visibleSuccs.filter(rel => !feedbackSuccessionIds.has(rel.id));

    // ── ELK layered left-to-right layout ──
    const definitions = definitionIndex(model.elements);
    const portsByAction = new Map(actions.map(el => [el.id, actionPortNames(el, model, definitions)]));
    // Simple single-lane previews can use shorter connectors and wrap titles.
    // Keep the authored geometry and normal clearance for branches and ports.
    const previewWidth = options?.previewWidth ?? 0;
    const compact = previewWidth > 0 && !Object.keys(options?.saved?.nodes ?? {}).length
        && visibleFlows.length === 0 && [...portsByAction.values()].every(p => !p.inPorts.length && !p.outPorts.length)
        && lanes.length <= 1 && actions.every(action => !isControlNode(action, model.registries));
    const layerGap = compact ? 36 : 80;
    const rowWidth = actions.length * (CARD_MIN_WIDTH + layerGap) + LANE_LABEL_WIDTH + PSEUDO_NODE_SIZE * 2;
    const direction = compact && previewWidth < rowWidth * 0.9
        ? 'vertical' : options?.direction ?? 'horizontal';
    const actionById = new Map(actions.map(el => [el.id, el]));

    // Nested mode: a composite becomes an ELK container. Its own start/done
    // pseudo nodes belong inside it, the way a UML activity frame carries its
    // initial and final nodes.
    const frameChildren = new Map<string, string[]>();
    const frameOfNode = new Map<string, string>();
    if (nesting === 'nested') {
        for (const [frameId, childIds] of projection.childrenOf) {
            frameChildren.set(frameId, childIds.filter(id => graphIds.has(id)));
        }
        for (const id of pseudoIds) {
            const owner = id.endsWith('__start')
                ? id.slice(0, -'__start'.length)
                : id.slice(0, -'__done'.length);
            if (!frameChildren.has(owner)) continue;
            frameChildren.get(owner)!.push(id);
        }
        for (const [frameId, childIds] of frameChildren) {
            for (const childId of childIds) frameOfNode.set(childId, frameId);
        }
    } else if (options?.expandedActionIds?.size) {
        for (const compositeId of options.expandedActionIds) {
            if (graphIds.has(compositeId)) continue;
            const directChildren: string[] = [];
            for (const el of Object.values(model.elements)) {
                if (el.parentAction !== compositeId) continue;
                if (graphIds.has(el.id)) directChildren.push(el.id);
                else if (options.expandedActionIds.has(el.id)) directChildren.push(el.id);
            }
            if (directChildren.length > 0) frameChildren.set(compositeId, directChildren);
        }
        for (const [frameId, childIds] of frameChildren) {
            for (const childId of childIds) frameOfNode.set(childId, frameId);
        }
    }

    interface ElkEdge { id: string; sources: string[]; targets: string[] }
    interface ElkActionNode {
        id: string;
        width?: number; height?: number; x?: number; y?: number;
        children?: ElkActionNode[];
        edges?: ElkEdge[];
        layoutOptions?: Record<string, string>;
    }

    // One shared card dimension for the whole diagram, so steps line up on the
    // axis the flow is read along.
    // Variants that refine a step show as rows on its card, so the card reserves them.
    const refined = variantOverlay(model, actions.map(action => action.id));
    // One variant is nothing to compare, so its name would only repeat on every step.
    const overlay = refined.variants.length > 1 ? refined : { variants: [], rows: new Map() as typeof refined.rows };
    const variantRowCount = new Map([...overlay.rows].map(([id, rows]) => [id, rows.length] as const));
    const composites = new Set(Object.values(model.elements).flatMap(element => element.parentAction ? [element.parentAction] : []));
    const buttonsOf = (id: string) => Number(Boolean(options?.childViewIds?.has(id) && options.onNavigateToView))
        + Number(Boolean(options?.onDrillInAction && (composites.has(id) || options.canDrillIn?.(id))))
        + Number(Boolean(options?.onToggleAction && composites.has(id)));
    const performersOf = (id: string) => [...new Set((allocations.get(id) ?? [])
        .map(target => displayNameAtLevel(target, model, options?.displayLevel)))].join(', ') || undefined;
    const cardExtent = compact && direction === 'horizontal' ? CARD_MIN_WIDTH
        : uniformCardExtent(actions, portsByAction, direction, model.registries, variantRowCount, buttonsOf, performersOf);
    const leafBox = (id: string) => {
        const el = actionById.get(id);
        return el
            ? nodeSize(el, portsByAction.get(id)!, direction, model.registries, cardExtent, variantRowCount.get(id), buttonsOf(id), performersOf(id))
            : { width: PSEUDO_NODE_SIZE, height: PSEUDO_NODE_SIZE };
    };
    const allElkEdges: ElkEdge[] = [...visibleFlows, ...layoutSuccs].map((rel, i) => ({
        id: `afe-${i}`,
        sources: [rel.sourceId],
        targets: [rel.targetId],
    }));
    const containerEdges = new Map<string, ElkEdge[]>();
    const rootEdges: ElkEdge[] = [];
    if (frameChildren.size > 0 && nesting !== 'nested') {
        for (const edge of allElkEdges) {
            const sc = frameOfNode.get(edge.sources[0]);
            const tc = frameOfNode.get(edge.targets[0]);
            if (sc && sc === tc) {
                if (!containerEdges.has(sc)) containerEdges.set(sc, []);
                containerEdges.get(sc)!.push(edge);
            } else {
                rootEdges.push({
                    ...edge,
                    sources: [sc ?? edge.sources[0]],
                    targets: [tc ?? edge.targets[0]],
                });
            }
        }
    } else {
        rootEdges.push(...allElkEdges);
    }

    // A view that saved every box it draws, in the frame it draws it in, is drawn as saved: nothing is laid out.
    // Flat mode draws every box on the board; nested mode inside its frame.
    const drawnIds = [...new Set([
        ...pseudoIds, ...actions.map(el => el.id), ...frameChildren.keys(), ...[...frameChildren.values()].flat(),
    ])];
    const asSaved = savedBoxes(drawnIds.map(id => ({ id, parent: nesting === 'nested' ? frameOfNode.get(id) : undefined })),
        options?.saved?.nodes);

    // Pass 1: layout each flat-mode container's children to determine its size.
    const containerSizes = new Map<string, { width: number; height: number }>();
    const containerLayouts = new Map<string, ElkActionNode>();
    if (!asSaved && frameChildren.size > 0 && nesting !== 'nested') {
        const PAD_TOP = GROUP_HEADER + GROUP_PADDING;
        const PAD_SIDE = GROUP_PADDING;
        const PAD_BOTTOM = GROUP_PADDING;
        for (const [containerId, childIds] of frameChildren) {
            const innerGraph: ElkActionNode = {
                id: containerId,
                layoutOptions: {
                    'elk.algorithm': 'layered',
                    'elk.direction': direction === 'vertical' ? 'DOWN' : 'RIGHT',
                    'elk.padding': `[top=${PAD_TOP},left=${PAD_SIDE},bottom=${PAD_BOTTOM},right=${PAD_SIDE}]`,
                    'elk.spacing.nodeNode': '36',
                    'elk.layered.spacing.nodeNodeBetweenLayers': '68',
                    'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
                },
                children: childIds.map(id => ({ id, ...leafBox(id) })),
                edges: containerEdges.get(containerId),
            };
            const result = await elk.layout(innerGraph, { providerId: options?.layoutProviderId }) as ElkActionNode;
            containerSizes.set(containerId, {
                width: result.width ?? 400,
                height: result.height ?? 200,
            });
            containerLayouts.set(containerId, result);
        }
    }

    const buildElkActionNode = (id: string): ElkActionNode => {
        const sz = containerSizes.get(id);
        if (sz) return { id, ...sz };
        const childIds = frameChildren.get(id) ?? [];
        if (childIds.length === 0) return { id, ...leafBox(id) };
        return {
            id,
            layoutOptions: {
                'elk.algorithm': 'layered',
                'elk.direction': direction === 'vertical' ? 'DOWN' : 'RIGHT',
                'elk.padding': '[top=44,left=24,bottom=24,right=24]',
                'elk.spacing.nodeNode': '36',
                'elk.layered.spacing.nodeNodeBetweenLayers': '68',
                'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
            },
            children: childIds.map(buildElkActionNode),
        };
    };
    // In nested mode an opened composite is both an action and a frame.
    const topLevelIds = [...new Set([
        ...pseudoIds,
        ...actions.map(el => el.id),
        ...frameChildren.keys(),
    ])].filter(id => !frameOfNode.has(id));

    const elkGraph: ElkActionNode = {
        id: 'root',
        layoutOptions: {
            'elk.algorithm': 'layered',
            'elk.direction': direction === 'vertical' ? 'DOWN' : 'RIGHT',
            'elk.spacing.nodeNode': '40',
            'elk.layered.spacing.nodeNodeBetweenLayers': String(layerGap),
            'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
            'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
            'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
            'elk.separateConnectedComponents': 'true',
            'elk.spacing.componentComponent': '56',
            ...(nesting === 'nested' && frameChildren.size > 0 ? { 'elk.hierarchyHandling': 'INCLUDE_CHILDREN' } : {}),
        },
        children: topLevelIds.map(buildElkActionNode),
        edges: rootEdges,
    };

    const layouted = asSaved ? undefined : await elk.layout(elkGraph, { providerId: options?.layoutProviderId }) as ElkActionNode;
    // Positions stay in each node's own frame of reference: top-level nodes are
    // absolute, nested ones are parent-relative — which is exactly what
    // ReactFlow's `parentId` expects.
    const positions = new Map<string, { x: number; y: number; width: number; height: number }>();
    const collectPositions = (node: ElkActionNode) => {
        positions.set(node.id, {
            x: node.x ?? 0, y: node.y ?? 0,
            width: node.width ?? 140, height: node.height ?? 56,
        });
        for (const child of node.children ?? []) collectPositions(child);
    };
    if (asSaved) {
        for (const [id, box] of asSaved) positions.set(id, box);
        if (nesting !== 'nested') frameOfNode.clear();
    } else for (const child of layouted?.children ?? []) collectPositions(child);

    if (nesting !== 'nested' && containerLayouts.size > 0) {
        for (const [containerId, innerResult] of containerLayouts) {
            const cp = positions.get(containerId);
            if (!cp) continue;
            for (const child of innerResult.children ?? []) {
                positions.set(child.id, {
                    x: cp.x + (child.x ?? 0),
                    y: cp.y + (child.y ?? 0),
                    width: child.width ?? 140,
                    height: child.height ?? 56,
                });
            }
        }
        frameOfNode.clear();
    }

    // ── Swimlane banding: rows for horizontal flow, columns for vertical flow ──
    const laneNodes: Node[] = [];
    const verticalLaneBounds = new Map<string, { left: number; width: number }>();
    // In a top-to-bottom activity, initial/final markers belong to the same
    // swimlane space as the actions they bound. Reserve real lane space for
    // them before constructing the column frames; otherwise the later marker
    // alignment pass places them above/below a frame that was sized only from
    // action cards.
    const hasStartMarker = [...pseudoIds].some(id => id.endsWith('__start'));
    const hasDoneMarker = [...pseudoIds].some(id => id.endsWith('__done'));
    const verticalStartRoom = hasStartMarker ? PSEUDO_NODE_SIZE + 24 : 0;
    const verticalDoneRoom = hasDoneMarker ? PSEUDO_NODE_SIZE + 24 : 0;
    if (swimlanes && direction === 'horizontal') {
        // Order lanes by their actions' mean ELK y so banding follows the layout
        const laneY = new Map<string, number[]>();
        for (const el of actions) {
            if (isControlNode(el, model.registries)) continue;
            const p = positions.get(el.id)!;
            const laneId = laneOf.get(el.id)!;
            if (!laneY.has(laneId)) laneY.set(laneId, []);
            laneY.get(laneId)!.push(p.y);
        }
        const orderedLanes = [...lanes].sort((a, b) => {
            const mean = (ys: number[]) => ys.reduce((s, y) => s + y, 0) / ys.length;
            const groupY = (lane: LaneInfo) => mean(lanes.filter(other => lane.group && other.group?.id === lane.group.id).flatMap(other => laneY.get(other.id) ?? []).concat(lane.group ? [] : (laneY.get(lane.id) ?? [0])));
            return groupY(a) - groupY(b) || mean(laneY.get(a.id) ?? [0]) - mean(laneY.get(b.id) ?? [0]);
        });

        let minX = Infinity;
        let maxX = -Infinity;
        for (const el of actions) {
            const p = positions.get(el.id)!;
            minX = Math.min(minX, p.x);
            maxX = Math.max(maxX, p.x + p.width);
        }

        let bandTop = 0;
        for (const lane of orderedLanes) {
            const members = actions.filter(el => laneOf.get(el.id) === lane.id);
            // Preserve ELK's branch separation inside the lane. Flattening all
            // members onto one centerline made fork edges cross intervening
            // actions and visually attach to the wrong step.
            members.sort((a, b) => positions.get(a.id)!.x - positions.get(b.id)!.x
                || positions.get(a.id)!.y - positions.get(b.id)!.y);
            const originalTop = Math.min(...members.map(el => positions.get(el.id)!.y));
            let bandHeight = 0;
            const usedRanges: { x0: number; x1: number; bottom: number }[] = [];
            for (const el of members) {
                const p = positions.get(el.id)!;
                let y = bandTop + LANE_PADDING + (p.y - originalTop);
                for (const r of usedRanges) {
                    if (p.x < r.x1 && p.x + p.width > r.x0) y = Math.max(y, r.bottom + 16);
                }
                positions.set(el.id, { ...p, y });
                usedRanges.push({ x0: p.x, x1: p.x + p.width, bottom: y + p.height });
                bandHeight = Math.max(bandHeight, y + p.height - bandTop);
            }
            bandHeight += LANE_PADDING;
            laneNodes.push({
                id: `__lane_${lane.id}`,
                type: 'actionFlowLane',
                position: { x: minX - LANE_LABEL_WIDTH, y: bandTop },
                data: {
                    label: lane.label, color: lane.color, orientation: 'row',
                    inspectElementId: lane.inspectElementId, memberIds: members.map(member => member.id), isFrame: true,
                },
                style: {
                    width: (maxX - minX) + LANE_LABEL_WIDTH + LANE_PADDING,
                    height: bandHeight,
                },
                draggable: false,
                selectable: false,
                zIndex: -1,
            });
            laneNodes.push(laneLabelNode(lane, 'row',
                { x: minX - LANE_LABEL_WIDTH, y: bandTop },
                { width: (maxX - minX) + LANE_LABEL_WIDTH + LANE_PADDING, height: bandHeight }));
            bandTop += bandHeight + LANE_GAP;
        }

    } else if (swimlanes) {
        // Keep the temporal order that ELK established top-to-bottom, while
        // making each allocation a proper vertical lane column.
        let minY = Infinity;
        let maxY = -Infinity;
        for (const el of actions) {
            const p = positions.get(el.id)!;
            minY = Math.min(minY, p.y);
            maxY = Math.max(maxY, p.y + p.height);
        }

        let columnLeft = 0;
        // Groups inside one group stand side by side.
        const groupOrder = [...new Set(lanes.map(lane => lane.group?.id ?? lane.id))];
        const columns = [...lanes].sort((a, b) => groupOrder.indexOf(a.group?.id ?? a.id) - groupOrder.indexOf(b.group?.id ?? b.id));
        for (const lane of columns) {
            const members = actions
                .filter(el => laneOf.get(el.id) === lane.id)
                .sort((a, b) => positions.get(a.id)!.y - positions.get(b.id)!.y
                    || positions.get(a.id)!.x - positions.get(b.id)!.x);
            // Steps of one lane that happen at the same height stand side by side, so none covers another.
            const rows: { bottom: number; slots: { width: number; bottom: number }[] }[] = [];
            const slotOf = new Map<string, { row: number; slot: number }>();
            for (const el of members) {
                const p = positions.get(el.id)!;
                if (!rows.length || p.y >= rows[rows.length - 1].bottom) rows.push({ bottom: 0, slots: [] });
                const row = rows[rows.length - 1];
                let slot = row.slots.findIndex(taken => taken.bottom <= p.y);
                if (slot < 0) slot = row.slots.push({ width: 0, bottom: 0 }) - 1;
                row.slots[slot] = { width: Math.max(row.slots[slot].width, p.width), bottom: p.y + p.height };
                row.bottom = Math.max(row.bottom, p.y + p.height);
                slotOf.set(el.id, { row: rows.length - 1, slot });
            }
            const widthOf = (slots: { width: number }[]) => slots.reduce((sum, slot) => sum + slot.width, 0) + LANE_GAP * (slots.length - 1);
            const columnWidth = Math.max(...rows.map(row => widthOf(row.slots))) + LANE_PADDING * 2;
            verticalLaneBounds.set(lane.id, { left: columnLeft, width: columnWidth });
            for (const el of members) {
                const p = positions.get(el.id)!;
                const { row, slot } = slotOf.get(el.id)!;
                const { slots } = rows[row];
                const slotLeft = slot > 0 ? widthOf(slots.slice(0, slot)) + LANE_GAP : 0;
                positions.set(el.id, {
                    ...p,
                    x: columnLeft + (columnWidth - widthOf(slots)) / 2 + slotLeft + (slots[slot].width - p.width) / 2,
                });
            }
            laneNodes.push({
                id: `__lane_${lane.id}`,
                type: 'actionFlowLane',
                position: { x: columnLeft, y: minY - LANE_LABEL_HEIGHT - verticalStartRoom },
                data: {
                    label: lane.label, color: lane.color, orientation: 'column',
                    inspectElementId: lane.inspectElementId, memberIds: members.map(member => member.id), isFrame: true,
                    flowRoom: { before: verticalStartRoom, after: verticalDoneRoom } satisfies LaneFlowRoom,
                },
                style: {
                    width: columnWidth,
                    height: (maxY - minY) + LANE_LABEL_HEIGHT + LANE_PADDING
                        + verticalStartRoom + verticalDoneRoom,
                },
                draggable: false,
                selectable: false,
                zIndex: -1,
            });
            laneNodes.push(laneLabelNode(lane, 'column',
                { x: columnLeft, y: minY - LANE_LABEL_HEIGHT - verticalStartRoom },
                {
                    width: columnWidth,
                    height: (maxY - minY) + LANE_LABEL_HEIGHT + LANE_PADDING
                        + verticalStartRoom + verticalDoneRoom,
                }));
            columnLeft += columnWidth + LANE_GAP;
        }

    }

    // ── Center fork/join bars on the cross-axis mean of their neighbors ──
    // Banding fixes each action's lane position; a control bar then slides to
    // the midpoint of the steps it splits/merges so it straddles those lanes.
    // Nested frames put their contents in parent-relative coordinates, so the
    // cross-axis arithmetic below would compare points from different frames.
    // ELK's hierarchical pass has already placed them; leave them alone.
    const controlNodes = nesting === 'nested' ? [] : actions.filter(action => {
        const type = activityNodeType(action, model.registries);
        return type === 'decision' || type === 'merge' || type === 'fork' || type === 'join';
    });
    if (controlNodes.length > 0) {
        for (const ctrl of controlNodes) {
            const p = positions.get(ctrl.id)!;
            const controlType = activityNodeType(ctrl, model.registries);
            const centers: number[] = [];
            for (const rel of [...visibleSuccs, ...visibleFlows]) {
                // A decision/fork belongs on its incoming trunk; its branches
                // fan out afterward. A merge/join belongs on its outgoing
                // trunk; alternatives/concurrent paths converge before it.
                // Averaging both sides pulled a decision halfway toward its
                // side branch and made a vertical flow diagonal.
                const other = controlType === 'decision' || controlType === 'fork'
                    ? (rel.targetId === ctrl.id ? rel.sourceId : undefined)
                    : (rel.sourceId === ctrl.id ? rel.targetId : undefined);
                if (other === undefined) continue;
                const op = positions.get(other);
                if (!op) continue;
                centers.push(direction === 'vertical' ? op.x + op.width / 2 : op.y + op.height / 2);
            }
            if (centers.length === 0) continue;
            const mean = centers.reduce((s, v) => s + v, 0) / centers.length;
            positions.set(ctrl.id, direction === 'vertical'
                ? { ...p, x: mean - p.width / 2 }
                : { ...p, y: mean - p.height / 2 });
        }
    }

    // A control/final node does not define a lane, but when every reachable
    // action around it belongs to one lane, the symbol belongs inside that
    // lane too. ELK can place a short terminal branch beyond a column's right
    // edge because the lane width is derived from action cards only; clamp the
    // symbol into the resolved lane without changing its vertical rank.
    if (direction === 'vertical' && swimlanes && verticalLaneBounds.size > 0) {
        const relationships = [...visibleSuccs, ...visibleFlows];
        const actionMap = new Map(actions.map(action => [action.id, action]));
        for (const control of actions.filter(action => isControlNode(action, model.registries))) {
            const laneIds = new Set<string>();
            const pending = [control.id];
            const visited = new Set<string>();
            while (pending.length > 0 && laneIds.size <= 1) {
                const current = pending.pop()!;
                if (visited.has(current)) continue;
                visited.add(current);
                for (const relationship of relationships) {
                    const other = relationship.sourceId === current ? relationship.targetId
                        : relationship.targetId === current ? relationship.sourceId : undefined;
                    if (!other || visited.has(other)) continue;
                    const neighbor = actionMap.get(other);
                    if (!neighbor) continue;
                    if (isControlNode(neighbor, model.registries)) pending.push(other);
                    else {
                        const laneId = laneOf.get(other);
                        if (laneId) laneIds.add(laneId);
                    }
                }
            }
            if (laneIds.size !== 1) continue;
            const bounds = verticalLaneBounds.get([...laneIds][0]);
            const p = positions.get(control.id);
            if (!bounds || !p) continue;
            const inset = 12;
            const minX = bounds.left + inset;
            const maxX = bounds.left + bounds.width - p.width - inset;
            positions.set(control.id, { ...p, x: Math.max(minX, Math.min(p.x, maxX)) });
        }
    }

    // Align each start/done marker to the action or control node it actually
    // connects to. In vertical mode the lane frame has reserved space for the
    // markers, so they stay inside that frame instead of floating beyond it.
    for (const id of nesting === 'nested' ? [] : pseudoIds) {
        const p = positions.get(id);
        if (!p) continue;
        const centers: number[] = [];
        for (const rel of visibleSuccs) {
            const other = rel.sourceId === id ? rel.targetId
                : rel.targetId === id ? rel.sourceId : undefined;
            if (!other) continue;
            const op = positions.get(other);
            if (op) centers.push(direction === 'vertical' ? op.x + op.width / 2 : op.y + op.height / 2);
        }
        if (centers.length === 0) continue;
        const mean = centers.reduce((sum, center) => sum + center, 0) / centers.length;
        const actionRects = actions
            .filter(action => !isControlNode(action, model.registries))
            .map(action => positions.get(action.id))
            .filter((rect): rect is NonNullable<typeof rect> => Boolean(rect));
        const isStart = id.endsWith('__start');
        if (direction === 'vertical') {
            const minY = Math.min(...actionRects.map(rect => rect.y));
            const maxY = Math.max(...actionRects.map(rect => rect.y + rect.height));
            positions.set(id, {
                ...p,
                x: mean - p.width / 2,
                y: isStart ? minY - p.height - 16 : maxY + 16,
            });
        } else {
            const minX = Math.min(...actionRects.map(rect => rect.x));
            const maxX = Math.max(...actionRects.map(rect => rect.x + rect.width));
            positions.set(id, {
                ...p,
                x: isStart ? minX - p.width - 24 : maxX + 24,
                y: mean - p.height / 2,
            });
        }
    }

    // Reading down, a decision reserved the width of the name under it. The node is the diamond, in the middle of that.
    if (direction === 'vertical') for (const action of actions) {
        const type = activityNodeType(action, model.registries), p = positions.get(action.id);
        if (p && p.width > DIAMOND_SIZE && (type === 'decision' || type === 'merge')) positions.set(action.id, { ...p, x: p.x + (p.width - DIAMOND_SIZE) / 2, width: DIAMOND_SIZE });
    }

    // ── Retained boundaries for flat-mode expanded composites ──
    // Derived from the steps' final positions rather than laid out by ELK: a
    // swimlane pass rewrites absolute positions, so a real container and a lane
    // band cannot describe the same canvas. A boundary measured after banding
    // composes with either. It is drawn behind the steps and is not selectable,
    // so it reads as context while its header keeps the collapse control.
    const groupNodes: Node[] = [];
    if (nesting !== 'nested') {
        const groups = flatExpandedGroups(
            model, options?.viewpointFilter, options?.expandedActionIds, options?.focusActionId);
        for (const [compositeId, memberIds] of groups) {
            const composite = model.elements[compositeId];
            const boxes = memberIds
                .map(id => positions.get(id))
                .filter((box): box is NonNullable<typeof box> => Boolean(box));
            if (!composite || boxes.length === 0) continue;
            const minX = Math.min(...boxes.map(b => b.x));
            const minY = Math.min(...boxes.map(b => b.y));
            const maxX = Math.max(...boxes.map(b => b.x + b.width));
            const maxY = Math.max(...boxes.map(b => b.y + b.height));
            const data: ActionFlowNodeData = {
                element: composite,
                label: composite.name,
                nodeType: 'action',
                layerColor: elementColors.elementColor(composite, model),
                inPorts: [], outPorts: [],
                hasChildren: true,
                isExpanded: true,
                isFrame: true,
                onToggleExpand: options?.onToggleAction
                    ? () => options.onToggleAction!(compositeId)
                    : undefined,
                onDrillIn: options?.onDrillInAction
                    ? () => options.onDrillInAction!(compositeId)
                    : undefined,
                onNavigateToView: options?.childViewIds?.has(compositeId) && options?.onNavigateToView
                    ? () => options.onNavigateToView!(options.childViewIds!.get(compositeId)!)
                    : undefined,
                flowDirection: direction,
            };
            groupNodes.push({
                id: `__group_${compositeId}`,
                type: 'actionFlowNode',
                position: { x: minX - GROUP_PADDING, y: minY - GROUP_HEADER },
                style: {
                    width: (maxX - minX) + GROUP_PADDING * 2,
                    height: (maxY - minY) + GROUP_HEADER + GROUP_PADDING,
                },
                draggable: false,
                selectable: false,
                data: data as unknown as Record<string, unknown>,
            });
        }
    }

    if (swimlanes && (options?.laneStyle === 'boxes' || options?.laneGrouping === 'allocation-stage')) {
        const rects = new Map<string, ReturnType<typeof laneBoxRect>>();
        for (const lane of laneNodes) {
            const data = lane.data as { memberIds?: string[]; orientation?: 'row' | 'column' } | undefined;
            if (!data?.memberIds) continue;
            const rect = laneBoxRect(data.memberIds.map(id => positions.get(id)!).filter(Boolean), data.orientation ?? 'row');
            rects.set(lane.id, rect);
            lane.position = rect.position;
            lane.style = { ...lane.style, width: rect.width, height: rect.height };
            lane.data = { ...lane.data, boxes: true };
        }
        for (const label of laneNodes) {
            const rect = rects.get(label.id.replace('__lane_label_', '__lane_'));
            if (!rect || !label.id.startsWith('__lane_label_')) continue;
            label.position = rect.position;
            label.style = { ...label.style, width: rect.width, height: rect.height };
        }
        for (const group of new Map(lanes.flatMap(lane => (lane.group ? [[lane.group.id, lane] as const] : []))).values()) {
            const inner = lanes.filter(lane => lane.group?.id === group.group!.id);
            const memberIds = laneNodes.filter(node => inner.some(lane => node.id === `__lane_${lane.id}`)).flatMap(node => (node.data as { memberIds: string[] }).memberIds);
            const orientation = direction === 'vertical' ? 'column' : 'row';
            const rect = laneBoxRect(memberIds.map(id => positions.get(id)!), orientation, LANE_OUTER_MARGIN);
            const info: LaneInfo = { id: `outer_${group.group!.id}`, label: group.group!.label, color: group.color };
            laneNodes.push({
                id: `__lane_${info.id}`, type: 'actionFlowLane', position: rect.position,
                data: { label: info.label, color: info.color, orientation, inspectElementId: group.inspectElementId, memberIds, isFrame: true, boxes: true, outer: true },
                style: { width: rect.width, height: rect.height }, draggable: false, selectable: false, zIndex: -2,
            });
            laneNodes.push(laneLabelNode(info, orientation, rect.position, { width: rect.width, height: rect.height }));
        }
    }

    // ── ReactFlow nodes ──
    // Lanes, then retained boundaries, then the steps themselves: nodes at equal
    // z paint in array order, so this is what puts a step above its boundary and
    // a boundary above its lane band.
    const nodes: Node[] = [...laneNodes, ...groupNodes];
    /** ReactFlow parenting for a node drawn inside a composite frame. */
    const parenting = (id: string) => {
        const frameId = frameOfNode.get(id);
        return frameId ? { parentId: frameId, extent: 'parent' as const } : {};
    };
    for (const id of pseudoIds) {
        const p = positions.get(id)!;
        const isStart = id.endsWith('__start');
        const data: ActionFlowNodeData = {
            label: isStart ? 'Start' : 'Done',
            nodeType: isStart ? 'start' : 'done',
            layerColor: '#374151',
            inPorts: [], outPorts: [],
            flowDirection: direction,
        };
        nodes.push({
            id, type: 'actionFlowNode',
            position: { x: p.x, y: p.y },
            // A start/done marker is a 28px circle and ELK laid it out as one.
            // Left unstated, the scene projection falls back to a generic
            // 130×52 block box, so the marker reserved space overlapping the
            // first action — and the succession then left the far side of that
            // phantom box and doubled back to reach a card that was already
            // behind it.
            style: { width: PSEUDO_NODE_SIZE, height: PSEUDO_NODE_SIZE },
            ...parenting(id),
            data: data as unknown as Record<string, unknown>,
        });
    }
    for (const el of actions) {
        const p = positions.get(el.id)!;
        // Fork/join bars: no ports, no lane badge, drawn as a solid bar sized
        // by the ELK node box (thin across, long along the perpendicular axis).
        const activityType = activityNodeType(el, model.registries);
        if (isControlNode(el, model.registries)) {
            const controlData: ActionFlowNodeData = {
                element: el,
                label: el.name,
                nodeType: activityType!,
                layerColor: '#374151',
                inPorts: [], outPorts: [],
                flowDirection: direction,
            };
            nodes.push({
                id: el.id, type: 'actionFlowNode',
                position: { x: p.x, y: p.y },
                style: { width: p.width, height: p.height },
                ...parenting(el.id),
                data: controlData as unknown as Record<string, unknown>,
            });
            continue;
        }
        const ports = portsByAction.get(el.id)!;
        const laneId = laneOf.get(el.id)!;
        const isFrame = (frameChildren.get(el.id)?.length ?? 0) > 0;
        const data: ActionFlowNodeData = {
            element: el,
            label: el.name,
            nodeType: activityType ?? 'action',
            parameters: el.parameters,
            allocatedTo: performersOf(el.id),
            layerColor: elementColors.elementColor(el, model),
            inPorts: ports.inPorts,
            outPorts: ports.outPorts,
            hasChildren: Object.values(model.elements).some(child => child.parentAction === el.id),
            canDrill: options?.canDrillIn?.(el.id) ?? false,
            isExpanded: options?.expandedActionIds?.has(el.id) ?? false,
            isFrame,
            variantRows: overlay.rows.get(el.id)?.map(row => ({
                variantId: row.variantId,
                label: overlay.variants.find(v => v.id === row.variantId)?.label ?? row.variantId,
                color: variantColor(overlay.variants.findIndex(v => v.id === row.variantId)),
                duration: row.duration,
            })),
            onToggleExpand: options?.onToggleAction
                ? () => options.onToggleAction!(el.id)
                : undefined,
            onDrillIn: options?.onDrillInAction
                ? () => options.onDrillInAction!(el.id)
                : undefined,
            onNavigateToView: options?.childViewIds?.has(el.id) && options?.onNavigateToView
                ? () => options.onNavigateToView!(options.childViewIds!.get(el.id)!)
                : undefined,
            flowDirection: direction,
        };
        nodes.push({
            id: el.id, type: 'actionFlowNode',
            position: { x: p.x, y: p.y },
            // Drawn at the size the layout reserved. Letting the card size
            // itself from its own content instead made every alignment in this
            // template a lie: the box `nodeSize` reserved was taller than the
            // card that appeared in it, so a marker centred on the box sat off
            // the card's visible centre, and cards in one row ended up with
            // different heights for the same shape of content.
            style: { width: p.width, height: p.height },
            ...parenting(el.id),
            data: data as unknown as Record<string, unknown>,
        });
    }

    // ReactFlow resolves `parentId` against nodes it has already seen, so a
    // frame must be emitted before anything drawn inside it.
    if (frameOfNode.size > 0) {
        const byId = new Map(nodes.map(node => [node.id, node]));
        const ordered: Node[] = [];
        const placed = new Set<string>();
        const place = (node: Node) => {
            if (placed.has(node.id)) return;
            placed.add(node.id);
            const parent = node.parentId ? byId.get(node.parentId) : undefined;
            if (parent) place(parent);
            ordered.push(node);
        };
        for (const node of nodes) place(node);
        nodes.length = 0;
        nodes.push(...ordered);
    }

    // ── Edges: item flows (labeled, animated) + successions (control) ──
    // The orthogonal router needs the connection point expressed as an offset
    // within the node and the side the connector leaves/enters from. Handles
    // sit at the centre of their respective side.
    type Side = 'left' | 'right' | 'top' | 'bottom';
    const outSide: Side = direction === 'vertical' ? 'bottom' : 'right';
    const inSide: Side = direction === 'vertical' ? 'top' : 'left';
    const edgeAnchor = (nodeId: string, side: Side) => {
        const p = positions.get(nodeId);
        if (!p) return undefined;
        const type = model.elements[nodeId] && activityNodeType(model.elements[nodeId], model.registries);
        const middle = direction === 'vertical' && (type === 'decision' || type === 'merge') ? DIAMOND_SIZE / 2 : p.height / 2;
        switch (side) {
            case 'left': return { x: 0, y: middle };
            case 'right': return { x: p.width, y: middle };
            case 'top': return { x: p.width / 2, y: 0 };
            case 'bottom': return { x: p.width / 2, y: p.height };
        }
    };
    const edges: Edge[] = [];
    const elementOf = (id: string) => model.elements[id];
    const itemLabel = (rel: MemoRelationship): string | undefined => {
        const item = carriedItem(rel, elementOf);
        if (!item) return undefined;
        return Object.values(model.elements)
            .find(e => e.isDefinition && (e.shortName ?? e.id.slice(e.id.lastIndexOf(':') + 1)) === item)?.name ?? item;
    };
    const span = (id: string, along: boolean) => {
        const p = positions.get(id);
        return p ? (direction === 'vertical') === along ? [p.y, p.y + p.height] : [p.x, p.x + p.width] : [0, 0];
    };
    // A step back leaves and returns on one side, so its line runs neither through the steps between nor along the line
    // that enters the step it leaves. The side is the target's near one when the target is in a later lane.
    const [beforeSide, afterSide]: Side[] = direction === 'vertical' ? ['left', 'right'] : ['top', 'bottom'];
    const backSides = ({ sourceId, targetId }: MemoRelationship): [Side, Side] => {
        const side = span(targetId, false)[0] >= span(sourceId, false)[1] ? beforeSide : afterSide;
        return [side, side];
    };
    /** Another step stands in line with this one, between the two ends. */
    const stepBetween = (inLineWith: string, sourceId: string, targetId: string) => {
        const [start, end] = [span(sourceId, true)[1], span(targetId, true)[0]];
        const [low, high] = span(inLineWith, false);
        const middle = (low + high) / 2;
        return actions.some(({ id }) => {
            if (id === sourceId || id === targetId || !positions.has(id) || frameChildren.get(id)?.length) return false;
            const [from, to] = span(id, true);
            const [left, right] = span(id, false);
            return from >= start && to <= end && left < middle && middle < right;
        });
    };
    /** A step forward runs on the side the two ends face where another step stands in its way. */
    const forwardSides = ({ sourceId, targetId }: MemoRelationship): [Side, Side] => {
        const targetBefore = span(targetId, false)[1] <= span(sourceId, false)[0];
        const targetAfter = span(targetId, false)[0] >= span(sourceId, false)[1];
        return [
            stepBetween(sourceId, sourceId, targetId) ? (targetBefore ? beforeSide : afterSide) : outSide,
            stepBetween(targetId, sourceId, targetId) ? (targetAfter ? beforeSide : afterSide) : inSide,
        ];
    };
    const drawConnectors = options?.showConnectors !== false;
    for (const rel of drawConnectors ? visibleFlows : []) {
        const [from, to] = forwardSides(rel);
        const flowKind = classifyFlow(rel);
        const flowColor = FLOW_COLORS[flowKind];
        // Dashed for a flow declared as information of some kind; undeclared stays solid.
        const isSignalOrInfo = flowKind === 'data' && declaredFlowKind(rel) !== undefined;
        edges.push({
            id: rel.id,
            source: rel.sourceId,
            target: rel.targetId,
            ...(rel.sourceEnd ? { sourceHandle: `out:${rel.sourceEnd}` } : {}),
            ...(rel.targetEnd ? { targetHandle: `in:${rel.targetEnd}` } : {}),
            label: options?.showFlowItems ? itemLabel(rel) : undefined,
            type: 'interconnectionEdge',
            animated: false,
            style: {
                stroke: flowColor,
                strokeWidth: EDGE.flowWidth,
                strokeDasharray: isSignalOrInfo ? '6 3' : undefined,
            },
            labelStyle: { fontSize: FONT.badge, fill: flowColor, fontWeight: 600 },
            labelBgStyle: EDGE.labelBgStyle,
            labelBgPadding: EDGE.labelBgPadding,
            labelBgBorderRadius: EDGE.labelBgRadius,
            markerEnd: {
                type: 'arrowclosed' as never,
                color: flowColor,
                width: EDGE.arrowSize,
                height: EDGE.arrowSize,
            },
            zIndex: 2,
            data: {
                flowCategory: flowKind,
                flowItem: rel.flowItem,
                sourceOffset: edgeAnchor(rel.sourceId, from),
                targetOffset: edgeAnchor(rel.targetId, to),
                sourceSide: from,
                targetSide: to,
            },
        });
    }
    for (const rel of drawConnectors ? visibleSuccs : []) {
        const [from, to] = feedbackSuccessionIds.has(rel.id) ? backSides(rel) : forwardSides(rel);
        edges.push({
            id: rel.id,
            source: rel.sourceId,
            target: rel.targetId,
            sourceHandle: CONTROL_OUT,
            targetHandle: CONTROL_IN,
            type: 'interconnectionEdge',
            animated: false,
            style: { stroke: FLOW_COLORS.control, strokeWidth: 1.5 },
            markerEnd: { type: 'arrowclosed' as never, color: FLOW_COLORS.control, width: 12, height: 12 },
            zIndex: 2,
            label: rel.sourceEnd?.startsWith('[') ? rel.sourceEnd : undefined,
            data: {
                flowCategory: 'control' satisfies ActionFlowKind,
                sourceOffset: edgeAnchor(rel.sourceId, from),
                targetOffset: edgeAnchor(rel.targetId, to),
                sourceSide: from,
                targetSide: to,
            },
        });
    }

    return { nodes, edges };
}
