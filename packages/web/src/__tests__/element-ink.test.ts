// Words in an element's or a layer's colour are readable, whatever colour the ontology gives it.
import { expect, it } from 'vitest';
import { groupColors } from '../lib/item-colors';
import { inkColor } from '../lib/element-colors';

const channels = (hex: string) => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255);
const luminance = (rgb: number[]) => {
    const [r, g, b] = rgb.map(value => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const COLORS = (['behavioral', 'structural', 'software', 'hardware', 'assurance', 'information', 'tools', 'app'] as const).flatMap(groupColors);

it('reads on white and on the tint of its own colour that a row has', () => {
    for (const color of [...COLORS, '#FACC15', '#FFFFFF']) {
        const tint = channels(color).map(value => value * 0.15 + 0.85), ink = luminance(channels(inkColor(color))) + 0.05;
        expect((luminance(tint) + 0.05) / ink, color).toBeGreaterThanOrEqual(4.5);
        expect(1.05 / ink, color).toBeGreaterThanOrEqual(4.5);
    }
});

it('keeps a colour that already reads, and one it cannot measure', () => {
    expect(inkColor('#1F2937')).toBe('#1F2937');
    expect(inkColor('var(--color-text)')).toBe('var(--color-text)');
});
