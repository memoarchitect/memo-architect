// ─── Diagram Embed Metadata Helpers ──────────────────────────────────────────
//
// Shared between the document renderer (document-renderer.ts) and the
// InsertFromModelModal picker so diagram descriptions, exposed elements, and
// {{diagram:...}} directive formatting agree across preview, exports, and UI.
// ─────────────────────────────────────────────────────────────────────────────

import type { DiagramDTO, MemoElement, MemoModelDTO } from '@memoarchitect/tools/browser';

export type DiagramIncludeMode = 'diagram' | 'both' | 'description' | 'full';

/** Resolve the authored description of a view, falling back to its underlying view element doc. */
export function diagramDescription(model: MemoModelDTO | null, diagram: DiagramDTO): string {
    const direct = diagram.description?.trim();
    if (direct) return direct;
    const el = diagram.elementId ? model?.elements?.[diagram.elementId] : undefined;
    return el?.doc?.trim() || el?.attributes?.shortDescription?.trim() || '';
}

/** Resolve unique model elements exposed on a diagram, sorted by display name. */
export function diagramElements(model: MemoModelDTO | null, diagram: DiagramDTO): MemoElement[] {
    if (!model?.elements || !diagram.elementIds?.length) return [];
    const seen = new Set<string>();
    const out: MemoElement[] = [];
    for (const id of diagram.elementIds) {
        if (seen.has(id)) continue;
        seen.add(id);
        const el = model.elements[id];
        if (el) out.push(el);
    }
    return out.sort((a, b) => (a.name || a.id).localeCompare(b.name || b.id));
}

/** Parse an `include` value for diagram embeds (`diagram`, `both`, `description`, `full`). */
export function parseDiagramIncludeMode(raw?: string): DiagramIncludeMode | undefined {
    const clean = raw?.trim().toLowerCase();
    if (clean === 'diagram' || clean === 'both' || clean === 'description' || clean === 'full') {
        return clean;
    }
    return undefined;
}

/** Build a clean {{diagram:...}} directive string, omitting default options. */
export function diagramDirectiveText(
    ref: string,
    opts: { include?: DiagramIncludeMode; caption?: boolean; height?: number } = {},
): string {
    const parts = [ref.trim()];
    const include = opts.include ?? 'diagram';
    if (include !== 'diagram') parts.push(`include=${include}`);
    if (opts.caption === false) parts.push('caption=false');
    if (include !== 'description' && opts.height && opts.height !== 480) parts.push(`height=${Math.round(opts.height)}`);
    return `{{diagram:${parts.join(' ')}}}`;
}

/** Build a `memo-query` fenced block with `select: diagram`, omitting default options. */
export function diagramQueryBlock(
    ref: string,
    opts: { include?: DiagramIncludeMode; caption?: boolean; height?: number } = {},
): string {
    const include = opts.include ?? 'diagram';
    const lines = ['```memo-query', 'select: diagram', `ref: ${ref.trim()}`];
    if (include !== 'diagram') lines.push(`include: ${include}`);
    if (opts.caption === false) lines.push('caption: false');
    if (include !== 'description' && opts.height && opts.height !== 480) lines.push(`height: ${Math.round(opts.height)}`);
    lines.push('```');
    return lines.join('\n');
}
