// ─── Primitives are presentation only ────────────────────────────────────────
//
// `components/ui/` holds the building blocks every page shares (docs/design/frontend-architecture.md).
// A primitive takes props and renders: it does not read the store, the SysML model or the registry,
// and it does not decide what SysML means. The moment one does, it can only be used where that model
// is, and the next page copies it instead of reusing it. This keeps them reusable, and keeps them
// using the design tokens rather than colours of their own.
// ─────────────────────────────────────────────────────────────────────────────

import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const dir = resolve(__dirname, '..', 'components', 'ui');
const primitives = readdirSync(dir).filter(name => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name));

// What a primitive may not import: the store, the model's types and tools, and model interpretation.
const FORBIDDEN = [/['"]@memoarchitect\/tools/, /['"](\.\.\/)+store\//, /['"](\.\.\/)+lib\//, /['"](\.\.\/)+navigation\//];

describe('components/ui', () => {
    it('has primitives to check', () => {
        expect(primitives.length).toBeGreaterThan(0);
    });

    it('imports nothing from the store, the model or its interpretation', () => {
        const offending = primitives.flatMap(name => {
            const imports = readFileSync(join(dir, name), 'utf8').split('\n').filter(line => /^\s*import\b/.test(line));
            return imports.filter(line => FORBIDDEN.some(pattern => pattern.test(line))).map(line => `${name}: ${line.trim()}`);
        });
        expect(offending).toEqual([]);
    });

    it('takes its colours from the design tokens, not hex literals', () => {
        const offending = primitives.filter(name => /['"]#[0-9A-Fa-f]{3,8}['"]/.test(readFileSync(join(dir, name), 'utf8')));
        expect(offending).toEqual([]);
    });
});
