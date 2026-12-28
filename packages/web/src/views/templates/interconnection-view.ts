// ─── Interconnection View Template (KK-3) ────────────────────────────────────
//
// Standard renderer template for the SysML v2 `interconnection` view kind:
// the classic IBD — a context block drawn as a frame, its parts nested
// inside, ports straddling the boundaries, and typed connectors wired
// port-to-port (Altova UModel IBD as the visual reference).
//
// Layout strategy: recursive bottom-up. Each container lays out its connected
// child parts with a flat ELK layered pass (its own boundary ports lifted in
// as layer-pinned pseudo-nodes so ELK both places them and orders them to
// minimise crossings). Disconnected "orphan" leaves are pulled out of the ELK
// graph and packed into a tidy grid so they never inflate the frame with dead
// space. A header band and per-side label gutters are reserved up front, so a
// port square and its label can never overprint the box header, a neighbouring
// box, or one another. Roots (the context frame plus any external systems it
// exchanges with) are positioned by one more layered pass so cross-boundary
// connectors run cleanly around the frame instead of through it.
//
// Everything is derived from the model — parts, nested parts, ports, port
// directions and typed connectors. No geometry is hand-authored.
//
// Ports without a visible owner are dropped — a boundary port only means
// something on a boundary.
// ─────────────────────────────────────────────────────────────────────────────

import { withConstraintBindings } from './parametric';
import type { NotationLayoutNode as Node, NotationLayoutEdge as Edge } from '../../diagram/notation-scene';
import type { DiagramLayout, MemoElement, MemoModelDTO, MemoRelationship } from '@engine/browser';

import { EDGE, FONT } from '../../styles/tokens';
import {
    CONNECTOR_LABEL_HEIGHT, connectorLabelWidth, placeConnectorLabels,
    resolveGraphLayout, routeDirectOrthogonalEdges,
    type LayoutResult, type OrthogonalRouteRequest, type ResolvedGraphLayout,
} from '../layout';
import { answerOfAsync } from '../../diagram/layout-answers';
import { planOffThread } from '../../diagram/route-off-thread';
import { buildCompositionTree, COMPOSITION_REL_TYPES, nestedTree } from './composition-tree';
import { edgeAttachment, toModelType } from '@engine/browser';
import { dashOf } from '../../diagram/core/graph';
import type { LegendSwatch } from './legend';
import * as elementColors from '../../lib/element-colors';
import { flowPayloads } from '../../lib/flow-payload';
import { typeLabel } from '../../lib/ontology-labels';

/**
 * Inner-handle id suffix. A boundary port renders two coincident handle pairs:
 * the bare `portId` faces the boundary (outer), `portId + INNER_HANDLE_SUFFIX`
 * faces into the owner (inner). Shared with InterconnectionNode.
 */
export const INNER_HANDLE_SUFFIX = '__inner';

/**
 * The port element a connection handle denotes, or undefined when the handle is
 * one of a part box's own faces.
 *
 * A port is a handle on its owner's box rather than a node of its own, so a
 * connector the user draws between two ports arrives carrying only the two owner
 * node ids. Recovering the port from the handle id is what keeps the written
 * relationship saying what the drawing says. The generic box faces
 * ('left', 'right', 'top', 'bottom') are not elements and yield undefined.
 */
export function portIdFromHandle(handleId: string | null | undefined): string | undefined {
    if (!handleId) return undefined;
    if (['left', 'right', 'top', 'bottom'].includes(handleId)) return undefined;
    return handleId.endsWith(INNER_HANDLE_SUFFIX)
        ? handleId.slice(0, -INNER_HANDLE_SUFFIX.length)
        : handleId;
}

// ─── Colour coding (shared with the node renderer + legend) ────────────────────

/** Port direction → colour: in = orange, out = green, inout = blue.
 *  Project IBD convention: a publisher (out) reads green, a subscriber (in)
 *  reads orange — applied everywhere ports are drawn, not just the IBD canvas. */
export const PORT_DIR_COLORS = {
    in: '#D97706',
    out: '#16A34A',
    inout: '#2563EB',
} as const;

export type IbdFlowKind = 'data' | 'energy' | 'material' | 'control';

/** Transported-item category → connector colour. */
export const IBD_FLOW_COLORS: Record<IbdFlowKind, string> = {
    data: '#3498DB',
    energy: '#D97706',
    material: '#16A34A',
    control: '#6B7280',
};

/**
 * Classify a connector by what it transports, from its flow item then its
 * relationship type. Structural exchanges with no declared item read as data
 * (information) by default — the practical-engineering vocabulary shared with
 * the Action Flow view.
 */
/**
 * Connector families that say nothing a reader cannot already see, so an
 * instance of one carrying no item goes unlabelled rather than printing its own
 * type on the edge.
 */
const UNLABELLED_WHEN_ITEMLESS = new Set(['flow', 'bind', 'connect']);

/** Connectors SysML draws without an arrowhead: they relate their ends and have no direction. */
const UNDIRECTED_CONNECTORS = new Set(['bind', 'interface', 'connection', 'connect']);

/**
 * What a connector writes on itself: the item it transports, if it names one.
 *
 * A native `flow` may name no item — `of <itemType>` is optional in SysML v2 —
 * and then the arrow already says everything the edge has to say. Falling back
 * to the relationship type would stamp "flow" on every such connector, which is
 * precisely the noise this suppression existed to prevent for the ExchangesWith
 * this replaced. A `bind` never carries an item at all: delegation is identity, so there is
 * nothing in transit to name and "bind" on every boundary connector is pure
 * noise. An untyped, unlabelled `connect` says only that two ends are joined, which the line
 * already shows. A connector typed by a definition (`interface x : ControlLinkInterface`) is
 * labelled by that definition, which says what the link is; the bare word "interface"
 * says nothing. Any OTHER relationship type is a verb worth reading ("Composes",
 * "Mitigates"), so it stays.
 */
export function ibdEdgeLabel(flowItem?: string, relType = '', connectorType?: string): string | undefined {
    return flowItem || connectorType || (UNLABELLED_WHEN_ITEMLESS.has(toModelType(relType)) ? undefined : relType)
        || undefined;
}

/**
 * What a connector is labelled: the label its `@MemoIdentity` gives it (a cable reads "Control Cable", not
 * "connect"), else its declared name, else what {@link ibdEdgeLabel} gives.
 */
export function connectorLabelText(rel: Pick<MemoRelationship, 'attributes' | 'flowItem' | 'type' | 'kind'>, model?: MemoModelDTO): string | undefined {
    const members = bundleMembers(rel);
    if (members.length > 1) {
        const labels = [...new Set(members.map(id => relationshipById(model, id)).filter((member): member is MemoRelationship => !!member)
            .map(member => singleConnectorLabel(member, model)).filter((label): label is string => !!label))];
        if (labels.length === 0) return `${members.length} connections`;
        const shown = labels.length > BUNDLE_LABELS_SHOWN ? [...labels.slice(0, BUNDLE_LABELS_SHOWN), '…'] : labels;
        return `${shown.join(', ')} · ${members.length}`;
    }
    return singleConnectorLabel(rel, model);
}

/** How many distinct labels a bundled line names before it says "…". */
const BUNDLE_LABELS_SHOWN = 3;

/** A type reference read as the ontology or the project labels it ("Logical connector", not `logicalConnector`). */
function singleConnectorLabel(rel: Pick<MemoRelationship, 'attributes' | 'flowItem' | 'type' | 'kind'> & { shortName?: string }, model?: MemoModelDTO): string | undefined {
    // The definition it is typed by (`kind`), before the construct it is (`type`, `interface` for every interface).
    const byName = (type?: string) => type ? model?.registries?.relationships.find(candidate => toModelType(candidate.name) === toModelType(type)) : undefined;
    const definition = byName(rel.kind) ?? byName(rel.type);
    // A usage with no label of its own carries its definition's: that is the type's name, not the usage's.
    const stated = (rel.attributes?.label as string | undefined) || (rel.attributes?.name as string | undefined);
    const own = stated && stated !== definition?.label ? stated : undefined;
    if (own) return own;
    const fallback = ibdEdgeLabel(rel.flowItem, rel.type, rel.kind);
    const typed = stated ?? (fallback && typeLabel(model, fallback));
    // An interface is a named usage, read by its name and its type (`wristDriveLink : Servo drive link`).
    return rel.shortName && definition?.sysmlConstruct === 'interface def' ? `${rel.shortName}${typed ? ` : ${typed}` : ''}` : typed;
}

/** The connectors a drawn line stands for: its bundle's members, or itself. */
export function bundleMembers(rel: Pick<MemoRelationship, 'attributes'> & { id?: string }): string[] {
    const ids = rel.attributes?.bundleIds as string | undefined;
    return ids ? ids.split('\n') : rel.id ? [rel.id] : [];
}

const relationshipIndex = new WeakMap<object, Map<string, MemoRelationship>>();
function relationshipById(model: MemoModelDTO | undefined, id: string): MemoRelationship | undefined {
    if (!model) return undefined;
    let index = relationshipIndex.get(model.relationships);
    if (!index) relationshipIndex.set(model.relationships, index = new Map(model.relationships.map(relationship => [relationship.id, relationship])));
    return index.get(id);
}

export function classifyIbdFlow(flowItem?: string, relType?: string): IbdFlowKind {
    const item = flowItem ?? '';
    if (/energy|power|voltage|current|thermal|heat/i.test(item)) return 'energy';
    if (/material|fluid|gas|liquid|drug|dose|batch|consumable/i.test(item)) return 'material';
    if (relType && /succession|control/i.test(relType)) return 'control';
    return 'data';
}

// ─── Port model ──────────────────────────────────────────────────────────────

export type PortSide = 'top' | 'bottom' | 'left' | 'right';

/** Every wall a port can straddle, in a stable iteration order. */
export const PORT_SIDES = ['left', 'right', 'top', 'bottom'] as const;

/** A wall runs vertically (ports dealt down it) or horizontally (dealt across). */
export const isVerticalWall = (side: PortSide): boolean =>
    side === 'left' || side === 'right';

/** The wall named by a view, or undefined when the view names none. */
export function parsePortSide(value: string | undefined | null): PortSide | undefined {
    return value && (PORT_SIDES as readonly string[]).includes(value)
        ? value as PortSide
        : undefined;
}

export interface PortInfo {
    id: string;
    name: string;
    /** Top-left corner relative to the owning node */
    x: number;
    y: number;
    side: PortSide;
    direction?: 'in' | 'out' | 'inout';
    /** Square edge length; defaults to INTERCONNECTION_PORT_SIZE */
    size?: number;
    /** A SysML nested port (owned by another port), drawn smaller */
    nested?: boolean;
    /** For a nested pin, the id of the parent connector port it belongs to. */
    parentId?: string;
    /**
     * For a nested pin, how far ALONG its parent port's edge it sits, measured
     * from the parent body's start. Set when a pin is dragged; without it the pin
     * falls back to its declaration order in the run.
     */
    alongOffset?: number;
    /**
     * For a nested pin, which face of the parent port it straddles: the outer face
     * (pointing away from the owning part) or the inner one. Defaults to the face
     * its direction implies — inputs outer, outputs inner.
     */
    faceOuter?: boolean;
    /**
     * On a parent port, how many nested ports render beneath it. The node uses
     * this to draw one enclosing group behind the cluster, so a boundary
     * feature that carries several ports reads as one feature rather than as
     * a run of unrelated squares.
     */
    nestedCount?: number;
    /** Caption box width, sized to this port's own name (see portCaptionWidth). */
    labelWidth?: number;
    /**
     * Connector FAMILY this port presents — "USB", "RS-485 serial", "Mains
     * inlet". Drawn as the caption's second line so a physical IBD says what
     * plugs in, not just what the feature is called. Deliberately not a part
     * number: the model records the family, and inventing C13-vs-C14 detail the
     * source never stated would be a fabrication.
     */
    connectorType?: string;
}

/** A view element rendered as a boundary port rather than a part box. */
export function isPortElement(el: MemoElement): boolean {
    return el.construct === 'port' || el.kind.endsWith('Port');
}

/**
 * The connector family declared on a port, if any. `connectorType` is a plain
 * String attribute on the realization-layer port, so it is taken verbatim —
 * there is no enum to unqualify.
 */
function portConnectorType(el: MemoElement): string | undefined {
    const declared = el.attributes['connectorType']?.trim();
    return declared ? declared : undefined;
}

function portDirection(el: MemoElement): PortInfo['direction'] {
    const spec = el.portSpec?.direction;
    if (spec === 'in' || spec === 'out' || spec === 'inout') return spec;
    const declared = (el.attributes['direction'] ?? '').split('::').pop()?.trim();
    if (declared === 'bidirectional') return 'inout';
    if (declared === 'in' || declared === 'out' || declared === 'inout') return declared;
    return undefined;
}

// ─── Geometry constants (px) ───────────────────────────────────────────────────

// Large enough to remain legible and acquire reliably at normal canvas zoom.
// The semantic anchor remains the square centre, so this is renderer-wide and
// not tied to any particular diagram.
const PORT_SIZE = 32;
/** Port square edge length — shared with InterconnectionNode rendering. */
export const INTERCONNECTION_PORT_SIZE = PORT_SIZE;
/** Nested ports use the same glyph size; nesting is conveyed by grouping. */
export const NESTED_PORT_SIZE = PORT_SIZE;
/** Along-wall centre-to-centre spacing of nested pins (shared with the housing). */
export const NESTED_PITCH = 44;
/** Cross-wall offset of a nested pin from the parent wall (outer vs inner edge). */
export const NESTED_WALL_OFFSET = 32;
/** Along-wall inset of the first nested pin from the housing start. */
export const NESTED_PIN_INSET = 20;
/**
 * Depth (across the wall) of a connector port's own body — the box a nested port
 * lives on. A port that nests other ports is itself a typed block drawn as a box
 * straddling its owner's wall, and per SysML its child ports are bound to THAT
 * box's edge, not to the owner's. This is that box's thickness.
 */
export const NESTED_HOUSING_DEPTH = PORT_SIZE + 16;

/**
 * Where a connector meets a port that carries nested pins. Such a port is drawn as a body straddling its owner's wall
 * (the housing its pins sit on), so a connector that ends on the port itself, not on one of its pins, meets the middle
 * of that body's face. `side` is the face the connector arrives on. Other ports are met on their own square.
 */
export function portAnchorOffset(
    port: { x: number; y: number; side?: PortSide; size?: number; nestedCount?: number },
    side: PortSide | undefined,
    forcedSize?: number,
): { x: number; y: number } {
    const size = forcedSize ?? port.size ?? PORT_SIZE;
    if (!port.nestedCount) {
        const cx = port.x + size / 2, cy = port.y + size / 2;
        return side === 'left' ? { x: cx - size / 2, y: cy } : side === 'right' ? { x: cx + size / 2, y: cy }
            : side === 'top' ? { x: cx, y: cy - size / 2 } : side === 'bottom' ? { x: cx, y: cy + size / 2 } : { x: cx, y: cy };
    }
    const vertical = port.side === 'left' || port.side === 'right';
    const length = (Math.max(port.nestedCount, 1) - 1) * NESTED_PITCH + PORT_SIZE + NESTED_PIN_INSET * 2;
    const along = (vertical ? port.y : port.x) + length / 2;
    const cross = vertical ? port.x : port.y;
    const face = side === 'left' || side === 'top' ? cross : side === 'right' || side === 'bottom' ? cross + NESTED_HOUSING_DEPTH : cross + NESTED_HOUSING_DEPTH / 2;
    return vertical ? { x: face, y: along } : { x: along, y: face };
}

