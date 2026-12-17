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
