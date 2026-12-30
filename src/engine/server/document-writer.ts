// ─── Adding a document to a design history: one semantic write ───────────────
//
// What is written is any of three things, together or not at all: a new document definition, its link into the
// design history of a system, and the revision a release contains. MEMO does not need the document itself: a
// revision held elsewhere is its number, status and link.
//
// The text goes where the release records are, never into a system folder, for the reason release-writer.ts
// gives: a system folder is checked out at the commit a release pins.
// ─────────────────────────────────────────────────────────────────────────────

import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { isInSystemFolder } from '@memoarchitect/tools';
import type { OutlineSource } from '../authoring/outline-source.js';
import { appendToLastPackage, commitSource } from './persistor.js';
import { IDENTIFIER, QUALIFIED, STATUS, dedent, quote, withImports } from './release-writer.js';

export interface DocumentAddRequest {
    requestId?: string;
    /** The system whose design history it is (a qualified name). */
    systemId: string;
    /** A definition the model has, or a new one. */
    document: { existing: string; /** Already in this system's design history. */ listed?: boolean }
        | { name: string; title: string; number?: string; kind?: string; templateId?: string };
    /** The document as it is for one release; left out, the document is only put on the list. */
    revision?: { releaseId: string; revision: string; status?: string; uri?: string };
    /** The project-relative file to write into. */
    file: string;
}

export interface DocumentAddResult { success: boolean; filePath?: string; error?: string }

const IMPORTS = ['memo_core_elements', 'memo_core_dimensions', 'memo_core_enumerations', 'memo_artifacts_configuration_management'];

/** `B` of `docPlan` → `docPlan_B`; `1.2` → `docPlan_1_2`. */
const revisionName = (definition: string, revision: string) => `${definition}_${revision.trim().replace(/[^A-Za-z0-9]+/g, '_')}`;

export function documentText(request: DocumentAddRequest): string {
    const { document, revision, systemId } = request;
    const lines: string[] = [];
    const isNew = !('existing' in document);
    const reference = isNew ? document.name : document.existing;
    if (isNew) {
        lines.push(`    part ${document.name} : DocumentDefinition {`, `        @MemoIdentity { :>> label = ${quote(document.title)}; }`);
        if (document.number) lines.push(`        attribute :>> documentNumber = ${quote(document.number)};`);
        if (document.kind) lines.push(`        attribute :>> documentKind = ArtifactKind::${document.kind};`);
        if (document.templateId) lines.push(`        attribute :>> templateId = ${quote(document.templateId)};`);
        lines.push('    }');
    }
    if (isNew || !document.listed) lines.push(`    #InDesignHistoryOf dependency from ${reference} to ${systemId};`);
    if (revision) {
        const name = revisionName(reference.slice(reference.lastIndexOf('::') + 1).replace(/^:/, ''), revision.revision);
        lines.push(`    part ${name} : DocumentRevision {`, `        attribute :>> revision = ${quote(revision.revision.trim())};`);
        if (revision.status) lines.push(`        attribute :>> status = ElementStatusKind::${revision.status};`);
        if (revision.uri) lines.push(`        attribute :>> uri = ${quote(revision.uri)};`);
        lines.push('    }', `    #ReleaseOf dependency from ${name} to ${reference};`, `    #Contains dependency from ${revision.releaseId} to ${name};`);
    }
    return lines.join('\n');
}

export async function writeDocument(request: DocumentAddRequest, context: { projectRoot: string; outlines: OutlineSource }): Promise<DocumentAddResult> {
    const fail = (error: string): DocumentAddResult => ({ success: false, error });
    const { document, revision } = request;
    const ids = [request.systemId, ...('existing' in document ? [document.existing] : []), ...(revision ? [revision.releaseId] : [])];
    for (const id of ids) if (!QUALIFIED.test(id)) return fail(`"${id}" is not an element id.`);
    if (!('existing' in document)) {
        if (!IDENTIFIER.test(document.name)) return fail(`"${document.name}" is not a name a document can be declared with.`);
        if (!document.title?.trim()) return fail('A document has a title.');
        if (document.kind && !STATUS.test(document.kind)) return fail(`"${document.kind}" is not a kind of document.`);
    } else if (document.listed && !revision) return fail('The document is already in this design history.');
    if (revision) {
        if (!/[A-Za-z0-9]/.test(revision.revision ?? '')) return fail('A document revision has a revision.');
        if (revision.status && !STATUS.test(revision.status)) return fail(`"${revision.status}" is not a status.`);
        if (revision.uri && !/^https?:\/\//i.test(revision.uri)) return fail('The link to the document is an http or https address.');
    }
    const file = request.file.replaceAll('\\', '/');
    if (!file.endsWith('.sysml') || file.startsWith('/') || file.split('/').includes('..')) return fail(`"${request.file}" is not a project file.`);
    if (isInSystemFolder(file)) return fail(`The design history is not written under systems/ (${file}): a system folder is checked out at the commit a release pins. Use a file under sos/.`);
    const root = resolve(context.projectRoot);
    const absolute = resolve(root, file);
    if (!absolute.startsWith(root + sep)) return fail('The file is outside the project.');

    const text = documentText(request);
    const existing = existsSync(absolute) ? readFileSync(absolute, 'utf8') : undefined;
    mkdirSync(dirname(absolute), { recursive: true });
    const packageName = file.replace(/[^a-zA-Z0-9]/g, '_').replace(/^_/, '').replace(/_sysml$/, '');
    const updated = existing === undefined
        ? `package ${packageName} {\n${IMPORTS.map(name => `    private import ${name}::*;\n`).join('')}${text}\n}\n`
        : appendToLastPackage(withImports(existing, IMPORTS), dedent(text));
    const committed = await commitSource(absolute, file, updated, context.outlines);
    return committed.success ? { success: true, filePath: file } : fail(committed.error ?? 'The document could not be written.');
}
