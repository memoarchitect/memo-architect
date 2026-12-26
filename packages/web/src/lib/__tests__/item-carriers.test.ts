import { expect, it } from 'vitest';
import type { MemoModelDTO } from '@engine/browser';
import { resolveName } from '@engine/browser';
import { carrierIndex, topicOfLink } from '../item-carriers';
import { dataTraceIndex, queryDataTrace } from '../data-trace';
import { flowPayloads } from '../flow-payload';

// Two nodes on a topic, a third node the path reaches over no link. The topic's label is not its declared name, and
// the link carries no label: whatever is shown must come from the port's topic reference.
function model(): MemoModelDTO {
    const part = (id: string) => ({ id, name: id, construct: 'part', kind: 'RosNode', attributes: {} });
    const port = (id: string, topic: string) => ({ id, name: id, construct: 'port', kind: 'RosPublisher', owner: id.split('::').slice(0, -1).join('::'), attributes: { topic } });
    const action = (id: string) => ({ id, name: id, construct: 'action', kind: 'ComponentFunction', attributes: {} });
    const def = (id: string, kind: string, extra: Record<string, string> = {}) => ({ id: `p::${id}`, shortName: id, name: id, kind, isDefinition: true, construct: 'item', attributes: extra });
    return {
        elements: {
            'p::sensor': part('p::sensor'), 'p::filter': part('p::filter'), 'p::display': part('p::display'),
            'p::sensor::out': port('p::sensor::out', 'rawStream'),
            'p::filter::in': port('p::filter::in', 'rawStream'),
            'p::rawStream': { id: 'p::rawStream', shortName: 'rawStream', name: 'rawStream', construct: 'item', kind: 'PoseMsg', attributes: { label: '/pose/raw' } },
            'other::rawStream': { id: 'other::rawStream', shortName: 'rawStream', name: 'rawStream', construct: 'item', kind: 'PoseMsg', attributes: { label: '/elsewhere' } },
            'p::PoseMsg': def('PoseMsg', 'RosMessage'),
            'p::Pose': def('Pose', 'DataItem'), 'p::Heading': def('Heading', 'MemoItem', { label: 'Heading' }),
            'p::Pose::heading': { id: 'p::Pose::heading', name: 'heading', construct: 'item', kind: 'Heading', owner: 'p::Pose', attributes: {} }, 'p::RawPose': def('RawPose', 'Pose'), 'p::FilteredPose': def('FilteredPose', 'Pose'),
            'p::sense': action('p::sense'), 'p::smooth': action('p::smooth'), 'p::show': action('p::show'),
        },
        relationships: [
            { id: 'p::link', type: 'interface', kind: 'RosTopicInterface', sourceId: 'p::sensor::out', targetId: 'p::filter::in', sourcePortId: 'p::sensor::out', targetPortId: 'p::filter::in', attributes: {} },
            { id: 'p::raw', type: 'flow', sourceId: 'p::sense', targetId: 'p::smooth', flowItem: 'RawPose' },
            { id: 'p::filtered', type: 'flow', sourceId: 'p::smooth', targetId: 'p::show', flowItem: 'FilteredPose' },
            { id: 'a1', type: 'allocatedTo', sourceId: 'p::sense', targetId: 'p::sensor' },
            { id: 'a2', type: 'allocatedTo', sourceId: 'p::smooth', targetId: 'p::filter' },
            { id: 'a3', type: 'allocatedTo', sourceId: 'p::show', targetId: 'p::display' },
            { id: 'a4', type: 'allocatedTo', sourceId: 'p::raw', targetId: 'p::link' },
        ],
    } as unknown as MemoModelDTO;
}

it('resolves a name to the declaration nearest the reference', () => {
    const m = model();
    expect(resolveName(m, 'rawStream', 'p::filter::in', () => true)?.id).toBe('p::rawStream');
    expect(resolveName(m, 'rawStream', 'other::x', () => true)?.id).toBe('other::rawStream');
});

it('reads a link\'s topic from its ports and a transfer\'s carrier from its allocation', () => {
    const m = model();
    expect(topicOfLink(m, m.relationships[0])?.attributes.label).toBe('/pose/raw');
    const carriers = carrierIndex(m);
    expect(carriers.get('p::raw')?.map(c => c.topic?.id)).toEqual(['p::rawStream']);
    expect(carriers.has('p::filtered')).toBe(false);
});

it('reads the carrier of a transfer allocated to a plain connection', () => {
    const m = model();
    m.relationships.push(
        { id: 'p::wire', type: 'connect', sourceId: 'p::sensor', targetId: 'p::filter' } as never,
        { id: 'a5', type: 'allocatedTo', sourceId: 'p::filtered', targetId: 'p::wire' } as never,
    );
    expect(carrierIndex(m).get('p::filtered')?.map(c => c.link.id)).toEqual(['p::wire']);
});

it('traces an item by its type, names each topic, and marks a cross-node hop nothing carries', () => {
    const result = queryDataTrace(dataTraceIndex(model()), 'pose', 'All', false);
    expect(result.rows.map(row => [row.action.id, row.status])).toEqual([['p::sense', 'Source'], ['p::smooth', 'Process'], ['p::show', 'Sink']]);
    expect(result.rows[1].topics).toEqual(['/pose/raw · PoseMsg']);
    expect(result.rows[1].open).toEqual([]);
    expect(result.rows[2].open).toEqual(['FilteredPose']);
});

it('shows what a bare interface carries when its message has no field list', () => {
    const payload = flowPayloads(model()).get('p::link');
    expect(payload?.items.map(item => item.type)).toEqual(['RawPose']);
    expect(payload?.fields).toEqual([]);
});

it('finds the item that travels by a part it carries, and says which part', () => {
    const result = queryDataTrace(dataTraceIndex(model()), 'heading', 'All', false);
    expect(result.rows.map(row => row.status)).toEqual(['Source', 'Process', 'Sink']);
    expect(result.rows[1].path).toBe('RawPose → FilteredPose');
    expect(result.rows[1].within).toEqual(['Heading']);
    expect(queryDataTrace(dataTraceIndex(model()), 'pose', 'All', false).rows[1].within).toEqual([]);
});
