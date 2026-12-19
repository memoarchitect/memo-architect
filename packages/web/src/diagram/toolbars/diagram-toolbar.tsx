// ─── Diagram toolbar hierarchy ────────────────────────────────────────────────
//
// Mirrors diagram/renderers/interconnection-renderer.tsx: a real class
// hierarchy, not object spread. `BaseDiagramToolbar` renders the controls
// every diagram gets regardless of kind — grid/snap, download, re-route,
// auto-layout — and declares one overridable extension point,
// `renderProfileControls`, that a subclass fills in with whatever is specific
// to its DiagramProfile (see ../diagram-profile.ts): the swimlane/legend/
// filter cluster for action flow, port/connection display and drill-down for
// interconnection, expand/collapse for state transition, the level/routing
// controls for use case, the tree/containment mode switcher for general.
// Sequence, context, and standard currently add nothing beyond the shared
// base, so they render through `BaseDiagramToolbar` directly rather than
// through an empty override.
//
// A subclass may still call `super.renderProfileControls(ctx)` — none need to
// today, but the hook exists so a future combination (e.g. a project profile
// specializing `ActionFlowToolbar`) can extend rather than replace.
//
// Selection is by `DiagramProfile`, resolved once per render in DiagramCanvas
// via `resolveDiagramProfile` and handed to `resolveDiagramToolbar`. Unlike
// the interconnection renderer (which a view opts into per its layout
// companion), a toolbar is not a per-view choice — the profile already says
// which one applies, so there is no registry to opt into, just a lookup.
// ─────────────────────────────────────────────────────────────────────────────

