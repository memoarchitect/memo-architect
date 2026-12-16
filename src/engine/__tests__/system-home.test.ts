import { describe, expect, it } from 'vitest';
import { compiledExample, compilerConfigured, examplesPresent } from '@memoarchitect/tools/testing';
import { computeWorkspaceMembership, workspaceMembershipToDTO, type KindRegistry, type MemoModel, type WorkspaceScopeKind } from '../index.js';
import { computeSystemHomes, homeOfView, homesToDTO, systemHomeSettings, type HomePackage } from '../model/system-home.js';

type WorkspaceMembership = ReturnType<typeof computeWorkspaceMembership>;

// Where each element and view is listed (plans/memo-one-home-per-system.md). A cell holds an arm and a rover; a
// camera is external, and `Movers` is a virtual system that names the arm and the rover.

const WORKSPACES: { root: string; scope: WorkspaceScopeKind; parents: string[] }[] = [
    { root: 'Cell', scope: 'sos', parents: [] },
    { root: 'Arm', scope: 'system', parents: ['Cell', 'Movers'] },
    { root: 'Rover', scope: 'system', parents: ['Cell', 'Movers'] },
    { root: 'Camera', scope: 'system', parents: [] },
    { root: 'Movers', scope: 'virtual', parents: [] },
];

type Fact = { owner?: string; package?: string; typedBy?: string; in?: string[]; layer?: string; allocatedTo?: string[]; composes?: string[] };

function world(facts: Record<string, Fact>, workspaces = WORKSPACES) {
    const elements = new Map(Object.entries(facts).map(([id, fact]) => [id, { id, name: id, kind: fact.layer ?? '', layer: fact.layer ?? 'logical', owner: fact.owner, package: fact.package ?? '' }]));
    const relationships = Object.entries(facts).flatMap(([sourceId, fact]) => [
        ...(fact.allocatedTo ?? []).map(targetId => ({ type: 'allocatedTo', sourceId, targetId })),
        ...(fact.composes ?? []).map(targetId => ({ type: 'composes', sourceId, targetId })),
    ]);
    const held = (scope: WorkspaceScopeKind) => new Map(Object.entries(facts).map(([id, fact]) =>
        [id, (fact.in ?? []).filter(root => workspaces.find(workspace => workspace.root === root)?.scope === scope)]));
    const model = { elements, relationships } as unknown as MemoModel;
    const membership: WorkspaceMembership = {
        workspaces: workspaces.map(workspace => ({
            ...workspace, members: new Set(Object.keys(facts).filter(id => facts[id].in?.includes(workspace.root))),
        })),
        boundaryReferences: [], systems: held('system'), sos: held('sos'), virtual: held('virtual'),
        shared: [], unassigned: [], unresolvedTypes: [], missingSystem: false,
        definitionOf: new Map(Object.entries(facts).flatMap(([id, fact]) => (fact.typedBy ? [[id, fact.typedBy] as const] : []))),
    };
    return { model, membership };
}

const homes = (facts: Record<string, Fact>, declared?: Parameters<typeof computeSystemHomes>[2], workspaces = WORKSPACES) => {
    const { model, membership } = world(facts, workspaces);
    return computeSystemHomes(model, membership, declared);
};

const PACKAGES: HomePackage[] = [
    { qualifiedName: 'arm_hub', publicImports: ['arm_parts', 'common', 'library_outside'] },
    { qualifiedName: 'arm_parts', publicImports: ['arm_hub'] },
    { qualifiedName: 'rover_hub', publicImports: ['common'] },
    { qualifiedName: 'common' },
];
const systemPackages = { Arm: ['arm_hub'], Rover: ['rover_hub'] };

