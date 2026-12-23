// The colour of an item shows its group, and is the same wherever the item is shown.
import { describe, expect, it } from 'vitest';
import { groupColors, itemColor, type ItemGroup } from '../lib/item-colors';
import { NAV_ENTRIES } from '../navigation/nav-sections';
import { VIEW_KIND_META, DIAGRAM_TYPE_META } from '../constants';

const GROUPS: ItemGroup[] = ['behavioral', 'structural', 'software', 'hardware', 'assurance', 'information', 'tools', 'app'];
const ASSURANCE = ['risk', 'requirements', 'layer:disciplineHumanFactors', 'verification'];

const linear = (hex: string) => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
/** OKLab, where a distance is close to the difference a person sees. */
const lab = (hex: string) => {
    const [r, g, b] = linear(hex);
    const [l, m, s] = [0.4122 * r + 0.5363 * g + 0.0515 * b, 0.2119 * r + 0.6807 * g + 0.1074 * b, 0.0883 * r + 0.2817 * g + 0.63 * b].map(Math.cbrt);
    return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
};

/** How different two colours look. */
const apart = (one: string, other: string) => { const from = lab(other); return Math.hypot(...lab(one).map((value, axis) => value - from[axis])); };
const steps = (colors: string[]) => colors.slice(1).map((color, at) => apart(colors[at], color));

describe('item colours', () => {
    it('keeps a white icon readable on every colour', () => {
        for (const group of GROUPS) for (const color of groupColors(group)) {
            const [r, g, b] = linear(color);
            expect(1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05), `${group} ${color}`).toBeGreaterThanOrEqual(3);
        }
    });

    it('varies the items of a group less than it sets the groups apart', () => {
        for (const group of GROUPS.filter(group => group !== 'assurance')) {
            const [base, ...variations] = groupColors(group);
            for (const color of variations) expect(apart(base, color), `${group} ${color}`).toBeLessThan(0.06);
            for (const other of GROUPS.filter(other => other !== group)) expect(apart(base, groupColors(other)[0]), `${group} ${other}`).toBeGreaterThan(0.09);
        }
    });

    it('sets neighbours in architecture and in assurance a similar step apart', () => {
        const architecture = steps((['behavioral', 'structural', 'software', 'hardware'] as const).map(group => groupColors(group)[0]));
        const assurance = steps(ASSURANCE.map(id => itemColor(id)));
        expect(Math.max(...assurance)).toBeLessThanOrEqual(Math.max(...architecture));
        expect(Math.min(...assurance)).toBeGreaterThan(0.04);
    });

    it('gives each item a colour of its group', () => {
        for (const id of ['software', 'ui-screens', 'soup', 'cybersecurity', 'sbom']) expect(groupColors('software')).toContain(itemColor(id));
        for (const id of ['layer:layerContext', 'clinical', 'operational', 'functions']) expect(groupColors('behavioral')).toContain(itemColor(id));
        expect(itemColor('layer:projectLayer', 'structural')).toBe(groupColors('structural')[0]);
    });

    it('colours an item alike under its menu id and its navigation id', () => {
        for (const [menu, nav] of [['viewpoints', 'diagram'], ['review', 'review-dashboard'], ['suspect', 'suspect-links'], ['projects', 'change'], ['diff', 'model-diff'], ['home', 'dashboard']]) {
            expect(NAV_ENTRIES.some(entry => entry.id === nav)).toBe(true);
            expect(itemColor(nav)).toBe(itemColor(menu));
        }
    });

    it('colours views as information from the model', () => {
        for (const meta of [...Object.values(VIEW_KIND_META), ...Object.values(DIAGRAM_TYPE_META)]) expect(groupColors('information')).toContain(meta.color);
    });
});
