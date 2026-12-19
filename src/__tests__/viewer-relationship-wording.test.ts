import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// The viewer is one HTML file, so read its relationship table and heading function straight from it.
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const html = readFileSync(resolve(ROOT, 'viewer/index.html'), 'utf8');
const block = html.slice(html.indexOf('const REL={'), html.indexOf('\n', html.indexOf('const relPhrase=')));
type Row = [string, string, string, string];
// eslint-disable-next-line @typescript-eslint/no-implied-eval
const { REL, relPhrase } = new Function('human', `${block}; return { REL, relPhrase };`)((k: string) => k) as {
    REL: Record<string, Row>;
    relPhrase: (kind: string, out: boolean) => string;
};

// Every [kind, direction] that reads as the given phrase, for one column pair (0/1 headings, 2/3 sentences).
function sharers(col: 0 | 2): Map<string, { kind: string; out: boolean }[]> {
    const by = new Map<string, { kind: string; out: boolean }[]>();
    for (const [kind, row] of Object.entries(REL)) {
        for (const out of [true, false]) {
            const phrase = row[col + (out ? 0 : 1)];
            (by.get(phrase) ?? by.set(phrase, []).get(phrase)!).push({ kind, out });
        }
    }
    return by;
}

// Kinds that are one relationship under two names: the cyber one is a derivesFrom whose source is a threat or risk.
const ALIASES = [['derivesFrom', 'derivesCyberRequirement']];

describe('viewer relationship wording', () => {
    it('gives every kind a heading and a sentence in both directions', () => {
        for (const [kind, row] of Object.entries(REL)) {
            expect(row, kind).toHaveLength(4);
            for (const phrase of row) expect(phrase, kind).toMatch(/\S/);
        }
    });

    it('does not list a hazard’s requirement beside its sequence of events', () => {
        // HZ-001 derivesFrom a requirement (hazard is the source) and tracesRisk to its sequence of events.
        expect(relPhrase('derivesFrom', true)).not.toBe(relPhrase('tracesRisk', true));
        expect(relPhrase('derivesFrom', true)).toBe('Basis for');
        expect(relPhrase('derivesFrom', false)).toBe('Derived from');
        expect(relPhrase('tracesRisk', true)).toBe('Leads to');
    });

    it('reads each kind from its stored source to its target, as the ontology declares the ends', () => {
        // Validates: validationTarget (source) to validationCase (target).
        expect(REL.validates.slice(0, 2)).toEqual(['Validated by', 'Validates']);
        // CrossesTrustBoundary: boundary (source) to crossingItem (target).
        expect(REL.crossesTrustBoundary.slice(0, 2)).toEqual(['Crossed by', 'Crosses']);
        // AppliesInContext: useContext (source) to subjectElement (target).
        expect(REL.appliesInContext.slice(0, 2)).toEqual(['Context for', 'Used in context']);
        // A variant edge runs from the variation point (source) to the variant (target).
        expect(REL.variant.slice(0, 2)).toEqual(['Has variant', 'Variant of']);
    });

    it('lets two kinds share a phrase only when one is the other’s inverse', () => {
        for (const col of [0, 2] as const) {
            for (const [phrase, uses] of sharers(col)) {
                for (const a of uses) {
                    for (const b of uses) {
                        if (a.kind === b.kind) continue;
                        const ra = REL[a.kind], rb = REL[b.kind];
                        const inverse = a.out !== b.out && ra[col] === rb[col + 1] && ra[col + 1] === rb[col];
                        const alias = ALIASES.some(pair => pair.includes(a.kind) && pair.includes(b.kind));
                        expect(inverse || alias, `"${phrase}" is used by ${a.kind} and ${b.kind}`).toBe(true);
                    }
                }
            }
        }
    });
});
