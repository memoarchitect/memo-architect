import type { MemoElement } from '@engine/browser';

/** Keep the one-line system description separate from editable Markdown.
 * Native doc is authoritative; accept legacy description fields on older models. */
export function overviewContent(element: MemoElement, fallback: string) {
    const attrs = element.attributes;
    const summary = attrs.shortDescription?.trim();
    const prose = element.doc?.trim() || attrs.longDescription?.trim() || attrs.description?.trim() || '';
    const repeated = summary && prose.replace(/\s+/g, ' ') === summary.replace(/\s+/g, ' ');
    return {
        summary: summary || (prose ? '' : fallback),
        markdown: repeated ? '' : prose,
        boundary: attrs.systemBoundaryDescription?.trim(),
        purpose: (attrs.purpose || attrs.groupingBasis || attrs.scope)?.trim(),
        assumptions: attrs.assumptionSummary?.trim(),
        writable: element.provenance?.declaration?.writable !== false,
    };
}
