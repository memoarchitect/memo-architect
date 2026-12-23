// A sheet: a panel that slides in from the right over a dimmed page, with a title and Done. Escape or a click on the
// dimmed page closes it too. Also the switch its rows use. See docs/design/ui-guidelines.md.
//
// A view only: what its rows change is the caller's.

import { useEffect, type ReactNode } from 'react';
import './sheet.css';

/** `wide`: room for a picture across the page, such as a tree of systems. */
export function Sheet({ title, note, onClose, wide = false, children }: { title: string; note?: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
    useEffect(() => {
        const close = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
        window.addEventListener('keydown', close);
        return () => window.removeEventListener('keydown', close);
    }, [onClose]);
    return (
        <div className="ui-sheet-scrim">
            <button type="button" className="ui-sheet-away" aria-label="Close" tabIndex={-1} onClick={onClose} />
            <aside className={wide ? 'ui-sheet ui-sheet--wide' : 'ui-sheet'} role="dialog" aria-modal="true" aria-label={title}>
                <div className="ui-sheet-head">
                    <span className="ui-sheet-title">{title}</span>
                    <button type="button" className="ui-sheet-done" onClick={onClose}>Done</button>
                </div>
                {note && <p className="ui-sheet-note">{note}</p>}
                {children}
            </aside>
        </div>
    );
}

/** Rows grouped in one rounded box, as a sheet lists them. */
export function SheetList({ children }: { children: ReactNode }) {
    return <div className="ui-sheet-list">{children}</div>;
}

export function SheetRow({ children }: { children: ReactNode }) {
    return <div className="ui-sheet-row">{children}</div>;
}

/** An on/off switch: a track with a knob, mint when on. */
export function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
    return (
        <button type="button" role="switch" aria-checked={on} aria-label={label} className={on ? 'ui-switch ui-switch--on' : 'ui-switch'} onClick={() => onChange(!on)}>
            <span className="ui-switch-knob" />
        </button>
    );
}
