// The ontology's own SPECTRA mapping, read from its source, for a model a test makes by hand.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { KindDefinitionDTO } from '@memoarchitect/tools';

// Found as a package, not through the tools: a page test cannot load those.
const ontology = dirname(createRequire(join(process.cwd(), 'package.json')).resolve('@memoarchitect/ontology/package.json'));

export const exchangeFieldKind = (): KindDefinitionDTO => ({
    name: 'ExchangeField', construct: 'part def',
    exchangeFields: [...readFileSync(join(ontology, 'src/viewpoints/rendering/memo_rendering.sysml'), 'utf8').matchAll(/: ExchangeField \{(.*)\}/g)].map(([, body]) => {
        const text = (name: string) => new RegExp(`:>> ${name} = "([^"]*)"`).exec(body)?.[1];
        const [table, column] = text('exchangeColumn')!.split('.');
        return { format: text('exchangeFormat')!, table, column, sources: [], derivation: text('derivation'), importedKind: text('importedKind'), blankReason: text('blankReason'), ...(body.includes('addedColumn = true') ? { added: true } : {}) };
    }),
} as unknown as KindDefinitionDTO);
