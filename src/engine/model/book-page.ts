// A book's page as it is saved: `dashboards/viewpoint-book-<name>.md`. Its front matter names the chapters
// (viewpoints) and the views of each one. The workbench and the companion viewer both read it here, so a book
// has the same chapters in both. Pure text in, value out: the browser bundle imports it.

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

const PAGE_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;

export function readBook(page: { id: string; scope: string; content: string }): Book | undefined {
    if (page.scope !== 'shared' || !page.id.startsWith('viewpoint-book-')) return;
    const parts = PAGE_RE.exec(page.content);
    const data = parts && /^viewpoint-book:\s*(.+)$/m.exec(parts[1])?.[1].trim();
    if (!parts || !data) return;
    try {
        const { systemId, subsystemId, chapters, sections } = JSON.parse(data);
        if (sections !== undefined && (!sections || typeof sections !== 'object' || Array.isArray(sections)
            || !Object.values(sections).every(ids => Array.isArray(ids) && ids.every(id => typeof id === 'string')))) return;
        const body = parts[2].trim().replace(/\r\n/g, '\n');
        const match = /^# (.+?)\n+## Glossary\n([\s\S]*?)\n## References\n?([\s\S]*)$/.exec(body);
        if (!match || (systemId != null && typeof systemId !== 'string') || (subsystemId != null && typeof subsystemId !== 'string') || !Array.isArray(chapters) || !chapters.every(id => typeof id === 'string')) return;
        return { id: page.id, systemId, subsystemId, chapters, sections, title: match[1], glossary: match[2].trim(), references: match[3].trim() };
    } catch { return; }
}
