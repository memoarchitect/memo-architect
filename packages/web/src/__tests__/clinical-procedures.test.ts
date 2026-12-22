import { describe, expect, it } from 'vitest';
import type { MemoElement, MemoModelDTO } from '@engine/browser';
import { clinicalProcedures } from '../lib/clinical-procedures';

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
                { name: 'OperativeAction', label: 'Operative action', superType: 'MemoAction' },
            ],
        },
    } as unknown as MemoModelDTO;
}

describe('clinicalProcedures', () => {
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

        const catalog = clinicalProcedures(model);
        expect(catalog.families.map(f => f.id)).toEqual(['fam']);
        expect(catalog.children('fam').map(c => c.id)).toEqual(['grpA', 'grpB']);
        expect(catalog.workflows.map(w => w.id)).toEqual(['wfMain']);
        expect(catalog.capabilities.map(c => c.id)).toEqual(['capSafe']);
        expect(catalog.capabilitiesFor('fam').map(c => c.id)).toEqual(['capSafe']);
        expect(catalog.uses('wfMain').map(u => u.id)).toEqual(['grpA', 'grpB']);

        const groups = catalog.optionGroups('wfMain');
        expect(groups.map(g => g.label)).toEqual(['Clinical strategy', 'Therapy modality']);
        expect(catalog.conflicts('wfMain').map(([a, b]) => [a.id, b.id])).toEqual([['optModA', 'optModB']]);

        const flow = catalog.path('sc1');
        expect(flow.ordered).toBe(true);
        expect(flow.steps.map(s => s.step.id)).toEqual(['step1', 'step2']);
        expect(flow.steps[0].actors.map(a => a.id)).toEqual(['clinician']);
    });
});
