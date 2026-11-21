// ─── One palette, read from the model ─────────────────────────────────────────
//
// An element is drawn in its kind's colour and a layer in the ontology's, both
// answered by `lib/element-colors.ts` from the model. A view that keeps its own
// table of kind or layer colours disagrees with every other view the moment
// either changes — which is how three palettes came to colour one layer three
// ways. This keeps any such table from coming back.
// ─────────────────────────────────────────────────────────────────────────────

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(__dirname, '..');
const sources = (dir: string, out: string[] = []): string[] => {
    for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) { if (name !== '__tests__' && name !== 'node_modules') sources(full, out); }
        else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(full);
    }
    return out;
};

// Names a kind or layer palette keys by: a table with several of them mapped to colours is a palette.
const KEYS = ['operational', 'functional', 'logical', 'software', 'hardware', 'physical', 'requirements', 'risk', 'verification',
    'Requirement', 'Hazard', 'LogicalComponent', 'SoftwareComponent', 'SystemFunction', 'HardwareComponent', 'UseCase'];
const entry = new RegExp(`['"]?(${KEYS.join('|')})['"]?\\s*:\\s*['"]#[0-9A-Fa-f]{3,8}['"]`, 'g');

describe('element and layer colours', () => {
    it('come from lib/element-colors, never from a table a view keeps', () => {
        const palettes = sources(root).filter(file => !file.endsWith('lib/element-colors.ts'))
            .map(file => ({ file: relative(root, file), text: readFileSync(file, 'utf8') }))
            .filter(({ text }) => /\bLAYER_COLORS\b/.test(text) || (text.match(entry)?.length ?? 0) >= 3)
            .map(({ file }) => file);
        expect(palettes).toEqual([]);
    });
});
