import { describe, expect, it } from 'vitest';
import type { MemoElement, MemoModelDTO, MemoRelationship, ValidationResult } from '@engine/browser';
import { releaseRecords } from '../lib/releases-view';
import { soupOfRelease, soupItems } from '../lib/soup-view';

// A pump whose two releases ship different versions of one library, a project's own kind of SOUP with an
// attribute MEMO does not have, and a lab release that pins the pump's: the list, the versions and the
// releases that ship them, and a supplier's release never taken for one of the product's.
const el = (id: string, kind: string, attributes: Record<string, string> = {}, extra: Partial<MemoElement> = {}): MemoElement =>
    ({ id, name: id, shortName: id, kind, construct: 'part', layer: 'implementation', file: 'm.sysml', attributes: { usageType: kind, ...attributes }, ...extra });
const edge = (type: string, sourceId: string, targetId: string): MemoRelationship =>
    ({ id: `${type}:${sourceId}:${targetId}`, type, sourceId, targetId, sourceEnd: '', targetEnd: '', file: 'm.sysml' });

const model = {
    elements: Object.fromEntries([
        el('Pump', 'System', {}, { isDefinition: true }), el('Lab', 'SystemOfSystems', {}, { isDefinition: true }),
        el('pumpSoftware', 'SoftwareSystem'), el('mathModule', 'SoftwareModule'), el('note', 'System'),
        el('maths', 'OTSSoftwareModule', { supplier: 'Maths Project', licenseExpression: 'MIT' }),
        el('ReviewedSoup', 'ReviewedSoup', {}, { isDefinition: true, attributes: {} }),
        el('tls', 'ReviewedSoup', { legalReview: 'LEG-1', safetyClass: 'SafetyClassKind::B' }),
        el('maths_1_9', 'ReleaseRecord', { revision: '1.9', status: 'ElementStatusKind::approved', endOfSupport: '2030-01-01' }),
        el('maths_1_10', 'ReleaseRecord', { revision: '1.10' }),
        el('pump1', 'ReleaseRecord', { revision: '1', modelCommit: 'aaaaaaa' }), el('pump2', 'ReleaseRecord', { revision: '2', modelCommit: 'bbbbbbb' }),
        el('lab1', 'ReleaseRecord', { revision: '1', modelCommit: 'ccccccc' }),
    ].map(e => [e.id, e])),
    relationships: [
        edge('releaseOf', 'maths_1_9', 'maths'), edge('releaseOf', 'maths_1_10', 'maths'),
        edge('releaseOf', 'pump1', 'Pump'), edge('releaseOf', 'pump2', 'Pump'), edge('releaseOf', 'lab1', 'Lab'),
        edge('contains', 'pump1', 'maths_1_9'), edge('contains', 'pump2', 'maths_1_10'), edge('contains', 'lab1', 'pump1'),
        edge('dependsOnSoup', 'pumpSoftware', 'maths'), edge('dependency', 'mathModule', 'maths'), edge('dependency', 'note', 'maths'),
    ],
    errors: [],
    registries: { relationships: [], kinds: [
        { name: 'ReleaseRecord' }, { name: 'System' }, { name: 'SystemOfSystems' }, { name: 'SoftwareSystem' }, { name: 'SoftwareModule' },
        { name: 'SOUPSoftwareModule', superType: 'SoftwareModule' }, { name: 'OTSSoftwareModule', superType: 'SOUPSoftwareModule' },
        { name: 'ReviewedSoup', superType: 'OTSSoftwareModule' },
    ] },
} as unknown as MemoModelDTO;
const validation = { violations: [{ elementId: 'maths_1_10', ruleId: 'R-1', description: 'no evaluation', severity: 'error' }] } as unknown as ValidationResult;

