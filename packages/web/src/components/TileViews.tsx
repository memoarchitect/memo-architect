// A list of things as cover tiles, as a table or as the explorer's tree, and the icons that switch between them. Every
// page with a row of cover tiles uses these two. See docs/design/ui-guidelines.md.
//
// Views only: what the things are and what opening one does is the caller's.

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { MemoElement } from '@engine/browser';
import type { TileView } from '../lib/tile-view';
import { elementColor } from '../lib/element-colors';
import { ExplorerElementIdentity } from './ExplorerElementIdentity';
import { ExplorerTreeRow } from './ExplorerTreeRow';
import { Glyph, GLYPHS } from './ui/Cards';
import { Segmented } from './ui/Controls';
import { ExploreTile } from './ui/ExploreSection';
import { Rail } from './ui/Rail';
import './tile-views.css';

const ICONS = {
    tiles: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
    table: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 10h18M3 15h18M9 10v10" /></>,
    explorer: <path d="M4 5h16M8 5v14M8 12h12M8 19h12" />,
    diagram: <><rect x="8" y="3" width="8" height="5" rx="1" /><rect x="3" y="16" width="7" height="5" rx="1" /><rect x="14" y="16" width="7" height="5" rx="1" /><path d="M12 8v4M6.5 16v-4h11v4" /></>,
};
const LABELS = { tiles: 'Tiles', table: 'Table', explorer: 'Explorer', diagram: 'Tree' };

/** The icons that switch a page's lists. `labels` renames one, such as the diagram. */
export function ViewSwitch<T extends keyof typeof ICONS = TileView>({ value, onChange, views = ['tiles', 'table', 'explorer'] as T[], labels }: {
    value: T; onChange: (view: T) => void; views?: readonly T[]; labels?: Partial<Record<T, string>>;
}) {
    return <Segmented label="Show as" value={value} onChange={onChange} options={views.map(view => ({
        value: view, label: labels?.[view] ?? LABELS[view],
        icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[view]}</svg>,
    }))} />;
}

/** The table of a page. */
export function Table({ columns, rows }: { columns: string[]; rows: { id: string; cells: ReactNode[]; onOpen?: () => void }[] }) {
    return (
        <div className="ui-table"><table>
            <thead><tr>{columns.map(column => <th key={column}>{column}</th>)}</tr></thead>
            <tbody>{rows.map(row => <tr key={row.id} onClick={row.onOpen} className={row.onOpen && 'ui-table-open'}>{row.cells.map((cell, i) => <td key={i}>{cell || '—'}</td>)}</tr>)}</tbody>
        </table></div>
    );
}

/** A name in a table that opens something. */
export function TableLink({ onOpen, children }: { onOpen: () => void; children: ReactNode }) {
    return <button type="button" className="ui-table-link" onClick={event => { event.stopPropagation(); onOpen(); }}>{children}</button>;
}

/** A row of the explorer's tree, and what is under it. */
export interface TreeItem { id: string; title: string; element?: MemoElement; glyph?: string; onOpen: () => void; under?: () => TreeItem[] }

export interface TileItem extends TreeItem {
    /** One short line under the title. */
    meta?: string;
    image?: string;
    fallback?: ReactNode;
    /** The page's own tile, where it is more than a cover. */
    tile?: ReactNode;
    /** The table's cells after the name. */
    cells?: ReactNode[];
    /** The whole table row, where the name is not all that opens in it. */
    row?: ReactNode[];
}

const SEP = '\u0000';
const underOf = (item: TreeItem, above: readonly string[]) => above.includes(item.id) ? [] : item.under?.() ?? [];

/** The way to the item `ids` end at, passing the others in order; the first found. */
function wayTo(items: readonly TreeItem[], ids: readonly string[], above: readonly string[] = []): string[] | undefined {
    if (!ids.length) return undefined;
    for (const item of items) {
        const way = [...above, item.id], left = item.id === ids[0] ? ids.slice(1) : ids;
        if (!left.length) return way;
        const found = wayTo(underOf(item, above), left, way);
        if (found) return found;
    }
    return undefined;
}

/** The explorer's tree. `at`: the ids that lead to the open item, which is marked, with the rows above it unfolded.
 * `query` keeps the rows that match, with the way to them. */
export function Tree({ items, at = [], query = '' }: { items: readonly TreeItem[]; at?: readonly string[]; query?: string }) {
    const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
    const wanted = at.join(SEP), words = query.trim().toLowerCase();
    const way = useMemo(() => wayTo(items, wanted ? wanted.split(SEP) : [])?.join(SEP), [items, wanted]);
    useEffect(() => {
        if (way === undefined) return;
        const ids = way.split(SEP);
        setOpen(previous => new Set([...previous, ...ids.map((_, i) => ids.slice(0, i + 1).join(SEP))]));
    }, [way]);
    const toggle = (key: string) => setOpen(previous => { const next = new Set(previous); if (!next.delete(key)) next.add(key); return next; });
    const named = (item: TreeItem) => [item.title, item.element?.shortId].some(text => text?.toLowerCase().includes(words));
    const holds = (item: TreeItem, above: readonly string[]): boolean => underOf(item, above).some(child => named(child) || holds(child, [...above, item.id]));
    const rows = (list: readonly TreeItem[], above: readonly string[], all: boolean): ReactNode[] => list.flatMap(item => {
        const path = [...above, item.id], key = path.join(SEP), under = underOf(item, above), found = !!words && holds(item, above), shown = all || named(item);
        if (words && !shown && !found) return [];
        const expanded = found || open.has(key);
        return [<div key={item.id} role="none">
            <ExplorerTreeRow id={item.id} depth={above.length} hasChildren={under.length > 0} expanded={expanded} selected={key === way} reveal ariaLabel={item.title} title={item.title}
                label={item.element ? <ExplorerElementIdentity element={item.element} /> : item.title}
                color={item.element && elementColor(item.element)} icon={item.element ? undefined : <Glyph path={item.glyph ?? GLYPHS.page} size={14} />}
                count={under.length || undefined} onToggle={() => toggle(key)} onClick={item.onOpen} />
            {expanded && rows(under, path, shown)}
        </div>];
    });
    const list = rows(items, [], !words);
    return list.length ? <>{list}</> : <p role="status" className="ui-tree-none">{words ? 'Nothing matches.' : 'Nothing to list.'}</p>;
}

/** The things of one group, shown the way the page is set to. `per`: how many tiles a row shows; absent, they wrap. */
export function TileList({ view, label, items, columns, glyph, per }: {
    view: TileView; label: string; items: readonly TileItem[];
    /** The table's columns: the name's, then one for each cell. */
    columns: string[]; glyph?: string; per?: number | 'own';
}) {
    if (view === 'table') return <Table columns={columns} rows={items.map(item => ({ id: item.id, onOpen: item.onOpen, cells: item.row ?? [<TableLink onOpen={item.onOpen}>{item.title}</TableLink>, ...(item.cells ?? [item.meta])] }))} />;
    if (view === 'explorer') return <div className="ui-tree" role="group" aria-label={label}><Tree items={items.map(item => ({ glyph, ...item }))} /></div>;
    const tiles = items.map((item, index) => item.tile ?? <ExploreTile key={item.id} index={index} title={item.title} meta={item.meta} image={item.image} glyph={item.glyph ?? glyph} fallback={item.fallback} onOpen={item.onOpen} />);
    return per ? <Rail label={label} per={per === 'own' ? undefined : per}>{tiles}</Rail> : <div className="ui-tile-grid">{tiles}</div>;
}
