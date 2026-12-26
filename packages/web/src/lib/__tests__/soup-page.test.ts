import { describe, expect, it } from 'vitest';
import type { MemoModelDTO } from '@engine/browser';
import { filterSoupLibrary, soupForSystem, soupLibrary } from '../soup-page';

// Two systems: Rover has a release (with one pinned SOUP version, system-scoped risk, and DHF docs);
// Arm uses a SOUP but has no release yet. One SOUP is unused by any system.
const el = (id: string, kind: string, attributes: Record<string, string> = {}, more: Record<string, unknown> = {}) =>
    [id, { id, name: id, shortName: id, kind, attributes, ...more }] as const;

const model = {
    elements: Object.fromEntries([
        el('maths', 'SOUPSoftwareModule', { supplier: 'Maths Org', licenseExpression: 'MIT', libraryName: 'maths' }, { doc: 'Vector maths.', displayId: 'SOUP-1' }),
        el('maths.linear', 'SOUPSoftwareModule', { libraryName: 'maths.linear' }),
        el('unused', 'SOUPSoftwareModule', { supplier: 'Other' }),
        el('v1', 'SOUPVersion', { revision: '1.9', status: 'ElementStatusKind::released' }),
        el('v2', 'SOUPVersion', { revision: '1.10', status: 'ElementStatusKind::draft' }),
        el('rover1', 'ReleaseRecord', { revision: '1.0', status: 'ElementStatusKind::released' }),
        el('roverSoftware', 'SoftwareSystem'),
        el('armSoftware', 'SoftwareSystem'),
        el('fnSort', 'ComponentFunction', {}, { displayId: 'FN-1', doc: 'Sort numbers.' }),
        el('apiSort', 'APICall'),
        el('apiRank', 'APICall'),
        el('req', 'Requirement', {}, { displayId: 'R-1', doc: 'Sort numbers.' }),
        el('bare', 'Requirement'),
        el('test', 'VerificationCase'),
        el('run', 'TestRun', { verdict: 'VerdictKind::pass', softwareVersion: '1.9' }),
        el('defect1', 'FailureCause', { causeCategory: 'FailureCauseCategoryKind::software' }, { displayId: 'DEF-1' }),
        el('fmRover', 'FailureMode', { failureModeKind: 'FailureModeKind::unintendedFunction', effect: 'Wrong order' }, { displayId: 'FM-1' }),
        el('fmArm', 'FailureMode', { failureModeKind: 'FailureModeKind::omission' }, { displayId: 'FM-2' }),
        el('evalRover', 'FailureCause', { decision: 'Mitigated', defectStatus: 'Closed' }),
        el('docSoupList', 'DocumentDefinition', { documentKind: 'ArtifactKind::soupList', templateId: 'iec-62304/soup' }),
        el('docSoupSpec', 'DocumentDefinition', { documentKind: 'ArtifactKind::requirementSpecification', templateId: 'iec-62304/soup-specification' }),
        el('docSoupAnomaly', 'DocumentDefinition', { documentKind: 'ArtifactKind::riskRecord' }),
        el('docSdp', 'DocumentDefinition', { documentKind: 'ArtifactKind::softwareDevelopmentPlan' }),
        el('docSoupListRevA', 'DocumentRevision', { revision: 'A', status: 'ElementStatusKind::released' }),
    ]),
    relationships: ([
        ['composes', 'maths', 'maths.linear'],
        ['dependsOnSoup', 'roverSoftware', 'maths.linear'],
        ['dependsOnSoup', 'armSoftware', 'maths'],
        ['releaseOf', 'v1', 'maths'],
        ['releaseOf', 'v2', 'maths'],
        ['releaseOf', 'rover1', 'Rover'],
        ['contains', 'rover1', 'v1'],
        ['allocatedTo', 'fnSort', 'maths.linear'],
        ['allocatedTo', 'apiSort', 'maths.linear'],
        ['performs', 'fnSort', 'apiSort'],
        ['performs', 'fnSort', 'apiRank'],
        ['callsVersion', 'apiSort', 'v2'],
        ['callsVersion', 'apiSort', 'v1'],
        ['satisfiedBy', 'req', 'fnSort'],
        ['satisfiedBy', 'req', 'maths'],
        ['satisfiedBy', 'bare', 'maths'],
        ['verifiedBy', 'req', 'test'],
        ['producesEvidence', 'test', 'run'],
        ['affectsRelease', 'defect1', 'v1'],
        ['affectsRelease', 'defect1', 'v2'],
        ['hasFailureMode', 'maths', 'fmRover'],
        ['dependency', 'fmRover', 'fnSort'],
        ['scopedTo', 'fmRover', 'roverUsage'],
        ['mitigates', 'req', 'fmRover'],
        ['hasFailureMode', 'maths', 'fmArm'],
        ['scopedTo', 'fmArm', 'Arm'],
        ['dependency', 'evalRover', 'defect1'],
        ['scopedTo', 'evalRover', 'roverUsage'],
        ['causes', 'evalRover', 'fmRover'],
        ['inDesignHistoryOf', 'docSoupList', 'Rover'],
        ['inDesignHistoryOf', 'docSoupSpec', 'Rover'],
        ['inDesignHistoryOf', 'docSoupAnomaly', 'Rover'],
        ['inDesignHistoryOf', 'docSdp', 'Rover'],
        ['dependency', 'docSoupAnomaly', 'docSoupList'],
        ['releaseOf', 'docSoupListRevA', 'docSoupList'],
        ['contains', 'rover1', 'docSoupListRevA'],
    ] as const).map(([type, sourceId, targetId]) => ({ id: `${type}:${sourceId}:${targetId}`, type, sourceId, targetId })),
    registries: {
        relationships: [],
        kinds: [
            { name: 'SoftwareModule' },
            { name: 'SOUPSoftwareModule', superType: 'SoftwareModule' },
            { name: 'ReleaseRecord' },
            { name: 'SOUPVersion', superType: 'ReleaseRecord' },
            { name: 'DocumentDefinition' },
            { name: 'DocumentRevision', superType: 'ReleaseRecord' },
        ],
    },
    workspaceMembership: {
        workspaces: [
            { root: 'Cell', name: 'Cell', scope: 'sos' },
            { root: 'Rover', name: 'Rover', scope: 'system' },
            { root: 'Arm', name: 'Arm', scope: 'system' },
        ],
        membership: { roverSoftware: ['Cell', 'Rover'], armSoftware: ['Cell', 'Arm'] },
        definitionOf: { roverUsage: 'Rover' },
    },
} as unknown as MemoModelDTO;

