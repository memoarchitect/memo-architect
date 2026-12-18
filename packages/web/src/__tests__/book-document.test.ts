import { describe, expect, it } from 'vitest';
import type { DashboardDTO, MemoModelDTO } from '@engine/browser';
import { chapterReading, viewpointChapters } from '../lib/viewpoint-book';
import { systemLibraries, bookLink, booksForSystem, bookDocument, bookMarkdown, readBook } from '../lib/book-document';

const book = { id: 'viewpoint-book-design', systemId: 'lab', title: 'Design', chapters: ['logical', 'bus'],
    glossary: 'Local term', references: 'Design notes' };
const model = {
    elements: {}, relationships: [],
    viewpoints: [
        { id: 'logical', label: 'Logical', explorerLane: 'architecture', explorerOrder: 1 },
        { id: 'software', label: 'Software Viewpoint', explorerLane: 'architecture', explorerOrder: 2 },
        { id: 'bus', label: 'Events', parentId: 'software' },
    ],
    diagrams: ['main', 'inner', 'connections'].map((id, i) => ({ id, name: id, diagramType: 'IBD',
        viewpointId: i === 2 ? 'bus' : 'logical', description: 'Description of ' + id })),
} as unknown as MemoModelDTO;
const chapters = viewpointChapters(model, model.diagrams!, null).map(c => chapterReading(c));
const pages = [{ scope: 'shared', id: 'model-glossary', content: 'Common term' }] as DashboardDTO[];
describe('Viewpoint books', () => {
    it('links each system to its own books and keeps subsystem books separate', () => {
        const child = { ...book, subsystemId: 'module', id: 'detail' };
        const books = [book, child, { ...book, systemId: 'office' }];
        expect(booksForSystem(books, 'lab')).toEqual([book]);
        expect(booksForSystem(books, 'lab', 'module')).toEqual([child]);
        expect(bookLink('lab')).toBe('/viewpoints?bookSystem=ws%3Alab&library=system');
        expect(bookLink('lab', 'module', 'detail')).toBe('/viewpoints?bookSystem=ws%3Alab&subsystem=module&book=detail');
    });
    it('lists separate libraries even when two owners use the same viewpoint', () => {
        const volumes = ['lab', 'office'].map((root, i) => ({
            root, key: 'ws:' + root, label: root, items: [model.diagrams![i]],
        }));
        const office = { ...book, sections: { logical: ['inner'] }, systemId: 'office', id: 'office-handbook' };
        const hidden = { ...book, systemId: 'other', id: 'hidden', chapters: ['bus'] };
        const rows = systemLibraries(volumes, chapters, [{ ...book, sections: { logical: ['main'] } }, office, hidden, { ...book, subsystemId: 'part' }]);
        expect(rows.map(row => [row.key, row.views, row.linked.map(b => b.id)])).toEqual([
            ['ws:lab', 1, [book.id]], ['ws:office', 1, [office.id]],
        ]);
    });

    it('round trips books including those without appendices', () => {
        for (const item of [book, { ...book, sections: { logical: ['main'] } }, { ...book, glossary: '', references: '' }]) {
            expect(readBook({ id: item.id, scope: 'shared', content: bookMarkdown(item) })).toEqual(item);
        }
    });
    it('uses layer metadata even when the framing viewpoint has no sections', () => {
        expect(chapters.map(c => c.group)).toEqual(['Architecture', 'Software']);
    });
    it('exports only the selected sections, with live diagram references and both appendix sources', () => {
        const build = (part: 'Book' | 'Viewpoint' | 'View') =>
            bookDocument(part, book, chapters, chapters[0], 'main', model, 'Lab', pages).content;
        expect(build('Book')).toContain('Common term');
        expect(build('Book')).toContain('Local term');
        expect(build('Book')).toContain('Design notes');
        expect(build('Book')).toContain('{{diagram:connections');
        expect(build('Viewpoint')).not.toContain('connections');
        expect(build('Viewpoint')).toContain('{{diagram:inner');
        expect(build('View')).not.toContain('inner');
        expect(build('View')).toContain('Description of main');
        expect(build('View')).toContain('{{diagram:main');
    });
});
