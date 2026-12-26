// The cards a dashboard's rails hold, each drawn one way (docs/design/ui-guidelines.md):
//
//   IconTile              an item's icon, white on a solid tile of the item's colour, as in the app menu
//   ListColumn + ListRow  rows of three in a white card, an icon tile, a title, a small line and Open
//   ArtCard               a tinted top with the icon tile on it, then a kicker, a title and a small line
//   WideCard              a large icon tile beside a title, a small line and chips
//   PreviewCard           a page's title, a badge and a small line, its first line of text under them
//   Bars + Bar            labelled bars with counts, in one card, two columns
//   NextCard              the dark card that says what to do next
//
// Tones are for the ground of a picture, never of an icon: numbered 0–4, `toneOf` picks one for a list position. They are tints of the colour of the item the
// page or section is about (lib/item-colors.ts); `ItemColors` sets it for a section about another item than its page.
// Views only: what a card opens is the caller's.

import type { ReactNode } from 'react';
import './cards.css';

export type Tone = 0 | 1 | 2 | 3 | 4;
export const toneOf = (index: number): Tone => (((index % 5) + 5) % 5) as Tone;

/** An outline icon from one SVG path, in the current colour. */
export function Glyph({ path, size = 20 }: { path: string; size?: number }) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={path} />
        </svg>
    );
}

export const GLYPHS = {
    book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
    view: 'M3 5h18v14H3zM3 10h18M9 10v9',
    element: 'M5 5h14v14H5z',
    viewpoint: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',
    folder: 'M3 6h6l2 2h10v11H3z',
    star: 'M12 2l2.9 6.3 6.9.8-5.1 4.7 1.4 6.8L12 17.3 5.9 20.6l1.4-6.8L2.2 9.1l6.9-.8z',
    page: 'M3 3h8v10H3zM13 3h8v6h-8zM13 11h8v10h-8zM3 15h8v6H3z',
    workflow: 'M4 6h5v4H4zM15 6h5v4h-5zM9 8h6M12 8v6M9.5 14h5v4h-5z',
    scenario: 'M5 5l14 7-14 7V5z',
    capability: 'M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z',
};

/** An item's icon, white on a solid tile of `--item` (`ItemColors`), the same on every page as in the app menu. */
export function IconTile({ path, size = 'medium' }: { path: string; size?: 'small' | 'medium' | 'large' }) {
    return <span className={`ui-icon-tile ui-icon-tile--${size}`}><Glyph path={path} size={{ small: 14, medium: 20, large: 26 }[size]} /></span>;
}

export function ListColumn({ children }: { children: ReactNode }) {
    return <div className="ui-list-col">{children}</div>;
}

export function ListRow({ icon, title, caption, onOpen, corner, faded, openLabel = 'Open' }: {
    icon: string; title: string; caption?: string; onOpen?: () => void; corner?: ReactNode; faded?: boolean;
    /** What the row's button says: Open, or Start for something not made yet. */
    openLabel?: string;
}) {
    return (
        <div className={faded ? 'ui-list-row ui-list-row--faded' : 'ui-list-row'}>
            <button type="button" className="ui-list-open" onClick={onOpen} disabled={!onOpen}>
                <IconTile path={icon} />
                <span className="ui-list-text">
                    <span className="ui-list-title">{title}</span>
                    {caption && <span className="ui-list-caption">{caption}</span>}
                </span>
            </button>
            {corner}
            {onOpen && <button type="button" className="ui-pill" onClick={onOpen} tabIndex={-1}>{openLabel}</button>}
        </div>
    );
}

export function ArtCard({ icon, tone, kicker, title, caption, onOpen, corner }: {
    icon: string; tone: Tone; kicker?: string; title: string; caption?: string; onOpen: () => void; corner?: ReactNode;
}) {
    return (
        <div className="ui-art-card">
            <button type="button" className="ui-art-open" onClick={onOpen}>
                <span className={`ui-art-top ui-tone-${tone}`}><IconTile path={icon} /></span>
                <span className="ui-art-text">
                    {kicker && <span className="ui-card-kicker2">{kicker}</span>}
                    <span className="ui-art-title">{title}</span>
                    {caption && <span className="ui-list-caption">{caption}</span>}
                </span>
            </button>
            {corner && <span className="ui-card-corner">{corner}</span>}
        </div>
    );
}