export const INTERCONNECTION_HEADER_HEIGHT = 48; // compact container title + separation
const HEADER_BAND = INTERCONNECTION_HEADER_HEIGHT;
const LEAF_HEADER = 44;   // one compact header; long names truncate with a tooltip
const PAD_BOTTOM = 12;
const SIDE_MIN = 14;      // inner padding on a side with no boundary ports
const RETURN_LANE = 24;   // room for one line that runs back between a part and the frame
/** Width of a boundary port's caption box (shared with InterconnectionNode). */
export const PORT_LABEL_MAX = 104;
/** Gap between the port square and its caption (shared with InterconnectionNode). */
export const PORT_LABEL_OFFSET = 5;
// Room for a port glyph and its label, derived from how the node actually
// draws them rather than guessed: the square straddles the boundary (half of
// it inside), and the caption hangs `PORT_LABEL_OFFSET` clear of the square's
// far edge. A gutter narrower than this does not "tighten" the diagram — it
// makes every boundary caption overprint the part boxes beside it.
export const SIDE_GUTTER = PORT_LABEL_MAX + PORT_SIZE + PORT_LABEL_OFFSET - PORT_SIZE / 2;

/**
 * Rendered width of a boundary port's caption: its natural width at the node's
 * 10.5px caption font, floored so a one-word name still has a readable pill and
 * capped at the two-line wrap width.
 *
 * A connector type is drawn beneath the name at 9px, so it can be the wider of
 * the two lines — "RS-485 serial (isolated)" under a port called "Serial". The
 * caption box has to be sized to whichever line is longer, or the connector
 * family silently ellipsises away and the whole point of printing it is lost.
 */
export const portCaptionWidth = (name: string, connectorType?: string): number => {
    const natural = Math.max(
        name.length * 6.1 + 10,
        connectorType ? connectorType.length * 5.2 + 10 : 0,
    );
    return Math.min(Math.max(natural, 44), PORT_LABEL_MAX);
};

/**
 * How far a port's caption reaches ABOVE the port's centreline. The node hangs
 * the caption there so the connector, which enters at centre height, does not
 * strike through its own label. A port placed only `header + pitch/2` down
 * therefore prints its caption over the box's title and stereotype — the
 * clearance has to count the caption, not just the square.
 */
export const PORT_CAPTION_CLEARANCE = 30;
const PORT_PITCH = 40;    // minimum port centre-to-centre spacing on one side
/**
 * A port on a horizontal wall wears its caption centred on the square rather
 * than beside it, so neighbours are kept apart by the caption's WIDTH — the
 * vertical pitch would let two 72px captions print over each other.
 */
export const PORT_LABEL_STACKED_WIDTH = 72;
const HORIZONTAL_PORT_PITCH = PORT_LABEL_STACKED_WIDTH + 6;
/** Rendered height of a caption box (10.5px text, up to two lines, padding). */
const PORT_CAPTION_HEIGHT = 26;
/**
 * Room a bottom wall reserves INSIDE its box: the caption sits above the
 * square, so content has to stop clear of it. A top-wall caption hangs above
 * the square and therefore outside the box — see the node renderer — which is
 * what keeps a top-wall port off its owner's title bar, and why the top wall
 * costs no inward room at all.
 */
export const BOTTOM_GUTTER = PORT_SIZE / 2 + PORT_LABEL_OFFSET + PORT_CAPTION_HEIGHT;
const ORPHAN_GAP = 14;    // spacing inside the orphan grid
const ROOT_GAP = 90;      // fallback spacing between disconnected roots

// IBD cards are content-sized, not uniform tiles. A port or a second title
// line grows its owner; an unported leaf remains a compact, movable card.
const LEAF_MIN_W = 112;
const LEAF_MIN_H = 72;
/** The widest a card's title may make it; longer text ellipsizes with a tooltip. */
const IBD_CARD_MAX_W = 248;
/** A container's header carries up to three 18px controls (drill, go to view, collapse) and their gaps. */
export const IBD_HEADER_CONTROLS_W = 72;
/** The frame bar's IBD badge and the gap after it. */
const FRAME_BADGE_W = 42;
/** The widest the frame's title may make the diagram; longer text ellipsizes. */
const FRAME_HEADER_MAX_W = 640;

/** Rough text width for sizing (kept in step with the node's font sizes). */
const textWidth = (s: string, px = 7.2) => s.length * px + 20;

/** Width of the type line, «Type» in 9px with letter spacing, as the node draws it. */
const typeLineWidth = (kind: string): number => (kind ? textWidth(`«${kind}»`, 6.6) : 0);

/**
 * Stable card width contribution: the name is capped so a long one truncates instead of stretching the IBD.
 * The type line is sized in full up to the card cap, so «CONNECTORINTERFACEUNITSUBSYSTEM» is read, not cut.
 */
export const ibdLabelWidth = (name: string, kind = ''): number => Math.max(
    Math.min(Math.max(textWidth(name, 7.1), 96), 180),
    Math.min(typeLineWidth(kind), IBD_CARD_MAX_W),
);

// ─── Pure derivations (unit-tested; ELK layout itself needs the browser) ──────

/**
 * The port role the model states outright: a declared direction (portSpec or
 * `direction` attribute) or an in/out name suffix. Undefined when the model
 * leaves it open — callers then fall back to connectivity or, for a nested
 * port, its parent port's role.
 */
export function declaredPortRole(el: MemoElement): 'in' | 'out' | undefined {
    const spec = el.portSpec?.direction;
    const declared = (spec === 'in' || spec === 'out' || spec === 'inout')
        ? spec
        : (el.attributes['direction'] ?? '').split('::').pop()?.trim();
    if (declared === 'in') return 'in';
    if (declared === 'out' || declared === 'inout' || declared === 'bidirectional') return 'out';
    if (/out(put)?$/i.test(el.name)) return 'out';
    if (/in(put)?$/i.test(el.name)) return 'in';
    return undefined;
}

/**
 * Which boundary a port sits on, derived from the model: the declared port
 * direction wins, then an in/out name convention, then a connectivity fallback
 * (a port that is mostly a connector *source* is an output, else an input).
 */
export function inferPortRole(
    el: MemoElement,
    srcCount: number,
    tgtCount: number,
): 'in' | 'out' {
    return declaredPortRole(el) ?? (srcCount > tgtCount ? 'out' : 'in');
}

/** in-ports straddle the left boundary, out-ports the right. */
export const portSideFromRole = (role: 'in' | 'out'): 'left' | 'right' =>
    role === 'in' ? 'left' : 'right';

/** Where an automatic view's previous pass put a box: relative to `parentId`, its frame (absent for a root). */
export interface PreviousPlacement { x: number; y: number; parentId?: string }

/**
 * Places `kids` of `parentId` where the previous pass put them. Boxes placed before keep their spot; new ones go in
 * a row below them, left to right. Undefined when none of them was placed in this frame before, or when two boxes
 * would overlap at their current sizes (a box grew), so the caller arranges the frame afresh.
 */
export function placeFromPrevious(
    kids: readonly string[],
    parentId: string | undefined,
    sizeOf: (id: string) => { width: number; height: number },
    previous: ReadonlyMap<string, PreviousPlacement> | undefined,
    origin: { left: number; top: number },
    gap = ORPHAN_GAP,
): Map<string, { x: number; y: number }> | undefined {
    if (!previous) return undefined;
    const placed = new Map<string, { x: number; y: number }>();
    for (const id of kids) {
        const entry = previous.get(id);
        if (entry && entry.parentId === parentId && Number.isFinite(entry.x) && Number.isFinite(entry.y)) placed.set(id, { x: entry.x, y: entry.y });
    }
    if (placed.size === 0) return undefined;
    let bottom = origin.top;
    for (const [id, at] of placed) bottom = Math.max(bottom, at.y + sizeOf(id).height);
    let x = origin.left;
    for (const id of kids) {
        if (placed.has(id)) continue;
        placed.set(id, { x, y: bottom + gap });
        x += sizeOf(id).width + gap;
    }
    const boxes = [...placed].map(([id, at]) => ({ ...at, ...sizeOf(id) }));
    const overlaps = boxes.some((a, i) => boxes.slice(i + 1).some(b =>
        a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height));
    return overlaps ? undefined : placed;
}

/**
 * Split a container's child parts into those that take part in the connector
 * layout and the "orphans" — leaf parts with no ports and no connector — which
 * are grid-packed instead of scattered through an inflated frame.
 */
export function partitionChildren(
    kids: string[],
    opts: {
        isConnected: (id: string) => boolean;
        hasChildParts: (id: string) => boolean;
        portCount: (id: string) => number;
    },
): { flowKids: string[]; orphanKids: string[] } {
    const orphanKids = kids.filter(k =>
        !opts.isConnected(k) && !opts.hasChildParts(k) && opts.portCount(k) === 0);
    const orphanSet = new Set(orphanKids);
    return { flowKids: kids.filter(k => !orphanSet.has(k)), orphanKids };
}

/**
 * Every part that participates in at least one connector, including the
 * containers that own a connected descendant. This lets an IBD call out a
 * structural block that has no modeled interaction without falsely warning on
 * an assembly whose child carries the actual port connection.
 */
// ─── Port ownership & display projection ─────────────────────────────────────

export interface PortOwnership {
    /** port id → the part whose boundary anchors it (transitive through parent ports) */
    ownerPart: Map<string, string>;
    /** nested port id → the port that owns it */
    parentPort: Map<string, string>;
}

/**
 * Resolve who owns each port: a builder-set owner or a composition edge, from
 * either a part (a boundary port) or another port (a SysML nested port). A
 * nested port anchors to the part its ancestor port sits on. Ports that reach
 * no part get no `ownerPart` entry — the caller drops them.
 */
export function buildPortOwnership(
    ports: ReadonlyMap<string, MemoElement>,
    isPart: (id: string) => boolean,
    relationships: { type: string; sourceId: string; targetId: string }[],
): PortOwnership {
    const directPart = new Map<string, string>();
    const parentPort = new Map<string, string>();
    // A connector's pins often belong to its port *definition*, not to the port
    // usage on the part (the idiomatic SysML v2 form:
    //   port def FooConnector { port pin1 : FooPin; … }
    //   part x { in port fooPort : FooConnector; }
    // ). Such a pin's `owner` is the definition, which is owned by no part, so the
    // ownership chain dead-ends and the pins are dropped. Map each connector-typed
    // usage on a part by its definition name so a pin whose owner is that
    // definition re-homes onto the usage that carries it. First usage wins (pins
    // carry one id per definition; per-usage instances are a model-lowering job).
    const unqualify = (id: string | undefined): string =>
        typeof id === 'string' ? (id.split('::').pop() ?? '') : '';
    const connectorDefUsage = new Map<string, string>();
    for (const [portId, el] of ports) {
        if (!el.owner || !isPart(el.owner)) continue;
        const definition = unqualify(el.portSpec?.type);
        if (definition.includes('Connector') && !connectorDefUsage.has(definition)) {
            connectorDefUsage.set(definition, portId);
        }
    }
    for (const [portId, el] of ports) {
        if (!el.owner) continue;
        if (isPart(el.owner)) { directPart.set(portId, el.owner); continue; }
        // A pin's owner is often the connector *definition* — which is itself a
        // port element on the diagram. Re-homing onto the usage that carries the
        // definition must win over nesting under the definition (which anchors to
        // no part and is dropped), so check it before the inline-port case.
        const usage = connectorDefUsage.get(unqualify(el.owner));
        if (usage) parentPort.set(portId, usage);
        else if (ports.has(el.owner)) parentPort.set(portId, el.owner);
    }
    for (const rel of relationships) {
        if (!COMPOSITION_REL_TYPES.has(rel.type) || !ports.has(rel.targetId)) continue;
        if (directPart.has(rel.targetId) || parentPort.has(rel.targetId)) continue;
        if (isPart(rel.sourceId)) directPart.set(rel.targetId, rel.sourceId);
        else if (ports.has(rel.sourceId)) parentPort.set(rel.targetId, rel.sourceId);
    }
    const ownerPart = new Map<string, string>();
    const resolve = (id: string, seen: Set<string>): string | undefined => {
        const known = ownerPart.get(id) ?? directPart.get(id);
        if (known) { ownerPart.set(id, known); return known; }
        const parent = parentPort.get(id);
        if (!parent || seen.has(parent)) return undefined;
        seen.add(parent);
        const anchor = resolve(parent, seen);
        if (anchor) ownerPart.set(id, anchor);
        return anchor;
    };
    for (const id of ports.keys()) resolve(id, new Set([id]));
    return { ownerPart, parentPort };
}

/** Port visibility modes: nested + top ports, top ports only, or none. */
export type PortDisplay = 'all' | 'ports' | 'none';

/**
 * Which rendered port a connector endpoint anchors to under a display mode:
 * itself ('all'), its top-level ancestor port ('ports' — nested hidden), or
 * none ('none' — the connector lifts to the owning part box).
 */
export function projectPortForDisplay(
    portId: string,
    display: PortDisplay,
    parentPort: ReadonlyMap<string, string>,
): string | undefined {
    if (display === 'none') return undefined;
    if (display === 'all') return portId;
    let cur = portId;
    const seen = new Set([cur]);
    while (parentPort.has(cur)) {
        const parent = parentPort.get(cur)!;
        if (seen.has(parent)) break;
        seen.add(parent);
        cur = parent;
    }
    return cur;
}

/**
 * The box a part is drawn as: itself, or the outermost folded box around it.
 *
 * A part inside a folded box is not drawn, so a connector to it lands on that box and a link between two
 * hidden parts reads as a link between the boxes the reader can see. A frame is never folded away.
 */
export function shownBoxOf(
    childrenMap: ReadonlyMap<string, readonly string[]>,
    collapsed: ReadonlySet<string> | undefined,
    frames: ReadonlySet<string>,
): (partId: string) => string {
    const parentOf = new Map<string, string>();
    for (const [parent, children] of childrenMap) for (const child of children) parentOf.set(child, parent);
    return partId => {
        let shown = partId;
        const seen = new Set([partId]);
        for (let current = parentOf.get(partId); current && !seen.has(current); current = parentOf.get(current)) {
            seen.add(current);
            if (collapsed?.has(current) && !frames.has(current)) shown = current;
        }
        return shown;
    };
}

/**
 * The boxes folded when a drawing is open to a depth: every box with parts at that many levels below a root, or
 * deeper. Depth 0 folds everything under the roots; a depth past the deepest box folds nothing.
 */
export function foldedAtDepth(
    childrenMap: ReadonlyMap<string, readonly string[]>,
    roots: readonly string[],
    depth: number,
): Set<string> {
    const folded = new Set<string>();
    const seen = new Set<string>();
    const visit = (id: string, level: number) => {
        if (seen.has(id)) return;
        seen.add(id);
        const children = childrenMap.get(id) ?? [];
        if (level >= depth && level > 0 && children.length > 0) folded.add(id);
        for (const child of children) visit(child, level + 1);
    };
    for (const root of roots) visit(root, 0);
    return folded;
}

/** Parts visible when drilling into one part's own IBD: it and its descendants. */
export function focusSubtree(
    childrenMap: ReadonlyMap<string, string[]>,
    present: (id: string) => boolean,
    rootId: string,
): Set<string> {
    const ids = new Set<string>();
    const visit = (id: string) => {
        if (ids.has(id) || !present(id)) return;
        ids.add(id);
        for (const cid of childrenMap.get(id) ?? []) visit(cid);
    };
    visit(rootId);
    return ids;
}

