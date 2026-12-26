// @vitest-environment jsdom
//
// The Software and Hardware pages list a family's parts whether or not the model links them to a system, and the
// bills of materials count each part once for each usage.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { MemoModelDTO } from '@engine/browser';
import { forgetTileViews } from '../lib/tile-view';
import { familyParts } from '../lib/part-families';
import { hardwareBill, softwareBill } from '../lib/hierarchy-explore';
import { useModelStore } from '../store/model-store';
import { PartFamilyHome } from '../views/PartFamilyHome';
import { BillOfMaterials } from '../views/BillOfMaterials';

const el = (id: string, kind: string, name: string, more = {}) => ({ id, kind, name, construct: 'part', attributes: {}, ...more });
const link = (type: string, sourceId: string, targetId: string) => ({ id: `${type}:${sourceId}:${targetId}`, type, sourceId, targetId });
const kind = (name: string, label: string, superType?: string) => ({ name, label, superType, construct: 'part def' });
const model = {
    elements: Object.fromEntries([
        el('arm', 'System', 'Arm'),
        el('app', 'SoftwareSystem', 'Arm software'), el('motion', 'SoftwareModule', 'Motion', { owner: 'app' }), el('screen', 'UIElement', 'Start button', { owner: 'motion' }),
        el('tool', 'SoftwareModule', 'Build tool'), el('Library', 'SOUPSoftwareModule', 'Library', { isDefinition: true }), el('png', 'SOUPSoftwareModule', 'libpng'), el('zlib', 'SOUPSoftwareModule', 'zlib', { attributes: { supplier: 'Example supplier' } }),
        el('runtime', 'ContainerRuntime', 'Controller runtime'),
        el('Board', 'HardwareAssembly', 'Control board', { isDefinition: true, attributes: { partNumber: 'PN-1' } }),
        el('cabinet', 'HardwareAssembly', 'Cabinet'), el('left', 'HardwareAssembly', 'left', { owner: 'cabinet' }), el('right', 'HardwareAssembly', 'right', { owner: 'cabinet' }),
        el('cpu', 'ProcessingNode', 'Controller CPU'), el('cable', 'Cable', 'Cable'),
        el('sbom', 'SoftwareBillOfMaterials', 'Release SBOM'), el('entry', 'SBOMEntry', 'entry', { owner: 'sbom', attributes: { componentName: 'zlib', version: '1.3' } }),
    ].map(item => [item.id, item])),
    relationships: [link('composes', 'app', 'motion'), link('composes', 'motion', 'screen'), link('composes', 'cabinet', 'left'), link('composes', 'cabinet', 'right'),
        link('composes', 'sbom', 'entry'), link('realizedBy', 'arm', 'app'), link('deployedOn', 'runtime', 'cpu')],
    diagrams: [],
    registries: { kinds: [kind('System', 'System'), kind('SoftwareElement', 'Software element'), kind('SoftwareSystem', 'Software system', 'SoftwareElement'), kind('SoftwareModule', 'Software module', 'SoftwareElement'),
        kind('SOUPSoftwareModule', 'SOUP', 'SoftwareModule'), kind('UIElement', 'UI element', 'SoftwareElement'), kind('RuntimeEnvironment', 'Runtime environment'), kind('ContainerRuntime', 'Container runtime', 'RuntimeEnvironment'),
        kind('PhysicalElement', 'Physical element'), kind('HardwareAssembly', 'Hardware assembly', 'PhysicalElement'), kind('Cable', 'Cable', 'PhysicalElement'), kind('ProcessingNode', 'Processing node', 'PhysicalElement'),
        kind('SoftwareBillOfMaterials', 'Software bill of materials'), kind('SBOMEntry', 'SBOM entry')], relationships: [{ name: 'deployedOn', label: 'Deployed on' }] },
    workspaceMembership: { workspaces: [{ root: 'arm', scope: 'system', name: 'Arm' }], membership: {}, definitionOf: { left: 'Board', right: 'Board', png: 'Library', zlib: 'Library' }, unassigned: [] },
} as unknown as MemoModelDTO;
const ids = Object.keys(model.elements);
const names = (parts: { element: { name: string } }[]) => parts.map(part => part.element.name);

