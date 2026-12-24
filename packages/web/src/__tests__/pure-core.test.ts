// The pure pieces stay pure: nothing under `components/ui-core/` or `diagram/core/`, and nothing they import however
// far down, reaches the store or the engine. One that did could only draw a MEMO model, and the next page would copy
// it instead of using it.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = resolve(__dirname, '..');
const sources = (dir: string): string[] => readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sources(path);
    return /\.tsx?$/.test(name) ? [path] : [];
});
const importsOf = (text: string) => [...text.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g)].map(match => match[1]);
const fileOf = (from: string, name: string) => ['', '.ts', '.tsx', '/index.ts', '/index.tsx'].map(end => resolve(dirname(from), name) + end)
    .find(path => /\.tsx?$/.test(path) && existsSync(path));

/** Each way out of the pure folders into the store or the engine, as the chain of files that leads there. */
function waysOut(start: string): string[] {
    const seen = new Set<string>(), out: string[] = [];
    const walk = (file: string, chain: string[]) => {
        if (seen.has(file)) return;
        seen.add(file);
        const here = [...chain, relative(SRC, file)];
        for (const name of importsOf(readFileSync(file, 'utf8'))) {
            if (/^@engine|^@memoarchitect\//.test(name)) { out.push([...here, name].join(' > ')); continue; }
            if (!name.startsWith('.')) continue;
            const next = fileOf(file, name);
            if (next && relative(SRC, next).startsWith('store/')) out.push([...here, relative(SRC, next)].join(' > '));
            else if (next) walk(next, here);
        }
    };
    walk(start, []);
    return out;
}

describe.each(['components/ui-core', 'diagram/core'])('%s', folder => {
    const files = sources(join(SRC, folder));
    it('has files to check', () => expect(files.length).toBeGreaterThan(5));
    it('reaches neither the store nor the engine, however far its imports are followed', () => {
        expect(files.flatMap(waysOut)).toEqual([]);
    });
    it('takes its colours from the tokens and the caller', () => {
        expect(files.filter(file => /['"]#[0-9A-Fa-f]{3,8}['"]/.test(readFileSync(file, 'utf8'))).map(file => relative(SRC, file))).toEqual([]);
    });
});

it('would notice: a file that reads the store is caught through the files between', () => {
    expect(waysOut(join(SRC, 'components/Breadcrumb.tsx')).join('\n')).toContain('store/model-store.ts');
});
