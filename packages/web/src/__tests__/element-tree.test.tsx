// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { DecompositionTree, GrowingTree, type DecompositionNode, type TreeGrowth } from '../components/ui/DecompositionTree';
import { breakdownCards, breakdownGrowth, breakdownNodes, readBreakdown } from '../lib/breakdown';
import { allocationUsage, functionGrowth } from '../lib/function-growth';
import { writeFunctionalWork } from '../lib/functional-authoring';
import { startTree } from '../views/templates/start-tree';
import { declareInPart } from '../views/templates/declare-in-part';
import { useModelStore } from '../store/model-store';

vi.mock('../lib/functional-authoring', async original => ({ ...await original<object>(), writeFunctionalWork: vi.fn(async () => 'new') }));
vi.mock('../views/templates/start-tree', async original => ({ ...await original<object>(), startTree: vi.fn(async () => ({ id: 'new' })) }));
vi.mock('../views/templates/declare-in-part', () => ({ declareInPart: vi.fn(async () => ({ id: 'new' })) }));

const kind = (name: string, superType?: string, construct = 'part def', isAbstract = false) => ({ name, label: name, layer: 'x', construct, superType, isAbstract, namespace: [], origin: 'ontology' });
const part = (id: string, of: string, owner?: string, isDefinition = false) => [id, { id, name: id.split('::').at(-1)!, kind: of, construct: 'part', layer: 'x', file: 'm.sysml', package: 'm', attributes: {}, owner, isDefinition }];
const action = (id: string, parentAction?: string) => [id, { id, name: id, kind: 'SystemFunction', construct: 'action', layer: 'x', file: 'm.sysml', package: 'm', attributes: {}, parentAction }];
const link = (type: string, sourceId: string, targetId: string) => ({ id: `${type}:${sourceId}:${targetId}`, type, kind: type, sourceId, targetId });

/** A system used three times: the family's own part holds its subsystem, and a catalogue lists it. */
const model = () => ({
    revision: 'r1', diagrams: [], packages: [], viewpoints: [],
    elements: Object.fromEntries([
        part('PumpSystem', 'System', undefined, true), part('EmptySystem', 'System', undefined, true), part('family', 'SystemOfSystems'),
        part('family::pump', 'PumpSystem', 'family'), part('Pumps::pump', 'PumpSystem', 'Pumps'), part('Pumps', 'System', undefined, true), part('family::empty', 'EmptySystem', 'family'),
        part('family::pump::drive', 'Subsystem', 'family::pump'), part('family::pump::drive::motor', 'LogicalComponent', 'family::pump::drive'),
        part('pumpSoftware', 'SoftwareSystem'), part('pumpSoftware::control', 'SoftwareItem', 'pumpSoftware'),
        action('deliver'), action('measure', 'deliver'),
    ]),
    relationships: [
        link('composes', 'family::pump', 'family::pump::drive'), link('composes', 'family::pump::drive', 'family::pump::drive::motor'), link('composes', 'pumpSoftware', 'pumpSoftware::control'),
        link('realizedBy', 'family::pump', 'pumpSoftware'), link('allocatedTo', 'deliver', 'family::pump'), link('allocatedTo', 'measure', 'family::pump'), link('composes', 'deliver', 'measure'),
    ],
    registries: { relationships: [], kinds: [
        kind('MemoPart'), kind('LogicalComponent', 'MemoPart'), kind('System', 'LogicalComponent'), kind('SystemOfSystems', 'LogicalComponent'), kind('Subsystem', 'LogicalComponent'),
        kind('PumpSystem', 'System'), kind('EmptySystem', 'System'), kind('SoftwareElement', 'MemoPart', 'part def', true), kind('SoftwareSystem', 'SoftwareElement'), kind('SoftwareItem', 'SoftwareElement'),
        kind('PhysicalElement', 'MemoPart', 'part def', true), kind('PhysicalAssembly', 'PhysicalElement'), kind('HardwareSystem', 'PhysicalAssembly'), kind('MemoFunction', undefined, 'action def'), kind('SystemFunction', 'MemoFunction', 'action def'),
    ] },
    workspaceMembership: {
        workspaces: [{ root: 'PumpSystem', scope: 'system' }, { root: 'EmptySystem', scope: 'system' }, { root: 'Pumps', scope: 'virtual' }],
        definitionOf: { 'Pumps::pump': 'PumpSystem', 'family::pump': 'PumpSystem', 'family::empty': 'EmptySystem' },
        membership: { 'family::pump': ['PumpSystem'], 'family::empty': ['EmptySystem'] },
    },
}) as any;

beforeEach(() => useModelStore.setState({ guide: { layers: [{ name: 'functional', tasks: [
    { kind: 'decomposition', allocationKinds: [] }, { kind: 'decomposition', allocationKinds: ['System', 'SystemOfSystems', 'LogicalComponent'] }, { kind: 'realization', allocationKinds: ['SoftwareComponent'] },
] }] } as any }));
afterEach(() => { vi.clearAllMocks(); });

