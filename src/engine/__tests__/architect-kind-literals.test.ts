// A page that asks for a kind the ontology does not declare finds nothing in every model, with no error.
// Every kind name written in a `kindConformsTo` call in the web sources must be declared,
// by the ontology.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compiledExample, compilerConfigured, examplesPresent } from '@memoarchitect/tools/testing';

const web = resolve(__dirname, '../../../packages/web/src');

function sources(dir: string): string[] {
    return readdirSync(dir).flatMap(name => {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) return name === '__tests__' || name === 'node_modules' ? [] : sources(path);
        return /(?<!\.test)\.tsx?$/.test(name) ? [path] : [];
    });
}

describe.runIf(compilerConfigured && examplesPresent && existsSync(web))('the kinds Architect names', () => {
    it('are declared by the ontology', async () => {
        const literals = sources(web).flatMap(path =>
            [...readFileSync(path, 'utf8').matchAll(/\bkindConformsTo\(\s*[^,()]+,\s*'([^']+)'/g)]
                .map(match => ({ file: relative(web, path), kind: match[1] })));
        expect(literals.length).toBeGreaterThan(10); // the scan found the call sites
        const { registries } = await compiledExample('temperature-alarm');
        const declared = new Set(registries?.kindRegistry?.kindNames() ?? []);
        expect(declared.size).toBeGreaterThan(50);
        const undeclared = literals.filter(literal => !declared.has(literal.kind)).map(literal => `${literal.file}: ${literal.kind}`);
        expect([...new Set(undeclared)].sort()).toEqual([]);
    }, 300_000);
});
