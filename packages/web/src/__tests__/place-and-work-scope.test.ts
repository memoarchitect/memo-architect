import { describe, expect, it } from 'vitest';
import type { MemoModelDTO } from '@memoarchitect/tools/browser';
import { placeOf } from '../navigation/nav-sections';
import { inWorkScope } from '../lib/workspace-scope';

describe('placeOf: the menu names the place a page is in', () => {
    it("keeps the mode's name on an element opened from it", () => {
        expect(placeOf({ type: 'scenario-editor' }, 'scenario')?.label).toBe('Use Cases');
        expect(placeOf({ type: 'element-detail', elementId: 'x' } as never, 'scenario')?.label).toBe('Use Cases');
    });
    it('names a mode several entries share by their section, opening it without a domain', () => {
        const place = placeOf({ type: 'welcome' }, 'catalog');
        expect(place?.label).toBe('Model Explorer');
        expect(place?.target).toEqual({ mode: 'catalog' });
    });
    it('names a page by its own entry, and a sub-page by the entry it belongs to', () => {
        expect(placeOf({ type: 'interfaces' }, 'catalog')?.label).toBe('Interfaces');
        expect(placeOf({ type: 'dhf-document' } as never, 'dhf')?.label).toBe('Documents');
    });
});

describe('inWorkScope: clinical work shows for every system', () => {
    const element = (id: string) => ({ id, name: id, kind: 'UseCase', attributes: {} });
    const full = { elements: { clinical: element('clinical'), mine: element('mine'), other: element('other') },
        relationships: [], operationalLevels: { clinical: 'clinical', mine: 'operational', other: 'operational' } } as unknown as MemoModelDTO;
    const scoped = { ...full, elements: { mine: full.elements.mine } } as MemoModelDTO;
    it("shows clinical work and the system's own, not another system's", () => {
        expect(['clinical', 'mine', 'other'].filter(id => inWorkScope(full, scoped, id))).toEqual(['clinical', 'mine']);
    });
});
