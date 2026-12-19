import { describe, expect, it } from 'vitest';
import type { MemoModelDTO } from '@engine/browser';
import { flowPayloads } from '../flow-payload';

function model(extra: object[] = []): MemoModelDTO {
    const item = (id: string, kind: string, attributes: Record<string, string> = {}) =>
        ({ id: 'pkg::' + id, shortName: id, name: id, construct: 'item', isDefinition: true, kind, attributes });
    return {
        elements: {
            base: item('Envelope', 'MessagingMessage', { messageSchema: 'uint32 serial, float64 value\nstring unit' }),
            variant: item('SignedEnvelope', 'Envelope'),
            reading: item('Reading', 'DataItem', { label: 'Measurement' }),
        },
        relationships: [
            { id: 'sample', type: 'flow', flowItem: 'Reading', sourceId: 'sense', targetId: 'record' },
            { id: 'wire', type: 'flow', flowItem: 'SignedEnvelope', sourceId: 'send', targetId: 'receive' },
            { id: 'channel', type: 'interface', sourceId: 'send', targetId: 'receive' },
            { type: 'allocatedTo', sourceId: 'sample', targetId: 'channel' },
            ...extra,
        ],
    } as unknown as MemoModelDTO;
}

describe('flow payloads', () => {
    it('keeps logical items separate from fields inherited by the message', () => {
        const data = flowPayloads(model([
            { id: 'quality', type: 'flow', flowItem: 'Accuracy', sourceId: 'sense', targetId: 'record' },
            { type: 'allocatedTo', sourceId: 'quality', targetId: 'channel' },
        ]));
        expect([...data.keys()]).toEqual(['wire']);
        expect(data.get('wire')).toMatchObject({
            items: [{ id: 'sample', label: 'Measurement', type: 'Reading' },
                { id: 'quality', label: 'Accuracy', type: 'Accuracy' }],
            message: 'SignedEnvelope', fields: ['uint32 serial', 'float64 value', 'string unit'],
        });
    });

    it('requires an unambiguous mapping or an explicit allocation to the flow', () => {
        const other = { id: 'second', type: 'interface', sourceId: 'send', targetId: 'receive' };
        expect(flowPayloads(model([other])).size).toBe(0);
        expect(flowPayloads(model([{ ...other, type: 'flow', flowItem: 'Envelope' }])).size).toBe(0);
        expect(flowPayloads(model([other, { type: 'allocatedTo', sourceId: 'sample', targetId: 'wire' }])).size).toBe(1);
    });
});

it('follows a nested binding to the wire fields for the selected logical transfer', () => {
    const dto = model([{ type: 'bind', sourceId: 'send', sourceEnd: 'publish.measurement.amount',
        targetId: 'sense', targetEnd: 'out.value' }]);
    dto.elements.base.attributes.messageSchema = 'pkg/msg/Measure measurement, string origin';
    dto.elements.nested = { ...dto.elements.base, id: 'pkg::Measure', shortName: 'Measure',
        attributes: { rosTypeName: 'pkg/msg/Measure', messageSchema: 'float64 amount, string unit' } };
    dto.relationships[0].sourceEnd = 'out';
    dto.relationships[1].sourceEnd = 'publish';
    expect(flowPayloads(dto).get('wire')?.items[0].member).toMatchObject({
        name: 'measurement', message: 'pkg/msg/Measure', fields: ['float64 amount', 'string unit'],
    });
});

it('separates inherited data limits from shared message limits and resolves the asserted definition', () => {
    const dto = model([
        { id: 'other', type: 'flow', flowItem: 'Other', sourceId: 'sense', targetId: 'record' },
        { type: 'allocatedTo', sourceId: 'other', targetId: 'channel' },
    ]);
    const reading = dto.elements.reading;
    reading.doc = 'Measured speed in metres per second.';
    reading.kind = 'Speed';
    dto.elements.parent = { ...reading, id: 'pkg::Speed', shortName: 'Speed', kind: 'DataItem' };
    dto.elements.other = { ...reading, id: 'pkg::Other', shortName: 'Other', kind: 'DataItem', doc: 'A count.' };
    dto.elements['pkg::Range'] = { ...reading, construct: 'constraint', id: 'pkg::Range',
        shortName: 'Range', attributes: { expression: 'x > 0' } };
    dto.elements.limit = { ...reading, construct: 'constraint', id: 'pkg::Speed::positive', owner: 'pkg::Speed',
        isDefinition: false, doc: undefined, attributes: { constraintRole: 'assert' },
        constraintDefinition: { id: 'pkg::Range', inputs: { x: 'speed' } } };
    dto.elements.check = { ...dto.elements.limit, id: 'pkg::Envelope::check', owner: 'pkg::Envelope',
        constraintDefinition: undefined, attributes: { constraintRole: 'assert', expression: 'serial >= 0' } };
    const wire = flowPayloads(dto).get('wire')!;
    expect(wire.definition?.constraints).toMatchObject([{ owner: 'Envelope', expression: 'serial >= 0' }]);
    expect(wire.items[0].definition).toMatchObject({
        name: 'Reading', description: reading.doc,
        constraints: [{ name: 'Range', owner: 'Speed', expression: 'x > 0', inputs: { x: 'speed' } }],
    });
    expect(wire.items[1].definition).toMatchObject({ description: 'A count.', constraints: [] });
});
