import { describe, expect, it } from 'vitest';
import type { MemoModelDTO } from '../model/system-home.js';
import { systemUse } from '../model/system-use.js';

const link = (type: string, sourceId: string, targetId: string) => ({ id: `${type}:${sourceId}:${targetId}`, type, sourceId, targetId });
const model = {
    elements: { part: { id: 'part', owner: 'soup' }, fn: { id: 'fn' }, soup: { id: 'soup' } },
    relationships: [
        link('releaseOf', 'lib-1', 'lib'), link('releaseOf', 'lib-2', 'lib'), link('releaseOf', 'lib-3', 'lib'),
        link('releaseOf', 'arm-r1', 'Arm'), link('contains', 'arm-r1', 'lib-1'), link('contains', 'arm-r1', 'grip-r1'),
        link('releaseOf', 'grip-r1', 'grip'), link('contains', 'grip-r1', 'lib-2'), link('contains', 'grip-r1', 'arm-r1'),
        link('releaseOf', 'rover-r1', 'rover'), link('contains', 'rover-r1', 'lib-2'),
        link('dependsOnSoup', 'roverSoftware', 'soup'), link('dependsOnSoup', 'looseSoftware', 'other'), link('allocatedTo', 'fn', 'part'), link('satisfiedBy', 'req', 'soup'), link('verifiedBy', 'req', 'test'),
        link('affectsRelease', 'defect', 'lib-2'), link('affectsRelease', 'old', 'lib-3'),
    ],
    workspaceMembership: {
        workspaces: [{ root: 'Cell', scope: 'sos', name: 'Cell' }, { root: 'Arm', scope: 'system', name: 'Arm' }, { root: 'Rover', scope: 'system', name: 'Rover' }],
        membership: { roverSoftware: ['Cell', 'Rover'], lib: ['Cell', 'Arm'], 'lib-1': ['Arm'], 'lib-3': ['Arm'], old: ['Arm'], only: ['Cell'] },
        home: { looseSoftware: 'Arm' }, definitionOf: { rover: 'Rover' }, shared: [], unassigned: [], missingSystem: false,
    },
} as unknown as MemoModelDTO;

describe('which systems use an element', () => {
    const use = systemUse(model);
    const of = (id: string) => [...(use.get(id) ?? [])].sort();

    it('is the systems whose workspace holds it', () => {
        expect(of('lib')).toEqual(['Arm']);
        expect(of('only')).toEqual([]);
        expect(systemUse({ ...model, workspaceMembership: undefined }).size).toBe(0);
    });

    it('is, for SOUP and what comes with it, the systems whose software depends on it', () => {
        for (const id of ['soup', 'part', 'fn', 'req', 'test']) expect(of(id)).toEqual(['Rover']);
        // Where software is listed says nothing about who uses it: only a link does.
        expect(of('other')).toEqual([]);
    });

    it('is, for a version, the systems whose release contains it, through the release of a part too', () => {
        expect(of('lib-1')).toEqual(['Arm']);
        expect(of('lib-2')).toEqual(['Arm', 'Rover']);
        expect(of('lib-3')).toEqual([]);
    });

    it('is, for a defect, the systems that ship a version it affects', () => {
        expect(of('defect')).toEqual(['Arm', 'Rover']);
        expect(of('old')).toEqual([]);
    });
});
