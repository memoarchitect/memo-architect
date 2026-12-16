import { describe, expect, it } from 'vitest';
import type { MemoElement, MemoModelDTO, WorkspaceMembershipDTO } from '@engine/browser';
import { allocationFilter, defaultExplorerMode, nextAllocationFilter, partitionOf, sharedIds } from '../lib/explorer-modes';
import { computeExplorerGroupTree } from '../components/ExplorerPanel';
import { childrenOf, definitionSubtree, drillTarget, navigatorRoots } from '../lib/system-navigator';

// A small copy of E0's shape: a lab (SoS) made of a mapping system and a recording system, a part
// two systems share, and the clinical use case that includes each system's own.
const el = (id: string, extra: Partial<MemoElement> = {}): MemoElement =>
    ({ id, name: id, kind: 'LogicalComponent', construct: 'part', layer: 'logical', file: 'm.sysml', attributes: {}, ...extra }) as MemoElement;

const elements: MemoElement[] = [
    el('Lab', { isDefinition: true }), el('Lab::mapping', { owner: 'Lab' }), el('Lab::recording', { owner: 'Lab' }),
    el('Mapping', { isDefinition: true }), el('Mapping::isolation', { owner: 'Mapping' }), el('Mapping::engine', { owner: 'Mapping' }),
    el('Recording', { isDefinition: true }), el('Recording::isolation', { owner: 'Recording' }),
    el('Isolation', { isDefinition: true }),
    el('Mapping::port', { owner: 'Mapping', construct: 'port' }),
    el('Dangling', { owner: 'Mapping' }),
    el('ucProcedure', { construct: 'use case', kind: 'UseCase' }), el('ucMap', { construct: 'use case', kind: 'UseCase' }),
    el('ucRecord', { construct: 'use case', kind: 'UseCase' }), el('ucStandalone', { construct: 'use case', kind: 'UseCase' }),
    el('stray', { isDefinition: true }),
];
const membership: WorkspaceMembershipDTO = {
    workspaces: [
        { root: 'Lab', scope: 'sos', name: 'Lab' }, { root: 'Mapping', scope: 'system', name: 'Mapping' },
        { root: 'Recording', scope: 'system', name: 'Recording' },
    ],
    membership: {
        Lab: ['Lab'], 'Lab::mapping': ['Lab'], 'Lab::recording': ['Lab'], ucProcedure: ['Lab'],
        Mapping: ['Mapping'], 'Mapping::isolation': ['Mapping'], 'Mapping::engine': ['Mapping'], ucMap: ['Mapping'],
        Recording: ['Recording'], 'Recording::isolation': ['Recording'], ucRecord: ['Recording'], ucStandalone: ['Recording'],
        Isolation: ['Mapping', 'Recording'],
    },
    shared: ['Isolation'],
    unassigned: ['stray'],
    definitionOf: {
        'Lab::mapping': 'Mapping', 'Lab::recording': 'Recording', 'Mapping::isolation': 'Isolation',
        'Recording::isolation': 'Isolation', 'Mapping::engine': 'Isolation',
    },
    missingSystem: false,
    home: {
        Lab: 'Lab', 'Lab::mapping': 'Lab', Mapping: 'Mapping', 'Mapping::isolation': 'Mapping', ucMap: 'Mapping',
        Recording: 'Recording', ucRecord: 'Recording', Isolation: 'Lab',
    },
};
const model = {
    elements: Object.fromEntries(elements.map(e => [e.id, e])), relationships: [], errors: [], workspaceMembership: membership,
} as unknown as MemoModelDTO;
const byId = (id: string) => model.elements[id];

