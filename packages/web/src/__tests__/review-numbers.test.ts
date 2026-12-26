import { describe, expect, it } from 'vitest';
import type { MemoModelDTO } from '@engine/browser';
import { reviewNumbers } from '../views/ReviewDashboard';

// Kinds named as a project names them, each specializing the ontology's kind the review asks for.
const kinds = [
    { name: 'MemoRequirementElement' }, { name: 'SoftwareRequirement', superType: 'MemoRequirementElement' },
    { name: 'Hazard' }, { name: 'RiskControlMeasure' }, { name: 'AlarmControl', superType: 'RiskControlMeasure' },
    { name: 'MemoVerificationCase' }, { name: 'BenchTest', superType: 'MemoVerificationCase' }, { name: 'Part' },
];
const element = (id: string, kind: string, isDefinition = false) => [id, { id, name: id, kind, construct: 'part', attributes: {}, isDefinition }];
const model = {
    elements: Object.fromEntries([
        element('r1', 'SoftwareRequirement'), element('r2', 'SoftwareRequirement'), element('rDef', 'SoftwareRequirement', true),
        element('h1', 'Hazard'), element('h2', 'Hazard'), element('c1', 'AlarmControl'),
        element('t1', 'BenchTest'), element('t2', 'BenchTest'), element('p', 'Part'),
    ]),
    relationships: [
        { id: 'a', type: 'verifiedBy', sourceId: 'r1', targetId: 't1' },
        { id: 'b', type: 'satisfiedBy', sourceId: 'r2', targetId: 'p' },
        { id: 'c', type: 'mitigates', sourceId: 'c1', targetId: 'h1' },
    ],
    registries: { kinds, relationships: [] },
} as unknown as MemoModelDTO;

describe('Design Review numbers', () => {
    it('counts by the kinds the ontology says specialize requirement, hazard, control and test, and by their links', () => {
        expect(reviewNumbers(model)).toEqual({
            requirements: 2, verified: 1, satisfied: 1, hazards: 2, mitigated: 1, riskControls: 1, tests: 2, testsVerifying: 1,
        });
    });
});