/**
 * Deal boundary ports along the wall each one declares, with a minimum pitch and
 * strictly clear of the header band. Guarantees a port square (and thus its
 * label) can never overprint the header or another port on the same wall.
 * Returns local top-left + side.
 *
 * All four walls are dealt here. A vertical wall runs a port's slots DOWN the
 * body between `bodyTop`/`bodyBottom`; a horizontal wall runs them ACROSS
 * between `bodyLeft`/`bodyRight`. Which wall a port is on is the caller's
 * decision (the view's, ultimately) — this function only places what it is told.
 */
export function distributePorts(
    ports: string[],
    opts: {
        width: number;
        /** Box height — a bottom-wall port straddles this edge. */
        height?: number;
        bodyTop: number;
        bodyBottom: number;
        /** Span the horizontal walls deal across; defaults to the full width. */
        bodyLeft?: number;
        bodyRight?: number;
        sideOf: (id: string) => PortSide;
        size?: number;
        pitch?: number;
        /** Minimum pitch on a horizontal wall, where captions are the constraint. */
        horizontalPitch?: number;
        /** Rows a port group occupies: 1 + its rendered nested ports. */
        weightOf?: (id: string) => number;
        nestedPitch?: number;
        /** Preferred centreline for a lone port (for cross-node alignment). */
        singleCenterY?: number;
        /** Highest centreline a port may take, so its caption clears the header. */
        minCenterY?: number;
    },
): Map<string, { x: number; y: number; side: PortSide }> {
    const size = opts.size ?? PORT_SIZE;
    const pitch = opts.pitch ?? PORT_PITCH;
    const horizontalPitch = opts.horizontalPitch ?? HORIZONTAL_PORT_PITCH;
    const nestedPitch = opts.nestedPitch ?? NESTED_PITCH;
    const bottomEdge = opts.height ?? opts.bodyBottom;
    const pos = new Map<string, { x: number; y: number; side: PortSide }>();
    for (const side of PORT_SIDES) {
        const group = ports.filter(p => opts.sideOf(p) === side);
        if (group.length === 0) continue;
        const n = group.length;
        const vertical = isVerticalWall(side);
        const from = vertical ? opts.bodyTop : (opts.bodyLeft ?? 0);
        const to = vertical ? opts.bodyBottom : (opts.bodyRight ?? opts.width);
        const step = vertical ? pitch : horizontalPitch;
        const span = Math.max(to - from, 0);
        const minCenter = vertical
            ? (opts.minCenterY ?? from + step / 2)
            : from + step / 2;
        let prevEnd = -Infinity;
        group.forEach((pid, i) => {
            let center = n === 1 && vertical && opts.singleCenterY !== undefined
                ? opts.singleCenterY
                : from + (n === 1 ? span / 2 : (i + 0.5) / n * span);
            center = Math.max(center, minCenter, prevEnd + step);
            // the group's nested ports stack along the same wall, after the parent
            prevEnd = center + ((opts.weightOf?.(pid) ?? 1) - 1) * nestedPitch;
            pos.set(pid, {
                x: vertical
                    ? (side === 'left' ? -size / 2 : opts.width - size / 2)
                    : center - size / 2,
                y: vertical
                    ? center - size / 2
                    : (side === 'top' ? -size / 2 : bottomEdge - size / 2),
                side,
            });
        });
    }
    return pos;
}

/**
 * Re-deal a box's port slots in a crossing-minimised order. The slots
 * themselves — computed by `distributePorts` from the box's header, pitch and
 * label gutters — are kept exactly as they are, so a box never has to grow or
 * risk two labels colliding; only which port sits in which slot changes.
 * Ports the engine did not place keep their slot.
 */
export function applyPortOrder(
    portPos: Map<string, { x: number; y: number; side: PortSide }>,
    placedY: ReadonlyMap<string, number>,
    placedX?: ReadonlyMap<string, number>,
): void {
    for (const side of PORT_SIDES) {
        // A wall is re-dealt along its own axis: down a vertical wall, across a
        // horizontal one. Ordering a bottom wall by y would compare four
        // identical numbers and shuffle nothing.
        const vertical = isVerticalWall(side);
        const placed = vertical ? placedY : placedX;
        if (!placed) continue;
        const ids = [...portPos].filter(([id, p]) => p.side === side && placed.has(id)).map(([id]) => id);
        if (ids.length < 2) continue;
        const slots = ids
            .map(id => vertical ? portPos.get(id)!.y : portPos.get(id)!.x)
            .sort((a, b) => a - b);
        [...ids]
            .sort((a, b) => placed.get(a)! - placed.get(b)!)
            .forEach((id, index) => {
                const p = portPos.get(id)!;
                if (vertical) p.y = slots[index]; else p.x = slots[index];
            });
    }
}

// ─── Options ─────────────────────────────────────────────────────────────────

/**
 * Whether a saved connector still joins the ends it was saved for. A layout
 * written before the attachment token carried the four ids; one written since
 * carries the token. A route whose ends changed is routed again, not reused.
 */
export function savedEdgeStillAttached(
    saved: DiagramLayout['edges'][string] | undefined,
    edge: { source: string; target: string; data?: Record<string, unknown> },
): boolean {
    const ends = { source: edge.source, target: edge.target,
        sourcePortId: edge.data?.sourcePortId as string | undefined, targetPortId: edge.data?.targetPortId as string | undefined };
    return saved?.attachment !== undefined
        ? saved.attachment === edgeAttachment(ends)
        : !saved?.source || (
            saved.source === ends.source
            && saved.target === ends.target
            && saved.sourcePortId === ends.sourcePortId
            && saved.targetPortId === ends.targetPortId
        );
}

