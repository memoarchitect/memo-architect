// ─── System Context View Template ────────────────────────────────────────────
//
// The classic context diagram: one black-box system inside its scope boundary,
// flanked by the participants of InteractsInContext. The authored contextSide
// controls placement. The participant kind supplies a default when omitted.
//
// Boundary ports are deliberately excluded: they are internal interface detail
// that belongs to an IBD, and drawing them here turns the context of a system
// into a list of its plumbing.
// ─────────────────────────────────────────────────────────────────────────────

import type { NotationLayoutNode as Node, NotationLayoutEdge as Edge } from '../../diagram/notation-scene';
import type { MemoElement, MemoModelDTO, MemoRelationship } from '@engine/browser';
import {
    contextCategory, isHumanKind, isStakeholderKind, isEnvironmentKind,
    parseContextSide, straightSpokes, spokeLabelPoint, CONTEXT_CAPTION_WIDTH,
} from './layout-rules';
import {
    type LayoutResult, type RoutePoint,
} from '../layout';
import { isPortElement } from './interconnection-view';
import type { UseCaseEdgeStyle } from './use-case-view';
import { bendConnector } from './connector-bend';

import { kindColor } from '../../lib/element-colors';
import { usageDisplayName } from '../../lib/element-presentation';
import { contextRelationTypes } from '@engine/browser';

const isEnvironment = (element: MemoElement) => element.kind === 'UseContext'
    || /environment|context/i.test(element.name)
    || /environment/i.test(String(element.attributes['entityKind'] ?? ''));
const isSystemOfInterest = (element: MemoElement) =>
    /systemofinterest|system-of-interest/i.test(String(element.attributes['contextRole'] ?? ''))
    || String(element.attributes['isSystemOfInterest'] ?? '').toLowerCase() === 'true';

// ─── Geometry (px) ───────────────────────────────────────────────────────────

const EXTERNAL_H = 76;
const EXTERNAL_W = 230;
const COLUMN_GAP = 30;      // vertical gap between entities in one column
const ROW_GAP = 104;
const SYSTEM_W = 240;
const SYSTEM_H = 108;
const BOUNDARY_PAD_X = 92;
const BOUNDARY_PAD_Y = 74;
const MARGIN = 40;

type Side = 'left' | 'right' | 'top' | 'bottom';

const contextSide = (relationship: MemoRelationship): Side | undefined =>
    parseContextSide(relationship.attributes?.contextSide);

const contextLabel = (relationship: MemoRelationship): string =>
    relationship.attributes?.interactionLabel || (relationship.type.toLowerCase() === 'interactsincontext' ? '' : `«${relationship.type}»`);

export interface ContextViewOptions {
    viewpointFilter?: (element: MemoElement) => boolean;
    /** How a spoke is drawn: one straight segment (the default), or bent to run along the axes. */
    edgeStyle?: UseCaseEdgeStyle;
    /** Explicit grouping for the system workspace projection. */
    participantSides?: ReadonlyMap<string, Side>;
    /** Relationship kinds selected by the authored view. */
    relationshipTypes?: string[];
    /**
     * The view's authored `subjectElement`: what the view is about. It names the system of interest and
     * wins over every inference below. Matched on the element's id, short name or name.
     */
    subjectElement?: string;
}

/**
 * The system of interest of a context view, in order: the view's own `subjectElement`; the one element
 * flagged `isSystemOfInterest` (or, among several, the most connected, ties broken by id, never by the
 * order the elements arrived in); and with no flag at all the most connected element. A name that
 * happens to contain "system" decides nothing: an external `infusionPumpSystem` is not the hub.
 */
export function systemOfInterestOf(
    elements: MemoElement[],
    degree: (element: MemoElement) => number,
    subjectElement?: string,
): MemoElement {
    const named = subjectElement?.trim();
    if (named) {
        const authored = elements.find(element => element.id === named || element.shortName === named
            || element.name === named || element.id.endsWith(`::${named}`));
        if (authored) return authored;
    }
    const mostConnected = (candidates: MemoElement[]) =>
        [...candidates].sort((a, b) => degree(b) - degree(a) || a.id.localeCompare(b.id))[0];
    const flagged = elements.filter(isSystemOfInterest);
    return mostConnected(flagged.length > 0 ? flagged : elements);
}

/**
 * Build a system-context view: one black-box system inside its scope boundary,
 * with only relevant external entities and boundary-crossing interactions.
 */
