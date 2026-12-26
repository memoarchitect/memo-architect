// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CoreGraph } from '../../../diagram/core';
import { stubCanvasBrowserApis } from '../../../test-support/canvas-browser-apis';
import { renderer, type Rendered } from '../../../test-support/render';
import { AnnotatedFigure, BookReader, DrillDownCanvas, FoldingSections, followPath, PropertyGrid, TabbedInspector, type BookReaderProps, type ReaderChapter } from '..';

let page: Rendered;
beforeEach(() => { stubCanvasBrowserApis(); page = renderer(); });
afterEach(() => { page.close(); vi.unstubAllGlobals(); });
const chosen = (group: string) => page.text(page.named(group).querySelector('[aria-checked=true]'));

describe('TabbedInspector', () => {
    const tabs = [{ id: 'about', label: 'Description', content: 'A rake.' }, { id: 'links', label: 'Relations', count: 2, content: 'Two links.' }];

    it('shows the first tab, then the one chosen, with its tag and actions', async () => {
        const onTab = vi.fn();
        page.show(<TabbedInspector label="Tool" title="Rake" badge={{ label: 'Garden', color: '#00897B' }} actions={<button type="button">Lend</button>} tabs={tabs} onTab={onTab} />);
        for (const word of ['Garden', 'Rake', 'Lend', 'A rake.']) expect(page.text()).toContain(word);
        await page.press('Relations (2)');
        expect(page.text()).toContain('Two links.');
        expect(page.text()).not.toContain('A rake.');
        expect(onTab).toHaveBeenCalledWith('links');
    });

    it('goes by the tab the caller keeps, and falls back to the first when the next thing has no such tab', () => {
        page.show(<TabbedInspector label="Tool" title="Rake" tabs={tabs} tab="links" />);
        expect(chosen('Tool tabs')).toBe('Relations (2)');
        page.show(<TabbedInspector label="Tool" title="Hose" tabs={[tabs[0], { id: 'size', label: 'Size', content: '' }]} tab="links" />);
        expect(chosen('Tool tabs')).toBe('Description');
        page.show(<TabbedInspector label="Tool" title="Nothing" tabs={[]} />);
        expect(page.text()).toBe('Nothing');
    });

    it('lists the properties that have a value, zero included', () => {
        page.show(<PropertyGrid properties={[{ label: 'Weight', value: 0 }, { label: 'Maker', value: '' }, { label: 'Year', value: undefined }]} />);
        expect(page.text()).toBe('Weight0');
        page.show(<PropertyGrid properties={[]} />);
        expect(page.text()).toBe('No properties.');
    });

    it('folds its sections one by one', async () => {
        page.show(<FoldingSections sections={[{ id: 'a', label: 'Uses', count: 1, content: 'Leaves' }, { id: 'b', label: 'Parts', content: 'Handle', startFolded: true }]} />);
        expect(page.text()).toBe('Uses1LeavesParts');
        await page.press('Parts');
        await page.press('Uses1');
        expect(page.text()).toBe('Uses1PartsHandle');
    });
});

describe('BookReader', () => {
    const chapters: ReaderChapter<string, number>[] = [
        { id: 'one', title: 'Ground', data: 'soil', sections: [{ id: 'dig', title: 'Digging', data: 1 }, { id: 'sow', title: 'Sowing', data: 2 }] },
        { id: 'two', title: 'Water', data: 'rain', sections: [{ id: 'hose', title: 'Hoses', data: 3 }] },
    ];
    const book = (extra: Partial<BookReaderProps<string, number>> = {}) => <BookReader title="Gardening" back="Books" onBack={() => undefined} chapters={chapters} onOpen={() => undefined}
        tabs={[{ id: 'text', label: 'Text', render: (section, chapter) => `${chapter.data} ${section.data}` }, { id: 'notes', label: 'Notes', render: () => 'none yet' }]} {...extra} />;
    const turns = () => [...page.container.querySelectorAll('footer button')].map(at => page.text(at));

    it('opens at the first page and turns across chapters', async () => {
        const onOpen = vi.fn();
        page.show(book({ onOpen }));
        expect(page.text(page.container.querySelector('.uc-book-body'))).toBe('soil 1');
        expect(turns()).toEqual(['Next section →Sowing']);
        page.show(book({ onOpen, current: 'sow' }));
        expect(turns()).toEqual(['← Previous sectionDigging', 'Next section →Hoses']);
        await page.press('Next section →Hoses');
        expect(onOpen).toHaveBeenCalledWith('hose');
        page.show(book({ current: 'hose' }));
        expect(turns()).toEqual(['← Previous sectionSowing']);
        expect(page.text(page.container.querySelector('[aria-current=page]'))).toBe('2.1Hoses');
    });

    it('finds sections by name, keeps the number each has in the book, and says when there are none', async () => {
        page.show(book({ selector: <b>Edition 2</b> }));
        expect(page.text()).toContain('Edition 2');
        await page.type('Search the contents…', 'sow');
        expect([...page.container.querySelectorAll('.book-section')].map(at => page.text(at))).toEqual(['1.2Sowing']);
        await page.type('Search the contents…', 'water');
        expect([...page.container.querySelectorAll('.book-section')].map(at => page.text(at))).toEqual(['2.1Hoses']);
        await page.type('Search the contents…', 'zzz');
        expect(page.text()).toContain('Nothing matches “zzz”.');
    });

    it('folds a chapter and keeps the tab chosen from page to page', async () => {
        page.show(book());
        await page.press('2.Water');
        expect(page.container.querySelectorAll('.book-section')).toHaveLength(2);
        await page.press('Notes');
        page.show(book({ current: 'hose' }));
        expect(page.text(page.container.querySelector('.uc-book-body'))).toBe('none yet');
        page.show(book({ chapters: [] }));
        expect(page.text()).toContain('This book has no pages yet.');
    });
});

