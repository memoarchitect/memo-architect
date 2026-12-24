// The documents of one system that belong to one discipline of the method: those written in the app, those on the
// system's design history list, and the MEMO templates nothing was written from yet. Which discipline a document is of
// is said by its template (`disciplines:`), by the document itself, or by its `ArtifactKind`, which the templates
// (`document_kind:`) tie to a discipline. Nothing here lists documents.

import type { MemoModelDTO } from '@engine/browser';
import type { DhfDoc } from '../store/model-store';
import { disciplinesOf, listBuiltInTemplates, type BuiltInTemplateInfo } from '../dhf/built-in-templates';
import { DHF_GROUPS, type DhfTemplate } from '../dhf/dhf-groups';
import { scopeIdentity } from '../dhf/scope';
import { releaseDocuments } from './design-history-view';
import { attributeLabel } from './ontology-labels';

export interface SystemDocument {
    id: string;
    title: string;
    caption: string;
    /** Written in the app, so it opens; otherwise `id` is a document definition of the model. */
    written: boolean;
}

export interface SystemDocumentList {
    documents: SystemDocument[];
    /** The discipline's templates that no document of the system is made from. */
    notStarted: DhfTemplate[];
}

export function systemDocuments(
    model: MemoModelDTO, all: readonly DhfDoc[], systemId: string, discipline: string,
    templates: readonly BuiltInTemplateInfo[] = listBuiltInTemplates(),
): SystemDocumentList {
    const own = templates.filter(template => template.disciplines.includes(discipline));
    const ownIds = new Set(own.map(template => template.id));
    const ownKinds = new Set(own.flatMap(template => template.documentKind ?? []));
    const definition = model.workspaceMembership?.definitionOf?.[systemId] ?? systemId;

    const ofSystem = all.filter(doc => doc.systemId === systemId || doc.systemId === definition);
    const written = ofSystem.filter(doc => ownIds.has(doc.templateId) || disciplinesOf(doc.content).includes(discipline));
    const made = new Set(ofSystem.flatMap(doc => [doc.id, doc.templateId]));

    const seenListed = new Set<string>();
    const listed = [...new Set([systemId, definition])]
        .flatMap(id => releaseDocuments(model, id, '', undefined).rows)
        .filter(row => {
            if (seenListed.has(row.id)) return false;
            seenListed.add(row.id);
            return true;
        })
        .filter(row => (row.templateId ? ownIds.has(row.templateId) : false) || (row.kind ? ownKinds.has(row.kind) : false))
        .filter(row => !(row.templateId && made.has(row.templateId)));
    const started = new Set([...made, ...listed.flatMap(row => row.templateId ?? [])]);

    return {
        documents: [
            ...written.map(doc => ({
                id: doc.id, title: doc.title || doc.id, written: true,
                caption: `${doc.id} · ${scopeIdentity(model, doc).version}`,
            })),
            ...listed.map(row => ({
                id: row.id, title: row.title, written: false,
                caption: [row.number, row.kind && attributeLabel(row.kind), 'On the design history list'].filter(Boolean).join(' · '),
            })),
        ].sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true })),
        notStarted: DHF_GROUPS.flatMap(group => group.templates)
            .filter(template => ownIds.has(template.id) && !started.has(template.id))
            .sort((a, b) => a.title.localeCompare(b.title)),
    };
}
