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
