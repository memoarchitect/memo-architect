import { describe, expect, it } from 'vitest';
import type { MemoModelDTO, Violation } from '@engine/browser';
import { buildProgress, choicesFor, nextStepPrompts, riskThreadOf, stageOf, threadMembers, threadOf } from '../lib/next-step';

// A small infusion system, built up layer by layer the way a person would build it.
const kinds = [
    { name: 'MemoPart' }, { name: 'System', superType: 'MemoPart' }, { name: 'LogicalComponent', superType: 'MemoPart' },
    { name: 'OperationalParticipant' }, { name: 'User', superType: 'OperationalParticipant' }, { name: 'OperationalEntity', superType: 'OperationalParticipant' },
    { name: 'UseContext' }, { name: 'IntendedUse' },
    { name: 'UseCase' }, { name: 'OperationalUseCase', superType: 'UseCase' }, { name: 'ClinicalUseCase', superType: 'UseCase' },
    { name: 'Workflow' }, { name: 'OperationalWorkflow', superType: 'Workflow' }, { name: 'ClinicalWorkflow', superType: 'Workflow' },
    { name: 'Scenario' }, { name: 'OperativeScenario', superType: 'Scenario' }, { name: 'ClinicalScenario', superType: 'Scenario' }, { name: 'ScenarioStep' }, { name: 'OperativeAction', superType: 'ScenarioStep' }, { name: 'ClinicalStep', superType: 'ScenarioStep' },
    { name: 'MemoFunction' }, { name: 'SystemFunction', superType: 'MemoFunction' }, { name: 'FunctionalFlow' },
    { name: 'SoftwareElement', superType: 'MemoPart' }, { name: 'SoftwareSystem', superType: 'SoftwareElement' }, { name: 'PhysicalElement', superType: 'MemoPart' }, { name: 'PhysicalAssembly', superType: 'PhysicalElement' }, { name: 'HardwareSystem', superType: 'PhysicalAssembly' },
    { name: 'SoftwareDeploymentUnit' },
    { name: 'MemoRequirementElement' }, { name: 'Requirement', superType: 'MemoRequirementElement' },
    { name: 'RiskItem' }, { name: 'Hazard', superType: 'RiskItem' }, { name: 'RiskControlMeasure' },
    { name: 'MemoVerificationCase' }, { name: 'VerificationCase', superType: 'MemoVerificationCase' },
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
const ward: Element = { id: 'ward', name: 'Ward', kind: 'UseContext' };
const intended: Element = { id: 'intended', name: 'Deliver analgesia', kind: 'IntendedUse' };
const careTeam: Element = { id: 'team', name: 'Care team', kind: 'OperationalEntity' };
const analgesia: Element = { id: 'analgesia', name: 'Manage post-operative pain', kind: 'ClinicalUseCase', construct: 'use case' };
const pain: Element = { id: 'painWf', name: 'Pain management', kind: 'ClinicalWorkflow' };
const painPath: Element = { id: 'painPath', name: 'Nominal pain management', kind: 'ClinicalScenario', construct: 'action', owner: 'painWf' };
const assess: Element = { id: 'assess', name: 'Assess pain', kind: 'ClinicalStep', construct: 'action', owner: 'painPath' };
const bolus: Element = { id: 'bolus', name: 'Deliver bolus', kind: 'OperationalUseCase', construct: 'use case' };
const delivery: Element = { id: 'delivery', name: 'Bolus delivery', kind: 'OperationalWorkflow' };
const nominal: Element = { id: 'nominal', name: 'Nominal bolus', kind: 'OperativeScenario', construct: 'action', owner: 'delivery', attributes: { scenarioKind: 'nominal' } };
const program: Element = { id: 'program', name: 'Program dose', kind: 'OperativeAction', construct: 'action', owner: 'nominal' };
const infuse: Element = { id: 'infuse', name: 'Infuse dose', kind: 'OperativeAction', construct: 'action', owner: 'nominal' };
const root: Element = { id: 'rootFn', name: 'Pump function', kind: 'SystemFunction', construct: 'action' };
const pumpFn: Element = { id: 'pumpFn', name: 'Pump fluid', kind: 'SystemFunction', construct: 'action' };
const flow: Element = { id: 'flow', name: 'Bolus chain', kind: 'FunctionalFlow', construct: 'action' };

const context = [pump, nurse, ward, intended];
const clinical = [...context, careTeam, analgesia, pain, painPath, assess];
const clinicalLinks: Edge[] = [
    { type: 'participatesIn', sourceId: 'nurse', targetId: 'analgesia' }, { type: 'realizesUseCase', sourceId: 'painWf', targetId: 'analgesia' },
    { type: 'performs', sourceId: 'nurse', targetId: 'assess' },
];
const operational = [...clinical, bolus, delivery, nominal, program, infuse];
const operationalLinks: Edge[] = [...clinicalLinks,
    { type: 'realizes', sourceId: 'bolus', targetId: 'analgesia' }, { type: 'participatesIn', sourceId: 'nurse', targetId: 'bolus' },
    { type: 'realizesUseCase', sourceId: 'delivery', targetId: 'bolus' }, { type: 'succession', sourceId: 'program', targetId: 'infuse' },
    { type: 'performs', sourceId: 'nurse', targetId: 'program' }, { type: 'performs', sourceId: 'pump', targetId: 'infuse' },
];
const functionalLinks: Edge[] = [...operationalLinks, { type: 'functionalRoot', sourceId: 'pump', targetId: 'rootFn' }, { type: 'performs', sourceId: 'infuse', targetId: 'pumpFn' }];

const ids = (m: MemoModelDTO, skipped?: string[]) =>
    nextStepPrompts(m, { workspace: 'pump', skipped: skipped ? new Set(skipped) : undefined }).map(item => item.id);
const firstOf = (m: MemoModelDTO) => nextStepPrompts(m, { workspace: 'pump' })[0];

describe('next step builds a model top down', () => {
    it('asks nothing without a system', () => {
        expect(nextStepPrompts(model([pump]), { workspace: null })).toEqual([]);
        expect(nextStepPrompts(model([pump]), { workspace: 'gone' })).toEqual([]);
    });

    it('starts an empty system with its context: users, place of use, intended use', () => {
        const prompts = nextStepPrompts(model([pump]), { workspace: 'pump' });
        expect(prompts.slice(0, 3).map(item => item.id)).toEqual(['users:pump', 'use-context:pump', 'intended-use:pump']);
        expect(prompts[0].question).toBe('Who uses Pump? Name the first user group.');
        expect(prompts[0].action).toEqual({ operation: 'create-kind', kinds: ['User'] });
        expect(buildProgress(prompts)).toMatchObject({ index: 0, open: 3, layer: { key: 'context' } });
        // Every layer has its first question waiting, in build order.
        expect([...new Set(prompts.map(item => item.layer))]).toEqual(['context', 'clinical', 'operational', 'functional', 'logical', 'implementation']);
    });

    it('moves to clinical flows once the context is there: the care team, then its first clinical use case', () => {
        expect(firstOf(model(context)).id).toBe('clinical-subject:pump');
        expect(firstOf(model(context)).action).toEqual({ operation: 'context', level: 'clinical' });
        const goal = firstOf(model([...context, careTeam]));
        expect(goal.id).toBe('use-case:pump');
        expect(goal.layer).toBe('clinical');
        expect(goal.action).toEqual({ operation: 'use-case', level: 'clinical', subjectId: 'team' });
        expect(choicesFor(model([...context, careTeam]), goal, 'pump').map(element => element.id)).toEqual(['team']);
    });

    it('walks a clinical use case down to its performed steps before any operational work', () => {
        const m = model([...context, careTeam, analgesia]);
        expect(ids(m).slice(0, 2)).toEqual(['actor:analgesia', 'workflow:analgesia']);
        expect(nextStepPrompts(m, { workspace: 'pump' })[1].action).toEqual({ operation: 'workflow', level: 'clinical', useCaseId: 'analgesia' });
        const unperformed = model(clinical, clinicalLinks.filter(edge => edge.type !== 'performs'));
        expect(firstOf(unperformed).id).toBe('performer:painPath');
        expect(firstOf(unperformed).action).toEqual({ operation: 'performers', level: 'clinical', scenarioId: 'painPath', stepIds: ['assess'] });
        expect(firstOf(model(clinical, clinicalLinks)).id).toBe('use-case:pump');
        expect(firstOf(model(clinical, clinicalLinks)).layer).toBe('operational');
    });

    it('asks no workflow of a use case that others specialize: they carry it out', () => {
        const treat: Element = { id: 'treat', name: 'Treat pain', kind: 'ClinicalUseCase', construct: 'use case' };
        const m = model([...context, careTeam, treat, analgesia], [
            { type: 'participatesIn', sourceId: 'nurse', targetId: 'treat' }, { type: 'specialization', sourceId: 'analgesia', targetId: 'treat' },
        ]);
        expect(ids(m)).not.toContain('workflow:treat');
        expect(ids(m)).toContain('workflow:analgesia');
    });

    it('asks which clinical use case an operational one serves, then walks its chain', () => {
        const m = model([...clinical, bolus], clinicalLinks);
        expect(ids(m).slice(0, 3)).toEqual(['realizes-clinical:bolus', 'actor:bolus', 'workflow:bolus']);
        const realize = nextStepPrompts(m, { workspace: 'pump' })[0];
        expect(choicesFor(m, realize, 'pump').map(element => element.id)).toEqual(['analgesia']);
    });

    it('accepts an alarm workflow of alternate paths only, and asks no performer for a broken-down step', () => {
        const alternate = { ...nominal, attributes: { scenarioKind: 'ScenarioKind::alternate' } };
        const links = operationalLinks.filter(edge => !(edge.type === 'performs' && edge.targetId === 'program'));
        const call: Element = { id: 'call', name: 'checkLimits', kind: 'OperativeAction', construct: 'action', owner: 'program' };
        const m = model([...operational.filter(element => element.id !== 'nominal'), alternate, call], links);
        expect(ids(m).filter(id => id.startsWith('scenario:') || id.startsWith('performer:'))).toEqual([]);
    });

    it('builds the functional layer from the operational one: parent function, the function each system step calls, a flow', () => {
        const m = model(operational, operationalLinks);
        expect(firstOf(m).id).toBe('function-root:pump');
        expect(firstOf(m).answer).toBe('do');
        // With functions already there, the tree is arranged in the functional workbench.
        expect(firstOf(model([...operational, pumpFn], operationalLinks)).answer).toBe('open');
        const rooted = model([...operational, root, pumpFn], [...operationalLinks, { type: 'functionalRoot', sourceId: 'pump', targetId: 'rootFn' }]);
        expect(ids(rooted).slice(0, 2)).toEqual(['step-function:nominal', 'functional-flow:pump']);
        const calls = nextStepPrompts(rooted, { workspace: 'pump' })[0];
        expect(calls.action).toEqual({ operation: 'functions', level: 'operational', scenarioId: 'nominal', stepIds: ['infuse'] });
        expect(choicesFor(rooted, calls, 'pump').map(element => element.id)).toEqual(['rootFn', 'pumpFn']);
    });

    it('goes on to components, software and hardware, requirements, then deployment', () => {
        const functional = [...operational, root, pumpFn, flow];
        expect(ids(model(functional, functionalLinks))).toEqual(['components:pump', 'implementation:pump', 'requirements:pump']);
        const kindsOffered = (m: MemoModelDTO) => {
            const action = nextStepPrompts(m, { workspace: 'pump' }).find(item => item.check === 'implementation')!.action;
            return action.operation === 'create-kind' ? action.kinds : [];
        };
        const built = model(functional, functionalLinks);
        expect(kindsOffered(built)).toEqual(['SoftwareSystem', 'HardwareSystem']);
        const older = { ...built, registries: { ...built.registries!, kinds: built.registries!.kinds.filter(kind => kind.name !== 'HardwareSystem') } };
        expect(kindsOffered(older)).toEqual(['SoftwareSystem', 'PhysicalAssembly']);
        const software = model([...functional, { id: 'sw', name: 'Pump software', kind: 'SoftwareSystem' }], functionalLinks);
        expect(ids(software)).toEqual(['components:pump', 'requirements:pump', 'deployment:pump']);
    });

    it('counts context kept outside the system\'s workspace, as analysis models often keep it', () => {
        const m = model(context);
        (m.workspaceMembership!.membership as Record<string, string[]>).ward = [];
        expect(ids(m)).not.toContain('use-context:pump');
    });

    it('leaves out what the person skipped, and moves on to the next layer when a layer is all skipped', () => {
        expect(firstOf(model([pump])).layer).toBe('context');
        const next = nextStepPrompts(model([pump]), { workspace: 'pump', skipped: new Set(['users:pump', 'use-context:pump', 'intended-use:pump']) });
        expect(next[0].layer).toBe('clinical');
    });
});

describe('rule findings, asked in their own layer', () => {
    const hazard: Element = { id: 'air', name: 'Air embolism', kind: 'Hazard' };
    const control: Element = { id: 'detector', name: 'Air in line detector', kind: 'RiskControlMeasure' };
    const test: Element = { id: 'airTest', name: 'Air detection test', kind: 'VerificationCase' };
    const finding = (ruleId: string, elementId: string, severity: Violation['severity'] = 'warning', description = 'A rule.'): Violation =>
        ({ ruleId, elementId, severity, description, elementKind: '', elementName: '', layer: '' }) as Violation;
    const built = () => model([...operational, root, pumpFn, flow, hazard, control, test], [...functionalLinks, { type: 'mitigates', sourceId: 'detector', targetId: 'air' }]);
    const findings = [
        finding('CR-MED-032', 'airTest'), finding('CR-MED-003', 'detector', 'error'), finding('CR-MED-002', 'air', 'error'),
        finding('CR-MED-022', 'pumpFn'), finding('MC-001', 'pumpFn', 'info'), finding('CR-NEW-1', 'pumpFn', 'warning', 'pumpFn does a new thing. More detail.'),
    ];
    const architecture = ['CR-MED-022:pumpFn', 'CR-NEW-1:pumpFn', 'components:pump', 'implementation:pump', 'requirements:pump'];

    it('puts a finding in its layer: a function\'s allocation with the functional layer, the risk file last', () => {
        const prompts = nextStepPrompts(built(), { workspace: 'pump', findings });
        expect(prompts.map(item => `${item.layer} ${item.id}`)).toEqual([
            'functional CR-MED-022:pumpFn', 'functional CR-NEW-1:pumpFn',
            'logical components:pump', 'implementation implementation:pump', 'implementation requirements:pump',
            'assurance CR-MED-002:air', 'assurance CR-MED-003:detector', 'assurance CR-MED-032:airTest',
        ]);
        expect(prompts[1].question).toBe('Fix “Pump fluid”: pumpFn does a new thing.');
        expect(prompts.find(item => item.id === 'CR-MED-003:detector')?.threadId).toBe('air');
    });

    it('starts the risk file with the hazard or case a person is working on', () => {
        const skipped = new Set(architecture);
        expect(nextStepPrompts(built(), { workspace: 'pump', findings, skipped }).map(item => item.id)).toEqual(['CR-MED-002:air', 'CR-MED-003:detector', 'CR-MED-032:airTest']);
        expect(nextStepPrompts(built(), { workspace: 'pump', findings, skipped, focusId: 'airTest' })[0].id).toBe('CR-MED-032:airTest');
        expect(riskThreadOf(built(), 'detector')).toBe('air');
        expect(threadOf(built(), 'pump', 'program')).toBe('bolus');
        expect([...threadMembers(built(), 'bolus')]).toEqual(['bolus', 'delivery', 'nominal', 'program', 'infuse']);
    });

    it('places a kind by the method\'s rows when it has them', () => {
        expect(stageOf(built(), 'pumpFn')).toBe('functional');
        expect(stageOf(built(), 'pumpFn', [{ stages: ['logical'], elementKinds: ['SystemFunction'] }])).toBe('logical');
    });
});