describe('what a Breakdown reads and adds', () => {
    it('reads the parts of a system from its usage, at every level', () => {
        const nodes = breakdownNodes(readBreakdown(model(), 'PumpSystem', 'logical'));
        expect(nodes).toEqual([{ id: 'family::pump::drive', label: 'drive', children: [{ id: 'family::pump::drive::motor', label: 'motor', children: [] }] }]);
    });

    it('reads software from what realizes the system, and lists it with the parts the page knew', () => {
        const breakdown = readBreakdown(model(), 'PumpSystem', 'software');
        expect(breakdownNodes(breakdown).map(node => [node.id, node.children?.map(child => child.id)])).toEqual([['pumpSoftware', ['pumpSoftware::control']]]);
        expect(breakdownCards(model(), breakdown, []).map(card => [card.targetId, card.childCount])).toEqual([['pumpSoftware', 1]]);
        expect(breakdownCards(model(), breakdown, breakdownCards(model(), breakdown, []))).toHaveLength(1);
    });

    it('starts hardware beside a system that has none, linked to it', async () => {
        const breakdown = readBreakdown(model(), 'EmptySystem', 'hardware');
        const growth = breakdownGrowth(model(), 'EmptySystem', 'hardware', breakdown);
        expect(growth.kindsFor(undefined).map(item => item.name)).toEqual(['HardwareSystem']);
        await growth.add('Main assembly', undefined);
        expect(startTree).toHaveBeenCalledWith('EmptySystem', 'Main assembly', expect.objectContaining({ name: 'HardwareSystem' }));
    });

    it('offers a logical component first, not a system, when no kind is shared', () => {
        const kinds = model();
        kinds.registries.kinds = [...kinds.registries.kinds.filter((item: any) => item.name !== 'LogicalComponent'), kinds.registries.kinds.find((item: any) => item.name === 'LogicalComponent')];
        expect(breakdownGrowth(kinds, 'PumpSystem', 'logical', readBreakdown(kinds, 'PumpSystem', 'logical')).kindsFor(undefined)[0].name).toBe('LogicalComponent');
    });

    it('offers general kinds first under a part, and no system top there', () => {
        const under = model();
        under.elements.rig = { ...under.elements.pumpSoftware, id: 'rig', name: 'rig', shortName: 'rig', kind: 'HardwareSystem' };
        const growth = breakdownGrowth(under, 'rig', 'hardware', readBreakdown(under, 'rig', 'hardware'));
        expect(growth.kindsFor('rig').map(item => item.name)).toEqual(['PhysicalAssembly']);
    });

    it('offers no second software system: new software goes under the one there is', () => {
        const growth = breakdownGrowth(model(), 'PumpSystem', 'software', readBreakdown(model(), 'PumpSystem', 'software'));
        expect(growth.kindsFor(undefined)).toEqual([]);
        expect(growth.kindsFor('pumpSoftware')).not.toEqual([]);
    });

    it('puts a new logical part beside the ones the system has, not in its definition', async () => {
        const breakdown = readBreakdown(model(), 'PumpSystem', 'logical');
        const growth = breakdownGrowth(model(), 'PumpSystem', 'logical', breakdown);
        await growth.add('Sensing', undefined, 'Subsystem');
        expect(declareInPart).toHaveBeenCalledWith('family::pump', 'part', 'Sensing', expect.objectContaining({ name: 'Subsystem' }));
        await growth.add('Gear', 'family::pump::drive', 'LogicalComponent');
        expect(declareInPart).toHaveBeenLastCalledWith('family::pump::drive', 'part', 'Gear', expect.objectContaining({ name: 'LogicalComponent' }));
    });
});

describe('what the function tree adds', () => {
    it('allocates to the usage the functions already go to, else the one beside it', () => {
        expect(allocationUsage(model(), 'PumpSystem')).toBe('family::pump');
        expect(allocationUsage(model(), 'EmptySystem')).toBe('family::empty');
    });

    it('writes a child with its allocation, and the first function of an empty system with no parent', async () => {
        await functionGrowth(model(), 'PumpSystem', 'PumpSystem', false)!.add('Filter', 'measure');
        expect(writeFunctionalWork).toHaveBeenCalledWith({ workspace: 'PumpSystem', operation: 'system-function', parentFunctionId: 'measure', componentId: 'family::pump' }, 'Filter');
        await functionGrowth(model(), 'EmptySystem', 'EmptySystem', false)!.add('Show state', undefined);
        expect(writeFunctionalWork).toHaveBeenLastCalledWith({ workspace: 'EmptySystem', operation: 'system-function', componentId: 'family::empty' }, 'Show state');
    });

    it('puts a subfunction added on a function\'s page where that function is allocated', async () => {
        await functionGrowth(model(), 'measure', 'PumpSystem', true)!.add('Filter', undefined);
        expect(writeFunctionalWork).toHaveBeenCalledWith({ workspace: 'PumpSystem', operation: 'system-function', parentFunctionId: 'measure', componentId: 'family::pump' }, 'Filter');
    });

    it('offers nothing until the method has been read', () => {
        useModelStore.setState({ guide: null } as any);
        expect(functionGrowth(model(), 'PumpSystem', 'PumpSystem', false)).toBeUndefined();
    });
});