const original = useModelStore.getState();
let root: Root | undefined, host: HTMLDivElement, at = '';
function Where() { const { pathname, search } = useLocation(); at = pathname + search; return null; }
beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    useModelStore.setState({ model, connected: false, guide: { steps: [], methodologies: [], roleViews: [], layers: [
        { name: 'layerImplementation', label: 'Implementation', treeKinds: ['PhysicalElement', 'SoftwareElement'] }, { name: 'layerRealization', label: 'Realization', placedBy: ['deployedOn'] }] } as never });
    host = document.createElement('div'); document.body.append(host);
});
afterEach(() => { forgetTileViews(); act(() => root?.unmount()); root = undefined; host.remove(); useModelStore.setState(original, true); vi.unstubAllGlobals(); });
const render = (page: React.ReactNode) => { root = createRoot(host); act(() => root!.render(<MemoryRouter>{page}<Where /></MemoryRouter>)); };

it('reads each family from its own top parts, with SOUP and screens left to their pages', () => {
    const software = familyParts(model, 'software', ['deployedOn']), hardware = familyParts(model, 'hardware', ['deployedOn']);
    expect(names(software.trees)).toEqual(['Arm software']);
    expect(software.trees[0].notes).toEqual(['Realizes Arm']);
    expect(names(software.trees[0].children())).toEqual(['Motion']);
    expect(names(software.others)).toEqual(['Build tool']);
    expect(software.realization.map(part => [part.element.name, part.notes])).toEqual([['Controller runtime', ['Deployed on Controller CPU']]]);
    // No hardware is linked to a system here, and the definition with usages is not listed beside them.
    expect(names(hardware.trees)).toEqual(['Cabinet']);
    expect(names(hardware.others)).toEqual(['Cable']);
    expect(names(hardware.realization[0].children())).toEqual(['Controller runtime']);
});

it('shows a hardware system as a tree before it has parts', () => {
    const pump = el('pumpHardware', 'HardwareSystem', 'Pump hardware');
    const early = { ...model, elements: { ...model.elements, pumpHardware: pump }, registries: { ...model.registries, kinds: [...model.registries!.kinds, kind('HardwareSystem', 'Hardware system', 'HardwareAssembly')] } } as unknown as MemoModelDTO;
    expect(names(familyParts(early, 'hardware', ['deployedOn']).trees)).toEqual(['Cabinet', 'Pump hardware']);
});

it('calls a hardware system typed by a definition of the project a hardware system', () => {
    const probe = el('probe', 'ProbeAssembly', 'Probe');
    const typed = { ...model, elements: { ...model.elements, probe }, registries: { ...model.registries, kinds: [...model.registries!.kinds,
        kind('HardwareSystem', 'Hardware system', 'HardwareAssembly'), kind('ProbeAssembly', 'Probe assembly', 'HardwareSystem')] } } as unknown as MemoModelDTO;
    useModelStore.setState({ model: typed });
    render(<PartFamilyHome family="hardware" />);
    expect(host.textContent).toContain('Hardware system');
    expect(host.textContent).not.toContain('Probe assembly');
    expect(host.textContent).toContain('Hardware assembly');
});

it('counts usages in a bill, not the definition as well, and keeps SOUP items of one definition apart', () => {
    const board = hardwareBill(model, ids).find(row => row.targetId === 'Board')!;
    expect([board.name, board.qty, board.attributes.partNumber]).toEqual(['Control board', 2, 'PN-1']);
    expect(hardwareBill(model, ids).map(row => row.name)).toEqual(['Cabinet', 'Cable', 'Control board', 'Controller CPU']);
    expect(softwareBill(model, ids).map(row => [row.name, row.qty])).toEqual([['Arm software', 1], ['Build tool', 1], ['libpng', 1], ['Motion', 1], ['zlib', 1]]);
});

