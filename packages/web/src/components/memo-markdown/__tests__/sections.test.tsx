// @vitest-environment jsdom
import { act } from 'react-dom/test-utils';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { pageSections, sectionKey } from '../sections';
import { MemoMarkdownView, type SectionFolds } from '../MemoMarkdownView';

describe('a dashboard cut into sections', () => {
    it('keeps what comes before the first heading, and gives each heading its pieces', () => {
        const { lead, sections } = pageSections(['<h1>Pump</h1><h2>Model health</h2><p>Numbers</p>', 'widget:health', '<h2 id="x">Jump <em>back</em> in</h2>', 'widget:jump-back-in', '']);
        expect(lead).toEqual([{ html: '<h1>Pump</h1>' }]);
        expect(sections.map(section => [section.key, section.title])).toEqual([['model-health', 'Model health'], ['jump-back-in', 'Jump back in']]);
        expect(sections[0].pieces).toEqual([{ html: '<p>Numbers</p>' }, { embed: 'widget:health' }]);
        expect(sections[1].pieces).toEqual([{ embed: 'widget:jump-back-in' }]);
    });

    it('gives two sections with the same heading keys of their own', () => {
        const { sections } = pageSections(['<h2>Notes</h2><p>a</p><h2>Notes</h2><p>b</p>']);
        expect(sections.map(section => section.key)).toEqual(['notes', 'notes-2']);
    });

    it('reads a heading as words', () => {
        expect(sectionKey('Risk & safety: open items')).toBe('risk-safety-open-items');
    });
});

describe('a dashboard page shows its sections as shelves', () => {
    let host: HTMLDivElement; let root: Root;
    beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
    afterEach(() => { act(() => root.unmount()); host.remove(); });

    it('folds a section and shows the rest', () => {
        const folded = new Set(['notes']);
        const toggled: string[] = [];
        const folds: SectionFolds = { isOpen: key => !folded.has(key), toggle: key => toggled.push(key) };
        act(() => root.render(<MemoryRouter><MemoMarkdownView model={null} sections={folds}
            html="<h1>Pump</h1><h2>Plans</h2><p>Ship it</p><h2>Notes</h2><p>Hidden words</p>" /></MemoryRouter>));
        const shelves = [...host.querySelectorAll('section.ui-shelf')];
        expect(shelves.map(shelf => shelf.getAttribute('aria-label'))).toEqual(['Plans', 'Notes']);
        expect(host.textContent).toContain('Ship it');
        expect((shelves[1].querySelector('.ui-shelf-body') as HTMLElement).hidden).toBe(true);
        expect((shelves[0].querySelector('.ui-shelf-body') as HTMLElement).hidden).toBe(false);
        const fold = shelves[1].querySelector('button[aria-expanded]') as HTMLButtonElement;
        expect(fold.getAttribute('aria-expanded')).toBe('false');
        act(() => fold.click());
        expect(toggled).toEqual(['notes']);
    });

    it('leaves headings as they are without sections, as a document does', () => {
        act(() => root.render(<MemoryRouter><MemoMarkdownView model={null} html="<h2>Plans</h2><p>Ship it</p>" /></MemoryRouter>));
        expect(host.querySelector('section.ui-shelf')).toBeNull();
        expect(host.querySelector('h2')?.textContent).toBe('Plans');
    });
});
