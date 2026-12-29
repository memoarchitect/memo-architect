// ─── Action Flow template tests (KK-4 structure logic) ──────────────────────

import { describe, it, expect } from 'vitest';
import type { MemoElement, MemoModelDTO, MemoRelationship } from '@engine/browser';
import {
    collectActionFlowActions, collectNestedActionFlowActions,
    actionPortNames, parameterOfHandle, assignLanes, UNALLOCATED_LANE, UNSTAGED_LANE,
    classifyFlow, isControlNode, activityNodeType, displayElementAtLevel, displayNameAtLevel, commonDisplayLevels,
    findFloatingActions, flatExpandedGroups, findFeedbackSuccessionIds, computeActionFlowViewLayout, savedFlowDirection, laneTrackRect, type LaneFlowRoom,
} from '../actionflow-view';

function el(id: string, overrides: Partial<MemoElement> = {}): MemoElement {
    return {
        id,
        name: id,
        kind: 'ActionUsage',
        construct: 'action',
        layer: 'behavior',
        file: 'test.sysml',
        attributes: {},
        ...overrides,
    };
}

function model(elements: MemoElement[], relationships: MemoRelationship[] = []): MemoModelDTO {
    return {
        elements: Object.fromEntries(elements.map(e => [e.id, e])),
        relationships,
        errors: [],
    } as unknown as MemoModelDTO;
}

describe('collectActionFlowActions', () => {
    it('prefers nested step actions over the composite wrapper', () => {
        const m = model([
            el('pipeline'),
            el('sense', { parentAction: 'pipeline' }),
            el('actuate', { parentAction: 'pipeline' }),
        ]);
        expect(collectActionFlowActions(m).map(a => a.id).sort()).toEqual(['actuate', 'sense']);
    });

    it('falls back to parentless actions when no nested steps exist', () => {
        const m = model([el('standalone'), el('other', { kind: 'ModeState', construct: 'part' })]);
        expect(collectActionFlowActions(m).map(a => a.id)).toEqual(['standalone']);
    });

    it('honors the viewpoint filter', () => {
        const m = model([
            el('inView', { parentAction: 'p' }),
            el('outOfView', { parentAction: 'p' }),
        ]);
        const actions = collectActionFlowActions(m, e => e.id === 'inView');
        expect(actions.map(a => a.id)).toEqual(['inView']);
    });

    it('reveals grandchildren only when their composite action is expanded', () => {
        const m = model([
            el('pipeline'),
            el('process', { parentAction: 'pipeline' }),
            el('finish', { parentAction: 'pipeline' }),
            el('stepA', { parentAction: 'process' }),
            el('stepB', { parentAction: 'process' }),
        ]);

        expect(collectActionFlowActions(m).map(a => a.id)).toEqual(['process', 'finish']);
        expect(collectActionFlowActions(m, undefined, new Set(['process'])).map(a => a.id))
            .toEqual(['stepA', 'stepB', 'finish']);
    });

    it('projects only direct children when a composite action is focused', () => {
        const m = model([
            el('pipeline'),
            el('process', { parentAction: 'pipeline' }),
            el('finish', { parentAction: 'pipeline' }),
            el('stepA', { parentAction: 'process' }),
            el('stepB', { parentAction: 'process' }),
        ]);

        expect(collectActionFlowActions(m, undefined, new Set(), 'process').map(a => a.id))
            .toEqual(['stepA', 'stepB']);
    });

    it('draws nothing for a focused action with no steps yet, never the action itself (so no lane)', () => {
        const m = model([el('newScenario')]);
        expect(collectActionFlowActions(m, undefined, new Set(), 'newScenario')).toEqual([]);
    });
});

describe('collectNestedActionFlowActions', () => {
    const nestedModel = () => model([
        el('pipeline'),
        el('process', { parentAction: 'pipeline' }),
        el('finish', { parentAction: 'pipeline' }),
        el('stepA', { parentAction: 'process' }),
        el('stepB', { parentAction: 'process' }),
    ]);

    it('keeps a collapsed composite as a plain action, like the flat projection', () => {
        const projection = collectNestedActionFlowActions(nestedModel());
        expect(projection.actions.map(a => a.id)).toEqual(['process', 'finish']);
        expect(projection.childrenOf.size).toBe(0);
    });

    it('keeps an expanded composite as a frame around its own steps', () => {
        const projection = collectNestedActionFlowActions(
            nestedModel(), undefined, new Set(['process']));

        // The composite survives — that is what separates nested from flat.
        expect(projection.actions.map(a => a.id)).toEqual(['process', 'stepA', 'stepB', 'finish']);
        expect(projection.childrenOf.get('process')).toEqual(['stepA', 'stepB']);
        expect(projection.parentOf.get('stepA')).toBe('process');
        expect(projection.parentOf.has('finish')).toBe(false);
    });

    it('emits a frame before the steps drawn inside it', () => {
        const projection = collectNestedActionFlowActions(
            nestedModel(), undefined, new Set(['process']));
        const order = projection.actions.map(a => a.id);
        expect(order.indexOf('process')).toBeLessThan(order.indexOf('stepA'));
    });

    it('nests recursively through deeper expanded composites', () => {
        const m = model([
            el('pipeline'),
            el('process', { parentAction: 'pipeline' }),
            el('stepA', { parentAction: 'process' }),
            el('inner', { parentAction: 'stepA' }),
        ]);
        const projection = collectNestedActionFlowActions(
            m, undefined, new Set(['process', 'stepA']));
        expect(projection.parentOf.get('inner')).toBe('stepA');
        expect(projection.parentOf.get('stepA')).toBe('process');
    });

    it('projects direct children when a composite action is focused', () => {
        const projection = collectNestedActionFlowActions(
            nestedModel(), undefined, new Set(), 'process');
        expect(projection.actions.map(a => a.id)).toEqual(['stepA', 'stepB']);
        expect(projection.parentOf.size).toBe(0);
    });

    it('honors the viewpoint filter', () => {
        const projection = collectNestedActionFlowActions(
            nestedModel(), e => e.id !== 'stepB', new Set(['process']));
        expect(projection.childrenOf.get('process')).toEqual(['stepA']);
    });
});