it('opens Software on its tree, and leads to a part and to the layers', () => {
    render(<PartFamilyHome family="software" />);
    expect(host.querySelector('h1')!.textContent).toBe('Software');
    expect([...host.querySelectorAll('.ui-shelf-title')].map(item => item.textContent)).toEqual(['Implementation', 'Other software', 'Realization']);
    act(() => [...host.querySelectorAll<HTMLButtonElement>('.wr-link')].find(item => item.textContent === 'Open Realization')!.click());
    expect(at).toBe('/method/layerRealization');
    act(() => host.querySelector<HTMLButtonElement>('.dt-card--top')!.click());
    expect(at).toBe('/explore?node=app');
});

it('shows only declared SoftwareBillOfMaterials entries on SBOM (separate from SOUP and internal modules)', () => {
    render(<BillOfMaterials family="software" />);
    expect([...host.querySelectorAll('.pf-section h2')].map(item => item.textContent)).toEqual(['Release SBOM']);
    const tables = [...host.querySelectorAll('table')];
    expect(tables).toHaveLength(1);
    const listed = [...tables[0].querySelectorAll('tbody tr td:first-child')].map(cell => cell.textContent);
    expect(listed).toEqual(['zlib']);
});

it('scopes logical architecture by SoS and concrete system without flattening across systems', () => {
    const sosModel = {
        elements: Object.fromEntries([
            el('sos', 'SystemOfSystems', 'Therapy Platform'),
            el('pump', 'System', 'Infusion Pump System'),
            el('pumpSub', 'Subsystem', 'Delivery Subsystem'),
            el('pumpValve', 'LogicalComponent', 'Valve Controller'),
            el('mon', 'System', 'Patient Monitor System'),
            el('monSub', 'Subsystem', 'Alarm Subsystem'),
            el('sosShared', 'LogicalComponent', 'Platform Bus'),
        ].map(item => [item.id, item])),
        relationships: [
            link('composes', 'sos', 'pump'),
            link('composes', 'sos', 'mon'),
            link('composes', 'sos', 'sosShared'),
            link('composes', 'pump', 'pumpSub'),
            link('composes', 'pumpSub', 'pumpValve'),
            link('composes', 'mon', 'monSub'),
        ],
        diagrams: [],
        registries: {
            kinds: [
                kind('LogicalElement', 'Logical element'),
                kind('SystemOfSystems', 'System of systems', 'LogicalElement'),
                kind('System', 'System', 'LogicalElement'),
                kind('Subsystem', 'Subsystem', 'LogicalElement'),
                kind('LogicalComponent', 'Logical component', 'LogicalElement'),
            ],
            relationships: [],
        },
        workspaceMembership: {
            workspaces: [
                { root: 'sos', scope: 'sos', name: 'Therapy Platform' },
                { root: 'pump', scope: 'system', name: 'Infusion Pump System' },
                { root: 'mon', scope: 'system', name: 'Patient Monitor System' },
            ],
            home: {
                sos: 'sos',
                sosShared: 'sos',
                pump: 'pump',
                pumpSub: 'pump',
                pumpValve: 'pump',
                mon: 'mon',
                monSub: 'mon',
            },
            membership: {},
            definitionOf: {},
            unassigned: [],
        },
    } as unknown as MemoModelDTO;

    // SoS view: shows SoS with its direct constituent systems & SoS-level parts, NOT internal system parts.
    const sosView = familyParts(sosModel, 'logical', [], 'sos');
    expect(names(sosView.trees)).toEqual(['Therapy Platform']);
    expect(names(sosView.trees[0].children())).toEqual(['Infusion Pump System', 'Patient Monitor System', 'Platform Bus']);
    expect(sosView.trees[0].children().find(c => c.element.id === 'pump')!.children()).toEqual([]);
    expect(sosView.others).toEqual([]);

    // Concrete System view: shows only that system's logical hierarchy, never other systems or SoS.
    const pumpView = familyParts(sosModel, 'logical', [], 'pump');
    expect(names(pumpView.trees)).toEqual(['Infusion Pump System']);
    expect(names(pumpView.trees[0].children())).toEqual(['Delivery Subsystem']);
    expect(names(pumpView.trees[0].children()[0].children())).toEqual(['Valve Controller']);
    expect(pumpView.others).toEqual([]);

    // PartFamilyHome for logical defaults to the SoS scope and renders the SystemSelect picker.
    useModelStore.setState({ model: sosModel });
    render(<PartFamilyHome family="logical" />);
    expect(host.querySelector('h1')!.textContent).toBe('Logical');
    expect(host.textContent).toContain('Therapy Platform');
    expect(host.textContent).toContain('Infusion Pump System');
    expect(host.textContent).not.toContain('Valve Controller');
    expect(host.textContent).not.toContain('Alarm Subsystem');
});