describe('BookReader as tiles', () => {
    it('shows every section, and reads the one chosen', async () => {
        const onOpen = vi.fn(), onLayout = vi.fn();
        page.show(<BookReader title="Gardening" back="Books" onBack={() => undefined} onOpen={onOpen} onLayout={onLayout}
            chapters={[{ id: 'one', title: 'Ground', data: 0, sections: [{ id: 'dig', title: 'Digging', data: 0 }, { id: 'sow', title: 'Sowing', data: 0 }] }]} tabs={[{ id: 't', label: 'Text', render: () => 'words' }]} />);
        await page.press('Tiles');
        expect(page.text(page.named('Ground'))).toBe('1. Ground1.1Digging1.2Sowing');
        expect(page.text()).not.toContain('words');
        await page.press('1.2Sowing');
        expect(onOpen).toHaveBeenCalledWith('sow');
        expect(onLayout.mock.calls).toEqual([['tiles'], ['book']]);
        expect(page.text()).toContain('words');
    });
});

describe('AnnotatedFigure', () => {
    it('numbers what it points out, on the picture only where a place is given', async () => {
        const onOpen = vi.fn();
        page.show(<AnnotatedFigure label="Rake" callouts={[{ id: 'h', label: 'Handle', x: 0.5, y: 0.25, onOpen }, { id: 't', label: 'Teeth', detail: 'Steel' }]}><i>picture</i></AnnotatedFigure>);
        expect(page.container.querySelectorAll('.uc-mark')).toHaveLength(1);
        expect(page.named('1. Handle').style.left).toBe('50%');
        expect([...page.container.querySelectorAll('li')].map(at => page.text(at))).toEqual(['Handle', 'TeethSteel']);
        await page.press('1. Handle');
        expect(onOpen).toHaveBeenCalledOnce();
        expect(page.container.querySelector('li')!.getAttribute('data-pointed')).toBe('true');
    });
});

describe('DrillDownCanvas', () => {
    interface Place { id: string; holds: Place[] }
    const place = (id: string, ...holds: Place[]): Place => ({ id, holds });
    const site = place('Site', place('House', place('Hall'), place('Attic')), place('Shed'));
    const idOf = (at: Place) => at.id, childrenOf = (at: Place) => at.holds;
    const graphOf = (at: Place): CoreGraph => ({ nodes: at.holds.map(({ id }) => ({ id, label: id })), edges: [] });
    const drill = (extra = {}) => <DrillDownCanvas label="Plan" root={site} idOf={idOf} labelOf={idOf} childrenOf={childrenOf} graphOf={graphOf} {...extra} />;
    const drawn = () => [...page.container.querySelectorAll('.dc-block strong')].map(at => page.text(at)).sort();
    const shows = (...names: string[]) => page.until(() => drawn().join() === names.join());

    it('goes down into what holds something, and back up by the path or one level', async () => {
        const onPath = vi.fn();
        page.show(drill({ onPath }));
        await shows('House', 'Shed');
        expect(() => page.named('Open Shed')).toThrow();
        expect(() => page.named('Up one level')).toThrow();
        await page.press('Open House');
        await shows('Attic', 'Hall');
        expect(page.text(page.named('Drill-down path'))).toBe('Site›House');
        await page.press('Up one level');
        await shows('House', 'Shed');
        await page.press('Open House');
        await shows('Attic', 'Hall');
        await page.press('Site');
        await shows('House', 'Shed');
        expect(onPath.mock.calls).toEqual([[['House']], [[]], [['House']], [[]]]);
    });

    it('shows the level the caller keeps, and stops where the tree no longer goes', async () => {
        const onPath = vi.fn();
        page.show(drill({ path: ['House'], onPath }));
        await shows('Attic', 'Hall');
        await page.press('Up one level');
        expect(onPath).toHaveBeenCalledWith([]);
        await shows('Attic', 'Hall');
        expect(followPath(site, ['House', 'Cellar', 'Hall'], idOf, childrenOf).map(idOf)).toEqual(['Site', 'House']);
    });
});
