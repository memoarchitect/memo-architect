// ─── Dashboard / Markdown → DHF Document conversion ─────────────────────────
//
// Converts any dashboard or markdown page (Home, Viewpoint dashboard, custom
// shared/user markdown dashboard) into a `DhfDoc` suitable for:
//   1. Direct export to Word (.docx), PDF, HTML, or Markdown via `DocumentExportButton`.
//   2. Saving as a persistent DHF document in `dhf/documents/<id>.md` via `addDhfDocument`.

import type { DhfDoc } from '../store/model-store';

export const DASHBOARD_DOC_GROUP = 'Dashboards';
export const DASHBOARD_DOC_TEMPLATE = 'dashboard-custom';

const FRONTMATTER_RE = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/;

/** Remove leading YAML frontmatter so a dashboard's markdown body drops cleanly into a DHF document. */
export function stripDashboardFrontmatter(markdown: string): string {
    return markdown.replace(FRONTMATTER_RE, '').trimStart();
}

/** Next sequential document id for a dashboard-derived DHF document, e.g. `DOC-DASH-001`. */
export function nextDashboardDocumentId(existingDocs: readonly Pick<DhfDoc, 'id'>[], prefix = 'DOC'): string {
    const cleanPrefix = (prefix.trim() || 'DOC').replace(/-+$/, '');
    const stem = `${cleanPrefix}-DASH-`;
    const taken = new Set(existingDocs.map(doc => doc.id.toUpperCase()));
    let n = 1;
    while (taken.has(`${stem}${String(n).padStart(3, '0')}`.toUpperCase())) n++;
    return `${stem}${String(n).padStart(3, '0')}`;
}

/** Build a `DhfDoc` from any dashboard/markdown page's title and markdown content. */
export function dashboardToDhfDoc(input: {
    id: string;
    title: string;
    content: string;
    createdAt?: number;
}): DhfDoc {
    const body = stripDashboardFrontmatter(input.content);
    const hasH1 = /^#\s+\S/m.test(body);
    const content = hasH1 ? body : `# ${input.title}\n\n${body}`;
    return {
        id: input.id,
        title: input.title,
        group: DASHBOARD_DOC_GROUP,
        templateId: DASHBOARD_DOC_TEMPLATE,
        content,
        createdAt: input.createdAt ?? Date.now(),
        authors: '',
        approvers: '',
    };
}