describe('the home of an element', () => {
    it('follows membership: one constituent, else the system of systems', () => {
        const { elements } = homes({
            alone: { in: ['Arm'] }, withCell: { in: ['Arm', 'Cell', 'Movers'] }, both: { in: ['Arm', 'Rover'] }, cellOnly: { in: ['Cell'] },
            external: { in: ['Camera'] }, armAndExternal: { in: ['Arm', 'Camera'] }, loose: {},
        });
        expect(Object.fromEntries(elements)).toEqual({
            alone: 'Arm', withCell: 'Arm', both: 'Cell', cellOnly: 'Cell', external: 'Camera', armAndExternal: 'Arm',
        });
    });

    it('puts what a constituent owns with it, and its slot with the owner of the slot', () => {
        const { elements } = homes({
            Arm: { in: ['Arm'] }, 'Arm::motor': { owner: 'Arm', in: ['Arm'] },
            cell: { typedBy: 'Cell', in: ['Cell'] }, 'cell::arm': { owner: 'cell', typedBy: 'Arm', in: ['Cell', 'Arm'] },
            'cell::arm::gripper': { owner: 'cell::arm', in: ['Cell'], package: 'common' },
        }, { systemPackages, packages: PACKAGES });
        expect(elements.get('Arm')).toBe('Arm');
        expect(elements.get('Arm::motor')).toBe('Arm');
        expect(elements.get('cell::arm')).toBe('Cell');
        expect(elements.get('cell::arm::gripper')).toBe('Arm');
    });

    it('follows public imports of a declared package, through a cycle, before membership', () => {
        const { elements, packages, warnings } = homes({
            inHub: { package: 'arm_hub' }, imported: { package: 'arm_parts', in: ['Rover'] }, nested: { package: 'arm_parts::inner' },
            claimedTwice: { package: 'common' }, outside: { package: 'library_outside' },
        }, { systemPackages, packages: PACKAGES });
        expect(Object.fromEntries(elements)).toEqual({ inHub: 'Arm', imported: 'Arm', nested: 'Arm', claimedTwice: 'Cell' });
        expect(packages.has('library_outside')).toBe(false);
        expect(warnings).toEqual([]);
    });

    it('lets a link to one system decide before a package of the system of systems, or of two systems', () => {
        const everyone = ['Arm', 'Rover'];
        const { elements } = homes({
            Arm: { in: ['Arm'] }, Rover: { in: ['Rover'] },
            root: { package: 'cell_hub', in: everyone, allocatedTo: ['Arm', 'Rover'], composes: ['grip', 'plan', 'loop'] },
            grip: { package: 'cell_hub', in: everyone, allocatedTo: ['Arm'], composes: ['close'] }, close: { package: 'cell_hub', in: everyone },
            plan: { package: 'cell_hub', in: everyone }, loop: { package: 'cell_hub', in: everyone, composes: ['loop'] },
            cable: { package: 'cell_hub' }, usedByOne: { package: 'common', in: ['Rover'] },
        }, { systemPackages: { ...systemPackages, Cell: ['cell_hub'] }, packages: [...PACKAGES, { qualifiedName: 'cell_hub' }] });
        expect(Object.fromEntries(elements)).toEqual({
            Arm: 'Arm', Rover: 'Rover', root: 'Cell', grip: 'Arm', close: 'Arm', plan: 'Cell', loop: 'Cell', cable: 'Cell', usedByOne: 'Rover',
        });
    });

    it('keeps a package the systems share in the system of systems, with all it publicly imports, however few use it', () => {
        const { elements, packages, warnings } = homes({
            item: { package: 'catalog_item', in: ['Arm'], allocatedTo: ['Arm'] }, nested: { package: 'catalog_item::inner', layer: 'risk', in: ['Arm'] }, own: { in: ['Arm'] },
        }, {
            systemPackages, sharedPackages: ['catalog', 'missing'], systemLayers: { risk: 'system' },
            kinds: { getKind: () => ({ namespace: ['risk'] }) } as unknown as KindRegistry,
            packages: [...PACKAGES, { qualifiedName: 'catalog', publicImports: ['catalog_item', 'library_outside'] }, { qualifiedName: 'catalog_item' }],
        });
        expect(Object.fromEntries(elements)).toEqual({ item: 'Cell', nested: 'Cell', own: 'Arm' });
        expect(packages.get('catalog_item')).toBe('Cell');
        expect(warnings.join('\n')).toMatch(/sharedPackages.*missing/);
    });

    it('puts a layer the project says spans its systems with the system of systems, and never one that is a system\'s', () => {
        const kinds = { getKind: (name: string) => (name === 'risk' ? { namespace: ['assurance', 'risk'] } : undefined) } as unknown as KindRegistry;
        const declared = { systemLayers: { operational: 'sos', assurance: 'system' }, kinds };
        const both = ['Arm', 'Rover'];
        const { elements, warnings } = homes({
            procedure: { layer: 'operational', in: ['Arm'] }, armRisk: { layer: 'risk', package: 'risks', in: ['Arm'] },
            sharedRisk: { layer: 'risk', package: 'risks', in: both }, unclearRisk: { layer: 'risk', package: 'other', in: both },
            cellRisk: { layer: 'risk', package: 'risks', in: ['Cell'] }, part: { in: both },
        }, declared);
        expect(Object.fromEntries(elements)).toEqual({ procedure: 'Cell', armRisk: 'Arm', sharedRisk: 'Arm', cellRisk: 'Arm', part: 'Cell' });
        expect(warnings).toEqual([]);
        expect(homes({ part: {} }, { systemLayers: { logical: 'both', nowhere: 'sos' } }).warnings.join('\n')).toMatch(/logical[\s\S]*nowhere/);
    });

    it('names a settings entry that names nothing, and a virtual system, which is never a home', () => {
        const { packages, warnings } = homes({}, {
            systemPackages: { Ghost: ['arm_hub'], Movers: ['arm_hub'], Arm: ['missing'] }, packages: PACKAGES,
        });
        expect(packages.size).toBe(0);
        expect(warnings).toHaveLength(3);
        expect(warnings.join('\n')).toMatch(/Ghost[\s\S]*Movers[\s\S]*missing/);
    });

    it('treats every system as a constituent when the model has no system of systems', () => {
        const { elements } = homes({ one: { in: ['Arm'] }, two: { in: ['Arm', 'Rover'] } }, undefined,
            [{ root: 'Arm', scope: 'system', parents: [] }, { root: 'Rover', scope: 'system', parents: [] }]);
        expect(Object.fromEntries(elements)).toEqual({ one: 'Arm' });
    });
});

