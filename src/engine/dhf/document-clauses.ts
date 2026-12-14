// ─── The clauses the project's documents claim ──────────────────────────────
//
// MEMO Tools' standards report counts the clauses the model claims (its
// ConformsTo edges). A document claims clauses too, in its front matter or its
// template's: those are read here and added to the same computation, so every
// report Architect shows counts both.
// ─────────────────────────────────────────────────────────────────────────────

import {
    buildStandardsReport, resolveClause,
    type DocumentClaims, type DocumentClauseCitation, type StandardsLibrary, type StandardsReport,
} from '@memoarchitect/tools';
import { loadDhfDocs } from '../server/dhf-doc-store.js';
import { loadTemplate, parseFrontmatter } from './template-resolver.js';

/** A document that exists in the project, as the workbench store hands it over. */
export interface ProjectDocument {
    id: string;
    title: string;
    /** Template the document was created from, e.g. "iso-14971/rmp". */
    templateId?: string;
    /** Raw markdown including frontmatter, when the document has its own. */
    content?: string;
}

/**
 * Resolve the clauses cited by documents that EXIST in the project.
 *
 * Existence is the point. The clause list a template carries says what a
 * document of that type would claim; only a document actually present in
 * `dhf/documents/` claims it. A checklist built from the template set would
 * report full coverage for a project that has written nothing.
 *
 * A document's own frontmatter wins over its template's, because the workbench
 * merges hand edits back into the file and a document that has narrowed or
 * extended its claim has said so there.
 */
export function collectDocumentClauses(
    docs: ProjectDocument[],
    library: StandardsLibrary,
    customTemplateDir?: string,
): DocumentClauseCitation[] {
    const out: DocumentClauseCitation[] = [];
    for (const doc of docs) {
        let standard: string | undefined;
        let clauses: string[] | undefined;

        if (doc.content) {
            const own = parseFrontmatter(doc.content).frontmatter;
            if (typeof own.standard === 'string') standard = own.standard;
            if (Array.isArray(own.clauses)) clauses = own.clauses.map(String);
        }
        if (!clauses && doc.templateId) {
            const tpl = loadTemplate(doc.templateId, customTemplateDir);
            if (tpl) {
                standard = standard ?? tpl.frontmatter.standard;
                clauses = Array.isArray(tpl.frontmatter.clauses)
                    ? tpl.frontmatter.clauses.map(String) : undefined;
            }
        }
        for (const entry of clauses ?? []) {
            const resolution = resolveClause(library, entry, standard);
            if (!resolution.ok) continue;
            out.push({
                documentId: doc.id,
                documentTitle: doc.title,
                designation: resolution.clause.designation,
                clauseNumber: resolution.clause.clauseNumber,
            });
        }
    }
    return out;
}

/** The clauses the documents in `dhf/documents/` cite, for the standards report. */
export const projectDocumentClaims: DocumentClaims = (library, projectRoot) => collectDocumentClauses(
    loadDhfDocs(projectRoot).map(d => ({ id: d.id, title: d.title, templateId: d.templateId, content: d.content })),
    library,
);

/** The standards report with the documents' claims beside the model's: what Architect shows everywhere. */
export function projectStandardsReport(args: Omit<Parameters<typeof buildStandardsReport>[0], 'documentClauses'>): StandardsReport {
    return buildStandardsReport({ ...args, documentClauses: projectDocumentClaims });
}
