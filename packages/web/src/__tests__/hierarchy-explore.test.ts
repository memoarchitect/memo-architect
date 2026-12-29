import { DiagramKind } from '@engine/browser';
import { describe, expect, it } from 'vitest';
import type { MemoModelDTO } from '@engine/browser';
import {
    buildFullHierarchyTree,
    systemShelves, type ExploreCardItem,
    exploreAssurance,
    exploreBehaviorOverview,
    exploreBreadcrumb,
    exploreDirectChildren,
    exploreFunctionsTreeForNode,
    exploreGroupedSystems,
    exploreInterfaces,
    exploreNodeInfo,
    exploreRoots,
    exploreSoSSystems,
    exploreSystemArchitecture,
    exploreViews,
    exploreViewReferences, exploreHardwareOverview,
    groupViewsByViewpoint,
} from '../lib/hierarchy-explore';
import { pathToView, viewToPath } from '../view-routes';

function makeSampleModel(): MemoModelDTO {
    return {
        metadata: { modelName: 'Infusion Suite Sample' },
        elements: {
            sos: {
                id: 'sos',
                name: 'Infusion Care Suite',
                kind: 'SystemOfSystems',
                construct: 'part',
                isDefinition: true,
                doc: 'Coordinates infusion delivery and monitoring across the care unit.',
                attributes: {},
            },
            pump: {
                id: 'pump',
                name: 'Infusion Pump System',
                kind: 'System',
                construct: 'part',
                isDefinition: true,
                doc: 'Delivers controlled fluid therapy to the patient.',
                attributes: {},
            },
            pumpSelfUsage: {
                id: 'pumpSelfUsage',
                name: 'Infusion Pump System',
                kind: 'System',
                construct: 'part',
                isDefinition: false,
                attributes: {},
            },
            fluidSub: {
                id: 'fluidSub',
                name: 'Fluid Delivery',
                kind: 'Subsystem',
                construct: 'part',
                isDefinition: true,
                doc: 'Regulates flow rate and detects occlusion.',
                attributes: {},
            },
            fluidSubUsage: {
                id: 'fluidSubUsage',
                name: 'Fluid Delivery',
                kind: 'Subsystem',
                construct: 'part',
                isDefinition: false,
                owner: 'pump',
                attributes: {},
            },
            flowCtrl: {
                id: 'flowCtrl',
                name: 'Flow Controller',
                kind: 'LogicalComponent',
                construct: 'part',
                isDefinition: true,
                doc: 'Monitors flow sensor and drives actuator.',
                attributes: {},
            },
            flowCtrlUsage: {
                id: 'flowCtrlUsage',
                name: 'Flow Controller',
                kind: 'LogicalComponent',
                construct: 'part',
                isDefinition: false,
                owner: 'fluidSub',
                attributes: {},
            },
            ctrlBoard: {
                id: 'ctrlBoard',
                name: 'Controller Board',
                kind: 'HardwareAssembly',
                construct: 'part',
                isDefinition: false,
                attributes: {},
            },
            swSys: {
                id: 'swSys',
                name: 'Pump Software',
                kind: 'SoftwareSystem',
                construct: 'part',
                isDefinition: false,
                attributes: {},
            },
            rosNode: {
                id: 'rosNode',
                name: 'pump_manager',
                kind: 'ROSNode',
                construct: 'part',
                isDefinition: false,
                attributes: {},
            },
            flowPort: {
                id: 'flowPort',
                name: 'flowStatus',
                kind: 'Port',
                construct: 'port',
                isDefinition: false,
                owner: 'flowCtrl',
                attributes: { direction: 'out' },
            },
            alarmUnit: {
                id: 'alarmUnit',
                name: 'Alarm Manager',
                kind: 'LogicalComponent',
                construct: 'part',
                isDefinition: true,
                attributes: {},
            },
            fnRoot: {
                id: 'fnRoot',
                name: 'Deliver Therapy',
                kind: 'SystemFunction',
                construct: 'action',
                isDefinition: false,
                attributes: {},
            },
            fnMonitor: {
                id: 'fnMonitor',
                name: 'Monitor Flow Rate',
                kind: 'ComponentFunction',
                construct: 'action',
                isDefinition: false,
                parentAction: 'fnRoot',
                doc: 'Continuously samples flow rate and reports drift.',
                attributes: {},
            },
            req1: {
                id: 'req1',
                name: 'Detect Occlusion',
                displayId: 'REQ-01',
                kind: 'SystemRequirement',
                construct: 'requirement',
                isDefinition: true,
                attributes: {},
            },
            haz1: {
                id: 'haz1',
                name: 'Undetected Occlusion',
                displayId: 'HAZ-01',
                kind: 'Hazard',
                construct: 'item',
                isDefinition: true,
                attributes: {},
            },
            vc1: {
                id: 'vc1',
                name: 'Occlusion Alarm Test',
                displayId: 'VT-01',
                kind: 'VerificationCase',
                construct: 'verification',
                isDefinition: true,
                attributes: {},
            },
            soup1: {
                id: 'soup1',
                name: 'Embedded RTOS',
                kind: 'SOUPSoftwareModule',
                construct: 'part',
                isDefinition: false,
                attributes: {},
            },
        },
        relationships: [
            { id: 'r1', type: 'allocatedTo', sourceId: 'fnMonitor', targetId: 'flowCtrlUsage' },
            { id: 'r2', type: 'connectsTo', sourceId: 'flowPort', targetId: 'alarmUnit', attributes: { itemType: 'FlowStatusSignal' } },
            { id: 'r3', type: 'satisfies', sourceId: 'flowCtrl', targetId: 'req1' },
            { id: 'r4', type: 'mitigates', sourceId: 'req1', targetId: 'haz1' },
            { id: 'r5', type: 'verifies', sourceId: 'vc1', targetId: 'req1' },
        ],
        diagrams: [
            {
                id: 'diag-1',
                name: 'Pump Interconnection',
                diagramType: 'ibd',
                viewpointId: 'logical',
                elementIds: ['pump', 'fluidSubUsage', 'flowCtrl'],
            },
        ],
        viewpoints: [{ id: 'logical', name: 'Logical Architecture', elementKinds: [], diagramTypes: ['ibd'] }],
        workspaceMembership: {
            workspaces: [
                { root: 'sos', name: 'Infusion Care Suite', scope: 'sos' },
                { root: 'pump', name: 'Infusion Pump System', scope: 'system', parents: ['sos'] },
            ],
            home: {
                sos: 'sos',
                pump: 'pump',
                pumpSelfUsage: 'pump',
                fluidSub: 'pump',
                fluidSubUsage: 'pump',
                flowCtrl: 'pump',
                flowCtrlUsage: 'pump',
                ctrlBoard: 'pump',
                swSys: 'pump',
                rosNode: 'pump',
                fnRoot: 'pump',
                fnMonitor: 'pump',
                req1: 'pump',
                haz1: 'pump',
                vc1: 'pump',
                soup1: 'pump',
            },
            membership: {
                sos: ['sos'],
                pump: ['sos', 'pump'],
            },
            definitionOf: {
                pumpSelfUsage: 'pump',
                fluidSubUsage: 'fluidSub',
                flowCtrlUsage: 'flowCtrl',
            },
        },
    } as unknown as MemoModelDTO;
}

