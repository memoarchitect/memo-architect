// The ontology's own SPECTRA mapping, read from its source, for a model a test makes by hand.

import { readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { KindDefinitionDTO } from '@memoarchitect/tools';

// Found as a package, not through the tools: a page test cannot load those.
const ontology = createRequire(join(process.cwd(), 'package.json')).resolve('@memoarchitect/ontology/package.json');
const cybersecurity = dirname(createRequire(realpathSync(ontology)).resolve('@memoarchitect/cybersecurity/package.json'));

export const exchangeFieldKind = (): KindDefinitionDTO => ({
    name: 'ExchangeField', construct: 'part def',
    exchangeFields: [...readFileSync(join(cybersecurity, 'src/assurance/cybersecurity/viewpoints/rendering/memo_rendering_cybersecurity.sysml'), 'utf8').matchAll(/: ExchangeField \{(.*)\}/g)].map(([, body]) => {
        const text = (name: string) => new RegExp(`:>> ${name} = "([^"]*)"`).exec(body)?.[1];
        const [table, column] = text('exchangeColumn')!.split('.');
        return { format: text('exchangeFormat')!, table, column, sources: [], derivation: text('derivation'), importedKind: text('importedKind'), blankReason: text('blankReason'), ...(body.includes('addedColumn = true') ? { added: true } : {}) };
    }),
} as unknown as KindDefinitionDTO);
