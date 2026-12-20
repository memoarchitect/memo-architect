// ─── The workbench canvas, for the companion viewer ──────────────────────────
//
// The viewer (viewer/) is not a React app, but its views must be the views
// Architect draws: this entry puts the workbench's read-only canvas, the one a
// `{{diagram:…}}` embed shows, into any element of the viewer's page.
//
// Each canvas lives in a shadow root with the workbench's stylesheet, so the
// workbench's CSS reset never reaches the viewer's own pages.
//
// The store is filled from the export the way a static build fills it: the
// model sits in `window.__MEMO_DATA__`, which also keeps the store from opening
// a connection and makes every canvas read-only.
// ─────────────────────────────────────────────────────────────────────────────

import { StrictMode, Suspense, lazy } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import type { DiagramLayout } from '@engine/browser';
import { resolveDiagramRef, viewpointRoles } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { loadEmbeddedData } from '../store/ws-client';
import { DiagramEmbedContext } from '../diagram/diagram-embed-context';
import { roleLabel, viewpointsVisibleToRole } from '../lib/role-viewpoints';
// The workbench's stylesheet; the build moves it into the script, for each canvas's shadow root.
import '../index.css';

const DiagramCanvas = lazy(() => import('../views/DiagramCanvas').then(m => ({ default: m.DiagramCanvas })));

/** What `view` exports for the canvas: a static build's data and the views' stored layouts. */
export interface CanvasData {
    model: unknown;
    validation?: unknown;
    completeness?: unknown;
    layouts: Record<string, DiagramLayout>;
}

/** Replaced at build time by the workbench stylesheet (vite.viewer-canvas.config.ts). */
declare const __MEMO_CANVAS_CSS__: string;
let sheet: CSSStyleSheet | undefined;
const styles = () => {
    if (!sheet) { sheet = new CSSStyleSheet(); sheet.replaceSync(__MEMO_CANVAS_CSS__); }
    return sheet;
};

/** Fill the store with one model; called again when the reader switches model. */
function showModel(data: CanvasData): void {
    window.__MEMO_DATA__ = data as typeof window.__MEMO_DATA__;
    loadEmbeddedData();
    useModelStore.getState().mergeDiagramLayouts(data.layouts ?? {});
}

/** The roles the model's viewpoints are written for, each with the label Architect's role picker shows. */
function roles(): { name: string; label: string }[] {
    return viewpointRoles(useModelStore.getState().model?.viewpoints ?? []).map(name => ({ name, label: roleLabel(name) }));
}

/** The ids of the viewpoints a role sees, as Architect's views lists choose them; every viewpoint for no role. */
function viewpointsFor(role: string | null): string[] {
    const { model, methodology } = useModelStore.getState();
    return viewpointsVisibleToRole(model?.viewpoints ?? [], role, methodology?.roleViews ?? []).map(viewpoint => viewpoint.id);
}

/** A drawn view: remove it, or say whether the page shows it filling the window. */
export interface MountedCanvas {
    unmount(): void;
    setFullWindow(on: boolean): void;
}

/** Draw the view `ref` inside `host`. `onExplore` gets the qualified id of a box or line the reader opens. */
function mount(host: HTMLElement, ref: string, onExplore?: (id: string) => void): MountedCanvas {
    const diagram = resolveDiagramRef(useModelStore.getState().model, ref);
    if (!diagram) throw new Error(`no view answers to "${ref}"`);
    const shadow = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
    shadow.adoptedStyleSheets = [styles()];
    // The canvas fills its box, as it fills a `{{diagram:…}}` embed's.
    const box = Object.assign(document.createElement('div'), { className: 'memo-viewer-canvas' });
    box.style.cssText = 'position:absolute;inset:0;display:flex';
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    const root: Root = createRoot(shadow.appendChild(box));
    const render = (fullWindow: boolean) => root.render(
        <StrictMode>
            {/* Some boxes read the route; a router of their own keeps them off the viewer's address. */}
            <MemoryRouter>
                <Suspense fallback={null}>
                    <DiagramEmbedContext.Provider value={{ diagramId: diagram.id, readOnly: true, fullWindow, onExplore: s => onExplore?.(s.id) }}>
                        <DiagramCanvas />
                    </DiagramEmbedContext.Provider>
                </Suspense>
            </MemoryRouter>
        </StrictMode>,
    );
    render(false);
    return { unmount: () => { root.unmount(); shadow.replaceChildren(); }, setFullWindow: render };
}

declare global {
    interface Window {
        MemoViewerCanvas?: { showModel: typeof showModel; mount: typeof mount; roles: typeof roles; viewpointsFor: typeof viewpointsFor };
    }
}
window.MemoViewerCanvas = { showModel, mount, roles, viewpointsFor };