describe('SOUP on the Releases page', () => {
    const items = soupItems(model, validation);
    const maths = items.find(i => i.id === 'maths')!;

    it('lists the items, a project\'s own kind included, and not the kind itself', () => {
        expect(items.map(i => i.id)).toEqual(['maths', 'tls']);
    });

    it('shows every attribute an item holds, the ones a project added too', () => {
        expect(items.find(i => i.id === 'tls')!.facts).toEqual([{ label: 'Legal review', value: 'LEG-1' }, { label: 'Safety class', value: 'B' }]);
        expect(maths.versions[0].facts).toEqual([{ label: 'End of support', value: '2030-01-01' }]);
    });

    it('puts supplier and license first, and values in words', () => {
        const held = { ...model, elements: { ...model.elements, maths: el('maths', 'OTSSoftwareModule', { anomalyReviewRequired: 'false', integrationKind: 'SOUPIntegrationKind::separateProcess', licenseExpression: 'MIT', supplier: 'Maths Project' }) } };
        expect(soupItems(held, null).find(i => i.id === 'maths')!.facts.map(f => f.value)).toEqual(['Maths Project', 'MIT', 'no', 'separate process']);
    });

    it('holds components under their item, and what uses one uses the item', () => {
        const nested = { ...model, elements: { ...model.elements,
            maths: el('maths', 'OTSSoftwareModule', { libraryName: 'mathlib' }, { name: 'Maths library' }), solver: el('solver', 'OTSSoftwareModule', { libraryName: 'mathlib.solver' }), other: el('other', 'SoftwareSystem') },
        relationships: [...model.relationships, edge('composes', 'maths', 'solver'), edge('dependsOnSoup', 'other', 'solver')] };
        const rows = soupItems(nested, null);
        expect(rows.map(i => i.id)).toEqual(['maths', 'tls']);
        expect(rows[0]).toMatchObject({ name: 'Maths library', libraryName: 'mathlib', components: [{ id: 'solver', libraryName: 'mathlib.solver' }] });
        expect(rows[0].software.map(s => s.id)).toEqual(['other', 'pumpSoftware']);
    });

    it('orders versions as numbers, with the releases that ship each and their findings', () => {
        expect(maths.versions.map(v => [v.revision, v.status, v.releases.map(r => r.id), v.findings.map(f => f.ruleId)])).toEqual([
            ['1.9', 'approved', ['pump1'], []], ['1.10', '', ['pump2'], ['R-1']],
        ]);
    });

    it('names the software linked to an item, and only modules among its plain dependencies', () => {
        expect(maths.software.map(s => s.id)).toEqual(['pumpSoftware']);
        expect(maths.modules.map(m => m.id)).toEqual(['mathModule']);
    });

    it('lists the SOUP of one release: the version it contains, and what is used with no version named', () => {
        const of = (release: string) => soupOfRelease(model, items, release, undefined).map(r => [r.item.id, r.versions.map(v => v.revision)]);
        expect(of('pump1')).toEqual([['maths', ['1.9']]]);
        expect(of('pump2')).toEqual([['maths', ['1.10']]]);
        expect(of('lab1')).toEqual([['maths', []]]);
    });

    it('leaves out another system\'s use of an item, and keeps apart what no system holds', () => {
        const held = { workspaces: [{ root: 'Pump', scope: 'system', name: 'Pump' }, { root: 'Lab', scope: 'system', name: 'Lab' }], membership: { pumpSoftware: ['Lab'] }, unassigned: ['mathModule'] };
        const scoped = { ...model, workspaceMembership: held } as unknown as MemoModelDTO;
        const [row] = soupOfRelease(scoped, items, 'pump1', 'Pump');
        expect([row.item.software, row.item.modules]).toEqual([[], []]);
        expect([row.unplaced.software, row.unplaced.modules.map(m => m.id)]).toEqual([[], ['mathModule']]);
        expect(soupOfRelease(scoped, items, 'other', 'Pump')).toEqual([]);
        expect(soupOfRelease(scoped, items, 'pump1', 'Lab')[0].item.software.map(s => s.id)).toEqual(['pumpSoftware']);
    });

    it('never takes a SOUP version for a product release, nor for a release another contains', () => {
        const rows = releaseRecords(model, null, null);
        expect(rows.map(r => [r.id, r.contains])).toEqual([['pump1', []], ['pump2', []], ['lab1', ['pump1']]]);
    });
});
