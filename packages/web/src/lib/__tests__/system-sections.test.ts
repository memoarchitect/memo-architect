import { describe, expect, it } from 'vitest';
import type { DiagramDTO, WorkspaceMembershipDTO } from '@engine/browser';
import { featureViewpointsAmong } from '../feature-viewpoints';
import { interfaceHome, type SavedInterfaces } from '../interfaces-page';
import { listsBySystem, systemSections } from '../system-sections';

const membership: WorkspaceMembershipDTO = {
    workspaces: [
        { root: 'plant::Pump', scope: 'system', name: 'Pump' }, { root: 'plant::Boiler', scope: 'system', name: 'Boiler' },
        { root: 'plant::Movers', scope: 'virtual', name: 'Movers' }, { root: 'plant::Plant', scope: 'sos', name: 'Plant' },
    ],
    membership: {}, shared: [], unassigned: [], definitionOf: {}, missingSystem: false, home: {},
};

describe('what each system has', () => {
    it('puts the system of systems first, systems by name, a removed system under its id, and the rest last', () => {
        const sections = systemSections(
            [['a', 'plant::Pump'], ['b', ''], ['c', 'plant::Boiler'], ['d', 'plant::Pump'], ['e', 'plant::Plant'], ['f', 'plant::Gone'], ['g', undefined]],
            ([, root]) => root, membership,
        );
        expect(sections.map(section => [section.label, section.items.map(([id]) => id)])).toEqual([
            ['Plant', ['e']], ['Boiler', ['c']], ['Pump', ['a', 'd']], ['plant::Gone', ['f']], ['Uncategorized', ['b', 'g']],
        ]);
    });

    it('makes no section for a system with nothing, and names the rest as asked', () => {
        expect(systemSections([], () => undefined, membership)).toEqual([]);
        expect(systemSections([1], () => undefined, undefined, 'Global').map(section => section.label)).toEqual(['Global']);
        expect(systemSections([1], () => 'plant::valve', membership, undefined, () => 'Valve')[0].label).toBe('Valve');
    });

    it('needs two real systems, and homes, to list by system', () => {
        const only = (...names: string[]) => ({ ...membership, workspaces: membership.workspaces.filter(w => names.includes(w.name)) });
        expect(listsBySystem(membership)).toBe(true);
        expect(listsBySystem(only('Pump', 'Movers'))).toBe(false);
        expect(listsBySystem({ ...membership, home: undefined })).toBe(false);
        expect(listsBySystem(undefined)).toBe(false);
    });
});

describe('feature viewpoints among some of the views', () => {
    const view = (id: string) => ({ id }) as DiagramDTO;
    const all = {
        featureSpecific: new Set(['v1', 'v2']),
        features: [{ featureId: 'f', label: 'F', diagrams: [view('v1'), view('v2')] }, { featureId: 'bare', label: 'Bare', diagrams: [] }],
    };

    it('lists a feature with the views it has here, and an empty one only where it belongs', () => {
        const here = featureViewpointsAmong(all, [view('v2'), view('v3')], () => false);
        expect(here.features.map(f => [f.featureId, f.diagrams.map(d => d.id)])).toEqual([['f', ['v2']]]);
        expect(here.featureSpecific.has('v1')).toBe(true);
        expect(featureViewpointsAmong(all, [], id => id === 'bare').features.map(f => f.featureId)).toEqual(['bare']);
    });
});

describe('the system an interface question is listed under', () => {
    const homes = { ...membership, home: { motor: 'plant::Pump', seal: 'plant::Pump', burner: 'plant::Boiler' } };
    const asks = (of: string, other?: string, systemId?: string) =>
        interfaceHome({ source: 'document', doc: { systemId }, query: { of, with: other } } as unknown as SavedInterfaces, homes);

    it('is that of its parts, the system of systems between two, and what its document says first', () => {
        expect(asks('motor')).toBe('plant::Pump');
        expect(asks('motor', 'seal')).toBe('plant::Pump');
        expect(asks('motor', 'burner')).toBe('plant::Plant');
        expect(asks('motor', 'burner', 'plant::Boiler')).toBe('plant::Boiler');
        expect(asks('unknown')).toBeUndefined();
    });
});
