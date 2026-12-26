// @vitest-environment jsdom
//
// ─── Diagram image export ───────────────────────────────────────────────────
//
// The bounds are the part of the export that decided whether the file was
// right, and they broke twice, both times by silently cropping:
//
//   1. `offsetLeft`/`offsetTop` — always 0, because ReactFlow places nodes with
//      a CSS transform, so the box collapsed to the largest single node.
//   2. `getNodesBounds` over the store nodes — returns positions with zero-size
//      boxes for nodes whose size was never measured, so the box ended at the
//      last node's top-left corner and the final row and column of the diagram
//      fell outside the file.
//
// Neither failed loudly: both produced a plausible file that was missing part
// of the diagram. So the box is asserted directly, against a DOM laid out the
// way ReactFlow lays one out.

import { describe, it, expect } from 'vitest';
import { exportFileName, withLegend, withShapePaint, __testing } from '../export-diagram';
import { changeMarkLegend } from '../../views/templates/interconnection-view';

function viewportWith(nodes: { x: number; y: number; w: number; h: number }[]): HTMLElement {
    const viewport = document.createElement('div');
    viewport.className = 'react-flow__viewport';
    for (const node of nodes) {
        const el = document.createElement('div');
        el.className = 'react-flow__node';
        // How ReactFlow positions a node: a transform, never an offset.
        el.style.transform = `translate(${node.x}px, ${node.y}px)`;
        Object.defineProperty(el, 'offsetWidth', { value: node.w });
        Object.defineProperty(el, 'offsetHeight', { value: node.h });
        viewport.appendChild(el);
    }
    document.body.appendChild(viewport);
    return viewport;
}

describe('contentBounds', () => {
    it('covers the far edge of the last node, not just its corner', () => {
        // The real shape of the case that shipped cropped: the furthest node
        // begins at (944, 233) and is 130×52, so the content ends at 1074×285.
        const viewport = viewportWith([
            { x: 0, y: 0, w: 956, h: 154 },
            { x: 0, y: 170, w: 956, h: 154 },
            { x: 944, y: 233, w: 130, h: 52 },
        ]);
        expect(__testing.contentBounds(viewport)).toEqual({ x: 0, y: 0, width: 1074, height: 324 });
    });

    it('includes nodes at negative coordinates', () => {
        const viewport = viewportWith([
            { x: -60, y: -20, w: 100, h: 40 },
            { x: 200, y: 100, w: 100, h: 40 },
        ]);
        expect(__testing.contentBounds(viewport)).toEqual({ x: -60, y: -20, width: 360, height: 160 });
    });

    it('covers a line and its name that run outside every node, whatever the pan and zoom', () => {
        const viewport = viewportWith([{ x: 0, y: 0, w: 100, h: 40 }]);
        viewport.style.transform = 'translate(30px, 10px) scale(0.5)';
        const at = (left: number, top: number, right: number, bottom: number) => () => ({ left, top, right, bottom, width: right - left, height: bottom - top }) as DOMRect;
        viewport.getBoundingClientRect = at(30, 10, 80, 30);
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        line.setAttribute('class', 'react-flow__edge-path');
        line.getBoundingClientRect = at(60, 20, 130, 20);
        const names = document.createElement('div'), name = document.createElement('span');
        names.className = 'react-flow__edgelabel-renderer';
        name.getBoundingClientRect = at(110, 0, 150, 12);
        names.append(name); viewport.append(line, names);
        expect(__testing.contentBounds(viewport)).toEqual({ x: 0, y: -20, width: 240, height: 60 });
    });

    it('falls back to the viewport box when nothing is drawn', () => {
        const viewport = viewportWith([]);
        const bounds = __testing.contentBounds(viewport);
        expect(bounds.width).toBeGreaterThan(0);
        expect(bounds.height).toBeGreaterThan(0);
    });
});

describe('exportFileName', () => {
    it('derives a filesystem-safe stem from the diagram name', () => {
        expect(exportFileName('Sample · Action Flow', 'png')).toBe('sample-action-flow.png');
        expect(exportFileName('Coffee Machine · Thermal & Fluid IBD', 'pdf'))
            .toBe('coffee-machine-thermal-fluid-ibd.pdf');
    });

    it('falls back when the name is missing or has nothing usable in it', () => {
        expect(exportFileName(undefined, 'svg')).toBe('diagram.svg');
        expect(exportFileName('···', 'png')).toBe('diagram.png');
    });
});

describe('the key of the change marks a drawing carries', () => {
    it('has one swatch per mark drawn, each in its own colour, and one for a changed line', () => {
        const badges = new Map([
            ['a', [{ text: 'Added', tone: 'added' as const }]],
            ['b', [{ text: 'Changed', tone: 'changed' as const }, { text: 'Holds a change', tone: 'holds' as const }]],
            ['c', [{ text: '2 functions' }]],
        ]);
        const entries = changeMarkLegend(badges, new Set(['r1']));
        expect(entries.map(entry => entry.label)).toEqual(['Added', 'Changed', 'Holds a change', 'Line added or changed']);
        expect(new Set(entries.slice(0, 3).map(entry => entry.color)).size).toBe(3);
        expect(changeMarkLegend(new Map([['c', [{ text: '2 functions' }]]]), new Set())).toEqual([]);
    });
});

describe('the legend under an exported drawing', () => {
    const drawing = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><foreignObject/></svg>';

    it('keeps the drawing as it was and draws the key and notes below it', () => {
        const { svg, width, height } = withLegend(drawing, 200, 100, {
            title: 'Element types', entries: [{ label: 'Logical component', color: '#2563EB' }, { label: 'Subsystem & <more>', color: '#16A34A' }],
            notes: ['A tag on a box counts what another layer allocates to it.'],
        });
        const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
        expect(doc.getElementsByTagName('parsererror')).toHaveLength(0);
        expect(svg).toContain(drawing);
        expect(height).toBeGreaterThan(100);
        expect(width).toBeGreaterThanOrEqual(200);
        const texts = [...doc.getElementsByTagName('text')].map(text => text.textContent);
        expect(texts).toEqual(['Element types', 'Logical component', 'Subsystem & <more>', 'A tag on a box counts what another layer allocates to it.']);
        expect([...doc.getElementsByTagName('rect')].map(rect => rect.getAttribute('fill'))).toContain('#2563EB');
        // Everything in the key sits below the drawing.
        expect(Math.min(...[...doc.getElementsByTagName('text')].map(text => Number(text.getAttribute('y'))))).toBeGreaterThan(100);
    });

    it('adds nothing when there is nothing to say', () => {
        expect(withLegend(drawing, 200, 100, { entries: [], notes: [] })).toEqual({ svg: drawing, width: 200, height: 100 });
    });
});

describe('the paint of shapes a style sheet draws', () => {
    const live = document.createElement('div');
    live.innerHTML = '<style>.port { fill: rgb(255, 255, 255); stroke: rgb(0, 120, 100); }</style><svg><rect class="port"/><path/></svg>';
    document.body.appendChild(live);

    it('is written on the captured shape', () => {
        const out = withShapePaint('<svg xmlns="http://www.w3.org/2000/svg"><svg><rect class="port"/><path/></svg></svg>', live);
        const rect = new DOMParser().parseFromString(out, 'image/svg+xml').querySelector('rect')!;
        expect(rect.getAttribute('style')).toContain('fill: rgb(255, 255, 255)');
        expect(rect.getAttribute('style')).toContain('stroke: rgb(0, 120, 100)');
    });

    it('is left alone when the capture holds other shapes', () => {
        const other = '<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>';
        expect(withShapePaint(other, live)).toBe(other);
    });
});
