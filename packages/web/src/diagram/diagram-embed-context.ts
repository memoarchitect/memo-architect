// ─── Diagram embed context ───────────────────────────────────────────────────
//
// The diagram canvas is driven by the store's `selectedDiagramId`, so on its
// own it can show exactly one diagram. A dashboard or document shows several,
// each live. This context overrides the diagram id for its subtree and marks
// the canvas read-only: no palette, no tools, no drag or connect, and every
// layout or model write inside the canvas becomes a no-op.
//
// Liveness needs nothing extra — the canvas already re-renders from the
// `model:update` and `diagram:layout` pushes the store receives.
// ─────────────────────────────────────────────────────────────────────────────

import type { DiagramDTO } from '@engine/browser';
import { createContext, useContext } from 'react';
import type { DiagramBadge } from '../views/templates/interconnection-view';

export interface DiagramEmbed {
    diagramId: string;
    readOnly: true;
    /** A model-derived view for an embedded task that has no saved layout. */
    previewDiagram?: DiagramDTO;
    /** A box or a line clicked; a line drawn for several connectors names them all in `members`. */
    onExplore?: (selection: { type: 'element' | 'relationship'; id: string; members?: readonly string[] }) => void;
    /** Elements drawn as selected, such as the step a page has selected. */
    highlightIds?: readonly string[];
    /** What the ↗ of a box opens, by element id, in place of the box's own view: a clinical step opens the operational work that does it. */
    openings?: ReadonlyMap<string, () => void>;
    /** Counts a page puts on boxes, by element id (a read view's cross-layer allocations). */
    nodeBadges?: ReadonlyMap<string, readonly DiagramBadge[]>;
    /** A tag that names what it counts (`targets`) clicked, on the box with this element id. */
    onBadge?: (elementId: string, badge: DiagramBadge) => void;
    /**
     * How deep the drawing is open: boxes this many levels below the frame and deeper are folded. Undefined leaves
     * the view's own folding. Applied whenever a new object is passed, so choosing the same depth again refolds
     * what was opened by hand; a model update that passes the same object leaves the reader's folding alone.
     */
    openToDepth?: { readonly depth: number };
    /** The box each element is drawn inside, in place of containment (child → parent): a page that nests by allocation. */
    nesting?: ReadonlyMap<string, string>;
    /** Connectors drawn in the change colour; a line standing for several is marked when any of them is. */
    markedRelationshipIds?: ReadonlySet<string>;
    /** Lines an exported file carries under its legend: what a page's tags count, what the drawing is narrowed to. */
    exportNotes?: readonly string[];
    /** A box dropped onto another box, by element id: set, it makes boxes draggable for that one gesture. */
    onDropOnto?: (elementId: string, targetId: string) => void;
    /** The page shows the canvas filling the window: the wheel zooms and a drag pans, as in the canvas's own full screen. */
    fullWindow?: boolean;
    /** The step a walkthrough has reached, or undefined when it ends; a page can follow it. */
    onWalkStep?: (id: string | undefined) => void;
}

export const DiagramEmbedContext = createContext<DiagramEmbed | null>(null);

export function useDiagramEmbed(): DiagramEmbed | null {
    return useContext(DiagramEmbedContext);
}
