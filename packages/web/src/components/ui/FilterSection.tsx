// The one way the Model Explorer offers a filter: a folding section titled "Filter <things>", with
// the number chosen beside the title, a "Show all" that clears it, an optional search, and a list of
// checkbox rows, each with its count. See docs/design/ui-guidelines.md, "Filters".
//
// A view, not a model: it takes plain props and knows nothing of SysML, the store or the registry.
// The component that uses it decides what is listed and what choosing a row does.

import type { ReactNode } from 'react';
import { ChevronIcon } from './ChevronIcon';
import { SearchField } from './Controls';
import './controls.css';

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
        <details className="ui-filter">
            <summary>
                <ChevronIcon expanded={false} className="ui-filter-chevron" />
                <span>Filter {things}</span>
                {chosen > 0 && <span className="ui-filter-count" aria-label={`${chosen} chosen`}>{chosen}</span>}
            </summary>
            <div className="ui-filter-body">
                {search && <SearchField value={search.value} onChange={search.onChange} placeholder={search.placeholder} label={search.label} />}
                <div className="ui-filter-actions">
                    <button type="button" onClick={onShowAll}>Show all</button>
                    {actions}
                </div>
                <div className={scroll ? 'ui-filter-rows--scroll' : undefined}>{children}</div>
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
        <label className="ui-filter-row" style={depth ? { paddingLeft: `${depth * 14}px` } : undefined}>
            <input type="checkbox" checked={checked} onChange={onToggle} />
            <span className="flex-1 truncate">{label}{note && <span className="ui-filter-note">{note}</span>}</span>
            {count !== undefined && <span className="ui-filter-row-count">{count}</span>}
        </label>
    );
}

/** A heading over some rows of a `FilterSection`. */
export function FilterGroupLabel({ children }: { children: ReactNode }) {
    return <div className="ui-filter-group">{children}</div>;
}

/** What a `FilterSection` says when its search matches nothing. */
export function FilterEmpty({ children }: { children: ReactNode }) {
    return <div className="ui-filter-empty">{children}</div>;
}
