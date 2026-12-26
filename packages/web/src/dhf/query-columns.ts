// ─── Columns of a memo-query block, as the preview reads them ────────────────
//
// `columns: name, wcetMs in milli*second` — a field, optionally shown in one
// unit. The conversion uses the unit table the model ships (the library's, read
// by the tools that built it), so the preview and an exported document print the
// same number.
// ─────────────────────────────────────────────────────────────────────────────

import { convertQuantity, enumInWords, unitTableFromDTO, type UnitTableDTO } from '@engine/browser';

export interface PreviewColumn { field: string; unit?: string }

export function columnLabel(column: PreviewColumn): string {
    return column.unit ? `${column.field} (${column.unit})` : column.field;
}

/** One cell: the row's field, in the column's unit when it has one. A value that cannot be converted says why. */
export function columnCell(raw: unknown, column: PreviewColumn, table: UnitTableDTO | undefined): string {
    const value = raw === undefined || raw === null || raw === '' ? '' : String(raw);
    if (!value) return '—';
    if (!column.unit) return enumInWords(value);
    if (!table) return value;
    try {
        return String(convertQuantity(value, column.unit, unitTableFromDTO(table)));
    } catch (e) {
        return `⚠ ${e instanceof Error ? e.message : String(e)}`;
    }
}
