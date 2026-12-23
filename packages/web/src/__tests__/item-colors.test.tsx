// The colour of an item shows its group: one colour per group, the same wherever the item is shown.
import { describe, expect, it } from 'vitest';
import { itemColor, type ItemGroup } from '../lib/item-colors';
import { NAV_ENTRIES } from '../navigation/nav-sections';
import { VIEW_KIND_META, DIAGRAM_TYPE_META } from '../constants';

const GROUPS: ItemGroup[] = ['behavioral', 'structural', 'software', 'hardware', 'requirements', 'risk', 'humanFactors', 'verification', 'information', 'tools', 'app'];

const linear = (hex: string) => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
/** OKLab, where a distance is close to the difference a person sees. */
const lab = (hex: string) => {
    const [r, g, b] = linear(hex);
    const [l, m, s] = [0.4122 * r + 0.5363 * g + 0.0515 * b, 0.2119 * r + 0.6807 * g + 0.1074 * b, 0.0883 * r + 0.2817 * g + 0.63 * b].map(Math.cbrt);
    return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
};

describe('item colours', () => {
    it('keeps a white icon readable on every colour', () => {
        for (const group of GROUPS) {
            const [r, g, b] = linear(itemColor(group));
            expect(1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05), group).toBeGreaterThanOrEqual(3);
        }
    });

    it('gives every group a clearly different colour', () => {
        for (const [at, group] of GROUPS.entries()) for (const other of GROUPS.slice(at + 1)) {
            const from = lab(itemColor(other));
            expect(Math.hypot(...lab(itemColor(group)).map((value, axis) => value - from[axis])), `${group} ${other}`).toBeGreaterThan(0.09);
        }
    });

    it('gives the items of a group one colour', () => {
        for (const id of ['ui-screens', 'soup', 'cybersecurity', 'sbom']) expect(itemColor(id)).toBe(itemColor('software'));
        for (const id of ['layer:layerContext', 'clinical', 'operational', 'functions']) expect(itemColor(id)).toBe(itemColor('behavioral'));
        expect(itemColor('layer:projectLayer', 'structural')).toBe(itemColor('structural'));
    });

    it('colours an item alike under its menu id and its navigation id', () => {
        for (const [menu, nav] of [['viewpoints', 'diagram'], ['review', 'review-dashboard'], ['suspect', 'suspect-links'], ['projects', 'change'], ['diff', 'model-diff'], ['home', 'dashboard']]) {
            expect(NAV_ENTRIES.some(entry => entry.id === nav)).toBe(true);
            expect(itemColor(nav)).toBe(itemColor(menu));
        }
    });

    it('colours views as information from the model', () => {
        for (const meta of [...Object.values(VIEW_KIND_META), ...Object.values(DIAGRAM_TYPE_META)]) expect(meta.color).toBe(itemColor('information'));
    });
});
