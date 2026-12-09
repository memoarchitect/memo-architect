// @vitest-environment jsdom
//
// ─── Toolbar hierarchy: resolution + smoke render ───────────────────────────
//
// Mirrors the coverage style of diagram/__tests__/renderer-selection.test.ts:
// resolveDiagramToolbar picks the right class per DiagramProfile, and every
// toolbar renders without throwing given a minimal context — the class
// hierarchy replaced ~500 lines of inline JSX moved verbatim, so the
// regression this guards against is "a profile's controls silently stopped
// rendering" more than any particular pixel.

import { describe, it, expect, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { createElement } from 'react';
import { act } from 'react-dom/test-utils';
import {
    BaseDiagramToolbar, ActionFlowToolbar, InterconnectionToolbar,
    StateTransitionToolbar, UseCaseToolbar, ContextToolbar, GeneralToolbar,
    resolveDiagramToolbar, type DiagramToolbarContext,
} from '../diagram-toolbar';

/** A minimal, all-fields-present context. Every profile's render is exercised
 *  with flags set so its bespoke branch actually renders (open menus, active
 *  toggles), not just its empty/closed state. */
function makeContext(overrides: Partial<DiagramToolbarContext> = {}): DiagramToolbarContext {
    const noop = () => {};
    return {
        model: null,
        selectedDiagramId: 'diag-1',
        viewKind: 'general',
        supportsToolbarOperation: () => true,

        gridVisible: true, setGridVisible: noop, setSnapEnabled: noop,

        exportMenuOpen: true, setExportMenuOpen: noop,
        exportBusy: null, exportError: null, setExportError: noop,
        downloadDiagram: async () => {},

        tidyConnectors: noop, autoLayoutEnabled: true, markManualLayout: noop,
        mergeDiagramLayouts: noop, setRelayoutNonce: noop,

        swimlanesOn: true, setSwimlanesOn: noop, actionFlowHasStages: true,
        actionFlowLaneGrouping: 'stage', actionFlowLaneStyle: 'lanes', setActionFlowLaneStyle: noop, actionFlowLaneCounts: { allocation: 2, stage: 3, 'allocation-stage': 4 }, setActionFlowLaneGrouping: noop,
        actionFlowDisplayLevels: [1, 2], actionFlowLevelsOpen: true, setActionFlowLevelsOpen: noop,
        actionFlowDisplayLevel: 'all', setActionFlowDisplayLevel: noop,
        actionFlowToolbarPlacement: 'left',
        actionFlowNesting: 'nested', setActionFlowNesting: noop,
        actionFlowDirection: 'horizontal', changeActionFlowDirection: noop,
        actionFlowLegendOpen: true, setActionFlowLegendOpen: noop,
        actionFlowLegendPlacement: 'overlay', setActionFlowLegendPlacement: noop,
        setExpandedActionNodes: noop, flowFiltersOpen: true, setFlowFiltersOpen: noop,
        visibleActionFlowKinds: new Set(['control', 'data']), setVisibleActionFlowKinds: noop,
        actionPath: ['a1', 'a2'], setFocusedActionId: noop,
        parentViewId: null, navigateToParentView: undefined,

        interconnectionContainerIds: ['p1'], setCollapsedInterconnectionNodes: noop,
        interconnectionPortDisplay: 'all', setInterconnectionPortDisplay: noop,
        interconnectionConnectionDisplay: 'summary', setInterconnectionConnectionDisplay: noop,
        interconnectionBypassBindings: false, setInterconnectionBypassBindings: noop,
        saveIbdDisplay: noop, interconnectionPath: ['p1', 'p2'], setFocusedInterconnectionId: noop,
        addAnnotation: noop, flowAnimationEnabled: true, setEdges: noop,
        interconnectionLegendOpen: true, setInterconnectionLegendOpen: noop,
        showIbdPortText: true, showIbdConnectionText: true, showActionFlowItems: false,

        setCollapsedStateNodes: noop, compositeStateIds: ['s1'], statePath: ['s1', 's2'], setFocusedStateId: noop,

        useCaseDisplayLevel: 'all', setUseCaseDisplayLevel: noop, useCaseDepth: 2,
        useCaseEdgeStyle: 'straight', setUseCaseEdgeStyle: noop, autoArrangeUseCase: noop,
        useCaseActors: [{ id: 'a1', name: 'Clinician' }], hiddenUseCaseActorIds: new Set(['a1']), setHiddenUseCaseActorIds: noop,

        actionFlowMode: 'flow', setActionFlowMode: noop,
        allowedGeneralModes: ['graph', 'tree', 'containment'], generalMode: 'tree', setGeneralMode: noop,
        clearPositionCache: noop, expandAll: noop, collapseAll: noop, resetLayout: noop, outlineDepth: 3, outlineLevel: 0, allExpanded: false, setOutlineLevel: noop,

        ...overrides,
    };
}

let root: Root | null = null;
let container: HTMLElement | null = null;

function renderToolbar(node: ReturnType<typeof createElement>): HTMLElement {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => { root!.render(node); });
    return container;
}

