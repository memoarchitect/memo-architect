// ─── Grid View Template (KK-7) ───────────────────────────────────────────────
//
// Standard data preparation for the SysML v2 `grid` view kind — the one
// table/matrix renderer subsuming the legacy fmea, allocation, traceability,
// and risk-matrix renderings.
//
//   table   per-kind sections; columns auto-derived from the attributes the
//           section's rows actually carry (frequency-ranked, prose skipped),
//           then one per relationship the view declares and direction its rows have
//   matrix  rows × columns from the relationships among the view's elements
//
// Rendering lives in views/GridView.tsx; everything here is pure.
// ─────────────────────────────────────────────────────────────────────────────

import type { MemoElement, MemoModelDTO, MemoRelationship } from '@engine/browser';

// ─── Table ───────────────────────────────────────────────────────────────────

/** Attribute keys that never make useful grid columns. */
const GRID_SKIP = new Set([
    'name', 'title', 'description', 'shortDescription', 'longDescription',
    'sourceReference', 'rationaleText', 'semantics', 'queryDescription',
    'dataSourceDescription', 'doc',
    // Shown as the row's name already, or the builder's own.
    'label', 'usageType', 'providedId',
]);

const MAX_COLUMNS = 7;
/** Values longer than this are clipped in cells (full text via tooltip). */
export const GRID_CELL_MAX = 80;

export interface GridRow {
    element: MemoElement;
    /** Values aligned with the section's columns (unqualified enums) */
    values: (string | undefined)[];
    /** The row that holds this one, when the view lists what its rows are composed of. */
    parentId?: string;
    /** How deep it is nested: 0 for a row of its own. */
    depth: number;
}

export interface GridRelatedColumn {
    /** The relationship type. */
    type: string;
    /** `out`: the row is its source, and the cell names the targets. */
    direction: 'out' | 'in';
    /** For `in`, the kind the other ends have, when they share one. */
    kind?: string;
}

export interface GridSection {
    kind: string;
    columns: string[];
    /** The columns after the attributes: what each row is related to, by a relationship the view declares. */
    related: GridRelatedColumn[];
    /** Per-column: true when every non-empty value parses as a number */
    numeric: boolean[];
    rows: GridRow[];
}

/** `item.attribute`: a value that the model takes from another element. */
const VALUE_OF = /^([A-Za-z_]\w*)\.([A-Za-z_]\w*)$/;

function cellValue(el: MemoElement, key: string, named?: GridRelations['named']): string | undefined {
    const own = el.attributes[key];
    if (own === undefined) return undefined;
    const from = VALUE_OF.exec(own);
    const source = from ? named?.(from[1]) : undefined;
    // The other element may leave the value open, and then so does this one.
    const raw = source ? source.attributes[from![2]] : own;
    if (raw === undefined) return undefined;
    const value = raw.includes('::') ? raw.split('::').pop()!.trim() : raw;
    return value || undefined;
}

/** Frequency-ranked attribute columns for one kind's rows. */
export function pickColumns(rows: MemoElement[]): string[] {
    const freq = new Map<string, number>();
    for (const el of rows) {
        for (const key of Object.keys(el.attributes)) {
            if (GRID_SKIP.has(key) || key.includes('.')) continue;
            freq.set(key, (freq.get(key) ?? 0) + 1);
        }
    }
    return [...freq.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, MAX_COLUMNS)
        // Another name of the element stands beside its name.
        .sort(([a], [b]) => Number(/name$/i.test(b)) - Number(/name$/i.test(a)))
        .map(([key]) => key);
}

/** What a table reads relationship columns from: the model's, and the types the view declares, in its order. */
export interface GridRelations {
    relationships: readonly MemoRelationship[];
    /** An element of the model, in the view or not: a cell names what a row is related to wherever that is. */
    element(id: string): MemoElement | undefined;
    declared?: readonly string[];
    /** The one element the source declares with this name, for a value that is taken from it. */
    named?(name: string): MemoElement | undefined;
}

