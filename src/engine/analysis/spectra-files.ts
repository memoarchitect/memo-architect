// ─── The SPECTRA tables as files, and files as SPECTRA tables ────────────────
//
// Drafts based on SPECTRA 1.0 beta 1. The CSV files are the format's own tables. The JSON schema of that version is an
// empty page, so the JSON file follows no published form: it holds the same tables, and those MEMO adds. Which columns
// there are comes from the mapping in the ontology, for both.
// ─────────────────────────────────────────────────────────────────────────────

import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { KindDefinitionDTO } from '@memoarchitect/tools';
import { csvText, parseCsvText } from '../serializer/csv-text.js';
import { spectraMapping, type SpectraExport, type SpectraTable } from './spectra.js';

export const SPECTRA_BASIS = 'SPECTRA 1.0 beta 1';
export const SPECTRA_STATUS = 'Draft. It does not claim conformance.';

/** The name of an exported file. */
export const spectraFileName = ({ system }: Pick<SpectraExport, 'system'>, format: 'csv' | 'json' | 'sysml'): string =>
    `${system.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'system'}-spectra-draft.${format === 'csv' ? 'zip' : format}`;

/** One CSV file for each of the format's tables, and a note on what the draft is and what it leaves out. */
export function spectraZip({ system, tables, gaps, blank }: SpectraExport): Uint8Array {
    const files: Record<string, Uint8Array> = {};
    for (const { name, title, columns, rows } of tables.filter(table => !table.added)) files[`${name}.csv`] = strToU8(csvText([
        // Every line has as many fields as the table has columns, the identification line too (RFC 4180).
        [title, ...columns.slice(1).map(() => '')], columns, ...rows.map(row => columns.map(column => row[column] ?? '')),
    ], { bom: false }));
    files['README.txt'] = strToU8([
        `Assessment tables for ${system}`, '',
        `A draft made by MEMO Architect, based on ${SPECTRA_BASIS}, Volume 4 (OMG ptc/25-07-01). It does not claim conformance.`, '',
        'Choices made where the document does not say:',
        '- A list in one column is separated by semicolons.',
        '- Subsystems.csv is identified as "SPECTRA Subsystems". The document repeats the identification of the sections table there.',
        '- The last columns of some tables are not part of the format. They keep what the model states and the format has no column for: the protocol of a link, whether an exchange is authenticated, how its data is classified, the name of its flow, and the MEMO kind of a row.',
        '- An empty yes/no column reads as "no" in this format. Where the value is not known, Notes says so.', '',
        'Not stated in the model, or left out:', ...gaps.map(gap => `- ${gap.table}: ${gap.text}`), '',
        'Columns that are always empty, and why:', ...blank.map(field => `- ${field.table}.${field.column}: ${field.blankReason}`), '',
    ].join('\r\n'));
    return zipSync(files) as Uint8Array;
}

export function spectraJson({ system, tables, gaps, blank }: SpectraExport, generatedAt: string): string {
    const value = (text: string) => text === 'true' ? true : text === 'false' ? false : text;
    return `${JSON.stringify({
        basedOn: SPECTRA_BASIS, status: SPECTRA_STATUS, generatedAt, system,
        tables: Object.fromEntries(tables.filter(table => table.rows.length).map(({ name, rows }) => [name, rows.map(row => Object.fromEntries(Object.entries(row).filter(([, text]) => text).map(([column, text]) => [column, value(text)])))])),
        notStated: gaps.map(gap => `${gap.table}: ${gap.text}`),
        alwaysEmpty: blank.map(field => `${field.table}.${field.column}: ${field.blankReason}`),
    }, null, 2)}\n`;
}

/** What a set of files says, before any of it is matched with a model. */
export interface SpectraSource {
    system: string;
    tables: SpectraTable[];
    /** Files, tables and columns the mapping does not know. */
    unknown: string[];
}

/** Read SPECTRA tables from file contents by name: CSV files, one ZIP of them, or one JSON file that MEMO wrote. */
export function readSpectra(files: Readonly<Record<string, Uint8Array>>, kinds: readonly KindDefinitionDTO[]): SpectraSource {
    const mapping = spectraMapping(kinds);
    if (!mapping.length) throw new Error('The ontology this project uses has no SPECTRA mapping. Update it to import.');
    const columnsOf = (table: string) => mapping.filter(field => field.table === table).map(field => field.column);
    const unknown: string[] = [], tables = new Map<string, SpectraTable>();
    let system = '';
    const keep = (table: string, about: string, columns: readonly string[], rows: Record<string, string>[]) => {
        const known = columnsOf(table);
        if (tables.has(table)) throw new Error(`The table ${table} is there twice.`);
        if (about && system && about !== system) throw new Error(`The tables are about two systems, "${system}" and "${about}". Import them one at a time.`);
        system ||= about;
        for (const column of columns) if (column && !known.includes(column)) unknown.push(`${table}.${column}: not a column of this format`);
        tables.set(table, { name: table, title: '', columns: known, rows: rows.map(row => Object.fromEntries(Object.entries(row).filter(([column]) => known.includes(column)))) });
    };
    for (const [path, bytes] of Object.entries(files)) {
        const file = path.split('/').pop()!, text = () => strFromU8(bytes).replace(/^\uFEFF/, '');
        if (/\.zip$/i.test(file)) return readSpectra(unzipSync(bytes, { filter: entry => /\.csv$/i.test(entry.name) && !entry.name.startsWith('__MACOSX/') && entry.originalSize < 50_000_000 }), kinds);
        if (/\.json$/i.test(file)) {
            const read = JSON.parse(text()) as { system?: unknown; tables?: unknown } | null;
            if (!read || typeof read.tables !== 'object' || !read.tables) throw new Error(`${file} has no "tables". Only a JSON file that MEMO wrote can be read: SPECTRA has not published its own form yet.`);
            for (const [table, rows] of Object.entries(read.tables)) {
                if (!columnsOf(table).length) { unknown.push(`${table}: not a table of this format`); continue; }
                if (!Array.isArray(rows)) throw new Error(`"${table}" in ${file} is not a list of rows.`);
                const cells = rows.map(row => Object.fromEntries(Object.entries(row as object).map(([column, value]) => [column, String(value ?? '')])));
                keep(table, typeof read.system === 'string' ? read.system : '', [...new Set(cells.flatMap(Object.keys))], cells);
            }
        } else if (/\.csv$/i.test(file)) {
            const lines = parseCsvText(text());
            const identified = /^SPECTRA (.+?) for system (.*)$/.exec(lines[0]?.[0] ?? '');
            const table = [identified?.[1].replace(/\s/g, ''), file.replace(/\.csv$/i, '')].find(name => name && columnsOf(name).length);
            if (!table) { unknown.push(`${file}: not a table of this format`); continue; }
            const [columns = [], ...rows] = identified ? lines.slice(1) : lines;
            keep(table, identified?.[2].trim() ?? '', columns, rows.map(row => Object.fromEntries(columns.map((column, index) => [column, row[index] ?? '']))));
        }
    }
    if (!tables.size) throw new Error('No SPECTRA table found. Give a folder or ZIP of its CSV files, or a JSON file that MEMO wrote.');
    return { system: system || 'System', tables: [...tables.values()], unknown };
}
