import type { MemoModelDTO } from '@engine/browser';
import { releaseRecords } from '../lib/releases-view';

export interface DocumentScope {
    systemId?: string;
    /** A release record id, 'working', or absent for legacy documents. */
    versionId?: string;
}

export function documentVersions(model: MemoModelDTO | null, systemId?: string) {
    if (!model || !systemId) return [];
    const definition = model.workspaceMembership?.definitionOf?.[systemId] ?? systemId;
    return releaseRecords(model, null, null)
        .filter(row => row.item?.id === definition || row.item?.id === systemId)
        .map(row => ({ id: row.id, label: row.label, version: row.revision || row.softwareVersion || row.label }));
}

export function scopeIdentity(model: MemoModelDTO | null, { systemId, versionId }: DocumentScope) {
    const product = model?.elements[systemId ?? '']?.name || systemId || '';
    const version = !versionId || versionId === 'working' ? 'Working'
        : documentVersions(model, systemId).find(row => row.id === versionId)?.version ?? 'Release unavailable';
    return { product, version };
}
