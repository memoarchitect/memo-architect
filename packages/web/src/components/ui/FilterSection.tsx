// The one way the Model Explorer offers a filter: a folding section titled "Filter <things>", with
// the number chosen beside the title, a "Show all" that clears it, an optional search, and a list of
// checkbox rows, each with its count. See docs/design/ui-guidelines.md, "Filters".
//
// A view, not a model: it takes plain props and knows nothing of SysML, the store or the registry.
// The component that uses it decides what is listed and what choosing a row does.

import type { ReactNode } from 'react';
import { COLOR, FONT } from '../../styles/tokens';

export interface FilterSectionProps {
    /** What is filtered, plural and lower case: "systems", "technologies", "element types". */
    things: string;
    /** How many rows are chosen; 0 means nothing is filtered and everything shows. */
    chosen: number;
    onShowAll: () => void;
    /** A search box above the rows, for lists long enough to need one. */
    search?: { value: string; onChange: (value: string) => void; placeholder: string; label: string };
    /** Controls beside "Show all", such as "Only these 12". */
    actions?: ReactNode;
    /** The rows: `FilterRow`s, optionally under `FilterGroupLabel`s. */
    children: ReactNode;
    /** Scroll the rows past this height. */
    scroll?: boolean;
}

export function FilterSection({ things, chosen, onShowAll, search, actions, children, scroll }: FilterSectionProps) {
    return (
        <details className="px-3 py-1.5 flex-shrink-0" style={{ borderBottom: `1px solid ${COLOR.border}`, fontSize: FONT.xs }}>
            <summary style={{ cursor: 'pointer', color: COLOR.secondary }}>Filter {things}{chosen ? ` (${chosen})` : ''}</summary>
            <div className="mt-1">
                {search && (
                    <input
                        type="text" value={search.value} onChange={event => search.onChange(event.target.value)} aria-label={search.label}
                        placeholder={search.placeholder} className="w-full px-2 py-1 rounded mb-1"
                        style={{ border: `1px solid ${COLOR.border}`, fontSize: FONT.xs }}
                    />
                )}
                <div className="flex gap-3 mb-1">
                    <button type="button" onClick={onShowAll} style={{ color: COLOR.accent, fontSize: FONT.xs }}>Show all</button>
                    {actions}
                </div>
                {scroll ? <div className="max-h-40 overflow-y-auto">{children}</div> : children}
            </div>
        </details>
    );
}

/**
 * One choice in a `FilterSection`: a checkbox, its label and, when given, how many it holds. `depth` indents a row
 * under the row that holds it; `note` is a faint word after the label ("virtual", "external").
 */
export function FilterRow({ label, checked, onToggle, count, depth = 0, note }: {
    label: string; checked: boolean; onToggle: () => void; count?: number; depth?: number; note?: string;
}) {
    return (
        <label className="flex items-center gap-1 py-0.5" style={depth ? { paddingLeft: `${depth * 12}px` } : undefined}>
            <input type="checkbox" checked={checked} onChange={onToggle} />
            <span className="flex-1 truncate">{label}{note && <span style={{ color: COLOR.faint, marginLeft: '6px' }}>{note}</span>}</span>
            {count !== undefined && <span style={{ color: COLOR.faint }}>{count}</span>}
        </label>
    );
}

/** A heading over some rows of a `FilterSection`. */
export function FilterGroupLabel({ children }: { children: ReactNode }) {
    return <div style={{ color: COLOR.muted, fontWeight: 600, margin: '4px 0 1px' }}>{children}</div>;
}
