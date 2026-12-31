// ─── Built-in DHF Template Loader ────────────────────────────────────────────
//
// The markdown templates of the installed ontology, put into the bundle at build
// time by `dhf-templates.plugin.ts`. Templates are compliance content owned by the
// ontology repo, and each of its packages brings its own; the templateId (e.g.
// "iso-14971/rmp") maps directly to a file path within their template folders.
//
// {{include:...}} directives are resolved inline so the editor shows complete
// content. {{project.*}}, {{toc}}, memo-query blocks, etc. are left as-is —
// they are rendered as preview placeholders by DhfWorkbench and resolved at
// export time by the CLI.
// ─────────────────────────────────────────────────────────────────────────────

import TEMPLATE_MAP from 'virtual:memo-dhf-templates';

/**
 * Number of templates the build found. Exported so a test can assert the
 * loader found the ontology at all, rather than discovering a path drift only
 * when a user opens an empty document.
 */
export const builtInTemplateCount = Object.keys(TEMPLATE_MAP).length;

// ─── Frontmatter ─────────────────────────────────────────────────────────────
//
// Only the three keys the wizard groups and labels by. This is deliberately a
// reader for the shipped subset, not a YAML parser: the templates are content
// this repo ships, `memo dhf lint` already rejects frontmatter it cannot parse,
// and pulling a YAML dependency into the web bundle to read three scalar keys
// would cost more than it explains.
export interface BuiltInTemplateInfo {
    /** e.g. "iso-14971/rmp" */
    id: string;
    /** Standard directory the template lives in, e.g. "iso-14971" */
    directory: string;
    title?: string;
    /** Document workflow category, e.g. "Architecture & Design" */
    category?: string;
    /** Full designation, e.g. "IEC 62304:2006+AMD1:2015" */
    standard?: string;
    clauses: string[];
    /** The method's layers it is a document of, e.g. "disciplineSafetyRisk"; a document can be of two. */
    disciplines: string[];
    /** The `ArtifactKind` it is written as, where the kind belongs to those disciplines alone. */
    documentKind?: string;
}

function frontmatterBlock(md: string): string {
    const match = md.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    return match ? match[1] : '';
}

function scalar(block: string, key: string): string | undefined {
    const m = block.match(new RegExp(`^${key}:\\s*(.+)$`, 'm'));
    if (!m) return undefined;
    return m[1].trim().replace(/^["']|["']$/g, '') || undefined;
}

function list(block: string, key: string): string[] {
    const m = block.match(new RegExp(`^${key}:\\s*\\[(.*)\\]$`, 'm'));
    if (!m) return [];
    return m[1].split(',').map(v => v.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
}

/**
 * Every shipped template with the frontmatter the UI groups by.
 *
 * Snippets under `shared/` are excluded: an approval block is a fragment, not
 * a document, and it claims no standard.
 */
export function listBuiltInTemplates(): BuiltInTemplateInfo[] {
    const out: BuiltInTemplateInfo[] = [];
    for (const [id, raw] of Object.entries(TEMPLATE_MAP)) {
        const slash = id.indexOf('/');
        if (slash < 0) continue;
        const directory = id.slice(0, slash);
        if (directory === 'shared') continue;
        const block = frontmatterBlock(raw);
        const rawCategory = scalar(block, 'category');
        const category = rawCategory === 'Risk Management' ? 'Risk & Safety' : rawCategory;
        out.push({
            id,
            directory,
            title: scalar(block, 'title'),
            category,
            standard: scalar(block, 'standard'),
            clauses: list(block, 'clauses'),
            disciplines: list(block, 'disciplines'),
            documentKind: scalar(block, 'document_kind'),
        });
    }
    return out.sort((a, b) => a.id.localeCompare(b.id));
}

/** The disciplines a template or a document names in its own frontmatter. */
export function disciplinesOf(md: string): string[] {
    return list(frontmatterBlock(md), 'disciplines');
}

/** Strip YAML frontmatter block from markdown */
function stripFrontmatter(md: string): string {
    return md.replace(/^---[\s\S]*?---\n?/, '');
}

/**
 * Resolve {{include:path}} directives by inlining the snippet content.
 * The .md extension is optional in the include path.
 */
function resolveIncludes(content: string): string {
    return content.replace(/\{\{include:([^}]+)\}\}/g, (_match, includePath: string) => {
        const key = includePath.replace(/\.md$/, '');
        const snippet = TEMPLATE_MAP[key];
        if (!snippet) {
            return `<!-- [include: ${includePath} — not found] -->`;
        }
        // Inline snippet without its own frontmatter
        return resolveIncludes(stripFrontmatter(snippet));
    });
}

/**
 * Returns the full prefilled content for a built-in template ID.
 * Includes are resolved inline. Returns null if the template is not found.
 *
 * @param templateId  e.g. "iso-14971/rmp", "iec-62304/sdp"
 */
export function getBuiltInTemplate(templateId: string): string | null {
    const raw = TEMPLATE_MAP[templateId];
    if (!raw) return null;
    return resolveIncludes(raw);
}

/** List all available built-in template IDs */
export function listBuiltInTemplateIds(): string[] {
    return Object.keys(TEMPLATE_MAP);
}

/** Check if a built-in template exists for the given ID */
export function hasBuiltInTemplate(templateId: string): boolean {
    return templateId in TEMPLATE_MAP;
}
