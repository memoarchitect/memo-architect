import { describe, expect, it } from 'vitest';
import type { MemoElement, MemoModelDTO } from '@engine/browser';
import { citedId, figureCallouts, screenChapters, screenPages, visibilityNote } from '../ui-screen-book';

const el = (id: string, kind: string, attributes: Record<string, string> = {}): MemoElement => ({
    id, name: id, kind, construct: 'part', layer: 'implementation', file: 'model/ui.sysml', attributes,
});
const bounds = (x: number, y: number, width: number, height: number) => ({
    'bounds.x': String(x), 'bounds.y': String(y), 'bounds.width': String(width), 'bounds.height': String(height),
});
const link = (type: string, sourceId: string, targetId: string) => ({ id: `${type}:${sourceId}->${targetId}`, type, sourceId, targetId });

// A screen with a header and a body panel; the body holds a field, and has a focused capture of its own holding a
// button. A second screen has no capture at all.
const screen = el('screen', 'UIElement', { formKind: 'UIElementFormKind::screen', providedId: 'UIE-001', ...bounds(0, 0, 1, 1) });
const header = el('header', 'UIElement', { formKind: 'UIElementFormKind::panel', boundaryColor: '#F59E0B', ...bounds(0, 0, 1, 0.2) });
const body = el('body', 'UIElement', { formKind: 'UIElementFormKind::panel', ...bounds(0, 0.2, 0.5, 0.8) });
const field = el('field', 'UIElement', { formKind: 'UIElementFormKind::field', ...bounds(0.5, 0.5, 0.5, 0.5) });
const loose = el('loose', 'UIElement', { formKind: 'UIElementFormKind::icon' });
const other = el('other', 'UIElement', { formKind: 'UIElementFormKind::screen', ...bounds(0, 0, 1, 1) });
const otherPanel = el('otherPanel', 'UIElement', { ...bounds(0.1, 0.1, 0.5, 0.5) });
const capture = el('capture', 'ScreenCapture', { imageUri: 'assets/main.png', pixelWidth: '1000', pixelHeight: '500' });
const bodyCapture = el('bodyCapture', 'ScreenCapture', { imageUri: '/assets/body.png' });

const model = {
    elements: Object.fromEntries([screen, header, body, field, loose, other, otherPanel, capture, bodyCapture].map(e => [e.id, e])),
    relationships: [
        link('composes', 'screen', 'header'),
        link('composes', 'screen', 'body'),
        link('composes', 'body', 'field'),
        link('composes', 'screen', 'loose'),
        link('composes', 'other', 'otherPanel'),
        link('capturesScreen', 'capture', 'screen'),
        link('capturesScreen', 'bodyCapture', 'body'),
    ],
} as unknown as MemoModelDTO;

const rows = [{ layout: { id: 'UIE-001' }, screen }, { layout: { id: 'UIE-009' }, screen: other }];

describe('UI Screens read as a book', () => {
    const [main, second] = screenChapters(model, rows, 3);

    it('numbers screens from the first number given and regions hierarchically, in declaration order', () => {
        expect([main.number, second.number]).toEqual([3, 4]);
        expect(main.sections.map(s => [s.element.id, s.number, s.depth])).toEqual([
            ['header', '3.1', 1], ['body', '3.2', 1], ['field', '3.2.1', 2], ['loose', '3.3', 1],
        ]);
        expect(main.childIds).toEqual(['header', 'body', 'loose']);
        expect(main.sections.find(s => s.element.id === 'body')!.childIds).toEqual(['field']);
    });

    it('shows a screen whole, and crops a region out of the screen capture at its frame rectangle', () => {
        expect(main.figure).toMatchObject({ captureId: 'capture', imageUri: '/assets/main.png', pixelWidth: 1000, pixelHeight: 500, frame: { x: 0, y: 0, width: 1, height: 1 } });
        const headerSection = main.sections.find(s => s.element.id === 'header')!;
        expect(headerSection.rect).toEqual({ x: 0, y: 0, width: 1, height: 0.2 });
        expect(headerSection.figure).toMatchObject({ captureId: 'capture', frame: { x: 0, y: 0, width: 1, height: 0.2 } });
    });

    it('shows a region with a capture of its own as that capture, and crops its children from it', () => {
        const bodySection = main.sections.find(s => s.element.id === 'body')!;
        expect(bodySection.captureId).toBe('capture');
        expect(bodySection.figure).toMatchObject({ captureId: 'bodyCapture', frame: { x: 0, y: 0, width: 1, height: 1 } });
        expect(bodySection.figure!.pixelWidth).toBeUndefined();
        const fieldSection = main.sections.find(s => s.element.id === 'field')!;
        expect(fieldSection.captureId).toBe('bodyCapture');
        expect(fieldSection.rect).toEqual({ x: 0.5, y: 0.5, width: 0.5, height: 0.5 });
    });

    it('gives no crop to a region without bounds, nor to any region of a screen with no capture', () => {
        const looseSection = main.sections.find(s => s.element.id === 'loose')!;
        expect(looseSection.rect).toBeUndefined();
        expect(looseSection.figure).toBeUndefined();
        expect(second.figure).toBeUndefined();
        expect(second.sections[0].figure).toBeUndefined();
    });

    it('draws callouts only for children measured in the capture the figure shows, relative to its frame', () => {
        expect(figureCallouts(main.figure, main.childIds, main.sections)).toEqual([
            { id: 'header', label: '1', color: '#F59E0B', rect: { x: 0, y: 0, width: 1, height: 0.2 } },
            { id: 'body', label: '2', color: undefined, rect: { x: 0, y: 0.2, width: 0.5, height: 0.8 } },
        ]);
        const bodySection = main.sections.find(s => s.element.id === 'body')!;
        expect(figureCallouts(bodySection.figure, bodySection.childIds, main.sections).map(c => [c.id, c.label, c.rect]))
            .toEqual([['field', '1', { x: 0.5, y: 0.5, width: 0.5, height: 0.5 }]]);
        // A crop of the header places a child at the header's own scale.
        const cropped = { ...main.figure!, frame: { x: 0, y: 0.2, width: 0.5, height: 0.8 } };
        expect(figureCallouts(cropped, ['body'], main.sections)[0].rect).toEqual({ x: 0, y: 0, width: 1, height: 1 });
    });

    it('reads every page in order: a screen, then its regions', () => {
        expect(screenPages([main, second]).map(p => p.section?.number ?? String(p.chapter.number)))
            .toEqual(['3', '3.1', '3.2', '3.2.1', '3.3', '4', '4.1']);
    });

    it('says when a region may be missing from a still capture', () => {
        expect(visibilityNote(el('x', 'UIElement', { disclosureKind: 'UIDisclosureKind::conditional', visibilityCondition: 'the menu is open' })))
            .toBe('Shown only while the menu is open; the capture may not show it.');
        expect(visibilityNote(el('x', 'UIElement', { disclosureKind: 'UIDisclosureKind::overlay' }))).toMatch(/may not show it/);
        expect(visibilityNote(el('x', 'UIElement', { disclosureKind: 'UIDisclosureKind::inline' }))).toBeUndefined();
    });

    it('cites the id a reader sees', () => {
        expect(citedId(screen)).toBe('UIE-001');
        expect(citedId({ ...screen, displayId: 'UIE-1' })).toBe('UIE-1');
        expect(citedId(header)).toBe('header');
    });
});
