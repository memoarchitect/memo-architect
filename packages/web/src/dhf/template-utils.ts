// ─── DHF Template Helpers ─────────────────────────────────────────────────────
//
// Shared frontmatter and filename helpers for creating or promoting project
// templates under `dhf/templates/*.md`.
// ─────────────────────────────────────────────────────────────────────────────

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

/** Compute the project-relative path `saveRepoTemplate` writes for a title. */
export function slugifyTemplatePath(title: string): string {
    const slug = title.trim().toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'template';
    return `dhf/templates/${slug}.md`;
}

/** Remove a leading YAML frontmatter block from markdown, leaving the body. */
export function stripFrontmatterBlock(md: string): string {
    return md.replace(FRONTMATTER_RE, '');
}

/** Extract a single scalar field from a markdown file's YAML frontmatter. */
export function extractFrontmatterScalar(md: string, key: string): string | undefined {
    const match = md.match(FRONTMATTER_RE);
    if (!match) return undefined;
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const line = match[1].match(new RegExp(`^${escaped}:\\s*(.+)$`, 'm'));
    if (!line) return undefined;
    return line[1].trim().replace(/^["']|["']$/g, '') || undefined;
}

/**
 * Put a block of Markdown into a text area's value at its cursor (replacing any
 * selection), set off by blank lines; with no text area, after the last line.
 * Returns the new value and where the cursor goes, just after the block.
 */
export function insertMarkdownBlock(
    value: string,
    markdown: string,
    el: Pick<HTMLTextAreaElement, 'selectionStart' | 'selectionEnd'> | null,
): { value: string; caret: number } {
    const block = `\n\n${markdown}\n\n`;
    if (!el) {
        const base = value.replace(/\s+$/, '');
        const next = base ? `${base}${block}` : `${markdown}\n`;
        return { value: next, caret: next.length };
    }
    const { selectionStart: start, selectionEnd: end } = el;
    return { value: value.slice(0, start) + block + value.slice(end), caret: start + block.length };
}

/** Legacy workbench documents belong to the DHF unless explicitly excluded. */
export function isDHF(content: string): boolean {
    return extractFrontmatterScalar(content, 'dhf')?.toLowerCase() !== 'false';
}

export function setDHF(content: string, include: boolean): string {
    const block = content.match(FRONTMATTER_RE);
    const field = 'dhf: ' + include;
    if (!block) return '---\n' + field + '\n---\n' + content;
    const meta = /^dhf:.*$/m.test(block[1])
        ? block[1].replace(/^dhf:.*$/m, field) : block[1] + '\n' + field;
    return '---\n' + meta + '\n---\n' + stripFrontmatterBlock(content);
}