describe('systems-centered hierarchy-explore', () => {
    it('drills SoS → Systems → Logical Subsystems → Components without self-reference or mixed layers', () => {
        const model = makeSampleModel();
        const roots = exploreRoots(model);
        expect(roots.map(r => r.name)).toEqual(['Infusion Care Suite']);
        expect(exploreNodeInfo(model, 'sos')?.level).toBe('sos');

        const systems = exploreSoSSystems(model, 'sos');
        expect(systems.map(s => s.name)).toEqual(['Infusion Pump System']);

        const sysArch = exploreSystemArchitecture(model, 'pump');
        // Logical contains ONLY logical subsystems/components — never pumpSelfUsage, swSys, rosNode, ctrlBoard, or soup1
        expect(sysArch.logical.map(i => i.name)).toEqual(['Fluid Delivery']);
        expect(sysArch.hardware.map(i => i.name)).toEqual(['Controller Board']);
        expect(sysArch.softwareModules.map(i => i.name)).toEqual(['Pump Software']);
        expect(sysArch.softwareRuntime.map(i => i.name)).toEqual(['pump_manager']);

        // Hierarchical function tree collapses parent → child
        expect(sysArch.functionCount).toBe(2);
        expect(sysArch.functions).toHaveLength(1);
        expect(sysArch.functions[0].name).toBe('Deliver Therapy');
        expect(sysArch.functions[0].children.map(c => c.name)).toEqual(['Monitor Flow Rate']);

        // Subsystem → Component (strict same-layer containment)
        const subKids = exploreDirectChildren(model, 'fluidSubUsage');
        expect(subKids.items.map(i => i.name)).toEqual(['Flow Controller']);
    });

    it('surfaces traces, interfaces, and viewpoint-grouped diagrams for a component', () => {
        const model = makeSampleModel();
        const fns = exploreFunctionsTreeForNode(model, 'flowCtrlUsage');
        expect(fns.tree.map(f => f.name)).toEqual(['Monitor Flow Rate']);

        const ifaces = exploreInterfaces(model, 'flowCtrlUsage');
        expect(ifaces).toHaveLength(1);
        expect(ifaces[0].peerName).toBe('Alarm Manager');

        const views = exploreViews(model, 'flowCtrlUsage');
        const groups = groupViewsByViewpoint(views);
        expect(groups).toHaveLength(1);
        expect(groups[0].viewpointLabel).toBe('Logical Architecture');
        expect(groups[0].views.map(v => v.name)).toEqual(['Pump Interconnection']);

        const assurance = exploreAssurance(model, 'flowCtrlUsage', null, []);
        expect(assurance.requirements.map(r => r.name)).toEqual(['Detect Occlusion']);
        expect(assurance.traceRows[0]?.needOrHazard?.label).toContain('Undetected Occlusion');
        expect(assurance.traceRows[0]?.verification?.label).toContain('Occlusion Alarm Test');
    });

    it('builds breadcrumb and logical hierarchy map without layer leakage', () => {
        const model = makeSampleModel();
        const trail = exploreBreadcrumb(model, 'flowCtrlUsage', ['sos', 'pump', 'fluidSubUsage', 'flowCtrlUsage']);
        expect(trail.map(t => t.name)).toEqual([
            'Infusion Care Suite',
            'Infusion Pump System',
            'Fluid Delivery',
            'Flow Controller',
        ]);

        const tree = buildFullHierarchyTree(model);
        expect(tree[0].name).toBe('Infusion Care Suite');
        expect(tree[0].children[0].name).toBe('Infusion Pump System');
        expect(tree[0].children[0].children.map(c => c.name)).toEqual(['Fluid Delivery']);
    });

    it('round-trips /explore routes with query parameters', () => {
        expect(viewToPath({ type: 'explore' })).toBe('/explore');
        expect(pathToView('/explore')).toEqual({ type: 'explore' });
        const deep = { type: 'explore' as const, nodeId: 'flowCtrl', tab: 'functions' as const, mode: 'operational' as const };
        const path = viewToPath(deep)!;
        const [pathname, search] = path.split('?');
        expect(pathToView(pathname, `?${search}`)).toEqual(deep);
    });
});

