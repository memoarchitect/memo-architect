// A list of things as cover tiles, as a table or as the explorer's tree, and the icons that switch between them. Every
// page with a row of cover tiles uses these two. See docs/design/ui-guidelines.md.
//
// Views only: what the things are and what opening one does is the caller's.

import { useState, type ReactNode } from 'react';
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

function TreeRows({ items, depth = 0, above = '' }: { items: readonly TreeItem[]; depth?: number; above?: string }) {
    const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
    const toggle = (id: string) => setOpen(previous => { const next = new Set(previous); if (!next.delete(id)) next.add(id); return next; });
    return <>{items.map(item => {
        const under = above.includes(`|${item.id}|`) ? [] : item.under?.() ?? [], expanded = open.has(item.id);
        return <div key={item.id} role="none">
            <ExplorerTreeRow id={item.id} depth={depth} hasChildren={under.length > 0} expanded={expanded} selected={false} ariaLabel={item.title} title={item.title}
                label={item.element ? <ExplorerElementIdentity element={item.element} /> : item.title}
                color={item.element && elementColor(item.element)} icon={item.element ? undefined : <Glyph path={item.glyph ?? GLYPHS.page} size={14} />}
                count={under.length || undefined} onToggle={() => toggle(item.id)} onClick={item.onOpen} />
            {expanded && <TreeRows items={under} depth={depth + 1} above={`${above}|${item.id}|`} />}
        </div>;
    })}</>;
}

/** The things of one group, shown the way the page is set to. `per`: how many tiles a row shows; absent, they wrap. */
export function TileList({ view, label, items, columns, glyph, per }: {
    view: TileView; label: string; items: readonly TileItem[];
    /** The table's columns: the name's, then one for each cell. */
    columns: string[]; glyph?: string; per?: number | 'own';
}) {
    if (view === 'table') return <Table columns={columns} rows={items.map(item => ({ id: item.id, onOpen: item.onOpen, cells: item.row ?? [<TableLink onOpen={item.onOpen}>{item.title}</TableLink>, ...(item.cells ?? [item.meta])] }))} />;
    if (view === 'explorer') return <div className="ui-tree" role="group" aria-label={label}><TreeRows items={items.map(item => ({ glyph, ...item }))} /></div>;
    const tiles = items.map((item, index) => item.tile ?? <ExploreTile key={item.id} index={index} title={item.title} meta={item.meta} image={item.image} glyph={item.glyph ?? glyph} fallback={item.fallback} onOpen={item.onOpen} />);
    return per ? <Rail label={label} per={per === 'own' ? undefined : per}>{tiles}</Rail> : <div className="ui-tile-grid">{tiles}</div>;
}
