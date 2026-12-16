import { describe, expect, it } from 'vitest';
import type { MemoModelDTO } from '@engine/browser';
import { filterSoupPage, soupPage } from '../soup-page';
import { NO_SYSTEM } from '../system-filter';

// A cell of two systems. The rover's software uses a component of one library and its release ships one of two versions;
// the arm uses nothing. One requirement is met by a function of the library, with a test that ran; one library is unused.
const el = (id: string, kind: string, attributes = {}, more = {}) => [id, { id, name: id, shortName: id, kind, attributes, ...more }] as const;
const model = {
    elements: Object.fromEntries([
        el('maths', 'SOUPSoftwareModule', { licenseExpression: 'MIT' }, { doc: 'Vector maths.' }), el('maths.linear', 'SOUPSoftwareModule'), el('unused', 'SOUPSoftwareModule'),
        el('v1', 'SOUPVersion', { revision: '1.9' }), el('v2', 'SOUPVersion', { revision: '1.10' }), el('rover1', 'ReleaseRecord'),
        el('software', 'SoftwareSystem'), el('fn', 'ComponentFunction'), el('req', 'Requirement', {}, { displayId: 'R-1', doc: 'Sort numbers.' }), el('bare', 'Requirement'),
        el('test', 'VerificationCase'), el('run', 'TestRun', { verdict: 'VerdictKind::pass', softwareVersion: '1.9' }),
    ]),
    relationships: ([
        ['composes', 'maths', 'maths.linear'], ['dependsOnSoup', 'software', 'maths.linear'], ['releaseOf', 'v1', 'maths'], ['releaseOf', 'v2', 'maths'],
        ['releaseOf', 'rover1', 'Rover'], ['contains', 'rover1', 'v1'], ['allocatedTo', 'fn', 'maths.linear'],
        ['satisfiedBy', 'req', 'fn'], ['satisfiedBy', 'req', 'maths'], ['satisfiedBy', 'bare', 'maths'], ['verifiedBy', 'req', 'test'], ['producesEvidence', 'test', 'run'],
    ] as const).map(([type, sourceId, targetId]) => ({ id: `${type}:${sourceId}:${targetId}`, type, sourceId, targetId })),
    registries: { relationships: [], kinds: [{ name: 'SoftwareModule' }, { name: 'SOUPSoftwareModule', superType: 'SoftwareModule' }] },
    workspaceMembership: {
        workspaces: [{ root: 'Cell', name: 'Cell', scope: 'sos' }, { root: 'Rover', name: 'Rover', scope: 'system' }, { root: 'Arm', name: 'Arm', scope: 'system' }],
        membership: { software: ['Cell', 'Rover'] }, definitionOf: {},
    },
} as unknown as MemoModelDTO;

describe('the SOUP page', () => {
    const page = soupPage(model, ['licenseExpression']);
    const [maths, unused] = page.entries;

    it('lists each item once, with its versions, their releases and its systems', () => {
        expect(page.entries.map(entry => entry.name)).toEqual(['maths', 'unused']);
        expect(maths.values).toEqual(['MIT']);
        expect(maths.versions.map(version => [version.revision, version.releases.map(release => release.id)])).toEqual([['1.9', ['rover1']], ['1.10', []]]);
        expect(maths.systems).toEqual([{ id: 'Rover', name: 'Rover', software: [{ id: 'software', name: 'software' }] }]);
        expect(unused.systems).toEqual([]);
    });

    it('lists each system that uses SOUP, at the version its release contains', () => {
        expect(page.systems.map(system => [system.name, system.soup.map(one => [one.entry.name, one.versions.map(version => version.revision)])])).toEqual([['Rover', [['maths', ['1.9']]]]]);
    });

    it('traces SOUP to requirements, tests and evidence, and back, each link once', () => {
        expect(maths.requirements.map(one => one.name)).toEqual(['bare', 'req']);
        const req = page.requirements.find(one => one.id === 'req')!;
        expect(req).toMatchObject({ ref: 'R-1', soup: [{ id: 'maths' }], tests: [{ id: 'test', evidence: [{ id: 'run', verdict: 'pass', version: '1.9' }] }] });
        expect(page.requirements.find(one => one.id === 'bare')!.tests).toEqual([]);
    });

    it('narrows every list to a system, to what no system uses, and to a search', () => {
        const names = (system: string | null, search = '') => {
            const { entries, systems, requirements } = filterSoupPage(page, system, search);
            return [entries, systems, requirements].map(rows => rows.map(row => row.name));
        };
        expect(names('Rover')).toEqual([['maths'], ['Rover'], ['bare', 'req']]);
        expect(names('Arm')).toEqual([[], [], []]);
        expect(names(NO_SYSTEM)).toEqual([['unused'], [], []]);
        expect(names(null, 'r-1')).toEqual([['maths'], [], ['req']]);
        expect(filterSoupPage(page, null, 'r-1').entries[0].requirements.map(one => one.name)).toEqual(['req']);
    });
});