describe('actionPortNames', () => {
    it('resolves in/out ports from the typing ActionDefinition', () => {
        const def = el('AcquireSensorData', {
            kind: 'ActionDefinition',
            construct: 'action',
            isDefinition: true,
            parameters: [
                { name: 'trigger', direction: 'in', type: 'Signal' },
                { name: 'sensorStatus', direction: 'out', type: 'SensorStatusVector' },
                { name: 'buffer', direction: 'inout', type: 'DataBuffer' },
            ],
        });
        const usage = el('acquireSensors', { attributes: { actionType: 'AcquireSensorData' } });
        const ports = actionPortNames(usage, model([def, usage]));
        expect(ports.inPorts).toEqual(['trigger', 'buffer']);
        expect(ports.outPorts).toEqual(['sensorStatus', 'buffer']);
    });

    it('resolves the typing definition when the model keys it by qualified id', () => {
        const def = el('P::Acquire', {
            shortName: 'Acquire', name: 'Acquire', kind: 'ActionDefinition', construct: 'action', isDefinition: true,
            parameters: [{ name: 'reading', direction: 'out', type: 'Reading' }],
        });
        const usage = el('P::flow::a1', { attributes: { actionType: 'Acquire', usageType: 'Acquire' } });
        expect(actionPortNames(usage, model([def, usage]))).toEqual({ inPorts: [], outPorts: ['reading'] });
    });

    it('falls back to the usage\'s own parameters when untyped', () => {
        const usage = el('a', {
            parameters: [{ name: 'x', direction: 'out', type: 'T' }],
        });
        const ports = actionPortNames(usage, model([usage]));
        expect(ports.outPorts).toEqual(['x']);
        expect(ports.inPorts).toEqual([]);
    });
});

describe('assignLanes', () => {
    it('gives a step several performers share a lane that names them all', () => {
        const nurse = el('nurse', { name: 'Nurse' });
        const pump = el('pump', { name: 'Pump' });
        const start = el('start', { allocatedTo: 'pump' });
        const m = model([nurse, pump, start]);
        m.relationships.push(
            { id: 'r1', type: 'allocatedTo', sourceId: 'start', targetId: 'pump', attributes: {} } as MemoRelationship,
            { id: 'r2', type: 'allocatedTo', sourceId: 'start', targetId: 'nurse', attributes: {} } as MemoRelationship,
        );
        expect(assignLanes([start], m).lanes.map(lane => lane.label)).toEqual(['Nurse, Pump']);
    });

    it('groups actions by allocation target and resolves lane labels', () => {
        const target = el('infusionMgr', { kind: 'SoftwareComponent', construct: 'part', name: 'InfusionManager' });
        const a = el('computeFlow', { allocatedTo: 'infusionMgr' });
        const b = el('enforceLimits', { allocatedTo: 'infusionMgr' });
        const c = el('floating');
        const kinds = [{ name: 'SoftwareComponent', color: '#111111' }, { name: c.kind, color: '#222222' }];
        const base = model([target, a, b, c]);
        const { laneOf, lanes } = assignLanes([a, b, c], { ...base, registries: { ...base.registries, kinds } } as unknown as typeof base);
        expect(laneOf.get('computeFlow')).toBe('infusionMgr');
        expect(laneOf.get('enforceLimits')).toBe('infusionMgr');
        expect(laneOf.get('floating')).toBe(UNALLOCATED_LANE);
        expect(lanes.map(l => l.label)).toEqual(['InfusionManager', UNALLOCATED_LANE]);
        // A lane has the colour of who does it, or of its steps when nobody is named.
        expect(lanes.map(l => l.color)).toEqual(['#111111', '#222222']);
    });

    it('can highlight modeled workflow stages', () => {
        const preop = el('verify', { layer: 'operational', attributes: { stage: 'Pre-op' } });
        const postop = el('archive', { layer: 'operations', attributes: { phase: 'Post-op' } });
        const unstaged = el('notify', { layer: 'operations' });
        const m = model([preop, postop, unstaged]);

        expect(assignLanes([preop, postop, unstaged], m, 'stage').lanes.map(l => l.label))
            .toEqual(['Pre-op', 'Post-op', UNSTAGED_LANE]);
        expect(assignLanes([preop, postop, unstaged], m, 'stage').lanes.map(l => l.inspectElementId))
            .toEqual(['verify', 'archive', 'notify']);
    });

    it('infers L1/L2/L3 from composition parents and rolls allocations up', () => {
        const system = el('system', { kind: 'System', construct: 'part', name: 'Pump System' });
        const subsystem = el('delivery', { kind: 'Subsystem', construct: 'part', name: 'Delivery Subsystem' });
        const component = el('motor', { kind: 'Component', construct: 'part', name: 'Motor' });
        const drive = el('drive', { allocatedTo: 'motor' });
        const relationships = [
            { id: 'r1', type: 'composedOf', sourceId: 'system', targetId: 'delivery', sourceEnd: '', targetEnd: '', file: '' },
            { id: 'r2', type: 'composedOf', sourceId: 'delivery', targetId: 'motor', sourceEnd: '', targetEnd: '', file: '' },
        ];
        const m = model([system, subsystem, component, drive], relationships);

        expect(displayElementAtLevel('motor', m)).toEqual({ id: 'motor', level: 3 });
        expect(assignLanes([drive], m, 'allocation', 1).lanes[0].label).toBe('Pump System');
        expect(assignLanes([drive], m, 'allocation', 2).lanes[0].label).toBe('Delivery Subsystem');
        expect(assignLanes([drive], m, 'allocation', 3).lanes[0].label).toBe('Motor');
    });

    it('resolves the selected-level ancestor name for the allocated action', () => {
        const system = el('system', { kind: 'System', construct: 'part', name: 'Pump System' });
        const subsystem = el('delivery', { kind: 'Subsystem', construct: 'part', name: 'Delivery Subsystem' });
        const component = el('motor', { kind: 'Component', construct: 'part', name: 'Motor' });
        const relationships = [
            { id: 'r1', type: 'composedOf', sourceId: 'system', targetId: 'delivery', sourceEnd: '', targetEnd: '', file: '' },
            { id: 'r2', type: 'composedOf', sourceId: 'delivery', targetId: 'motor', sourceEnd: '', targetEnd: '', file: '' },
        ];
        const m = model([system, subsystem, component], relationships);
        expect(displayNameAtLevel('motor', m, 2)).toBe('Delivery Subsystem');
    });

    it('offers only levels shared by every displayed target', () => {
        const system = el('system', { kind: 'System', construct: 'part' });
        const subsystem = el('subsystem', { kind: 'Subsystem', construct: 'part' });
        const deep = el('deep', { kind: 'Component', construct: 'part' });
        const shallow = el('shallow', { kind: 'Component', construct: 'part' });
        const relationships = [
            { id: 'r1', type: 'composedOf', sourceId: 'system', targetId: 'subsystem', sourceEnd: '', targetEnd: '', file: '' },
            { id: 'r2', type: 'composedOf', sourceId: 'subsystem', targetId: 'deep', sourceEnd: '', targetEnd: '', file: '' },
            { id: 'r3', type: 'composedOf', sourceId: 'system', targetId: 'shallow', sourceEnd: '', targetEnd: '', file: '' },
        ];
        const m = model([system, subsystem, deep, shallow], relationships);
        expect(commonDisplayLevels(['deep'], m)).toEqual([1, 2, 3]);
        expect(commonDisplayLevels(['deep', 'shallow'], m)).toEqual([1, 2]);
        expect(commonDisplayLevels(['deep', 'system'], m)).toEqual([]);
    });

    it('supports arbitrary Ln hierarchy depth', () => {
        const elements = Array.from({ length: 6 }, (_, index) => el(`n${index + 1}`, {
            kind: index === 0 ? 'System' : 'Component',
            construct: 'part',
        }));
        const relationships = elements.slice(1).map((element, index) => ({
            id: `r${index + 1}`,
            type: 'composedOf',
            sourceId: elements[index].id,
            targetId: element.id,
            sourceEnd: '', targetEnd: '', file: '',
        }));
        const m = model(elements, relationships);

        expect(commonDisplayLevels(['n6'], m)).toEqual([1, 2, 3, 4, 5, 6]);
        expect(displayNameAtLevel('n6', m, 5)).toBe('n5');
    });
});

