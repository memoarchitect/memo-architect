// The sizes a block and its ports are drawn at. The layout, the router and the drawing all read them here, so a line
// ends on the port it is drawn to.

import type { CoreBox, CoreNode, CorePort, CoreSide } from './graph';

export const PORT_SIZE = 14;
export const NESTED_PORT_SIZE = 10;
const PORT_PITCH = 26;
const MIN_WIDTH = 150, MAX_WIDTH = 280;
const NAME_LINE = 19, CAPTION_LINE = 16, BADGE_LINE = 24, SECTION_LINE = 17, SECTION_GAP = 14, PAD = 10;
/** Roughly how wide a character of a block's name is. */
const CHAR = 7.6;
/** And one of a port's name. */
const PORT_CHAR = 6.4;

const FLOW_SIZE: Partial<Record<NonNullable<CoreNode['shape']>, { width: number; height: number }>> = {
    diamond: { width: 44, height: 44 }, bar: { width: 12, height: 72 },
    start: { width: 24, height: 24 }, end: { width: 28, height: 28 }, stop: { width: 28, height: 28 },
};

/** The button that opens a block sits in its corner; the text is centred, so as much is left free on the other side. */
const OPEN_BUTTON = 2 * 30;

const widest = (node: CoreNode) => Math.max(
    Math.max(node.label.length * CHAR + (node.glyph ? 24 : 0), (node.caption?.length ?? 0) * 6.8) + (node.drillable ? OPEN_BUTTON : 0),
    ...(node.sections ?? []).flatMap(section => section.entries.map(entry => entry.length * 6.6)),
);

/** How tall the top of a block is: its name, the line over it, its tags and its lists. What it holds goes below. */
export function headerHeight(node: CoreNode, width: number): number {
    const lines = Math.max(1, Math.ceil((node.label.length * CHAR + (node.glyph ? 24 : 0)) / Math.max(40, width - 2 * PAD - (node.drillable ? OPEN_BUTTON : 0))));
    return 2 * PAD + (node.caption ? CAPTION_LINE : 0) + lines * NAME_LINE + (node.badges?.length ? BADGE_LINE : 0)
        + (node.sections ?? []).reduce((sum, section) => sum + SECTION_GAP + SECTION_LINE * (section.entries.length + 1), 0);
}

/** The size a node asks for from what it says. The layout grows a node that holds others. */
export function nodeSize(node: CoreNode): { width: number; height: number } {
    const fixed = node.shape && FLOW_SIZE[node.shape];
    const width = node.width ?? fixed?.width ?? Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.ceil(widest(node) + 2 * PAD)));
    const onWall = (sides: CoreSide[]) => Math.max(0, ...sides.map(side => (node.ports ?? []).filter(port => sideOf(port, node.ports) === side).length));
    const ports = onWall(['left', 'right']);
    // Port names are written inwards from both walls: the widest of each side by side.
    const nameRoom = (wall: CoreSide) => Math.max(0, ...(node.ports ?? []).filter(port => sideOf(port, node.ports) === wall).map(port => port.label.length * PORT_CHAR + PORT_SIZE));
    const named = nameRoom('left') + nameRoom('right') + (ports ? 2 * PAD : 0);
    const height = node.height ?? fixed?.height ?? headerHeight(node, width) + (ports ? ports * PORT_PITCH : 0);
    return { width: Math.max(width, node.width ?? Math.max(named, onWall(['top', 'bottom']) * PORT_PITCH * 2)), height };
}

/** The wall a port sits on: its own, the wall of the port it is nested in, or the one its direction gives it. */
export function sideOf(port: CorePort, ports: readonly CorePort[] = []): CoreSide {
    const seen = new Set<string>();
    let at = port;
    while (!at.side && at.parentId && !seen.has(at.id)) {
        seen.add(at.id);
        const parent = ports.find(candidate => candidate.id === at.parentId);
        if (!parent) break;
        at = parent;
    }
    return at.side ?? (at.direction === 'in' ? 'left' : 'right');
}

export interface PlacedPort { port: CorePort; side: CoreSide; /** Its centre, on the wall, from the node's corner. */ x: number; y: number; size: number }

/**
 * Where a node's ports sit: spread evenly along their wall in the order they are listed, a nested port right after
 * the one that holds it. On the left and right they stay below the node's name.
 */
export function placePorts(node: CoreNode, box: Pick<CoreBox, 'width' | 'height'>): PlacedPort[] {
    const ports = node.ports ?? [];
    const ids = new Set(ports.map(port => port.id));
    const ordered: CorePort[] = [];
    const add = (port: CorePort) => {
        if (ordered.includes(port)) return;
        ordered.push(port);
        ports.filter(child => child.parentId === port.id).forEach(add);
    };
    ports.filter(port => !port.parentId || !ids.has(port.parentId)).forEach(add);
    ports.forEach(add);
    return (['left', 'right', 'top', 'bottom'] as const).flatMap(side => {
        const wall = ordered.filter(port => sideOf(port, ports) === side);
        // In a box too low for both, the ports go over the name rather than off the box.
        const top = Math.min(headerHeight(node, box.width), Math.max(0, box.height - wall.length * PORT_PITCH));
        return wall.map((port, at) => {
            const share = (at + 0.5) / wall.length;
            const size = port.parentId && ids.has(port.parentId) ? NESTED_PORT_SIZE : PORT_SIZE;
            if (side === 'left' || side === 'right') return { port, side, size, x: side === 'left' ? 0 : box.width, y: top + (box.height - top) * share };
            return { port, side, size, x: box.width * share, y: side === 'top' ? 0 : box.height };
        });
    });
}
