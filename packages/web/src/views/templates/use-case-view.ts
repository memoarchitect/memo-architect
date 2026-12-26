import type { NotationLayoutNode as Node, NotationLayoutEdge as Edge } from '../../diagram/notation-scene';
import type { MemoElement, MemoModelDTO } from '@engine/browser';
import { elementColor } from '../../lib/element-colors';
import {
    CONNECTOR_LABEL_HEIGHT, connectorLabelWidth, placeConnectorLabels,
    routeOrthogonalEdges, type LayoutResult, type RouteObstacle,
} from '../layout';

const ACTOR_KINDS = /(?:Actor|User)$/;
const USE_CASE_KINDS = new Set(['UseCase']);
const ASSOCIATION_TYPES = new Set(['initiates', 'participatesin', 'performs', 'interactswith', 'includes', 'extends', 'specialization']);
export type UseCaseEdgeStyle = 'straight' | 'elbow' | 'rounded' | 'curved' | 'arc';

const relationshipType = (type: string) => type.toLowerCase() === 'includesstep' ? 'includes' : type.toLowerCase();

type Relationship = MemoModelDTO['relationships'][number];
/** The use cases each one stands under: those that include it, and the more general ones it is a kind of. */
function casesAbove(relationships: readonly Relationship[]): Map<string, string[]> {
    const above = new Map<string, string[]>();
    for (const rel of relationships) {
        const type = relationshipType(rel.type);
        const [parent, child] = type === 'includes' ? [rel.sourceId, rel.targetId] : type === 'specialization' ? [rel.targetId, rel.sourceId] : [];
        if (parent && child) above.set(child, [...(above.get(child) ?? []), parent]);
    }
    return above;
}

export function isUseCaseActor(element: MemoElement): boolean {
    return ACTOR_KINDS.test(element.kind) || element.construct === 'actor';
}

export function isUseCase(element: MemoElement): boolean {
    return USE_CASE_KINDS.has(element.kind) || element.construct === 'use case';
}

/** Highest hierarchy depth available for the UCD display-level control. */
export function useCaseMaxDepth(model: MemoModelDTO): number {
    const ids = new Set(Object.values(model.elements).filter(isUseCase).map(element => element.id));
    const parentIds = casesAbove(model.relationships.filter(rel => ids.has(rel.sourceId) && ids.has(rel.targetId)));
    const depth = (id: string, seen = new Set<string>()): number => {
        if (seen.has(id)) return 0;
        const parents = parentIds.get(id) ?? [];
        return parents.length === 0 ? 0 : 1 + Math.min(...parents.map(parent => depth(parent, new Set([...seen, id]))));
    };
    return Math.max(0, ...[...ids].map(id => depth(id)));
}

export interface UseCaseViewOptions {
    viewpointFilter?: (element: MemoElement) => boolean;
    systemName?: string;
    /** The selected use case whose actual subject names the boundary; other subjects are labelled context. */
    focusUseCaseId?: string;
    /** L0 shows roots; L1 includes direct children. "all" shows the full hierarchy. */
    level?: number | 'all';
    edgeStyle?: UseCaseEdgeStyle;
    /** Actor ids whose associated use cases are excluded from this presentation. */
    hiddenActorIds?: ReadonlySet<string>;
}

export interface UseCaseActorOption { id: string; name: string; }