describe('classifyFlow', () => {
    const declared = (attributes?: Record<string, string>) => classifyFlow({ attributes });
    it('reads the kind the flow declares', () => {
        expect(declared({ flowKind: 'FlowKind::power' })).toBe('energy');
        expect(declared({ contentKind: 'FlowContentKind::fluid' })).toBe('material');
        expect(declared({ flowKind: 'FlowKind::command' })).toBe('data');
    });
    it('draws a flow that declares no kind as data, and never reads the name of its item', () => {
        expect(declared(undefined)).toBe('data');
        expect(classifyFlow({ attributes: {}, flowItem: 'BatteryEnergy' } as Parameters<typeof classifyFlow>[0])).toBe('data');
    });
});

describe('control nodes (fork/join)', () => {
    it('identifies fork and join builder kinds', () => {
        expect(isControlNode(el('f', { kind: 'ForkNode' }))).toBe(true);
        expect(isControlNode(el('j', { kind: 'JoinNode' }))).toBe(true);
        expect(isControlNode(el('a', { kind: 'ActionUsage' }))).toBe(false);
    });

    it('are collected into the flow like actions', () => {
        const m = model([
            el('flow'),
            el('verify', { parentAction: 'flow' }),
            el('splitPrep', { parentAction: 'flow', kind: 'ForkNode', attributes: { controlKind: 'fork' } }),
            el('prime', { parentAction: 'flow' }),
        ]);
        expect(collectActionFlowActions(m).map(a => a.id).sort())
            .toEqual(['prime', 'splitPrep', 'verify']);
    });

    it('never define a swimlane of their own', () => {
        const target = el('nurse', { kind: 'Actor', construct: 'part', name: 'Nurse' });
        const verify = el('verify', { allocatedTo: 'nurse' });
        const fork = el('splitPrep', { kind: 'ForkNode' });
        const { laneOf, lanes } = assignLanes([verify, fork], model([target, verify, fork]));
        expect(laneOf.get('verify')).toBe('nurse');
        expect(laneOf.has('splitPrep')).toBe(false);
        // No spurious "Unallocated" lane created for the fork bar
        expect(lanes.map(l => l.label)).toEqual(['Nurse']);
    });
});

