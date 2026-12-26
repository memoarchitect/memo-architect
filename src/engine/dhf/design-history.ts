// ─── The design history of a release: its list of documents ─────────────────
//
// A document is held as a definition (its number, title and kind) and its revisions, the documents themselves
// (memo_artifacts_configuration_management). The definitions in a system's design history are the list; the
// revisions a release contains say which document the release has for each. MEMO need not hold a document for
// it to be on the list, so a document nobody has written yet is a row, not a gap nobody sees.
//
// Browser-safe: the generator, the index it writes and the page read the same list.
// ─────────────────────────────────────────────────────────────────────────────

import { indexKinds, kindConformsTo, type KindDefinitionDTO, type MemoElement, type MemoRelationship } from '@memoarchitect/tools/browser';

/** What the list reads from a model, whichever form the caller holds it in. */
export interface DesignHistorySource {
    element(id: string): MemoElement | undefined;
    relationships: readonly MemoRelationship[];
    kinds: KindDefinitionDTO[];
}

export interface DocumentRevisionRow {
    id: string;
    revision: string;
    /** The status literal: `approved`, `released`. */
    status: string;
    releaseDate?: string;
    /** Author of this revision. */
    author?: string;
    /** Handling or confidentiality notice override. */
    confidentiality?: string;
    /** Where the approved document is held. */
    uri?: string;
}

export interface DesignHistoryEntry {
    /** The document definition. */
    id: string;
    /** Its declared name, which the files MEMO builds for it are named by when it has no number. */
    name: string;
    number?: string;
    title: string;
    kind?: string;
    /** Default author or owner on the document definition. */
    author?: string;
    /** What MEMO builds it from: a template, or a document written in the project. */
    templateId?: string;
    /** The revision the release contains. More than one is a mistake, and all are shown. */
    revisions: DocumentRevisionRow[];
    /** False for a revision the release contains of a document that is not in the system's design history. */
    listed: boolean;
}

const REVISION = 'DocumentRevision';
const literal = (value: string | undefined) => (value ?? '').replace(/^.*::/, '');

/** The documents of the design history of `releaseId`, a release of `systemId`, by number and then title. */
export function designHistory(source: DesignHistorySource, systemId: string | undefined, releaseId?: string): DesignHistoryEntry[] {
    const kinds = indexKinds(source.kinds);
    const ends = (type: string, at: 'sourceId' | 'targetId', id: string | undefined) => id === undefined ? []
        : source.relationships.filter(r => r.type === type && r[at] === id).map(r => at === 'sourceId' ? r.targetId : r.sourceId);
    const contained = ends('contains', 'sourceId', releaseId)
        .filter(id => { const kind = source.element(id)?.kind; return kind !== undefined && kindConformsTo(kind, REVISION, kinds); });
    const definitionOf = new Map(contained.map(id => [id, ends('releaseOf', 'sourceId', id)[0]]));
    const listed = new Set(ends('inDesignHistoryOf', 'targetId', systemId));
    const ids = new Set([...listed, ...[...definitionOf.values()].filter((id): id is string => id !== undefined)]);
    return [...ids].flatMap(id => {
        const definition = source.element(id);
        if (!definition) return [];
        const at = definition.attributes ?? {};
        return [{
            id, name: definition.shortName ?? id.slice(id.lastIndexOf('::') + 2), title: definition.name,
            number: at.documentNumber || undefined, kind: literal(at.documentKind) || undefined, author: at.author || undefined, templateId: at.templateId || undefined,
            listed: listed.has(id),
            revisions: contained.filter(revision => definitionOf.get(revision) === id).map(revision => {
                const r = source.element(revision)!.attributes ?? {};
                return {
                    id: revision, revision: r.revision ?? '', status: literal(r.status),
                    releaseDate: r.releaseDate || undefined, author: r.author || undefined,
                    confidentiality: r.confidentiality || undefined, uri: r.uri || undefined,
                };
            }),
        }];
    }).sort((a, b) => (a.number ?? '￿').localeCompare(b.number ?? '￿', undefined, { numeric: true }) || a.title.localeCompare(b.title));
}

export interface ReleaseScope {
    systemId?: string;
    recordId: string;
    draft: boolean;
}

export function documentInRelease(doc: { systemId?: string; versionId?: string }, scope: ReleaseScope) {
    return (!doc.systemId || doc.systemId === scope.systemId)
        && (!doc.versionId || doc.versionId === scope.recordId || (scope.draft && doc.versionId === 'working'));
}
