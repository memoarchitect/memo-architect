// ─── Outlines of a scratch directory ─────────────────────────────────────────
//
// What a writer test reads its edits back through: the outline of a directory
// of SysML the test wrote, compiled with the selected compiler.
// ─────────────────────────────────────────────────────────────────────────────

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { compileSources } from '@memoarchitect/tools/testing';
import type { OutlineSource } from '../../authoring/outline-source.js';
import { emptyOutline, outlineFromHandoff } from '../../authoring/source-outline.js';

function sysmlFilesUnder(root: string, dir = root, out: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) sysmlFilesUnder(root, full, out);
        else if (name.endsWith('.sysml')) out.push(relative(root, full).replaceAll('\\', '/'));
    }
    return out;
}

/**
 * An outline source for a directory of SysML a test wrote: every `.sysml` file
 * under it compiled together, the file asked about taken as `text`. `stubs` are
 * root-level declarations (kinds, relation definitions) the files use.
 */
export function directoryOutlines(projectRoot: string, stubs?: string): OutlineSource {
    const compileWith = async (file: string, text: string, also?: ReadonlyMap<string, string>) => {
        const replaced = new Map([...(also ?? [])]);
        replaced.set(file, text);
        const documents = sysmlFilesUnder(projectRoot)
            .filter(path => !replaced.has(path))
            .map(path => ({ filePath: path, source: readFileSync(join(projectRoot, path), 'utf8') }));
        for (const [path, source] of replaced) documents.push({ filePath: path, source });
        return compileSources(documents, { asGiven: true, stubs });
    };
    return {
        async outline(file, text) {
            if (!text.trim()) return emptyOutline(file, text);
            const { api, root } = await compileWith(file, text);
            return outlineFromHandoff(api, join(root, file), file, text);
        },
        async verify(file, text, also) {
            const { api, root } = await compileWith(file, text, also);
            return outlineFromHandoff(api, join(root, file), file, text);
        },
    };
}