describe('SysML v2 activity-node audit', () => {
    it('recognizes standard activity nodes and common importer aliases', () => {
        expect(activityNodeType(el('route', { kind: 'DecisionNodeUsage' }))).toBe('decision');
        expect(activityNodeType(el('afterRoute', { kind: 'MergeNode' }))).toBe('merge');
        expect(activityNodeType(el('receive', { kind: 'AcceptActionUsage' }))).toBe('accept');
        expect(activityNodeType(el('send', { kind: 'SendActionUsage' }))).toBe('send');
        expect(activityNodeType(el('stop', { kind: 'TerminateActionUsage' }))).toBe('activityFinal');
        expect(activityNodeType(el('discard', { kind: 'FlowFinalNode' }))).toBe('flowFinal');
    });

    it('keeps decisions, merges, and finals in the visible activity graph', () => {
        const m = model([
            el('activity'),
            el('receive', { parentAction: 'activity', kind: 'AcceptActionUsage' }),
            el('route', { parentAction: 'activity', kind: 'DecisionNodeUsage' }),
            el('merge', { parentAction: 'activity', kind: 'MergeNodeUsage' }),
            el('stop', { parentAction: 'activity', kind: 'ActivityFinalNodeUsage' }),
        ]);
        expect(collectActionFlowActions(m).map(node => node.id)).toEqual(['receive', 'route', 'merge', 'stop']);
        expect(isControlNode(m.elements.route)).toBe(true);
        expect(isControlNode(m.elements.stop)).toBe(true);
    });
});

describe('floating actions', () => {
    it('reports behavioral steps with no flow or succession connection', () => {
        const connected = el('connected');
        const other = el('other');
        const floating = el('floating');
        const relationships: MemoRelationship[] = [{
            id: 's1', type: 'succession', sourceId: 'connected', targetId: 'other',
            sourceEnd: '', targetEnd: '', file: '',
        }];
        const m = model([connected, other, floating], relationships);
        expect(findFloatingActions([connected, other, floating], m).map(action => action.id)).toEqual(['floating']);
    });

    it('does not report a composite action that has no external flow of its own', () => {
        // The whole-flow root: nothing points to or from it at its own level —
        // only its children (step1 -> step2) form a succession chain.
        const root = el('root');
        const step1 = el('step1', { parentAction: 'root' });
        const step2 = el('step2', { parentAction: 'root' });
        const relationships: MemoRelationship[] = [{
            id: 's1', type: 'succession', sourceId: 'step1', targetId: 'step2',
            sourceEnd: '', targetEnd: '', file: '',
        }];
        const m = model([root, step1, step2], relationships);
        expect(findFloatingActions([root, step1, step2], m)).toEqual([]);
    });

    it('does not report an action that a step performs, but still reports a loose step', () => {
        const [step1, step2, loose, performed] = ['step1', 'step2', 'loose', 'performed'].map(id => el(id));
        const link = (id: string, type: string, sourceId: string, targetId: string): MemoRelationship =>
            ({ id, type, sourceId, targetId, sourceEnd: '', targetEnd: '', file: '' });
        const m = model([step1, step2, loose, performed], [
            link('s1', 'succession', 'step1', 'step2'), link('p1', 'performs', 'step1', 'performed'),
        ]);
        expect(findFloatingActions([step1, step2, loose, performed], m).map(action => action.id)).toEqual(['loose']);
    });
});

describe('flatExpandedGroups', () => {
    /**
     * pipeline (view wrapper) > { sense, deliver } ; deliver > { compute, actuate }.
     * With `deliver` expanded, flat mode splices it out and shows compute/actuate
     * inline — so `deliver` needs a boundary drawn around exactly those two, or it
     * has no `−` button and cannot be collapsed again.
     */
    const nested = () => model([
        el('pipeline'),
        el('sense', { parentAction: 'pipeline' }),
        el('deliver', { parentAction: 'pipeline' }),
        el('compute', { parentAction: 'deliver' }),
        el('actuate', { parentAction: 'deliver' }),
    ]);

    it('is empty when nothing is expanded', () => {
        expect(flatExpandedGroups(nested(), undefined, new Set()).size).toBe(0);
    });

    it('claims the steps an expanded composite contributed to the canvas', () => {
        const groups = flatExpandedGroups(nested(), undefined, new Set(['deliver']));
        expect([...groups.keys()]).toEqual(['deliver']);
        expect(groups.get('deliver')!.sort()).toEqual(['actuate', 'compute']);
    });

    it('reaches through to the rendered leaves when a child is also expanded', () => {
        const m = model([
            el('pipeline'),
            el('outer', { parentAction: 'pipeline' }),
            el('inner', { parentAction: 'outer' }),
            el('leaf', { parentAction: 'inner' }),
        ]);
        const groups = flatExpandedGroups(m, undefined, new Set(['outer', 'inner']));
        // `inner` is spliced out too, so `outer` must claim the leaf that
        // actually reached the canvas rather than the composite in between.
        expect(groups.get('outer')).toEqual(['leaf']);
        expect(groups.get('inner')).toEqual(['leaf']);
    });

    it('draws no boundary for a composite still folded inside a collapsed one', () => {
        // `deliver` is expanded but `pipeline`'s steps are what render; if
        // `deliver` itself is on the canvas as a card it carries its own button.
        const groups = flatExpandedGroups(nested(), undefined, new Set(['pipeline']));
        expect(groups.has('deliver')).toBe(false);
    });

    it('honours the viewpoint filter when resolving members', () => {
        const groups = flatExpandedGroups(
            nested(), el => el.id !== 'actuate', new Set(['deliver']));
        expect(groups.get('deliver')).toEqual(['compute']);
    });

    it('terminates on a parentAction cycle', () => {
        const m = model([
            el('a', { parentAction: 'b' }),
            el('b', { parentAction: 'a' }),
        ]);
        expect(() => flatExpandedGroups(m, undefined, new Set(['a', 'b']))).not.toThrow();
    });
});

