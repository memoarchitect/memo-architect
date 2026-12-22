import { describe, expect, it } from 'vitest';
import type { MemoElement, MemoModelDTO } from '@engine/browser';
import { stepLinks, summarizeUseCases } from '../lib/operational-steps';
import { actionDiagramSubject, actionMembers } from '../lib/operational-presentation';
import { scenarioSteps } from '../lib/scenario-steps';
import { functionParts, stepOpenings, systemWork, workCatalog } from '../lib/work-levels';

function el(id: string, kind: string, name: string, extra: Partial<MemoElement> = {}): MemoElement {
    return {
        id,
        kind,
        name,
        construct: kind.includes('Action') || kind.includes('Scenario') ? 'action' : kind.includes('UseCase') ? 'useCase' : 'part',
        attributes: {},
        ...extra,
    } as MemoElement;
}

function modelWith(elements: MemoElement[], relationships: MemoModelDTO['relationships']): MemoModelDTO {
    return {
        elements: Object.fromEntries(elements.map(item => [item.id, item])),
        relationships,
        registries: {
            kinds: [
                { name: 'ClinicalUseCase', label: 'Clinical use case', superType: 'UseCase' },
                { name: 'ClinicalWorkflow', label: 'Clinical workflow', superType: 'Workflow' },
                { name: 'OperationalCapability', label: 'Operational capability', superType: 'MemoPart' },
                { name: 'OperativeScenario', label: 'Operative scenario', superType: 'MemoAction' },
                { name: 'Treatment', label: 'Treatment', superType: 'MemoPart', items: [{ name: 'reason', isReference: true, type: 'Reason' }, { name: 'how', isReference: true, type: 'ClinicalWorkflow' }], parts: [{ name: 'results', type: 'Result' }, { name: 'difficulties', type: 'Difficulty' }] },
                { name: 'Reason', label: 'Reason', superType: 'MemoPart' }, { name: 'Result', label: 'Result', superType: 'MemoPart' }, { name: 'Difficulty', label: 'Difficulty', superType: 'MemoPart' },
                { name: 'OperationalUseCase', label: 'Operational use case', superType: 'UseCase' },
                { name: 'OperationalWorkflow', label: 'Operational workflow', superType: 'Workflow' },
                { name: 'System', label: 'System', superType: 'MemoPart' },
                { name: 'User', label: 'User', superType: 'MemoPart' },
                { name: 'MemoFunction', label: 'Function', superType: 'MemoAction' },
                { name: 'SystemFunction', label: 'System function', superType: 'MemoFunction' },
                { name: 'FunctionalFlow', label: 'Functional flow', superType: 'MemoAction' },
                { name: 'OperativeAction', label: 'Operative action', superType: 'MemoAction' },
            ],
            relationships: [
                { name: 'treats', label: 'Treats', sourceEnd: { name: 'a', type: 'Treatment' }, targetEnd: { name: 'b', type: 'Reason' } },
                { name: 'hasWorkflow', label: 'Has workflow', sourceEnd: { name: 'a', type: 'Treatment' }, targetEnd: { name: 'b', type: 'ClinicalWorkflow' } },
                { name: 'checks', label: 'Checks', sourceEnd: { name: 'a', type: 'OperativeAction' }, targetEnd: { name: 'b', type: 'Result' } },
            ],
        },
    } as unknown as MemoModelDTO;
}

let next = 0;
const edge = (type: string, sourceId: string, targetId: string) => ({ id: `edge${next++}`, type, sourceId, targetId, sourceEnd: '', targetEnd: '', file: '' });

