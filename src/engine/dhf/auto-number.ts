// ─── Auto-numbering for compiled DHF markdown documents ──────────────────────
//
// Numbers sections (##, ###, ####), views/figures (embedded diagram markers and
// standalone images), and pipe tables when enabled via document frontmatter
// (`autoNumber: true` or `numbering: { sections, figures, tables }`).
// Skips fenced code blocks and leaves already-numbered headings untouched.
// ─────────────────────────────────────────────────────────────────────────────

export interface NumberingOptions {
    sections?: boolean;
    figures?: boolean;
    tables?: boolean;
    /** Prefix for figures/views (default: "Figure", e.g. "View" or "Figure"). */
    figureLabel?: string;
    /** Prefix for tables (default: "Table"). */
    tableLabel?: string;
}

export function parseNumberingOption(
    frontmatter: Record<string, unknown> | undefined,
    override?: boolean | NumberingOptions,
): NumberingOptions | undefined {
    const raw = override !== undefined ? override : (frontmatter?.numbering ?? frontmatter?.autoNumber);
    if (!raw) return undefined;
    if (raw === true || raw === 'true') {
        return { sections: true, figures: true, tables: true };
    }
    if (typeof raw === 'object' && raw !== null) {
        const obj = raw as Record<string, unknown>;
        const sections = obj.sections !== false;
        const figures = obj.figures !== false;
        const tables = obj.tables !== false;
        if (!sections && !figures && !tables) return undefined;
        return {
            sections,
            figures,
            tables,
            ...(typeof obj.figureLabel === 'string' && obj.figureLabel ? { figureLabel: obj.figureLabel } : {}),
            ...(typeof obj.tableLabel === 'string' && obj.tableLabel ? { tableLabel: obj.tableLabel } : {}),
        };
    }
    return undefined;
}

const TABLE_SEP_RE = /^\|\s*:?-{2,}.*\|$/;
const DIAGRAM_COMMENT_RE = /^<!--\s*memo-diagram:(.+?)\s*-->$/;
const IMAGE_LINE_RE = /^!\[([^\]]*)\]\(([^)\s]+)\)$/;

/**
 * Auto-number sections, figures/views, and tables in compiled markdown.
 */
export function autoNumberMarkdown(markdown: string, options: NumberingOptions): string {
    const numSections = options.sections !== false;
    const numFigures = options.figures !== false;
    const numTables = options.tables !== false;
    const figureLabel = options.figureLabel ?? 'Figure';
    const tableLabel = options.tableLabel ?? 'Table';

    const lines = markdown.split('\n');
    const out: string[] = [];

    let inFence = false;
    let h2 = 0;
    let h3 = 0;
    let h4 = 0;
    let figureCount = 0;
    let tableCount = 0;

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const trimmed = line.trim();

        if (trimmed.startsWith('```')) {
            inFence = !inFence;
            out.push(line);
            continue;
        }
        if (inFence) {
            out.push(line);
            continue;
        }

        // 1. Section headings (##, ###, ####) — skip # document title and already-numbered headings.
        if (numSections) {
            const headingMatch = /^(#{2,4})\s+(.+)$/.exec(trimmed);
            if (headingMatch) {
                const hashes = headingMatch[1];
                const title = headingMatch[2].trim();
                if (!/^\d+(?:\.\d+)*\.?\s+/.test(title) && title.toLowerCase() !== 'table of contents') {
                    let prefix: string;
                    if (hashes.length === 2) {
                        h2 += 1;
                        h3 = 0;
                        h4 = 0;
                        prefix = `${h2}`;
                    } else if (hashes.length === 3) {
                        if (h2 === 0) h2 = 1;
                        h3 += 1;
                        h4 = 0;
                        prefix = `${h2}.${h3}`;
                    } else {
                        if (h2 === 0) h2 = 1;
                        if (h3 === 0) h3 = 1;
                        h4 += 1;
                        prefix = `${h2}.${h3}.${h4}`;
                    }
                    out.push(`${hashes} ${prefix} ${title}`);
                    continue;
                }
            }
        }

        // 2. Views / figures: diagram embed comments or standalone markdown images.
        if (numFigures) {
            const diagMatch = DIAGRAM_COMMENT_RE.exec(trimmed);
            if (diagMatch) {
                figureCount += 1;
                const ref = diagMatch[1].trim();
                out.push(line);
                out.push('');
                out.push(`**${figureLabel} ${figureCount}:** ${ref}`);
                continue;
            }
            const imgMatch = IMAGE_LINE_RE.exec(trimmed);
            if (imgMatch) {
                figureCount += 1;
                const alt = imgMatch[1].trim();
                out.push(line);
                out.push('');
                out.push(alt ? `**${figureLabel} ${figureCount}:** ${alt}` : `**${figureLabel} ${figureCount}**`);
                continue;
            }
        }

        // 3. Markdown pipe tables: header line followed by separator line.
        if (
            numTables
            && trimmed.startsWith('|') && trimmed.endsWith('|')
            && i + 1 < lines.length && TABLE_SEP_RE.test(lines[i + 1].trim())
        ) {
            tableCount += 1;
            // Avoid duplicating if the previous non-empty line is already a bold Table caption.
            let prevIdx = out.length - 1;
            while (prevIdx >= 0 && out[prevIdx].trim() === '') prevIdx--;
            const prevLine = prevIdx >= 0 ? out[prevIdx].trim() : '';
            const alreadyNumbered = new RegExp(`^\\*\\*${tableLabel}\\s+\\d+`).test(prevLine);
            if (!alreadyNumbered) {
                if (out.length > 0 && out[out.length - 1].trim() !== '') out.push('');
                out.push(`**${tableLabel} ${tableCount}**`);
                out.push('');
            }
            out.push(line);
            continue;
        }

        out.push(line);
    }

    return out.join('\n');
}