afterEach(() => {
    if (root) act(() => root!.unmount());
    container?.remove();
    root = null; container = null;
});

describe('resolveDiagramToolbar', () => {
    it('resolves each profile to its own toolbar class', () => {
        expect(resolveDiagramToolbar('actionflow')).toBeInstanceOf(ActionFlowToolbar);
        expect(resolveDiagramToolbar('interconnection')).toBeInstanceOf(InterconnectionToolbar);
        expect(resolveDiagramToolbar('statetransition')).toBeInstanceOf(StateTransitionToolbar);
        expect(resolveDiagramToolbar('usecase')).toBeInstanceOf(UseCaseToolbar);
        expect(resolveDiagramToolbar('general')).toBeInstanceOf(GeneralToolbar);
    });

    it('falls back to the base toolbar for profiles with no bespoke controls', () => {
        for (const profile of ['sequence', 'standard'] as const) {
            const toolbar = resolveDiagramToolbar(profile);
            expect(toolbar.constructor).toBe(BaseDiagramToolbar);
        }
    });

    it('each toolbar declares its own profile', () => {
        expect(new ActionFlowToolbar().profile).toBe('actionflow');
        expect(new InterconnectionToolbar().profile).toBe('interconnection');
        expect(new StateTransitionToolbar().profile).toBe('statetransition');
        expect(new UseCaseToolbar().profile).toBe('usecase');
        expect(new ContextToolbar().profile).toBe('context');
        expect(new GeneralToolbar().profile).toBe('general');
        expect(new BaseDiagramToolbar().profile).toBe('standard');
    });
});

