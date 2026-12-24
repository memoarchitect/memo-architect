import { afterEach, describe, expect, it } from 'vitest';
import type { MemoElement, MemoModelDTO, MemoRelationship } from '@engine/browser';
import {
    evaluateWidgetQuery,
    parseWidgetQuery,
    registerSavedQuery,
    unregisterSavedQuery,
} from '../widget-query';

function el(id: string, kind: string, name: string, extra: Partial<MemoElement> = {}): MemoElement {
    return {
        id,
        name,
        shortId: extra.shortId ?? id.toUpperCase(),
        kind,
        construct: 'part',
        file: 'test.sysml',
        layer: extra.layer ?? 'logical',
        package: extra.package ?? 'InfusionPump',
        doc: extra.doc ?? '',
        isDefinition: false,
        attributes: extra.attributes ?? {},
        ...extra,
    };
}

function rel(type: string, sourceId: string, targetId: string): MemoRelationship {
    return { id: `${type}-${sourceId}-${targetId}`, type, sourceId, targetId, sourceEnd: 'source', targetEnd: 'target', file: 'test.sysml' };
}

function buildTestModel(): MemoModelDTO {
    const elements: Record<string, MemoElement> = {
        sys_pump: el('sys_pump', 'System', 'InfusionPumpSystem', { shortId: 'SYS-1' }),
        sys_mon: el('sys_mon', 'System', 'PatientMonitorSystem', { shortId: 'SYS-2' }),

        // Pump requirements
        req_sw_1: el('req_sw_1', 'Requirement', 'Flow Rate Calculation', {
            shortId: 'REQ-SW-01',
            doc: 'Software calculates bolus delivery rate.',
            attributes: { requirementType: 'RequirementType::software', providedId: 'REQ-SW-01' },
        }),
        req_sw_2: el('req_sw_2', 'Requirement', 'Occlusion Alarm Trigger', {
            shortId: 'REQ-SW-02',
            doc: 'Software triggers alarm on downstream occlusion.',
            attributes: { requirementType: 'RequirementType::software', providedId: 'REQ-SW-02' },
        }),
        req_hw_1: el('req_hw_1', 'Requirement', 'Battery Backup Duration', {
            shortId: 'REQ-HW-01',
            doc: 'Hardware provides 4 hours backup power.',
            attributes: { requirementType: 'RequirementType::hardware', providedId: 'REQ-HW-01' },
        }),
        // Monitor requirement (other system — must NOT leak into Pump!)
        req_mon_1: el('req_mon_1', 'Requirement', 'ECG Lead-Off Detection', {
            shortId: 'REQ-MON-01',
            attributes: { requirementType: 'RequirementType::software', providedId: 'REQ-MON-01' },
        }),

        // Verification & design elements
        ver_1: el('ver_1', 'VerificationCase', 'Test Flow Rate Accuracy', { shortId: 'TC-01' }),
        part_ctrl: el('part_ctrl', 'Part', 'FlowControllerModule', { shortId: 'PART-01' }),

        // Risks
        risk_1: el('risk_1', 'Risk', 'Over-infusion during bolus', {
            shortId: 'RSK-01',
            attributes: {
                acceptability: 'AcceptabilityKind::unacceptable',
                severityEstimate: 'SeverityKind::critical',
                probabilityEstimate: 'ProbabilityKind::occasional',
            },
        }),
        risk_2: el('risk_2', 'Risk', 'Delayed occlusion alert', {
            shortId: 'RSK-02',
            attributes: {
                acceptability: 'AcceptabilityKind::alarp',
                severityEstimate: 'SeverityKind::serious',
                probabilityEstimate: 'ProbabilityKind::remote',
            },
        }),
        risk_3: el('risk_3', 'Risk', 'Minor display flicker', {
            shortId: 'RSK-03',
            attributes: {
                acceptability: 'AcceptabilityKind::acceptable',
                severityEstimate: 'SeverityKind::negligible',
                probabilityEstimate: 'ProbabilityKind::improbable',
            },
        }),
        ctrl_1: el('ctrl_1', 'RiskControl', 'Independent Flow Sensor', { shortId: 'RC-01' }),

        // Failure modes
        fm_hw_high: el('fm_hw_high', 'FailureMode', 'Motor Driver Short', {
            shortId: 'FM-HW-01',
            attributes: { discipline: 'hardware', rpn: '45' },
        }),
        fm_hw_low: el('fm_hw_low', 'FailureMode', 'LED Dimming', {
            shortId: 'FM-HW-02',
            attributes: { discipline: 'hardware', rpn: '10' },
        }),
        fm_sw_high: el('fm_sw_high', 'FailureMode', 'Watchdog Timeout Missed', {
            shortId: 'FM-SW-01',
            attributes: { discipline: 'software', rpn: '32' },
        }),
    };

    const relationships: MemoRelationship[] = [
        rel('VerifiedBy', 'req_sw_1', 'ver_1'),
        rel('Satisfies', 'part_ctrl', 'req_hw_1'),
        rel('Mitigates', 'ctrl_1', 'risk_2'),
        rel('Mitigates', 'ctrl_1', 'risk_3'),
    ];

    return {
        metadata: { modelName: 'MedicalDeviceTestModel' },
        elements,
        relationships,
        diagrams: [],
        viewpoints: [],
        enumerations: [
            { name: 'SeverityKind', literals: ['negligible', 'minor', 'serious', 'critical', 'catastrophic'] },
            { name: 'ProbabilityKind', literals: ['improbable', 'remote', 'occasional', 'probable', 'frequent'] },
        ],
        registries: {
            kinds: [
                { name: 'System', layer: 'logical' },
                { name: 'Requirement', layer: 'logical' },
                { name: 'VerificationCase', layer: 'logical' },
                { name: 'Part', layer: 'logical' },
                { name: 'Risk', layer: 'logical' },
                { name: 'RiskControl', layer: 'logical' },
                { name: 'FailureMode', layer: 'logical' },
            ],
            relationships: [
                { name: 'VerifiedBy' },
                { name: 'Verifies' },
                { name: 'Satisfies' },
                { name: 'Mitigates' },
                { name: 'MitigatedBy' },
            ],
        },
        workspaceMembership: {
            workspaces: [
                { root: 'sys_pump', name: 'InfusionPumpSystem', scope: 'system' },
                { root: 'sys_mon', name: 'PatientMonitorSystem', scope: 'system' },
            ],
            home: {
                sys_pump: 'sys_pump',
                sys_mon: 'sys_mon',
                req_sw_1: 'sys_pump',
                req_sw_2: 'sys_pump',
                req_hw_1: 'sys_pump',
                ver_1: 'sys_pump',
                part_ctrl: 'sys_pump',
                risk_1: 'sys_pump',
                risk_2: 'sys_pump',
                risk_3: 'sys_pump',
                ctrl_1: 'sys_pump',
                fm_hw_high: 'sys_pump',
                fm_hw_low: 'sys_pump',
                fm_sw_high: 'sys_pump',
                req_mon_1: 'sys_mon',
            },
            membership: {
                req_sw_1: ['sys_pump'],
                req_sw_2: ['sys_pump'],
                req_hw_1: ['sys_pump'],
                req_mon_1: ['sys_mon'],
                risk_1: ['sys_pump'],
                risk_2: ['sys_pump'],
                risk_3: ['sys_pump'],
                fm_hw_high: ['sys_pump'],
                fm_hw_low: ['sys_pump'],
                fm_sw_high: ['sys_pump'],
            },
        },
    } as unknown as MemoModelDTO;
}