/** row id → its related elements, with the type and direction. */
type RelatedLinks = Map<string, { type: string; direction: 'out' | 'in'; other: MemoElement }[]>;

function relatedLinks(elements: readonly MemoElement[], relations: GridRelations | undefined): RelatedLinks {
    const links: RelatedLinks = new Map();
    if (!relations?.declared?.length) return links;
    const order = relations.declared.map(type => type.toLowerCase());
    const rows = new Set(elements.map(e => e.id));
    const add = (row: string, other: string, type: string, direction: 'out' | 'in') => {
        const element = rows.has(row) ? relations.element(other) : undefined;
        if (!element) return;
        if (!links.has(row)) links.set(row, []);
        links.get(row)!.push({ type, direction, other: element });
    };
    for (const type of order) {
        for (const r of relations.relationships) {
            if (r.type.toLowerCase() !== type || r.sourceId === r.targetId) continue;
            add(r.sourceId, r.targetId, r.type, 'out');
            add(r.targetId, r.sourceId, r.type, 'in');
        }
    }
    return links;
}

/** One column per declared relationship and direction that any of the rows has. */
function relatedColumns(rows: readonly MemoElement[], links: RelatedLinks): GridRelatedColumn[] {
    const columns = new Map<string, { type: string; direction: 'out' | 'in'; kinds: Set<string> }>();
    for (const row of rows) {
        for (const { type, direction, other } of links.get(row.id) ?? []) {
            const key = `${type} ${direction}`;
            if (!columns.has(key)) columns.set(key, { type, direction, kinds: new Set() });
            columns.get(key)!.kinds.add(other.kind);
        }
    }
    return [...columns.values()].map(({ type, direction, kinds }) =>
        ({ type, direction, kind: direction === 'in' && kinds.size === 1 ? [...kinds][0] : undefined }));
}

/** The release of an element is named by its revision in that element's own row: the row has the name. */
const cellName = (link: { type: string; direction: 'out' | 'in'; other: MemoElement }): string =>
    (link.type === 'releaseOf' && link.direction === 'in' && link.other.attributes.revision) || link.other.name;

const namesOf = (links: RelatedLinks, id: string, column: GridRelatedColumn): string | undefined =>
    [...new Set((links.get(id) ?? []).filter(l => l.type === column.type && l.direction === column.direction).map(cellName))]
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).join(', ') || undefined;

const COMPOSES = 'composes';

/** The elements that are rows: a definition that is the kind of other rows is the project's own kind, not a row. */
export function gridRows(elements: MemoElement[]): MemoElement[] {
    const kinds = new Set(elements.map(el => el.kind));
    return elements.filter(el => !(el.isDefinition && kinds.has(el.shortName ?? el.name)));
}

/**
 * Build per-kind table sections over the view's visible elements.
 * Sections are ordered by row count (dominant kind first).
 */
export function buildGridTable(elements: MemoElement[], relations?: GridRelations): GridSection[] {
    // Composition among the rows is shown by nesting them, not by a column.
    const nested = relations?.declared?.some(type => type.toLowerCase() === COMPOSES) ?? false;
    const links = relatedLinks(elements, relations && { ...relations, declared: relations.declared?.filter(type => type.toLowerCase() !== COMPOSES) });
    const parentOf = new Map(nested ? relations!.relationships.filter(r => r.type === COMPOSES).map(r => [r.targetId, r.sourceId]) : []);
    const byId = new Map(elements.map(el => [el.id, el]));
    // A nested row stays with the row that holds it, also when the two are of different kinds.
    const sectionKind = (el: MemoElement): string => {
        const holder = byId.get(parentOf.get(el.id) ?? '');
        return holder ? sectionKind(holder) : el.kind;
    };
    const byKind = new Map<string, MemoElement[]>();
    for (const el of gridRows(elements)) {
        const kind = sectionKind(el);
        if (!byKind.has(kind)) byKind.set(kind, []);
        byKind.get(kind)!.push(el);
    }

    const sections: GridSection[] = [];
    for (const [kind, rows] of byKind) {
        const columns = pickColumns(rows);
        const related = relatedColumns(rows, links);
        const ids = new Set(rows.map(el => el.id));
        const parent = (id: string) => { const at = parentOf.get(id); return at !== undefined && ids.has(at) ? at : undefined; };
        const depth = (id: string): number => { const at = parent(id); return at === undefined ? 0 : 1 + depth(at); };
        const gridRows: GridRow[] = rows.map(el => ({
            element: el, parentId: parent(el.id), depth: depth(el.id),
            values: [...columns.map(c => cellValue(el, c, relations?.named)), ...related.map(c => namesOf(links, el.id, c))],
        }));
        const numeric = [...columns, ...related].map((_, ci) => {
            const present = gridRows.map(r => r.values[ci]).filter((v): v is string => v !== undefined);
            return present.length > 0 && present.every(v => Number.isFinite(Number(v)));
        });
        sections.push({ kind, columns, related, numeric, rows: gridRows });
    }
    return sections.sort((a, b) => b.rows.length - a.rows.length);
}