export interface InterconnectionOptions {
    viewpointFilter?: (el: MemoElement) => boolean;
    /** Diagram type (e.g. 'containment' nests GroupedIn components inside ComponentContainers). */
    diagramType?: string;
    /** Relationship types declared by the view; when given, only these are drawn */
    relationshipTypes?: string[];
    /**
     * The box each part is drawn inside, in place of containment (child → parent), for a page that nests by
     * allocation. A link between a part and the box it is nested in is the nesting, and is not drawn again.
     */
    nesting?: ReadonlyMap<string, string>;
    /** Parts whose descendants are hidden while the boundary remains visible. */
    collapsedNodes?: ReadonlySet<string>;
    onToggleCollapse?: (id: string) => void;
    /** Re-root the diagram on one part, for browsing the hierarchy downward. */
    onDrillIn?: (id: string) => void;
    /** Drill-down: render only this part's own IBD as the context frame. */
    focusId?: string;
    /** Port visibility: 'all' (nested + top ports, default), 'ports' (top-level
     *  only — nested connectors lift to their parent port), or 'none'
     *  (connectors anchor to part boxes; the frame reflows without ports). */
    portDisplay?: PortDisplay;
    showPortText?: boolean;
    showConnectionText?: boolean;
    /** When the renderer draws every port at one size (ignoring authored
     *  `port.size`), this is that size — connector anchoring uses it so the line
     *  meets the RENDERED square, not the authored one. */
    forcedPortSize?: number;
    /**
     * Walls the view declares, per port id. Which wall a port straddles is a
     * drawing decision, not an architecture fact, so it is authored on the view
     * and fed to automatic layout as a constraint — the engine still places and
     * orders the port, it just does so on the declared wall. Ports the view says
     * nothing about fall back to their direction (in → left, out → right).
     */
    portWalls?: ReadonlyMap<string, PortSide>;
    /**
     * The geometry the view has saved. A pass whose boxes and ports the view
     * places entirely is not arranged again, and a connector it saved a route
     * for is not routed again: the canvas puts all of them back where the view
     * says, so arranging and routing them first is work no one sees.
     */
    saved?: Pick<DiagramLayout, 'nodes' | 'edges'>;
    /**
     * Where the previous pass of an automatic view put each box, relative to its parent. A box that is still drawn
     * in the same parent goes back there, and a new one is set below them, so a model update does not move boxes
     * under the pointer. A frame is arranged afresh only when nothing in it was placed before, or a box grew into
     * a neighbour.
     */
    previous?: ReadonlyMap<string, PreviousPlacement>;
    /**
     * `direct` when the caller routes the connectors itself once it has placed
     * its own geometry, as the canvas does. A connector the view saved no route
     * for then gets a plain path here, and the board is planned once, by the
     * caller, not twice.
     */
    routes?: 'planned' | 'direct';
    /**
     * Called before the first arrangement or routing that has to be computed,
     * and awaited. A diagram whose answers are all held never calls it, so its
     * caller shows progress only when there is work to wait for.
     */
    beforeComputing?: () => void | Promise<void>;
    /** A declared enum's literal colours, keyed by the element attribute value. */
    /**
     * The colour a legend gives an element, or undefined when it says nothing.
     *
     * A function rather than an attribute-and-map, because the legend that
     * answers this is declared in SysML and may key on an attribute, an
     * enumeration, or something derived like hierarchy depth. The caller
     * resolves it; this file only asks what colour a part is.
     */
    legendColorOf?: (element: MemoElement) => string | undefined;
    /** The colour a SysML legend gives a connector/relationship, or undefined when it says nothing. */
    legendSwatchOfRelationship?: (relationship: MemoRelationship) => Pick<LegendSwatch, 'color' | 'lineStyle'> | undefined;
    /** Interactive per-diagram port repositioning. */
    onPortMove?: (ownerId: string, portId: string, y: number, side?: PortSide) => void;
    onPortResize?: (ownerId: string, portId: string, size: number, axis: 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw') => void;
    /** Persist a port's position once its drag ends. */
    onPortCommit?: (ownerId: string, portId: string) => void;
    onPortCancel?: (ownerId: string, portId: string) => void;
    /** Bind a visible port glyph to the model element it represents. */
    onPortSelect?: (portId: string, inspect?: boolean) => void;
    layoutProviderId?: string;
    /** Deliberate density control: bundle repeated rendered endpoint pairs,
     * show every connector, or suppress wiring while inspecting structure. */
    connectionDisplay?: 'summary' | 'all' | 'none';
    /** Bypass binding/delegation intermediaries: route connectors through `bind`
     * directly to the underlying endpoints and hide pure delegate parts. */
    bypassBindings?: boolean;
    /** Counts a page puts in a box's header, by element id: the header is widened to hold them beside the name. */
    badges?: ReadonlyMap<string, readonly DiagramBadge[]>;
    /**
     * Whether a part opens a level the view does not itself draw (the parts of the definition it is typed by).
     * Without it a part is drillable only when its own children are in the view.
     */
    canDrillIn?: (partId: string) => boolean;
    /** Navigate to a separate view whose subject is a given element. */
    onNavigateToView?: (diagramId: string) => void;
    /** Map from element ID to the diagram ID of a child view about that element. */
    childViewIds?: ReadonlyMap<string, string>;
    /** Map from element ID to all connected authored views (for multi-view navigation popover). */
    connectedViewsByElement?: ReadonlyMap<string, readonly { id: string; name: string; kind: string }[]>;
}

/** A count a page puts on a box (a read view's cross-layer allocations), with the names it counts. */
/** What a box is marked with against a baseline: a status, not an element type, so it keeps its own colours. */
export type ChangeMark = 'added' | 'changed' | 'affected' | 'holds';

export interface DiagramBadge {
    text: string;
    title?: string;
    /** A mark against a baseline, drawn in that mark's colour (`CHANGE_MARKS`). */
    tone?: ChangeMark;
    /** The elements the tag counts, by id: set, a page can open them where they are modelled. */
    targets?: readonly string[];
}

/** The colour a change against a baseline is marked in, on lines. */
export const CHANGE_COLOR = '#B45309';

/** Each mark's words and colours, as a box shows it and a legend keys it. */
export const CHANGE_MARKS: Record<ChangeMark, { text: string; color: string; background: string }> = {
    added: { text: 'Added', color: '#15803D', background: '#F0FDF4' },
    changed: { text: 'Changed', color: CHANGE_COLOR, background: '#FFFBEB' },
    affected: { text: 'Affected', color: '#7C3AED', background: '#F5F3FF' },
    holds: { text: 'Holds a change', color: '#475569', background: '#F8FAFC' },
};

/** The key entries for the marks a drawing shows: one per mark used, in the order above, and the changed line. */
export function changeMarkLegend(badges: ReadonlyMap<string, readonly DiagramBadge[]> | undefined, markedLinks: ReadonlySet<string> | undefined): { label: string; color: string }[] {
    const used = new Set([...(badges?.values() ?? [])].flat().map(badge => badge.tone).filter((tone): tone is ChangeMark => Boolean(tone)));
    return [
        ...(Object.keys(CHANGE_MARKS) as ChangeMark[]).filter(mark => used.has(mark)).map(mark => ({ label: CHANGE_MARKS[mark].text, color: CHANGE_MARKS[mark].color })),
        ...(markedLinks?.size ? [{ label: 'Line added or changed', color: CHANGE_COLOR }] : []),
    ];
}


/**
 * Collapse `bind` delegation chains for the IBD "bypass delegate nodes" toggle.
 *
 * Each `bind` between two endpoints is oriented from delegate → origin using:
 *   1. composition containment (parent port delegates to nested child port),
 *   2. cross-layer `RealizedBy` allocation (System/Logical delegates to Software/Hardware),
 *   3. relay vs. terminal role (an endpoint that also carries non-bind connectors
 *      delegates to a pure-bind endpoint), propagated across multi-hop chains.
 *
 * Non-bind connectors touching a delegated endpoint are rewritten to connect the
 * terminal endpoints directly (preserving connector metadata/labels). A `bind` to
 * a port inside a port stays when the line runs to the outer port: that line
 * carries the whole port, so it cannot stand for the one inside. Any part
 * whose endpoints were bypassed and that has no remaining connectors and no
 * remaining visible children (and is not the drilled-in `focusId`) is returned
 * in `hiddenPartIds` so the layout omits the intermediary box.
 */
export function bypassBindingDelegates(
    rawConnectors: MemoRelationship[],
    allRelationships: readonly MemoRelationship[],
    childrenMap: ReadonlyMap<string, string[]>,
    portOwner: ReadonlyMap<string, string>,
    partVisible: (id: string) => boolean,
    focusId?: string,
    bindTypeNames?: ReadonlySet<string>,
    parentPort: ReadonlyMap<string, string> = new Map(),
): { connectors: MemoRelationship[]; hiddenPartIds: Set<string> } {
    const isBind = (rel: MemoRelationship): boolean => {
        const modelType = toModelType(rel.type);
        return modelType === 'bind' || (bindTypeNames?.has(modelType) ?? false);
    };
    const bindRels: MemoRelationship[] = [];
    const nonBindRels: MemoRelationship[] = [];
    for (const rel of rawConnectors) {
        if (isBind(rel)) bindRels.push(rel);
        else nonBindRels.push(rel);
    }
    if (bindRels.length === 0) return { connectors: rawConnectors, hiddenPartIds: new Set() };

    const ownerOf = (id: string): string => portOwner.get(id) ?? id;
    const parentOf = new Map<string, string>();
    for (const [parent, children] of childrenMap) {
        for (const child of children) {
            if (partVisible(child)) parentOf.set(child, parent);
        }
    }
    const isAncestor = (ancestor: string, descendant: string): boolean => {
        for (let at = parentOf.get(descendant); at; at = parentOf.get(at)) {
            if (at === ancestor) return true;
        }
        return false;
    };

    // RealizedBy allocations: source (logical/system) → target (realizing software/hardware).
    const realizedTargets = new Map<string, Set<string>>();
    for (const rel of allRelationships) {
        const t = toModelType(rel.type).toLowerCase();
        const k = rel.kind ? toModelType(rel.kind).toLowerCase() : '';
        if (t !== 'realizedby' && k !== 'realizedby') continue;
        if (!realizedTargets.has(rel.sourceId)) realizedTargets.set(rel.sourceId, new Set());
        realizedTargets.get(rel.sourceId)!.add(rel.targetId);
    }
    const isRealizedBy = (higher: string, lower: string): boolean => {
        // Check `higher` (or its ancestors) having a RealizedBy to `lower` (or its ancestors).
        for (let h: string | undefined = higher; h; h = parentOf.get(h)) {
            const targets = realizedTargets.get(h);
            if (!targets) continue;
            for (let l: string | undefined = lower; l; l = parentOf.get(l)) {
                if (targets.has(l)) return true;
            }
        }
        return false;
    };

    const hasNonBind = new Set<string>();
    for (const rel of nonBindRels) {
        hasNonBind.add(rel.sourceId);
        hasNonBind.add(rel.targetId);
    }

    const delegatesTo = new Map<string, Set<string>>();
    const delegatedFrom = new Map<string, Set<string>>();
    const addDelegation = (from: string, to: string) => {
        if (!delegatesTo.has(from)) delegatesTo.set(from, new Set());
        delegatesTo.get(from)!.add(to);
        if (!delegatedFrom.has(to)) delegatedFrom.set(to, new Set());
        delegatedFrom.get(to)!.add(from);
    };

    let undecided: MemoRelationship[] = [];
    for (const rel of bindRels) {
        const a = rel.sourceId;
        const b = rel.targetId;
        const ownerA = ownerOf(a);
        const ownerB = ownerOf(b);
        if (ownerA !== ownerB && isAncestor(ownerA, ownerB)) addDelegation(a, b);
        else if (ownerA !== ownerB && isAncestor(ownerB, ownerA)) addDelegation(b, a);
        else if (ownerA !== ownerB && isRealizedBy(ownerA, ownerB)) addDelegation(a, b);
        else if (ownerA !== ownerB && isRealizedBy(ownerB, ownerA)) addDelegation(b, a);
        else if (hasNonBind.has(a) && !hasNonBind.has(b)) addDelegation(a, b);
        else if (hasNonBind.has(b) && !hasNonBind.has(a)) addDelegation(b, a);
        else undecided.push(rel);
    }

    // Propagate orientation along multi-hop bind chains.
    let progress = true;
    while (progress && undecided.length > 0) {
        progress = false;
        const nextUndecided: MemoRelationship[] = [];
        for (const rel of undecided) {
            const a = rel.sourceId;
            const b = rel.targetId;
            const aIn = (delegatedFrom.get(a)?.size ?? 0) > 0;
            const bIn = (delegatedFrom.get(b)?.size ?? 0) > 0;
            const aOut = (delegatesTo.get(a)?.size ?? 0) > 0;
            const bOut = (delegatesTo.get(b)?.size ?? 0) > 0;
            if ((aIn && !bIn && !aOut) || (bOut && !aOut && !bIn)) {
                addDelegation(a, b);
                progress = true;
            } else if ((bIn && !aIn && !bOut) || (aOut && !bOut && !aIn)) {
                addDelegation(b, a);
                progress = true;
            } else {
                nextUndecided.push(rel);
            }
        }
        undecided = nextUndecided;
    }

    const bypassedEndpoints = new Set<string>();
    const resolveEndpoint = (start: string): string[] => {
        if (!delegatesTo.has(start)) return [start];
        const terminals = new Set<string>();
        const visited = new Set<string>([start]);
        const queue: string[] = [start];
        while (queue.length > 0) {
            const cur = queue.shift()!;
            const nexts = delegatesTo.get(cur);
            if (!nexts || nexts.size === 0) {
                terminals.add(cur);
                continue;
            }
            bypassedEndpoints.add(cur);
            for (const nxt of nexts) {
                if (visited.has(nxt)) continue;
                visited.add(nxt);
                queue.push(nxt);
            }
        }
        return terminals.size > 0 ? [...terminals] : [start];
    };

    const rewritten: MemoRelationship[] = [];
    const seenEdgeKeys = new Set<string>();
    for (const rel of nonBindRels) {
        const sources = resolveEndpoint(rel.sourceId);
        const targets = resolveEndpoint(rel.targetId);
        const multi = sources.length * targets.length > 1;
        for (const sourceId of sources) {
            for (const targetId of targets) {
                if (sourceId === targetId) continue;
                const key = `${rel.id}\u0000${sourceId}\u0000${targetId}`;
                if (seenEdgeKeys.has(key)) continue;
                seenEdgeKeys.add(key);
                rewritten.push(
                    sourceId === rel.sourceId && targetId === rel.targetId
                        ? rel
                        : { ...rel, id: multi ? `${rel.id}__${sourceId}__${targetId}` : rel.id, sourceId, targetId },
                );
            }
        }
    }

    // Keep any standalone undirected bind that was not part of a resolved delegation.
    for (const rel of undecided) {
        if (!delegatesTo.has(rel.sourceId) && !delegatesTo.has(rel.targetId)) {
            rewritten.push(rel);
        }
    }

    const reachedThroughOuterPort = (start: string): boolean => {
        for (let port = parentPort.get(start); port; port = parentPort.get(port)) {
            if (hasNonBind.has(port)) return true;
        }
        return false;
    };
    const kept = [...delegatesTo.keys()].filter(id => !bypassedEndpoints.has(id) && reachedThroughOuterPort(id));
    const keptEnds = new Set(kept);
    for (const id of kept) {
        for (const next of delegatesTo.get(id) ?? []) {
            if (!keptEnds.has(next)) { keptEnds.add(next); kept.push(next); }
        }
    }
    for (const rel of bindRels) {
        if (delegatesTo.get(rel.sourceId)?.has(rel.targetId) ? keptEnds.has(rel.sourceId)
            : delegatesTo.get(rel.targetId)?.has(rel.sourceId) && keptEnds.has(rel.targetId)) rewritten.push(rel);
    }

    // Hide parts that only existed as bypassed delegate intermediaries (no remaining
    // connectors and no remaining visible children; never hide the drilled-in focusId).
    const bypassedParts = new Set<string>();
    for (const ep of bypassedEndpoints) bypassedParts.add(ownerOf(ep));
    for (const [from] of delegatesTo) bypassedParts.add(ownerOf(from));

    const remainingConnectedParts = new Set<string>();
    for (const rel of rewritten) {
        remainingConnectedParts.add(ownerOf(rel.sourceId));
        remainingConnectedParts.add(ownerOf(rel.targetId));
    }

    const hiddenPartIds = new Set<string>();
    let hiddenProgress = true;
    while (hiddenProgress) {
        hiddenProgress = false;
        for (const partId of bypassedParts) {
            if (hiddenPartIds.has(partId) || partId === focusId) continue;
            if (remainingConnectedParts.has(partId)) continue;
            const visibleChildren = (childrenMap.get(partId) ?? []).filter(
                c => partVisible(c) && !hiddenPartIds.has(c),
            );
            if (visibleChildren.length === 0) {
                hiddenPartIds.add(partId);
                hiddenProgress = true;
            }
        }
    }

    return { connectors: rewritten, hiddenPartIds };
}

/**
 * Hard non-overlap invariant for sibling parts (inside a container or at root).
 *
 * Ensures no two boxes intersect and every pair maintains at least `(minGapX, minGapY)`
 * clearance along whichever axis separates them. Deterministic and order-preserving.
 */
export function resolveSiblingOverlaps(
    rects: readonly { id: string; x: number; y: number; width: number; height: number }[],
    minGapX = 48,
    minGapY = 56,
): Map<string, { x: number; y: number }> {
    const placed = rects
        .map(r => ({ ...r }))
        .sort((a, b) => (a.y - b.y) || (a.x - b.x) || a.id.localeCompare(b.id));
    for (let pass = 0; pass < placed.length * 4; pass++) {
        let moved = false;
        for (let i = 0; i < placed.length; i++) {
            const a = placed[i];
            for (let j = i + 1; j < placed.length; j++) {
                const b = placed[j];
                const overlapX = (a.x + a.width + minGapX) - b.x;
                const overlapXRev = (b.x + b.width + minGapX) - a.x;
                const overlapY = (a.y + a.height + minGapY) - b.y;
                const overlapYRev = (b.y + b.height + minGapY) - a.y;
                if (overlapX > 0 && overlapXRev > 0 && overlapY > 0 && overlapYRev > 0) {
                    // Push `b` along the axis requiring the smallest shift to clear `a`.
                    if (overlapX <= overlapY) {
                        b.x = a.x + a.width + minGapX;
                    } else {
                        b.y = a.y + a.height + minGapY;
                    }
                    moved = true;
                }
            }
        }
        if (!moved) break;
    }
    return new Map(placed.map(r => [r.id, { x: r.x, y: r.y }]));
}

/** Resolved `@MemoStyle` appearance from an element or relationship's SysML attributes. */
export interface ResolvedMemoStyle {
    fillColor?: string;
    borderColor?: string;
    lineColor?: string;
    textColor?: string;
    lineStyle?: 'solid' | 'dashed' | 'dotted';
    image?: string;
    imagePlacement?: 'icon' | 'header' | 'cover';
}

/**
 * Resolve `@MemoStyle` fields (`style` → `ColorStyle` element, plus optional `image`
 * and `imagePlacement`) from a part or connector's SysML attributes.
 */
export function resolveMemoStyle(
    attributes: Record<string, string> | undefined,
    model: MemoModelDTO,
): ResolvedMemoStyle {
    if (!attributes) return {};
    const result: ResolvedMemoStyle = {};
    const styleRef = attributes.style?.trim();
    if (styleRef) {
        const short = styleRef.split('::').pop()!.trim();
        const styleEl = model.elements[styleRef]
            ?? model.elements[short]
            ?? Object.values(model.elements).find(e => e.name === short || e.shortName === short);
        if (styleEl) {
            if (styleEl.attributes.fillColor) result.fillColor = styleEl.attributes.fillColor.trim();
            if (styleEl.attributes.borderColor) result.borderColor = styleEl.attributes.borderColor.trim();
            if (styleEl.attributes.lineColor) result.lineColor = styleEl.attributes.lineColor.trim();
            if (styleEl.attributes.textColor) result.textColor = styleEl.attributes.textColor.trim();
            const ls = styleEl.attributes.lineStyle?.split('::').pop()?.trim();
            if (ls === 'solid' || ls === 'dashed' || ls === 'dotted') result.lineStyle = ls;
        }
    }
    if (attributes.image?.trim()) result.image = attributes.image.trim();
    const placement = attributes.imagePlacement?.split('::').pop()?.trim();
    if (placement === 'icon' || placement === 'header' || placement === 'cover') {
        result.imagePlacement = placement;
    }
    return result;
}

/** Bundle repeated connectors after endpoint projection. The representative
 * keeps one real connector's ports and carries a count for honest labelling. */
export function summarizeConnectors(
    connectors: MemoRelationship[],
    liftEndpoint: (id: string) => string,
): MemoRelationship[] {
    return [...connectors.reduce((groups, rel) => {
        const key = `${liftEndpoint(rel.sourceId)}\u0000${liftEndpoint(rel.targetId)}`;
        const current = groups.get(key);
        if (!current) groups.set(key, { rel, ids: [rel.id] });
        else current.ids.push(rel.id);
        return groups;
    }, new Map<string, { rel: MemoRelationship; ids: string[] }>()).values()]
        .map(({ rel, ids }) => ids.length === 1 ? rel : ({
            ...rel,
            id: `bundle-${rel.id}`,
            attributes: { ...rel.attributes, bundleCount: String(ids.length), bundleIds: ids.join('\n') },
        }));
}

// ─── Layout result per part ────────────────────────────────────────────────────

interface PartLayout {
    width: number;
    height: number;
    /** child part id → position relative to this part */
    childPos: Map<string, { x: number; y: number }>;
    /** boundary ports: port id → local top-left + side */
    portPos: Map<string, { x: number; y: number; side: PortSide }>;
}

// ─── Layout ──────────────────────────────────────────────────────────────────

export async function computeInterconnectionLayout(
    model: MemoModelDTO,
    options?: InterconnectionOptions,
): Promise<LayoutResult> {
    const all = Object.values(model.elements);
    let visible = options?.viewpointFilter ? all.filter(options.viewpointFilter) : all;
    if (options?.diagramType === 'par') ({ model, shown: visible } = withConstraintBindings(model, visible));

    const portEls = new Map<string, MemoElement>();
    const partEls: MemoElement[] = [];
    for (const el of visible) {
        if (isPortElement(el)) portEls.set(el.id, el);
        else partEls.push(el);
    }
    if (partEls.length === 0) return { nodes: [], edges: [] };

    const portDisplay: PortDisplay = options?.portDisplay ?? 'all';
    const showPorts = portDisplay !== 'none';
    const nesting = options?.nesting ?? (options?.diagramType === 'containment' ? (() => {
        const partSet = new Set(partEls.map(el => el.id));
        const byGroup = new Map<string, string>();
        for (const rel of model.relationships) {
            if (rel.type === 'groupedIn' && partSet.has(rel.sourceId) && partSet.has(rel.targetId) && rel.sourceId !== rel.targetId) {
                byGroup.set(rel.sourceId, rel.targetId);
            }
        }
        return byGroup.size > 0 ? byGroup : undefined;
    })() : undefined);
    const tree = nesting ? nestedTree(partEls, nesting) : buildCompositionTree(partEls, model.relationships);

    // ── Drill-down: restrict the visible parts to the focused subtree ──
    const focusId = options?.focusId && tree.elements.has(options.focusId)
        ? options.focusId : undefined;
    const visibleParts = focusId
        ? focusSubtree(tree.childrenMap, id => tree.elements.has(id), focusId)
        : null;
    const hiddenDelegateParts = new Set<string>();
    const partVisible = (id: string) =>
        tree.elements.has(id) && (!visibleParts || visibleParts.has(id)) && !hiddenDelegateParts.has(id);

    const frameIds = new Set(focusId ? [focusId] : tree.roots);
    // Only a drilled-in focus frame is locked expanded; top-level root parts
    // can be collapsed by the user (Collapse all / individual − button).
    const lockedFrameIds = new Set(focusId ? [focusId] : []);
    const childrenOf = (id: string) => (options?.collapsedNodes?.has(id) && !lockedFrameIds.has(id))
        ? []
        : (tree.childrenMap.get(id) ?? []).filter(partVisible);

    // ── Port ownership: builder-set owner wins, else a composition edge; a
    // port owned by another port is a SysML nested port anchored to the same
    // part boundary as its ancestor ──
    const { ownerPart: portOwner, parentPort } = buildPortOwnership(portEls, partVisible, model.relationships);
    // Ownerless ports are meaningless on an IBD — drop them
    for (const portId of [...portEls.keys()]) {
        if (!portOwner.has(portId)) portEls.delete(portId);
    }
    /** A port's top-level ancestor (itself when not nested). */
    const topPortOf = (portId: string): string =>
        projectPortForDisplay(portId, 'ports', parentPort)!;
    // Boundary slots hold only top-level ports; nested ports ride with their
    // parent's slot (visible only in 'all' display).
    const portsByOwner = new Map<string, string[]>();
    for (const [portId, ownerId] of portOwner) {
        if (!portEls.has(portId) || parentPort.has(portId)) continue;
        if (!portsByOwner.has(ownerId)) portsByOwner.set(ownerId, []);
        portsByOwner.get(ownerId)!.push(portId);
    }
    const nestedOf = new Map<string, string[]>();
    if (portDisplay === 'all') {
        for (const [childId] of parentPort) {
            if (!portEls.has(childId)) continue;
            const top = topPortOf(childId);
            if (!portEls.has(top) || top === childId) continue;
            if (!nestedOf.has(top)) nestedOf.set(top, []);
            nestedOf.get(top)!.push(childId);
        }
    }
    /** Boundary rows a top port occupies: itself + its rendered nested ports. */
    const portWeight = (portId: string): number => 1 + (nestedOf.get(portId)?.length ?? 0);

    // ── Connector relationships ──
    const declaredRelTypes = options?.relationshipTypes?.length
        ? new Set(options.relationshipTypes.map(t => t.toLowerCase()))
        : undefined;
    const endpointVisible = (id: string) => portEls.has(id) || partVisible(id);
    let rawConnectors = model.relationships.filter(rel =>
        !COMPOSITION_REL_TYPES.has(rel.type)
        && !(nesting && (nesting.get(rel.sourceId) === rel.targetId || nesting.get(rel.targetId) === rel.sourceId))
        && (!declaredRelTypes || declaredRelTypes.has(rel.type.toLowerCase()))
        && endpointVisible(rel.sourceId) && endpointVisible(rel.targetId)
        && rel.sourceId !== rel.targetId
    );
    if (options?.bypassBindings) {
        const bindTypeNames = new Set(
            (model.registries?.relationships ?? [])
                .filter(definition => definition.nativeKeyword === 'bind')
                .map(definition => toModelType(definition.name)),
        );
        const bypassed = bypassBindingDelegates(
            rawConnectors,
            model.relationships,
            tree.childrenMap,
            portOwner,
            partVisible,
            focusId,
            bindTypeNames,
            parentPort,
        );
        rawConnectors = bypassed.connectors;
        for (const id of bypassed.hiddenPartIds) {
            hiddenDelegateParts.add(id);
            frameIds.delete(id);
        }
    }
    // A part inside a folded box is not drawn. A connector to it lands on the outermost folded box around
    // it, so a link between two hidden parts reads as a link between the boxes the reader can see.
    const shownBox = shownBoxOf(tree.childrenMap, options?.collapsedNodes, lockedFrameIds);
    /** The part box a connector endpoint anchors to (port → its owner). */
    const liftToPart = (id: string): string => portOwner.get(id) ?? id;
    /**
     * The endpoint a connector visibly lands on under the current port display:
     * the port itself when ports are drawn, otherwise the part box.
     *
     * Summary bundling groups by this, not by the owning part. Two connectors
     * that land on two different ports of the same box are two different lines
     * on the drawing, and collapsing them to one loses wiring the reader can
     * see is distinct — a board whose four outputs each run to their own wall
     * connector would otherwise render as a single "4 connections" stub.
     */
    const summaryEndpoint = (id: string): string => {
        const part = liftToPart(id);
        const shown = shownBox(part);
        if (shown !== part) return shown;
        return (portEls.has(id) ? projectPortForDisplay(id, portDisplay, parentPort) : undefined) ?? part;
    };
    const connectionDisplay = options?.connectionDisplay ?? 'summary';
    // Render only ports that participate in the visible topology. A connected
    // nested port keeps its ancestor proxy port visible as the group boundary.
    const connectedPortIds = new Set<string>();
    for (const rel of rawConnectors) {
        for (const endpoint of [rel.sourceId, rel.targetId]) {
            if (!portEls.has(endpoint)) continue;
            let current: string | undefined = endpoint;
            while (current && !connectedPortIds.has(current)) {
                connectedPortIds.add(current);
                current = parentPort.get(current);
            }
        }
    }
    const focusedBoundaryPorts = new Set(
        [...portOwner]
            .filter(([portId, owner]) => owner === options?.focusId && connectedPortIds.has(portId))
            .map(([portId]) => portId),
    );
    const summaryConnectors = focusedBoundaryPorts.size > 0
        ? rawConnectors.filter(rel => focusedBoundaryPorts.has(rel.sourceId) || focusedBoundaryPorts.has(rel.targetId))
        : rawConnectors;
    const connectors = connectionDisplay === 'none' ? [] : connectionDisplay === 'all'
        ? rawConnectors
        : summarizeConnectors(summaryConnectors, summaryEndpoint);
    for (const [owner, ids] of portsByOwner) {
        portsByOwner.set(owner, ids.filter(id => connectedPortIds.has(id)));
    }
    const implicitOutParts = new Set(rawConnectors.filter(r => partVisible(r.sourceId)).map(r => r.sourceId));
    const implicitInParts = new Set(rawConnectors.filter(r => partVisible(r.targetId)).map(r => r.targetId));

    /** part id → its composition parent (within the visible tree) */
    const parentOf = new Map<string, string>();
    for (const [p, cs] of tree.childrenMap) {
        for (const c of cs) if (partVisible(c)) parentOf.set(c, p);
    }

    // ── Port role: which boundary side a port sits on (see inferPortRole).
    // A nested port with no declared direction inherits its parent port's role
    // (it sits on the parent's boundary slot; the connectivity fallback reads
    // internal wiring backwards for boundary ports). ──
    const roleCache = new Map<string, 'in' | 'out'>();
    const portRole = (portId: string): 'in' | 'out' => {
        const cached = roleCache.get(portId);
        if (cached) return cached;
        const el = portEls.get(portId)!;
        let role = declaredPortRole(el);
        if (!role) {
            const parent = parentPort.get(portId);
            if (parent && portEls.has(parent)) {
                role = portRole(parent);
            } else {
                // A binding states that two ports are the same port, so its operand order says nothing about
                // direction. A port that is only bound takes the role of the port it is bound to: a delegated
                // port faces the same way as the boundary port it is delegated to.
                let src = 0, tgt = 0;
                const boundTo: string[] = [];
                for (const rel of connectors) {
                    const bind = toModelType(rel.type) === 'bind';
                    if (rel.sourceId === portId) bind ? boundTo.push(rel.targetId) : src++;
                    if (rel.targetId === portId) bind ? boundTo.push(rel.sourceId) : tgt++;
                }
                if (src === 0 && tgt === 0 && boundTo.length > 0) {
                    roleCache.set(portId, inferPortRole(el, 0, 0)); // breaks a cycle of ports bound only to each other
                    const partner = boundTo.find(id => portEls.has(id));
                    role = partner ? portRole(partner) : inferPortRole(el, 0, 0);
                } else {
                    role = inferPortRole(el, src, tgt);
                }
            }
        }
        roleCache.set(portId, role);
        return role;
    };
    /**
     * Which wall a port straddles. The view's declaration wins; a nested port
     * with no declaration of its own rides on its parent's wall (it sits in the
     * parent's slot); otherwise the direction decides, in → left, out → right.
     */
    const declaredWalls = options?.portWalls;
    const sideCache = new Map<string, PortSide>();
    const portSideOf = (portId: string): PortSide => {
        const cached = sideCache.get(portId);
        if (cached) return cached;
        const declared = declaredWalls?.get(portId);
        const parent = parentPort.get(portId);
        const side = declared
            ?? (parent && portEls.has(parent) ? portSideOf(parent) : undefined)
            ?? portSideFromRole(portRole(portId));
        sideCache.set(portId, side);
        return side;
    };

    /**
     * Room this box must reserve on each wall: the widest caption actually on
     * that wall, not the widest caption possible.
     *
     * Reserving the full `SIDE_GUTTER` unconditionally cost every box 121px a
     * side even when its ports were called `usbIn` — on a board with ports on
     * both walls that is 242px of white space the diagram never uses, which
     * pushes the whole drawing wider and shrinks the text at fit-to-view.
     *
     * The horizontal walls are not symmetric: a bottom-wall caption is drawn
     * inside the box above its square, so it costs inward room; a top-wall
     * caption hangs above its square, outside the box, so it costs none.
     */
    const wallGutters = (ports: string[]) => {
        const verticalWall = (side: 'left' | 'right') => {
            const captions = ports
                .filter(p => portSideOf(p) === side)
                .map(p => {
                    const el = portEls.get(p);
                    return portCaptionWidth(el?.name ?? '', el && portConnectorType(el));
                });
            if (captions.length === 0) return SIDE_MIN;
            return Math.max(...captions) + PORT_SIZE + PORT_LABEL_OFFSET - PORT_SIZE / 2;
        };
        const onWall = (side: PortSide) => ports.some(p => portSideOf(p) === side);
        return {
            left: verticalWall('left'),
            right: verticalWall('right'),
            top: 0,
            bottom: onWall('bottom') ? BOTTOM_GUTTER : 0,
        };
    };
    /** Room a wall's ports demand along it, including their nested groups. */
    const wallExtent = (ports: string[], side: PortSide) => ports
        .filter(p => portSideOf(p) === side)
        .reduce((total, p) => total
            + (isVerticalWall(side) ? PORT_PITCH : HORIZONTAL_PORT_PITCH)
            + (portWeight(p) - 1) * NESTED_PITCH, 0);

    // Header label width for the SysML `name : Type` notation — the name is
    // sized in full (14px bold ≈ 7.6px/char), the type at its 12px render size,
    // capped so a long type name never balloons the box (the renderer
    // ellipsizes the overflow), plus the header's horizontal padding.
    // Names never dictate diagram geometry. Long engineering identifiers are
    // shown in a tooltip and ellipsized in the card; otherwise a single label
    // can turn an otherwise useful IBD into a several-thousand-pixel strip.
    /** The widest badge a page puts in the box's header (they stack), with the gap before it. */
    const badgeWidth = (id: string) => {
        const badges = options?.badges?.get(id);
        return badges?.length ? Math.max(...badges.map(badge => textWidth(badge.text, 5.6))) : 0;
    };
    const labelWidth = (el: MemoElement) => ibdLabelWidth(el.name, el.kind) + badgeWidth(el.id);

    // ── Leaf sizing: a box tall/wide enough for its header, ports and labels ──
    const leafLayout = (el: MemoElement, ports: string[]): PartLayout => {
        const g = wallGutters(ports);
        const bodyH = Math.max(wallExtent(ports, 'left'), wallExtent(ports, 'right'), 0);
        // The first port's caption has to clear the header, so the body starts
        // a caption's height below it rather than immediately under the title.
        const firstCenter = LEAF_HEADER + PORT_CAPTION_CLEARANCE;
        const height = Math.max(firstCenter + bodyH + 8 + g.bottom, LEAF_MIN_H + g.bottom);
        const contentW = labelWidth(el);
        // A horizontal wall's ports need room ACROSS the box, between the
        // vertical walls' caption gutters — a card with four bottom-wall
        // connectors is wide because of them, not because of its name.
        const wallW = Math.max(wallExtent(ports, 'top'), wallExtent(ports, 'bottom'));
        const width = Math.max(g.left + Math.max(contentW, wallW) + g.right, LEAF_MIN_W);
        const portPos = distributePorts(ports, {
            width, height,
            bodyTop: LEAF_HEADER, bodyBottom: height - PAD_BOTTOM / 2 - g.bottom,
            bodyLeft: g.left, bodyRight: width - g.right,
            sideOf: portSideOf, weightOf: portWeight, minCenterY: firstCenter,
            singleCenterY: Math.max((height - g.bottom) / 2, firstCenter),
        });
        return { width, height, childPos: new Map(), portPos };
    };

    /**
     * Where the view put each of `ids`, all children of `parentId`, or undefined
     * unless it saved a box and every port for each one in that frame.
     */
    const savedPlacement = (ids: readonly string[], parentId: string | undefined) => {
        const saved = options?.saved?.nodes;
        if (!saved) return undefined;
        const placed = new Map<string, { x: number; y: number }>();
        for (const id of ids) {
            const entry = saved[id];
            if (!entry || !Number.isFinite(entry.x) || !Number.isFinite(entry.y) || !entry.width || !entry.height) return undefined;
            if (entry.parent !== undefined && (entry.parent || undefined) !== parentId) return undefined;
            const ports = showPorts ? portsByOwner.get(id) ?? [] : [];
            if (ports.some(portId => !Number.isFinite(entry.ports?.[portId]?.x) || !Number.isFinite(entry.ports?.[portId]?.y))) return undefined;
            placed.set(id, { x: entry.x, y: entry.y });
        }
        // Reject stale saved placements that overlap two sibling parts — parts must never overlap.
        const savedBoxes = ids.map(id => {
            const p = placed.get(id)!;
            const s = layouts.get(id);
            return { id, x: p.x, y: p.y, w: s?.width ?? 0, h: s?.height ?? 0 };
        });
        for (let i = 0; i < savedBoxes.length; i++) {
            for (let j = i + 1; j < savedBoxes.length; j++) {
                const a = savedBoxes[i], b = savedBoxes[j];
                if (a.w > 0 && b.w > 0 && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) {
                    return undefined;
                }
            }
        }
        return placed;
    };

    // Arranging and routing are answered from what was computed before whenever their inputs are the same.
    const answers = { beforeComputing: options?.beforeComputing };
    const arrange = (input: Parameters<typeof resolveGraphLayout>[0]) =>
        answerOfAsync('arrange', input, () => resolveGraphLayout(input), answers);

    // ── Recursive container layout ──
    const layouts = new Map<string, PartLayout>();
    /** ELK's crossing-minimised y per own-port, captured during a container pass. */
    const portElkY = new Map<string, Map<string, number>>();
    /** The same for the horizontal walls, where the ordering axis is x. */
    const portElkX = new Map<string, Map<string, number>>();

    const layoutPart = async (partId: string): Promise<PartLayout> => {
        const kids = childrenOf(partId);
        const ownPorts = showPorts ? (portsByOwner.get(partId) ?? []) : [];
        const el = tree.elements.get(partId)!;

        if (kids.length === 0) {
            const l = leafLayout(el, ownPorts);
            layouts.set(partId, l);
            return l;
        }

        const kidLayouts = new Map<string, PartLayout>();
        for (const cid of kids) kidLayouts.set(cid, await layoutPart(cid));

        const kidSet = new Set(kids);
        const ownPortSet = new Set(ownPorts);
        // Lift any connector endpoint to the direct child of this container it
        // belongs to (or this container's own port — a nested port counts as
        // its top-level ancestor's slot), else undefined.
        const liftHere = (id: string): string | undefined => {
            if (portEls.has(id)) {
                const top = topPortOf(id);
                if (ownPortSet.has(top)) return top;
            }
            let cur: string | undefined = liftToPart(id);
            while (cur && !kidSet.has(cur)) cur = parentOf.get(cur);
            return cur;
        };
        /** The rendered top-level port a connector endpoint anchors to on `kid`. */
        const portOnKid = (endpointId: string, kid: string): string | undefined => {
            if (!portEls.has(endpointId) || portOwner.get(endpointId) !== kid) return undefined;
            const top = topPortOf(endpointId);
            return portsByOwner.get(kid)?.includes(top) ? top : undefined;
        };
        const elkEdges: {
            id: string; source: string; target: string;
            sourcePort?: string; targetPort?: string;
        }[] = [];
        const connectedKids = new Set<string>();
        /** The widest label on a connector between two of this part's children. */
        let widestLabel = 0;
        connectors.forEach((rel, i) => {
            const s = liftHere(rel.sourceId);
            const t = liftHere(rel.targetId);
            if (s && t && s !== t && kidSet.has(s) && kidSet.has(t)) {
                const text = connectorLabelText(rel, model);
                if (text) widestLabel = Math.max(widestLabel, connectorLabelWidth(text));
            }
            if (s && t && s !== t) {
                elkEdges.push({
                    id: `ic-${i}`, source: s, target: t,
                    sourcePort: portOnKid(rel.sourceId, s),
                    targetPort: portOnKid(rel.targetId, t),
                });
                if (kidSet.has(s)) connectedKids.add(s);
                if (kidSet.has(t)) connectedKids.add(t);
            }
        });

        // Orphans: leaf children with no ports and no connector — packed into a
        // grid rather than scattered across an inflated frame.
        const partitioned = partitionChildren(kids, {
            isConnected: k => connectedKids.has(k),
            hasChildParts: k => (tree.childrenMap.get(k) ?? []).some(partVisible),
            portCount: k => portsByOwner.get(k)?.length ?? 0,
        });

        const g = wallGutters(ownPorts);
        // A port on the wall of a part inside stands half out of it, into the room this wall keeps for its captions.
        for (const side of ['left', 'right'] as const) {
            if (ownPorts.some(p => portSideOf(p) === side) && kids.some(kid => portsByOwner.get(kid)?.some(p => portSideOf(p) === side))) g[side] += PORT_SIZE / 2;
        }
        const childPos = new Map<string, { x: number; y: number }>();
        let contentW = 0;
        let contentBottom = 0;
        // An automatic view puts back what its previous pass placed, so neither arranging nor the orphan grid runs.
        const fromPrevious = placeFromPrevious(kids, partId, id => kidLayouts.get(id)!, options?.previous, { left: g.left, top: HEADER_BAND });
        for (const [id, at] of fromPrevious ?? []) {
            childPos.set(id, at);
            contentW = Math.max(contentW, at.x - g.left + kidLayouts.get(id)!.width);
            contentBottom = Math.max(contentBottom, at.y + kidLayouts.get(id)!.height);
        }
        const elkKids = fromPrevious ? [] : partitioned.flowKids;
        const orphanKids = fromPrevious ? [] : partitioned.orphanKids;

        if (elkKids.length > 0) {
            // `rosHost` is the ROS extension's spelling; `host` is the generic
            // one. Neither is inferred from a package name: where a node is
            // DECLARED is not where it runs.
            const hostOf = (id: string): string | undefined => {
                const attributes = tree.elements.get(id)?.attributes;
                return attributes?.rosHost || attributes?.host || undefined;
            };
            const kidPorts = (id: string): { id: string; side: PortSide }[] =>
                (portsByOwner.get(id) ?? []).map(portId => ({ id: portId, side: portSideOf(portId) }));
            const savedKids = savedPlacement(elkKids, partId);
            const resolved: Pick<ResolvedGraphLayout, 'children' | 'graphPortY'> = savedKids ? {
                children: elkKids.map(id => ({
                    id, width: kidLayouts.get(id)!.width, height: kidLayouts.get(id)!.height,
                    x: savedKids.get(id)!.x - g.left, y: savedKids.get(id)!.y - HEADER_BAND,
                })),
            } : await arrange({
                id: `container-${partId}`,
                nodes: elkKids.map(id => ({
                    id,
                    width: kidLayouts.get(id)!.width,
                    height: kidLayouts.get(id)!.height,
                    ports: kidPorts(id),
                    // Where the element runs, when the model says so. Two hosts
                    // among the children make the arrangement columns, which is
                    // what a cross-host view is for.
                    host: hostOf(id),
                })),
                edges: elkEdges,
                // This container's own boundary ports take part in the same
                // pass, so a pass-through connector is ordered against the
                // internal wiring instead of being placed blind.
                graphPorts: ownPorts.map(portId => ({ id: portId, side: portSideOf(portId) })),
                // Wide enough for the label of a link between neighbours to sit in the gap, clear of the port
                // squares and captions on either side. Scale vertical gap with internal sibling edge density
                // so parallel tracks have clean horizontal routing corridors.
                gapX: Math.max(54, widestLabel + PORT_SIZE + 16),
                gapY: Math.max(64, Math.min(120, 58 + Math.ceil(elkEdges.filter(e => kidSet.has(e.source) && kidSet.has(e.target)).length / 4) * 10)),
                // IBDs are boards, not process lanes. Compare horizontal,
                // vertical and compact candidates, favouring a square-ish
                // footprint when routing costs are comparable.
                targetAspect: 1.3,
                directedFlowAxis: 'AUTO',
                preferBalancedLayout: true,
                layoutProviderId: options?.layoutProviderId,
            });
            for (const c of resolved.children) {
                const x = c.x + g.left;
                const y = c.y + HEADER_BAND;
                childPos.set(c.id, { x, y });
                contentW = Math.max(contentW, x - g.left + c.width);
                contentBottom = Math.max(contentBottom, y + c.height);
                // Keep the child's own port slots — its box was already sized
                // around them — but hand the slots out in the order the layout
                // engine minimised crossings for. Vertical walls are re-dealt
                // from the engine's y, horizontal walls from its x.
                if (c.portY || c.portX) {
                    applyPortOrder(kidLayouts.get(c.id)!.portPos, c.portY ?? new Map(), c.portX);
                }
            }
            if (resolved.graphPortY) {
                portElkY.set(partId, new Map(
                    [...resolved.graphPortY].map(([portId, y]) => [portId, y + HEADER_BAND]),
                ));
            }
        }

        // ── Crossing-reducing port order (barycentre sweeps) ──
        // Whichever strategy placed the boxes, each port then moves to the
        // slot nearest what it is wired to — the classic Sugiyama port-ordering
        // step, run over the geometry that was actually chosen. Slots are
        // re-dealt, never invented, so no box has to grow.
        const sweptKids = fromPrevious ? [...fromPrevious.keys()] : elkKids;
        if (sweptKids.length > 0 && elkEdges.length > 0) {
            const contentCentre = (HEADER_BAND + Math.max(contentBottom, HEADER_BAND)) / 2;
            const ownY = new Map<string, number>(portElkY.get(partId) ?? []);
            const ownX = new Map<string, number>(portElkX.get(partId) ?? []);
            // Both axes are swept: a vertical wall orders by the y of what each
            // port is wired to, a horizontal wall by the x. One axis alone left
            // every bottom-wall port with the same barycentre and no order.
            const endpointPos = (nodeId: string, portId?: string): { x: number; y: number } | undefined => {
                if (ownPortSet.has(nodeId)) {
                    return { x: ownX.get(nodeId) ?? contentW / 2, y: ownY.get(nodeId) ?? contentCentre };
                }
                const pos = childPos.get(nodeId);
                const kidLayout = kidLayouts.get(nodeId);
                if (!pos || !kidLayout) return undefined;
                const port = portId ? kidLayout.portPos.get(portId) : undefined;
                return port
                    ? { x: pos.x + port.x + PORT_SIZE / 2, y: pos.y + port.y + PORT_SIZE / 2 }
                    : { x: pos.x + kidLayout.width / 2, y: pos.y + kidLayout.height / 2 };
            };
            const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
            // Two sweeps: the first orders against the boxes, the second
            // against the ports the first sweep moved.
            for (let sweep = 0; sweep < 2; sweep++) {
                const wiredToY = new Map<string, number[]>();
                const wiredToX = new Map<string, number[]>();
                const record = (portId: string | undefined, at: { x: number; y: number } | undefined) => {
                    if (portId === undefined || at === undefined) return;
                    for (const [bucket, value] of [[wiredToY, at.y], [wiredToX, at.x]] as const) {
                        if (!bucket.has(portId)) bucket.set(portId, []);
                        bucket.get(portId)!.push(value);
                    }
                };
                for (const edge of elkEdges) {
                    const sourceAt = endpointPos(edge.source, edge.sourcePort);
                    const targetAt = endpointPos(edge.target, edge.targetPort);
                    record(edge.sourcePort ?? (ownPortSet.has(edge.source) ? edge.source : undefined), targetAt);
                    record(edge.targetPort ?? (ownPortSet.has(edge.target) ? edge.target : undefined), sourceAt);
                }
                for (const kid of sweptKids) {
                    const kidLayout = kidLayouts.get(kid)!;
                    const placedY = new Map<string, number>();
                    const placedX = new Map<string, number>();
                    for (const portId of kidLayout.portPos.keys()) {
                        const ys = wiredToY.get(portId);
                        if (ys?.length) placedY.set(portId, mean(ys));
                        const xs = wiredToX.get(portId);
                        if (xs?.length) placedX.set(portId, mean(xs));
                    }
                    if (placedY.size > 1 || placedX.size > 1) {
                        applyPortOrder(kidLayout.portPos, placedY, placedX);
                    }
                }
                for (const portId of ownPorts) {
                    const ys = wiredToY.get(portId);
                    if (ys?.length) ownY.set(portId, mean(ys));
                    const xs = wiredToX.get(portId);
                    if (xs?.length) ownX.set(portId, mean(xs));
                }
            }
            if (ownY.size > 0) portElkY.set(partId, ownY);
            if (ownX.size > 0) portElkX.set(partId, ownX);
        }

        // ── Orphan grid, packed below the connected content ──
        if (orphanKids.length > 0) {
            const maxColW = Math.max(...orphanKids.map(k => kidLayouts.get(k)!.width));
            const avail = Math.max(contentW, maxColW);
            const cols = Math.max(1, Math.min(orphanKids.length, Math.floor((avail + ORPHAN_GAP) / (maxColW + ORPHAN_GAP)) || 1));
            const gridTop = (contentBottom > 0 ? contentBottom + ORPHAN_GAP : HEADER_BAND);
            let col = 0, rowTop = gridTop, rowH = 0, rowStart = 0;
            for (const k of orphanKids) {
                const kl = kidLayouts.get(k)!;
                const x = g.left + col * (maxColW + ORPHAN_GAP);
                childPos.set(k, { x, y: rowTop });
                contentW = Math.max(contentW, x - g.left + kl.width);
                rowH = Math.max(rowH, kl.height);
                rowStart = Math.max(rowStart, rowTop + kl.height);
                col++;
                if (col >= cols) { col = 0; rowTop += rowH + ORPHAN_GAP; rowH = 0; }
            }
            contentBottom = Math.max(contentBottom, rowStart);
        }

        // Hard non-overlap invariant + dense single-row wrapping:
        // 1. If ELK laid out 6+ siblings in a single ultra-wide horizontal strip
        //    (e.g. an 8-module software chain), wrap them into a balanced 2-row
        //    grid with a generous central horizontal bus corridor and wider column
        //    gaps so orthogonal connectors never run out of track space.
        // 2. Run `resolveSiblingOverlaps` so no two siblings can ever overlap.
        if (!fromPrevious && childPos.size > 1) {
            const internalEdgeCount = elkEdges.filter(e => kidSet.has(e.source) && kidSet.has(e.target)).length;
            const corridorPad = internalEdgeCount > 0 ? Math.min(72, Math.max(24, Math.ceil(internalEdgeCount / 4) * 10)) : 0;
            const minGapX = Math.max(76, widestLabel + PORT_SIZE + 16);
            const minGapY = Math.max(64, 56 + Math.min(64, Math.ceil(internalEdgeCount / 4) * 10));

            let rawRects = [...childPos.entries()].map(([id, at]) => ({
                id,
                x: at.x,
                y: at.y,
                width: kidLayouts.get(id)!.width,
                height: kidLayouts.get(id)!.height,
            }));

            // Detect an ultra-wide single-row strip of >= 6 siblings and wrap into 2 balanced rows.
            if (!savedPlacement(kids, partId) && rawRects.length >= 6) {
                const xs = rawRects.map(r => r.x);
                const ys = rawRects.map(r => r.y);
                const spanW = Math.max(...rawRects.map(r => r.x + r.width)) - Math.min(...xs);
                const spanH = Math.max(...rawRects.map(r => r.y + r.height)) - Math.min(...ys);
                const rowBand = Math.max(...rawRects.map(r => r.height)) * 1.3;
                if (spanW > 1000 && spanH <= rowBand && spanW / Math.max(1, spanH) > 3.2) {
                    const ordered = [...rawRects].sort((a, b) => a.x - b.x);
                    const cols = Math.ceil(ordered.length / 2);
                    const row1H = Math.max(...ordered.slice(0, cols).map(r => r.height));
                    const busGapY = Math.max(110, minGapY);
                    const wrapped: typeof rawRects = [];
                    for (let row = 0; row < 2; row++) {
                        let cx = g.left;
                        const cy = HEADER_BAND + (row === 0 ? 0 : row1H + busGapY);
                        const slice = ordered.slice(row * cols, (row + 1) * cols);
                        for (const item of slice) {
                            wrapped.push({ ...item, x: cx, y: cy });
                            cx += item.width + minGapX;
                        }
                    }
                    rawRects = wrapped;
                }
            }

            const resolvedPos = resolveSiblingOverlaps(
                rawRects.map(r => ({ ...r, y: r.y + corridorPad })),
                minGapX,
                minGapY,
            );
            contentW = 0;
            contentBottom = 0;
            for (const [id, at] of resolvedPos) {
                childPos.set(id, at);
                contentW = Math.max(contentW, at.x - g.left + kidLayouts.get(id)!.width);
                contentBottom = Math.max(contentBottom, at.y + kidLayouts.get(id)!.height + corridorPad);
            }
        }

        // A line that runs back leaves a part by the wall that faces the frame, so
        // the frame keeps a lane for each one there; without it they run outside.
        if (!fromPrevious && !savedPlacement(kids, partId)) {
            const right = g.left + contentW + g.right;
            const roomOf = (kid: string, side: 'left' | 'right') => side === 'left' ? childPos.get(kid)!.x : right - childPos.get(kid)!.x - kidLayouts.get(kid)!.width;
            for (const side of ['left', 'right'] as const) {
                const returning = elkEdges.flatMap(edge => {
                    if (!childPos.has(edge.source) || !childPos.has(edge.target)) return [];
                    return ([[edge.source, edge.sourcePort, edge.target], [edge.target, edge.targetPort, edge.source]] as const)
                        .filter(([kid, port, other]) => port !== undefined && portSideOf(port) === side && roomOf(other, side) >= roomOf(kid, side))
                        .map(([kid]) => roomOf(kid, side));
                });
                if (returning.length === 0) continue;
                const nearest = Math.min(...returning);
                const lanes = returning.filter(room => room < nearest + 2 * RETURN_LANE).length;
                const short = PORT_SIZE / 2 + RETURN_LANE * (lanes + 1) - nearest;
                if (short <= 0) continue;
                g[side] += short;
                if (side === 'left') for (const [kid, at] of childPos) childPos.set(kid, { ...at, x: at.x + short });
            }
        }

        // The frame bar sets name and type on one row after the IBD badge, so it needs both widths side by side.
        const headerW = parentOf.has(partId)
            ? Math.min(labelWidth(el) + 32, IBD_CARD_MAX_W) + IBD_HEADER_CONTROLS_W
            : Math.min(FRAME_BADGE_W + textWidth(el.name, 8) + textWidth(`: ${el.kind}`, 6.6) + 24, FRAME_HEADER_MAX_W) + badgeWidth(el.id);
        // A horizontal wall's ports have to fit ACROSS the frame between the
        // vertical caption gutters, and a bottom wall's captions need room
        // inside above the edge, so both walls can widen or deepen the frame.
        const wallW = Math.max(wallExtent(ownPorts, 'top'), wallExtent(ownPorts, 'bottom'));
        let width = Math.max(g.left + Math.max(contentW, wallW) + g.right, headerW, LEAF_MIN_W);
        let height = Math.max(
            contentBottom + PAD_BOTTOM + g.bottom,
            HEADER_BAND + PAD_BOTTOM + 8 + g.bottom,
        );

        // ── Snap own boundary ports onto the frame, keeping the engine's order
        // along each wall and enforcing a minimum pitch (a port's nested ports
        // extend its group along the wall) so labels never overlap ──
        const portPos = new Map<string, { x: number; y: number; side: PortSide }>();
        const elkY = portElkY.get(partId) ?? new Map<string, number>();
        const elkX = portElkX.get(partId) ?? new Map<string, number>();
        for (const side of ['left', 'right'] as const) {
            const group = ownPorts.filter(p => portSideOf(p) === side)
                .sort((a, b) => (elkY.get(a) ?? 0) - (elkY.get(b) ?? 0));
            let prevBottom = -Infinity;
            for (const pid of group) {
                const loneCenter = Math.max((height - g.bottom) / 2, HEADER_BAND + PORT_CAPTION_CLEARANCE);
                const firstCenter = HEADER_BAND + PORT_CAPTION_CLEARANCE;
                let cy = (elkY.get(pid) ?? (group.length === 1 ? loneCenter : firstCenter));
                cy = Math.max(cy, firstCenter, prevBottom + PORT_PITCH);
                const groupBottom = cy + (portWeight(pid) - 1) * NESTED_PITCH;
                prevBottom = groupBottom;
                portPos.set(pid, {
                    x: side === 'left' ? -PORT_SIZE / 2 : width - PORT_SIZE / 2,
                    y: cy - PORT_SIZE / 2,
                    side,
                });
                height = Math.max(height, groupBottom + PORT_PITCH / 2 + PAD_BOTTOM + g.bottom);
            }
        }
        // ── The horizontal walls, dealt across the frame in the order the
        // barycentre sweep settled on. There is no ELK x for a boundary port
        // (its stand-in node is layer-pinned, not placed), so the sweep's
        // barycentre is the ordering signal, and the slots themselves are
        // spread evenly between the vertical gutters. ──
        for (const side of ['top', 'bottom'] as const) {
            const group = ownPorts.filter(p => portSideOf(p) === side)
                .sort((a, b) => (elkX.get(a) ?? 0) - (elkX.get(b) ?? 0));
            if (group.length === 0) continue;
            const from = g.left;
            const to = Math.max(width - g.right, from);
            const span = to - from;
            let prevEnd = -Infinity;
            for (const [index, pid] of group.entries()) {
                let cx = from + (group.length === 1
                    ? span / 2
                    : (index + 0.5) / group.length * span);
                cx = Math.max(cx, from + HORIZONTAL_PORT_PITCH / 2, prevEnd + HORIZONTAL_PORT_PITCH);
                prevEnd = cx + (portWeight(pid) - 1) * NESTED_PITCH;
                portPos.set(pid, { x: cx - PORT_SIZE / 2, y: 0, side });
                width = Math.max(width, prevEnd + HORIZONTAL_PORT_PITCH / 2 + g.right);
            }
        }
        // Ports were snapped to the pre-growth width and height; re-pin the far
        // walls now that both are final. Neither pass changes the other's axis,
        // so one re-pin is enough.
        for (const [, p] of portPos) {
            if (p.side === 'right') p.x = width - PORT_SIZE / 2;
            if (p.side === 'top') p.y = -PORT_SIZE / 2;
            if (p.side === 'bottom') p.y = height - PORT_SIZE / 2;
        }

        const l: PartLayout = { width, height, childPos, portPos };
        layouts.set(partId, l);
        return l;
    };

    const roots = focusId
        ? [focusId]
        : tree.roots.filter(id => partVisible(id));
    for (const rootId of roots) await layoutPart(rootId);

    // ── Position roots (context frame + external systems) with one ELK pass so
    // cross-boundary connectors run around the frame, not through it ──
    const rootPos = new Map<string, { x: number; y: number }>();
    const savedRoots = roots.length > 1 ? savedPlacement(roots, undefined)
        ?? placeFromPrevious(roots, undefined, id => layouts.get(id)!, options?.previous, { left: 0, top: 0 }, 60) : undefined;
    if (roots.length === 1) {
        rootPos.set(roots[0], { x: 0, y: 0 });
    } else if (savedRoots) {
        for (const [id, at] of savedRoots) rootPos.set(id, at);
    } else {
        const rootOf = (id: string): string | undefined => {
            let cur: string | undefined = liftToPart(id);
            const seen = new Set<string>();
            while (cur && parentOf.has(cur) && !seen.has(cur)) { seen.add(cur); cur = parentOf.get(cur); }
            return cur && roots.includes(cur) ? cur : (roots.includes(id) ? id : cur);
        };
        const rootSet = new Set(roots);
        const rootEdges: { id: string; source: string; target: string; sourceAnchorY?: number; targetAnchorY?: number }[] = [];
        const rootAnchorY = (endpointId: string, rootId: string): number => {
            if (portEls.has(endpointId) && portOwner.get(endpointId) === rootId) {
                const top = topPortOf(endpointId);
                const p = layouts.get(rootId)?.portPos.get(top);
                if (p) return p.y + PORT_SIZE / 2;
            }
            return layouts.get(rootId)!.height / 2;
        };
        connectors.forEach((rel, i) => {
            const s = rootOf(rel.sourceId);
            const t = rootOf(rel.targetId);
            if (s && t && s !== t && rootSet.has(s) && rootSet.has(t)) {
                rootEdges.push({
                    id: `root-${i}`, source: s, target: t,
                    sourceAnchorY: rootAnchorY(rel.sourceId, s),
                    targetAnchorY: rootAnchorY(rel.targetId, t),
                });
            }
        });
        // When cross-root edges flow primarily right-wall → left-wall (the standard
        // IBD left-to-right dataflow between containers, e.g. Hardware → Software),
        // lay roots out HORIZONTALLY so connectors cross a clean central corridor
        // instead of looping over the top and down the far-left edge.
        let horizontalCrossFlow = 0;
        for (const rel of connectors) {
            const sr = rootOf(rel.sourceId), tr = rootOf(rel.targetId);
            if (!sr || !tr || sr === tr) continue;
            const sSide = portEls.has(rel.sourceId) ? portSideOf(topPortOf(rel.sourceId)) : 'right';
            const tSide = portEls.has(rel.targetId) ? portSideOf(topPortOf(rel.targetId)) : 'left';
            if ((sSide === 'right' && tSide === 'left') || (sSide === 'left' && tSide === 'right')) {
                horizontalCrossFlow++;
            }
        }
        const rootGapX = Math.max(ROOT_GAP, horizontalCrossFlow > 0 ? 110 : ROOT_GAP);
        const resolved = await arrange({
            id: 'interconnection-roots',
            nodes: roots.map(id => ({
                id,
                width: layouts.get(id)!.width,
                height: layouts.get(id)!.height,
                ports: (portsByOwner.get(id) ?? []).map(portId => ({ id: portId, side: portSideOf(portId) })),
            })),
            edges: rootEdges,
            gapX: rootGapX,
            gapY: ROOT_GAP,
            targetAspect: horizontalCrossFlow > 0 ? 2.2 : 1.3,
            directedFlowAxis: horizontalCrossFlow > 0 ? 'RIGHT' : 'AUTO',
            preferBalancedLayout: horizontalCrossFlow === 0,
            layoutProviderId: options?.layoutProviderId,
        });
        for (const c of resolved.children) rootPos.set(c.id, { x: c.x, y: c.y });
        // Safety net for any root ELK dropped
        let cursorX = 0;
        for (const id of roots) {
            if (!rootPos.has(id)) { rootPos.set(id, { x: cursorX, y: 0 }); cursorX += layouts.get(id)!.width + ROOT_GAP; }
        }
        // Hard non-overlap invariant across root parts / frames.
        if (rootPos.size > 1) {
            const separatedRoots = resolveSiblingOverlaps(
                [...rootPos.entries()].map(([id, at]) => ({
                    id, x: at.x, y: at.y,
                    width: layouts.get(id)!.width,
                    height: layouts.get(id)!.height,
                })),
                ROOT_GAP,
                ROOT_GAP,
            );
            for (const [id, at] of separatedRoots) rootPos.set(id, at);
        }
    }

    // ── Port info per owner (local coords, for the node renderer). A port's
    // nested ports render as smaller squares stacked below it, straddling the
    // same boundary edge. ──
    const portInfoByOwner = new Map<string, PortInfo[]>();
    for (const [ownerId, portIds] of portsByOwner) {
        const l = layouts.get(ownerId);
        if (!l) continue;
        const infos: PortInfo[] = [];
        for (const portId of portIds) {
            const p = l.portPos.get(portId);
            if (!p) continue;
            const pel = portEls.get(portId)!;
            const nestedIds = nestedOf.get(portId) ?? [];
            // A connector's pins cluster as ONE larger port on the parent wall:
            // inputs range along the outer edge, outputs along the inner edge, so
            // the group reads as a single multi-conductor feature rather than a run
            // of squares marching off the box. On the right/bottom walls every pin
            // sits on the outer edge (a two-sided split there would point outputs
            // back into the box).
            const hasNested = nestedIds.length > 0;
            infos.push({
                id: portId, name: pel.name, x: p.x, y: p.y, side: p.side,
                direction: portDirection(pel) ?? portRole(portId),
                nestedCount: hasNested ? nestedIds.length : undefined,
                labelWidth: portCaptionWidth(pel.name, portConnectorType(pel)),
                connectorType: portConnectorType(pel),
            });
            if (!hasNested) continue;
            // Every nested pin STRADDLES the same wall as its parent (its cross-wall
            // coordinate equals the parent's), stacked ALONG the wall so the run of
            // small ports sits ON the edge and reads as one larger boundary feature.
            const vertical = isVerticalWall(p.side);
            const base = vertical ? p.y : p.x;   // along-wall origin
            const cross = vertical ? p.x : p.y;  // parent's straddle position on the wall
            nestedIds.forEach((childId, i) => {
                const cel = portEls.get(childId)!;
                const along = base + NESTED_PIN_INSET + i * NESTED_PITCH;
                infos.push({
                    id: childId, name: cel.name,
                    x: vertical ? cross : along,
                    y: vertical ? along : cross,
                    side: p.side, direction: portDirection(cel) ?? portRole(childId),
                    size: NESTED_PORT_SIZE, nested: true, parentId: portId,
                    labelWidth: portCaptionWidth(cel.name, portConnectorType(cel)),
                    connectorType: portConnectorType(cel),
                });
            });
        }
        portInfoByOwner.set(ownerId, infos);
    }

    // ── Emit ReactFlow nodes (parents before children, child coords relative) ──
    const nodes: Node[] = [];
    const absolutePos = new Map<string, { x: number; y: number }>();
    const emitPart = (
        partId: string,
        parentId?: string,
        relPos?: { x: number; y: number },
        parentAbs = { x: 0, y: 0 },
        parentBounds?: { width: number; height: number },
        parentIsFrame = false,
    ) => {
        const el = tree.elements.get(partId)!;
        const l = layouts.get(partId)!;
        const memoStyle = resolveMemoStyle(el.attributes, model);
        // Must stay 6-digit hex: the renderer composes alpha suffixes onto it
        // (`color + 'B0'`), and a 3-digit fallback would silently produce an
        // invalid colour that CSSOM drops — border-less, fill-less boxes.
        const color = options?.legendColorOf?.(el)
            || memoStyle.borderColor
            || memoStyle.fillColor
            || elementColors.elementColor(el, model);
        const pos = relPos ?? rootPos.get(partId)!;
        const abs = parentId
            ? { x: parentAbs.x + pos.x, y: parentAbs.y + pos.y }
            : pos;
        absolutePos.set(partId, abs);
        const hasChildren = (tree.childrenMap.get(partId) ?? []).some(partVisible);
        const isContainer = hasChildren;
        nodes.push({
            id: partId,
            type: 'interconnectionNode',
            position: pos,
            ...(parentId ? {
                parentId,
                // Direct children of the IBD frame must never overlap its
                // title bar. Nested containers retain React Flow's standard
                // full-parent extent.
                extent: parentIsFrame && parentBounds
                    ? [[0, INTERCONNECTION_HEADER_HEIGHT], [
                        Math.max(0, parentBounds.width - l.width),
                        Math.max(INTERCONNECTION_HEADER_HEIGHT, parentBounds.height - l.height),
                    ]]
                    : 'parent' as const,
            } : {}),
            data: {
                label: el.name,
                kind: el.kind,
                layer: el.layer,
                color,
                ...(memoStyle.fillColor ? { bgColor: memoStyle.fillColor } : {}),
                ...(memoStyle.borderColor ? { borderColor: memoStyle.borderColor } : {}),
                ...(memoStyle.textColor ? { textColor: memoStyle.textColor } : {}),
                ...(memoStyle.image ? { image: memoStyle.image, imagePlacement: memoStyle.imagePlacement ?? 'icon' } : {}),
                isContainer,
                isFrame: !parentId && isContainer,
                hasChildren,
                isCollapsed: options?.collapsedNodes?.has(partId) ?? false,
                onToggleCollapse: hasChildren && options?.onToggleCollapse
                    ? () => options.onToggleCollapse!(partId)
                    : undefined,
                // The frame is the diagram's root; drilling into it is a no-op.
                // A part with parts in the view drills unless it is the frame; a part without any drills when
                // the definition it is typed by has some.
                onDrillIn: (hasChildren ? !!parentId : !!options?.canDrillIn?.(partId)) && options?.onDrillIn
                    ? () => options.onDrillIn!(partId)
                    : undefined,
                onNavigateToView: options?.childViewIds?.has(partId) && options?.onNavigateToView
                    ? () => options.onNavigateToView!(options.childViewIds!.get(partId)!)
                    : undefined,
                connectedViews: options?.connectedViewsByElement?.get(partId),
                onOpenConnectedView: options?.onNavigateToView,
                ports: portInfoByOwner.get(partId) ?? [],
                showPortText: options?.showPortText !== false,
                implicitIn: showPorts && implicitInParts.has(partId),
                implicitOut: showPorts && implicitOutParts.has(partId),
                onPortMove: options?.onPortMove
                    ? (portId: string, y: number, side?: PortSide) => options.onPortMove!(partId, portId, y, side)
                    : undefined,
                onPortCommit: options?.onPortCommit
                    ? (portId: string) => options.onPortCommit!(partId, portId)
                    : undefined,
                onPortCancel: options?.onPortCancel
                    ? (portId: string) => options.onPortCancel!(partId, portId)
                    : undefined,
                onPortResize: options?.onPortResize
                    ? (portId: string, size: number, axis: 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw') => options.onPortResize!(partId, portId, size, axis)
                    : undefined,
                onPortSelect: options?.onPortSelect
                    ? (portId: string, inspect?: boolean) => options.onPortSelect!(portId, inspect)
                    : undefined,
            },
            style: { width: l.width, height: l.height },
        });
        for (const [cid, rel] of l.childPos) emitPart(cid, partId, rel, abs, l, !parentId && isContainer);
    };
    for (const rootId of roots) emitPart(rootId);

    // ── Connector edges — anchored to port handles, orthogonal smoothstep ──
    // A port on a container boundary carries an outer face (toward siblings /
    // external systems) and an inner face (toward its own nested parts). Route
    // each connector to whichever face points at its other endpoint so a
    // pass-through port doesn't loop around the frame.
    const isInside = (partId: string, ancestorId: string): boolean => {
        let cur: string | undefined = partId;
        const seen = new Set<string>();
        while (cur && !seen.has(cur)) {
            if (cur === ancestorId) return true;
            seen.add(cur);
            cur = parentOf.get(cur);
        }
        return false;
    };
    const portHandle = (portId: string, otherEndpointId: string): string => {
        const owner = portOwner.get(portId)!;
        const otherPart = liftToPart(otherEndpointId);
        return isInside(otherPart, owner) ? `${portId}${INNER_HANDLE_SUFFIX}` : portId;
    };

    /** The rendered port a connector endpoint anchors to under the current
     *  display mode, or undefined when it lifts to the part box. */
    const renderedPort = (id: string): string | undefined =>
        portEls.has(id) ? projectPortForDisplay(id, portDisplay, parentPort) : undefined;

    // Older models can contain a relationship between part properties rather
    // than between their ports. Keep that semantic relationship intact while
    // drawing it as a port-to-port connector whenever both visible parts own
    // ports. New connections cannot use the generic box handles at all.
    const visiblePortForPart = (ownerId: string, otherId: string, end: 'source' | 'target'): string | undefined => {
        if (!showPorts) return undefined;
        const candidates = portInfoByOwner.get(ownerId) ?? [];
        if (!candidates.length) return undefined;
        const owner = absolutePos.get(ownerId);
        const other = absolutePos.get(otherId);
        const desiredSide: PortSide | undefined = owner && other
            ? Math.abs(other.x - owner.x) >= Math.abs(other.y - owner.y)
                ? other.x >= owner.x ? 'right' : 'left'
                : other.y >= owner.y ? 'bottom' : 'top'
            : undefined;
        const compatibleDirection = (direction: PortInfo['direction']) => end === 'source'
            ? direction === 'out' ? 0 : direction === 'inout' ? 1 : 4
            : direction === 'in' ? 0 : direction === 'inout' ? 1 : 4;
        return [...candidates].sort((a, b) =>
            compatibleDirection(a.direction) - compatibleDirection(b.direction)
            || Number(a.side !== desiredSide) - Number(b.side !== desiredSide)
            || a.id.localeCompare(b.id),
        )[0]?.id;
    };

    const routeAncestors = (id: string) => {
        const result: string[] = []; let parent = nodes.find(n => n.id === id)?.parentId;
        while (parent && !result.includes(parent)) { result.push(parent); parent = nodes.find(n => n.id === parent)?.parentId; }
        return result;
    };
    type EdgeDraft = { edge: Edge; route: OrthogonalRouteRequest };
    /** The nested pin of `portId` that a connector's end names, when it names one. */
    const pinNamed = (portId: string, end: string | undefined): string | undefined => {
        if (!end) return undefined;
        for (const [child, parent] of parentPort) {
            if (parent === portId && (portEls.get(child)?.name === end || child.endsWith(`::${end}`))) return child;
        }
        return undefined;
    };
    const payloads = flowPayloads(model);
    const edgeDrafts: EdgeDraft[] = connectors.flatMap((rel, i) => {
        const ownSource = portEls.has(rel.sourceId) ? portOwner.get(rel.sourceId)! : rel.sourceId;
        const ownTarget = portEls.has(rel.targetId) ? portOwner.get(rel.targetId)! : rel.targetId;
        const source = shownBox(ownSource);
        const target = shownBox(ownTarget);
        // Both ends folded into one box: the link is inside it, and shows when the box is opened.
        if ((source !== ownSource || target !== ownTarget) && source === target) return [];
        if (!layouts.has(source) || !layouts.has(target)) return [];
        // With no ports drawn, a link between a box and one of its own parts is the boundary handing a port
        // inward: there is no port to show it arriving at, only a loop round the box.
        if (!showPorts && (routeAncestors(source).includes(target) || routeAncestors(target).includes(source))) return [];
        // A flow written to `connector.pin` names its pin in the end; the relationship's id stays the connector's, so
        // the connector would otherwise land on the connector's body instead of on the pin it was drawn to.
        const sourcePort = renderedPort(pinNamed(rel.sourceId, rel.sourceEnd) ?? rel.sourceId) ?? visiblePortForPart(source, target, 'source');
        const targetPort = renderedPort(pinNamed(rel.targetId, rel.targetEnd) ?? rel.targetId) ?? visiblePortForPart(target, source, 'target');
        // Colour precedence: SysML view legend → linked @MemoStyle ColorStyle → default flow-category palette.
        const relMemoStyle = resolveMemoStyle(rel.attributes, model);
        const flowKind = classifyIbdFlow(rel.flowItem, rel.type);
        const swatch = options?.legendSwatchOfRelationship?.(rel);
        const lineStyle = swatch?.lineStyle ?? relMemoStyle.lineStyle ?? (toModelType(rel.type) === 'bind' ? 'dashed' : 'solid');
        const authoredColor = swatch?.color || relMemoStyle.lineColor;
        const flowColor = authoredColor || IBD_FLOW_COLORS[flowKind];
        // `ibdEdgeLabel` falls back to the flow's TYPE REFERENCE, printed
        // verbatim and never resolved — for a ROS topic flow that is
        // `rosTopicCommandChannels`, the SysML declaration, which is the name
        // for code rather than for a reader. The readable name is on the flow
        // itself (`/command/channels`), and a declaration can never carry it
        // because it cannot contain "/". Prefer the authored name; every flow
        // without one keeps the previous label.
        const label = connectorLabelText(rel, model);
        // Port endpoints anchor to the port's inner/outer face; a part endpoint
        // anchors to its right (source) / left (target) side so the connector
        // stays a clean horizontal run instead of looping over the box.
        const sourceHandle = sourcePort ? portHandle(sourcePort, rel.targetId) : 'right';
        const targetHandle = targetPort ? portHandle(targetPort, rel.sourceId) : 'left';
        const oppositeSide = (side: PortSide): PortSide => side === 'left' ? 'right'
            : side === 'right' ? 'left' : side === 'top' ? 'bottom' : 'top';
        const endpointSide = (partId: string, portId: string | undefined, handle: string, fallback: PortSide): PortSide => {
            if (!portId) return fallback;
            const side = (portInfoByOwner.get(partId) ?? []).find(port => port.id === portId)?.side ?? fallback;
            return handle.endsWith(INNER_HANDLE_SUFFIX) ? oppositeSide(side) : side;
        };
        const sourceSide = endpointSide(source, sourcePort, sourceHandle, 'right');
        const targetSide = endpointSide(target, targetPort, targetHandle, 'left');
        const id = rel.id || `ic-e-${i}`;
        // A connector meets a port at the face the connector arrives on, not at
        // the square's centre. Anchoring to the centre drew the arrowhead on top
        // of the port glyph — the head covered the very thing it points at, and
        // the tail started under its own square.
        const endpointPoint = (
            partId: string, portId: string | undefined, sourceEnd: boolean, side: PortSide,
        ) => {
            const abs = absolutePos.get(partId)!;
            const l = layouts.get(partId)!;
            if (portId) {
                const info = (portInfoByOwner.get(partId) ?? []).find(p => p.id === portId);
                if (info) {
                    // The connector meets the MIDDLE of the port's OUTER edge (the
                    // edge its wall faces). A port that nests pins is met on the
                    // middle of its body's face (see portAnchorOffset).
                    const at = portAnchorOffset(info, side, options?.forcedPortSize);
                    return { x: abs.x + at.x, y: abs.y + at.y };
                }
            }
            return { x: abs.x + (sourceEnd ? l.width : 0), y: abs.y + l.height / 2 };
        };
        const sourcePoint = endpointPoint(source, sourcePort, true, sourceSide);
        const targetPoint = endpointPoint(target, targetPort, false, targetSide);
        const sourceAbs = absolutePos.get(source)!;
        const targetAbs = absolutePos.get(target)!;
        const sourceParent = parentOf.get(source);
        const targetParent = parentOf.get(target);
        const isBindEdge = toModelType(rel.type) === 'bind';
        const crossesBoundaryWithoutDelegate = !options?.bypassBindings
            && !isBindEdge
            && sourceParent !== targetParent
            && sourceParent !== target
            && targetParent !== source;
        const edge: Edge = {
            id,
            source,
            target,
            sourceHandle,
            targetHandle,
            type: 'interconnectionEdge',
            className: 'ibd-interconnection-edge',
            // Keep connector corridors visible above the part body. Boundary
            // ports remain their exact endpoints, not hidden under a card.
            zIndex: 5,
            label,
            // Solid crisp lines by default (flow animation is controlled by the
            // view's `flowAnimation` toggle). `bind` delegations stay dashed.
            animated: false,
            style: {
                stroke: flowColor,
                strokeWidth: Math.max(2, EDGE.defaultWidth),
                strokeDasharray: dashOf(lineStyle),
            },
            labelStyle: { fontSize: FONT.badge, fill: '#4B5563', fontWeight: 600 },
            labelBgPadding: EDGE.labelBgPadding,
            labelBgBorderRadius: EDGE.labelBgRadius,
            labelBgStyle: { ...EDGE.labelBgStyle, fillOpacity: 0.96, stroke: '#E2E8F0', strokeWidth: 1 },
            // Only a flow has a direction. A connection, an interface and a binding relate their ends without one, so
            // an arrowhead on them would state something the model does not.
            ...(UNDIRECTED_CONNECTORS.has(toModelType(rel.type)) ? {} : {
                markerEnd: {
                    type: 'arrowclosed' as never,
                    color: flowColor,
                    width: EDGE.arrowSize,
                    height: EDGE.arrowSize,
                },
            }),
            data: {
                flowCategory: flowKind,
                /** The colour the view's legend or a style in the model gives it; a renderer's own colour yields to it. */
                ...(authoredColor ? { authoredColor } : {}),
                payload: payloads.get(id),
                /** The connectors this line stands for, so a click can list them. */
                members: bundleMembers(rel),
                sourceOffset: { x: sourcePoint.x - sourceAbs.x, y: sourcePoint.y - sourceAbs.y },
                targetOffset: { x: targetPoint.x - targetAbs.x, y: targetPoint.y - targetAbs.y },
                sourcePortId: sourcePort,
                targetPortId: targetPort,
                sourceSide,
                targetSide,
                ...(crossesBoundaryWithoutDelegate ? { crossesBoundaryWithoutDelegate: true } : {}),
            },
        };
        return [{
            edge,
            route: {
                id,
                source: sourcePoint,
                target: targetPoint,
                sourceNodeId: source,
                targetNodeId: target,
                sourceAncestorIds: routeAncestors(source),
                targetAncestorIds: routeAncestors(target),
                sourceSide,
                targetSide,
            },
        }];
    });

    // Spread portless connector anchors along each part's left/right wall so
    // multiple edges on a portless module (e.g. SoftwareModule) don't stack on
    // one single pixel at midY and choke the orthogonal router.
    const portlessSlots = new Map<string, Array<{ draft: EdgeDraft; end: 'source' | 'target'; otherY: number }>>();
    for (const draft of edgeDrafts) {
        const d = draft.edge.data as { sourcePortId?: string; targetPortId?: string };
        if (!d.sourcePortId && (draft.route.sourceSide === 'left' || draft.route.sourceSide === 'right')) {
            const key = `${draft.route.sourceNodeId}\u0000${draft.route.sourceSide}`;
            if (!portlessSlots.has(key)) portlessSlots.set(key, []);
            portlessSlots.get(key)!.push({ draft, end: 'source', otherY: draft.route.target.y });
        }
        if (!d.targetPortId && (draft.route.targetSide === 'left' || draft.route.targetSide === 'right')) {
            const key = `${draft.route.targetNodeId}\u0000${draft.route.targetSide}`;
            if (!portlessSlots.has(key)) portlessSlots.set(key, []);
            portlessSlots.get(key)!.push({ draft, end: 'target', otherY: draft.route.source.y });
        }
    }
    for (const [key, items] of portlessSlots) {
        if (items.length <= 1) continue;
        const [partId] = key.split('\u0000');
        const abs = absolutePos.get(partId);
        const l = layouts.get(partId);
        if (!abs || !l) continue;
        items.sort((a, b) => a.otherY - b.otherY || a.draft.route.id.localeCompare(b.draft.route.id));
        const margin = Math.min(18, l.height * 0.2);
        const span = Math.max(0, l.height - margin * 2);
        items.forEach((item, idx) => {
            const y = abs.y + margin + ((idx + 0.5) / items.length) * span;
            if (item.end === 'source') {
                item.draft.route.source = { ...item.draft.route.source, y };
                (item.draft.edge.data as { sourceOffset: { x: number; y: number } }).sourceOffset.y = y - abs.y;
            } else {
                item.draft.route.target = { ...item.draft.route.target, y };
                (item.draft.edge.data as { targetOffset: { x: number; y: number } }).targetOffset.y = y - abs.y;
            }
        });
    }

    // Only exclude a frame when it is the SOLE enclosing root on the board.
    // When multiple root containers exist (e.g. gpcaDevice + gpcaSoftware), each
    // container MUST remain an obstacle for edges outside it (the router already
    // ignores each edge's own `sourceAncestorIds` / `targetAncestorIds`).
    // Also add every container's header bar as a dedicated obstacle so no connector
    // ever crosses a container's title/IBD header band.
    const rootCount = nodes.filter(n => !n.parentId).length;
    const obstacles = [
        ...nodes
            .filter(n => !(rootCount === 1 && (n.data as { isFrame?: boolean }).isFrame))
            .map(n => {
                const abs = absolutePos.get(n.id)!;
                const l = layouts.get(n.id)!;
                return { id: n.id, x: abs.x, y: abs.y, width: l.width, height: l.height };
            }),
        ...nodes
            .filter(n => (n.data as { isContainer?: boolean }).isContainer)
            .map(n => {
                const abs = absolutePos.get(n.id)!;
                const l = layouts.get(n.id)!;
                return { id: `${n.id}__header`, x: abs.x, y: abs.y, width: l.width, height: INTERCONNECTION_HEADER_HEIGHT };
            }),
    ];
    // IBDs often have a few long boundary flows alongside many local sibling
    // exchanges.  Claiming local corridors first keeps the readable wiring
    // near its parts; long flows then use distinct outer channels instead of
    // cutting through the middle of the board.
    // A saved route belongs to the saved arrangement, so it is reused only when the boxes were placed from it too.
    const savedRoutes = new Map<string, Array<{ x: number; y: number }>>();
    const arrangedAsSaved = nodes.every(node => savedPlacement([node.id], node.parentId));
    if (arrangedAsSaved) for (const { edge } of edgeDrafts) {
        const saved = options?.saved?.edges?.[edge.id];
        if (saved?.points && saved.points.length >= 2 && savedEdgeStillAttached(saved, edge)) savedRoutes.set(edge.id, saved.points);
    }
    const requests = edgeDrafts.map(d => d.route);
    const routes = edgeDrafts.every(d => savedRoutes.has(d.edge.id))
        ? savedRoutes
        : options?.routes === 'direct'
            ? new Map([...routeDirectOrthogonalEdges(requests.filter(request => !savedRoutes.has(request.id))), ...savedRoutes])
        : await answerOfAsync('route', { requests, obstacles, fixed: savedRoutes },
            () => planOffThread('route', requests, obstacles, 28, 'short-first', { fixedRoutes: savedRoutes }), answers);
    // Labelled connectors (typed flow items) share one placement pass so two
    // flows through the same corridor don't stack their labels.
    const labelPoints = placeConnectorLabels(
        edgeDrafts.flatMap(({ edge }) => {
            const points = routes.get(edge.id);
            return edge.label && points && points.length >= 2
                ? [{ id: edge.id, points, width: connectorLabelWidth(String(edge.label)), height: CONNECTOR_LABEL_HEIGHT }]
                : [];
        }),
        obstacles,
    );
    const edges = edgeDrafts.map(({ edge }) => ({
        ...edge,
        data: {
            ...edge.data,
            points: routes.get(edge.id) ?? [],
            labelPoint: labelPoints.get(edge.id),
            // A connector's own shown/hidden choice is the view's, and the edge reads it from the layout itself.
            showLabel: options?.showConnectionText !== false,
        },
    }));

    return { nodes, edges };
}