describe('the tree', () => {
    const branches: DecompositionNode[] = [{ id: 'a', label: 'Deliver', children: [{ id: 'b', label: 'Measure', children: [] }] }];
    const growth = (add: TreeGrowth['add']): TreeGrowth => ({ one: 'function', kindsFor: () => [{ name: 'SystemFunction', label: 'Function' }], add });
    let root: Root, host: HTMLDivElement;
    const show = (tree: ReactElement) => act(async () => root.render(tree));
    const button = (name: string) => [...host.querySelectorAll('button')].find(item => (item.getAttribute('aria-label') ?? item.textContent) === name)!;
    const press = (name: string) => act(async () => button(name).click());
    const type = (value: string) => act(async () => {
        const input = host.querySelector('input')!;
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    beforeEach(() => { (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true; host = document.body.appendChild(document.createElement('div')); root = createRoot(host); });
    afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

    it('adds a child to any box and shows it once the model holds it', async () => {
        let done!: (id: string) => void;
        const add = vi.fn(() => new Promise<string>(resolve => { done = resolve; }));
        await show(<GrowingTree rootLabel="Pump" branches={branches} growth={growth(add)} onSelect={() => {}} />);
        await press('Add a function to Measure');
        expect(host.querySelector('input')!.getAttribute('aria-label')).toBe('New function in Measure');
        await type('Filter'); await press('Add');
        expect(add).toHaveBeenCalledWith('Filter', 'b', 'SystemFunction');
        expect(host.querySelector('[role=status]')!.textContent).toContain('Saving Filter…');
        expect(button('Add a function to Pump').disabled).toBe(true);
        await show(<GrowingTree rootLabel="Pump" branches={[{ ...branches[0], children: [{ id: 'b', label: 'Measure', children: [{ id: 'c', label: 'Filter' }] }] }]} growth={growth(add)} onSelect={() => {}} />);
        await act(async () => done('c'));
        expect(host.querySelector('[role=treeitem][aria-label=Filter]')!.className).toContain('gt-box--added');
    });

    it('says why a function was not saved', async () => {
        await show(<GrowingTree rootLabel="Pump" branches={[]} growth={growth(async () => { throw new Error('The source is read-only.'); })} empty="No functions yet." onSelect={() => {}} />);
        expect(host.textContent).toContain('No functions yet.');
        await press('Add a function to Pump'); await type('Filter'); await press('Add');
        expect(host.querySelector('[role=alert]')!.textContent).toBe('The source is read-only.');
    });

    it('only reads without growth, folds a box, and opens a large tree at its first level', async () => {
        const many = Array.from({ length: 20 }, (_, i) => ({ id: `t${i}`, label: `Top ${i}`, children: [{ id: `c${i}`, label: `Child ${i}` }] }));
        const onSelect = vi.fn();
        await show(<GrowingTree rootLabel="Pump" branches={many} onSelect={onSelect} />);
        expect(host.querySelector('button[aria-label^=Add]')).toBeNull();
        expect(host.textContent).not.toContain('Child 3');
        await press('Show the 1 under Top 3'); await press('Child 3');
        expect(onSelect).toHaveBeenCalledWith('c3');
        await press('Hide the 20 under Pump');
        expect(host.textContent).not.toContain('Top 3');
        await press('Show the 20 under Pump');
        expect(host.textContent).toContain('Top 3');
    });

    it('collapses and expands DecompositionTree at root, branch, and nested child levels', async () => {
        const nested: DecompositionNode[] = [{
            id: 'hw', label: 'Catheter', children: [{
                id: 'tip', label: 'Distal Tip', children: [{ id: 'elec', label: 'Electrode' }],
            }],
        }];
        await show(<DecompositionTree rootLabel="Hardware" branches={nested} onSelect={() => {}} />);
        expect(host.textContent).toContain('Electrode');
        await press('Hide the 1 under Distal Tip');
        expect(host.textContent).not.toContain('Electrode');
        expect(host.textContent).toContain('Distal Tip');
        await press('Hide the 1 under Catheter');
        expect(host.textContent).not.toContain('Distal Tip');
        await press('Hide the 1 under Hardware');
        expect(host.textContent).not.toContain('Catheter');
        await press('Show the 1 under Hardware');
        expect(host.textContent).toContain('Catheter');
        await press('Show the 1 under Catheter');
        expect(host.textContent).toContain('Distal Tip');
        await press('Show the 1 under Distal Tip');
        expect(host.textContent).toContain('Electrode');
    });
});
