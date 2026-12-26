import { describe, expect, it } from 'vitest';
import { linkSpeeds } from '../analysis/link-speeds.js';
import { portCounts, type PortTypeCount } from '../analysis/port-counts.js';
import type { MemoElement, MemoModelDTO, MemoRelationship } from '../index.js';

const at = (id: string, construct: string, kind: string, extra: Partial<MemoElement> = {}): MemoElement =>
    ({ id, name: id.split('::').pop()!, shortName: id.split('::').pop()!, kind, layer: 'implementation', construct, file: 'a.sysml', attributes: {}, ...(id.includes('::') ? { owner: id.slice(0, id.lastIndexOf('::')) } : {}), ...extra } as MemoElement);
const link = (id: string, sourceId: string, targetId: string, rate?: string, type = 'interface'): MemoRelationship =>
    ({ id, shortName: id, type, sourceId, targetId, sourceEnd: '', targetEnd: '', file: '', attributes: rate ? { bitRateBps: rate } : {} } as MemoRelationship);
const type = (name: string, label: string, superType?: string, extra: object = {}) => ({ name, label, superType, layer: 'implementation', construct: 'port def', origin: 'ontology', ...extra });

/**
 * A rig: a board, a disk and two drives of one definition, whose bus port is bound to the chip inside. The board has a
 * connector of two pins, a port with no type stated and one typed by the project straight under the family.
 */
function rig(): MemoModelDTO {
    const elements = [
        at('rig', 'part', 'Assembly'),
        at('rig::board', 'part', 'Assembly'),
        at('rig::board::storage', 'port', 'Usb3Port', { attributes: { maximumBitRateBps: '10 [giga*bit/s]' } }),
        at('rig::board::bus', 'port', 'FieldBusPort'),
        at('rig::board::level', 'port', 'AnalogPort'),
        at('rig::board::panel', 'port', 'DigitalPort'),
        at('rig::board::panel::pin1', 'port', 'DigitalPort'), at('rig::board::panel::pin2', 'port', 'DigitalPort'),
        at('rig::board::spare', 'port', 'PhysicalPort', { attributes: { portKind: 'InterfaceKind::digitalSignal' } }),
        at('rig::board::own', 'port', 'OwnPort'),
        at('rig::board::service', 'port', 'SoftwarePort'),
        at('rig::disk', 'part', 'Disk'), at('rig::disk::data', 'port', 'Usb2Port', { attributes: { maximumBitRateBps: '<BinaryDigitRateValue>' } }),
        at('rig::probe', 'part', 'Probe'), at('rig::probe::level', 'port', 'AnalogPort'),
        at('rig::drive1', 'part', 'Drive'), at('rig::drive2', 'part', 'Drive'),
        at('Drive', 'part', 'Assembly', { isDefinition: true }),
        at('Drive::bus', 'port', 'FieldBusPort'), at('Drive::chip', 'part', 'Chip'), at('Drive::chip::bus', 'port', 'FieldBusPort'),
    ];
    return {
        elements: Object.fromEntries(elements.map(e => [e.id, e])), errors: [],
        relationships: [
            link('storage', 'rig::board::storage', 'rig::disk::data', '400 [mega*bit/s]'),
            link('storageTooFast', 'rig::board::storage', 'rig::disk::data', '5 [giga*bit/s]'),
            link('level', 'rig::board::level', 'rig::probe::level'),
            link('spare', 'rig::board::spare', 'rig::disk::data', undefined, 'connect'),
            link('inner', 'Drive::bus', 'Drive::chip::bus', undefined, 'bind'),
        ],
        registries: {
            relationships: [],
            unitTable: { prefixes: { giga: 1e9, mega: 1e6 }, units: { bit: { factor: 1, powers: { bit: 1 } }, s: { factor: 1, powers: { s: 1 } } }, symbols: { prefixes: { giga: 'G', mega: 'M' }, units: { bit: 'bit', s: 's' } } },
            kinds: [
                type('MemoPort', 'Port'), type('SoftwarePort', 'Software port', 'MemoPort'), type('PhysicalPort', 'Physical port', 'MemoPort'),
                type('AnalogPort', 'Analog port', 'PhysicalPort'),
                type('DigitalPort', 'Digital port', 'PhysicalPort', { attributes: [{ name: 'maximumBitRateBps' }] }),
                type('UsbPort', 'USB port', 'DigitalPort'), type('Usb3Port', 'USB 3 port', 'UsbPort'),
                type('Usb2Port', 'USB 2 port', 'UsbPort', { values: { maximumBitRateBps: '480 [mega*bit/s]' } }),
                type('FieldBusPort', 'Field bus port', 'DigitalPort', { values: { maximumBitRateBps: '100 [mega*bit/s]' } }),
                type('OwnPort', 'Own port', 'PhysicalPort', { origin: 'project' }),
            ],
        },
    } as unknown as MemoModelDTO;
}
const read = (types: PortTypeCount[]) => Object.fromEntries(types.map(t => [t.label, [t.count, ...t.within.map(w => `${w.count} ${w.label}`)]]));

describe('ports by type', () => {
    it('counts each port once: a definition\'s for every usage, a bound pair as the outer one, a connector without its pins', () => {
        const counts = portCounts(rig(), 'rig')!;
        expect(read(counts.types)).toEqual({ Digital: [6, '3 Field bus', '2 USB', '1 Not stated'], Analog: [2], 'Not stated': [2, '1 Digital signal', '1 Not stated'] });
        expect(counts.total).toBe(10);
        expect(counts.types.map(t => t.label)).toEqual(['Digital', 'Analog', 'Not stated']);
        expect(counts.ports.filter(p => p.type === '').map(p => p.portId)).toEqual(['rig::board::spare', 'rig::board::own']);
    });

    it('counts the inner port when the part asked about is the inner one', () => {
        expect(portCounts(rig(), 'Drive::chip')!.total).toBe(1);
    });

    it('counts what belongs to a system as well as what it nests', () => {
        const model = rig();
        model.elements.system = at('system', 'part', 'System');
        (model as { workspaceMembership?: unknown }).workspaceMembership = { workspaces: [{ root: 'system', scope: 'system', name: 'System' }], membership: Object.fromEntries(Object.keys(model.elements).map(id => [id, ['system']])), definitionOf: {} };
        expect(portCounts(model, 'system')!.total).toBe(10);
    });

    it('says nothing when the ontology types no port by a rate', () => {
        const model = rig();
        for (const kind of model.registries!.kinds) kind.attributes = [];
        expect(portCounts(model, 'rig')).toBeUndefined();
        expect(linkSpeeds(model, 'rig')).toEqual([]);
    });
});

describe('link speeds', () => {
    it('gives what a link runs at and its slower port\'s maximum, the digital links first', () => {
        const links = linkSpeeds(rig(), 'rig');
        expect(links.map(l => [l.name, l.digital, l.rate, l.limit, l.limitFromOneEnd, l.tooFast])).toEqual([
            ['spare', true, undefined, '480 Mbit/s', true, undefined],
            ['storage', true, '400 Mbit/s', '480 Mbit/s', undefined, undefined],
            ['storageTooFast', true, '5 Gbit/s', '480 Mbit/s', undefined, true],
            ['level', false, undefined, undefined, undefined, undefined],
        ]);
        expect(links[1].from).toEqual({ portId: 'rig::board::storage', partId: 'rig::board', typeLabel: 'USB 3', maximum: '10 Gbit/s' });
    });

    it('keeps to the links between two parts when two are asked about', () => {
        expect(linkSpeeds(rig(), 'rig::board', 'rig::probe').map(l => l.name)).toEqual(['level']);
    });
});
