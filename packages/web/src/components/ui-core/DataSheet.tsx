// A sheet of rows: headers that stay in view, in groups where columns belong together, sorting by any column, and the
// rows as a CSV file. What a cell shows is the column's to draw; what it sorts and exports by is its value.

import { useMemo, useState, type ReactNode } from 'react';
import { csvText, downloadCsv } from '../../lib/csv';
import './ui-core.css';

export type CellValue = string | number | undefined;

export interface SheetColumn<T> {
    id: string;
    label: string;
    /** The heading over this column and its neighbours of the same group. */
    group?: string;
    /** What the cell sorts and exports by, and shows unless `render` draws it. */
    value: (row: T) => CellValue;
    render?: (row: T) => ReactNode;
    /** What the cell sorts by, where its value does not say the order (a scale named in words). */
    sortBy?: (row: T) => CellValue;
    sortable?: boolean;
    align?: 'left' | 'right';
    width?: number;
    title?: string;
}
export interface SheetSort { column: string; descending: boolean }

export interface DataSheetProps<T> {
    label: string;
    columns: readonly SheetColumn<T>[];
    rows: readonly T[];
    rowId: (row: T) => string;
    selectedId?: string;
    /** Opens a row, from the button its first cell becomes. */
    onOpen?: (row: T) => void;
    startSort?: SheetSort;
    /** The file's name; with it the sheet can be exported. */
    exportName?: string;
    empty?: ReactNode;
}

/** Neighbouring columns of one group under one heading; a column of no group stands alone. */
export function headerGroups<T>(columns: readonly SheetColumn<T>[]): { group?: string; columns: SheetColumn<T>[] }[] {
    const groups: { group?: string; columns: SheetColumn<T>[] }[] = [];
    for (const column of columns) {
        const last = groups.at(-1);
        if (column.group !== undefined && last?.group === column.group) last.columns.push(column);
        else groups.push({ group: column.group, columns: [column] });
    }
    return groups;
}

/** Numbers by size, words as a person orders them (`R2` before `R10`), and rows with no value last either way. */
export function sortRows<T>(rows: readonly T[], columns: readonly SheetColumn<T>[], sort: SheetSort | undefined): T[] {
    const column = columns.find(candidate => candidate.id === sort?.column);
    if (!sort || !column) return [...rows];
    const key = column.sortBy ?? column.value;
    const missing = (value: CellValue) => value === undefined || value === '';
    return [...rows].sort((left, right) => {
        const a = key(left), b = key(right);
        if (missing(a) || missing(b)) return Number(missing(a)) - Number(missing(b));
        const order = typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
        return sort.descending ? -order : order;
    });
}

/** The sheet as it stands: one heading line, a grouped column by both its names. */
export const sheetCsv = <T,>(columns: readonly SheetColumn<T>[], rows: readonly T[]): string => csvText([
    columns.map(column => column.group ? `${column.group}: ${column.label}` : column.label),
    ...rows.map(row => columns.map(column => column.value(row) ?? '')),
]);

export function DataSheet<T>({ label, columns, rows, rowId, selectedId, onOpen, startSort, exportName, empty = 'No rows.' }: DataSheetProps<T>) {
    const [sort, setSort] = useState(startSort);
    const sorted = useMemo(() => sortRows(rows, columns, sort), [rows, columns, sort]);
    const groups = useMemo(() => headerGroups(columns), [columns]);
    const grouped = columns.some(column => column.group !== undefined);

    /** Up, then down, then as given. */
    const turn = (column: string) => setSort(now => now?.column !== column ? { column, descending: false } : now.descending ? undefined : { column, descending: true });
    const head = (column: SheetColumn<T>, rowSpan?: number) => {
        const way = sort?.column === column.id ? (sort.descending ? 'descending' : 'ascending') : undefined;
        return <th key={column.id} scope="col" rowSpan={rowSpan} aria-sort={way} title={column.title} data-align={column.align} style={{ minWidth: column.width }}>
            {column.sortable === false ? column.label
                : <button type="button" onClick={() => turn(column.id)}>{column.label}<span aria-hidden="true">{way ? (way === 'ascending' ? ' ↑' : ' ↓') : ''}</span></button>}
        </th>;
    };

    return <section className="uc-sheet" aria-label={label}>
        {exportName && <div className="uc-sheet-tools">
            <button type="button" className="ui-pill" disabled={rows.length === 0} onClick={() => downloadCsv(sheetCsv(columns, sorted), `${exportName}.csv`)}>Export CSV</button>
        </div>}
        <div className="uc-sheet-scroll" tabIndex={0} role="group" aria-label={`${label}, scrollable`}>
            <table>
                <thead>
                    <tr>{groups.map(({ group, columns: held }) => group === undefined
                        ? head(held[0], grouped ? 2 : undefined)
                        : <th key={`${group} ${held[0].id}`} scope="colgroup" colSpan={held.length} className="uc-sheet-group">{group}</th>)}</tr>
                    {grouped && <tr>{groups.filter(({ group }) => group !== undefined).flatMap(({ columns: held }) => held.map(column => head(column)))}</tr>}
                </thead>
                <tbody>{sorted.map(row => {
                    const id = rowId(row);
                    return <tr key={id} aria-selected={id === selectedId}>{columns.map((column, at) => {
                        const cell = column.render ? column.render(row) : column.value(row);
                        return <td key={column.id} data-align={column.align}>
                            {at === 0 && onOpen ? <button type="button" className="uc-link" onClick={() => onOpen(row)}>{cell}</button> : cell}
                        </td>;
                    })}</tr>;
                })}</tbody>
            </table>
        </div>
        {rows.length === 0 && <p className="uc-empty" role="status">{empty}</p>}
    </section>;
}