// ─── Edge handles must exist on the nodes they name ─────────────────────────
//
// Regression: item-flow edges addressed `out:<param>` / `in:<param>`, but the
// action node drew its parameter pins as decorative spans and rendered only
// unnamed default handles. React Flow drops an edge whose handle id it cannot
// find, and because a succession is suppressed when a flow already connects
// the same pair, those actions ended up joined by nothing at all. This pins
// the naming half of the contract — an edge may only address a port its own
// node declares. The other half, that the node actually renders a handle per
// declared port, is what broke, and is guarded in
// `views/__tests__/action-flow-node-handles.test.tsx`.
describe('computeActionFlowViewLayout: edge handles', () => {
    it('addresses only handles the node data declares', async () => {
        const producer = el('produce', {
            parameters: [{ name: 'payload', direction: 'out', type: 'DataPacket' }],
        } as Partial<MemoElement>);
        const consumer = el('consume', {
            parameters: [{ name: 'payload', direction: 'in', type: 'DataPacket' }],
        } as Partial<MemoElement>);
        const flow: MemoRelationship = {
            id: 'rel-flow-1', type: 'flow',
            sourceId: 'produce', sourceEnd: 'payload',
            targetId: 'consume', targetEnd: 'payload',
            file: 'test.sysml', flowItem: 'DataPacket',
        } as unknown as MemoRelationship;
        const { nodes, edges } = await computeActionFlowViewLayout(
            model([producer, consumer], [flow]));

        const flowEdge = edges.find(edge => edge.id === 'rel-flow-1');
        expect(flowEdge).toBeDefined();
        expect(flowEdge!.sourceHandle).toBe('out:payload');
        expect(flowEdge!.targetHandle).toBe('in:payload');

        const portsOf = (id: string, side: 'inPorts' | 'outPorts') =>
            (nodes.find(node => node.id === id)?.data as { inPorts: string[]; outPorts: string[] })[side];
        for (const edge of edges) {
            if (edge.sourceHandle) {
                expect(portsOf(edge.source, 'outPorts'))
                    .toContain(edge.sourceHandle.replace(/^out:/, ''));
            }
            if (edge.targetHandle) {
                expect(portsOf(edge.target, 'inPorts'))
                    .toContain(edge.targetHandle.replace(/^in:/, ''));
            }
        }
    });
});

// ─── Card sizing: uniform across the reading direction ──────────────────────
//
// Steps line up on the axis the eye follows. Reading left-to-right every card
// shares a width and a long name wraps, making that card taller; reading
// top-to-bottom it flips, so heights match and the name widens its own card.
// Before this, width came from name length alone, so a row of steps had ragged
// edges and no two cards agreed on a size.
describe('computeActionFlowViewLayout: card sizing', () => {
    const long = 'Prime Pump And Load The Reservoir Before Infusion';
    const cards = () => model([
        el('short', { name: 'Act' }),
        el('long', { name: long }),
    ]);
    const sizeOf = (nodes: Awaited<ReturnType<typeof computeActionFlowViewLayout>>['nodes'], id: string) => {
        const style = nodes.find(node => node.id === id)?.style as { width: number; height: number };
        return style;
    };

    it('wraps simple previews in a wide pane and stacks them in a narrow pane', async () => {
        const wide = await computeActionFlowViewLayout(cards(), { previewWidth: 1100 });
        const narrow = await computeActionFlowViewLayout(cards(), { previewWidth: 280 });
        expect(sizeOf(wide.nodes, 'long').height).toBeGreaterThan(sizeOf(wide.nodes, 'short').height);
        expect(sizeOf(narrow.nodes, 'long').width).toBeGreaterThan(sizeOf(narrow.nodes, 'short').width);
    });

    it('gives every card one width when the flow reads left-to-right', async () => {
        const { nodes } = await computeActionFlowViewLayout(cards(), { direction: 'horizontal' });
        const short = sizeOf(nodes, 'short');
        const wide = sizeOf(nodes, 'long');
        expect(wide.width).toBe(short.width);
        // The name that no longer fits wraps, and its card grows downward.
        expect(wide.height).toBeGreaterThan(short.height);
    });

    it('flips to one height when the flow reads top-to-bottom', async () => {
        const { nodes } = await computeActionFlowViewLayout(cards(), { direction: 'vertical' });
        const short = sizeOf(nodes, 'short');
        const wide = sizeOf(nodes, 'long');
        expect(wide.height).toBe(short.height);
        expect(wide.width).toBeGreaterThan(short.width);
    });
});

describe('computeActionFlowViewLayout: vertical swimlane boundaries', () => {
    it('stands two steps of one lane side by side when they share a height', async () => {
        const { nodes } = await computeActionFlowViewLayout(
            model([
                el('activity'),
                el('first', { parentAction: 'activity', allocatedTo: 'nurse' }),
                el('left', { parentAction: 'activity', allocatedTo: 'nurse' }),
                el('right', { parentAction: 'activity', allocatedTo: 'nurse' }),
            ], [
                { id: 'r1', type: 'succession', sourceId: 'first', targetId: 'left', sourceEnd: '', targetEnd: '', file: 'test.sysml' },
                { id: 'r2', type: 'succession', sourceId: 'first', targetId: 'right', sourceEnd: '', targetEnd: '', file: 'test.sysml' },
            ]),
            { direction: 'vertical', swimlanes: true },
        );
        const [left, right] = ['left', 'right'].map(id => nodes.find(node => node.id === id)!)
            .sort((a, b) => a.position.x - b.position.x);
        const lane = nodes.find(node => node.id === '__lane_nurse')!;
        expect(left.position.y).toBe(right.position.y);
        expect(left.position.x + Number(left.style!.width)).toBeLessThanOrEqual(right.position.x);
        expect(right.position.x + Number(right.style!.width)).toBeLessThanOrEqual(lane.position.x + Number(lane.style!.width));
    });

    it('keeps the initial marker inside the lane containing its first action', async () => {
        const activity = el('activity');
        const first = el('firstStep', { parentAction: 'activity', allocatedTo: 'nurse' });
        const succession: MemoRelationship = {
            id: 'start-first', type: 'succession',
            sourceId: 'activity__start', targetId: 'firstStep',
            sourceEnd: '', targetEnd: '', file: 'test.sysml',
        };
        const { nodes } = await computeActionFlowViewLayout(
            model([activity, first], [succession]),
            { direction: 'vertical', swimlanes: true },
        );
        const lane = nodes.find(node => node.id.startsWith('__lane_')
            && !node.id.startsWith('__lane_label_'))!;
        const start = nodes.find(node => node.id === 'activity__start')!;
        const laneHeight = (lane.style as { height: number }).height;

        expect(start.position.y).toBeGreaterThanOrEqual(lane.position.y);
        expect(start.position.y + 28).toBeLessThanOrEqual(lane.position.y + laneHeight);

        // Measured again from the steps' saved places, the lane keeps the room its start circle stands in.
        const step = nodes.find(node => node.id === 'firstStep')!;
        const box = { ...step.position, ...(step.style as { width: number; height: number }) };
        const again = laneTrackRect([box], [box], 'column', (lane.data as { flowRoom: LaneFlowRoom }).flowRoom);
        expect(again.position).toEqual(lane.position);
        expect(again.height).toBe(laneHeight);
    });
});

