// Small controls every panel shares, drawn the same quiet way: a search field, a borderless icon button and a
// segmented choice. See docs/design/ui-guidelines.md. Views only: what they do is the caller's.

import type { KeyboardEvent, ReactNode } from 'react';
import './controls.css';

/** A search box: a magnifier, a soft filled field, no border until it has focus. */
export function SearchField({ value, onChange, placeholder, label, onKeyDown, autoFocus }: {
    value: string; onChange: (value: string) => void; placeholder: string; label?: string;
    onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
    /** Take the keyboard when shown: where typing is the quickest way in (a picker over thousands of parts). */
    autoFocus?: boolean;
}) {
    return (
        <label className="ui-search">
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <circle cx="7" cy="7" r="4.75" stroke="currentColor" strokeWidth="1.6" />
                <path d="M10.5 10.5 14 14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            <input type="search" value={value} placeholder={placeholder} aria-label={label ?? placeholder}
                onChange={event => onChange(event.target.value)} onKeyDown={onKeyDown} autoFocus={autoFocus} />
        </label>
    );
}

/** An icon button with no box: the icon alone, a soft ground on hover, tinted while `pressed`. */
export function ToolButton({ label, title, pressed, onClick, children, dataState, disabled }: {
    label: string; title?: string; pressed?: boolean; onClick: () => void; children: ReactNode; dataState?: string; disabled?: boolean;
}) {
    return (
        <button type="button" className={pressed ? 'ui-tool ui-tool--on' : 'ui-tool'} aria-label={label} title={title ?? label}
            aria-pressed={pressed} data-state={dataState} onClick={onClick} disabled={disabled}>
            {children}
        </button>
    );
}

/** A choice of a few, side by side, the chosen one raised. */
export function Segmented<T extends string>({ label, options, value, onChange, wrap = false }: {
    label: string; options: readonly { value: T; label: string; title?: string; /** Shown instead of the label, which then names it. */ icon?: ReactNode }[]; value: T; onChange: (value: T) => void;
    /** Takes a second line where one is too narrow, as in a panel; else it keeps to one, as in a toolbar. */
    wrap?: boolean;
}) {
    return (
        <div className={wrap ? 'ui-segmented ui-segmented--wrap' : 'ui-segmented'} role="radiogroup" aria-label={label}>
            {options.map(option => (
                <button key={option.value} type="button" role="radio" aria-checked={option.value === value} title={option.title ?? (option.icon ? option.label : undefined)} aria-label={option.icon ? option.label : undefined}
                    className={option.value === value ? 'ui-segment ui-segment--on' : 'ui-segment'} onClick={() => onChange(option.value)}>
                    {option.icon ?? option.label}
                </button>
            ))}
        </div>
    );
}
