import { describe, expect, it } from 'vitest';
import type { MemoElement, WorkspaceMembershipDTO } from '@engine/browser';
import { coverageBySystem, coverageOf, type Placement } from '../system-coverage';

const places: Record<string, Placement> = {
    Need: { domain: 'assurance', group: 'requirements' }, Risk: { domain: 'assurance', group: 'safety-risk' },
    Part: { domain: 'architecture', group: 'logical' }, Test: { domain: 'assurance', group: 'verification-validation' },
};
const elements = [['n', 'Need'], ['r', 'Risk'], ['p', 'Part'], ['q', 'Part'], ['t', 'Test'], ['x', 'Other'], ['loose', 'Part']]
    .map(([id, kind]) => ({ id, kind }) as MemoElement);
const placeOf = (element: MemoElement) => places[element.kind];
const membership = {
    workspaces: [
        { root: 'Pump', scope: 'system', name: 'Pump' }, { root: 'Plant', scope: 'sos', name: 'Plant' }, { root: 'Boiler', scope: 'system', name: 'Boiler' },
    ],
    home: { n: 'Pump', r: 'Pump', p: 'Pump', q: 'Plant', t: 'Pump', x: 'Boiler' },
} as unknown as WorkspaceMembershipDTO;

describe('coverage by layer', () => {
    it('counts elements by the area the ontology places their kind in', () => {
        expect(coverageOf(elements, placeOf)).toEqual({ requirements: 1, risk: 1, architecture: 3, verification: 1 });
    });

    it('counts each element once, under its system, and leaves out a system with nothing to show', () => {
        expect(coverageBySystem(elements, placeOf, membership).map(row => [row.label, row.coverage])).toEqual([
            ['Plant', { requirements: 0, risk: 0, architecture: 1, verification: 0 }],
            ['Pump', { requirements: 1, risk: 1, architecture: 1, verification: 1 }],
            ['Uncategorized', { requirements: 0, risk: 0, architecture: 1, verification: 0 }],
        ]);
    });
});