export function WideCard({ icon, title, caption, chips = [], onOpen }: {
    icon: string; title: string; caption?: string; chips?: string[]; onOpen: () => void;
}) {
    return (
        <button type="button" className="ui-wide-card" onClick={onOpen}>
            <IconTile path={icon} size="large" />
            <span className="ui-wide-text">
                <span className="ui-art-title">{title}</span>
                {caption && <span className="ui-list-caption">{caption}</span>}
                {chips.length > 0 && <span className="ui-chips">{chips.map(chip => <span key={chip} className="ui-chip">{chip}</span>)}</span>}
            </span>
        </button>
    );
}

/** `excerpt`: the page's first line of text; absent, the card says the page has none yet. */
export function PreviewCard({ title, excerpt, badge, badgeTone, caption, onOpen }: {
    title: string; excerpt?: string | null; badge?: string; badgeTone?: Tone; caption?: string; onOpen: () => void;
}) {
    return (
        <button type="button" className="ui-preview-card" onClick={onOpen}>
            <span className="ui-art-text">
                <span className="ui-art-title">{title}</span>
                <span className="ui-preview-meta">
                    {badge && <span className={`ui-badge ui-tone-${badgeTone ?? 1}`}>{badge}</span>}
                    {caption}
                </span>
            </span>
            <span className="ui-preview-excerpt">
                <span className={excerpt ? 'ui-preview-lines' : 'ui-preview-lines ui-preview-lines--none'}>{excerpt || 'No text yet'}</span>
            </span>
        </button>
    );
}

export function Bars({ title, unit, children }: { title: string; unit?: string; children: ReactNode }) {
    return (
        <div className="ui-bars">
            <div className="ui-bars-head"><span className="ui-bars-title">{title}</span>{unit && <span className="ui-list-caption">{unit}</span>}</div>
            <div className="ui-bars-grid">{children}</div>
        </div>
    );
}

/** One bar: `share` is 0–1 of the widest; `color` is the thing's own colour. */
export function Bar({ label, count, share, color, onOpen }: { label: string; count: number; share: number; color: string; onOpen?: () => void }) {
    return (
        <button type="button" className="ui-bar" onClick={onOpen} disabled={!onOpen}>
            <span className="ui-bar-head"><span>{label}</span><span className="ui-bar-count">{count}</span></span>
            <span className="ui-bar-track"><span className="ui-bar-fill" style={{ width: `${Math.round(Math.max(0, Math.min(1, share)) * 100)}%`, background: color }} /></span>
        </button>
    );
}

/** The same bars as a table: a row per thing, a column per measure, each bar a share of the widest in its column. */
export function BarTable<K extends string>({ title, unit, rowsAre, columns, rows }: {
    title: string; unit?: string;
    /** What a row is, for a screen reader. */
    rowsAre: string;
    columns: { key: K; label: string; color: string; onOpen?: () => void }[];
    rows: { key: string; label: string; counts: Record<K, number> }[];
}) {
    return (
        <div className="ui-bars">
            <div className="ui-bars-head"><span className="ui-bars-title">{title}</span>{unit && <span className="ui-list-caption">{unit}</span>}</div>
            <table className="ui-bar-table">
                <thead><tr>
                    <th scope="col" aria-label={rowsAre} />
                    {columns.map(column => <th key={column.key} scope="col"><button type="button" onClick={column.onOpen} disabled={!column.onOpen}>{column.label}</button></th>)}
                </tr></thead>
                <tbody>{rows.map(row => (
                    <tr key={row.key}>
                        <th scope="row">{row.label}</th>
                        {columns.map(column => {
                            const count = row.counts[column.key];
                            const most = Math.max(1, ...rows.map(other => other.counts[column.key]));
                            return (
                                <td key={column.key} className={count === 0 ? 'ui-bar-none' : undefined}>
                                    <span className="ui-bar-count">{count.toLocaleString()}</span>
                                    <span className="ui-bar-track"><span className="ui-bar-fill" style={{ width: `${(count / most) * 100}%`, background: column.color }} /></span>
                                </td>
                            );
                        })}
                    </tr>
                ))}</tbody>
            </table>
        </div>
    );
}

export function NextCard({ eyebrow, title, text, action, onAction }: {
    eyebrow: string; title: string; text?: string; action: string; onAction: () => void;
}) {
    return (
        <div className="ui-next" data-testid="next-action">
            <span className="ui-next-glow" aria-hidden="true" />
            <span className="ui-next-eyebrow">{eyebrow}</span>
            <span className="ui-next-title">{title}</span>
            {text && <span className="ui-next-text">{text}</span>}
            <span className="ui-next-spacer" />
            <button type="button" className="ui-next-go" onClick={onAction}>{action} →</button>
        </div>
    );
}