describe('the home of a view', () => {
    const facts: Record<string, Fact> = { a: { in: ['Arm'] }, r: { in: ['Rover'] }, c: { in: ['Cell'] }, x: { in: ['Camera'] }, loose: {} };
    const { model, membership } = world(facts);
    const dto = {
        ...workspaceMembershipToDTO(membership, model),
        ...homesToDTO(computeSystemHomes(model, membership, { systemPackages, packages: PACKAGES })),
    };
    const at = (elementIds: string[], name = 'views') => homeOfView({ elementIds, package: name }, dto);

    it('is what it shows, unless its package says', () => {
        expect(at(['a', 'c', 'x', 'loose'])).toBe('Arm');
        expect(at(['a', 'r'])).toBe('Cell');
        expect(at(['c', 'x'])).toBe('Cell');
        expect(at(['x'])).toBe('Camera');
        expect(at(['loose'])).toBeUndefined();
        expect(at(['a', 'r'], 'arm_parts')).toBe('Arm');
        expect(at(['a'], 'common')).toBe('Arm');
        expect(at(['loose'], 'common')).toBe('Cell');
        expect(homeOfView({ elementIds: ['a'], package: 'arm_parts', matrix: { system: 'Rover' } }, dto)).toBe('Rover');
    });

    it('is the system of systems for a view in a shared package, whatever it shows', () => {
        const shared = { ...workspaceMembershipToDTO(membership, model), ...homesToDTO(computeSystemHomes(model, membership, { sharedPackages: ['common'], packages: PACKAGES })) };
        expect(homeOfView({ elementIds: ['a'], package: 'common' }, shared)).toBe('Cell');
        expect(homeOfView({ elementIds: ['a'], package: 'views' }, shared)).toBe('Arm');
    });

    it('has none when the server sent no homes', () => {
        expect(homeOfView({ elementIds: ['a'] }, workspaceMembershipToDTO(membership, model))).toBeUndefined();
    });
});

describe('the settings of a home', () => {
    it('takes one package or several for a system, and a word for a layer', () => {
        expect(systemHomeSettings({ name: 'cell', systemPackages: { 'systems::Arm': 'arm_hub', 'systems::Rover': ['rover_hub', 'rover_views', 3] } }))
            .toEqual({ systemPackages: { 'systems::Arm': ['arm_hub'], 'systems::Rover': ['rover_hub', 'rover_views'] } });
        expect(systemHomeSettings({ systemLayers: { operational: 'sos', assurance: true } }))
            .toEqual({ systemLayers: { operational: 'sos', assurance: 'true' } });
        expect(systemHomeSettings({ systemPackages: ['arm_hub'] })).toEqual({});
        expect(systemHomeSettings({ sharedPackages: ['catalog', 3] })).toEqual({ sharedPackages: ['catalog'] });
        expect(systemHomeSettings(null)).toEqual({});
    });
});

describe.runIf(compilerConfigured && examplesPresent)('homes on the multi-system example', () => {
    it('gives each system its own parts, and the system of systems what they share', async () => {
        const project = await compiledExample('multi-system');
        const { elements } = computeSystemHomes(project.model, computeWorkspaceMembership(project.model, project.registries!));
        const homeOf = (name: string) => {
            const element = [...project.model.elements.values()].find(candidate => candidate.shortName === name)!;
            return elements.get(element.id)?.split('::').pop();
        };
        expect(homeOf('mapEngine')).toBe('NavigationSystem');
        expect(homeOf('sensorHub')).toBe('PerceptionSystem');
        expect(homeOf('PointCloud')).toBe('RoboticCell');
        expect(homeOf('navigation')).toBe('RoboticCell');
        expect(homeOf('PerceptionToNavigationIcd')).toBe('RoboticCell');
    });
});
