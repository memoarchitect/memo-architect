// ─── Scene source for non-ReactFlow renderers ────────────────────────────────
//
// Reuses the template layout pipeline (views/templates/*, views/layout.ts) to
// compute a positioned scene for the selected diagram, with presentation-only
// defaults instead of DiagramCanvas's interactive option state (no expansion
// toggles, no focus mode, no lane filters). Alternate renderers draw the same
// model through the same layouts — only the drawing engine differs.
// ─────────────────────────────────────────────────────────────────────────────

import type { DiagramDTO, MemoElement, MemoModelDTO, ViewKind } from '@engine/browser';
import { DIAGRAM_TYPE_META, VIEW_KIND_META } from '../../../constants';
import { computeLayout } from '../../../views/layout';
import {
    computeGeneralViewLayout, resolveGeneralMode, buildGeneralViewTree, isPackageDiagram,
} from '../../../views/templates/general-view';
import { computeInterconnectionLayout } from '../../../views/templates/interconnection-view';
import { computeActionFlowViewLayout } from '../../../views/templates/actionflow-view';
import type { ActionFlowDisplayLevel, ActionFlowKind, ActionFlowLaneGrouping } from '../../../views/templates/actionflow-view';
import { computeStateTransitionLayout } from '../../../views/templates/statetransition-view';
import { computeSequenceLayout } from '../../../views/templates/sequence-view';
import { computeUseCaseViewLayout, useCaseSubjectOptions, useCaseViewOptions } from '../../../views/templates/use-case-view';
import { computeContextViewLayout } from '../../../views/templates/context-view';
import { projectLayoutToNotationScene, type NotationScene } from '../../notation-scene';
import { projectIrSemantics } from '../../ir-scene-projection';
import { resolveDiagramProfile } from '../../diagram-profile';

export interface SceneRequest {
    model: MemoModelDTO;
    useCaseSubjectId?: string | null;
    diagram: DiagramDTO | null;
    selectedViewpointId: string | null;
    hiddenLayers: ReadonlySet<string>;
    layoutProviderId?: string;
    actionFlow?: {
        swimlanes: boolean;
        laneGrouping: ActionFlowLaneGrouping;
        displayLevel: ActionFlowDisplayLevel;
        expandedActionIds: ReadonlySet<string>;
        focusActionId: string | null;
        visibleFlowKinds: ReadonlySet<ActionFlowKind>;
        direction: 'horizontal' | 'vertical';
    };
}

/** View kinds that render a non-canvas surface and produce no scene. */
export type NonCanvasKind = 'grid' | 'browser' | 'geometry';

export function resolveViewKind(diagram: DiagramDTO | null): ViewKind {
    if (!diagram) return 'general';
    const meta = DIAGRAM_TYPE_META[diagram.diagramType];
    return (diagram.viewKind as ViewKind | undefined) ?? meta?.viewKind ?? 'general';
}

export function nonCanvasKind(kind: ViewKind): NonCanvasKind | null {
    return kind === 'grid' || kind === 'browser' || kind === 'geometry' ? kind : null;
}

/** The element predicate a view is drawn through: its own membership, minus
 *  whatever layers the reader has hidden. */
export function buildViewpointFilter(request: SceneRequest): ((el: MemoElement) => boolean) | undefined {
    const { diagram, hiddenLayers } = request;
    const hasHidden = hiddenLayers.size > 0;
    // An authored auto-populated view commonly carries an empty membership
    // array. Empty means "derive from the view's own query", not "hide every
    // element"; only a non-empty explicit membership list constrains the view.
    const diagramElementIds = diagram?.elementIds?.length ? new Set(diagram.elementIds) : undefined;
    if (!hasHidden && !diagramElementIds) return undefined;

    // A VIEWPOINT DOES NOT FILTER ITS VIEWS.
    //
    // It used to: a view with no membership of its own was filtered by its
    // viewpoint's `visibleKinds` / `visibleLayers`. Those are accumulated in
    // the deriver from the selectionQueries of the views bound to the
    // viewpoint — so the filter was the union of what its views already draw,
    // applied back to those same views. It could only widen or do nothing, and
    // where it did anything it was a view being constrained by what its
    // SIBLINGS happened to show.
    //
    // A viewpoint is a container. What a view shows, the view says — through
    // its own `expose` members and its own `selectionQuery`.
    return (el: MemoElement) => {
        if (hiddenLayers.has(el.layer)) return false;
        if (diagramElementIds) return diagramElementIds.has(el.id);
        return true;
    };
}

const NO_CALLBACKS = { onToggleExpand: () => {}, onToggleDirection: () => {} };

function expandAll(tree: { roots: string[]; childrenMap: Map<string, string[]>; elements: Map<string, unknown> }): Set<string> {
    const all = new Set<string>();
    const walk = (id: string) => {
        if (all.has(id)) return;
        all.add(id);
        for (const child of tree.childrenMap.get(id) ?? []) {
            if (tree.elements.has(child)) walk(child);
        }
    };
    for (const root of tree.roots) if (tree.elements.has(root)) walk(root);
    return all;
}

/**
 * Compute the positioned scene for a diagram. Returns null for non-canvas
 * kinds (grid/browser/geometry) — callers render those surfaces themselves.
 */