describe('computeActionFlowViewLayout: feedback loops', () => {
    const succession = (id: string, sourceId: string, targetId: string): MemoRelationship => ({
        id, type: 'succession', sourceId, targetId,
        sourceEnd: '', targetEnd: '', file: 'test.sysml',
    });

    it('removes only the loop-back from the layered dependency graph', () => {
        const ids = new Set(['start', 'entry', 'work', 'choice', 'finish']);
        const relationships = [
            succession('s1', 'start', 'entry'),
            succession('s2', 'entry', 'work'),
            succession('s3', 'work', 'choice'),
            succession('loop', 'choice', 'entry'),
            succession('s4', 'choice', 'finish'),
        ];
        expect([...findFeedbackSuccessionIds(relationships, ids)]).toEqual(['loop']);
    });

    it('keeps successive decisions on separate vertical ranks', async () => {
        const activity = el('activity');
        const login = el('customerLogsIn', { parentAction: 'activity' });
        const valid = el('validUserDecision', {
            parentAction: 'activity', kind: 'DecisionNodeUsage',
        });
        const browse = el('browseCatalog', {
            parentAction: 'activity', kind: 'MergeNodeUsage',
        });
        const view = el('viewBookStore', { parentAction: 'activity' });
        const shopping = el('shoppingDecision', {
            parentAction: 'activity', kind: 'DecisionNodeUsage',
        });
        const commit = el('commitOrder', { parentAction: 'activity' });
        const relationships = [
            succession('s0', 'activity__start', 'customerLogsIn'),
            succession('s1', 'customerLogsIn', 'validUserDecision'),
            succession('s2', 'validUserDecision', 'browseCatalog'),
            succession('s3', 'browseCatalog', 'viewBookStore'),
            succession('s4', 'viewBookStore', 'shoppingDecision'),
            succession('loop', 'shoppingDecision', 'browseCatalog'),
            succession('s5', 'shoppingDecision', 'commitOrder'),
        ];
        const { nodes, edges } = await computeActionFlowViewLayout(
            model([activity, login, valid, browse, view, shopping, commit], relationships),
            { direction: 'vertical', swimlanes: true },
        );
        const y = (id: string) => nodes.find(node => node.id === id)!.position.y;
        const centerX = (id: string) => {
            const node = nodes.find(candidate => candidate.id === id)!;
            return node.position.x + (node.style as { width: number }).width / 2;
        };

        expect(y('customerLogsIn')).toBeLessThan(y('validUserDecision'));
        expect(y('validUserDecision')).toBeLessThan(y('browseCatalog'));
        expect(y('browseCatalog')).toBeLessThan(y('viewBookStore'));
        expect(y('viewBookStore')).toBeLessThan(y('shoppingDecision'));
        expect(y('shoppingDecision')).toBeLessThan(y('commitOrder'));
        expect(centerX('validUserDecision')).toBe(centerX('customerLogsIn'));
        expect(centerX('browseCatalog')).toBe(centerX('viewBookStore'));
        expect(centerX('shoppingDecision')).toBe(centerX('viewBookStore'));
        // The feedback edge goes through the obstacle-avoiding router like every
        // other action-flow edge, which is what takes it around the ranked
        // sequence instead of cutting upward through its actions.
        expect(edges.find(edge => edge.id === 'loop')?.type).toBe('interconnectionEdge');
        // It leaves and returns on the free side; the steps forward keep the reading direction.
        expect(edges.find(edge => edge.id === 'loop')?.data).toMatchObject({ sourceSide: 'right', targetSide: 'right' });
        expect(edges.find(edge => edge.id === 's3')?.data).toMatchObject({ sourceSide: 'bottom', targetSide: 'top' });
    });

    it('names the variants of a step only when there are several to compare', async () => {
        const link = (type: string, sourceId: string, targetId: string): MemoRelationship => ({ ...succession(`${type}-${sourceId}`, sourceId, targetId), type });
        const variant = (id: string) => ({
            elements: [el(id, { construct: 'part' }), el(`${id}Case`), el(`${id}Flow`), el(`${id}Step`, { parentAction: `${id}Flow` })],
            relationships: [link('hasSubject', `${id}Case`, id), link('realizesUseCase', `${id}Flow`, `${id}Case`), link('composes', `${id}Flow`, `${id}Step`), link('realizes', `${id}Step`, 'work')],
        });
        const rowsOf = async (...variants: ReturnType<typeof variant>[]) => {
            const { nodes } = await computeActionFlowViewLayout(
                model([el('base'), el('work', { parentAction: 'base' }), ...variants.flatMap(item => item.elements)], variants.flatMap(item => item.relationships)),
            );
            return (nodes.find(node => node.id === 'work')!.data as { variantRows?: unknown[] }).variantRows?.length ?? 0;
        };
        expect(await rowsOf(variant('one'))).toBe(0);
        expect(await rowsOf(variant('one'), variant('two'))).toBe(2);
    });

    it('draws no lane when nobody performs any of the steps', async () => {
        const { nodes } = await computeActionFlowViewLayout(
            model([el('activity'), el('login', { parentAction: 'activity' })]),
            { direction: 'vertical', swimlanes: true },
        );
        expect(nodes.some(node => node.id.startsWith('__lane_'))).toBe(false);
    });

    it('keeps a terminal branch inside its single resolved swimlane', async () => {
        const activity = el('activity');
        const login = el('login', { parentAction: 'activity', allocatedTo: 'nurse' });
        // A decision node IS an action usage in the metamodel; `kind` carries
        // the metaclass that says which one it is.
        const choice = el('choice', {
            parentAction: 'activity', kind: 'DecisionNodeUsage',
        });
        const proceed = el('proceed', { parentAction: 'activity', allocatedTo: 'nurse' });
        const rejected = el('rejected', {
            parentAction: 'activity', kind: 'ActivityFinalNodeUsage',
        });
        const relationships = [
            succession('s0', 'activity__start', 'login'),
            succession('s1', 'login', 'choice'),
            succession('s2', 'choice', 'proceed'),
            succession('s3', 'choice', 'rejected'),
        ];
        const { nodes } = await computeActionFlowViewLayout(
            model([activity, login, choice, proceed, rejected], relationships),
            { direction: 'vertical', swimlanes: true },
        );
        const lane = nodes.find(node => node.id.startsWith('__lane_')
            && !node.id.startsWith('__lane_label_'))!;
        const final = nodes.find(node => node.id === 'rejected')!;
        const laneWidth = (lane.style as { width: number }).width;
        const finalWidth = (final.style as { width: number }).width;

        expect(final.position.x).toBeGreaterThanOrEqual(lane.position.x);
        expect(final.position.x + finalWidth).toBeLessThanOrEqual(lane.position.x + laneWidth);
    });
});