export function computeContextViewLayout(
    model: MemoModelDTO,
    systemName?: string,
    options: ContextViewOptions = {},
): LayoutResult {
    const allElements = Object.values(model.elements)
        .filter(element => !options.viewpointFilter || options.viewpointFilter(element));
    const types = contextRelationTypes(model.registries?.relationships);
    const selected = options.relationshipTypes?.map(type => type.split('::').pop()!.toLowerCase());
    const relationships = model.relationships.filter(rel => {
        const type = rel.type.split('::').pop()!.toLowerCase();
        return types.has(type) && (!selected?.length || selected.includes('interactsincontext') || selected.includes(type));
    });
    const referenced = new Set(relationships.flatMap(rel => [rel.sourceId, rel.targetId]));
    const elements = allElements.filter(element => (referenced.has(element.id) || element.id === options.subjectElement) && !isPortElement(element));
    if (elements.length === 0) return { nodes: [], edges: [] };

    const degree = (element: MemoElement) => relationships.filter(rel => rel.targetId === element.id).length;
    const system = systemOfInterestOf(elements, degree, options.subjectElement);
    const shownIds = new Set(elements.map(element => element.id));
    const exchanges = relationships.filter(rel => rel.targetId === system.id && rel.sourceId !== system.id && shownIds.has(rel.sourceId));
    const participants = new Set(exchanges.map(rel => rel.sourceId));
    const external = elements.filter(element => participants.has(element.id));

    // Source and target describe roles, not the direction of an exchange.
    const sides = new Map<string, Side>();
    for (const element of external) {
        if (isHumanKind(element.kind, element.construct)) sides.set(element.id, 'left');
        else if (isStakeholderKind(element.kind)) sides.set(element.id, 'bottom');
        else if (isEnvironmentKind(element.kind, element.name, element.attributes?.entityKind)) sides.set(element.id, 'top');
        else sides.set(element.id, 'right');
    }
    for (const rel of exchanges) {
        const side = contextSide(rel);
        if (side) sides.set(rel.sourceId, side);
    }
    for (const [id, side] of options.participantSides ?? []) sides.set(id, side);
    // `ClinicianActor` is a person and `Actor` is not the only spelling
    // of one, so the column rank asks what the role IS rather than matching two
    // exact kind names.
    const rank = (element: MemoElement) =>
        isHumanKind(element.kind, element.construct) ? 0 : isEnvironment(element) ? 1 : 2;
    const column = (side: Side) => external
        .filter(element => sides.get(element.id) === side)
        .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
    const columns = {
        left: column('left'), right: column('right'), top: column('top'), bottom: column('bottom'),
    };

    // Wrap tall left/right columns into multiple sub-columns when a side has many
    // participants (> 8) so ~30 people/systems stay compact instead of one giant tower.
    const MAX_PER_COLUMN = 8;
    const SUB_COLUMN_GAP = 44;
    const subColCount = (items: MemoElement[]) => items.length === 0 ? 0 : Math.ceil(items.length / MAX_PER_COLUMN);
    const rowsPerCol = (items: MemoElement[]) => items.length === 0 ? 0 : Math.ceil(items.length / subColCount(items));
    const columnHeight = (items: MemoElement[]) => {
        const rows = rowsPerCol(items);
        return rows === 0 ? 0 : rows * EXTERNAL_H + (rows - 1) * COLUMN_GAP;
    };
    const columnWidth = (items: MemoElement[]) => {
        const cols = subColCount(items);
        return cols === 0 ? 0 : cols * EXTERNAL_W + (cols - 1) * SUB_COLUMN_GAP;
    };

    const rowWidth = (items: MemoElement[]) => items.length === 0
        ? 0
        : items.length * EXTERNAL_W + (items.length - 1) * COLUMN_GAP;
    const boundaryWidth = SYSTEM_W + BOUNDARY_PAD_X * 2;
    const boundaryHeight = SYSTEM_H + BOUNDARY_PAD_Y * 2;
    const sideGap = (side: 'left' | 'right') => exchanges.some(rel =>
        sides.get(rel.sourceId) === side && contextLabel(rel)) ? CONTEXT_CAPTION_WIDTH + 40 : ROW_GAP;
    const leftWidth = columnWidth(columns.left);
    const centreX = MARGIN + (leftWidth > 0 ? leftWidth + sideGap('left') : 0)
        + Math.max(boundaryWidth, rowWidth(columns.top), rowWidth(columns.bottom)) / 2;
    const centreY = MARGIN + (columns.top.length > 0 ? EXTERNAL_H + ROW_GAP : 0)
        + Math.max(boundaryHeight, columnHeight(columns.left), columnHeight(columns.right)) / 2;
    const boundaryX = centreX - boundaryWidth / 2;
    const boundaryY = centreY - boundaryHeight / 2;
    const rightX = boundaryX + boundaryWidth + (columns.right.length > 0 ? sideGap('right') : 0);

    const nodes: Node[] = [{
        id: '__context_boundary__', type: 'contextBoundary', position: { x: boundaryX, y: boundaryY },
        // Movable and resizable like any other block. It is a drawn scope
        // rather than a modeled element, but it is the frame the whole diagram
        // is read against, and its children travel with it the way nested parts
        // do on an IBD — ReactFlow moves a `parentId` child with its parent, so
        // the system of interest keeps its place inside the scope.
        style: { width: boundaryWidth, height: boundaryHeight },
        data: {
            label: 'System boundary', kind: system.kind,
            isFrame: true,
            // Floor: the black box it contains, plus the padding laid out
            // around it. Smaller than this would clip the system of interest.
            minWidth: SYSTEM_W + BOUNDARY_PAD_X * 2,
            minHeight: SYSTEM_H + BOUNDARY_PAD_Y * 2,
        },
        zIndex: -1,
    }, {
        // The system is a genuine child of its context boundary. React Flow can
        // therefore enforce the same semantic rule the notation expresses: a
        // system of interest cannot be dragged outside its own scope. The
        // canvas rebases old absolute sidecars when it first reads them.
        id: system.id, type: 'contextSystem',
        parentId: '__context_boundary__', extent: 'parent',
        position: { x: BOUNDARY_PAD_X, y: BOUNDARY_PAD_Y },
        data: { label: usageDisplayName(model, system), kind: system.kind }, style: { width: SYSTEM_W, height: SYSTEM_H },
    }];

    const placed = new Map<string, { x: number; y: number; width: number; height: number; side: Side }>();
    for (const side of ['left', 'right'] as const) {
        const items = columns[side];
        const cols = subColCount(items);
        const perCol = rowsPerCol(items);
        for (let col = 0; col < cols; col++) {
            const slice = items.slice(col * perCol, (col + 1) * perCol);
            const sliceHeight = slice.length * EXTERNAL_H + Math.max(0, slice.length - 1) * COLUMN_GAP;
            let cursor = centreY - sliceHeight / 2;
            // On the left, col 0 is closest to the boundary and outer columns step left;
            // on the right, col 0 is closest to the boundary and outer columns step right.
            const x = side === 'left'
                ? MARGIN + leftWidth - EXTERNAL_W - col * (EXTERNAL_W + SUB_COLUMN_GAP)
                : rightX + col * (EXTERNAL_W + SUB_COLUMN_GAP);
            for (const element of slice) {
                const width = EXTERNAL_W;
                placed.set(element.id, { x, y: cursor, width, height: EXTERNAL_H, side });
                nodes.push({
                    id: element.id, type: 'contextExternal', position: { x, y: cursor },
                    data: {
                        label: element.name, kind: element.kind,
                        // Left is where people go and right is where systems go, so
                        // the glyph reads off the side. Reading it off the kind put
                        // stick figures on `…RecordingSystemActor`, which is a box.
                        category: contextCategory(side),
                    },
                    style: { width, height: EXTERNAL_H },
                });
                cursor += EXTERNAL_H + COLUMN_GAP;
            }
        }
    }
    for (const side of ['top', 'bottom'] as const) {
        const items = columns[side];
        const width = rowWidth(items);
        let cursor = centreX - width / 2;
        const y = side === 'top' ? boundaryY - ROW_GAP - EXTERNAL_H : boundaryY + boundaryHeight + ROW_GAP;
        for (const element of items) {
            const itemWidth = EXTERNAL_W;
            placed.set(element.id, { x: cursor, y, width: itemWidth, height: EXTERNAL_H, side });
            nodes.push({
                id: element.id, type: 'contextExternal', position: { x: cursor, y },
                data: {
                    label: element.name, kind: element.kind,
                    // Left is where people go and right is where systems go, so
                    // the glyph reads off the side. Reading it off the kind put
                    // stick figures on `…RecordingSystemActor`, which is a box.
                    category: side === 'bottom' && exchanges.some(edge => edge.sourceId === element.id && contextSide(edge) === 'bottom')
                        ? 'constraint' : contextCategory(side),
                },
                style: { width: itemWidth, height: EXTERNAL_H },
            });
            cursor += itemWidth + COLUMN_GAP;
        }
    }

    // ── Anchors. Connectors to the system spread along the face they arrive
    // on, in the order of the entities they come from, so parallel exchanges
    // stay parallel instead of converging on the box centre ──
    const systemRect = { x: boundaryX + BOUNDARY_PAD_X, y: boundaryY + BOUNDARY_PAD_Y, width: SYSTEM_W, height: SYSTEM_H };
    const faceOrder = { left: [] as string[], right: [] as string[], top: [] as string[], bottom: [] as string[] };
    for (const rel of exchanges) {
        const otherId = rel.sourceId === system.id ? rel.targetId : rel.sourceId;
        if (rel.sourceId !== system.id && rel.targetId !== system.id) continue;
        const side = placed.get(otherId)?.side;
        if (side && !faceOrder[side].includes(rel.id)) faceOrder[side].push(rel.id);
    }
    for (const side of ['left', 'right'] as const) {
        faceOrder[side].sort((a, b) => {
            const other = (id: string) => {
                const rel = exchanges.find(candidate => candidate.id === id)!;
                return placed.get(rel.sourceId === system.id ? rel.targetId : rel.sourceId)?.y ?? 0;
            };
            return other(a) - other(b);
        });
    }
    const systemAnchor = (relId: string, side: Side): RoutePoint => {
        const order = faceOrder[side];
        const index = Math.max(order.indexOf(relId), 0);
        return {
            x: side === 'left' ? systemRect.x : side === 'right' ? systemRect.x + systemRect.width
                : systemRect.x + systemRect.width * (index + 0.5) / Math.max(order.length, 1),
            y: side === 'top' ? systemRect.y : side === 'bottom' ? systemRect.y + systemRect.height
                : systemRect.y + systemRect.height * (index + 0.5) / Math.max(order.length, 1),
        };
    };
    const entityAnchor = (id: string, side: Side): RoutePoint => {
        const rect = placed.get(id)!;
        if (side === 'top') return { x: rect.x + rect.width / 2, y: rect.y };
        if (side === 'bottom') return { x: rect.x + rect.width / 2, y: rect.y + rect.height };
        return { x: side === 'left' ? rect.x : rect.x + rect.width, y: rect.y + rect.height / 2 };
    };
    /** The face each end of an exchange leaves from. */
    const endpointSide = (id: string, otherId: string): Side => {
        if (id === system.id) return placed.get(otherId)?.side ?? 'left';
        const own = placed.get(id)!;
        // Entity to entity: face whichever way the other one lies.
        const other = otherId === system.id ? systemRect : placed.get(otherId)!;
        const ownCentre = { x: own.x + own.width / 2, y: own.y + own.height / 2 };
        const otherCentre = { x: other.x + other.width / 2, y: other.y + other.height / 2 };
        if (Math.abs(otherCentre.y - ownCentre.y) > Math.abs(otherCentre.x - ownCentre.x)) {
            return otherCentre.y < ownCentre.y ? 'top' : 'bottom';
        }
        return other.x + (otherId === system.id ? systemRect.width : placed.get(otherId)!.width) / 2
            >= own.x + own.width / 2 ? 'right' : 'left';
    };

    const drafts = exchanges.map(rel => {
        const sourceSide = endpointSide(rel.sourceId, rel.targetId);
        const targetSide = endpointSide(rel.targetId, rel.sourceId);
        const anchorFor = (id: string, side: Side) => id === system.id
            ? systemAnchor(rel.id, side)
            : entityAnchor(id, side);
        return {
            rel,
            sourceSide, targetSide,
            source: anchorFor(rel.sourceId, sourceSide),
            target: anchorFor(rel.targetId, targetSide),
        };
    });

    // ─── Hub and spoke is straight lines ────────────────────────────────
    //
    // An orthogonal router given a star topology draws a maze: every spoke
    // leaves its box on an axis, meets the hub's wall at a right angle, and
    // detours around the very thing it is pointing at. The entities sit in
    // four columns around one system, so the segment from each to the system
    // is unobstructed by construction — there is nothing to route around.
    //
    // A context diagram's whole claim is "these things talk to the system",
    // and one straight segment says it.
    const routes = straightSpokes(drafts.map(draft => ({
        id: draft.rel.id, source: draft.source, target: draft.target,
    })));
    const frame = { x: boundaryX, y: boundaryY, width: boundaryWidth, height: boundaryHeight };

    const spokePoints = (draft: typeof drafts[number]): RoutePoint[] => {
        const straight = routes.get(draft.rel.id) ?? [draft.source, draft.target];
        return bendConnector(straight[0], straight[straight.length - 1], draft.sourceSide, draft.targetSide, options.edgeStyle);
    };

    const edges: Edge[] = drafts.map(draft => {
        const anchorOffset = (id: string, side: Side, point: RoutePoint) => {
            const rect = id === system.id ? systemRect : placed.get(id)!;
            return { x: point.x - rect.x, y: point.y - rect.y, side };
        };
        return {
            id: draft.rel.id, source: draft.rel.sourceId, target: draft.rel.targetId, type: 'useCaseEdge',
            label: contextLabel(draft.rel),
            style: { stroke: kindColor(system.kind, model), strokeWidth: 1.5 },
            data: {
                routing: options.edgeStyle ?? 'straight',
                contextInteraction: true,
                points: spokePoints(draft),
                labelPoint: spokeLabelPoint(draft.source, draft.target, frame),
                sourceSide: draft.sourceSide, targetSide: draft.targetSide,
                sourceOffset: anchorOffset(draft.rel.sourceId, draft.sourceSide, draft.source),
                targetOffset: anchorOffset(draft.rel.targetId, draft.targetSide, draft.target),
            },
        };
    });
    return { nodes, edges };
}
