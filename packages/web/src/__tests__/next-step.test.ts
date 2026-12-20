import { describe, expect, it } from 'vitest';
import type { MemoModelDTO } from '@engine/browser';
import { choicesFor, nextStepPrompts, threadMembers, threadOf, threadRoots, threadSummary } from '../lib/next-step';

// A small system, built up one answer at a time the way a person would.
const kinds = [
    { name: 'MemoPart' }, { name: 'System', superType: 'MemoPart' },
    { name: 'OperationalParticipant' }, { name: 'User', superType: 'OperationalParticipant' },
    { name: 'UseCase' }, { name: 'OperationalUseCase', superType: 'UseCase' }, { name: 'ClinicalUseCase', superType: 'UseCase' },
    { name: 'Workflow' }, { name: 'OperationalWorkflow', superType: 'Workflow' },
    { name: 'OperativeScenario' }, { name: 'OperativeAction' },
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
        expect(ids(m)).toEqual(['performer:program', 'performer:confirm']);

        m = model([pump, nurse, bolus, delivery, nominal, program, confirm], [...linked,
            { type: 'succession', sourceId: 'program', targetId: 'confirm' },
            { type: 'performs', sourceId: 'nurse', targetId: 'program' },
            { type: 'performs', sourceId: 'pump', targetId: 'confirm' }]);
        expect(ids(m)).toEqual([]);
    });

    it('treats a scenario that names no kind as nominal, and an alternate one as not', () => {
        const linked: Edge[] = [{ type: 'participatesIn', sourceId: 'nurse', targetId: 'bolus' }, { type: 'realizesUseCase', sourceId: 'delivery', targetId: 'bolus' }];
        const unnamed = { ...nominal, attributes: {} };
        expect(ids(model([pump, nurse, bolus, delivery, unnamed], linked))).toEqual(['step:nominal']);
        const alternate = { ...nominal, attributes: { scenarioKind: 'ScenarioKind::alternate' } };
        expect(ids(model([pump, nurse, bolus, delivery, alternate], linked))).toEqual(['scenario:delivery']);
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
        expect(threadSummary(m, 'bolus')).toEqual({ useCaseId: 'bolus', workflowId: 'delivery', scenarioId: 'nominal', steps: 2, open: 3 });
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