/** Sort a section's rows by column index (numeric-aware); -1 sorts by name. A nested row stays under the one that holds it. */
export function sortSection(
    section: GridSection,
    columnIndex: number,
    dir: 'asc' | 'desc',
): GridRow[] {
    const sign = dir === 'asc' ? 1 : -1;
    const sorted = [...section.rows].sort((a, b) => {
        if (columnIndex < 0) return a.element.name.localeCompare(b.element.name) * sign;
        const av = a.values[columnIndex];
        const bv = b.values[columnIndex];
        if (av === undefined && bv === undefined) return 0;
        if (av === undefined) return 1;   // empty cells always sink
        if (bv === undefined) return -1;
        if (section.numeric[columnIndex]) return (Number(av) - Number(bv)) * sign;
        return av.localeCompare(bv) * sign;
    });
    if (!sorted.some(row => row.parentId)) return sorted;
    const under = (parent: string | undefined): GridRow[] =>
        sorted.filter(row => row.parentId === parent).flatMap(row => [row, ...under(row.element.id)]);
    return under(undefined);
}

// ─── Matrix ──────────────────────────────────────────────────────────────────

export interface GridMatrix {
    rows: MemoElement[];
    cols: MemoElement[];
    /** `${rowId}|${colId}` → relationship types connecting the pair */
    cells: Map<string, string[]>;
    /** Relationship types present, for the legend */
    relTypes: string[];
}

/**
 * Relationship matrix over the view's elements. When the view declares
 * relationship types only those are marked; rows are the source side,
 * columns the target side. Returns undefined when no relationship among
 * the visible elements qualifies.
 */
export function buildGridMatrix(
    elements: MemoElement[],
    relationships: MemoRelationship[],
    declaredRelTypes?: string[],
): GridMatrix | undefined {
    const byId = new Map(elements.map(e => [e.id, e]));
    const declared = declaredRelTypes?.length
        ? new Set(declaredRelTypes.map(t => t.toLowerCase()))
        : undefined;

    const qualifying = relationships.filter(r =>
        byId.has(r.sourceId) && byId.has(r.targetId)
        && r.sourceId !== r.targetId
        && (!declared || declared.has(r.type.toLowerCase())));
    if (qualifying.length === 0) return undefined;

    const rowIds = new Set<string>();
    const colIds = new Set<string>();
    const cells = new Map<string, string[]>();
    const relTypes = new Set<string>();
    for (const r of qualifying) {
        rowIds.add(r.sourceId);
        colIds.add(r.targetId);
        relTypes.add(r.type);
        const key = `${r.sourceId}|${r.targetId}`;
        if (!cells.has(key)) cells.set(key, []);
        if (!cells.get(key)!.includes(r.type)) cells.get(key)!.push(r.type);
    }

    const byName = (a: MemoElement, b: MemoElement) =>
        a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name);
    return {
        rows: [...rowIds].map(id => byId.get(id)!).sort(byName),
        cols: [...colIds].map(id => byId.get(id)!).sort(byName),
        cells,
        relTypes: [...relTypes].sort(),
    };
}
