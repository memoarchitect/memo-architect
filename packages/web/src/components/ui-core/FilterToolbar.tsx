// The line of controls over a list: which system, a search where the list has one, counts that filter it, how it is
// shown, and what can be added. Every part is left out when it is not given.

import type { ReactNode } from 'react';
import { SearchField, Segmented } from '../ui/Controls';
import '../ui/cards.css';
import './ui-core.css';

export interface CountPill { id: string; label: string; count: number; title?: string }
export interface ToolbarAction { label: string; onClick: () => void; title?: string; disabled?: boolean }

export interface FilterToolbarProps<V extends string = string> {
    label: string;
    /** Which system, which scope: usually a `SystemSelect`. */
    picker?: ReactNode;
    search?: { value: string; onChange: (value: string) => void; placeholder: string };
    pills?: { options: readonly CountPill[]; /** The one filtered by; none shows everything. */ value?: string; onChange: (id: string | undefined) => void };
    view?: { label: string; options: readonly { value: V; label: string }[]; value: V; onChange: (value: V) => void };
    /** At the end of the line, before the actions: a switch of its own. */
    end?: ReactNode;
    actions?: readonly ToolbarAction[];
}

export function FilterToolbar<V extends string = string>({ label, picker, search, pills, view, end, actions }: FilterToolbarProps<V>) {
    return <div className="uc-toolbar" role="toolbar" aria-label={label}>
        {picker}
        {search && <div className="uc-toolbar-search"><SearchField {...search} /></div>}
        {pills && pills.options.length > 0 && <div className="uc-pills" role="group" aria-label="Filter">{pills.options.map(({ id, label: name, count, title }) =>
            <button key={id} type="button" title={title} aria-pressed={pills.value === id} onClick={() => pills.onChange(pills.value === id ? undefined : id)}>{name} <span>{count}</span></button>)}</div>}
        <div className="uc-toolbar-end">
            {view && <Segmented {...view} />}
            {end}
            {actions?.map(({ label: name, ...action }) => <button key={name} type="button" className="ui-pill" {...action}>{name}</button>)}
        </div>
    </div>;
}
