import { describe, expect, it } from 'vitest';
import type { MemoModelDTO } from '@engine/browser';
import type { Violation } from '@engine/browser';
import { choicesFor, nextStepPrompts, riskThreadOf, stageOf, threadMembers, threadOf, threadRoots, threadSummary } from '../lib/next-step';

// A small system, built up one answer at a time the way a person would.
const kinds = [
    { name: 'MemoPart' }, { name: 'System', superType: 'MemoPart' },
    { name: 'OperationalParticipant' }, { name: 'User', superType: 'OperationalParticipant' },
    { name: 'UseCase' }, { name: 'OperationalUseCase', superType: 'UseCase' }, { name: 'ClinicalUseCase', superType: 'UseCase' },
    { name: 'Workflow' }, { name: 'OperationalWorkflow', superType: 'Workflow' },
    { name: 'OperativeScenario' }, { name: 'OperativeAction' },
    { name: 'RiskItem' }, { name: 'Hazard', superType: 'RiskItem' }, { name: 'CyberHazard', superType: 'Hazard' },
    { name: 'RiskControlMeasure' }, { name: 'MemoRequirementElement' }, { name: 'Requirement', superType: 'MemoRequirementElement' },
    { name: 'MemoFunction' }, { name: 'SystemFunction', superType: 'MemoFunction' }, { name: 'MemoVerificationCase' }, { name: 'VerificationCase', superType: 'MemoVerificationCase' },
];

type Element = { id: string; name: string; kind: string; construct?: string; owner?: string; attributes?: Record<string, string>; isDefinition?: boolean };
type Edge = { type: string; sourceId: string; targetId: string };

function model(elements: Element[], relationships: Edge[] = []): MemoModelDTO {
    return {
        elements: Object.fromEntries(elements.map(element => [element.id, { construct: 'part', attributes: {}, ...element }])),
        relationships: relationships.map((edge, index) => ({ id: `r${index}`, ...edge })),
        registries: { kinds, relationships: [] },
        workspaceMembership: {
            workspaces: [{ root: 'pump', scope: 'system', name: 'Pump' }],
            membership: Object.fromEntries(elements.map(element => [element.id, ['pump']])),
            unassigned: [],
        },
    } as unknown as MemoModelDTO;
}

const pump: Element = { id: 'pump', name: 'Pump', kind: 'System' };
const nurse: Element = { id: 'nurse', name: 'Nurse', kind: 'User' };
const bolus: Element = { id: 'bolus', name: 'Deliver bolus', kind: 'OperationalUseCase', construct: 'use case' };
const refill: Element = { id: 'refill', name: 'Refill reservoir', kind: 'OperationalUseCase', construct: 'use case' };
const delivery: Element = { id: 'delivery', name: 'Bolus delivery', kind: 'OperationalWorkflow', construct: 'part' };
const nominal: Element = { id: 'nominal', name: 'Nominal bolus', kind: 'OperativeScenario', construct: 'action', owner: 'delivery', attributes: { scenarioKind: 'nominal' } };
const program: Element = { id: 'program', name: 'Program dose', kind: 'OperativeAction', construct: 'action', owner: 'nominal' };
const confirm: Element = { id: 'confirm', name: 'Confirm dose', kind: 'OperativeAction', construct: 'action', owner: 'nominal' };

const ids = (m: MemoModelDTO, focusId?: string, skipped?: string[]) =>
    nextStepPrompts(m, { workspace: 'pump', focusId, skipped: skipped ? new Set(skipped) : undefined }).map(item => item.id);

