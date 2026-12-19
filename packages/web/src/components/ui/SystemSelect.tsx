// The one way Architect offers a choice of system: a button that names the system chosen and opens a dialog (the
// app's Sheet) listing the systems as the model holds them, each indented under the system of systems or virtual
// system that holds it, with a word after a virtual system ("virtual") and a system others build ("external"). A
// search narrows the list; the current one is ticked; choosing one closes the dialog. See
// docs/design/ui-guidelines.md, "Choosing a system".
//
// A view, not a model: it takes the lines to show (made by `systemChoices` in lib/workspace-scope.ts and
// given by `useSystemChoices`) and says which was chosen. What a choice does is the caller's.

import { useMemo, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Sheet, SheetList } from './Sheet';
import './system-select.css';
/** One line: a key unique to the line, what choosing it gives, its text, how deep it sits, an optional word after it. */
export interface SystemSelectLine {
    key: string;
    value: string;
    label: string;
    depth: number;
    tag?: string;
}

export interface SystemSelectProps {
    choices: readonly SystemSelectLine[];
    value: string;
    onChange: (value: string) => void;
    /** The control's accessible name, also what tests find it by. */
    label: string;
    /** Lines above the systems: "Whole model", or a placeholder while nothing is chosen. */
    leading?: readonly { value: string; label: string }[];
    searchable?: boolean;
    disabled?: boolean;
    style?: CSSProperties;
    title?: string;
}

export function SystemSelect({ choices, value, onChange, label, leading = [], searchable, disabled, style, title }: SystemSelectProps) {
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState('');
    const lines = useMemo(() => [
        ...leading.map(line => ({ key: `leading:${line.value}:${line.label}`, value: line.value, label: line.label, depth: 0, tag: undefined as string | undefined })),
        ...choices,
    ], [leading, choices]);
    const current = lines.find(line => line.value === value);
    const term = search.trim().toLowerCase();
    const shown = term ? lines.filter(line => `${line.label} ${line.tag ?? ''}`.toLowerCase().includes(term)) : lines;
    const close = () => { setOpen(false); setSearch(''); };
    const choose = (next: string) => { close(); if (next !== value) onChange(next); };
    return (
        <>
            <button type="button" className="ui-system-select" aria-label={label} aria-haspopup="dialog" aria-expanded={open}
                title={title} disabled={disabled} style={style} onClick={() => setOpen(true)}>
                <span className="ui-system-select-name">{current?.label ?? 'Choose…'}</span>
                <span className="ui-system-select-caret" aria-hidden="true">▾</span>
            </button>
            {/* At the page's root: a caller may hold the button in a <label>, whose clicks would reach it. */}
            {open && createPortal(
                <Sheet title={label} onClose={close}>
                    {(searchable || lines.length > 8) && (
                        <input className="ui-system-search" aria-label={`Search ${label}`} placeholder="Find a system…" autoFocus
                            value={search} onChange={event => setSearch(event.target.value)} />
                    )}
                    <SheetList>
                        <div role="listbox" aria-label={label}>
                            {shown.map(line => (
                                <button key={line.key} type="button" role="option" aria-selected={line.value === value} data-value={line.value}
                                    className="ui-system-option" style={{ paddingLeft: 12 + (term ? 0 : line.depth) * 18 }}
                                    onClick={() => choose(line.value)}>
                                    <span className="ui-system-option-name">{line.label}</span>
                                    {line.tag && <span className="ui-system-option-tag">{line.tag}</span>}
                                    {line.value === value && <span className="ui-system-option-tick" aria-hidden="true">✓</span>}
                                </button>
                            ))}
                            {shown.length === 0 && <p className="ui-system-none">No system matches.</p>}
                        </div>
                    </SheetList>
                </Sheet>,
                document.body,
            )}
        </>
    );
}
