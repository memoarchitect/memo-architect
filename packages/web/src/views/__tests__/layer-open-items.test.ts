import { describe, expect, it } from 'vitest';
import type { MemoModelDTO, Violation } from '@memoarchitect/tools/browser';
import { createAndLinkFor } from '../LayerOpenItems';

// Phase 13: an open item whose rule asks for a relation offers to create what its other end accepts, and link it.
// Which kinds and which way come from the registry.

const model = {
    elements: { 'p::strike': { id: 'p::strike', name: 'Strike', kind: 'Hazard', construct: 'item', layer: 'risk', file: 'm.sysml', attributes: {} }, 'p::stop': { id: 'p::stop', name: 'Safe stop', kind: 'RiskControlMeasure', construct: 'part', layer: 'risk', file: 'm.sysml', attributes: {} },
        'p::stopReq': { id: 'p::stopReq', name: 'Stop on collision', kind: 'Requirement', construct: 'requirement', layer: 'requirements', file: 'm.sysml', attributes: {} } },
    relationships: [],
    registries: {
        kinds: [
            { name: 'MemoPart', label: 'Part', layer: 'core', construct: 'part def', isAbstract: true },
            { name: 'RiskControlMeasure', label: 'Risk control measure', layer: 'risk', construct: 'part def', superType: 'MemoPart' },
            { name: 'MemoVerificationCase', label: 'Verification case', layer: 'vv', construct: 'verification def', isAbstract: true },
            { name: 'VerificationCase', label: 'Verification case', layer: 'vv', construct: 'verification def', superType: 'MemoVerificationCase' },
            { name: 'MemoRequirementElement', label: 'Requirement element', layer: 'core', construct: 'requirement def', isAbstract: true },
            { name: 'Requirement', label: 'Requirement', layer: 'requirements', construct: 'requirement def', superType: 'MemoRequirementElement' },
            { name: 'MemoItem', label: 'Item', layer: 'core', construct: 'item def', isAbstract: true },
            { name: 'RiskItem', label: 'Risk item', layer: 'risk', construct: 'item def', superType: 'MemoItem', isAbstract: true },
            { name: 'Hazard', label: 'Hazard', layer: 'risk', construct: 'item def', superType: 'RiskItem' },
            { name: 'Harm', label: 'Harm', layer: 'risk', construct: 'item def', superType: 'RiskItem' },
        ],
        relationships: [
            { name: 'verifiedBy', sysmlName: 'VerifiedBy', label: 'Verified by', layer: 'core', nativeKeyword: 'verify',
                sourceEnd: { name: 'verificationTarget' }, targetEnd: { name: 'verificationCase', type: 'MemoVerificationCase' } },
            { name: 'mitigates', sysmlName: 'Mitigates', label: 'Mitigates', layer: 'risk',
                sourceEnd: { name: 'control' }, targetEnd: { name: 'mitigatedElement', type: 'RiskItem' } },
        ],
    },
} as unknown as MemoModelDTO;
const finding = (extra: Partial<Violation>) => ({ ruleId: 'CR-MED-003', description: 'verified', severity: 'error', elementId: 'p::stop', elementKind: 'RiskControlMeasure', elementName: 'Safe stop', layer: 'risk', ...extra }) as Violation;

describe('Create and link for an open item', () => {
    it('offers the kinds the required relation\'s other end accepts, linked from the subject', () => {
        const fix = createAndLinkFor(model, finding({ elementId: 'p::stopReq', elementKind: 'Requirement', relations: ['verifiedBy'] }))!;
        expect([fix.definition.name, fix.direction, fix.kinds]).toEqual(['verifiedBy', 'outgoing', ['VerificationCase']]);
    });

    it('offers a verification case for a control as well: the writer names a non-requirement as the case\'s subject', () => {
        expect(createAndLinkFor(model, finding({ relations: ['verifiedBy'] }))?.kinds).toEqual(['VerificationCase']);
    });

    it('reads a subject that fits a typed end at that end, so a hazard is what a control mitigates, and the untyped control end offers nothing', () => {
        expect(createAndLinkFor(model, finding({ ruleId: 'CR-MED-001', elementId: 'p::strike', relations: ['mitigates'] }))).toBeUndefined();
    });

    it('offers nothing for a rule about an attribute, or a relation that names no kind at its other end', () => {
        expect(createAndLinkFor(model, finding({ attributes: ['acceptability'] }))).toBeUndefined();
        expect(createAndLinkFor(model, finding({ relations: ['noSuchRelation'] }))).toBeUndefined();
    });
});
