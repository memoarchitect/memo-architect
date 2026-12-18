import { exploreGroupedSystems, systemShelves, type ExploreCardItem } from './hierarchy-explore';
import type { SystemSection } from './system-sections';
import { diagramDirectiveText, type DiagramDTO, type DashboardDTO, type MemoModelDTO } from '@engine/browser';
import { dashboardIdFromTitle } from '../dashboard/dashboards';
import { dashboardToDhfDoc } from '../dhf/dashboard-to-doc';
import { extractFrontmatterScalar, stripFrontmatterBlock } from '../dhf/template-utils';
import { linkedChapters, type BookChapter, type chapterReading, viewWriteup } from './viewpoint-book';

export type Reading = ReturnType<typeof chapterReading>;
export type ExportPart = 'Book' | 'Viewpoint' | 'View';
export interface Book {
    id: string;
    title: string;
    systemId?: string;
    subsystemId?: string;
    chapters: string[];
    sections?: Record<string, string[]>;
    glossary: string;
    references: string;
}
export const appendices = ['glossary', 'references'] as const;
export const appendixTitle = { glossary: 'Glossary', references: 'References' };
export const modelPage = (name: typeof appendices[number]) => 'model-' + name;

// Store the selection as stable references. Editing a view updates every book.
export function bookMarkdown(book: Book) {
    const metadata = JSON.stringify({ systemId: book.systemId, subsystemId: book.subsystemId, chapters: book.chapters, sections: book.sections });
    const header = ['---', 'viewpoint-book: ' + metadata, '---'].join('\n');
    return [header, '# ' + book.title.trim(), '## Glossary', book.glossary.trim(),
        '## References', book.references.trim()].filter(Boolean).join('\n\n') + '\n';
}

export function readBook(page: Pick<DashboardDTO, 'id' | 'scope' | 'content'>): Book | undefined {
    if (page.scope !== 'shared' || !page.id.startsWith('viewpoint-book-')) return;
    const data = extractFrontmatterScalar(page.content, 'viewpoint-book');
    if (!data) return;
    try {
        const { systemId, subsystemId, chapters, sections } = JSON.parse(data);
        if (sections !== undefined && (!sections || typeof sections !== 'object' || Array.isArray(sections)
            || !Object.values(sections).every(ids => Array.isArray(ids) && ids.every(id => typeof id === 'string')))) return;
        const body = stripFrontmatterBlock(page.content).trim().replace(/\r\n/g, '\n');
        const match = /^# (.+?)\n+## Glossary\n([\s\S]*?)\n## References\n?([\s\S]*)$/.exec(body);
        if (!match || (systemId != null && typeof systemId !== 'string') || (subsystemId != null && typeof subsystemId !== 'string') || !Array.isArray(chapters) || !chapters.every(id => typeof id === 'string')) return;
        return { id: page.id, systemId, subsystemId, chapters, sections, title: match[1], glossary: match[2].trim(), references: match[3].trim() };
    } catch { return; }
}

export function bookAppendix(book: Book, pages: DashboardDTO[], name: typeof appendices[number]) {
    const shared = pages.find(p => p.scope === 'shared' && p.id === modelPage(name));
    return [shared && stripFrontmatterBlock(shared.content).replace(/^# .+$/m, '').trim(), book[name]].filter(Boolean).join('\n\n');
}

export function bookDocument(part: ExportPart, book: Book, chapters: Reading[], current: Reading,
    sectionId: string, model: MemoModelDTO, scopeLabel: string, pages: DashboardDTO[], systemId?: string) {
    const section = current.sections.find(d => d.id === sectionId)!;
    const title = part === 'Book' ? book.title : part === 'Viewpoint' ? current.title : section.name;
    const lines = ['# ' + title, scopeLabel];
    if (part === 'Book') lines.push('{{toc}}');
    for (const chapter of part === 'Book' ? chapters : [current]) {
        if (part === 'Book') lines.push('## ' + chapter.title);
        if (part !== 'View') {
            const overview = stripFrontmatterBlock(chapter.article)
                .replace(/^# .+$/m, '').split(/(?=^#{2,6} )/m)
                .filter(block => !block.includes('{{diagram:')).join('').trim();
            if (overview || chapter.intro) lines.push((overview || chapter.intro || '').replace(/^(#{2,5}) /gm, '$1# '));
        }
        for (const d of chapter.sections) {
            if (part === 'View' && d !== section) continue;
            if (part !== 'View') lines.push((part === 'Book' ? '### ' : '## ') + d.name);
            const { shortDesc, longDesc } = viewWriteup(model, d);
            const prose = longDesc || chapter.passages.get(d.id);
            if (shortDesc) lines.push(shortDesc);
            if (prose && prose !== shortDesc) lines.push(prose);
            lines.push(diagramDirectiveText({ ref: d.shortId || d.id, include: 'diagram', caption: false }));
        }
    }
    if (part === 'Book') for (const name of appendices) {
        const body = bookAppendix(book, pages, name);
        if (body) lines.push('## ' + appendixTitle[name], body);
    }
    const id = dashboardIdFromTitle(scopeLabel + '-' + title);
    return { ...dashboardToDhfDoc({ id, title, content: lines.join('\n\n') }), systemId };
}

export function booksForSystem(books: Book[], systemId?: string, subsystemId?: string) {
    return books.filter(book => book.systemId === systemId && book.subsystemId === subsystemId);
}

export function bookLink(systemId?: string, subsystemId?: string, bookId?: string) {
    const params = new URLSearchParams();
    if (systemId) params.set('bookSystem', 'ws:' + systemId);
    if (subsystemId) params.set('subsystem', subsystemId);
    if (bookId) params.set('book', bookId);
    else if (systemId) params.set('library', 'system');
    return params.size ? '/viewpoints?' + params : '/viewpoints';
}


/** A system owns its books. Two systems sharing a viewpoint never share the
 * corresponding views implicitly. Build this index before choosing a workspace. */
export function systemLibraries(volumes: SystemSection<DiagramDTO>[], chapters: BookChapter[], books: Book[], model?: MemoModelDTO | null) {
    const cards = new Map<string, { item: ExploreCardItem; shelf: string; order: number }>();
    if (model) for (const owner of volumes) {
        if (!owner.root || owner.scope !== 'sos') continue;
        for (const group of systemShelves(exploreGroupedSystems(model, owner.root).internalGroups, 'internal')) {
            for (const item of group.systems) {
                const entry = { item, shelf: group.label, order: cards.size };
                cards.set(item.id, entry);
                cards.set(item.targetId, entry);
            }
        }
    }
    return volumes.map(volume => {
        const entry = volume.root ? cards.get(volume.root) : undefined;
        const card = entry?.item;
        const element = volume.root ? model?.elements[volume.root] : undefined;
        const linked = booksForSystem(books, volume.root ?? volume.key);
        const content = linked.flatMap(book => linkedChapters(book, chapters));
        const views = new Set(content.flatMap(c => c.sections.map(d => d.id)));
        return {
            key: volume.key, label: volume.label, scope: volume.scope,
            id: card?.id ?? volume.root ?? volume.key, targetId: card?.targetId ?? volume.root ?? volume.key,
            shelf: entry?.shelf, order: entry?.order ?? Infinity,
            category: card?.categoryLabel, description: card?.doc || card?.subtitle || element?.attributes?.shortDescription || element?.doc,
            views: views.size, chapters: new Set(content.map(c => c.id)).size, linked,
            search: content.flatMap(c => [c.title, ...c.sections.map(d => d.name)]).join(' ').toLowerCase(),
        };
    });
}
