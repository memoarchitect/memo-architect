// A sheet of model elements whose columns are said, not written: an attribute, a badge, what a relationship leads to.
// `DataSheet` draws it, sorts it and exports it.

import { useMemo, type ReactNode } from 'react';
import { relationshipsOfType, type MemoElement, type MemoModelDTO } from '@engine/browser';
import { attributeLabel, ontologyLabel } from '../../lib/ontology-labels';
import { valueText } from '../../lib/soup-view';
import { inkColor } from '../../lib/ink-color';
import { useModelStore } from '../../store/model-store';
import { COLOR } from '../../styles/tokens';
import { DataSheet, type CellValue, type SheetColumn, type SheetSort } from '../ui-core';
import './widgets.css';

interface ColumnLook { /** Left out, the ontology's own word for it. */ label?: string; /** The heading over this column and its neighbours of the same group. */ group?: string; width?: number; title?: string }

/** One way a row leads to other elements: `outgoing` when the row is where the link starts. */
export interface SheetLink { type: string; direction: 'outgoing' | 'incoming' }

export type ModelColumn = ColumnLook & (
    | { field: 'id' | 'name' | 'kind' | 'package' | 'doc' }
    /** An attribute; the first that is stated, when there are several. */
    | { attribute: string | readonly string[] }
    /** An attribute drawn as a tag, in the colour its value is given. */
    | { badge: string | readonly string[]; colorOf?: (member: string) => string | undefined }
    /** The elements at the other end of these links, each once. */
    | { links: readonly SheetLink[]; /** Shown where there is none. */ none?: string }
    | { id: string; label: string; value: (element: MemoElement) => CellValue; render?: (element: MemoElement) => ReactNode }
);

export interface ModelSheetTableProps {
    label: string;
    elements: readonly MemoElement[];
    columns: readonly ModelColumn[];
    selectedId?: string;
    onOpen?: (element: MemoElement) => void;
    /** Opens an element a link leads to. */
    onOpenLinked?: (element: MemoElement) => void;
    startSort?: SheetSort;
    exportName?: string;
    empty?: ReactNode;
}

const FIELDS = { id: 'ID', name: 'Name', kind: 'Type', package: 'Package', doc: 'Description' } as const;
const words = (value: string) => { const text = valueText(value); return text.charAt(0).toUpperCase() + text.slice(1); };
const idOf = (element: MemoElement) => element.displayId ?? element.shortId ?? element.name;

/** The elements each row leads to, read once for the whole sheet. */
function linked(model: MemoModelDTO, links: readonly SheetLink[]): ReadonlyMap<string, MemoElement[]> {
    const found = new Map<string, MemoElement[]>();
    for (const { type, direction } of links) for (const { sourceId, targetId } of relationshipsOfType(model, type)) {
        const [row, other] = direction === 'outgoing' ? [sourceId, model.elements[targetId]] : [targetId, model.elements[sourceId]];
        if (!other) continue;
        const list = found.get(row) ?? found.set(row, []).get(row)!;
        if (!list.includes(other)) list.push(other);
    }
    return found;
}

/** The columns as `DataSheet` takes them. A column's id is what it reads, so a caller can sort by it. */
export function sheetColumns(model: MemoModelDTO, columns: readonly ModelColumn[], onOpenLinked?: (element: MemoElement) => void): SheetColumn<MemoElement>[] {
    const position = new Map<string, number>((model.enumerations ?? []).flatMap(({ name, literals }) => literals.map((literal, at): [string, number] => [`${name}::${literal}`, at])));
    return columns.map((column): SheetColumn<MemoElement> => {
        const { label, group, width, title } = column, look = { group, width, title };
        if ('value' in column) return { ...look, id: column.id, label: column.label, value: column.value, render: column.render };
        if ('field' in column) {
            const { field } = column;
            return { ...look, id: field, label: label ?? FIELDS[field], value: element => field === 'id' ? idOf(element)
                : field === 'kind' ? ontologyLabel(model.registries, element.kind) : element[field] };
        }
        if ('links' in column) {
            const found = linked(model, column.links);
            return {
                ...look, id: column.links.map(({ type }) => type).join(' '), label: label ?? ontologyLabel(model.registries, column.links[0].type),
                value: element => found.get(element.id)?.map(other => other.shortId ? `${other.shortId} ${other.name}` : other.name).join('; '),
                render: element => {
                    const others = found.get(element.id) ?? [];
                    if (others.length === 0) return column.none ? <span className="mw-none">{column.none}</span> : null;
                    return <ul className="mw-links">{others.map(other => <li key={other.id}>{onOpenLinked
                        ? <button type="button" className="uc-link" title={other.name} onClick={() => onOpenLinked(other)}>{idOf(other)}</button>
                        : <span title={other.name}>{idOf(other)}</span>} {idOf(other) !== other.name && other.name}</li>)}</ul>;
                },
            };
        }
        const names = 'badge' in column ? column.badge : column.attribute, keys = typeof names === 'string' ? [names] : names;
        const raw = (element: MemoElement) => keys.map(key => element.attributes?.[key]?.trim()).find(Boolean);
        const isNumber = (text: string) => text !== '' && Number.isFinite(Number(text));
        const value = (element: MemoElement): CellValue => { const text = raw(element); return text === undefined ? undefined : isNumber(text) ? Number(text) : words(text); };
        return {
            ...look, id: keys[0], label: label ?? attributeLabel(keys[0]), value,
            // A scale sorts in the order the ontology declares it: minor before critical.
            sortBy: element => position.get(raw(element) ?? '') ?? value(element),
            render: 'badge' in column ? element => {
                const text = raw(element);
                if (text === undefined) return null;
                const color = column.colorOf?.(text.split('::').pop()!) ?? COLOR.muted;
                return <span className="uc-badge" style={{ background: `color-mix(in srgb, ${color} 14%, transparent)`, color: inkColor(color) }}>{words(text)}</span>;
            } : undefined,
        };
    });
}

export function ModelSheetTable({ columns, elements, onOpenLinked, ...sheet }: ModelSheetTableProps) {
    const model = useModelStore(state => state.model);
    const drawn = useMemo(() => model ? sheetColumns(model, columns, onOpenLinked) : [], [model, columns, onOpenLinked]);
    return <DataSheet {...sheet} columns={drawn} rows={elements} rowId={element => element.id} />;
}