describe('next step prompts', () => {
    it('asks nothing without a system', () => {
        expect(nextStepPrompts(model([pump]), { workspace: null })).toEqual([]);
        expect(nextStepPrompts(model([pump]), { workspace: 'gone' })).toEqual([]);
    });

    it('asks for the first goal of a system with no use case', () => {
        const [first, ...rest] = nextStepPrompts(model([pump, nurse]), { workspace: 'pump' });
        expect(rest).toEqual([]);
        expect(first.id).toBe('use-case:pump');
        expect(first.question).toBe('What is Pump used for? State the first goal.');
        expect(first.answer).toBe('create');
        expect(first.action).toEqual({ operation: 'use-case', subjectId: 'pump' });
    });

    it('walks one use case down its chain in the method order', () => {
        let m = model([pump, nurse, bolus]);
        expect(ids(m)).toEqual(['actor:bolus', 'workflow:bolus']);

        m = model([pump, nurse, bolus], [{ type: 'participatesIn', sourceId: 'nurse', targetId: 'bolus' }]);
        expect(ids(m)).toEqual(['workflow:bolus']);

        const linked: Edge[] = [{ type: 'participatesIn', sourceId: 'nurse', targetId: 'bolus' }, { type: 'realizesUseCase', sourceId: 'delivery', targetId: 'bolus' }];
        m = model([pump, nurse, bolus, delivery], linked);
        expect(ids(m)).toEqual(['scenario:delivery']);
        expect(nextStepPrompts(m, { workspace: 'pump' })[0].action).toEqual({ operation: 'scenario', workflowId: 'delivery', scenarioKind: 'nominal' });

        m = model([pump, nurse, bolus, delivery, nominal], linked);
        expect(ids(m)).toEqual(['step:nominal']);

        m = model([pump, nurse, bolus, delivery, nominal, program, confirm], [...linked, { type: 'succession', sourceId: 'program', targetId: 'confirm' }]);
        // One question for the path, listing the steps nobody performs.
        expect(ids(m)).toEqual(['performer:nominal']);
        expect(nextStepPrompts(m, { workspace: 'pump' })[0].action).toEqual({ operation: 'performers', scenarioId: 'nominal', stepIds: ['program', 'confirm'] });
        expect(nextStepPrompts(m, { workspace: 'pump' })[0].question).toBe('Who performs the steps of “Nominal bolus”? Pick the user or the system for each.');

        m = model([pump, nurse, bolus, delivery, nominal, program, confirm], [...linked,
            { type: 'succession', sourceId: 'program', targetId: 'confirm' },
            { type: 'performs', sourceId: 'nurse', targetId: 'program' },
            { type: 'performs', sourceId: 'pump', targetId: 'confirm' }]);
        expect(ids(m)).toEqual([]);
    });

    it('accepts a workflow of alternate paths only, as an alarm workflow is, and asks for the steps of any path', () => {
        const linked: Edge[] = [{ type: 'participatesIn', sourceId: 'nurse', targetId: 'bolus' }, { type: 'realizesUseCase', sourceId: 'delivery', targetId: 'bolus' }];
        const unnamed = { ...nominal, attributes: {} };
        expect(ids(model([pump, nurse, bolus, delivery, unnamed], linked))).toEqual(['step:nominal']);
        const alternate = { ...nominal, attributes: { scenarioKind: 'ScenarioKind::alternate' } };
        expect(ids(model([pump, nurse, bolus, delivery, alternate], linked))).toEqual(['step:nominal']);
        expect(ids(model([pump, nurse, bolus, delivery], linked))).toEqual(['scenario:delivery']);
    });

    it('asks no performer for a step broken down into sub-steps', () => {
        const linked: Edge[] = [{ type: 'participatesIn', sourceId: 'nurse', targetId: 'bolus' }, { type: 'realizesUseCase', sourceId: 'delivery', targetId: 'bolus' }];
        const call: Element = { id: 'call', name: 'deliverWithinLimits', kind: 'ActionUsage', construct: 'action', owner: 'program' };
        expect(ids(model([pump, nurse, bolus, delivery, nominal, program, call], linked))).toEqual([]);
    });

    it('finishes the focused thread before the others', () => {
        const m = model([pump, nurse, bolus, refill, delivery], [{ type: 'realizesUseCase', sourceId: 'delivery', targetId: 'bolus' }]);
        expect(ids(m)).toEqual(['actor:bolus', 'scenario:delivery', 'actor:refill', 'workflow:refill']);
        expect(ids(m, 'refill')).toEqual(['actor:refill', 'workflow:refill', 'actor:bolus', 'scenario:delivery']);
        // A workflow is on its use case's thread.
        expect(threadOf(m, threadRoots(m, 'pump', 'operational'), 'delivery')).toBe('bolus');
        expect(ids(m, 'delivery')[0]).toBe('actor:bolus');
    });

    it('leaves out what the person skipped', () => {
        const m = model([pump, nurse, bolus]);
        expect(ids(m, undefined, ['actor:bolus'])).toEqual(['workflow:bolus']);
        expect(ids(model([pump]), undefined, ['use-case:pump'])).toEqual([]);
    });

    it('summarizes a thread for the strip', () => {
        const linked: Edge[] = [{ type: 'realizesUseCase', sourceId: 'delivery', targetId: 'bolus' }, { type: 'succession', sourceId: 'program', targetId: 'confirm' }];
        const m = model([pump, nurse, bolus, delivery, nominal, program, confirm], linked);
        expect(threadSummary(m, 'bolus')).toEqual({ useCaseId: 'bolus', workflowId: 'delivery', scenarioId: 'nominal', steps: 2, open: 2 });
        expect([...threadMembers(m, 'bolus')]).toEqual(['bolus', 'delivery', 'nominal', 'program', 'confirm']);
    });

    it('offers participants as actors and people or the system as performers', () => {
        const m = model([pump, nurse, bolus, { id: 'userDef', name: 'UserDef', kind: 'User', isDefinition: true }]);
        const [actor] = nextStepPrompts(m, { workspace: 'pump' });
        expect(choicesFor(m, actor, 'pump').map(element => element.id)).toEqual(['nurse']);
        const performer = { ...actor, check: 'performer' as const };
        expect(choicesFor(m, performer, 'pump').map(element => element.id)).toEqual(['pump', 'nurse']);
    });
});