describe('parameterOfHandle', () => {
    it('names the parameter of an action-flow pin and nothing else', () => {
        expect(parameterOfHandle('in:dose')).toBe('dose');
        expect(parameterOfHandle('out:result')).toBe('result');
        expect(parameterOfHandle('P::a::p')).toBeUndefined();
        expect(parameterOfHandle('right')).toBeUndefined();
        expect(parameterOfHandle('in::x')).toBeUndefined();
        expect(parameterOfHandle(null)).toBeUndefined();
    });
});

describe('computeActionFlowViewLayout: a composite opened in nested mode', () => {
    const wrapper = el('w');
    const composite = el('c', { parentAction: 'w' });
    const inner = el('s', { parentAction: 'c' });
    it('draws the composite once, as a frame holding its steps', async () => {
        const { nodes } = await computeActionFlowViewLayout(model([wrapper, composite, inner]), { nesting: 'nested', expandedActionIds: new Set(['c']) });
        expect(nodes.filter(node => node.id === 'c')).toHaveLength(1);
        expect(nodes.find(node => node.id === 's')?.parentId).toBe('c');
    });
});

describe('computeActionFlowViewLayout: groups drawn as boxes', () => {
    const widths = (nodes: Awaited<ReturnType<typeof computeActionFlowViewLayout>>['nodes']) => nodes.filter(node => node.type === 'actionFlowLane').map(node => node.style?.width);
    it('stops a box at its own members, where a lane runs the length of the flow', async () => {
        const flow = model([
            el('w'), el('a', { parentAction: 'w', allocatedTo: 'p1' }), el('b', { parentAction: 'w', allocatedTo: 'p2' }), el('p1'), el('p2'),
        ], [{ id: 'r', type: 'succession', sourceId: 'a', targetId: 'b' } as MemoRelationship]);
        const lanes = await computeActionFlowViewLayout(flow, { swimlanes: true });
        const boxes = await computeActionFlowViewLayout(flow, { swimlanes: true, laneStyle: 'boxes' });
        expect(new Set(widths(lanes.nodes)).size).toBe(1);
        expect(Number(widths(boxes.nodes)[0])).toBeLessThan(Number(widths(lanes.nodes)[0]));
    });
});

describe('groups inside groups', () => {
    const flow = () => model([
        el('w'), el('p1'), el('p2'),
        el('a', { parentAction: 'w', allocatedTo: 'p1', attributes: { stage: 'prep' } }),
        el('b', { parentAction: 'w', allocatedTo: 'p1', attributes: { stage: 'run' } }),
        el('c', { parentAction: 'w', allocatedTo: 'p2', attributes: { stage: 'run' } }),
    ], [{ id: 'r1', type: 'succession', sourceId: 'a', targetId: 'b' } as MemoRelationship, { id: 'r2', type: 'succession', sourceId: 'b', targetId: 'c' } as MemoRelationship]);
    it('makes one lane per allocation and stage, each knowing its allocation', () => {
        const actions = ['a', 'b', 'c'].map(id => flow().elements[id]);
        const { lanes } = assignLanes(actions, flow(), 'allocation-stage');
        expect(lanes.map(lane => [lane.label, lane.group?.id])).toEqual([['prep', 'p1'], ['run', 'p1'], ['run', 'p2']]);
    });
    it('draws an outer box around the boxes of each allocation, enclosing them', async () => {
        const { nodes } = await computeActionFlowViewLayout(flow(), { swimlanes: true, laneGrouping: 'allocation-stage' });
        const outer = nodes.find(node => node.id === '__lane_outer_p1')!;
        const inner = nodes.filter(node => node.id === '__lane_p1 / prep' || node.id === '__lane_p1 / run');
        expect(inner).toHaveLength(2);
        for (const box of inner) {
            expect(box.position.x).toBeGreaterThan(outer.position.x);
            expect(box.position.y).toBeGreaterThan(outer.position.y);
            expect(box.position.x + Number(box.style?.width)).toBeLessThan(outer.position.x + Number(outer.style?.width));
            expect(box.position.y + Number(box.style?.height)).toBeLessThan(outer.position.y + Number(outer.style?.height));
        }
        expect(nodes.some(node => node.id === '__lane_label_outer_p1')).toBe(true);
    });
});


