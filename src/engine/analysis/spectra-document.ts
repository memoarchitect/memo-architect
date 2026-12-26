// ─── What crosses each link, as a table in a document ────────────────────────
//
// A `select: exchanges` block: the information the units of a system send each other, with what the model states about
// how it is protected. The rows are the exchanges of the SPECTRA export, so a document, the page and a file agree.
// ─────────────────────────────────────────────────────────────────────────────

import type { MemoModelDTO } from '@memoarchitect/tools';
import { indexKinds, kindConformsTo } from '@memoarchitect/tools/browser';
import { spectraTables } from './spectra.js';

/** What can be asked about when nothing is named: the boundaries an assessment draws, else the systems. */
export function spectraSubjects(model: MemoModelDTO): string[] {
    const registry = indexKinds(model.registries?.kinds ?? []);
    const scopes = Object.values(model.elements).filter(element => !element.isDefinition && kindConformsTo(element.kind, 'SecurityAssessmentScope', registry)).map(({ id }) => id);
    return scopes.length ? scopes : (model.workspaceMembership?.workspaces ?? []).map(({ root }) => root).filter(id => model.elements[id]);
}

const COLUMNS = ['From', 'To', 'Information', 'Over', 'Protocol', 'Classification', 'Encrypted', 'Authenticated', 'Boundary'];
const NOT_STATED = 'Not stated';
const cell = (text: string) => text.replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim() || NOT_STATED;
const answer = (value: boolean | undefined) => value === undefined ? NOT_STATED : value ? 'Yes' : 'No';
const words = (literal: string | undefined) => (literal ?? '').replace(/([a-z])([A-Z])/g, (_, before: string, after: string) => `${before} ${after.toLowerCase()}`);

export function exchangesDocument(model: MemoModelDTO, { of, limit, foreign }: { of?: string; limit?: number; foreign?: (id: string) => boolean } = {}): { markdown: string; count: number; error?: string } {
    if (of && !model.elements[of]) return { markdown: '', count: 0, error: `no element "${of}"` };
    const name = (id: string) => model.elements[id]?.name ?? id.split('::').pop()!;
    const parts: { title: string; rows: string[] }[] = [];
    for (const subject of of ? [of] : spectraSubjects(model).filter(id => !foreign?.(id))) {
        const made = spectraTables(model, subject);
        if (!made.tables.length) return { markdown: '', count: 0, error: made.gaps[0]?.text };
        if (made.exchanges.length) parts.push({ title: name(subject), rows: made.exchanges.map(row => `| ${[
            name(row.fromId), name(row.toId), row.itemName, row.linkName, row.protocol ?? '', words(row.classification),
            answer(row.encrypted), answer(row.authenticated), row.crossesBoundary ? 'Crosses it' : 'Inside',
        ].map(cell).join(' | ')} |`) });
    }
    return {
        count: parts.reduce((sum, { rows }) => sum + rows.length, 0),
        markdown: parts.map(({ title, rows }) => [
            ...(parts.length > 1 ? [`**${cell(title)}**`, ''] : []),
            `| ${COLUMNS.join(' | ')} |`, `| ${COLUMNS.map(() => '---').join(' | ')} |`, ...rows.slice(0, limit),
            ...(limit !== undefined && rows.length > limit ? ['', `_…and ${rows.length - limit} more._`] : []),
        ].join('\n')).join('\n\n'),
    };
}
