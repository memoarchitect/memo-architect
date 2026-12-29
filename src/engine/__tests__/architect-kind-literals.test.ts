// A page that asks for a kind the ontology does not declare finds nothing in every model, with no error.
// Every kind name written in a `kindConformsTo` call in the web sources must be declared,
// by the ontology or by an extension a project can import.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compiledExample, compilerConfigured, examplesPresent } from '@memoarchitect/tools/testing';

// The extension whose kinds the risk pages show, as a package of its own.
const riskAnalysis = dirname(createRequire(import.meta.url).resolve('@memoarchitect/extension-risk-analysis/package.json'));
const web = resolve(__dirname, '../../../packages/web/src');

function sources(dir: string, wanted = /(?<!\.test)\.tsx?$/): string[] {
    return readdirSync(dir).flatMap(name => {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) return name === '__tests__' || name === 'node_modules' ? [] : sources(path, wanted);
        return wanted.test(name) ? [path] : [];
    });
}

describe.runIf(compilerConfigured && examplesPresent && existsSync(web))('the kinds Architect names', () => {
    it('are declared by the ontology or an extension', async () => {
        const literals = sources(web).flatMap(path =>
            [...readFileSync(path, 'utf8').matchAll(/\bkindConformsTo\(\s*[^,()]+,\s*'([^']+)'/g)]
                .map(match => ({ file: relative(web, path), kind: match[1] })));
        expect(literals.length).toBeGreaterThan(10); // the scan found the call sites
        const { registries } = await compiledExample('temperature-alarm');
        const declared = new Set(registries?.kindRegistry?.kindNames() ?? []);
        expect(declared.size).toBeGreaterThan(50);
        for (const path of sources(riskAnalysis, /\.sysml$/)) {
            for (const [, name] of readFileSync(path, 'utf8').matchAll(/\b(?:part|item|action|requirement|use case) def (\w+)/g)) declared.add(name);
        }
        const undeclared = literals.filter(literal => !declared.has(literal.kind)).map(literal => `${literal.file}: ${literal.kind}`);
        expect([...new Set(undeclared)].sort()).toEqual([]);
    }, 300_000);
});
