import { expect, it } from 'vitest';
import type { MemoModelDTO } from '@engine/browser';
import { dataTraceIndex, queryDataTrace } from '../data-trace';

it('uses item ancestry, not function names, and keeps internal steps and both merge inputs', () => {
    const actions = ['measure', 'convert', 'combine', 'sample2', 'show', 'readOptions'];
    const def = (name: string, kind: string) => ({ id: 'p::' + name, shortName: name, name, kind, isDefinition: true, construct: 'item', attributes: {} });
    const model = {
        elements: {
            ...Object.fromEntries(actions.map(id => [id, { id, name: id, construct: 'action' }])),
            first: { id: 'first', construct: 'part', kind: 'RosNode' },
            second: { id: 'second', construct: 'part', kind: 'RosNode' },
            base: def('Reading', 'DataItem'), a: def('Voltage', 'Reading'), b: def('Current', 'Reading'),
        },
        relationships: [
            ...actions.map(sourceId => ({ type: 'allocatedTo', sourceId, targetId: ['convert', 'combine'].includes(sourceId) ? 'first' : 'second' })),
            ...[['combine', 'show', 'Reading'], ['convert', 'combine', 'Current'], ['measure', 'convert', 'Voltage'],
                ['readOptions', 'convert', 'Settings'], ['sample2', 'combine', 'Voltage']]
                .map(([sourceId, targetId, flowItem], i) => ({ type: 'flow', id: String(i), sourceId, targetId, flowItem })),
        ],
    } as unknown as MemoModelDTO;
    const index = dataTraceIndex(model);
    const all = queryDataTrace(index, 'reading', 'All', true);
    expect(all.rows).toHaveLength(5);
    expect(all.rows.at(-1)?.action.id).toBe('show');
    const result = queryDataTrace(index, 'reading', 'Process', true);
    expect(result.nodes).toBe(1);
    expect(result.rows.map(row => row.action.id)).toEqual(['convert', 'combine']);
    expect(result.rows[0].companion).toBe('Settings');
    expect(result.rows[1].path).toBe('Current + Voltage → Reading');
    expect(queryDataTrace(index, 'settings', 'All', true).rows).toHaveLength(2);
});

it('traces links no flow is written for, through a part of what the sender gives, and names what carries them', () => {
    const def = (name: string, kind: string, extra: object = {}) =>
        ({ id: 'p::' + name, shortName: name, name, kind, isDefinition: true, construct: 'item', package: 'p', attributes: {}, ...extra });
    const action = (name: string, parameters: object[], node: string) => ['p::' + name, { id: 'p::' + name, name, construct: 'action', kind: 'ActionUsage', attributes: {}, parameters, node }];
    const model = {
        elements: {
            'p::TrackingData': def('TrackingData', 'DataItem'),
            'p::SensorSample': def('SensorSample', 'DataItem'),
            'p::SensorSample::tracking': { id: 'p::SensorSample::tracking', shortName: 'tracking', name: 'tracking', kind: 'TrackingData', typedBy: 'p::TrackingData', construct: 'item', owner: 'p::SensorSample', attributes: {} },
            'p::CompensatedTracking': def('CompensatedTracking', 'TrackingData', { specializes: ['p::TrackingData'] }),
            ...Object.fromEntries([
                action('acquire', [{ name: 'sample', direction: 'out', type: 'SensorSample' }], 'host'),
                action('compensate', [{ name: 'tracking', direction: 'in', type: 'TrackingData' }, { name: 'out', direction: 'out', type: 'CompensatedTracking' }], 'host'),
                action('draw', [{ name: 'tracking', direction: 'in', type: 'CompensatedTracking' }], 'display'),
            ]),
            host: { id: 'host', name: 'host', construct: 'part', kind: 'RosNode', attributes: {} },
            display: { id: 'display', name: 'display', construct: 'part', kind: 'RosNode', attributes: {} },
        },
        relationships: [
            { type: 'allocatedTo', id: 'a1', sourceId: 'p::acquire', targetId: 'host' },
            { type: 'allocatedTo', id: 'a2', sourceId: 'p::compensate', targetId: 'host' },
            { type: 'allocatedTo', id: 'a3', sourceId: 'p::draw', targetId: 'display' },
        ],
    } as unknown as MemoModelDTO;
    const rows = queryDataTrace(dataTraceIndex(model), 'tracking', 'All', true).rows;
    expect(rows.map(row => [row.action.id, row.status])).toEqual([['p::acquire', 'Source'], ['p::compensate', 'Process'], ['p::draw', 'Sink']]);
    expect(rows[1]).toMatchObject({ via: ['sample.tracking'], derived: true, open: [] });
    // Host to display, and no interface between them: nothing carries the compensated tracking.
    expect(rows[2].open).toEqual(['CompensatedTracking']);
});