describe('workCatalog', () => {
    it('lists work without a use case, and leaves out a suite of test runs', () => {
        const verified = { attributes: { verificationEnvironment: 'Simulator' } };
        const catalog = workCatalog(modelWith([
            el('clean', 'OperationalWorkflow', 'Clean the device'),
            el('suite', 'OperationalWorkflow', 'Functional suite'),
            el('run', 'OperationalWorkflow', 'One test', { owner: 'suite' }),
            el('case', 'OperativeScenario', 'Test case', { owner: 'run', ...verified }),
        ], []), 'operational');
        expect(catalog.unlinked.map(item => item.id)).toEqual(['clean']);
    });

    it('resolves enabling capabilities via enablesUseCase', () => {
        const model = modelWith([
            el('fam', 'ClinicalUseCase', 'Therapy family'),
            el('grpA', 'ClinicalUseCase', 'Indication group A'),
            el('grpB', 'ClinicalUseCase', 'Indication group B'),
            el('wfMain', 'ClinicalWorkflow', 'Shared therapy workflow'),
            el('capSafe', 'OperationalCapability', 'Safety monitoring'),
            el('sc1', 'OperativeScenario', 'Nominal path', { owner: 'wfMain' }),
            el('step1', 'OperativeAction', 'Prepare patient', { owner: 'sc1' }),
            el('step2', 'OperativeAction', 'Deliver therapy', { owner: 'sc1' }),
            el('clinician', 'User', 'Lead clinician'),
        ], [
            { id: 'r1', type: 'includesStep', sourceId: 'fam', targetId: 'grpA', sourceEnd: '', targetEnd: '', file: '' },
            { id: 'r2', type: 'includesStep', sourceId: 'fam', targetId: 'grpB', sourceEnd: '', targetEnd: '', file: '' },
            { id: 'r3', type: 'realizesUseCase', sourceId: 'wfMain', targetId: 'grpA', sourceEnd: '', targetEnd: '', file: '' },
            { id: 'r4', type: 'realizesUseCase', sourceId: 'wfMain', targetId: 'grpB', sourceEnd: '', targetEnd: '', file: '' },
            { id: 'r5', type: 'enablesUseCase', sourceId: 'capSafe', targetId: 'fam', sourceEnd: '', targetEnd: '', file: '' },
            { id: 'r10', type: 'succession', sourceId: 'step1', targetId: 'step2', sourceEnd: '', targetEnd: '', file: '' },
            { id: 'r11', type: 'allocatedTo', sourceId: 'step1', targetId: 'clinician', sourceEnd: '', targetEnd: '', file: '' },
        ]);

        const catalog = workCatalog(model);
        expect(catalog.families.map(f => f.id)).toEqual(['fam']);
        expect(catalog.children('fam').map(c => c.id)).toEqual(['grpA', 'grpB']);
        expect(catalog.workflows.map(w => w.id)).toEqual(['wfMain']);
        expect(catalog.capabilitiesFor('fam').map(c => c.id)).toEqual(['capSafe']);
        expect(catalog.uses('wfMain').map(u => u.id)).toEqual(['grpA', 'grpB']);

        const flow = catalog.path('sc1');
        expect(flow.ordered).toBe(true);
        expect(flow.steps.map(s => s.step.id)).toEqual(['step1', 'step2']);
        expect(flow.steps[0].actors.map(a => a.id)).toEqual(['clinician']);
    });

    // A treatment's own workflow performs two shared steps, one technique and one alternative inside the second.
    const composed = modelWith([
        el('shared', 'ClinicalWorkflow', 'Shared workflow'), el('shared::main', 'OperativeScenario', 'Main path', { owner: 'shared' }),
        el('shared::main::a', 'OperativeAction', 'Prepare', { owner: 'shared::main' }), el('shared::main::b', 'OperativeAction', 'Treat', { owner: 'shared::main' }),
        el('shared::main::b::t', 'OperativeAction', 'Technique', { owner: 'shared::main::b' }), el('shared::main::b::e', 'OperativeAction', 'Energy', { owner: 'shared::main::b' }),
        el('shared::main::b::e::x', 'OperativeAction', 'Heat', { owner: 'shared::main::b::e' }), el('shared::main::b::e::y', 'OperativeAction', 'Cold', { owner: 'shared::main::b::e' }),
        el('shared::main::c', 'OperativeAction', 'Check', { owner: 'shared::main' }), el('shared::main::d', 'DecisionNode', 'd', { owner: 'shared::main', construct: 'action' }),
        el('shared::main::z', 'OperativeAction', 'Close', { owner: 'shared::main' }),
        el('own', 'ClinicalWorkflow', 'Its workflow'), el('own::path', 'OperativeScenario', 'Its path', { owner: 'own' }), el('own::path::extra', 'OperativeAction', 'Extra', { owner: 'own::path' }),
        el('treatment', 'Treatment', 'One treatment'), el('treatment::done', 'Result', 'Healed', { owner: 'treatment' }), el('reason', 'Reason', 'A reason'),
        el('other', 'Treatment', 'Another'), el('other::done', 'Result', 'Closed', { owner: 'other' }),
        el('sys', 'OperationalWorkflow', 'With the system'), el('sys::p', 'OperativeScenario', 'P', { owner: 'sys' }),
        el('sys::p::2', 'OperativeAction', 'Second', { owner: 'sys::p' }), el('sys::p::1', 'OperativeAction', 'First', { owner: 'sys::p' }),
    ], [
        ...['a', 'b', 'b::t', 'b::e::x', 'c', 'z'].map(step => edge('performs', 'own::path', `shared::main::${step}`)),
        edge('succession', 'shared::main::a', 'shared::main::b'), edge('succession', 'shared::main::b', 'shared::main::c'), edge('succession', 'shared::main::c', 'shared::main::d'),
        { ...edge('succession', 'shared::main::d', 'shared::main::z'), sourceEnd: '[healed]' }, { ...edge('succession', 'shared::main::d', 'shared::main::b'), sourceEnd: '[not healed]' },
        edge('succession', 'shared::main::a', 'own::path::extra'), edge('succession', 'own::path::extra', 'shared::main::b'),
        edge('variant', 'shared::main::b::e', 'shared::main::b::e::x'), edge('variant', 'shared::main::b::e', 'shared::main::b::e::y'),
        edge('treats', 'treatment', 'reason'), edge('hasWorkflow', 'treatment', 'own'), edge('checks', 'shared::main::c', 'treatment::done'), edge('checks', 'shared::main::c', 'other::done'),
        edge('realizes', 'sys', 'own'), edge('realizes', 'sys::p::1', 'shared::main::b'), edge('realizes', 'sys::p::2', 'shared::main::b'), edge('succession', 'sys::p::1', 'sys::p::2'),
    ]);

    it('runs shared and own steps in order, with what was chosen inside a step and where the work goes back to', () => {
        const catalog = workCatalog(composed);
        expect(catalog.composedFrom('own').map(item => item.id)).toEqual(['shared']);
        expect(catalog.shared.map(item => item.id)).toEqual(['shared']);
        expect(catalog.composes('shared').map(item => item.id)).toEqual(['own']);
        const path = catalog.path('own::path');
        expect(path.ordered).toBe(true);
        expect(path.steps.map(item => item.title)).toEqual(['Prepare', 'Extra', 'Treat', 'Check', 'Close']);
        expect(path.steps[2].chosen.map(item => item.name)).toEqual(['Technique', 'Heat']);
        expect(path.steps[3].back.map(item => [item.to.name, item.when])).toEqual([['Treat', 'not healed']]);
    });

    it('draws the shared steps of a path and the decisions between them, next to its own', () => {
        expect(actionMembers(composed, 'own::path').sort()).toEqual(['own::path', 'own::path::extra', 'shared::main::a', 'shared::main::b', 'shared::main::c', 'shared::main::d', 'shared::main::z']);
        expect(actionDiagramSubject(composed, 'own::path')).toBeNull();
        expect(actionDiagramSubject(composed, 'sys::p')).toBe('sys::p');
    });

    it('counts the shared steps of a path in the editor, and says which they are', () => {
        const [summary] = summarizeUseCases(composed, new Map([['case', ['own']], ['own', ['own::path']]]), [el('case', 'ClinicalUseCase', 'Treat')]);
        expect(summary.steps).toBe(5);
        expect(scenarioSteps(composed, 'own::path').shared.map(item => item.name)).toEqual(['Prepare', 'Treat', 'Check', 'Close']);
    });

    it('reads what has a workflow, and its sections, from the kinds the ontology declares', () => {
        const { subjects } = workCatalog(composed);
        expect(subjects.subjects.map(item => item.id)).toEqual(['treatment', 'other']);
        expect(subjects.subjectsOf('own').map(item => item.id)).toEqual(['treatment']);
        expect(subjects.features(composed.elements.treatment).map(item => [item.title, item.values.map(value => value.name)])).toEqual([
            ['Reason', ['A reason']], ['How', ['Its workflow']], ['Results', ['Healed']], ['Difficulties', []]]);
        expect(stepLinks(composed).related('shared::main::c')).toMatchObject([{ title: 'Checks', items: [{ name: 'Healed' }, { name: 'Closed' }] }]);
    });

    it('opens a step into the operational steps that refine it, only for the workflow they serve', () => {
        const opens = stepOpenings(composed, workCatalog(composed), workCatalog(composed, 'operational'));
        expect(opens('shared::main::b', 'own').map(item => [item.workflow.id, item.steps.map(step => step.name)])).toEqual([['sys', ['First', 'Second']]]);
        expect(opens('shared::main::b', 'shared')).toEqual([]);
        expect(opens('shared::main::a', 'own')).toEqual([]);
    });
});

