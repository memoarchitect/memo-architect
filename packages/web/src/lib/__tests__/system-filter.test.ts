import { describe, expect, it } from 'vitest';
import type { MemoElement, MemoModelDTO } from '@engine/browser';
import { NO_SYSTEM, systemChoices, usedBy } from '../system-filter';

const model = {
    elements: {}, relationships: [],
    workspaceMembership: {
        workspaces: [{ root: 'Cell', scope: 'sos', name: 'Cell' }, { root: 'Rover', scope: 'system', name: 'Rover' }, { root: 'Arm', scope: 'system', name: 'Arm' }],
        membership: { a: ['Cell', 'Arm'], b: ['Arm', 'Rover'] }, definitionOf: {}, shared: [], unassigned: ['c'], missingSystem: false,
    },
} as unknown as MemoModelDTO;
const rows = (...ids: string[]) => ids.map(id => ({ id }) as MemoElement);
const choices = (ids: string[], workspace: string | null = null, chosen: string | null = null) =>
    systemChoices(model, workspace, rows(...ids), chosen).map(choice => `${choice.label} ${choice.count}`);

describe('the system filter of a table', () => {
    it('offers the systems that use a row, and what none uses', () => {
        expect(choices(['a', 'b', 'c'])).toEqual(['Arm 2', 'Rover 1', 'Not used by a system 1']);
        expect(choices(['a'], 'Cell')).toEqual(['Arm 1']);
        expect(choices(['a'], 'Cell', 'Rover')).toEqual(['Arm 1', 'Rover 0']);
    });

    it('is not offered where one system is open, or where no system uses a row', () => {
        expect(choices(['a', 'b'], 'Arm')).toEqual([]);
        expect(choices(['c'])).toEqual([]);
    });

    it('keeps the rows of the choice', () => {
        expect(usedBy(model, 'b', 'Rover')).toBe(true);
        expect(usedBy(model, 'a', 'Rover')).toBe(false);
        expect(usedBy(model, 'c', NO_SYSTEM)).toBe(true);
    });
});
