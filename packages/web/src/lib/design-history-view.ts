// ─── The documents of one release, as the Design History page shows them ────
//
// The list comes from the engine (design-history.ts), which the generator and the index it writes read too.
// Here each entry gets its state, and the form its choices and the file it writes to.
// ─────────────────────────────────────────────────────────────────────────────

import {
    defaultReleaseFile, designHistory, indexKinds, kindConformsTo, relationshipsOfType,
    type DesignHistoryEntry, type MemoModelDTO, type ReleaseDhfResultMessage,
} from '@engine/browser';

export type ReleaseDhf = NonNullable<ReleaseDhfResultMessage['payload']['dhf']>;

/**
 * - `recorded`: the release contains a revision of it.
 * - `built`: MEMO has built it for this release, and no revision is recorded.
 * - `buildable`: MEMO can build it and has not yet.
 * - `missing`: it is on the list and there is no document.
 */
export type DocumentState = 'recorded' | 'built' | 'buildable' | 'missing';

export interface DocumentRow extends DesignHistoryEntry {
    state: DocumentState;
    /** The id to read what MEMO built by, when it has built it. */
    builtId?: string;
}

export interface ReleaseDocuments {
    rows: DocumentRow[];
    /** Documents built for the release that are not on the list: the ones a project without a list gets. */
    others: { id: string; title: string }[];
}

export function releaseDocuments(model: MemoModelDTO, systemId: string | undefined, releaseId: string, dhf: ReleaseDhf | undefined): ReleaseDocuments {
    const entries = designHistory({
        element: id => model.elements[id], relationships: model.relationships, kinds: model.registries?.kinds ?? [],
    }, systemId, releaseId);
    const built = new Map((dhf?.documents ?? []).filter(d => d.definition).map(d => [d.definition!, d.id]));
    return {
        rows: entries.map(entry => ({
            ...entry, builtId: built.get(entry.id),
            state: entry.revisions.length > 0 ? 'recorded' : built.has(entry.id) ? 'built' : entry.templateId ? 'buildable' : 'missing',
        })),
        others: (dhf?.documents ?? []).filter(d => !entries.some(entry => entry.id === d.definition)).map(d => ({ id: d.id, title: d.title })),
    };
}

/** The document definitions of the model that are not on this list yet: one definition can serve several systems. */
export function otherDefinitions(model: MemoModelDTO, rows: readonly DocumentRow[]): { id: string; label: string }[] {
    const kinds = indexKinds(model.registries?.kinds ?? []);
    return Object.values(model.elements)
        .filter(e => !e.isDefinition && kindConformsTo(e.kind, 'DocumentDefinition', kinds) && !rows.some(row => row.id === e.id && row.listed))
        .map(e => ({ id: e.id, label: [e.attributes?.documentNumber, e.name].filter(Boolean).join(' ') }))
        .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
}

/** `Risk management plan` → `docRiskManagementPlan`, numbered when the model has that name. */
export function documentName(model: MemoModelDTO, title: string): string {
    const words = title.normalize('NFKD').replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
    const base = `doc${words.map(w => w.charAt(0).toUpperCase() + w.slice(1)).join('')}`;
    const taken = new Set(Object.keys(model.elements).map(id => id.slice(id.lastIndexOf('::') + 1).replace(/^:/, '')));
    let name = base;
    for (let n = 2; taken.has(name); n++) name = `${base}${n}`;
    return name;
}

/** The file that already holds the list, or `design_history.sysml` beside the release records. */
export function designHistoryFile(model: MemoModelDTO, releaseId: string, systemId: string | undefined): string {
    const files = relationshipsOfType(model, 'inDesignHistoryOf').map(r => model.elements[r.sourceId]?.file ?? '').filter(Boolean);
    if (files.length > 0) return defaultReleaseFile({ recordFiles: files });
    const releases = defaultReleaseFile({ recordFiles: [model.elements[releaseId]?.file ?? ''].filter(Boolean), itemFile: systemId && model.elements[systemId]?.file });
    return `${releases.slice(0, releases.lastIndexOf('/') + 1)}design_history.sysml`;
}

/** `dhf/templates/software/sas.md` → `software/sas`, the id the generator finds a project's own template by. */
export function projectTemplateId(path: string): string {
    return path.replaceAll('\\', '/').replace(/^dhf\/templates\//, '').replace(/\.md$/, '');
}
