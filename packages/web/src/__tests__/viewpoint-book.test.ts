import { describe, expect, it } from 'vitest';
import type { MemoModelDTO, DiagramDTO } from '@engine/browser';
import { bookVolumes, linkedChapters, selectedVolume, volumeArticle, chapterReading, viewpointChapters, viewWriteup } from '../lib/viewpoint-book';

const view = (id: string, viewpointId: string, viewpointIds: string[] = []): DiagramDTO => ({
    id, name: id, shortId: id.toUpperCase(), viewpointId, viewpointIds, diagramType: 'IBD', auto: false,
});
const model = {
    elements: { flow: { attributes: { shortDescription: 'Flow path', longDescription: 'Detailed **flow**.' } } },
    relationships: [],
    viewpoints: ['parts', 'flow', 'empty', 'risk'].map(id => ({
        id, label: id, stakeholders: id === 'risk' ? ['reviewer'] : [],
    })),
} as unknown as MemoModelDTO;

describe('Viewpoints reader', () => {
    it('keeps the book order and ignores stale and repeated links', () => {
        const catalog = viewpointChapters(model, [view('a', 'parts'), view('b', 'parts'), view('c', 'flow')], null);
        const book = { chapters: ['parts', 'flow', 'parts'], sections: { parts: ['b', 'a', 'b', 'c'], flow: ['c'] } };
        expect(linkedChapters(book, catalog).map(c => c.sections.map(d => d.id))).toEqual([['b', 'a'], ['c']]);
    });
    it('keeps shared sections once per chapter and omits empty and restricted chapters', () => {
        const chapters = viewpointChapters(model, [view('shared', 'parts', ['parts', 'flow']),
            view('hidden', 'risk'), view('loose', '__unassigned')], 'designer');
        expect(chapters.map(c => [c.id, c.sections.map(d => d.id)])).toEqual([
            ['flow', ['shared']], ['parts', ['shared']], ['__other', ['loose']],
        ]);
    });

    it('uses the authored reading order and only assigns unambiguous prose', () => {
        const sections = ['first', 'second', 'third', 'last'].map(id => view(id, 'parts'));
        const chapter = chapterReading({ id: 'parts', title: 'Parts', sections },
            '## Details\nA focused explanation.\n{{diagram:SECOND height=400}}\n## Comparison\nTogether.\n{{diagram:third}}\n{{diagram:first}}');
        expect(chapter.sections.map(d => d.id)).toEqual(['second', 'third', 'first', 'last']);
        expect([...chapter.passages]).toEqual([['second', 'A focused explanation.']]);
    });

    it('keeps package explanations local to the views that package owns', () => {
        const sections = [{ ...view('one', 'parts'), package: 'Demo::Assembly' }, view('two', 'parts')];
        const chapter = chapterReading({ id: 'parts', title: 'Parts', sections }, '',
            id => id === 'Assembly' ? '## Local\nLocal text\n{{diagram:ONE}}\n## Other\nOther text\n{{diagram:TWO}}' : undefined);
        expect([...chapter.passages]).toEqual([['one', 'Local text']]);
    });

    it('preserves Markdown and suppresses repeated text', () => {
        expect(viewWriteup(model, view('flow', 'parts'))).toMatchObject({ shortDesc: 'Flow path', longDesc: 'Detailed **flow**.' });
        const other = { ...model, elements: { flow: { attributes: { shortDescription: 'Flow path', writeup: 'Flow   path' } } } } as unknown as MemoModelDTO;
        expect(viewWriteup(other, view('flow', 'parts')).longDesc).toBe('');
    });
});

describe('system volumes', () => {
    const diagrams = [['local', 'a'], ['cross', 'a', 'b'], ['other', 'b'], ['shared'], ['external', 'c']]
        .map(([id, ...elementIds]) => ({ ...view(id, 'parts'), elementIds }));
    const project = {
        ...model, diagrams, elements: { A: { attributes: { origin: 'internal' } }, C: { attributes: { origin: 'Origin::external' } } },
        workspaceMembership: {
            workspaces: [{ root: 'Lab', name: 'Lab', scope: 'sos' },
                ...['A', 'B', 'C'].map(root => ({ root, name: root, scope: 'system', parents: ['Lab'] }))],
            home: { a: 'A', b: 'B', c: 'C' },
        },
    } as unknown as MemoModelDTO;
    const volumes = bookVolumes(project, [{ systemId: 'B' }, { systemId: 'C' }]);
    it('lists internal systems without assigning diagrams from what they show', () => {
        expect(volumes.map(v => v.root)).toEqual(['Lab', 'A', 'B']);
        expect(volumes.every(v => !v.items.length)).toBe(true);
        const catalog = viewpointChapters(project, diagrams, null);
        const book = { chapters: ['parts'], sections: { parts: ['cross'] } };
        expect(linkedChapters(book, catalog).flatMap(c => c.sections.map(d => d.id))).toEqual(['cross']);
        expect(linkedChapters({ chapters: ['parts'] }, catalog)).toEqual([]);
    });
    it('never changes the selected system based on a section', () => {
        const pick = (query: string, root: string | null) => selectedVolume(volumes, new URLSearchParams(query), root)?.root;
        expect(pick('bookSystem=ws:B', 'A')).toBe('B');
        expect(pick('section=cross', 'A')).toBe('A');
        expect(pick('', 'A')).toBe('A');
        expect(pick('', null)).toBe('Lab');
    });
    it('retains chapter context but removes passages about other systems', () => {
        expect(volumeArticle('# Context\nIntro\n## A\n{{diagram:LOCAL}}\n## B\n{{diagram:OTHER}}',
            project, new Set(['local']))).toBe('# Context\nIntro\n## A\n{{diagram:LOCAL}}');
    });
});
