// ─── Bulk import of a spreadsheet ────────────────────────────────────────────
//
// Rows become elements in a package and a file of their own, which are the engineer's to edit afterwards.
// So an import never writes over a file: a second import needs another package name. An export that is
// imported again and again from one system goes through `source-import.ts`, which compares it first.
// ─────────────────────────────────────────────────────────────────────────────

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { textualName, type KindRegistry } from '@memoarchitect/tools';
import type { CsvElement, CsvRelationship } from '../serializer/csv-io.js';
import { generateFile } from '../serializer/sysml-generator.js';
import { assertWritable } from '../server/write-guard.js';
import { kindDeclaresAttribute, kindImports } from './source-import.js';

/** A package name as SysML spells it, from what a person typed or a file is called. */
export function bulkPackageName(name: string | undefined): string {
    const text = (name ?? '').trim().replace(/[^A-Za-z0-9_]/g, '_') || 'imported';
    // A digit first, or a reserved word such as `in`, is not a name.
    return textualName(text) === text ? text : `imported_${text}`;
}

export const bulkImportFile = (packageName: string) => `model/imports/${packageName}.sysml`;

/** The file an import leaves, and the columns left out because the kind declares no such attribute. */
export function renderBulkImport(
    elements: CsvElement[], relationships: CsvRelationship[], packageName: string, kindRegistry: KindRegistry,
): { text: string; dropped: string[] } {
    const dropped = new Set<string>();
    const text = generateFile(elements, relationships, packageName, {
        imports: ['memo::*', 'ScalarValues::*', ...kindImports(elements, kindRegistry)],
        declaresAttribute: (kind, attribute) => kindDeclaresAttribute(kindRegistry, kind, attribute),
        onDropped: (element, attribute) => dropped.add(`${element.kind}.${attribute}`),
    });
    return { text, dropped: [...dropped].sort() };
}

/** A file an import would write already exists. The person can choose to replace it. */
export class ImportFileExistsError extends Error {
    constructor(readonly file: string) {
        super(`${file} already exists. Nothing was changed.`);
        this.name = 'ImportFileExistsError';
    }
}

/** Writes an import's own file, and replaces one that exists only when asked to. */
export function writeImportFile(projectRoot: string, file: string, text: string, replace = false): void {
    const target = resolve(projectRoot, file);
    assertWritable(target);
    mkdirSync(dirname(target), { recursive: true });
    try {
        writeFileSync(target, text, { encoding: 'utf8', flag: replace ? 'w' : 'wx' });
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new ImportFileExistsError(file);
        throw error;
    }
}
