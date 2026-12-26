// The colour for words: any colour, deepened until it reads. Pure arithmetic on a hex colour, so a piece that knows
// nothing of the model can use it; what colour a thing is comes from `element-colors.ts`.

const WHITE = [1, 1, 1], linear = (value: number) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
const luminance = ([r, g, b]: number[]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
const mix = (from: number[], to: number[], share: number) => from.map((value, at) => value * (1 - share) + to[at] * share);
/** The strongest tint of its own colour that a word is drawn on: a selected or counted row. */
const TINT = 0.15;
const inks = new Map<string, string>();

/**
 * The colour for words in `color`, on white or on a pale tint of it, and for a fill with white words on it: the
 * colour itself where that reads (4.5:1), else the nearest deeper shade that does.
 */
export function inkColor(color: string): string {
    const known = inks.get(color);
    if (known) return known;
    if (!/^#[0-9a-f]{6}$/i.test(color)) return color;
    const rgb = [1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16) / 255);
    const ground = luminance(mix(WHITE, rgb, TINT)) + 0.05;
    let ink = rgb;
    for (let share = 0; ground / (luminance(ink) + 0.05) < 4.5; share += 0.02) ink = mix(rgb, [0, 0, 0], share);
    const hex = ink === rgb ? color : `#${ink.map(value => Math.floor(value * 255).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
    inks.set(color, hex);
    return hex;
}