describe('the SOUP library and system views', () => {
    const data = soupLibrary(model);
    const [maths, unused] = data.entries;

    it('builds the SOUP library with versions, shipped status, defects, functions, and systems', () => {
        expect(data.entries.map(e => e.name)).toEqual(['maths', 'unused']);
        expect(maths.ref).toBe('SOUP-1');
        expect(maths.libraryName).toBe('maths');
        expect(maths.functions.map(f => f.name)).toEqual(['fnSort']);
        expect(maths.functions[0].apiFunctions.map(a => [a.name, a.versions])).toEqual([['apiRank', []], ['apiSort', ['1.9', '1.10']]]);
        expect(maths.versions.map(v => v.calls.map(c => c.name))).toEqual([['apiSort'], ['apiSort']]);
        expect(maths.versions.map(v => [v.revision, v.shipped, v.releases.map(r => r.id), v.defects.map(d => d.id)])).toEqual([
            ['1.9', true, ['rover1'], ['defect1']],
            ['1.10', false, [], ['defect1']],
        ]);
        expect(maths.systems.map(s => [s.id, s.versions])).toEqual([['Arm', []], ['Rover', ['1.9']]]);
        expect(unused.systems).toEqual([]);
    });

    it('filters the SOUP library by search text', () => {
        expect(filterSoupLibrary(data.entries, 'mit').map(e => e.id)).toEqual(['maths']);
        expect(filterSoupLibrary(data.entries, '1.10').map(e => e.id)).toEqual(['maths']);
        expect(filterSoupLibrary(data.entries, 'other').map(e => e.id)).toEqual(['unused']);
        expect(filterSoupLibrary(data.entries, '').map(e => e.id)).toEqual(['maths', 'unused']);
    });

    it('builds the system release view with versions, trace, system-scoped risk, and SOUP DHF docs', () => {
        const rover = soupForSystem(model, data, 'Rover')!;
        expect(rover.release?.id).toBe('rover1');
        expect(rover.items.map(i => [i.entry.id, i.shippedVersions.map(v => v.revision)])).toEqual([['maths', ['1.9']]]);

        // System-scoped risk matches Rover via definitionOf (roverUsage -> Rover) and excludes Arm's failure mode.
        const [item] = rover.items;
        expect(item.failureModes.map(fm => [fm.id, fm.effect, fm.functions.map(f => f.id), fm.mitigations.map(m => m.id)])).toEqual([
            ['fmRover', 'Wrong order', ['fnSort'], ['req']],
        ]);
        expect(item.defects.map(d => [d.defect.id, d.versions, d.evaluations.map(e => [e.id, e.decision, e.defectStatus])])).toEqual([
            ['defect1', ['1.9'], [['evalRover', 'Mitigated', 'Closed']]],
        ]);

        // Requirements & evidence
        expect(rover.requirements.map(r => r.id)).toEqual(['bare', 'req']);
        const req = rover.requirements.find(r => r.id === 'req')!;
        expect(req.tests[0].evidence[0]).toMatchObject({ id: 'run', verdict: 'pass', version: '1.9' });

        // SOUP DHF documents include soupList, soup template, and linked anomaly doc, but not SDP.
        expect(rover.documents.map(d => [d.id, d.state, d.revisions.map(r => r.revision)])).toEqual([
            ['docSoupAnomaly', 'missing', []],
            ['docSoupList', 'recorded', ['A']],
            ['docSoupSpec', 'buildable', []],
        ]);

        // Four summary counts
        expect(rover.summary).toEqual({
            soupTotal: 1,
            soupPinned: 1,
            requirementsTotal: 2,
            requirementsWithEvidence: 1,
            defectsTotal: 1,
            defectsEvaluated: 1,
            documentsTotal: 3,
            documentsWithRevision: 1,
        });
    });

    it('handles a system with no release yet and states its gaps', () => {
        const arm = soupForSystem(model, data, 'Arm')!;
        expect(arm.release).toBeUndefined();
        expect(arm.items).toHaveLength(1);
        expect(arm.items[0].shippedVersions).toEqual([]);
        expect(arm.items[0].failureModes.map(fm => fm.id)).toEqual(['fmArm']);
        expect(arm.documents).toEqual([]);
        expect(arm.summary).toEqual({
            soupTotal: 1,
            soupPinned: 0,
            requirementsTotal: 2,
            requirementsWithEvidence: 1,
            defectsTotal: 0,
            defectsEvaluated: 0,
            documentsTotal: 0,
            documentsWithRevision: 0,
        });
    });

    it('does not count a placeholder "Not evaluated" decision as evaluated', () => {
        const pending = {
            ...model,
            elements: {
                ...model.elements,
                evalRover: { ...model.elements.evalRover, attributes: { decision: 'Not evaluated', defectStatus: 'Open' } },
            },
        } as unknown as MemoModelDTO;
        const rover = soupForSystem(pending, soupLibrary(pending), 'Rover')!;
        expect(rover.summary.defectsTotal).toBe(1);
        expect(rover.summary.defectsEvaluated).toBe(0);
    });
});