describe('toolbar smoke render — every profile renders without throwing', () => {
    it('base toolbar (sequence/context/standard) renders only the common chrome', () => {
        const el = renderToolbar(createElement('div', null, resolveDiagramToolbar('standard').render(makeContext())));
        expect(el.querySelector('[aria-label="Download this diagram as an image"], [title*="Download"]')).toBeTruthy();
    });

    it('action flow toolbar renders its swimlane cluster', () => {
        const ctx = makeContext({ viewKind: 'actionflow' });
        const el = renderToolbar(createElement('div', null, new ActionFlowToolbar().render(ctx)));
        expect(el.textContent).toContain('Show connection categories');
    });

    it('interconnection toolbar renders both its lead and trailing segments', () => {
        const ctx = makeContext({ viewKind: 'interconnection' });
        const toolbar = new InterconnectionToolbar();
        const el = renderToolbar(createElement('div', null,
            toolbar.renderCommon(ctx), toolbar.renderProfileControls(ctx), toolbar.renderTrailingProfileControls(ctx),
        ));
        // Lead segment: with `actionFlowToolbarPlacement: 'left'` (the app's only
        // real value) both operations enabled renders port/connection as icon
        // toggles rather than labeled Segmented controls — this title is theirs.
        expect(el.querySelector('[title*="Ports:"]')).toBeTruthy();
        // Trailing segment (annotations/legend/caption toggles) still renders
        // when interleaved with a separate slot, exactly as DiagramCanvas does.
        expect(el.querySelector('[title="Add an editable note"]')).toBeTruthy();
    });

    it('interconnection toolbar toggles binding/delegate bypass', () => {
        let bypass = false;
        const setBypass = (updater: boolean | ((prev: boolean) => boolean)) => {
            bypass = typeof updater === 'function' ? updater(bypass) : updater;
        };
        const el = renderToolbar(createElement('div', null, new InterconnectionToolbar().renderProfileControls(
            makeContext({ viewKind: 'interconnection', interconnectionBypassBindings: bypass, setInterconnectionBypassBindings: setBypass as never }),
        )));
        const btn = el.querySelector('button[title*="Bypass binding/delegate nodes"]') as HTMLButtonElement;
        expect(btn).toBeTruthy();
        act(() => { btn.click(); });
        expect(bypass).toBe(true);
    });

    it('state transition toolbar renders expand/collapse and the breadcrumb', () => {
        const el = renderToolbar(createElement('div', null, new StateTransitionToolbar().render(makeContext({ viewKind: 'statetransition' }))));
        expect(el.querySelector('[aria-label="Expand all substates"]')).toBeTruthy();
    });

    it('use case toolbar renders the level/routing controls', () => {
        const el = renderToolbar(createElement('div', null, new UseCaseToolbar().render(makeContext({ viewKind: 'general' }))));
        expect(el.textContent).toContain('Auto arrange');
    });

    it('use case and context toolbars offer connector routing as a tile that steps through the ways; others do not', () => {
        for (const toolbar of [new UseCaseToolbar(), new ContextToolbar()]) {
            let style: string = 'straight';
            const ctx = makeContext({ viewKind: 'general', useCaseEdgeStyle: style as never, setUseCaseEdgeStyle: ((next: string) => { style = next; }) as never });
            const el = renderToolbar(createElement('div', null, toolbar.renderCommon(ctx)));
            const tile = el.querySelector('button[title^="Connector routing"]') as HTMLButtonElement;
            expect(tile.title).toBe('Connector routing: Straight. Click for Orthogonal.');
            act(() => { tile.click(); });
            expect(style).toBe('elbow');
        }
        const other = renderToolbar(createElement('div', null, new BaseDiagramToolbar().renderCommon(makeContext({ viewKind: 'general' }))));
        expect(other.querySelector('button[title^="Connector routing"]')).toBeNull();
    });

    it('groups the dock under captions: Layout first, Export last', () => {
        const toolbar = new UseCaseToolbar();
        const el = renderToolbar(createElement('div', null, toolbar.render(makeContext({ viewKind: 'general' }))));
        const captions = [...el.querySelectorAll('.memo-diagram-tools__caption')].map(node => node.textContent);
        expect(captions[0]).toBe('Layout');
        expect(captions[captions.length - 1]).toBe('Export');
    });

    it('general toolbar offers named modes (no graph) with one expand toggle and a level dropdown, in the shared toolbar', () => {
        const ctx = makeContext({ viewKind: 'general', generalMode: 'tree', allowedGeneralModes: ['tree', 'containment', 'table'] });
        const toolbar = new GeneralToolbar();
        const el = renderToolbar(createElement('div', null, toolbar.renderProfileControls(ctx)));
        const modes = [...el.querySelectorAll('button[aria-pressed]')].map(b => b.textContent?.trim());
        expect(modes.slice(0, 3)).toEqual(['Tree', 'Nested', 'Table']);
        expect(modes).not.toContain('Graph');
        expect(modes.filter(m => m?.includes('Expand all'))).toHaveLength(1);
        expect(el.textContent).not.toContain('Collapse all');
        expect(el.querySelector('select[aria-label="Level"]')).toBeTruthy();
        const open = renderToolbar(createElement('div', null, toolbar.renderProfileControls({ ...ctx, allExpanded: true })));
        expect(open.textContent).toContain('Collapse all');
        expect(open.textContent).not.toContain('Expand all');
        // and it still has the common layout and export groups every diagram's toolbar has
        const captions = [...renderToolbar(createElement('div', null, toolbar.render(ctx))).querySelectorAll('.memo-diagram-tools__caption')].map(c => c.textContent);
        expect(captions[0]).toBe('Layout');
        expect(captions[captions.length - 1]).toBe('Export');
    });

    it('a profile whose supportsToolbarOperation gates are all closed renders no bespoke controls', () => {
        const ctx = makeContext({ viewKind: 'actionflow', supportsToolbarOperation: () => false });
        const el = renderToolbar(createElement('div', null, new ActionFlowToolbar().renderProfileControls(ctx)));
        expect(el.textContent).toBe('');
    });
});
