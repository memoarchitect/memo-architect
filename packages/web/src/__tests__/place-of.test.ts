import { describe, expect, it } from 'vitest';
import { placeOf } from '../navigation/nav-sections';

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
