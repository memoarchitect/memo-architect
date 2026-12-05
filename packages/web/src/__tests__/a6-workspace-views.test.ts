import { describe, expect, it } from 'vitest';
import type { MemoElement, MemoModelDTO, WorkspaceMembershipDTO } from '@memoarchitect/tools/browser';
import { allocationFilter, nextAllocationFilter, partitionsOf, sharedIds } from '../lib/explorer-modes';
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
};
const model = {
    elements: Object.fromEntries(elements.map(e => [e.id, e])), relationships: [], errors: [], workspaceMembership: membership,
} as unknown as MemoModelDTO;
const byId = (id: string) => model.elements[id];

describe('explorer modes', () => {
    const at = (id: string, mode: Parameters<typeof partitionsOf>[1]['mode'], workspace: string | null = null) =>
        partitionsOf(byId(id), { mode, membership, workspace })?.map(group => group.id);

    it('lists a shared element under every system that holds it, and flags it Shared', () => {
        expect(at('Isolation', 'system')).toEqual(['ws:Mapping', 'ws:Recording']);
        expect(sharedIds(membership).has('Isolation')).toBe(true);
        expect(sharedIds(membership).has('Mapping')).toBe(false);
    });

    it('orders the system of systems first and leaves an orphan Unassigned', () => {
        const rank = (id: string) => partitionsOf(byId(id), { mode: 'system', membership, workspace: null })![0].rank;
        expect(rank('Lab')).toBeLessThan(rank('Mapping'));
        expect(at('stray', 'system')).toEqual(['unassigned']);
    });

    it('shows only the chosen workspace in a workspace', () => {
        expect(at('Isolation', 'system', 'Recording')).toEqual(['ws:Recording']);
    });

    it('lists by type in layer mode: an element no system holds gets no group of its own', () => {
        expect(at('stray', 'layer', 'Lab')).toBeUndefined();
        expect(at('stray', 'layer', null)).toBeUndefined();
        expect(at('Mapping', 'layer', 'Lab')).toBeUndefined();
    });

    it('splits definitions from usages', () => {
        expect(at('Mapping', 'definitionUsage')).toEqual(['definitions']);
        expect(at('Mapping::engine', 'definitionUsage')).toEqual(['usages']);
    });

    it('groups by top-level package', () => {
        expect(partitionsOf(el('x', { package: 'pump::sub' }), { mode: 'package', membership, workspace: null })![0].id).toBe('pkg:pump');
        expect(partitionsOf(el('y'), { mode: 'package', membership, workspace: null })![0].label).toBe('(no package)');
    });

    it('leaves a model with no System to the layers', () => {
        expect(partitionsOf(byId('Lab'), { mode: 'system', membership: { ...membership, missingSystem: true }, workspace: null })).toBeUndefined();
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
