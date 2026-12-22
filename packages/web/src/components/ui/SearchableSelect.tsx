import { useEffect, useMemo, useRef, useState } from 'react';
import './searchable-select.css';

export interface SearchableSelectOption {
    value: string;
    label: string;
    badge?: string;
    depth?: number;
    group?: string;
}

export interface SearchableSelectProps {
    options: readonly SearchableSelectOption[];
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    ariaLabel: string;
    minWidth?: number;
}

/**
 * Modern inline type-to-filter combobox: click or start typing to filter and select
 * with mouse or keyboard (ArrowUp / ArrowDown / Enter / Escape).
 */
export function SearchableSelect({
    options,
    value,
    onChange,
    placeholder = 'Type to search…',
    ariaLabel,
    minWidth = 260,
}: SearchableSelectProps) {
    const [open, setOpen] = useState(false);
    const [typing, setTyping] = useState(false);
    const [query, setQuery] = useState('');
    const [highlight, setHighlight] = useState(0);
    const wrapRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    const selected = useMemo(
        () => options.find(o => o.value === value),
        [options, value],
    );

    const filtered = useMemo(() => {
        const q = typing ? query.trim().toLowerCase() : '';
        if (!q) return options;
        return options.filter(o =>
            `${o.label} ${o.badge ?? ''} ${o.group ?? ''}`.toLowerCase().includes(q),
        );
    }, [options, query, typing]);

    useEffect(() => {
        setHighlight(0);
    }, [query, open]);

    useEffect(() => {
        if (!open) return;
        const onDown = (e: MouseEvent) => {
            if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
                setOpen(false);
                setTyping(false);
                setQuery('');
            }
        };
        document.addEventListener('mousedown', onDown);
        return () => document.removeEventListener('mousedown', onDown);
    }, [open]);

    const selectOption = (opt: SearchableSelectOption) => {
        onChange(opt.value);
        setOpen(false);
        setTyping(false);
        setQuery('');
        inputRef.current?.blur();
    };

    const displayValue = typing ? query : (selected?.label ?? '');

    return (
        <div ref={wrapRef} className="ss-wrap" style={{ minWidth }}>
            <div
                className={`ss-field${open ? ' is-open' : ''}`}
                onClick={() => {
                    setOpen(true);
                    inputRef.current?.focus();
                }}
            >
                <input
                    ref={inputRef}
                    type="text"
                    role="combobox"
                    aria-label={ariaLabel}
                    aria-expanded={open}
                    aria-autocomplete="list"
                    className={`ss-input${typing ? ' is-typing' : ''}`}
                    value={displayValue}
                    placeholder={selected?.label || placeholder}
                    onFocus={() => {
                        setOpen(true);
                        if (!typing) {
                            setTyping(true);
                            setQuery('');
                        }
                    }}
                    onChange={e => {
                        setOpen(true);
                        setTyping(true);
                        setQuery(e.target.value);
                    }}
                    onKeyDown={e => {
                        if (e.key === 'ArrowDown') {
                            e.preventDefault();
                            setOpen(true);
                            setHighlight(h => (filtered.length ? (h + 1) % filtered.length : 0));
                        } else if (e.key === 'ArrowUp') {
                            e.preventDefault();
                            setOpen(true);
                            setHighlight(h => (filtered.length ? (h - 1 + filtered.length) % filtered.length : 0));
                        } else if (e.key === 'Enter' && open && filtered[highlight]) {
                            e.preventDefault();
                            selectOption(filtered[highlight]);
                        } else if (e.key === 'Escape') {
                            setOpen(false);
                            setTyping(false);
                            setQuery('');
                            inputRef.current?.blur();
                        }
                    }}
                />
                {!typing && selected?.badge && (
                    <span className="ss-badge">{selected.badge}</span>
                )}
                <svg
                    className={`ss-caret${open ? ' is-open' : ''}`}
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                >
                    <polyline points="6 9 12 15 18 9" />
                </svg>
            </div>

            {open && (
                <div role="listbox" aria-label={ariaLabel} className="ss-menu">
                    {filtered.length > 0 ? (
                        filtered.map((opt, idx) => {
                            const active = opt.value === value;
                            const isHi = idx === highlight;
                            const prevGroup = idx > 0 ? filtered[idx - 1].group : undefined;
                            const showGroup = opt.group && opt.group !== prevGroup;
                            return (
                                <div key={opt.value}>
                                    {showGroup && <div className="ss-group">{opt.group}</div>}
                                    <button
                                        type="button"
                                        role="option"
                                        aria-selected={active}
                                        className={`ss-option${active ? ' is-active' : isHi ? ' is-hi' : ''}`}
                                        style={{ paddingLeft: 9 + (typing && query.trim() ? 0 : (opt.depth ?? 0) * 14) }}
                                        onMouseEnter={() => setHighlight(idx)}
                                        onMouseDown={e => {
                                            e.preventDefault();
                                            selectOption(opt);
                                        }}
                                    >
                                        <span className="ss-option-main">
                                            <span className="ss-option-label">{opt.label}</span>
                                            {opt.badge && <span className="ss-option-badge">{opt.badge}</span>}
                                        </span>
                                        {active && (
                                            <svg className="ss-check" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                <polyline points="20 6 9 17 4 12" />
                                            </svg>
                                        )}
                                    </button>
                                </div>
                            );
                        })
                    ) : (
                        <div className="ss-empty">
                            No matches for &ldquo;{query}&rdquo;
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