describe('systemWork', () => {
    const model = modelWith([
        el('case', 'OperationalUseCase', 'Use the system'),
        el('work', 'OperationalWorkflow', 'Work with the system'),
        el('work::path', 'OperativeScenario', 'Main path', { owner: 'work' }),
        el('work::path::ask', 'OperativeAction', 'Ask for a reading', { owner: 'work::path' }),
        el('work::path::read', 'OperativeAction', 'Take a reading', { owner: 'work::path' }),
        el('work::path::show', 'OperativeAction', 'Show it', { owner: 'work::path' }),
        el('system', 'System', 'The system'), el('person', 'User', 'A person'),
        el('flow', 'FunctionalFlow', 'Read', { construct: 'action' }), el('flow::sense', 'ActionUsage', 'Sense', { construct: 'action', owner: 'flow' }),
        el('idle', 'FunctionalFlow', 'Nobody calls this', { construct: 'action' }),
        el('sense', 'SystemFunction', 'Sense a value', { construct: 'action' }), el('sense::filter', 'SystemFunction', 'Filter it', { construct: 'action', owner: 'sense' }),
    ], [
        edge('realizesUseCase', 'work', 'case'), edge('succession', 'work::path::ask', 'work::path::read'), edge('succession', 'work::path::read', 'work::path::show'),
        edge('allocatedTo', 'work::path::ask', 'person'), edge('allocatedTo', 'work::path::read', 'system'), edge('allocatedTo', 'work::path::show', 'system'),
        edge('performs', 'work::path::read', 'flow::sense'), edge('performs', 'flow::sense', 'sense'),
    ]);

    it('lists the steps the system performs with the function that answers each, and leaves the people out', () => {
        const [found] = systemWork(model).useCases;
        expect(found.steps.map(item => [item.title, item.systems.map(system => system.id), item.functions.map(fn => fn.id)])).toEqual([
            ['Take a reading', ['system'], ['sense']], ['Show it', ['system'], []],
        ]);
        expect(found.flows.map(flow => flow.id)).toEqual(['flow']);
    });

    it('names the flows no operational step calls', () => {
        expect(systemWork(model).uncalled.map(flow => flow.id)).toEqual(['idle']);
    });

    it('breaks a function down into its parts', () => {
        const tree = functionParts(model);
        expect(tree.parts('sense').map(fn => fn.id)).toEqual(['sense::filter']);
        expect(tree.parent('sense::filter')?.id).toBe('sense');
    });
});