describe('explorer modes', () => {
    const at = (id: string, mode: Parameters<typeof partitionOf>[1]['mode']) => partitionOf(byId(id), { mode, membership })?.id;

    it('lists a shared element once, at its home, and flags it Shared', () => {
        expect(at('Isolation', 'system')).toBe('ws:Lab');
        expect(at('ucMap', 'system')).toBe('ws:Mapping');
        expect(sharedIds(membership).has('Isolation')).toBe(true);
        expect(sharedIds(membership).has('Mapping')).toBe(false);
    });

    it('orders the system of systems first and leaves what has no home Uncategorized, last', () => {
        const rank = (id: string) => partitionOf(byId(id), { mode: 'system', membership })!.rank;
        expect(rank('Lab')).toBeLessThan(rank('Mapping'));
        expect(rank('Mapping')).toBeLessThan(rank('stray'));
        expect(partitionOf(byId('stray'), { mode: 'system', membership })!.label).toBe('Uncategorized');
    });

    it('lists by type in layer mode: an element no system holds gets no group of its own', () => {
        expect(at('stray', 'layer')).toBeUndefined();
        expect(at('Mapping', 'layer')).toBeUndefined();
    });

    it('splits definitions from usages', () => {
        expect(at('Mapping', 'definitionUsage')).toBe('definitions');
        expect(at('Mapping::engine', 'definitionUsage')).toBe('usages');
    });

    it('groups by top-level package', () => {
        expect(partitionOf(el('x', { package: 'pump::sub' }), { mode: 'package', membership })!.id).toBe('pkg:pump');
        expect(partitionOf(el('y'), { mode: 'package', membership })!.label).toBe('(no package)');
    });

    it('leaves a model with no System, or only one, to the layers', () => {
        const one = { ...membership, workspaces: membership.workspaces.filter(workspace => workspace.root === 'Mapping') };
        expect(partitionOf(byId('Lab'), { mode: 'system', membership: { ...membership, missingSystem: true } })).toBeUndefined();
        expect(partitionOf(byId('Mapping'), { mode: 'system', membership: one })).toBeUndefined();
        expect(defaultExplorerMode(one)).toBe('layer');
        expect(defaultExplorerMode(undefined)).toBe('layer');
        expect(defaultExplorerMode(membership)).toBe('system');
    });

    it('lists what one system has of a tree that spans systems under that system', () => {
        const tree = { top: 'Lab', map: 'Mapping', mapDetail: 'Mapping', record: 'Recording', loose: undefined } as Record<string, string | undefined>;
        const composes = [['top', 'map'], ['map', 'mapDetail'], ['top', 'record'], ['map', 'loose']]
            .map(([sourceId, targetId]) => ({ type: 'composes', sourceId, targetId }));
        const home = Object.fromEntries(Object.entries(tree).filter((entry): entry is [string, string] => Boolean(entry[1])));
        const listed = (splitNesting: boolean) => Object.fromEntries(computeExplorerGroupTree(
            Object.keys(tree).map(id => el(id)), '', [], [], [], undefined, composes, [],
            { partition: element => partitionOf(element, { mode: 'system', membership: { ...membership, home } }), splitNesting, packageFolders: false },
        ).map(entry => [entry.group.label, entry.subGroups.flatMap(sub => [...sub.kinds.values()].flat().map(node => node.name))]));
        expect(listed(true)).toEqual({ Lab: ['top'], Mapping: ['map'], Recording: ['record'] });
        expect(listed(false)).toEqual({ Lab: ['top'] });
    });

    it('keeps the system groups when the explorer is open on one domain, with only what that domain holds', () => {
        const tree = (domain?: string) => computeExplorerGroupTree(
            Object.values(model.elements), '', [], [], [], undefined, [], [],
            { partition: element => partitionOf(element, { mode: 'system', membership }), domain },
        ).map(entry => entry.group.id);
        expect(tree()).toEqual(['mode:ws:Lab', 'mode:ws:Mapping', 'mode:ws:Recording', 'mode:uncategorized']);
        expect(tree('assurance')).toEqual([]);
    });
});

describe('allocation filter', () => {
    it('lists everything, only what a system holds, or only what none holds', () => {
        expect(['Isolation', 'stray', 'Lab'].filter(id => allocationFilter(id, membership, 'all'))).toEqual(['Isolation', 'stray', 'Lab']);
        expect(['Isolation', 'stray', 'Lab'].filter(id => allocationFilter(id, membership, 'allocated'))).toEqual(['Isolation', 'Lab']);
        expect(['Isolation', 'stray', 'Lab'].filter(id => allocationFilter(id, membership, 'unallocated'))).toEqual(['stray']);
    });

    it('lists everything when the model has no membership', () => {
        expect(allocationFilter('stray', undefined, 'allocated')).toBe(true);
    });

    it('steps all, allocated, not allocated, and back', () => {
        expect(nextAllocationFilter('all')).toBe('allocated');
        expect(nextAllocationFilter('allocated')).toBe('unallocated');
        expect(nextAllocationFilter('unallocated')).toBe('all');
    });
});

describe('system navigator', () => {
    it('starts at the system of systems, or at the chosen system', () => {
        expect(navigatorRoots(model, null).map(n => n.id)).toEqual(['Lab']);
        expect(navigatorRoots(model, 'Recording').map(n => n.id)).toEqual(['Recording']);
    });

    it('drills from the SoS to a leaf component through three definitions', () => {
        const lab = navigatorRoots(model, null)[0];
        expect(lab.hasChildren).toBe(true);
        const mapping = childrenOf(model, lab.id).find(n => n.id === 'Lab::mapping')!;
        expect(mapping.into).toBe('Mapping');
        const isolation = childrenOf(model, mapping.id).find(n => n.id === 'Mapping::isolation')!;
        expect(isolation.into).toBe('Isolation');
        // The leaf: a definition with no parts, and ports are not parts.
        expect(isolation.hasChildren).toBe(false);
        expect(childrenOf(model, isolation.id)).toEqual([]);
        expect(childrenOf(model, 'Mapping').map(n => n.id)).not.toContain('Mapping::port');
    });

    it('treats a usage whose type is not in the model as a leaf', () => {
        expect(drillTarget(model, 'Dangling')).toBeUndefined();
        expect(childrenOf(model, 'Dangling')).toEqual([]);
    });
});

describe('what drilling into a usage has to draw', () => {
    it('is the definition and everything it owns, at any depth, and not the definition\'s neighbours', () => {
        const model = { elements: Object.fromEntries(elements.map(e => [e.id, e])) } as unknown as MemoModelDTO;
        expect(definitionSubtree(model, 'Mapping').sort()).toEqual(
            ['Dangling', 'Mapping', 'Mapping::engine', 'Mapping::isolation', 'Mapping::port']);
        expect(definitionSubtree(model, 'Isolation')).toEqual(['Isolation']);
    });
});