it('scopes software by SoS and concrete system by default when workspace homes exist', () => {
    const swModel = {
        elements: Object.fromEntries([
            el('sos', 'SystemOfSystems', 'Therapy Platform'),
            el('pump', 'System', 'Infusion Pump System'),
            el('mon', 'System', 'Patient Monitor System'),
            el('platformSw', 'SoftwareSystem', 'Platform Software'),
            el('platformCore', 'SoftwareModule', 'Sync Service'),
            el('pumpSw', 'SoftwareSystem', 'Pump Firmware'),
            el('pumpMod', 'SoftwareModule', 'Dose Loop'),
            el('monSw', 'SoftwareSystem', 'Monitor App'),
            el('monMod', 'SoftwareModule', 'Alarm Engine'),
        ].map(item => [item.id, item])),
        relationships: [
            link('composes', 'sos', 'pump'),
            link('composes', 'sos', 'mon'),
            link('composes', 'platformSw', 'platformCore'),
            link('composes', 'pumpSw', 'pumpMod'),
            link('composes', 'monSw', 'monMod'),
            link('realizedBy', 'sos', 'platformSw'),
            link('realizedBy', 'pump', 'pumpSw'),
            link('realizedBy', 'mon', 'monSw'),
        ],
        diagrams: [],
        registries: {
            kinds: [
                kind('SystemOfSystems', 'System of systems'),
                kind('System', 'System'),
                kind('SoftwareElement', 'Software element'),
                kind('SoftwareSystem', 'Software system', 'SoftwareElement'),
                kind('SoftwareModule', 'Software module', 'SoftwareElement'),
            ],
            relationships: [],
        },
        workspaceMembership: {
            workspaces: [
                { root: 'sos', scope: 'sos', name: 'Therapy Platform' },
                { root: 'pump', scope: 'system', name: 'Infusion Pump System' },
                { root: 'mon', scope: 'system', name: 'Patient Monitor System' },
            ],
            home: {
                sos: 'sos',
                platformSw: 'sos',
                platformCore: 'sos',
                pump: 'pump',
                pumpSw: 'pump',
                pumpMod: 'pump',
                mon: 'mon',
                monSw: 'mon',
                monMod: 'mon',
            },
            membership: {},
            definitionOf: {},
            unassigned: [],
        },
    } as unknown as MemoModelDTO;

    // SoS software scope shows only SoS-level platform software, not constituent systems' software.
    const sosSw = familyParts(swModel, 'software', [], 'sos');
    expect(names(sosSw.trees)).toEqual(['Platform Software']);
    expect(names(sosSw.trees[0].children())).toEqual(['Sync Service']);

    // Concrete system software scope shows only that system's software.
    const pumpSw = familyParts(swModel, 'software', [], 'pump');
    expect(names(pumpSw.trees)).toEqual(['Pump Firmware']);
    expect(names(pumpSw.trees[0].children())).toEqual(['Dose Loop']);

    // PartFamilyHome for software defaults to the active SoS/system scope instead of flattening all systems.
    useModelStore.setState({ model: swModel });
    render(<PartFamilyHome family="software" />);
    expect(host.querySelector('h1')!.textContent).toBe('Software');
    expect(host.textContent).toContain('Platform Software');
    expect(host.textContent).not.toContain('Pump Firmware');
    expect(host.textContent).not.toContain('Monitor App');
});
