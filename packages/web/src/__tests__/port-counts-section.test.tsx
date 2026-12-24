// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { MemoModelDTO } from '@engine/browser';
import { PortCountsSection } from '../components/PortCountsSection';
import { renderer, type Rendered } from '../test-support/render';

let page: Rendered;
beforeEach(() => { page = renderer(); });
afterEach(() => { page.close(); });

const at = (id: string, name: string, construct: string, kind: string, owner?: string, attributes = {}) => ({ id, name, construct, kind, owner, attributes, layer: 'implementation', file: 'a.sysml' });
const type = (name: string, label: string, superType?: string, extra = {}) => ({ name, label, superType, construct: 'port def', origin: 'ontology', layer: 'implementation', ...extra });
const model = {
    elements: Object.fromEntries([
        at('rig', 'Rig', 'part', 'Assembly'), at('board', 'Board', 'part', 'Assembly', 'rig'), at('disk', 'Disk', 'part', 'Assembly', 'rig'),
        at('usb', 'Storage', 'port', 'UsbPort', 'board'), at('data', 'Data', 'port', 'UsbPort', 'disk'),
        at('spare', 'Spare', 'port', 'PhysicalPort', 'board', { portKind: 'InterfaceKind::fluidic' }),
    ].map(e => [e.id, e])),
    relationships: [{ id: 'l', shortName: 'storageLink', type: 'interface', sourceId: 'usb', targetId: 'data', attributes: { bitRateBps: '400 [mega*bit/s]' } }],
    registries: {
        relationships: [], unitTable: { prefixes: { mega: 1e6 }, units: { bit: { factor: 1, powers: {} }, s: { factor: 1, powers: {} } }, symbols: { prefixes: { mega: 'M' }, units: { bit: 'bit', s: 's' } } },
        kinds: [type('MemoPort', 'Port'), type('PhysicalPort', 'Physical port', 'MemoPort'), type('DigitalPort', 'Digital port', 'PhysicalPort', { attributes: [{ name: 'maximumBitRateBps' }] }), type('UsbPort', 'USB port', 'DigitalPort', { values: { maximumBitRateBps: '480 [mega*bit/s]' } })],
    },
} as unknown as MemoModelDTO;

it('shows the ports by type and the speed of each link, and lists the ports behind a number', async () => {
    const onOpen = vi.fn();
    page.show(<PortCountsSection model={model} part="rig" onOpen={onOpen} />);
    expect([...page.container.querySelectorAll('.uc-kpi')].map(kpi => kpi.textContent)).toEqual(['2Digital2 USB', '1Type not stated1 Fluidic']);
    expect([...page.container.querySelectorAll('tbody td')].map(cell => cell.textContent)).toEqual(['storageLink', 'Board, USBStorage, up to 480 Mbit/s', 'Disk, USBData, up to 480 Mbit/s', '400 Mbit/s', '480 Mbit/s']);
    await page.press('1Type not stated1 Fluidic');
    await page.press('Spare');
    expect(onOpen).toHaveBeenCalledWith('spare');
});

it('draws nothing for a part with no hardware ports', () => {
    page.show(<PortCountsSection model={{ ...model, elements: { rig: model.elements.rig }, relationships: [] }} part="rig" onOpen={() => undefined} />);
    expect(page.container.textContent).toBe('');
});
