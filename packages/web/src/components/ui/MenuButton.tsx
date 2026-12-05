// An icon button that opens a short list of named choices, the current one ticked. Use it where a setting has a few
// values and an icon alone would not say them (docs/design/ui-guidelines.md). A view only: the value is the caller's.

import { useEffect, useRef, useState, type ReactNode } from 'react';
import './menu-button.css';

export function MenuButton<T extends string>({ label, icon, options, value, onChange }: {
    /** What the button sets ("Long names"): its tooltip and the menu's heading. */
    label: string;
    icon: ReactNode;
    options: readonly { value: T; label: string; icon?: ReactNode }[];
    value: T;
    onChange: (value: T) => void;
}) {
    const [open, setOpen] = useState(false);
    const box = useRef<HTMLSpanElement>(null);
    useEffect(() => {
        if (!open) return;
        const away = (event: MouseEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(false); };
        const key = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
        window.addEventListener('mousedown', away);
        window.addEventListener('keydown', key);
        return () => { window.removeEventListener('mousedown', away); window.removeEventListener('keydown', key); };
    }, [open]);
    const current = options.find(option => option.value === value);
    return (
        <span ref={box} className="ui-menu-anchor">
            <button type="button" className={open ? 'ui-tool ui-tool--on' : 'ui-tool'} aria-haspopup="menu" aria-expanded={open}
                aria-label={`${label}: ${current?.label ?? value}`} title={`${label}: ${current?.label ?? value}`} onClick={() => setOpen(was => !was)}>
                {icon}
            </button>
            {open && (
                <div role="menu" aria-label={label} className="ui-menu">
                    <div className="ui-menu-heading">{label}</div>
                    {options.map(option => (
                        <button key={option.value} type="button" role="menuitemradio" aria-checked={option.value === value} className="ui-menu-item"
                            onClick={() => { onChange(option.value); setOpen(false); }}>
                            <span className="ui-menu-icon">{option.icon}</span>
                            <span className="ui-menu-label">{option.label}</span>
                            <span className="ui-menu-tick" aria-hidden="true">{option.value === value ? '✓' : ''}</span>
                        </button>
                    ))}
                </div>
            )}
        </span>
    );
}