export function useCaseActorOptions(model: MemoModelDTO): UseCaseActorOption[] {
    const elements = Object.values(model.elements);
    const caseIds = new Set(elements.filter(isUseCase).map(element => element.id));
    const relatedActorIds = new Set(model.relationships
        .filter(rel => ASSOCIATION_TYPES.has(relationshipType(rel.type)))
        .flatMap(rel => caseIds.has(rel.sourceId) ? [rel.targetId] : caseIds.has(rel.targetId) ? [rel.sourceId] : []));
    const nativeActors = nativeActorIds(model);
    return elements.filter(element => isUseCaseActor(element) || nativeActors.has(element.id)).filter(actor => relatedActorIds.has(actor.id))
        .map(actor => ({ id: actor.id, name: actor.name })).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * A view hint with one setting changed: `edge=` (how connectors are drawn) or `level=` (how deep the hierarchy
 * shows) set to a new value, the rest of the hint left as the author wrote it. Hints are `;`-separated, and a
 * setting the hint does not yet have is added at the end.
 */
export function withViewHint(hint: string | undefined, name: 'edge' | 'level', value: string): string {
    const parts = (hint ?? '').split(';').map(part => part.trim()).filter(Boolean);
    const own = new RegExp(`^(?:usecase:)?${name === 'edge' ? '(?:edge|routing)' : 'level'}\\s*=`, 'i');
    const prefix = name === 'level' ? 'usecase:' : '';
    const index = parts.findIndex(part => own.test(part));
    // A setting the hint already has keeps its spelling; a new one is written the way a use case view reads it.
    const written = `${index >= 0 ? (/^usecase:/i.test(parts[index]) ? 'usecase:' : '') : prefix}${name}=${value}`;
    if (index >= 0) parts[index] = written; else parts.push(written);
    return parts.join(';');
}

/** The spelling a hint uses for a way of drawing connectors: the one people write, orthogonal, for the elbow. */
export function edgeHintValue(style: UseCaseEdgeStyle): string {
    return style === 'elbow' ? 'orthogonal' : style;
}

/** Read UCD presentation configuration from model-owned view hints, never UI state. */
export function useCaseViewOptions(properties?: Record<string, string>): Pick<UseCaseViewOptions, 'level' | 'edgeStyle'> {
    const hint = `${properties?.layoutHint ?? ''};${properties?.styleHint ?? ''}`;
    const levelMatch = /(?:usecase:)?level\s*=\s*(all|\d+)/i.exec(hint);
    const edgeMatch = /(?:edge|routing)\s*=\s*(straight|orthogonal|elbow|rounded|curved|arc)/i.exec(hint);
    return {
        level: levelMatch?.[1] === 'all' ? 'all' : levelMatch ? Number(levelMatch[1]) : 'all',
        edgeStyle: ({ orthogonal: 'elbow' }[edgeMatch?.[1]?.toLowerCase() ?? ''] as UseCaseEdgeStyle | undefined)
            ?? (edgeMatch?.[1]?.toLowerCase() as UseCaseEdgeStyle | undefined) ?? 'straight',
    };
}

/** Native actor roles can bind any participant metaclass, not only a User. */
function nativeActorIds(model: MemoModelDTO): Set<string> {
    return new Set(model.relationships.filter(edge => relationshipType(edge.type) === 'participatesin').flatMap(edge => isUseCase(model.elements[edge.targetId] ?? {} as MemoElement) ? [edge.sourceId] : isUseCase(model.elements[edge.sourceId] ?? {} as MemoElement) ? [edge.targetId] : []));
}
export function useCaseSubjectOptions(model: MemoModelDTO, id?: string | null, fallback?: string, exposedIds?: readonly string[]): Pick<UseCaseViewOptions, 'systemName' | 'focusUseCaseId'> {
    const cases = new Set((exposedIds ?? []).filter(id => !!model.elements[id] && isUseCase(model.elements[id])));
    const included = new Set(model.relationships.filter(edge => relationshipType(edge.type) === 'includes' && cases.has(edge.sourceId) && cases.has(edge.targetId)).map(edge => edge.targetId));
    const roots = [...cases].filter(id => !included.has(id));
    const focus = id ?? (roots.length === 1 ? roots[0] : undefined);
    const subject = focus ? model.relationships.find(edge => edge.type === 'hasSubject' && edge.sourceId === focus)?.targetId : undefined;
    return { systemName: subject ? model.elements[subject]?.name ?? fallback : focus ? 'Subject not specified' : fallback, ...(focus ? { focusUseCaseId: focus } : {}) };
}

/** Lay out a classic use-case diagram: actors outside a system boundary, use cases inside. */
export function computeUseCaseViewLayout(model: MemoModelDTO, options: UseCaseViewOptions = {}): LayoutResult {
    const visible = Object.values(model.elements).filter(element => !options.viewpointFilter || options.viewpointFilter(element));
    const allUseCases = visible.filter(isUseCase);
    const subjectOf = (id: string) => model.relationships.find(edge => edge.type === 'hasSubject' && edge.sourceId === id)?.targetId;
    const focusSubject = options.focusUseCaseId ? subjectOf(options.focusUseCaseId) : undefined;
    const normalizedSubject = (id?: string) => id ? model.workspaceMembership?.definitionOf[id] ?? id : undefined;
    const relationships = model.relationships.filter(rel => ASSOCIATION_TYPES.has(relationshipType(rel.type)));
    // Includes and specializations create the presentation hierarchy: L0 means a
    // use case nothing includes and that is a kind of no other shown here.
    const caseIds = new Set(allUseCases.map(element => element.id));
    const parentIds = casesAbove(relationships.filter(rel => caseIds.has(rel.sourceId) && caseIds.has(rel.targetId)));
    const depth = (id: string, seen = new Set<string>()): number => {
        if (seen.has(id)) return 0;
        const parents = parentIds.get(id) ?? [];
        return parents.length === 0 ? 0 : 1 + Math.min(...parents.map(parent => depth(parent, new Set([...seen, id]))));
    };
    const level = options.level ?? 'all';
    const useCaseIds = new Set(allUseCases
        .filter(element => level === 'all' || depth(element.id) <= level)
        .map(element => element.id));
    // Extend links are semantic relationships, not hierarchy controls. Keep
    // both endpoints so a configured level never silently removes an extend.
    let changed = true;
    while (changed) {
        changed = false;
        for (const rel of relationships.filter(rel => relationshipType(rel.type) === 'extends')) {
            if (useCaseIds.has(rel.sourceId) || useCaseIds.has(rel.targetId)) {
                for (const id of [rel.sourceId, rel.targetId]) {
                    if (!useCaseIds.has(id) && allUseCases.some(element => element.id === id)) {
                        useCaseIds.add(id); changed = true;
                    }
                }
            }
        }
    }
    const hiddenActorIds = options.hiddenActorIds ?? new Set<string>();
    for (const rel of relationships) {
        const actorId = useCaseIds.has(rel.sourceId) ? rel.targetId : useCaseIds.has(rel.targetId) ? rel.sourceId : undefined;
        if (actorId && hiddenActorIds.has(actorId)) {
            useCaseIds.delete(rel.sourceId);
            useCaseIds.delete(rel.targetId);
        }
    }
    const useCases = allUseCases.filter(element => useCaseIds.has(element.id));
    const nativeActors = nativeActorIds(model);
    const allVisibleActors = visible.filter(element => isUseCaseActor(element) || nativeActors.has(element.id)).filter(actor => !hiddenActorIds.has(actor.id));
    const actorIds = new Set(allVisibleActors.map(a => a.id));
    const actors = allVisibleActors.filter(actor => relationships.some(rel =>
        (rel.sourceId === actor.id && useCaseIds.has(rel.targetId)) || (rel.targetId === actor.id && useCaseIds.has(rel.sourceId))));
    const actorIdSet = new Set(actors.map(a => a.id));
    for (const rel of relationships.filter(r => relationshipType(r.type) === 'specialization')) {
        if (actorIdSet.has(rel.sourceId) && actorIds.has(rel.targetId) && !actorIdSet.has(rel.targetId)) {
            actors.push(allVisibleActors.find(a => a.id === rel.targetId)!);
            actorIdSet.add(rel.targetId);
        }
        if (actorIdSet.has(rel.targetId) && actorIds.has(rel.sourceId) && !actorIdSet.has(rel.sourceId)) {
            actors.push(allVisibleActors.find(a => a.id === rel.sourceId)!);
            actorIdSet.add(rel.sourceId);
        }
    }
    const shown = new Set([...actors, ...useCases].map(element => element.id));
    if (useCases.length === 0) return { nodes: [], edges: [] };

    const extendingCaseIds = new Set(relationships
        .filter(rel => relationshipType(rel.type) === 'extends')
        .map(rel => rel.sourceId));
    const casesByLevel = new Map<number, MemoElement[]>();
    for (const useCase of useCases) {
        if (extendingCaseIds.has(useCase.id)) continue;
        const caseLevel = depth(useCase.id);
        casesByLevel.set(caseLevel, [...(casesByLevel.get(caseLevel) ?? []), useCase]);
    }
    const levels = [...casesByLevel.keys()].sort((a, b) => a - b);
    // Constrained layered placement: hierarchy depth owns the horizontal rank.
    // An extension joins its base's rank directly beneath it, so its dashed
    // relationship stays a short local hop and it can never land on the row of
    // a neighbouring case.
    const ranks: MemoElement[][] = levels.map(caseLevel => [...(casesByLevel.get(caseLevel) ?? [])]);
    // A common use-case view has several independent root cases and no include
    // hierarchy. Treating depth as the only rank then creates one extremely
    // tall column with a mostly empty system boundary. Balance that flat case
    // into up to three columns; hierarchical views keep their semantic ranks.
    if (ranks.length === 1 && ranks[0].length > 4) {
        const roots = ranks[0];
        const columnCount = Math.min(3, Math.ceil(roots.length / 4));
        const rowsPerColumn = Math.ceil(roots.length / columnCount);
        ranks.splice(0, 1, ...Array.from({ length: columnCount }, (_, column) =>
            roots.slice(column * rowsPerColumn, (column + 1) * rowsPerColumn)));
    }
    const rankOf = new Map<string, number>();
    ranks.forEach((rank, index) => rank.forEach(element => rankOf.set(element.id, index)));
    const extensionsOfBase = new Map<string, MemoElement[]>();
    for (const rel of relationships.filter(rel => relationshipType(rel.type) === 'extends')) {
        const extension = useCases.find(element => element.id === rel.sourceId);
        const rankIndex = rankOf.get(rel.targetId);
        if (!extension || rankIndex === undefined || rankOf.has(extension.id)) continue;
        const rank = ranks[rankIndex];
        rank.splice(rank.findIndex(element => element.id === rel.targetId) + 1, 0, extension);
        rankOf.set(extension.id, rankIndex);
        extensionsOfBase.set(rel.targetId, [...(extensionsOfBase.get(rel.targetId) ?? []), extension]);
    }
    const extensionIds = new Set([...extensionsOfBase.values()].flat().map(element => element.id));

    // Crossing reduction: order each rank by the average row of what it is
    // wired to — its actors and the cases it stands under — sweeping forward
    // and back so an order settles against both neighbours.
    const neighboursOf = (id: string): string[] => relationships
        .filter(rel => rel.sourceId === id || rel.targetId === id)
        .map(rel => (rel.sourceId === id ? rel.targetId : rel.sourceId));
    const rowOf = new Map<string, number>();
    const reindexRows = () => ranks.forEach(rank => rank.forEach((element, row) => rowOf.set(element.id, row)));
    reindexRows();
    // Actors start ordered as the model lists them; their rows settle with the
    // cases they touch.
    actors.forEach((actor, index) => rowOf.set(actor.id, index));
    const barycentre = (id: string): number => {
        const rows = neighboursOf(id).map(neighbour => rowOf.get(neighbour)).filter((row): row is number => row !== undefined);
        return rows.length === 0 ? (rowOf.get(id) ?? 0) : rows.reduce((sum, row) => sum + row, 0) / rows.length;
    };
    for (let sweep = 0; sweep < 3; sweep++) {
        const order = sweep % 2 === 0 ? ranks : [...ranks].reverse();
        for (const rank of order) {
            // Only bases are ordered: an extension travels with the base it
            // extends and stays directly beneath it.
            const bases = rank.filter(element => !extensionIds.has(element.id));
            bases.sort((a, b) => barycentre(a.id) - barycentre(b.id));
            rank.splice(0, rank.length, ...bases.flatMap(base => [base, ...(extensionsOfBase.get(base.id) ?? [])]));
            reindexRows();
        }
        actors.sort((a, b) => barycentre(a.id) - barycentre(b.id));
        actors.forEach((actor, index) => rowOf.set(actor.id, index));
    }

    // ── Geometry: the frame is sized to what it holds, not to a fixed guess ──
    const CASE_W = 176, CASE_H = 88, RANK_GAP = 104, ROW_GAP = 40;
    const ACTOR_W = 104, ACTOR_H = 88, ACTOR_PITCH = 116;
    const PAD_X = 48, PAD_TOP = 62, PAD_BOTTOM = 44, SIDE_GAP = 76, MARGIN = 20;
    const maxRows = Math.max(1, ...ranks.map(rank => rank.length));
    const width = Math.max(520, ranks.length * CASE_W + Math.max(ranks.length - 1, 0) * RANK_GAP + PAD_X * 2);
    const height = Math.max(300, maxRows * CASE_H + (maxRows - 1) * ROW_GAP + PAD_TOP + PAD_BOTTOM);

    // Which flank each actor stands on: the side of the frame its cases sit
    // nearest, so an association crosses the boundary once and runs straight.
    const rankCentreX = (rankIndex: number) => PAD_X + rankIndex * (CASE_W + RANK_GAP) + CASE_W / 2;
    const actorSide = new Map<string, 'left' | 'right'>();
    for (const actor of actors) {
        const centres = neighboursOf(actor.id)
            .map(id => rankOf.get(id))
            .filter((rank): rank is number => rank !== undefined)
            .map(rankCentreX);
        const mean = centres.length ? centres.reduce((sum, x) => sum + x, 0) / centres.length : 0;
        actorSide.set(actor.id, centres.length === 0 || mean <= width / 2 ? 'left' : 'right');
    }
    const leftActors = actors.filter(actor => actorSide.get(actor.id) === 'left');
    const rightActors = actors.filter(actor => actorSide.get(actor.id) === 'right');

    const frameX = MARGIN + (leftActors.length ? ACTOR_W + SIDE_GAP : 0);
    const frameY = MARGIN;
    const nodes: Node[] = [{
        id: '__use_case_boundary__', type: 'useCaseBoundary', position: { x: frameX, y: frameY },
        data: { label: options.systemName || 'System Boundary', isFrame: true, kind: 'System Boundary' },
        style: { width, height }, draggable: false, selectable: false, zIndex: -1,
    }];
    const positions = new Map<string, { x: number; y: number }>();
    const contentTop = frameY + PAD_TOP;
    const contentHeight = height - PAD_TOP - PAD_BOTTOM;
    ranks.forEach((rank, rankIndex) => {
        const rankHeight = rank.length * CASE_H + (rank.length - 1) * ROW_GAP;
        // Each rank is centred on the frame, so a short rank does not leave the
        // diagram lopsided.
        let cursor = contentTop + (contentHeight - rankHeight) / 2;
        for (const element of rank) {
            const position = { x: frameX + PAD_X + rankIndex * (CASE_W + RANK_GAP), y: cursor };
            positions.set(element.id, position);
            nodes.push({
                id: element.id, type: 'useCase', position,
                data: { label: focusSubject && subjectOf(element.id) && normalizedSubject(subjectOf(element.id)) !== normalizedSubject(focusSubject) ? `${element.name}\n[${model.elements[subjectOf(element.id)!]?.name ?? 'Other subject'} context]` : element.name, kind: element.kind, color: elementColor(element, model), level: depth(element.id) },
                style: { width: CASE_W, height: CASE_H },
            });
            cursor += CASE_H + ROW_GAP;
        }
    });

    // Actors sit beside the case they serve: each one is drawn at the average
    // height of its associations, then separated to a readable pitch.
    for (const side of ['left', 'right'] as const) {
        const column = side === 'left' ? leftActors : rightActors;
        const wanted = column.map(actor => {
            const ys = neighboursOf(actor.id)
                .map(id => positions.get(id))
                .filter((position): position is { x: number; y: number } => Boolean(position))
                .map(position => position.y);
            return {
                actor,
                y: ys.length ? ys.reduce((sum, y) => sum + y, 0) / ys.length : frameY + PAD_TOP,
            };
        }).sort((a, b) => a.y - b.y);
        let previousBottom = -Infinity;
        for (const { actor, y } of wanted) {
            const top = Math.max(y, previousBottom + ACTOR_PITCH - ACTOR_H, MARGIN);
            previousBottom = top + ACTOR_H;
            nodes.push({
                id: actor.id, type: 'useCaseActor',
                position: { x: side === 'left' ? MARGIN : frameX + width + SIDE_GAP, y: top },
                data: { label: actor.name, kind: actor.kind, color: '#334155', side },
                style: { width: ACTOR_W, height: ACTOR_H },
            });
        }
    }
    const routing = options.edgeStyle ?? 'straight';
    const edgeDrafts = relationships
        .filter(rel => shown.has(rel.sourceId) && shown.has(rel.targetId))
        .map(rel => {
            const sourceIsRightActor = rightActors.some(actor => actor.id === rel.sourceId);
            const source = sourceIsRightActor ? rel.targetId : rel.sourceId;
            const target = sourceIsRightActor ? rel.sourceId : rel.targetId;
            const rt = relationshipType(rel.type);
            const isSpecialization = rt === 'specialization';
            return { edge: {
            id: rel.id, source, target,
            label: /^(includes|extends)$/.test(rt) ? `«${rt}»` : undefined,
            type: 'useCaseEdge', data: { routing, relType: rt },
            style: { stroke: '#64748B', strokeWidth: 1.4, strokeDasharray: /^(includes|extends)$/.test(rt) ? '5 4' : undefined },
        } as Edge, source, target }; });
    const nodeById = new Map(nodes.map(node => [node.id, node]));
    const dimensions = (node: Node) => ({
        width: Number(node.style?.width ?? 150), height: Number(node.style?.height ?? 82),
    });
    type Face = 'left' | 'right' | 'top' | 'bottom';
    const faceOffset = (id: string, side: Face) => {
        const size = dimensions(nodeById.get(id)!);
        return side === 'left' ? { x: 0, y: size.height / 2 }
            : side === 'right' ? { x: size.width, y: size.height / 2 }
            : side === 'top' ? { x: size.width / 2, y: 0 }
            : { x: size.width / 2, y: size.height };
    };
    const endpoint = (id: string, side: Face) => {
        const node = nodeById.get(id)!;
        const offset = faceOffset(id, side);
        return { x: node.position.x + offset.x, y: node.position.y + offset.y };
    };
    const routeRequests = edgeDrafts.map(({ edge, source, target }) => {
        const sourceActor = actors.find(actor => actor.id === source);
        const targetActor = actors.find(actor => actor.id === target);
        // Ranks run left to right, so a case leaves right and is entered from
        // the left — except between two cases of the same rank (an extension
        // and its base), where the short way is straight up.
        const sameRank = !sourceActor && !targetActor
            && rankOf.get(source) !== undefined && rankOf.get(source) === rankOf.get(target);
        const above = sameRank && (positions.get(source)?.y ?? 0) < (positions.get(target)?.y ?? 0);
        // A specialization points back, from the special case to the general one before it.
        const pointsBack = !sameRank && (rankOf.get(source) ?? 0) > (rankOf.get(target) ?? 0) && !sourceActor && !targetActor;
        const sourceSide: Face = sourceActor ? (rightActors.includes(sourceActor) ? 'left' : 'right')
            : sameRank ? (above ? 'bottom' : 'top') : pointsBack ? 'left' : 'right';
        const targetSide: Face = targetActor ? (rightActors.includes(targetActor) ? 'left' : 'right')
            : sameRank ? (above ? 'top' : 'bottom') : pointsBack ? 'right' : 'left';
        return {
            id: edge.id, source: endpoint(source, sourceSide), target: endpoint(target, targetSide),
            sourceNodeId: source, targetNodeId: target, sourceSide, targetSide,
        };
    });
    const bends = groupBends(routeRequests.map((request, i) => ({ ...request, group: `${edgeDrafts[i].edge.data?.relType}:${/^(specialization|extends)$/.test(String(edgeDrafts[i].edge.data?.relType)) ? request.targetNodeId : request.sourceNodeId}` })));
    const obstacles: RouteObstacle[] = nodes
        .filter(node => node.type === 'useCase' || node.type === 'useCaseActor')
        .map(node => ({ id: node.id, x: node.position.x, y: node.position.y, ...dimensions(node) }));
    const routes = routing === 'straight' ? new Map<string, { x: number; y: number }[]>()
        : routeOrthogonalEdges(routeRequests, obstacles, 28);
    // «includes» / «extends» stereotypes are placed as one set, so two of them
    // through the same corridor do not print on top of each other or on a line.
    const labelPoints = placeConnectorLabels(
        edgeDrafts.flatMap(({ edge }) => {
            const points = routes.get(edge.id);
            const label = edge.label as string | undefined;
            return label && points && points.length >= 2
                ? [{ id: edge.id, points, width: connectorLabelWidth(label), height: CONNECTOR_LABEL_HEIGHT }]
                : [];
        }),
        obstacles,
    );
    const requestById = new Map(routeRequests.map(request => [request.id, request]));
    const edges: Edge[] = edgeDrafts.map(({ edge }) => ({
        ...edge,
        data: {
            ...edge.data,
            points: routes.get(edge.id) ?? [],
            bendAt: bends.get(edge.id),
            labelPoint: labelPoints.get(edge.id),
            // The shared drag scheduler uses these relative anchors to reroute
            // against current node positions after a user moves any endpoint.
            sourceOffset: faceOffset(edge.source, requestById.get(edge.id)!.sourceSide),
            targetOffset: faceOffset(edge.target, requestById.get(edge.id)!.targetSide),
            sourceSide: requestById.get(edge.id)!.sourceSide,
            targetSide: requestById.get(edge.id)!.targetSide,
        },
    }));
    return { nodes, edges };
}

/**
 * Where each line between two columns turns, as a share of its way across. The lines of one group, such as the kinds
 * of one use case, turn at one place and so read as one trunk. Groups that reach over the same rows turn at different
 * places, ordered so that as few lines as possible cross: a trunk they shared would join cases that are not related.
 */
function groupBends(lines: readonly { id: string; group: string; source: { x: number; y: number }; target: { x: number; y: number }; sourceSide: string; targetSide: string }[]): Map<string, number> {
    interface Trunk { left: number[]; right: number[]; top: number; bottom: number; ids: string[] }
    const columns = new Map<string, Map<string, Trunk>>();
    const byId = new Map(lines.map(line => [line.id, line]));
    for (const { id, group, source, target, sourceSide, targetSide } of lines) {
        const facing = sourceSide === 'left' && targetSide === 'right' || sourceSide === 'right' && targetSide === 'left';
        if (!facing) continue;
        const [left, right] = source.x < target.x ? [source, target] : [target, source];
        const key = `${left.x}:${right.x}`, trunks = columns.get(key) ?? new Map<string, Trunk>();
        const trunk = trunks.get(group) ?? { left: [], right: [], top: Infinity, bottom: -Infinity, ids: [] };
        trunk.left.push(left.y); trunk.right.push(right.y); trunk.ids.push(id);
        trunk.top = Math.min(trunk.top, left.y, right.y); trunk.bottom = Math.max(trunk.bottom, left.y, right.y);
        columns.set(key, trunks.set(group, trunk));
    }
    const within = (trunk: Trunk, y: number) => y > trunk.top && y < trunk.bottom;
    /** Lines that cross when `a` turns before `b`: what reaches b from the left meets a's trunk, what leaves a to the right meets b's. */
    const crossings = (a: Trunk, b: Trunk) => new Set(b.left.filter(y => within(a, y))).size + new Set(a.right.filter(y => within(b, y))).size;
    const bends = new Map<string, number>();
    for (const found of columns.values()) {
        const lanes: Trunk[] = [];
        for (const trunk of [...found.values()].sort((a, b) => a.top - b.top)) {
            const cost = (at: number) => lanes.reduce((sum, other, i) => sum + (i < at ? crossings(other, trunk) : crossings(trunk, other)), 0);
            let best = lanes.length;
            for (let at = lanes.length - 1; at >= 0; at--) if (cost(at) < cost(best)) best = at;
            lanes.splice(best, 0, trunk);
        }
        lanes.forEach((trunk, i) => {
            const share = (i + 1) / (lanes.length + 1);
            for (const id of trunk.ids) bends.set(id, byId.get(id)!.source.x < byId.get(id)!.target.x ? share : 1 - share);
        });
    }
    return bends;
}
