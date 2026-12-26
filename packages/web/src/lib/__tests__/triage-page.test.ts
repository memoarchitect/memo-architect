import { describe, expect, it } from 'vitest';
import type { MemoElement, MemoModelDTO } from '@engine/browser';
import { softwareChoices, softwareName, triageHome, triageQueue, weaknesses } from '../triage-page';

const element = (id: string, kind: string, attributes: Record<string, string> = {}, extra: Partial<MemoElement> = {}) => ({ id, name: id, kind, attributes, package: 'p', file: 'a.sysml', ...extra }) as MemoElement;
const items = [
    element('low', 'Vulnerability', { cvssBaseScore: '3.0', cweReference: '"CWE-20", "CWE-295"', affectedElement: 'tls' }), element('high', 'Vulnerability', { cvssBaseScore: '9.8', affectedElement: 'tls' }),
    element('decided', 'Vulnerability', { cvssBaseScore: '10.0', affectedElement: 'tls' }), element('finding', 'StaticAnalysisFinding', { weaknessReference: 'CWE-20' }),
    element('tls', 'SOUPVersion', { revision: '1.0.2' }), element('assessment', 'VulnerabilityAssessment', { exploitabilityStatus: 'ExploitabilityStatusKind::fixed' }),
    element('Pump', 'System', {}, { isDefinition: true, file: 'b.sysml' }), element('Cart', 'SystemOfSystems', {}, { isDefinition: true }),
];
const model = {
    elements: Object.fromEntries(items.map(item => [item.id, item])), relationships: [{ id: 'r', type: 'assessesVulnerability', sourceId: 'assessment', targetId: 'decided' }],
    registries: { kinds: [...new Set(items.map(item => item.kind))].map(name => ({ name })) }, sourceHashes: { 'b.sysml': 'x' },
    workspaceMembership: { workspaces: [{ root: 'Cart', scope: 'sos', name: 'Cart' }, { root: 'Pump', scope: 'system', name: 'Pump', parents: ['Cart'] }], membership: { tls: ['Pump'] }, definitionOf: {}, shared: [] },
} as unknown as MemoModelDTO;

describe('what the triage pages show', () => {
    it('puts what needs a decision first, then the highest score, for a system and for what holds it', () => {
        const names = (system: string) => triageQueue(model, system).map(row => `${row.vulnerability.id} ${row.state} ${row.systemId}`);
        expect(names('')).toEqual(['high new Pump', 'low new Pump', 'decided fixed Pump']);
        expect(names('Cart')).toEqual(names(''));
        expect(names('Other')).toEqual([]);
    });
    it('lists each weakness with what refers to it', () => {
        const { listed, without } = weaknesses(model, '', items);
        expect(listed.map(entry => [entry.cwe, entry.vulnerabilities.map(item => item.id), entry.findings.map(item => item.id)])).toEqual([['CWE-20', ['low'], ['finding']], ['CWE-295', ['low'], []]]);
        expect(without.map(item => item.id)).toEqual(['high', 'decided']);
        // A vulnerability is in a system through its software, whatever elements the page lists.
        expect(weaknesses(model, 'Pump', []).listed.map(entry => entry.cwe)).toEqual(['CWE-20', 'CWE-295']);
    });
    it('names software with its version, and writes only where the project can', () => {
        expect(softwareChoices(model, 'Pump').map(item => softwareName(model, item.id))).toEqual(['tls 1.0.2']);
        expect(triageHome(model, 'Pump', { beside: ['high'], software: ['tls'] })?.id).toBe('Pump');
        expect(triageHome(model, '', { software: ['tls'] })?.id).toBe('Pump');
        expect(triageHome(model, '', {})).toBeUndefined();
        const all = { ...model, sourceHashes: { 'a.sysml': 'x', 'b.sysml': 'x' } } as unknown as MemoModelDTO;
        expect(triageHome(all, 'Pump', { software: ['tls'] })?.kind).toBe('Vulnerability');
    });
});