it('names, of the topics between two nodes, those whose message type a data mapping says carries the data', () => {
    const def = (name: string, kind: string, extra: object = {}) =>
        ({ id: 'p::' + name, shortName: name, name, kind, isDefinition: true, construct: 'item', package: 'p', attributes: {}, ...extra });
    const action = (name: string, parameters: object[]) => ['p::' + name, { id: 'p::' + name, name, construct: 'action', kind: 'ActionUsage', attributes: {}, parameters }];
    const topic = (name: string, message: string) => ({ id: 'p::' + name, shortName: name, name, kind: message, typedBy: 'p::' + message, construct: 'item', package: 'p', attributes: {} });
    const port = (id: string, owner: string, topicName: string) => ({ id, name: id, construct: 'port', kind: 'PortUsage', owner, attributes: { topic: 'p::' + topicName } });
    const model = {
        elements: {
            'p::TrackingData': def('TrackingData', 'DataItem'),
            'p::PoseMsg': def('PoseMsg', 'MessagingMessage'),
            'p::SplineMsg': def('SplineMsg', 'MessagingMessage'),
            'p::TrackingInPose': { id: 'p::TrackingInPose', shortName: 'TrackingInPose', name: 'TrackingInPose', kind: 'DataMapping', isDefinition: true,
                construct: 'occurrence', package: 'p', specializes: ['memo::DataMapping'], attributes: { data: 'TrackingData', wire: 'PoseMsg' } },
            'p::poseTopic': topic('poseTopic', 'PoseMsg'),
            'p::splineTopic': topic('splineTopic', 'SplineMsg'),
            ...Object.fromEntries([
                action('track', [{ name: 'tracking', direction: 'out', type: 'TrackingData' }]),
                action('draw', [{ name: 'tracking', direction: 'in', type: 'TrackingData' }]),
            ]),
            host: { id: 'host', name: 'host', construct: 'part', kind: 'RosNode', attributes: {} },
            display: { id: 'display', name: 'display', construct: 'part', kind: 'RosNode', attributes: {} },
            hostPose: port('hostPose', 'host', 'poseTopic'), displayPose: port('displayPose', 'display', 'poseTopic'),
            hostSpline: port('hostSpline', 'host', 'splineTopic'), displaySpline: port('displaySpline', 'display', 'splineTopic'),
        },
        relationships: [
            { type: 'allocatedTo', id: 'a1', sourceId: 'p::track', targetId: 'host' },
            { type: 'allocatedTo', id: 'a2', sourceId: 'p::draw', targetId: 'display' },
            { type: 'interface', id: 'i1', sourceId: 'hostPose', targetId: 'displayPose' },
            { type: 'interface', id: 'i2', sourceId: 'hostSpline', targetId: 'displaySpline' },
        ],
    } as unknown as MemoModelDTO;
    const rows = queryDataTrace(dataTraceIndex(model), 'tracking', 'All', true).rows;
    const sink = rows.find(row => row.action.id === 'p::draw')!;
    // Both topics join the nodes; only the pose message carries tracking data.
    expect(sink.topics.join(' | ')).toContain('poseTopic');
    expect(sink.topics.join(' | ')).not.toContain('splineTopic');
});

it('lists a written flow of a part as the data the receiving function takes', () => {
    const def = (name: string, kind: string, extra: object = {}) =>
        ({ id: 'p::' + name, shortName: name, name, kind, isDefinition: true, construct: 'item', package: 'p', attributes: {}, ...extra });
    const action = (name: string, parameters: object[]) => ['p::' + name, { id: 'p::' + name, name, construct: 'action', kind: 'ActionUsage', attributes: {}, parameters }];
    const model = {
        elements: {
            'p::Location': def('Location', 'DataItem'),
            'p::TrackingData': def('TrackingData', 'DataItem'),
            'p::TrackingData::tip': { id: 'p::TrackingData::tip', shortName: 'tip', name: 'tip', kind: 'Location', typedBy: 'p::Location', construct: 'item', owner: 'p::TrackingData', attributes: {} },
            'p::CatheterData': def('CatheterData', 'DataItem'),
            'p::CatheterData::tracking': { id: 'p::CatheterData::tracking', shortName: 'tracking', name: 'tracking', kind: 'TrackingData', typedBy: 'p::TrackingData', construct: 'item', owner: 'p::CatheterData', attributes: {} },
            ...Object.fromEntries([
                action('track', [{ name: 'tracking', direction: 'out', type: 'TrackingData' }]),
                action('filter', [{ name: 'tracking', direction: 'in', type: 'RawTracking' }]),
            ]),
            'p::RawTracking': def('RawTracking', 'TrackingData', { specializes: ['p::TrackingData'] }),
        },
        relationships: [
            // Written with no item type: the ends say what it carries.
            { type: 'flow', id: 'f1', sourceId: 'p::track', targetId: 'p::filter', sourceEnd: 'tracking.tip', targetEnd: 'tracking.tip' },
        ],
    } as unknown as MemoModelDTO;
    const rows = queryDataTrace(dataTraceIndex(model), 'TrackingData', 'All', false).rows;
    expect(rows.map(row => [row.action.id, row.status])).toEqual([['p::track', 'Source'], ['p::filter', 'Sink']]);
    // The filter takes a form of the tracking data: data that holds TrackingData holds that form too.
    expect(rows[1]).toMatchObject({ via: ['tracking.tip'], derived: false });
    // Asked for the data that holds it, each part is found on its own path, and said to be a part of it.
    const whole = queryDataTrace(dataTraceIndex(model), 'CatheterData', 'All', false).rows;
    expect(whole.map(row => row.action.id)).toEqual(['p::track', 'p::filter']);
    expect(whole[1].partOf).toEqual(['CatheterData']);
});
