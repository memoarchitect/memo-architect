import { describe, expect, it } from 'vitest';
import { createQueryContext } from '../dhf/query-engine.js';
import { runReadTool, readTools, type ReadToolContext } from '../mcp/tools.js';
import type { OntologyView } from '@memoarchitect/tools';

function buildFixtureContext(): ReadToolContext {
    const elements = new Map<string, any>([
        ['PumpPkg::InfusionPump', {
            id: 'PumpPkg::InfusionPump', shortId: 'SYS-1', name: 'InfusionPump', kind: 'System', layer: 'logical',
            doc: 'Programmable infusion pump delivering controlled fluid rates.',
            attributes: { label: 'Infusion Pump' },
        }],
        ['PumpPkg::DeliverBolus', {
            id: 'PumpPkg::DeliverBolus', shortId: 'FN-1', name: 'DeliverBolus', kind: 'Function', layer: 'functional',
            doc: 'Delivers a commanded bolus volume within tolerance.',
            attributes: { label: 'Deliver Bolus' },
        }],
        ['PumpPkg::ReqBolusAccuracy', {
            id: 'PumpPkg::ReqBolusAccuracy', shortId: 'REQ-1', name: 'ReqBolusAccuracy', kind: 'SystemRequirement', layer: 'assurance',
            doc: 'Bolus delivery accuracy shall be within +/- 5%.',
            attributes: { label: 'Bolus Accuracy Requirement' },
        }],
        ['PumpPkg::BolusTestSuite', {
            id: 'PumpPkg::BolusTestSuite', shortId: 'TWF-1', name: 'BolusTestSuite', kind: 'TestWorkflow', layer: 'assurance',
            doc: 'Automated bench verification suite for bolus delivery.',
            attributes: { label: 'Bolus Test Suite', automated: true },
        }],
        ['PumpPkg::NominalBolusScenario', {
            id: 'PumpPkg::NominalBolusScenario', shortId: 'TSC-1', name: 'NominalBolusScenario', kind: 'TestScenario', layer: 'assurance',
            doc: 'Nominal 10 mL bolus delivery test scenario.',
            attributes: { label: 'Nominal Bolus Scenario', automated: true },
        }],
        ['PumpPkg::BolusRun01', {
            id: 'PumpPkg::BolusRun01', shortId: 'TR-1', name: 'BolusRun01', kind: 'TestRun', layer: 'assurance',
            attributes: { verdict: 'pass', telemetryUri: 'logs/bolus_run_01.mcap', telemetryFormat: 'mcap', plotLayoutRef: 'layouts/bolus.xml' },
        }],
        ['PumpPkg::FlowTelemetryMsg', {
            id: 'PumpPkg::FlowTelemetryMsg', shortId: 'MSG-1', name: 'FlowTelemetryMsg', kind: 'RosMessage', layer: 'implementation',
            description: 'Published flow-rate telemetry message.',
            attributes: { rosTypeName: 'pump_msgs/msg/FlowTelemetryMsg', flow_rate_ml_hr: 12.5, occlusion: false },
        }],
        ['PumpPkg::TelemetryPublisher', {
            id: 'PumpPkg::TelemetryPublisher', shortId: 'SW-1', name: 'TelemetryPublisher', kind: 'SoftwareComponent', layer: 'implementation',
            attributes: {},
        }],
        ['PumpPkg::AlarmMonitor', {
            id: 'PumpPkg::AlarmMonitor', shortId: 'SW-2', name: 'AlarmMonitor', kind: 'SoftwareComponent', layer: 'implementation',
            attributes: {},
        }],
    ]);

    const relationships: any[] = [
        { type: 'composes', sourceId: 'PumpPkg::BolusTestSuite', targetId: 'PumpPkg::NominalBolusScenario' },
        { type: 'exercisesFunction', sourceId: 'PumpPkg::NominalBolusScenario', targetId: 'PumpPkg::DeliverBolus' },
        { type: 'satisfies', sourceId: 'PumpPkg::DeliverBolus', targetId: 'PumpPkg::ReqBolusAccuracy' },
        { type: 'RosTopicInterface', sourceId: 'PumpPkg::TelemetryPublisher', targetId: 'PumpPkg::FlowTelemetryMsg' },
        { type: 'RosTopicInterface', sourceId: 'PumpPkg::FlowTelemetryMsg', targetId: 'PumpPkg::AlarmMonitor' },
    ];

    const elementsByKind = new Map<string, any[]>();
    const elementsByLayer = new Map<string, any[]>();
    for (const el of elements.values()) {
        (elementsByKind.get(el.kind) ?? elementsByKind.set(el.kind, []).get(el.kind)!).push(el);
        (elementsByLayer.get(el.layer) ?? elementsByLayer.set(el.layer, []).get(el.layer)!).push(el);
    }
    const relationshipsByType = new Map<string, any[]>();
    for (const rel of relationships) {
        (relationshipsByType.get(rel.type) ?? relationshipsByType.set(rel.type, []).get(rel.type)!).push(rel);
    }

    const model = {
        metadata: { modelName: 'TestPumpModel' },
        elements,
        relationships,
        elementsByKind,
        elementsByLayer,
        relationshipsByType,
    } as any;

    const ontology = { kinds: {}, relationships: {} } as unknown as OntologyView;
    return {
        ctx: createQueryContext(
            model,
            { violations: [], passed: true, totalRules: 0, errorCount: 0, warningCount: 0 } as any,
            { overall: 100, layers: [] } as any,
            { modelName: 'TestPumpModel' } as any,
        ),
        ontology,
    };
}

