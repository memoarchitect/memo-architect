// ─── The ontology's document templates, as a module ──────────────────────────
//
// `virtual:memo-dhf-templates` holds every DHF template of the installed ontology as markdown, by id
// ("iso-14971/rmp"). Each layer and discipline of the ontology is a package with its own templates, and a package
// manager can put those packages anywhere, so MEMO Tools finds them. A path in the source could not.
// ─────────────────────────────────────────────────────────────────────────────

import { contentFolders } from '@memoarchitect/tools';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

const ID = 'virtual:memo-dhf-templates';

export function dhfTemplates(): Plugin {
    return {
        name: 'memo-dhf-templates',
        resolveId: id => id === ID ? `\0${ID}` : undefined,
        load(id) {
            if (id !== `\0${ID}`) return undefined;
            const templates: Record<string, string> = {};
            for (const folder of contentFolders('src/artifacts/templates/dhf')) {
                for (const file of readdirSync(folder, { recursive: true, encoding: 'utf8' })) {
                    if (file.endsWith('.md')) templates[file.replace(/\\/g, '/').slice(0, -'.md'.length)] = readFileSync(join(folder, file), 'utf8');
                }
            }
            // A build without them gives empty documents and no error, so it stops here.
            if (Object.keys(templates).length === 0) throw new Error('The installed @memoarchitect/ontology has no document templates.');
            return `export default ${JSON.stringify(templates)};`;
        },
    };
}
