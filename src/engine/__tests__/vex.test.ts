import { describe, expect, it } from 'vitest';
import { openVex } from '../analysis/vex.js';
import type { AssessmentFacts, TriageRow } from '../analysis/vulnerability-triage.js';
import type { MemoModelDTO } from '../index.js';

const element = (id: string, name: string, attributes: Record<string, string> = {}, extra = {}) => ({ id, name, attributes, ...extra });
const model = {
    elements: Object.fromEntries([
        element('Pump', 'Smart Pump', { revision: 'B' }), element('tls', 'TLS library', { packageUrl: 'pkg:pypi/tls@1.0.0?arch=x' }), element('tls_1', 'TLS 1.0.2', { revision: '1.0.2' }),
        element('own', 'Pump software', { version: '4.1' }), element('zip', 'Zip', { version: '3.0', cpe: 'cpe:2.3:a:zip:zip:3.0:*:*:*:*:*:*:*' }),
        element('bypass', 'Bypass', {}, { doc: 'Skips a check.' }), element('internal', 'Unsigned update', {}, { shortId: 'VLN-1' }),
    ].map(item => [item.id, item])),
    relationships: [{ id: 'r', type: 'releaseOf', sourceId: 'tls_1', targetId: 'tls' }],
} as unknown as MemoModelDTO;
const row = (softwareId: string | undefined, current?: Partial<AssessmentFacts>, extra: Partial<TriageRow> = {}): TriageRow => ({
    key: `${softwareId}`, vulnerability: { id: 'bypass', name: 'Bypass', cve: 'CVE-2024-0001', cwes: [] }, softwareId, systemId: 'Pump',
    state: current?.status ?? 'new', current: current && { id: 'a', status: 'affected', ...current }, earlier: [], ...extra,
});
const made = (...rows: TriageRow[]) => openVex(model, rows, { author: 'Pump maker', id: 'urn:uuid:1', timestamp: '2026-03-04T00:00:00Z' });

describe('decisions as OpenVEX', () => {
    it('says what each status needs, about the software in the system', () => {
        const { statements } = made(
            row('tls_1', { status: 'notAffected', reason: 'vulnerableCodeNotInExecutePath', statement: 'Never called.', date: '2026-03-02' }),
            row('own', { status: 'affected', statement: 'Close port 80.' }), row('zip', { status: 'underInvestigation' }),
        ).document;
        expect(statements[0]).toEqual({
            vulnerability: { name: 'CVE-2024-0001', description: 'Skips a check.' }, timestamp: '2026-03-02T00:00:00Z', status: 'not_affected',
            justification: 'vulnerable_code_not_in_execute_path', impact_statement: 'Never called.',
            products: [{ '@id': 'pkg:generic/smart-pump@B', identifiers: { purl: 'pkg:generic/smart-pump@B' }, subcomponents: [{ '@id': 'pkg:pypi/tls@1.0.2', identifiers: { purl: 'pkg:pypi/tls@1.0.2' } }] }],
        });
        expect(statements[1]).toMatchObject({ status: 'affected', action_statement: 'Close port 80.' });
        expect(statements[2].products[0].subcomponents![0].identifiers).toEqual({ purl: 'pkg:generic/zip@3.0', cpe23: 'cpe:2.3:a:zip:zip:3.0:*:*:*:*:*:*:*' });
    });
    it('says fixed of the version with the fix, never of the vulnerable one', () => {
        const [statement] = made(row('zip', { status: 'fixed', fixedIn: '3.1' })).document.statements;
        expect(statement).toMatchObject({ status: 'fixed', status_notes: 'Fixed in version 3.1.' });
        expect(statement.products[0].subcomponents).toEqual([{ '@id': 'pkg:generic/zip@3.1', identifiers: { purl: 'pkg:generic/zip@3.1' } }]);
    });
    it('leaves out what is not decided, and what a statement would be incomplete for', () => {
        const result = made(row('zip'), row('zip', { status: 'affected' }), row('zip', { status: 'notAffected' }), row(undefined, { status: 'affected', statement: 'x' }, { systemId: undefined }));
        expect([result.document.statements.length, result.undecided.length, result.incomplete.length]).toEqual([0, 1, 3]);
    });
    it('names a weakness without a CVE by the identifier the model gives it', () => {
        const [statement] = made(row('own', { statement: 'x' }, { vulnerability: { id: 'internal', name: 'Unsigned update', cwes: [] } })).document.statements;
        expect(statement.vulnerability).toEqual({ name: 'VLN-1', description: 'Unsigned update' });
    });
});
