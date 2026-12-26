// ─── DSM spreadsheet export ─────────────────────────────────────────────────
//
// CSV is deliberately used instead of a proprietary workbook format: Excel,
// Numbers and LibreOffice all open it directly, and it contains exactly the
// matrix the user is currently reading (filters, sort order and expansion).

import { csvText, downloadCsv } from '../lib/csv';
import type { DsmAggregateCell, HierarchicalDsmResult } from './dsm-hierarchy';

function visibleDiagonal(cell: DsmAggregateCell | null): string {
    return cell ? String(cell.strength) : '';
}

/** Create a UTF-8 CSV that spreadsheet apps open as the current DSM view. */
export function dsmMatrixCsv(result: HierarchicalDsmResult): string {
    const header = [
        'Row', 'Element type', 'Row index',
        ...result.columns.map(column => `${column.index}. ${column.node.name}`),
    ];
    const lines: (string | number)[][] = [header];

    result.rows.forEach((row, rowIndex) => {
        const values: (string | number)[] = [
            `${'  '.repeat(row.depth)}${row.node.name}`,
            row.node.kind,
            row.index,
        ];
        result.columns.forEach((column, columnIndex) => {
            const cell = result.matrix[rowIndex][columnIndex];
            values.push(row.node.id === column.node.id
                ? visibleDiagonal(cell)
                : cell ? String(cell.strength) : '');
        });
        lines.push(values);
    });

    return csvText(lines);
}

/** Trigger a browser download of the current DSM as an Excel-compatible CSV. */
export function downloadDsmCsv(result: HierarchicalDsmResult, filename = 'memo-dsm.csv'): void {
    downloadCsv(dsmMatrixCsv(result), filename);
}

/**
 * Download a real Excel workbook. Row and column outline levels mirror the
 * DSM trees; child lines start hidden, so Excel opens at the collapsed view
 * and its outline controls expand either axis independently.
 */
export async function downloadDsmXlsx(result: HierarchicalDsmResult, filename = 'memo-dsm.xlsx'): Promise<void> {
    const values: (string | number)[][] = [[
        'Row', 'Element type', 'Row index',
        ...result.columns.map(column => `${column.index}. ${column.node.name}`),
    ]];

    result.rows.forEach((row, rowIndex) => {
        const line: (string | number)[] = [
            `${'  '.repeat(row.depth)}${row.node.name}`,
            row.node.kind,
            row.index,
        ];
        result.columns.forEach((column, columnIndex) => {
            const cell = result.matrix[rowIndex][columnIndex];
            line.push(row.node.id === column.node.id
                ? visibleDiagonal(cell)
                : cell ? cell.strength : '');
        });
        values.push(line);
    });

    const { xlsxBytes } = await import('./xlsx-writer');
    const bytes = xlsxBytes('DSM', [
        { cells: values[0], height: 24 },
        ...result.rows.map((row, index) => ({ cells: values[index + 1], outlineLevel: Math.min(7, row.depth), hidden: row.depth > 0 })),
    ], [
        { width: 34 }, { width: 22 }, { width: 11 },
        ...result.columns.map(column => ({
            width: Math.max(8, Math.min(26, column.node.name.length + 2)),
            outlineLevel: Math.min(7, column.depth),
            hidden: column.depth > 0,
        })),
    ]);
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
}
