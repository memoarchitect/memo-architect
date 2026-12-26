import { describe, it, expect } from 'vitest';
import type { MemoModelDTO } from '@engine/browser';
import type { DhfDoc } from '../../store/model-store';
import { systemDocuments } from '../system-documents';

function makeModel(overrides: Partial<MemoModelDTO> = {}): MemoModelDTO {
    return {
        elements: {
            'pkg::InfusionPumpDef': {
                id: 'pkg::InfusionPumpDef',
                name: 'InfusionPumpDef',
                kind: 'System',
                isDefinition: true,
                attributes: {},
            },
            'pkg::pump': {
                id: 'pkg::pump',
                name: 'pump',
                kind: 'System',
                isDefinition: false,
                attributes: {},
            },
            'pkg::docHar': {
                id: 'pkg::docHar',
                name: 'Hazard Analysis Report',
                kind: 'DocumentDefinition',
                isDefinition: false,
                attributes: { documentNumber: 'DHF-RISK-001', documentKind: 'ArtifactKind::riskRecord' },
            },
            'pkg::docThreat': {
                id: 'pkg::docThreat',
                name: 'Pump Threat Model',
                kind: 'DocumentDefinition',
                isDefinition: false,
                attributes: { documentNumber: 'DHF-CYB-001', templateId: 'fda-cybersecurity/threat-model' },
            },
        },
        relationships: [
            { id: 'r1', type: 'inDesignHistoryOf', sourceId: 'pkg::docHar', targetId: 'pkg::pump' },
            { id: 'r2', type: 'inDesignHistoryOf', sourceId: 'pkg::docHar', targetId: 'pkg::InfusionPumpDef' },
            { id: 'r3', type: 'inDesignHistoryOf', sourceId: 'pkg::docThreat', targetId: 'pkg::InfusionPumpDef' },
        ],
        registries: {
            kinds: [{ name: 'DocumentDefinition', supertypes: [] }],
        },
        workspaceMembership: {
            definitionOf: { 'pkg::pump': 'pkg::InfusionPumpDef' },
        },
        ...overrides,
    } as unknown as MemoModelDTO;
}

function makeDoc(overrides: Partial<DhfDoc>): DhfDoc {
    return {
        id: 'DOC-1',
        title: 'Untitled',
        group: 'Risk & Safety',
        templateId: 'iso-14971/rmp',
        systemId: 'pkg::pump',
        content: '---\nid: DOC-1\n---\n\n# Body\n',
        createdAt: 1,
        authors: '',
        approvers: '',
        ...overrides,
    };
}

describe('systemDocuments', () => {
    it('collects written documents, deduplicated design-history definitions, and unstarted templates', () => {
        const model = makeModel();
        const docs: DhfDoc[] = [
            makeDoc({ id: 'DOC-RMP-001', title: 'Risk Management Plan', templateId: 'iso-14971/rmp', systemId: 'pkg::pump' }),
            makeDoc({
                id: 'DOC-CUSTOM-001',
                title: 'Custom Safety Note',
                templateId: 'repo:dhf/templates/custom.md',
                systemId: 'pkg::InfusionPumpDef',
                content: '---\nid: DOC-CUSTOM-001\ndisciplines: ["disciplineSafetyRisk"]\n---\n\n# Custom\n',
            }),
            makeDoc({ id: 'DOC-OTHER-001', title: 'Other System RMP', templateId: 'iso-14971/rmp', systemId: 'pkg::other' }),
        ];

        const risk = systemDocuments(model, docs, 'pkg::pump', 'disciplineSafetyRisk');
        expect(risk.documents.map(d => ({ id: d.id, written: d.written }))).toEqual([
            { id: 'DOC-CUSTOM-001', written: true },
            { id: 'pkg::docHar', written: false },
            { id: 'pkg::docThreat', written: false },
            { id: 'DOC-RMP-001', written: true },
        ]);
        // Already written (rmp) or listed by templateId (threat-model) are excluded from notStarted.
        const notStartedIds = risk.notStarted.map(t => t.id);
        expect(notStartedIds).not.toContain('iso-14971/rmp');
        expect(notStartedIds).not.toContain('fda-cybersecurity/threat-model');
        expect(notStartedIds).toContain('iso-14971/fmea');
    });

    it('surfaces multi-discipline templates on each discipline they belong to', () => {
        const model = makeModel({ relationships: [] });
        const risk = systemDocuments(model, [], 'pkg::pump', 'disciplineSafetyRisk');
        const cyber = systemDocuments(model, [], 'pkg::pump', 'disciplineCybersecurity');

        expect(risk.notStarted.map(t => t.id)).toContain('fda-cybersecurity/threat-model');
        expect(cyber.notStarted.map(t => t.id)).toContain('fda-cybersecurity/threat-model');
        expect(cyber.notStarted.map(t => t.id)).toContain('iec-62304/sbom');
        expect(cyber.notStarted.map(t => t.id)).not.toContain('iso-14971/rmp');
    });

    it('hides a design-history row once a workbench document for the same template is written', () => {
        const model = makeModel();
        const docs: DhfDoc[] = [
            makeDoc({ id: 'DOC-TM-001', title: 'Threat Model', templateId: 'fda-cybersecurity/threat-model', systemId: 'pkg::pump' }),
        ];

        const cyber = systemDocuments(model, docs, 'pkg::pump', 'disciplineCybersecurity');
        expect(cyber.documents.map(d => d.id)).toEqual(['DOC-TM-001']);
        expect(cyber.documents[0].written).toBe(true);
    });
});
