import { describe, expect, it } from 'vitest';
import type { MemoElement, MemoModelDTO } from '@engine/browser';
import { functionParts, systemWork, workCatalog } from '../lib/work-levels';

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
                { name: 'ProcedureOption', label: 'Procedure option', superType: 'MemoPart' },
                { name: 'ClinicalStrategy', label: 'Clinical strategy', superType: 'ProcedureOption' },
                { name: 'TherapyModality', label: 'Therapy modality', superType: 'ProcedureOption' },
                { name: 'OperativeScenario', label: 'Operative scenario', superType: 'MemoAction' },
                { name: 'ClinicalProcedureWorkflow', label: 'Clinical procedure', superType: 'ClinicalWorkflow' },
                { name: 'OperationalUseCase', label: 'Operational use case', superType: 'UseCase' },
                { name: 'OperationalWorkflow', label: 'Operational workflow', superType: 'Workflow' },
                { name: 'System', label: 'System', superType: 'MemoPart' },
                { name: 'User', label: 'User', superType: 'MemoPart' },
                { name: 'MemoFunction', label: 'Function', superType: 'MemoAction' },
                { name: 'SystemFunction', label: 'System function', superType: 'MemoFunction' },
                { name: 'FunctionalFlow', label: 'Functional flow', superType: 'MemoAction' },
                { name: 'OperativeAction', label: 'Operative action', superType: 'MemoAction' },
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

    it('resolves enabling capabilities via enablesUseCase and groups procedure options with conflict checks', () => {
        const model = modelWith([
            el('fam', 'ClinicalUseCase', 'Therapy family'),
            el('grpA', 'ClinicalUseCase', 'Indication group A'),
            el('grpB', 'ClinicalUseCase', 'Indication group B'),
            el('wfMain', 'ClinicalWorkflow', 'Shared therapy workflow'),
            el('capSafe', 'OperationalCapability', 'Safety monitoring'),
            el('optStrat', 'ClinicalStrategy', 'Guided approach'),
            el('optModA', 'TherapyModality', 'Modality A'),
            el('optModB', 'TherapyModality', 'Modality B'),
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
            { id: 'r6', type: 'usesProcedureOption', sourceId: 'wfMain', targetId: 'optStrat', sourceEnd: '', targetEnd: '', file: '' },
            { id: 'r7', type: 'usesProcedureOption', sourceId: 'wfMain', targetId: 'optModA', sourceEnd: '', targetEnd: '', file: '' },
            { id: 'r8', type: 'usesProcedureOption', sourceId: 'wfMain', targetId: 'optModB', sourceEnd: '', targetEnd: '', file: '' },
            { id: 'r9', type: 'excludesProcedureOption', sourceId: 'optModA', targetId: 'optModB', sourceEnd: '', targetEnd: '', file: '' },
            { id: 'r10', type: 'succession', sourceId: 'step1', targetId: 'step2', sourceEnd: '', targetEnd: '', file: '' },
            { id: 'r11', type: 'allocatedTo', sourceId: 'step1', targetId: 'clinician', sourceEnd: '', targetEnd: '', file: '' },
        ]);

        const catalog = workCatalog(model);
        expect(catalog.families.map(f => f.id)).toEqual(['fam']);
        expect(catalog.children('fam').map(c => c.id)).toEqual(['grpA', 'grpB']);
        expect(catalog.workflows.map(w => w.id)).toEqual(['wfMain']);
        expect(catalog.capabilitiesFor('fam').map(c => c.id)).toEqual(['capSafe']);
        expect(catalog.uses('wfMain').map(u => u.id)).toEqual(['grpA', 'grpB']);

        const groups = catalog.choices('wfMain');
        expect(groups.map(g => g.label)).toEqual(['Clinical strategy', 'Therapy modality']);
        expect(catalog.conflicts('wfMain').map(([a, b]) => [a.id, b.id])).toEqual([['optModA', 'optModB']]);

        const flow = catalog.path('sc1');
        expect(flow.ordered).toBe(true);
        expect(flow.steps.map(s => s.step.id)).toEqual(['step1', 'step2']);
        expect(flow.steps[0].actors.map(a => a.id)).toEqual(['clinician']);
    });

    it('shows a procedure composed from the steps of a shared workflow, in the order it performs them', () => {
        const catalog = workCatalog(modelWith([
            el('shared', 'ClinicalWorkflow', 'Shared workflow'),
            el('shared::main', 'OperativeScenario', 'Main path', { owner: 'shared' }),
            el('shared::main::a', 'OperativeAction', 'Prepare', { owner: 'shared::main' }),
            el('shared::main::b', 'OperativeAction', 'Treat', { owner: 'shared::main' }),
            el('procedure', 'ClinicalProcedureWorkflow', 'One procedure'),
            el('procedure::path', 'OperativeScenario', 'Its path', { owner: 'procedure' }),
        ], [edge('performs', 'procedure::path', 'shared::main::a'), edge('performs', 'procedure::path', 'shared::main::b'), edge('succession', 'shared::main::a', 'shared::main::b')]));
        expect(catalog.composedFrom('procedure').map(item => item.id)).toEqual(['shared']);
        expect(catalog.shared.map(item => item.id)).toEqual(['shared']);
        expect(catalog.composes('shared').map(item => item.id)).toEqual(['procedure']);
        expect(catalog.path('procedure::path')).toMatchObject({ ordered: true, steps: [{ title: 'Prepare' }, { title: 'Treat' }] });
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