import { confirmDialog } from '../../components/AppDialogs';
import { Fragment, isValidElement, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import type { Edge as RFEdge } from '@xyflow/react';
import type { MemoModelDTO, DiagramLayout } from '@engine/browser';
import type { DiagramExportFormat } from '../export-diagram';
import { LanePicker } from './LanePicker';
import type { ActionFlowDisplayLevel, ActionFlowLaneGrouping, ActionFlowLaneStyle, ActionFlowNesting } from '../../views/templates/actionflow-view';
import { edgeHintValue, withViewHint, type UseCaseEdgeStyle } from '../../views/templates/use-case-view';
import type { PortDisplay } from '../../views/templates/interconnection-view';
import type { GeneralViewMode } from '../../views/templates/general-view';
import type { DiagramToolbarOperation } from '../../views/diagram-toolbar-capabilities';
import type { DiagramProfile } from '../diagram-profile';
import { Icon, ToolbarSep, Segmented, IconButton, IconToggle, ToolbarSelect, DrillBreadcrumb } from '../../views/DiagramToolbarControls';
import { useModelStore } from '../../store/model-store';
import { saveViewDisplay, sendDiagramLayoutUpdate } from '../../store/ws-client';

type FlowEdge = RFEdge<Record<string, unknown>>;
type AnnotationKind = 'note' | 'text' | 'constraint';

/** Read the current layout companion for a diagram, defaulting to empty. */
function currentLayout(diagramId: string): DiagramLayout {
    return useModelStore.getState().diagramLayouts[diagramId] ?? { nodes: {}, edges: {} };
}

/**
 * Whether a piece of toolbar content draws anything: a null, a false, or a fragment of those does not. A group
 * is captioned only when it has something under the caption.
 */
export function hasToolbarContent(node: ReactNode): boolean {
    if (node === null || node === undefined || typeof node === 'boolean' || node === '') return false;
    if (Array.isArray(node)) return node.some(hasToolbarContent);
    if (isValidElement(node) && node.type === Fragment) return hasToolbarContent((node.props as { children?: ReactNode }).children);
    return true;
}

// ─── Context ──────────────────────────────────────────────────────────────────

/**
 * Everything a toolbar may read or act on, assembled once per render by
 * DiagramCanvas. A method reads only the fields its own profile needs — the
 * bag is a superset (mirroring TemplateOptionSlices in ../template-provider.ts)
 * rather than one interface per profile, because unlike template option
 * slices, toolbar controls freely mix a couple of "common" fields (`viewKind`,
 * `model`) into otherwise profile-specific rendering.
 */
export interface DiagramToolbarContext {
    // ── Identity ─────────────────────────────────────────────────────────────
    model: MemoModelDTO | null;
    selectedDiagramId: string | null;
    viewKind: string | undefined;
    supportsToolbarOperation: (operation: DiagramToolbarOperation) => boolean;

    // ── Common: grid/snap ────────────────────────────────────────────────────
    gridVisible: boolean;
    setGridVisible: Dispatch<SetStateAction<boolean>>;
    setSnapEnabled: (enabled: boolean) => void;

    // ── Common: export ───────────────────────────────────────────────────────
    exportMenuOpen: boolean;
    setExportMenuOpen: Dispatch<SetStateAction<boolean>>;
    exportBusy: DiagramExportFormat | null;
    exportError: string | null;
    setExportError: Dispatch<SetStateAction<string | null>>;
    downloadDiagram: (format: DiagramExportFormat) => Promise<void>;

    // ── Common: route / auto-layout ──────────────────────────────────────────
    tidyConnectors: () => void;
    ibdRoutingControls?: ReactNode;
    autoLayoutEnabled: boolean;
    markManualLayout: () => void;
    mergeDiagramLayouts: (patch: Record<string, DiagramLayout>) => void;
    setRelayoutNonce: Dispatch<SetStateAction<number>>;

    // ── Action flow ──────────────────────────────────────────────────────────
    swimlanesOn: boolean;
    setSwimlanesOn: Dispatch<SetStateAction<boolean>>;
    actionFlowHasStages: boolean;
    actionFlowLaneGrouping: ActionFlowLaneGrouping;
    setActionFlowLaneGrouping: Dispatch<SetStateAction<ActionFlowLaneGrouping>>;
    actionFlowLaneStyle: ActionFlowLaneStyle;
    setActionFlowLaneStyle: Dispatch<SetStateAction<ActionFlowLaneStyle>>;
    actionFlowLaneCounts: Record<ActionFlowLaneGrouping, number>;
    actionFlowDisplayLevels: ActionFlowDisplayLevel[];
    actionFlowLevelsOpen: boolean;
    setActionFlowLevelsOpen: Dispatch<SetStateAction<boolean>>;
    actionFlowDisplayLevel: ActionFlowDisplayLevel;
    setActionFlowDisplayLevel: Dispatch<SetStateAction<ActionFlowDisplayLevel>>;
    actionFlowToolbarPlacement: 'left';
    actionFlowNesting: ActionFlowNesting;
    setActionFlowNesting: Dispatch<SetStateAction<ActionFlowNesting>>;
    actionFlowDirection: 'horizontal' | 'vertical';
    changeActionFlowDirection: (next: 'horizontal' | 'vertical') => void;
    actionFlowLegendOpen: boolean;
    setActionFlowLegendOpen: Dispatch<SetStateAction<boolean>>;
    actionFlowLegendPlacement: 'overlay' | 'above';
    setActionFlowLegendPlacement: Dispatch<SetStateAction<'overlay' | 'above'>>;
    setExpandedActionNodes: Dispatch<SetStateAction<Set<string>>>;
    flowFiltersOpen: boolean;
    setFlowFiltersOpen: Dispatch<SetStateAction<boolean>>;
    visibleActionFlowKinds: Set<'control' | 'data' | 'energy' | 'material'>;
    setVisibleActionFlowKinds: Dispatch<SetStateAction<Set<'control' | 'data' | 'energy' | 'material'>>>;
    actionPath: string[];
    setFocusedActionId: (id: string | null) => void;
    parentViewId: string | null;
    navigateToParentView?: () => void;

    // ── Interconnection ──────────────────────────────────────────────────────
    interconnectionContainerIds: string[];
    setCollapsedInterconnectionNodes: Dispatch<SetStateAction<Set<string>>>;
    interconnectionPortDisplay: PortDisplay;
    setInterconnectionPortDisplay: Dispatch<SetStateAction<PortDisplay>>;
    interconnectionConnectionDisplay: 'summary' | 'all' | 'none';
    setInterconnectionConnectionDisplay: Dispatch<SetStateAction<'summary' | 'all' | 'none'>>;
    interconnectionBypassBindings: boolean;
    setInterconnectionBypassBindings: Dispatch<SetStateAction<boolean>>;
    saveIbdDisplay: (patch: { portDisplay?: PortDisplay; connectionDisplay?: 'summary' | 'all' | 'none' }) => void;
    interconnectionPath: string[];
    setFocusedInterconnectionId: (id: string | null) => void;
    addAnnotation: (kind: AnnotationKind) => void;
    flowAnimationEnabled: boolean;
    setFlowAnimationEnabled?: (value: boolean) => void;
    setEdges: Dispatch<SetStateAction<FlowEdge[]>>;
    interconnectionLegendOpen: boolean;
    setInterconnectionLegendOpen: Dispatch<SetStateAction<boolean>>;
    showIbdPortText: boolean;
    setShowIbdPortText?: (value: boolean) => void;
    showIbdConnectionText: boolean;
    setShowIbdConnectionText?: (value: boolean) => void;
    /** An action flow labels each flow with its item (the view's `showConnectionText`, off by default there). */
    showActionFlowItems: boolean;

    // ── State transition ─────────────────────────────────────────────────────
    setCollapsedStateNodes: Dispatch<SetStateAction<Set<string>>>;
    compositeStateIds: string[];
    statePath: string[];
    setFocusedStateId: Dispatch<SetStateAction<string | null>>;

    // ── Use case ──────────────────────────────────────────────────────────────
    useCaseDisplayLevel: number | 'all';
    setUseCaseDisplayLevel: Dispatch<SetStateAction<number | 'all'>>;
    useCaseDepth: number;
    useCaseEdgeStyle: UseCaseEdgeStyle;
    /** The view's own `styleHint` and `layoutHint`, which a change of routing or level is written beside. */
    viewStyleHint?: string;
    viewLayoutHint?: string;
    setUseCaseEdgeStyle: Dispatch<SetStateAction<UseCaseEdgeStyle>>;
    autoArrangeUseCase: () => void;
    useCaseActors: Array<{ id: string; name: string }>;
    hiddenUseCaseActorIds: Set<string>;
    setHiddenUseCaseActorIds: Dispatch<SetStateAction<Set<string>>>;

    // ── Action flow ──────────────────────────────────────────────────────────
    actionFlowMode: 'flow' | 'table';
    setActionFlowMode: (mode: 'flow' | 'table') => void;

    // ── General ──────────────────────────────────────────────────────────────
    isOutline?: boolean;
    readOnly?: boolean;
    allowedGeneralModes: readonly GeneralViewMode[];
    generalMode: GeneralViewMode;
    setGeneralMode: Dispatch<SetStateAction<GeneralViewMode>>;
    clearPositionCache: () => void;
    expandAll: () => void;
    collapseAll: () => void;
    resetLayout: () => void;
    /** How many levels the hierarchy reaches, and a way to open it to exactly N of them (a spreadsheet's outline buttons). */
    outlineDepth: number;
    /** The level the outline is open to, or 0 when the user has opened it by hand to something that is no level. */
    outlineLevel: number;
    /** Whether every branch is open, which is what the expand/collapse toggle shows. */
    allExpanded: boolean;
    setOutlineLevel: (level: number) => void;
}

const nameOf = (model: MemoModelDTO | null, id: string): string => model?.elements[id]?.name ?? id;

// ─── Base toolbar: the controls every diagram gets ─────────────────────────────

/**
 * The root of the toolbar hierarchy. `renderCommon` is the chrome every
 * diagram shares; subclasses never override its pieces except
 * `renderRouteAndAutoLayout`, which interconnection wraps in a class name hook
 * used by an onboarding tour — everything else about it is identical across
 * profiles. `renderProfileControls` is the one extension point a profile
 * fills in with its own bespoke content.
 */
export class BaseDiagramToolbar {
    get profile(): DiagramProfile { return 'standard'; }

    /** Snap-to-grid toggle. */
    protected renderGridToggle(ctx: DiagramToolbarContext): ReactNode {
        if (!ctx.supportsToolbarOperation('grid')) return null;
        return (
            <IconToggle
                icon={ctx.gridVisible ? <Icon.grid /> : <Icon.gridOff />}
                active={ctx.gridVisible}
                onClick={() => {
                    ctx.setGridVisible(visible => {
                        const next = !visible;
                        ctx.setSnapEnabled(next);
                        return next;
                    });
                }}
                title="Show or hide the canvas grid and snapping (⌘⇧G)"
            />
        );
    }

    /** Image export ("download diagram") — the one action every diagram type shares verbatim. */
    protected renderExportMenu(ctx: DiagramToolbarContext): ReactNode {
        if (!ctx.supportsToolbarOperation('export')) return null;
        return (
            <div className="memo-diagram-tools__document-action" style={{ position: 'relative' }}>
                <IconToggle
                    icon={<Icon.download />}
                    active={ctx.exportMenuOpen}
                    onClick={() => { ctx.setExportError(null); ctx.setExportMenuOpen(open => !open); }}
                    title="Download this diagram as an image"
                />
                {ctx.exportMenuOpen && (
                    <div
                        role="menu"
                        aria-label="Export diagram"
                        className="absolute z-20 rounded-lg overflow-hidden"
                        style={{
                            top: 'calc(100% + 6px)', left: 0, minWidth: 128,
                            background: '#FFFFFF', border: '1px solid #E2E1DB',
                            boxShadow: '0 4px 14px rgba(0,0,0,0.12)',
                        }}
                    >
                        {(['png', 'svg', 'pdf'] as const).map(format => (
                            <button
                                key={format}
                                role="menuitem"
                                onClick={() => { void ctx.downloadDiagram(format); }}
                                disabled={ctx.exportBusy !== null}
                                className="w-full text-left px-3 py-1.5 text-xs font-medium"
                                style={{
                                    background: '#FFFFFF', color: '#374151', border: 0,
                                    cursor: ctx.exportBusy ? 'default' : 'pointer',
                                }}
                            >
                                {format.toUpperCase()}
                            </button>
                        ))}
                    </div>
                )}
                {ctx.exportError && (
                    <div
                        role="alert"
                        className="absolute z-20 rounded-lg px-3 py-1.5 text-xs"
                        style={{
                            top: 'calc(100% + 6px)', left: 0, minWidth: 200,
                            background: '#FEF2F2', color: '#B91C1C', border: '1px solid #FECACA',
                        }}
                    >
                        Export failed: {ctx.exportError}
                    </div>
                )}
            </div>
        );
    }

    /** Re-route connectors + recalculate layout. Interconnection wraps this in
     *  a class name an onboarding tour anchors on — see the override below. */
    protected renderRouteAndAutoLayout(ctx: DiagramToolbarContext): ReactNode {
        return (
            <>
                {ctx.supportsToolbarOperation('route') && (
                    <IconToggle
                        icon={<Icon.tidy />}
                        active={false}
                        onClick={ctx.tidyConnectors}
                        title="Re-route connectors: redraw every connector around the boxes, keeping the boxes where they are. Asks before replacing bends you drew by hand."
                    />
                )}
                {ctx.selectedDiagramId && ctx.supportsToolbarOperation('autoLayout') && (
                    <IconToggle
                        icon={<Icon.arrange />}
                        active={ctx.autoLayoutEnabled}
                        onClick={async () => {
                            if (ctx.autoLayoutEnabled) {
                                ctx.markManualLayout();
                            } else {
                                if (!await confirmDialog({
                                    title: 'Recalculate the layout?', confirmLabel: 'Recalculate',
                                    message: 'This replaces saved manual positions and hand-routed connectors for this diagram.',
                                })) return;
                                const previous = currentLayout(ctx.selectedDiagramId!);
                                const layout: DiagramLayout = {
                                    nodes: {}, edges: {}, canvas: { ...previous?.canvas, autoLayout: true },
                                };
                                ctx.mergeDiagramLayouts({ [ctx.selectedDiagramId!]: layout });
                                sendDiagramLayoutUpdate(ctx.selectedDiagramId!, layout);
                                ctx.setRelayoutNonce(value => value + 1);
                            }
                        }}
                        title={ctx.autoLayoutEnabled
                            ? 'Auto layout is on. Drag an item to preserve a manual layout.'
                            : 'Auto layout: rearrange the boxes too. Replaces saved manual positions after confirmation.'}
                    />
                )}
            </>
        );
    }

    /** A caption over a group of tiles, spanning the dock's two columns. */
    protected renderCaption(title: string): ReactNode {
        return <div className="memo-diagram-tools__caption">{title}</div>;
    }

    /** Whether this profile draws its connectors in a way the person can change (use case and context do). */
    protected get routesEdges(): boolean { return false; }

    /** How connectors are drawn, as one tile that steps through the ways: the icon is the way in use. */
    protected renderEdgeRouting(ctx: DiagramToolbarContext): ReactNode {
        if (!this.routesEdges || !ctx.supportsToolbarOperation('edgeRouting')) return null;
        const order: UseCaseEdgeStyle[] = ['straight', 'elbow', 'rounded', 'curved', 'arc'];
        const names: Record<UseCaseEdgeStyle, string> = { straight: 'Straight', elbow: 'Orthogonal', rounded: 'Rounded', curved: 'Curved', arc: 'Arc' };
        const icons: Record<UseCaseEdgeStyle, ReactNode> = {
            straight: <Icon.routeStraight />, elbow: <Icon.routeOrthogonal />, rounded: <Icon.routeRounded />,
            curved: <Icon.routeCurved />, arc: <Icon.routeArc />,
        };
        const current = ctx.useCaseEdgeStyle;
        const next = order[(order.indexOf(current) + 1) % order.length];
        return (
            <IconToggle
                icon={icons[current]}
                active={current !== 'straight'}
                onClick={() => {
                    ctx.setUseCaseEdgeStyle(next);
                    // The choice belongs to the view, so it is written into the view's own hint and is there after a reload.
                    if (ctx.selectedDiagramId) {
                        void saveViewDisplay(ctx.selectedDiagramId, { styleHint: withViewHint(ctx.viewStyleHint, 'edge', edgeHintValue(next)) }).catch(() => undefined);
                    }
                }}
                title={`Connector routing: ${names[current]}. Click for ${names[next]}.`}
            />
        );
    }

    /** Layout: how the picture is arranged. Grid and snapping, auto layout, re-route, and connector routing. */
    renderCommon(ctx: DiagramToolbarContext): ReactNode {
        return (
            <>
                {this.renderCaption('Layout')}
                {this.renderGridToggle(ctx)}
                {this.renderRouteAndAutoLayout(ctx)}
                {this.renderEdgeRouting(ctx)}
            </>
        );
    }

    /** Export: taking the diagram out as an image. Last in the dock, after the source controls. */
    renderExport(ctx: DiagramToolbarContext): ReactNode {
        if (!ctx.supportsToolbarOperation('export')) return null;
        return (
            <>
                {this.renderCaption('Export')}
                {this.renderExportMenu(ctx)}
            </>
        );
    }

    /** Extension point: a profile's own bespoke controls, rendered right after
     *  the common route/auto-layout controls. Empty by default — sequence,
     *  context, and standard render nothing beyond the common chrome. Public
     *  (not protected) because DiagramCanvas renders it directly, ahead of the
     *  source-editor slot that sits between it and `renderTrailingProfileControls`. */
    renderProfileControls(_ctx: DiagramToolbarContext): ReactNode { return null; }

    /**
     * Second extension point, rendered after the dock's fixed source-editor
     * slot. Only interconnection uses it (its annotation/legend/caption
     * toggles sit after that slot today); everything else is empty. Kept
     * separate from `renderProfileControls` rather than merged ahead of the
     * slot, because the dock is a CSS grid with `grid-auto-flow: dense` —
     * moving these controls earlier in DOM order could repack them into
     * different cells, a purely cosmetic reshuffle this refactor should not
     * cause as a side effect.
     */
    renderTrailingProfileControls(_ctx: DiagramToolbarContext): ReactNode { return null; }

    /** Full toolbar content, for a caller that has no fixed slot to interleave
     *  (DiagramCanvas instead calls the pieces individually — see above). */
    render(ctx: DiagramToolbarContext): ReactNode {
        return (
            <>
                {this.renderCommon(ctx)}
                {this.renderProfileControls(ctx)}
                {this.renderTrailingProfileControls(ctx)}
                {this.renderExport(ctx)}
            </>
        );
    }
}

// ─── Action flow ────────────────────────────────────────────────────────────────

/** Swimlane, hierarchy, nesting, direction, legend, filter, and drill-down
 *  controls (KK-4) — the iOS-style grouped cluster unique to action flow. */
export class ActionFlowToolbar extends BaseDiagramToolbar {
    override get profile(): DiagramProfile { return 'actionflow'; }

    override renderProfileControls(ctx: DiagramToolbarContext): ReactNode {
        if (!ctx.supportsToolbarOperation('flowSwimlanes')) return null;
        const modes = (
            <>
                <IconToggle icon={<Icon.modeGraph />} label="Flow" active={ctx.actionFlowMode === 'flow'}
                    onClick={() => ctx.setActionFlowMode('flow')} title="Flow: the steps drawn in the order they run" />
                <IconToggle icon={<Icon.modeTable />} label="Table" active={ctx.actionFlowMode === 'table'}
                    onClick={() => ctx.setActionFlowMode('table')} title="Table: one row per step, where steps and links can be added" />
            </>
        );
        // The rest of the controls arrange the drawing, which the table replaces.
        if (ctx.actionFlowMode === 'table') return modes;
        return (
            <>
                {modes}
                {/* Display toggles: grid (above) + swimlanes read as one group */}
                <IconToggle
                    icon={ctx.swimlanesOn ? <Icon.lanes /> : <Icon.lanesOff />}
                    active={ctx.swimlanesOn}
                    onClick={() => ctx.setSwimlanesOn(s => !s)}
                    title="Toggle allocation swimlanes"
                />
                {ctx.swimlanesOn && (
                    <LanePicker
                        grouping={ctx.actionFlowLaneGrouping}
                        onGrouping={ctx.setActionFlowLaneGrouping}
                        style={ctx.actionFlowLaneStyle}
                        onStyle={ctx.setActionFlowLaneStyle}
                        counts={ctx.actionFlowLaneCounts}
                        hasStages={ctx.actionFlowHasStages}
                        trigger={(open, toggle) => (
                            <IconToggle
                                icon={<Icon.lanes />}
                                label={ctx.actionFlowToolbarPlacement === 'left' ? undefined : 'Group'}
                                active={open || ctx.actionFlowLaneGrouping !== 'allocation' || ctx.actionFlowLaneStyle === 'boxes'}
                                onClick={toggle}
                                title="Choose how lanes are grouped and drawn"
                            />
                        )}
                    />
                )}
                {ctx.supportsToolbarOperation('flowHierarchy') && ctx.swimlanesOn && ctx.actionFlowLaneGrouping === 'allocation' && ctx.actionFlowDisplayLevels.length > 0 && (() => {
                    // One tile that steps through the levels, the tile saying which one is showing.
                    const levels = ['all', ...ctx.actionFlowDisplayLevels] as Array<ActionFlowDisplayLevel>;
                    const current = ctx.actionFlowDisplayLevel;
                    const next = levels[(levels.indexOf(current) + 1) % levels.length];
                    const name = (level: ActionFlowDisplayLevel) => level === 'all' ? 'all levels' : `level ${level}`;
                    return (
                        <IconToggle
                            icon={<Icon.level text={current === 'all' ? 'All' : `L${current}`} />}
                            active={current !== 'all'}
                            onClick={() => ctx.setActionFlowDisplayLevel(next)}
                            title={`Responsibility hierarchy: ${name(current)}. Click for ${name(next)}.`}
                        />
                    );
                })()}

                <ToolbarSep hidden={ctx.actionFlowToolbarPlacement === 'left'} />

                {/* How an expanded composite action shows its steps */}
                {ctx.supportsToolbarOperation('flowNesting') && <IconToggle
                    icon={ctx.actionFlowNesting === 'flat' ? <Icon.split /> : <Icon.rectangle />}
                    active={ctx.actionFlowNesting === 'nested'}
                    onClick={() => ctx.setActionFlowNesting(current => current === 'flat' ? 'nested' : 'flat')}
                    title={ctx.actionFlowNesting === 'flat'
                        ? 'Steps: inline. Click to show nested steps.'
                        : 'Steps: nested. Click to show inline steps.'}
                />}

                <ToolbarSep hidden={ctx.actionFlowToolbarPlacement === 'left'} />

                {/* Reading direction — segmented control */}
                {ctx.supportsToolbarOperation('flowDirection') && <IconToggle
                    icon={ctx.actionFlowDirection === 'horizontal' ? <Icon.arrowRight /> : <Icon.arrowDown />}
                    active={ctx.actionFlowDirection === 'vertical'}
                    onClick={() => ctx.changeActionFlowDirection(ctx.actionFlowDirection === 'horizontal' ? 'vertical' : 'horizontal')}
                    title={ctx.actionFlowDirection === 'horizontal'
                        ? 'Flow direction: left to right. Click for top to bottom.'
                        : 'Flow direction: top to bottom. Click for left to right.'}
                />}

                <ToolbarSep hidden={ctx.actionFlowToolbarPlacement === 'left'} />

                {ctx.supportsToolbarOperation('flowLegend') && <IconToggle
                    icon={<Icon.lanes />}
                    active={ctx.actionFlowLegendOpen}
                    onClick={() => ctx.setActionFlowLegendOpen(open => !open)}
                    title={ctx.actionFlowLegendOpen ? 'Hide flow legend' : 'Show flow legend'}
                />}
                {ctx.supportsToolbarOperation('flowLegend') && ctx.actionFlowLegendOpen && (
                    <IconToggle
                        icon={ctx.actionFlowLegendPlacement === 'overlay' ? <Icon.overlay /> : <Icon.arrowUp />}
                        active={ctx.actionFlowLegendPlacement === 'above'}
                        onClick={() => ctx.setActionFlowLegendPlacement(current => current === 'overlay' ? 'above' : 'overlay')}
                        title={ctx.actionFlowLegendPlacement === 'overlay'
                            ? 'Legend over diagram. Click to place it above.'
                            : 'Legend above diagram. Click to overlay it.'}
                    />
                )}

                <ToolbarSep hidden={ctx.actionFlowToolbarPlacement === 'left'} />

                {/* Tree state — clustered expand / collapse */}
                <IconToggle
                    icon={<Icon.expand />}
                    title="Expand all sub-actions"
                    onClick={() => ctx.setExpandedActionNodes(new Set(
                        Object.values(ctx.model?.elements ?? {})
                            .map(element => element.parentAction)
                            .filter((id): id is string => Boolean(id)),
                    ))}
                />
                <IconToggle
                    icon={<Icon.collapse />}
                    title="Collapse all sub-actions"
                    onClick={() => ctx.setExpandedActionNodes(new Set())}
                />

                <ToolbarSep hidden={ctx.actionFlowToolbarPlacement === 'left'} />

                {/* Connection filter */}
                {ctx.supportsToolbarOperation('flowFilters') && <ActionFlowFilterMenu ctx={ctx} />}
                {ctx.selectedDiagramId && (
                    <>
                        <IconToggle icon={<Icon.code />} active={ctx.showActionFlowItems}
                            label={ctx.actionFlowToolbarPlacement === 'left' ? undefined : 'Items'}
                            onClick={() => { void saveViewDisplay(ctx.selectedDiagramId!, { showConnectionText: !ctx.showActionFlowItems }).catch(() => undefined); }}
                            title={ctx.showActionFlowItems ? 'Hide the item each flow carries' : 'Show the item each flow carries'} />
                        <IconToggle icon={ctx.interconnectionConnectionDisplay === 'none' ? <Icon.minus /> : <Icon.arrowRight />}
                            active={ctx.interconnectionConnectionDisplay !== 'none'}
                            label={ctx.actionFlowToolbarPlacement === 'left' ? undefined : 'Connectors'}
                            onClick={() => ctx.setInterconnectionConnectionDisplay(current => {
                                const next = current === 'none' ? 'all' : 'none';
                                ctx.saveIbdDisplay({ connectionDisplay: next });
                                return next;
                            })}
                            title={ctx.interconnectionConnectionDisplay === 'none' ? 'Show the flows and successions' : 'Hide the flows and successions'} />
                    </>
                )}
                {/* Drill-down: the ↳ button on a composite action, or double-click */}
                <DrillBreadcrumb
                    path={ctx.actionPath}
                    nameOf={id => nameOf(ctx.model, id)}
                    onFocus={ctx.setFocusedActionId}
                    rootLabel="Back to the whole action flow"
                />
            </>
        );
    }
}

/** The connection-category filter popover — split out only because it owns
 *  its own open/close state via a hook, which a plain method cannot. */
function ActionFlowFilterMenu({ ctx }: { ctx: DiagramToolbarContext }) {
    return (
        <div style={{ position: 'relative' }}>
            <IconToggle
                icon={<Icon.filter />}
                active={ctx.flowFiltersOpen}
                badge={`${ctx.visibleActionFlowKinds.size}/4`}
                fullWidth={false}
                onClick={() => ctx.setFlowFiltersOpen(open => !open)}
                title="Choose which modeled connection categories are visible"
            />
            {ctx.flowFiltersOpen && (
                <div
                    className="absolute p-3 rounded-lg"
                    style={{
                        width: 264,
                        ...(ctx.actionFlowToolbarPlacement === 'left'
                            ? { top: 0, left: 'calc(100% + 8px)' }
                            : { top: 'calc(100% + 8px)', right: 0 }),
                        background: '#FFFFFF', border: '1px solid #D1D5DB', boxShadow: '0 8px 24px rgba(0,0,0,0.14)', zIndex: 30,
                    }}
                >
                    <div style={{ color: '#1F2937', fontWeight: 700, fontSize: 11 }}>Show connection categories</div>
                    <div style={{ color: '#6B7280', fontSize: 11, lineHeight: 1.4, marginTop: 3, marginBottom: 8 }}>
                        Changes this diagram view only; the SysML model is not modified.
                    </div>
                    {(['control', 'data', 'energy', 'material'] as const).map(kind => {
                        const shown = ctx.visibleActionFlowKinds.has(kind);
                        const color = kind === 'control' ? '#4B5563' : kind === 'data' ? '#3498DB' : kind === 'energy' ? '#D97706' : '#16A34A';
                        return (
                            <button
                                key={kind}
                                role="switch"
                                aria-checked={shown}
                                onClick={() => ctx.setVisibleActionFlowKinds(previous => {
                                    const next = new Set(previous);
                                    if (next.has(kind)) next.delete(kind); else next.add(kind);
                                    return next;
                                })}
                                className="w-full flex items-center justify-between px-1 py-1.5 rounded"
                                style={{ color: '#374151', textTransform: 'capitalize' }}
                                title={`${shown ? 'Hide' : 'Show'} ${kind} connections`}
                            >
                                <span className="flex items-center gap-2"><span style={{ width: 9, height: 9, borderRadius: '50%', background: color }} />{kind}</span>
                                <span aria-hidden="true" style={{ width: 32, height: 18, borderRadius: 9, background: shown ? '#2563EB' : '#D1D5DB', padding: 2, transition: 'background 160ms ease' }}>
                                    <span style={{ display: 'block', width: 14, height: 14, borderRadius: '50%', background: '#FFFFFF', boxShadow: '0 1px 2px rgba(0,0,0,0.22)', transform: shown ? 'translateX(14px)' : 'translateX(0)', transition: 'transform 160ms ease' }} />
                                </span>
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

// ─── Interconnection ────────────────────────────────────────────────────────────

/** Expand/collapse, port/connection display, drill-down, annotations, and
 *  flow-animation/legend/caption toggles (KK-3) — everything specific to the
 *  IBD/parametric canvas. */
export class InterconnectionToolbar extends BaseDiagramToolbar {
    override get profile(): DiagramProfile { return 'interconnection'; }

    /** Interconnection wraps route/auto-layout in a class name an onboarding
     *  tour anchors on; every other view gets the base's plain version. */
    protected override renderRouteAndAutoLayout(ctx: DiagramToolbarContext): ReactNode {
        return (
            <div className="memo-diagram-tools__layout-reset" style={{ display: 'contents' }}>
                {super.renderRouteAndAutoLayout(ctx)}
            </div>
        );
    }

    override renderProfileControls(ctx: DiagramToolbarContext): ReactNode {
        return (
            <>
                {ctx.ibdRoutingControls}

                {ctx.supportsToolbarOperation('expandCollapse') && (
                    <>
                        <ToolbarSep hidden={ctx.actionFlowToolbarPlacement === 'left'} />
                        <div className="memo-diagram-tools__layout-reset" style={{ display: 'contents' }}>
                            <IconButton
                                icon={<Icon.expand />}
                                onClick={() => ctx.setCollapsedInterconnectionNodes(new Set())}
                                title="Expand all parts" ariaLabel="Expand all"
                            />
                            <IconButton
                                icon={<Icon.collapse />}
                                onClick={() => ctx.setCollapsedInterconnectionNodes(new Set(ctx.interconnectionContainerIds))}
                                title="Collapse all parts" ariaLabel="Collapse all"
                            />
                        </div>
                        {ctx.supportsToolbarOperation('interconnectionPorts') && ctx.supportsToolbarOperation('interconnectionConnections') && ctx.actionFlowToolbarPlacement === 'left' ? (
                            <>
                                <IconToggle
                                    icon={ctx.interconnectionPortDisplay === 'all' ? <Icon.ports /> : ctx.interconnectionPortDisplay === 'ports' ? <Icon.rectangle /> : <Icon.minus />}
                                    active={ctx.interconnectionPortDisplay !== 'none'}
                                    onClick={() => ctx.setInterconnectionPortDisplay(current => { const next = current === 'all' ? 'ports' : current === 'ports' ? 'none' : 'all'; ctx.saveIbdDisplay({ portDisplay: next }); return next; })}
                                    title={ctx.interconnectionPortDisplay === 'all'
                                        ? 'Ports: nested. Click for top-level ports.'
                                        : ctx.interconnectionPortDisplay === 'ports'
                                            ? 'Ports: top-level only. Click to hide ports.'
                                            : 'Ports: hidden. Click to show nested ports.'}
                                />
                                <IconToggle
                                    icon={ctx.interconnectionConnectionDisplay === 'summary' ? <Icon.tidy /> : ctx.interconnectionConnectionDisplay === 'all' ? <Icon.lanes /> : <Icon.minus />}
                                    active={ctx.interconnectionConnectionDisplay !== 'none'}
                                    onClick={() => ctx.setInterconnectionConnectionDisplay(current => { const next = current === 'summary' ? 'all' : current === 'all' ? 'none' : 'summary'; ctx.saveIbdDisplay({ connectionDisplay: next }); return next; })}
                                    title={ctx.interconnectionConnectionDisplay === 'summary'
                                        ? 'Connections: summary. Click to show all.'
                                        : ctx.interconnectionConnectionDisplay === 'all'
                                            ? 'Connections: all. Click to hide them.'
                                            : 'Connections: hidden. Click for summary.'}
                                />
                                <IconToggle
                                    icon={<Icon.bypass />}
                                    active={ctx.interconnectionBypassBindings}
                                    onClick={() => ctx.setInterconnectionBypassBindings(current => !current)}
                                    title={ctx.interconnectionBypassBindings
                                        ? 'Delegates bypassed: connecting directly to underlying parts. Click to show delegate intermediaries.'
                                        : 'Bypass binding/delegate nodes: connect directly to underlying parts and hide pure intermediaries.'}
                                />
                            </>
                        ) : (
                            <>
                                <span style={{ color: '#9CA3AF', fontSize: 11, fontWeight: 600 }}>Ports</span>
                                <Segmented
                                    value={ctx.interconnectionPortDisplay}
                                    onChange={value => { ctx.setInterconnectionPortDisplay(value); ctx.saveIbdDisplay({ portDisplay: value }); }}
                                    options={[
                                        { value: 'all', label: 'Nested', title: 'Show ports and their nested ports' },
                                        { value: 'ports', label: 'Top', title: 'Show top-level ports only (nested connectors lift to the parent port)' },
                                        { value: 'none', label: 'Off', title: 'Hide ports; connectors run part to part' },
                                    ]}
                                />
                                <span style={{ color: '#9CA3AF', fontSize: 11, fontWeight: 600 }}>Connections</span>
                                <Segmented
                                    value={ctx.interconnectionConnectionDisplay}
                                    onChange={value => { ctx.setInterconnectionConnectionDisplay(value); ctx.saveIbdDisplay({ connectionDisplay: value }); }}
                                    options={[
                                        { value: 'summary', label: 'Summary', title: 'Show focused-subsystem boundary flows and bundle repeated rendered endpoint pairs' },
                                        { value: 'all', label: 'All', title: 'Show every model connector' },
                                        { value: 'none', label: 'Off', title: 'Hide connectors while inspecting block structure' },
                                    ]}
                                />
                                <IconToggle
                                    icon={<Icon.bypass />}
                                    label={ctx.interconnectionBypassBindings ? 'Direct' : 'Delegates'}
                                    active={ctx.interconnectionBypassBindings}
                                    onClick={() => ctx.setInterconnectionBypassBindings(current => !current)}
                                    title={ctx.interconnectionBypassBindings
                                        ? 'Delegates bypassed: connecting directly to underlying parts. Click to show delegate intermediaries.'
                                        : 'Bypass binding/delegate nodes: connect directly to underlying parts and hide pure intermediaries.'}
                                />
                            </>
                        )}
                        {/* Drill-down breadcrumb (double-click a part to descend) */}
                        <DrillBreadcrumb
                            path={ctx.interconnectionPath}
                            nameOf={id => nameOf(ctx.model, id)}
                            onFocus={ctx.setFocusedInterconnectionId}
                            rootLabel="Back to the whole diagram"
                        />
                    </>
                )}
            </>
        );
    }

    /** Annotation/flow-animation/legend/caption toggles. These render after
     *  the dock's fixed source-editor slot in the original layout — see the
     *  base class doc for why that split is preserved rather than folded in
     *  above. */
    override renderTrailingProfileControls(ctx: DiagramToolbarContext): ReactNode {
        if (!ctx.selectedDiagramId) return null;
        return (
            <>
                {ctx.actionFlowToolbarPlacement !== 'left' && <span style={{ color: '#E5E5E0' }}>|</span>}
                <IconButton icon={<Icon.plus />} onClick={() => ctx.addAnnotation('note')}
                    title="Add an editable note" ariaLabel="Add note" />
                <IconToggle icon={<Icon.flowAnim />} active={ctx.flowAnimationEnabled}
                    onClick={() => {
                        const next = !ctx.flowAnimationEnabled;
                        ctx.setFlowAnimationEnabled?.(next);
                        void saveViewDisplay(ctx.selectedDiagramId!, { flowAnimation: next }).catch(() => undefined);
                        ctx.setEdges(current => current.map(edge => ({
                            ...edge,
                            data: { ...edge.data, flowAnimation: next },
                        })));
                    }} title="Toggle animated source-to-target flow" />
                <IconToggle icon={<Icon.legend />} active={ctx.interconnectionLegendOpen}
                    onClick={() => ctx.setInterconnectionLegendOpen(open => !open)} title="Show or hide the IBD notation legend" />
                <IconToggle icon={<Icon.portLabel />} active={ctx.showIbdPortText}
                    onClick={() => {
                        const next = !ctx.showIbdPortText;
                        ctx.setShowIbdPortText?.(next);
                        void saveViewDisplay(ctx.selectedDiagramId!, { showPortText: next }).catch(() => undefined);
                    }}
                    title="Show or hide port captions" />
                <IconToggle icon={<Icon.edgeLabel />} active={ctx.showIbdConnectionText}
                    onClick={() => {
                        const next = !ctx.showIbdConnectionText;
                        ctx.setShowIbdConnectionText?.(next);
                        void saveViewDisplay(ctx.selectedDiagramId!, { showConnectionText: next }).catch(() => undefined);
                    }}
                    title="Show or hide connector labels" />
            </>
        );
    }
}

// ─── State transition ───────────────────────────────────────────────────────────

/** Expand/collapse every composite state, and the drill-down breadcrumb. */
export class StateTransitionToolbar extends BaseDiagramToolbar {
    override get profile(): DiagramProfile { return 'statetransition'; }

    override renderProfileControls(ctx: DiagramToolbarContext): ReactNode {
        if (!ctx.supportsToolbarOperation('expandCollapse')) return null;
        return (
            <>
                <ToolbarSep />
                <IconButton
                    icon={<Icon.expand />}
                    onClick={() => ctx.setCollapsedStateNodes(new Set())}
                    title="Show all substates" ariaLabel="Expand all substates"
                />
                <IconButton
                    icon={<Icon.collapse />}
                    onClick={() => ctx.setCollapsedStateNodes(new Set(ctx.compositeStateIds))}
                    title="Fold every composite state" ariaLabel="Collapse all substates"
                />
                {/* Drill-down: the ↳ button on a composite state, or double-click */}
                <DrillBreadcrumb
                    path={ctx.statePath}
                    nameOf={id => nameOf(ctx.model, id)}
                    onFocus={ctx.setFocusedStateId}
                    rootLabel="Back to the whole machine"
                />
            </>
        );
    }
}

// ─── Use case ────────────────────────────────────────────────────────────────────

/** Hierarchy level, connector routing style, auto-arrange, and the
 *  hide-related-use-cases actor picker (KK-7). */
export class UseCaseToolbar extends BaseDiagramToolbar {
    override get profile(): DiagramProfile { return 'usecase'; }
    protected override get routesEdges(): boolean { return true; }

    override renderProfileControls(ctx: DiagramToolbarContext): ReactNode {
        if (!ctx.supportsToolbarOperation('useCaseOptions')) return null;
        return (
            <>
                <span style={{ color: '#E5E5E0' }}>|</span>
                {(() => {
                    // One tile that steps through the levels, the tile saying which one is showing.
                    const levels: Array<'all' | number> = ['all', ...Array.from({ length: ctx.useCaseDepth + 1 }, (_, level) => level)];
                    const current = ctx.useCaseDisplayLevel;
                    const next = levels[(levels.indexOf(current) + 1) % levels.length];
                    const name = (level: 'all' | number) => level === 'all' ? 'all levels' : `level ${level}`;
                    return (
                        <IconToggle
                            icon={<Icon.level text={current === 'all' ? 'All' : `L${current}`} />}
                            active={current !== 'all'}
                            onClick={() => {
                                ctx.setUseCaseDisplayLevel(next);
                                if (ctx.selectedDiagramId) {
                                    void saveViewDisplay(ctx.selectedDiagramId, { layoutHint: withViewHint(ctx.viewLayoutHint, 'level', String(next)) }).catch(() => undefined);
                                }
                            }}
                            title={`Use case hierarchy: ${name(current)}. Click for ${name(next)}.`}
                        />
                    );
                })()}
                <button onClick={ctx.autoArrangeUseCase}
                    className="px-2 py-0.5 text-xs font-semibold rounded"
                    style={{ color: '#047857', background: '#ECFDF5', border: '1px solid #A7F3D0' }}
                    title="Reapply the constrained hierarchy layout and obstacle-aware routes">
                    Auto arrange
                </button>
                {ctx.useCaseActors.length > 0 && (
                    <details className="relative">
                        <summary className="px-2 py-0.5 text-xs font-semibold rounded cursor-pointer"
                            style={{ color: '#374151', background: '#FFFFFF', border: '1px solid #D1D5DB' }}>
                            Actors{ctx.hiddenUseCaseActorIds.size ? `: ${ctx.hiddenUseCaseActorIds.size} hidden` : ''}
                        </summary>
                        <div className="absolute top-7 left-0 z-30 min-w-48 p-2 rounded shadow-lg"
                            style={{ background: '#FFFFFF', border: '1px solid #D1D5DB' }}>
                            <div className="mb-1 text-xs" style={{ color: '#64748B' }}>Hide related use cases</div>
                            {ctx.useCaseActors.map(actor => <label key={actor.id} className="flex items-center gap-2 py-1 text-xs" style={{ color: '#374151' }}>
                                <input type="checkbox" checked={ctx.hiddenUseCaseActorIds.has(actor.id)}
                                    onChange={() => ctx.setHiddenUseCaseActorIds(previous => {
                                        const next = new Set(previous);
                                        if (next.has(actor.id)) next.delete(actor.id); else next.add(actor.id);
                                        return next;
                                    })} />
                                {actor.name}
                            </label>)}
                        </div>
                    </details>
                )}
            </>
        );
    }
}

// ─── General ─────────────────────────────────────────────────────────────────────

/** The tree/containment/graph mode switcher (KK-2), plus expand/collapse and
 *  reset-layout once a hierarchy mode is active. */
export class GeneralToolbar extends BaseDiagramToolbar {
    override get profile(): DiagramProfile { return 'general'; }

    /** The modes are named, never icon-only: an icon cannot tell a tree from nested containment. */
    private static readonly MODES: ReadonlyArray<{ value: GeneralViewMode; label: string; icon: ReactNode; title: string }> = [
        { value: 'graph', label: 'Graph', icon: <Icon.modeGraph />, title: 'Graph: blocks with their relationships' },
        { value: 'tree', label: 'Tree', icon: <Icon.modeTree />, title: 'Decomposition tree: each block above its parts' },
        { value: 'containment', label: 'Nested', icon: <Icon.modeNested />, title: 'Containment: parts drawn inside their whole' },
        { value: 'table', label: 'Table', icon: <Icon.modeTable />, title: 'Table: one row per block, with collapsible rows' },
    ];

    /** The modes, the outline controls and the layout reset, in the same toolbar as every other diagram's controls.
     *  The mode tiles carry their names: the side dock shows the icons, the top strip shows the words as well. */
    override renderProfileControls(ctx: DiagramToolbarContext): ReactNode {
        if (!ctx.supportsToolbarOperation('generalMode')) return null;
        const options = GeneralToolbar.MODES.filter(mode => ctx.allowedGeneralModes.includes(mode.value));
        const hierarchical = ctx.generalMode !== 'graph';
        const levels = Array.from({ length: ctx.outlineDepth }, (_, index) => index + 1);
        return (
            <>
                {options.map(({ value, label, icon, title }) => (
                    <IconToggle key={value} icon={icon} label={label} title={title} active={ctx.generalMode === value}
                        onClick={() => { ctx.setGeneralMode(value); ctx.clearPositionCache(); }} />
                ))}
                {hierarchical && (
                    <>
                        {this.renderCaption('Outline')}
                        <IconToggle icon={ctx.allExpanded ? <Icon.rowsCollapse /> : <Icon.rowsExpand />}
                            label={ctx.allExpanded ? 'Collapse all' : 'Expand all'} active={ctx.allExpanded}
                            onClick={ctx.allExpanded ? ctx.collapseAll : ctx.expandAll}
                            title={ctx.allExpanded ? 'Every branch is open. Click to close them back to the root.' : 'Open every branch'} />
                        {levels.length > 1 && (
                            <div style={{ gridColumn: '1 / -1' }}>
                                <ToolbarSelect ariaLabel="Level" value={ctx.outlineLevel ? String(ctx.outlineLevel) : 'custom'}
                                    title={ctx.isOutline ? 'Levels below the root' : 'Show the outline down to this level (Level 1 is the root only)'}
                                    options={[
                                        ...(ctx.outlineLevel ? [] : [{ value: 'custom', label: 'Custom' }]),
                                        ...levels.map(level => ({ value: String(level), label: ctx.isOutline
                                            ? level === 1 ? 'Root only' : `Level ${level - 1}`
                                            : `Level ${level}` })),
                                    ]}
                                    onChange={value => { if (value !== 'custom') ctx.setOutlineLevel(Number(value)); }} />
                            </div>
                        )}
                    </>
                )}
                {!ctx.readOnly && ctx.generalMode === 'tree' && (
                    <IconButton icon={<Icon.arrange />} label="Reset layout" onClick={ctx.resetLayout}
                        title="Re-lay the tree out from scratch" ariaLabel="Reset layout" />
                )}
            </>
        );
    }
}

// ── Resolution ────────────────────────────────────────────────────────────────

/** The toolbar type used across the app is the base class; every subclass is
 *  assignable to it. */
export type DiagramToolbar = BaseDiagramToolbar;

export const baseDiagramToolbar = new BaseDiagramToolbar();
const actionFlowToolbar = new ActionFlowToolbar();
const interconnectionToolbar = new InterconnectionToolbar();
const stateTransitionToolbar = new StateTransitionToolbar();
/** The context diagram: its spokes can be drawn straight or bent, from the Layout group. */
export class ContextToolbar extends BaseDiagramToolbar {
    override get profile(): DiagramProfile { return 'context'; }
    protected override get routesEdges(): boolean { return true; }
}

const useCaseToolbar = new UseCaseToolbar();
const contextToolbar = new ContextToolbar();
const generalToolbar = new GeneralToolbar();

/**
 * Resolve a diagram's toolbar from its DiagramProfile (see ../diagram-profile.ts).
 * Sequence and standard have no bespoke controls today, so they get
 * the base toolbar directly rather than an empty subclass.
 */
export function resolveDiagramToolbar(profile: DiagramProfile): DiagramToolbar {
    switch (profile) {
        case 'actionflow': return actionFlowToolbar;
        case 'interconnection': return interconnectionToolbar;
        case 'statetransition': return stateTransitionToolbar;
        case 'usecase': return useCaseToolbar;
        case 'context': return contextToolbar;
        case 'general': return generalToolbar;
        default: return baseDiagramToolbar;
    }
}
