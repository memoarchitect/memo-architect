// ─── A dashboard's sections ──────────────────────────────────────────────────
//
// A dashboard shows each `## Heading` and what follows it, up to the next one, as one shelf (components/ui/Shelf.tsx).
// This cuts the rendered page into those sections: what comes before the first `##` (the page's title) and each
// section's heading text, its key and its pieces, in order. A piece is HTML or an embed marker's spec, as
// MemoMarkdownView splits them.
// ─────────────────────────────────────────────────────────────────────────────

export type Piece = { html: string } | { embed: string };

export interface PageSection {
    /** The heading's words, tags and entities read as text. */
    title: string;
    /** The heading as a key: lower case words joined by hyphens (`Jump back in` → `jump-back-in`). */
    key: string;
    pieces: Piece[];
}

const H2 = /<h2\b[^>]*>([\s\S]*?)<\/h2>/gi;

/** The heading's text: tags dropped and the few entities the renderer writes read back. */
export function headingText(html: string): string {
    return html.replace(/<[^>]*>/g, '')
        .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
        .replace(/\s+/g, ' ').trim();
}

export function sectionKey(title: string): string {
    return title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'section';
}

/**
 * The page cut at its `##` headings. `segments` alternate HTML and embed specs, as `html.split(EMBED_MARKER_RE)` gives
 * them. Two sections with the same heading get `-2`, `-3` on the key so each folds on its own.
 */
export function pageSections(segments: string[]): { lead: Piece[]; sections: PageSection[] } {
    const lead: Piece[] = [];
    const sections: PageSection[] = [];
    const used = new Map<string, number>();
    const add = (piece: Piece) => {
        if ('html' in piece && !piece.html.trim()) return;
        (sections.length ? sections[sections.length - 1].pieces : lead).push(piece);
    };
    segments.forEach((segment, index) => {
        if (index % 2 === 1) { add({ embed: segment }); return; }
        let at = 0;
        for (const match of segment.matchAll(H2)) {
            add({ html: segment.slice(at, match.index) });
            const title = headingText(match[1]);
            const base = sectionKey(title);
            const seen = (used.get(base) ?? 0) + 1;
            used.set(base, seen);
            sections.push({ title, key: seen === 1 ? base : `${base}-${seen}`, pieces: [] });
            at = (match.index ?? 0) + match[0].length;
        }
        add({ html: segment.slice(at) });
    });
    return { lead, sections };
}
