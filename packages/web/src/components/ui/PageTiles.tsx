// Pages offered as tiles: a quiet grid of rounded cards, each a page to open, with an optional caption under its
// name. The Dashboard page lists viewpoint pages and custom dashboards this way. See docs/design/ui-guidelines.md.
//
// A view only: what a tile opens is the caller's. `Segmented` is the two-or-three-way choice used inside a tile.

import type { ReactNode } from 'react';
import './page-tiles.css';

export function PageTiles({ label, children }: { label: string; children: ReactNode }) {
    return <div className="pt-grid memo-widget" role="group" aria-label={label}>{children}</div>;
}

export function PageTile({ title, caption, onOpen }: { title: string; caption?: string; onOpen: () => void }) {
    return (
        <button type="button" className="pt-tile" onClick={onOpen}>
            <span className="pt-title">{title}</span>
            {caption && <span className="pt-caption">{caption}</span>}
        </button>
    );
}

/** A tile that holds a small form, such as a new page's name; `children` is the form. */
export function PageTileForm({ children }: { children: ReactNode }) {
    return <div className="pt-tile pt-tile--form">{children}</div>;
}

/** The tile that starts something new: an accent "+" and a name. */
export function AddTile({ label, onAdd }: { label: string; onAdd: () => void }) {
    return (
        <button type="button" className="pt-tile pt-tile--add" onClick={onAdd}>
            <span className="pt-plus" aria-hidden="true">+</span>
            <span className="pt-title">{label}</span>
        </button>
    );
}

/** A choice of a few, side by side, the chosen one raised. */
export function Segmented<T extends string>({ label, options, value, onChange }: {
    label: string; options: readonly { value: T; label: string; title?: string }[]; value: T; onChange: (value: T) => void;
}) {
    return (
        <div className="pt-segmented" role="radiogroup" aria-label={label}>
            {options.map(option => (
                <button key={option.value} type="button" role="radio" aria-checked={option.value === value} title={option.title}
                    className={option.value === value ? 'pt-segment pt-segment--on' : 'pt-segment'} onClick={() => onChange(option.value)}>
                    {option.label}
                </button>
            ))}
        </div>
    );
}
