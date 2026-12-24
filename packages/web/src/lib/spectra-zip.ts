// The SPECTRA tables as a download: one CSV file per table, and a note on what the draft is and what it leaves out.

import { strToU8, zipSync } from 'fflate';
import type { SpectraExport } from '@engine/browser';
import { csvText } from './csv';

export function spectraZip({ tables, gaps }: SpectraExport, subject: string): Uint8Array {
    const files: Record<string, Uint8Array> = {};
    for (const { name, title, columns, rows } of tables) files[`${name}.csv`] = strToU8(csvText([
        // Every line has as many fields as the table has columns, the identification line too (RFC 4180).
        [title, ...columns.slice(1).map(() => '')], columns, ...rows.map(row => columns.map(column => row[column] ?? '')),
    ], { bom: false }));
    files['README.txt'] = strToU8([
        `Assessment tables for ${subject}`, '',
        'A draft made by MEMO Architect, based on SPECTRA 1.0 beta 1, Volume 4 (OMG ptc/25-07-01). It does not claim conformance.', '',
        'Choices made where the document does not say:',
        '- A list in one column is separated by semicolons.',
        '- Subsystems.csv is identified as "SPECTRA Subsystems". The document repeats the identification of the sections table there.',
        '- Channels.csv has one column more, Protocol: the model states one protocol for a link, not one per layer.',
        '- An empty yes/no column reads as "no" in this format. Where the value is not known, Notes says so.', '',
        'Not stated in the model, or left out:', ...gaps.map(gap => `- ${gap.table}: ${gap.text}`), '',
    ].join('\r\n'));
    return zipSync(files) as Uint8Array;
}