it('packs single-system categories before multi-system shelves', () => {
    const group = (label: string, ...names: string[]) => ({
        key: label, label, systems: names.map(name => ({ name } as ExploreCardItem)),
    });
    const shelves = systemShelves([group('Drives', 'A'), group('Sensors', 'B', 'C'), group('Displays', 'D')], 'internal');
    expect(shelves.map(g => [g.label, g.systems.map(s => s.name)])).toEqual([
        ['Core systems', ['A', 'D']], ['Sensors', ['B', 'C']],
    ]);
});

it('lists owned internal diagrams once and keeps a logical diagram out of hardware', () => {
    const model = makeSampleModel();
    const fixture = {
        ...model,
        elements: { ...model.elements, board: { id: 'board', construct: 'part', kind: 'HardwareAssembly', attributes: {} } },
        workspaceMembership: { ...model.workspaceMembership, home: { ...model.workspaceMembership?.home, board: 'pump' } },
        diagrams: [
            { id: 'context', elementIds: ['sos', 'pump'], package: 'shared', diagramType: 'bdd' },
            { id: 'logical', elementIds: ['fluidSubUsage'], diagramType: 'ibd' },
            { id: 'internal', elementIds: ['board'], diagramType: 'ibd' },
        ],
    } as unknown as MemoModelDTO;
    const membership = fixture.workspaceMembership!;
    Object.assign(membership, { packageHome: { shared: 'sos' }, sharedPackages: ['shared'] });
    expect(exploreViewReferences(fixture, 'sos').map(d => d.id)).toEqual(['context']);
    expect(exploreViewReferences(fixture, 'pump').map(d => d.id)).toEqual(['internal', 'logical']);
    expect(exploreHardwareOverview(fixture, 'pump').hardwareIbds.map(d => d.id)).toEqual(['internal']);
});