describe('computeActionFlowViewLayout: flow items and connectors', () => {
    const producer = el('produce', { parameters: [{ name: 'samples', direction: 'out', type: 'P::SampledEgm' }] } as Partial<MemoElement>);
    const consumer = el('consume', { parameters: [{ name: 'samples', direction: 'in', type: 'P::SampledEgm' }] } as Partial<MemoElement>);
    const item = el('P::SampledEgm', { name: 'Sampled EGM', construct: 'item', kind: 'ItemDefinition', isDefinition: true } as Partial<MemoElement>);
    const flow = {
        id: 'hop', type: 'flow', sourceId: 'produce', sourceEnd: 'samples', targetId: 'consume', targetEnd: 'samples', file: 'test.sysml',
    } as unknown as MemoRelationship;
    const flows = () => model([producer, consumer, item], [flow]);

    it('labels a flow with the item it carries only when asked, by the item\'s label', async () => {
        expect((await computeActionFlowViewLayout(flows())).edges.find(e => e.id === 'hop')?.label).toBeUndefined();
        expect((await computeActionFlowViewLayout(flows(), { showFlowItems: true })).edges.find(e => e.id === 'hop')?.label).toBe('Sampled EGM');
    });

    it('hides the connectors without moving the steps', async () => {
        const shown = await computeActionFlowViewLayout(flows());
        const hidden = await computeActionFlowViewLayout(flows(), { showConnectors: false });
        expect(hidden.edges.find(e => e.id === 'hop')).toBeUndefined();
        const at = (nodes: typeof shown.nodes, id: string) => nodes.find(n => n.id === id)?.position;
        expect(at(hidden.nodes, 'consume')).toEqual(at(shown.nodes, 'consume'));
    });
});

describe('the reading direction', () => {
    const flow = () => model([el('a'), el('b', { name: 'Bring the instrument to the place that was planned' }), el('check', { construct: 'decide' as MemoElement['construct'] }), el('end')], [
        { id: 'ab', type: 'succession', sourceId: 'a', targetId: 'b' }, { id: 'bc', type: 'succession', sourceId: 'b', targetId: 'check' },
        { id: 'ce', type: 'succession', sourceId: 'check', targetId: 'end' }, { id: 'back', type: 'succession', sourceId: 'check', targetId: 'b' },
    ] as MemoRelationship[]);

    it('is read from a saved arrangement, and unknown when nothing is saved', () => {
        const at = (x: number, y: number) => ({ x, y, width: 140, height: 40 });
        expect(savedFlowDirection({ a: at(0, 0), b: at(200, 90), check: at(400, 0) }, flow())).toBe('horizontal');
        expect(savedFlowDirection({ a: at(0, 0), b: at(200, 90), check: at(0, 180) }, flow())).toBe('vertical');
        expect(savedFlowDirection({}, flow())).toBeUndefined();
    });

    it('reading down, keeps cards narrow at one height, with room for the lines of the longest name', async () => {
        const { nodes } = await computeActionFlowViewLayout(flow(), { direction: 'vertical' });
        const size = (id: string) => nodes.find(node => node.id === id)!.style as { width: number; height: number };
        expect(size('b').width).toBeLessThanOrEqual(190);
        expect(size('a').height).toBe(size('b').height);
    });
});

describe('assignLanes inherited performers', () => {
    it('inherits performer swimlanes from a performed canonical step while preserving own allocations', () => {
        const nurse = el('nurse', { name: 'Nurse', construct: 'part', kind: 'User' });
        const pump = el('pump', { name: 'Infusion Pump', construct: 'part', kind: 'System' });
        const canonical = el('oaProgram', { name: 'Program prescription', construct: 'action', kind: 'OperativeAction' });
        const stepInherited = el('s::program', { name: 'program', construct: 'action', kind: 'ActionUsage' });
        const stepOwn = el('s::programOwn', { name: 'programOwn', construct: 'action', kind: 'ActionUsage' });
        const m = model([nurse, pump, canonical, stepInherited, stepOwn], [
            { id: 'r1', type: 'performs', sourceId: 's::program', targetId: 'oaProgram', sourceEnd: '', targetEnd: '', file: '' },
            { id: 'r2', type: 'performs', sourceId: 's::programOwn', targetId: 'oaProgram', sourceEnd: '', targetEnd: '', file: '' },
            { id: 'r3', type: 'performs', sourceId: 'nurse', targetId: 'oaProgram', sourceEnd: '', targetEnd: '', file: '' },
            { id: 'r4', type: 'allocatedTo', sourceId: 's::programOwn', targetId: 'pump', sourceEnd: '', targetEnd: '', file: '' },
        ]);
        const { laneOf, lanes } = assignLanes([stepInherited, stepOwn], m);
        expect(laneOf.get('s::program')).toBe('nurse');
        expect(laneOf.get('s::programOwn')).toBe('pump');
        expect(lanes.map(l => l.label)).toEqual(['Nurse', 'Infusion Pump']);
    });
});
