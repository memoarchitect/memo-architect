// The colour of an item: five families, one hue each, the same colour wherever the item is shown.
import { describe, expect, it } from 'vitest';
import { itemColor, itemTones, familyShade, type ItemFamily } from '../lib/item-colors';
import { NAV_ENTRIES } from '../navigation/nav-sections';
import { VIEW_KIND_META, DIAGRAM_TYPE_META } from '../constants';

const FAMILIES: ItemFamily[] = ['architecture', 'assurance', 'information', 'tools', 'app'];
const shades = (family: ItemFamily) => new Set(Array.from({ length: 12 }, (_, index) => familyShade(family, index)));

const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

describe('item colours', () => {
    it('keeps a white icon readable on every shade', () => {
        for (const family of FAMILIES) for (const shade of shades(family)) expect(1.05 / (luminance(shade) + 0.05), `${family} ${shade}`).toBeGreaterThanOrEqual(4.5);
    });

    it('gives the layers their own shades of one colour', () => {
        const layers = ['layer:layerContext', 'clinical', 'operational', 'functional', 'explore-home', 'layer:layerLogical', 'software', 'hardware'].map(id => itemColor(id));
        expect(new Set(layers).size).toBe(layers.length);
        expect(layers.every(color => shades('architecture').has(color))).toBe(true);
        expect(itemColor('soup')).toBe(itemColor('software'));
    });

    it('colours an item alike under its menu id and its navigation id', () => {
        for (const [menu, nav] of [['viewpoints', 'diagram'], ['review', 'review-dashboard'], ['suspect', 'suspect-links'], ['projects', 'change'], ['diff', 'model-diff'], ['home', 'dashboard']]) {
            expect(NAV_ENTRIES.some(entry => entry.id === nav)).toBe(true);
            expect(itemColor(nav)).toBe(itemColor(menu));
        }
    });

    it('colours views as information from the model', () => {
        for (const meta of [...Object.values(VIEW_KIND_META), ...Object.values(DIAGRAM_TYPE_META)]) expect(shades('information').has(meta.color)).toBe(true);
    });

    it('starts the tones of a page at its own colour, and puts an unlisted layer in the family given', () => {
        expect(itemTones('hardware')).toHaveProperty('--item-0', itemColor('hardware'));
        expect(itemColor('layer:projectLayer', 'assurance')).toBe(itemColor('assurance'));
    });
});
