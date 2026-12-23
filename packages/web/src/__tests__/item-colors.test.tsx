// The colour of an item: five families, one colour each, the same colour wherever the item is shown.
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
        for (const family of FAMILIES) for (const shade of shades(family)) expect(1.05 / (luminance(shade) + 0.05), `${family} ${shade}`).toBeGreaterThanOrEqual(3);
    });

    it('gives neighbouring items of a family clearly different shades', () => {
        const lab = (hex: string) => {
            const [r, g, b] = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
            const [l, m, s] = [0.4122 * r + 0.5363 * g + 0.0515 * b, 0.2119 * r + 0.6807 * g + 0.1074 * b, 0.0883 * r + 0.2817 * g + 0.63 * b].map(Math.cbrt);
            return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
        };
        const menu = ['layer:layerContext', 'clinical', 'operational', 'functional', 'functions', 'explore-home', 'layer:layerLogical', 'interfaces', 'software', 'ui-screens', 'soup', 'cybersecurity', 'sbom', 'hardware', 'bom'].map(id => itemColor(id));
        expect(menu.every(color => shades('architecture').has(color))).toBe(true);
        for (let at = 1; at < menu.length; at++) expect(Math.hypot(...lab(menu[at]).map((value, axis) => value - lab(menu[at - 1])[axis])), `${menu[at - 1]} ${menu[at]}`).toBeGreaterThan(0.06);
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