describe('widget-query', () => {
    const model = buildTestModel();

    afterEach(() => {
        unregisterSavedQuery('open-hw-fmea');
        unregisterSavedQuery('elevated-risks');
    });

    it('matches all elements of a kind', () => {
        const res = evaluateWidgetQuery(model, 'Requirement');
        expect(res.error).toBeUndefined();
        expect(res.elements.map(e => e.id).sort()).toEqual(['req_hw_1', 'req_mon_1', 'req_sw_1', 'req_sw_2']);
    });

    it('filters by enum attribute equality and built-in unverified/verified predicates', () => {
        const unverifiedSw = evaluateWidgetQuery(model, 'Requirement where type=software and unverified', { systemId: 'sys_pump' });
        expect(unverifiedSw.error).toBeUndefined();
        expect(unverifiedSw.elements.map(e => e.id)).toEqual(['req_sw_2']);

        const verified = evaluateWidgetQuery(model, 'Requirement where verified', { systemId: 'sys_pump' });
        expect(verified.elements.map(e => e.id)).toEqual(['req_sw_1']);
    });

    it('supports mitigated/unmitigated and satisfied/unsatisfied predicates', () => {
        const unmitigated = evaluateWidgetQuery(model, 'Risk where unmitigated', { systemId: 'sys_pump' });
        expect(unmitigated.elements.map(e => e.id)).toEqual(['risk_1']);

        const mitigated = evaluateWidgetQuery(model, 'Risk where mitigated', { systemId: 'sys_pump' });
        expect(mitigated.elements.map(e => e.id).sort()).toEqual(['risk_2', 'risk_3']);

        const satisfied = evaluateWidgetQuery(model, 'Requirement where satisfied', { systemId: 'sys_pump' });
        expect(satisfied.elements.map(e => e.id)).toEqual(['req_hw_1']);

        const unsatisfied = evaluateWidgetQuery(model, 'Requirement where unsatisfied', { systemId: 'sys_pump' });
        expect(unsatisfied.elements.map(e => e.id).sort()).toEqual(['req_sw_1', 'req_sw_2']);
    });

    it('supports `or`, `in (...)`, `not in (...)`, and `not`', () => {
        const elevated = evaluateWidgetQuery(
            model,
            'Risk where unmitigated or acceptability in (alarp, unacceptable)',
            { systemId: 'sys_pump' },
        );
        expect(elevated.error).toBeUndefined();
        expect(elevated.elements.map(e => e.id).sort()).toEqual(['risk_1', 'risk_2']);

        const notElevated = evaluateWidgetQuery(
            model,
            'Risk where acceptability not in (alarp, unacceptable)',
            { systemId: 'sys_pump' },
        );
        expect(notElevated.elements.map(e => e.id)).toEqual(['risk_3']);

        const negated = evaluateWidgetQuery(
            model,
            'Risk where not unmitigated and acceptability != acceptable',
            { systemId: 'sys_pump' },
        );
        expect(negated.elements.map(e => e.id)).toEqual(['risk_2']);
    });

    it('supports numeric comparisons (>=, <=, >, <) and substring contains (~)', () => {
        const highHw = evaluateWidgetQuery(model, 'FailureMode where discipline=hardware and rpn >= 20', { systemId: 'sys_pump' });
        expect(highHw.error).toBeUndefined();
        expect(highHw.elements.map(e => e.id)).toEqual(['fm_hw_high']);

        const lowRpn = evaluateWidgetQuery(model, 'FailureMode where rpn < 20', { systemId: 'sys_pump' });
        expect(lowRpn.elements.map(e => e.id)).toEqual(['fm_hw_low']);

        const range = evaluateWidgetQuery(model, 'FailureMode where rpn > 10 and rpn <= 32', { systemId: 'sys_pump' });
        expect(range.elements.map(e => e.id)).toEqual(['fm_sw_high']);

        const contains = evaluateWidgetQuery(model, 'Requirement where doc ~ "occlusion"', { systemId: 'sys_pump' });
        expect(contains.elements.map(e => e.id)).toEqual(['req_sw_2']);
    });

    it('scopes cleanly to $system without cross-system leakage and allows system=all opt-out', () => {
        const pumpOnly = evaluateWidgetQuery(model, 'Requirement', { systemId: 'sys_pump' });
        expect(pumpOnly.elements.map(e => e.id)).not.toContain('req_mon_1');
        expect(pumpOnly.total).toBe(3);

        const monOnly = evaluateWidgetQuery(model, 'Requirement where system = $system', { systemId: 'sys_mon' });
        expect(monOnly.elements.map(e => e.id)).toEqual(['req_mon_1']);

        const allSystems = evaluateWidgetQuery(model, 'Requirement where system = all', { systemId: 'sys_pump' });
        expect(allSystems.total).toBe(4);
    });

    it('resolves named saved queries via `use: <name>` and supports chaining extra filters', () => {
        registerSavedQuery('open-hw-fmea', 'FailureMode where discipline=hardware and rpn >= 20');
        const res = evaluateWidgetQuery(model, 'use: open-hw-fmea', { systemId: 'sys_pump' });
        expect(res.error).toBeUndefined();
        expect(res.elements.map(e => e.id)).toEqual(['fm_hw_high']);

        const fromMap = evaluateWidgetQuery(
            model,
            'use: sw-reqs and unverified',
            {
                systemId: 'sys_pump',
                savedQueries: { 'sw-reqs': 'Requirement where type=software' },
            },
        );
        expect(fromMap.error).toBeUndefined();
        expect(fromMap.elements.map(e => e.id)).toEqual(['req_sw_2']);
    });

    it('returns clear errors on malformed or unknown saved queries', () => {
        expect(parseWidgetQuery('').error).toBeTruthy();
        expect(parseWidgetQuery('use: does-not-exist').error).toMatch(/Unknown saved query/);
        expect(parseWidgetQuery('Requirement where').error).toMatch(/Expected condition/);
        expect(parseWidgetQuery('Requirement where name ~ "unterminated').error).toMatch(/Unterminated string/);
    });
});
