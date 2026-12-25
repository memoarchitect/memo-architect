import { describe, expect, it } from 'vitest';
import { resolveTransitiveVerification } from '../engine/model/test-trace.js';
import {
    parseRosIdl,
    emitRosMessagesSysml,
    exportRosMessageToIdl,
    exportRosMessageToMsg,
} from '../engine/model/ros-idl.js';

describe('resolveTransitiveVerification', () => {
    it('resolves direct VerifiedBy and transitive TestWorkflow -> TestScenario -> Function -> Requirement', () => {
        const elements = [
            { id: 'wf1', name: 'InfusionSuite', kind: 'TestWorkflow' },
            { id: 'sc1', name: 'NominalBolusScenario', kind: 'TestScenario' },
            { id: 'tc1', name: 'VerifyBolusAccuracy', kind: 'VerificationCase' },
            { id: 'fn1', name: 'DeliverBolusFlow', kind: 'Function' },
            { id: 'req1', name: 'REQ_BOLUS_ACCURACY', kind: 'SystemRequirement' },
            { id: 'req2', name: 'REQ_DIRECT_CHECK', kind: 'SystemRequirement' },
        ];
        const relationships = [
            { type: 'composes', sourceId: 'wf1', targetId: 'sc1' },
            { type: 'exercisesFunction', sourceId: 'sc1', targetId: 'fn1' },
            { type: 'performs', sourceId: 'tc1', targetId: 'sc1' },
            { type: 'satisfies', sourceId: 'fn1', targetId: 'req1' },
            { type: 'verifiedBy', sourceId: 'req2', targetId: 'tc1' },
        ];

        const result = resolveTransitiveVerification(elements, relationships);
        expect(result.direct).toHaveLength(1);
        expect(result.direct[0]).toMatchObject({ testId: 'tc1', requirementId: 'req2', mode: 'direct' });

        // wf1, sc1, and tc1 all transitively cover req1 through fn1
        const transTestIds = result.byRequirement['req1']?.map(l => l.testId).sort();
        expect(transTestIds).toEqual(['sc1', 'tc1', 'wf1']);
        expect(result.byRequirement['req1']?.[0].viaFunctionId).toBe('fn1');
    });
});

describe('parseRosIdl and SysML / IDL / msg round-trip', () => {
    it('parses OMG IDL structs and emits valid RosMessage SysML', () => {
        const idl = `
            module pump_msgs {
              module msg {
                struct FlowTelemetry {
                  double flow_rate_ml_hr; // instantaneous flow
                  sequence<float> pressure_samples;
                  boolean occlusion_detected;
                };
              };
            };
        `;
        const parsed = parseRosIdl(idl);
        expect(parsed.format).toBe('idl');
        expect(parsed.packageName).toBe('pump_msgs');
        expect(parsed.messages).toHaveLength(1);
        expect(parsed.messages[0].fields).toHaveLength(3);
        expect(parsed.messages[0].fields[1]).toMatchObject({
            name: 'pressure_samples',
            sysmlType: 'Real',
            isArray: true,
        });

        const sysml = emitRosMessagesSysml(parsed);
        expect(sysml).toContain('item def FlowTelemetry specializes RosMessage');
        expect(sysml).toContain('attribute :>> rosTypeName = "pump_msgs/msg/FlowTelemetry";');
        expect(sysml).toContain('attribute pressure_samples : Real[0..*];');

        const roundTripIdl = exportRosMessageToIdl(parsed.messages[0], 'pump_msgs');
        expect(roundTripIdl).toContain('struct FlowTelemetry');
        expect(roundTripIdl).toContain('sequence<double> pressure_samples;');
    });

    it('parses ROS 2 .msg files and exports back to .msg', () => {
        const msg = `
            # Commanded bolus volume
            float64 volume_ml
            uint32[4] channel_ids
            bool enable_alarm
        `;
        const parsed = parseRosIdl(msg, { messageName: 'BolusCommand', packageName: 'pump_msgs' });
        expect(parsed.format).toBe('msg');
        expect(parsed.messages[0].fields.map(f => f.name)).toEqual(['volume_ml', 'channel_ids', 'enable_alarm']);
        expect(parsed.messages[0].fields[1]).toMatchObject({ isArray: true, arrayLength: 4, sysmlType: 'Integer' });

        const exported = exportRosMessageToMsg(parsed.messages[0]);
        expect(exported).toContain('float64 volume_ml');
        expect(exported).toContain('int32[4] channel_ids');
        expect(exported).toContain('bool enable_alarm');
    });
});