// The risk file of a device: hazards, controls and verification, as the rule findings report them.
describe('next step prompts from rule findings', () => {
    const hazard: Element = { id: 'air', name: 'Air embolism', kind: 'Hazard' };
    const cyber: Element = { id: 'tamper', name: 'Unsafe configuration', kind: 'CyberHazard' };
    const control: Element = { id: 'detector', name: 'Air in line detector', kind: 'RiskControlMeasure' };
    const requirement: Element = { id: 'req', name: 'Detect air', kind: 'Requirement', construct: 'requirement' };
    const fn: Element = { id: 'pumpFn', name: 'Pump fluid', kind: 'SystemFunction', construct: 'action' };
    const test: Element = { id: 'airTest', name: 'Air detection test', kind: 'VerificationCase' };
    const other: Element = { id: 'otherFn', name: 'Other system function', kind: 'SystemFunction', construct: 'action' };
    const finding = (ruleId: string, elementId: string, severity: Violation['severity'] = 'warning', description = 'A rule.'): Violation =>
        ({ ruleId, elementId, severity, description, elementKind: '', elementName: '', layer: '' }) as Violation;
    const risky = () => {
        const m = model([pump, nurse, bolus, hazard, cyber, control, requirement, fn, test, other],
            [{ type: 'participatesIn', sourceId: 'nurse', targetId: 'bolus' }, { type: 'realizesUseCase', sourceId: 'gone', targetId: 'bolus' },
                { type: 'mitigates', sourceId: 'detector', targetId: 'air' }]);
        // The other system's function is that system's work, not this one's.
        (m.workspaceMembership!.membership as Record<string, string[]>).otherFn = ['elsewhere'];
        return m;
    };
    const findings = [
        finding('CR-MED-022', 'pumpFn'),
        finding('CR-MED-032', 'airTest'),
        finding('CR-MED-003', 'detector', 'error'),
        finding('CR-MED-001', 'tamper', 'error'),
        finding('CR-MED-002', 'tamper', 'error'),
        finding('CR-MED-005', 'tamper'),
        finding('XL-002', 'req'),
        finding('MC-001', 'req', 'info'),
        finding('CR-MED-022', 'otherFn'),
        finding('CR-NEW-1', 'pumpFn', 'warning', 'pumpFn does a new thing. More detail here.'),
    ];

    it('works the risk file hazard by hazard in ISO 14971 order, then requirements, functions and verification', () => {
        const prompts = nextStepPrompts(risky(), { workspace: 'pump', findings });
        expect(prompts.map(item => item.id)).toEqual([
            'workflow:bolus',
            'CR-MED-003:detector',
            'CR-MED-002:tamper', 'CR-MED-005:tamper', 'CR-MED-001:tamper',
            'XL-002:req',
            'CR-MED-022:pumpFn', 'CR-NEW-1:pumpFn',
            'CR-MED-032:airTest',
        ]);
        expect(prompts[1].threadId).toBe('air');
        expect(prompts[1].question).toBe('How will you show the control “Air in line detector” works? Link the verification case.');
        expect(prompts[1].action).toEqual({ operation: 'fix', finding: findings[2] });
    });

    it('asks a rule it has no words for in the rule\'s own first sentence', () => {
        const prompts = nextStepPrompts(risky(), { workspace: 'pump', findings });
        expect(prompts.find(item => item.id === 'CR-NEW-1:pumpFn')?.question).toBe('Fix “Pump fluid”: pumpFn does a new thing.');
        expect(prompts.find(item => item.id === 'CR-NEW-1:pumpFn')?.why).toBe('pumpFn does a new thing. More detail here.');
    });

    it('starts with the hazard a person is working on', () => {
        const prompts = nextStepPrompts(risky(), { workspace: 'pump', findings, focusId: 'detector' });
        expect(prompts.slice(0, 2).map(item => item.id)).toEqual(['CR-MED-003:detector', 'workflow:bolus']);
        expect(riskThreadOf(risky(), 'detector')).toBe('air');
        expect(riskThreadOf(risky(), 'req')).toBeUndefined();
    });

    it('places a kind by the method\'s rows when it has them', () => {
        expect(stageOf(risky(), 'pumpFn')).toBe('functional');
        expect(stageOf(risky(), 'pumpFn', [{ stages: ['logical'], elementKinds: ['SystemFunction'] }])).toBe('logical');
    });
});