describe('EventCatalog & PlotJuggler MCP tools', () => {
    it('registers all 5 new read tools', () => {
        const names = readTools().map(t => t.name);
        expect(names).toContain('memo_interface_impact');
        expect(names).toContain('memo_domain_glossary');
        expect(names).toContain('memo_test_coverage');
        expect(names).toContain('memo_query_visualize');
        expect(names).toContain('memo_ros_idl');
    });

    it('memo_interface_impact reports producers, consumers, and breakingChangeRisk', async () => {
        const res = await runReadTool('memo_interface_impact', { target: 'FlowTelemetryMsg' }, buildFixtureContext()) as any;
        expect(res.rosTypeName).toBe('pump_msgs/msg/FlowTelemetryMsg');
        expect(res.producers).toHaveLength(1);
        expect(res.consumers).toHaveLength(1);
        expect(res.breakingChangeRisk).toBe('high');
    });

    it('memo_domain_glossary returns ubiquitous-language terms filtered by query', async () => {
        const res = await runReadTool('memo_domain_glossary', { query: 'bolus' }, buildFixtureContext()) as any;
        expect(res.count).toBeGreaterThanOrEqual(2);
        expect(res.terms.some((t: any) => t.name === 'DeliverBolus')).toBe(true);
    });

    it('memo_test_coverage resolves transitive TestWorkflow -> TestScenario -> Function -> Requirement and telemetry runs', async () => {
        const res = await runReadTool('memo_test_coverage', {}, buildFixtureContext()) as any;
        expect(res.transitiveCount).toBe(2); // BolusTestSuite + NominalBolusScenario -> DeliverBolus -> ReqBolusAccuracy
        expect(res.telemetryRuns).toHaveLength(1);
        expect(res.telemetryRuns[0].telemetryUri).toBe('logs/bolus_run_01.mcap');
    });

    it('memo_query_visualize runs ISO GQL and formats as Mermaid graph', async () => {
        const res = await runReadTool('memo_query_visualize', {
            query: 'MATCH (f:Function)-[:satisfies]->(r:SystemRequirement) RETURN f.name, r.name',
            display: 'graph',
        }, buildFixtureContext()) as any;
        expect(res.rowCount).toBe(1);
        expect(res.rendered).toContain('flowchart');
    });

    it('memo_ros_idl imports OMG IDL to SysML and exports model RosMessage to IDL', async () => {
        const imp = await runReadTool('memo_ros_idl', {
            mode: 'import',
            source: 'module sensor_msgs { module msg { struct TempSample { double celsius; }; }; };',
        }, buildFixtureContext()) as any;
        expect(imp.sysml).toContain('item def TempSample specializes RosMessage');

        const exp = await runReadTool('memo_ros_idl', { mode: 'export_idl', elementId: 'FlowTelemetryMsg' }, buildFixtureContext()) as any;
        expect(exp.count).toBe(1);
        expect(exp.messages[0].output).toContain('struct FlowTelemetryMsg');
    });
});