export async function computeDiagramScene(request: SceneRequest): Promise<NotationScene | null> {
    const { model, diagram, layoutProviderId } = request;
    const viewKind = resolveViewKind(diagram);
    if (nonCanvasKind(viewKind)) return null;

    const viewpointFilter = buildViewpointFilter(request);
    const hint = diagram?.properties?.layoutHint;
    const wantsUsageLevel = hint === 'tree' || hint === 'containment';
    const generalTree = buildGeneralViewTree(model, viewpointFilter, diagram?.relationshipTypes, undefined, wantsUsageLevel, isPackageDiagram(diagram));
    const generalMode = isPackageDiagram(diagram) ? 'containment' : resolveGeneralMode(diagram?.properties, generalTree.childrenMap.size > 0);
    const diagramProfile = resolveDiagramProfile({ viewKind, diagramKind: diagram?.diagramKind, diagramType: diagram?.diagramType, generalMode });
    const positionCache = new Map<string, { x: number; y: number }>();

    let result: { nodes: unknown[]; edges: unknown[] };
    if (diagramProfile === 'usecase' && diagram) {
        result = computeUseCaseViewLayout(model, { ...useCaseSubjectOptions(model, request.useCaseSubjectId, diagram.name, diagram.elementIds), viewpointFilter: request.useCaseSubjectId || diagram.properties?.autoPopulate === 'false' ? viewpointFilter : undefined, ...useCaseViewOptions(diagram.properties) });
    } else if (diagramProfile === 'context' && diagram) {
        result = computeContextViewLayout(model, diagram.name, {
            viewpointFilter,
            subjectElement: diagram.properties?.subjectElement,
            relationshipTypes: diagram.relationshipTypes,
        });
    } else if (diagramProfile === 'interconnection') {
        result = await computeInterconnectionLayout(model, {
            viewpointFilter,
            diagramType: diagram?.diagramType,
            relationshipTypes: diagram?.relationshipTypes,
            collapsedNodes: new Set(),
            onToggleCollapse: () => {},
            portDisplay: 'all',
            onPortMove: () => {},
            layoutProviderId,
        });
    } else if (diagramProfile === 'actionflow') {
        result = await computeActionFlowViewLayout(model, {
            viewpointFilter,
            swimlanes: request.actionFlow?.swimlanes ?? true,
            laneGrouping: request.actionFlow?.laneGrouping ?? 'allocation',
            displayLevel: request.actionFlow?.displayLevel ?? 'all',
            expandedActionIds: request.actionFlow?.expandedActionIds ?? new Set(),
            onToggleAction: () => {},
            focusActionId: request.actionFlow?.focusActionId ?? undefined,
            visibleFlowKinds: request.actionFlow?.visibleFlowKinds ?? new Set(['control', 'data', 'energy', 'material']),
            direction: request.actionFlow?.direction ?? 'horizontal',
            layoutProviderId,
        });
    } else if (diagramProfile === 'statetransition') {
        result = await computeStateTransitionLayout(model, { viewpointFilter, layoutProviderId });
    } else if (diagramProfile === 'sequence') {
        result = computeSequenceLayout(model, { viewpointFilter });
    } else if (diagramProfile === 'general') {
        result = await computeGeneralViewLayout(model, {
            mode: generalMode,
            viewpointFilter,
            expandedNodes: expandAll(generalTree),
            byPackage: isPackageDiagram(diagram),
            nodeDirections: new Map(),
            callbacks: NO_CALLBACKS,
            positionCache,
            hierarchyRelationshipTypes: diagram?.relationshipTypes,
            layoutProviderId,
        });
    } else {
        result = await computeLayout(model, {
            viewpointFilter,
            relationshipTypes: diagram?.relationshipTypes,
            compartments: viewKind === 'general',
            layoutProviderId,
        });
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    // Projection is intentionally above the renderer boundary. ReactFlow and
    // maxGraph receive the same semantic subjects and notation primitives.
    const scene = projectIrSemantics(
        projectLayoutToNotationScene(result.nodes as any[], result.edges as any[]),
        (model.sysmlIr?.elements ?? []) as any[],
    );
    // Session 3 conservation records are not legacy MemoElements. Give every
    // one a deterministic, inspectable place instead of silently shortening a
    // valid diagram. These remain visible when lowering is only partial.
    const generic = ((model.sysmlIr?.elements ?? []) as any[]).filter(record => record.kind === 'generic');
    const existing = new Set(scene.nodes.map(node => node.subjectId));
    const baseY = Math.max(24, ...scene.nodes.map(node => node.y + node.height + 32));
    generic.forEach((record, index) => {
        if (existing.has(record.identity?.id)) return;
        const label = String(record.standardProperties?.name ?? record.identity?.declarationPath ?? 'Unmapped SysML element');
        scene.nodes.push({
            id: `generic:${record.identity.id}`, subjectId: record.identity.id,
            x: 24 + (index % 4) * 170, y: baseY + Math.floor(index / 4) * 84,
            width: 150, height: 56, label, kind: record.identity?.metaclass ?? 'SysML element',
            glyph: 'generic', color: '#D97706', isDefinition: false, isFrame: false,
            accessibilityText: `Unmapped SysML element ${label}`,
            diagnostic: { domain: 'memo-ingest', severity: 'warning', message: record.unmappable ?? `Memo could not lower ${label}` },
        });
    });
    return scene;
}

export function viewKindLabel(kind: ViewKind): string {
    return VIEW_KIND_META[kind]?.label ?? kind;
}
