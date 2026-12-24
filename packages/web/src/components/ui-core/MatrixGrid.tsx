// A small matrix whose cells hold things: severity against probability, a requirement against a test. A cell takes the
// colour its score is given and, where it holds something, a count that opens it.

import type { ReactNode } from 'react';
import './ui-core.css';

export interface MatrixAxis { label: string; entries: readonly { id: string; label: string; title?: string }[] }
export interface MatrixCell<T> { items: readonly T[]; /** The colour of its score. */ color?: string; /** Its score, in words. */ note?: string }

export interface MatrixGridProps<T> {
    label: string;
    rows: MatrixAxis;
    columns: MatrixAxis;
    cell: (rowId: string, columnId: string) => MatrixCell<T> | undefined;
    onOpen?: (items: readonly T[], rowId: string, columnId: string) => void;
    /** The cell open now. */
    selected?: { row: string; column: string };
    /** Under the matrix: what the colours mean. */
    legend?: ReactNode;
}

export function MatrixGrid<T>({ label, rows, columns, cell, onOpen, selected, legend }: MatrixGridProps<T>) {
    return <div className="uc-matrix">
        <div className="uc-sheet-scroll" tabIndex={0} role="group" aria-label={`${label}, scrollable`}><table aria-label={label}>
            <thead><tr>
                <th scope="col" className="uc-matrix-corner"><span>{rows.label}</span> / <span>{columns.label}</span></th>
                {columns.entries.map(column => <th key={column.id} scope="col" title={column.title}>{column.label}</th>)}
            </tr></thead>
            <tbody>{rows.entries.map(row => <tr key={row.id}>
                <th scope="row" title={row.title}>{row.label}</th>
                {columns.entries.map(column => {
                    const held = cell(row.id, column.id), count = held?.items.length ?? 0;
                    const chosen = selected?.row === row.id && selected.column === column.id;
                    const name = `${count} at ${row.label}, ${column.label}${held?.note ? ` (${held.note})` : ''}`;
                    return <td key={column.id} title={held?.note} data-selected={chosen}
                        style={held?.color ? { background: `color-mix(in srgb, ${held.color} 28%, var(--color-surface))` } : undefined}>
                        {held && count > 0 && (onOpen
                            ? <button type="button" className="uc-count" aria-label={name} aria-pressed={chosen} onClick={() => onOpen(held.items, row.id, column.id)}>{count}</button>
                            : <span className="uc-count" title={name}>{count}</span>)}
                    </td>;
                })}
            </tr>)}</tbody>
        </table></div>
        {legend}
    </div>;
}
