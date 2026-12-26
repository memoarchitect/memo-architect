import { describe, expect, it } from 'vitest';
import type { DiagramDTO, MemoElement, MemoModelDTO, ViewpointDTO } from '@engine/browser';
import {
    buildViewPreviewSysml,
    newElementsNotInView,
    proposeViewpointsFor,
    stakeholderConcernRows,
    viewCorrespondences,
} from '../architecture-description';

function el(id: string, kind: string, name = id.split('::').pop()!): MemoElement {
    return {
        id,
        name,
        kind,
        construct: 'part',
        layer: 'logical',
        file: 'model/system.sysml',
        package: 'sys',
        attributes: {},
    } as MemoElement;
}

function makeModel(): MemoModelDTO {
    const viewpoints: ViewpointDTO[] = [
        {
            id: 'vpLogical',
            name: 'logicalArchitectureViewpoint',
            label: 'Logical architecture',
            stakeholders: ['systemArchitect'],
            framedConcerns: ['safetyConcern', 'performanceConcern'],
            visibleKinds: ['LogicalComponent'],
            visibleRelationships: [],
            visibleLayers: ['logical'],
        },
        {
            id: 'vpRisk',
            name: 'riskViewpoint',
            label: 'Safety and risk',
            stakeholders: ['safetyEngineer'],
            framedConcerns: ['safetyConcern'],
            visibleKinds: ['Hazard'],
            visibleRelationships: [],
            visibleLayers: ['risk'],
        },
    ];
    const diagrams: DiagramDTO[] = [
        {
            id: 'd1',
            name: 'Pump Logical View',
            diagramType: 'bdd',
            viewpointId: 'vpLogical',
            elementIds: ['sys::ctrl'],
            package: 'sys',
        } as DiagramDTO,
        {
            id: 'd2',
            name: 'Pump Risk View',
            diagramType: 'bdd',
            viewpointId: 'vpRisk',
            elementIds: ['sys::haz1'],
            package: 'sys',
        } as DiagramDTO,
    ];
    return {
        elements: {
            'sys::ctrl': el('sys::ctrl', 'LogicalComponent', 'Controller'),
            'sys::pump': el('sys::pump', 'LogicalComponent', 'Pump'),
            'sys::haz1': el('sys::haz1', 'Hazard', 'Over-infusion'),
        },
        relationships: [
            { id: 'r1', type: 'mitigates', sourceId: 'sys::ctrl', targetId: 'sys::haz1' },
        ],
        viewpoints,
        diagrams,
        registries: {
            kinds: [
                { name: 'LogicalComponent', label: 'Logical component', layer: 'logical' },
                { name: 'Hazard', label: 'Hazard', layer: 'risk' },
            ],
            relationships: [],
        },
    } as unknown as MemoModelDTO;
}

describe('ISO 42010 architecture description helpers', () => {
    it('builds stakeholder -> concern -> framing viewpoint -> views rows with coverage', () => {
        const rows = stakeholderConcernRows(makeModel(), null);
        expect(rows).toHaveLength(3);
        const safetyArchitect = rows.find(r => r.stakeholderId === 'systemArchitect' && r.concernId === 'safetyConcern');
        expect(safetyArchitect).toMatchObject({ covered: true, views: [expect.objectContaining({ id: 'd1' })] });
    });

    it('proposes framing viewpoints for a stakeholder and concern and renders native SysML preview', () => {
        const proposed = proposeViewpointsFor(makeModel(), 'safetyEngineer', 'safetyConcern');
        expect(proposed.map(v => v.id)).toEqual(['vpRisk']);

        const sysml = buildViewPreviewSysml({
            name: 'Safety Overview',
            shortName: 'safetyOverview',
            viewpointName: 'riskViewpoint',
            subjectId: 'sys::PumpSystem',
            exposedIds: ['sys::haz1'],
            rationale: 'Demonstrates hazard coverage.',
        });
        expect(sysml).toContain('view safetyOverview : MemoView');
        expect(sysml).toContain('doc /* Demonstrates hazard coverage. */');
        expect(sysml).toContain('ref :>> viewpointDefinition = riskViewpoint;');
        expect(sysml).toContain('expose sys::haz1;');
    });

    it('detects correspondences between views and new elements not yet exposed in a view', () => {
        const model = makeModel();
        const corrs = viewCorrespondences(model, null);
        expect(corrs).toHaveLength(1);
        expect(corrs[0]).toMatchObject({ relationType: 'mitigates', linkCount: 1 });

        const missing = newElementsNotInView(model, model.diagrams![0], null);
        expect(missing.map(e => e.id)).toEqual(['sys::pump']);
    });
});