it('selects context and flow diagrams by notation and subject, independent of titles', () => {
    const model = makeSampleModel();
    const base = { ...model.diagrams![0], viewpointId: 'functional', name: 'Functional context' };
    model.diagrams = [
        { ...base, id: 'list', diagramType: 'bdd', viewKind: 'browser' },
        { ...base, id: 'matrix', diagramType: 'alloc' },
        { ...base, id: 'legacy', diagramType: 'bdd', viewKind: 'general', viewpointId: 'contextViewpoint' },
        { ...base, id: 'other', diagramType: 'context', diagramKind: DiagramKind.Context, properties: { subjectElement: 'sos' } },
        { ...base, id: 'boundary', diagramType: 'context', diagramKind: DiagramKind.Context, name: 'Boundary' },
        { ...base, id: 'steps', diagramType: 'ffd', diagramKind: DiagramKind.Activity, viewKind: 'actionflow', name: 'Steps' },
    ];
    const result = exploreBehaviorOverview(model, 'pump');
    expect(result.contextDiagram?.id).toBe('boundary');
    expect(result.functionalFlows.map(view => view.id)).toEqual(['steps']);
    model.diagrams = model.diagrams.filter(view => view.id !== 'boundary');
    expect(exploreBehaviorOverview(model, 'pump').contextDiagram).toBeNull();
    model.relationships.push({ ...model.relationships[0], id: 'input', type: 'interactsInContext', sourceId: 'fluidSubUsage', targetId: 'pump' });
    expect(exploreBehaviorOverview(model, 'pump').contextDiagram).toBeNull();
    expect(model.diagrams[2].diagramType).toBe('bdd');
});

it('selects the typed functional tree linked to the current system through its functional root', () => {
    const model = makeSampleModel();
    model.elements.rootFunction = { ...model.elements.pumpSelfUsage, id: 'rootFunction', kind: 'SystemFunction', construct: 'action' };
    model.relationships.push({ ...model.relationships[0], id: 'rootLink', type: 'functionalRoot', sourceId: 'pump', targetId: 'rootFunction' });
    const base = {
        ...model.diagrams![0], viewpointId: 'functional', elementIds: ['rootFunction'],
        properties: { subjectElement: 'rootFunction' }, viewKind: 'general' as const, diagramKind: DiagramKind.Tree,
    };
    model.diagrams = [{ ...base, id: 'blocks', diagramType: 'bdd' }, { ...base, id: 'functions', diagramType: 'ftd' }];
    expect(exploreBehaviorOverview(model, 'pump').functionalTree?.id).toBe('functions');
    expect(exploreBehaviorOverview(model, 'sos').functionalTree).toBeNull();
});

it('inherits external origin from the part definition', () => {
    const model = makeSampleModel();
    model.elements.fluidSub.attributes.origin = 'Origin::external';
    expect(exploreDirectChildren(model, 'pump').items.find(item => item.id === 'fluidSubUsage')?.external).toBe(true);
});

it('renders scoped flow steps as an operative preview and prefers a saved diagram', () => {
    const model = makeSampleModel();
    const flow = { ...model.elements.pumpSelfUsage, id: 'chain', name: 'Check input', kind: 'FunctionalFlow', construct: 'action' as const };
    model.elements.chain = flow;
    model.elements.check = { ...flow, id: 'check', kind: 'ActionUsage', owner: 'chain' };
    model.workspaceMembership!.membership.chain = ['pump'];
    const preview = exploreBehaviorOverview(model, 'pump').functionalFlows;
    expect(preview).toMatchObject([{ diagramType: 'ffd', diagramKind: DiagramKind.Activity, viewKind: 'actionflow', elementIds: ['chain', 'check'] }]);
    expect(exploreBehaviorOverview(model, 'sos').functionalFlows).toEqual([]);
    model.diagrams = [{ ...preview[0], id: 'saved', diagramType: 'ffd' }];
    expect(exploreBehaviorOverview(model, 'pump').functionalFlows.map(d => d.id)).toEqual(['saved']);
});

it('lists in a system of systems inside another only the systems it holds', () => {
    const model = makeSampleModel();
    const system = (id: string, kind = 'System') => { model.elements[id] = { ...model.elements.pump, id, name: id, kind }; };
    system('Delivery', 'SystemOfSystems'); system('Warmer'); system('Records');
    model.workspaceMembership!.workspaces.push(
        { root: 'Delivery', name: 'Delivery', scope: 'sos', parents: ['sos'] } as never,
        { root: 'Warmer', name: 'Warmer', scope: 'system', parents: ['Delivery'] } as never,
        { root: 'Records', name: 'Records', scope: 'system', parents: [] } as never,
    );
    const names = (id: string) => { const { internalGroups, externalGroups } = exploreGroupedSystems(model, id); return [...internalGroups, ...externalGroups].flatMap(group => group.systems.map(card => card.name)).sort(); };
    expect(names('Delivery')).toEqual(['Warmer']);
    expect(names('sos')).toEqual(expect.arrayContaining(['Records', 'Warmer']));
});
