import { useEffect, useMemo, useRef, useState } from 'react';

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
        <div ref={wrapRef} style={{ position: 'relative', display: 'inline-block', minWidth }}>
            <div
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '0 10px',
                    height: 36,
                    borderRadius: 8,
                    border: open ? '1.5px solid #0D9488' : '1px solid #CBD5E1',
                    background: '#fff',
                    boxShadow: open ? '0 0 0 3px rgba(13, 148, 136, 0.12)' : 'none',
                    transition: 'border-color 0.12s ease, box-shadow 0.12s ease',
                }}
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
                    style={{
                        flex: 1,
                        minWidth: 0,
                        border: 0,
                        outline: 'none',
                        background: 'transparent',
                        fontSize: 13.5,
                        fontWeight: typing ? 500 : 600,
                        color: '#0F172A',
                    }}
                />
                {!typing && selected?.badge && (
                    <span style={{
                        fontSize: 10.5, fontWeight: 700, padding: '1px 6px', borderRadius: 999,
                        background: '#CCFBF1', color: '#0F766E', flexShrink: 0,
                    }}>
                        {selected.badge}
                    </span>
                )}
                <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#64748B"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    style={{ flexShrink: 0, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.12s ease', cursor: 'pointer' }}
                >
                    <polyline points="6 9 12 15 18 9" />
                </svg>
            </div>

            {open && (
                <div
                    role="listbox"
                    aria-label={ariaLabel}
                    style={{
                        position: 'absolute',
                        top: 'calc(100% + 5px)',
                        left: 0,
                        minWidth: '100%',
                        maxWidth: '85vw',
                        maxHeight: 300,
                        overflowY: 'auto',
                        padding: 5,
                        background: '#fff',
                        border: '1px solid #E2E8F0',
                        borderRadius: 10,
                        boxShadow: '0 12px 28px -6px rgba(15, 23, 42, 0.16), 0 4px 10px -4px rgba(15, 23, 42, 0.08)',
                        zIndex: 60,
                    }}
                >
                    {filtered.length > 0 ? (
                        filtered.map((opt, idx) => {
                            const active = opt.value === value;
                            const isHi = idx === highlight;
                            const prevGroup = idx > 0 ? filtered[idx - 1].group : undefined;
                            const showGroup = opt.group && opt.group !== prevGroup;
                            return (
                                <div key={opt.value}>
                                    {showGroup && (
                                        <div style={{
                                            fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase',
                                            letterSpacing: '0.06em', color: '#64748B', padding: '7px 9px 3px',
                                        }}>
                                            {opt.group}
                                        </div>
                                    )}
                                    <button
                                        type="button"
                                        role="option"
                                        aria-selected={active}
                                        onMouseEnter={() => setHighlight(idx)}
                                        onMouseDown={e => {
                                            e.preventDefault();
                                            selectOption(opt);
                                        }}
                                        style={{
                                            width: '100%',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'space-between',
                                            gap: 8,
                                            padding: '7px 9px',
                                            paddingLeft: 9 + (typing && query.trim() ? 0 : (opt.depth ?? 0) * 14),
                                            border: 'none',
                                            borderRadius: 7,
                                            background: active ? '#F0FDFA' : isHi ? '#F8FAFC' : 'transparent',
                                            color: active ? '#0F766E' : '#1E293B',
                                            fontSize: 13,
                                            fontWeight: active ? 650 : 500,
                                            textAlign: 'left',
                                            cursor: 'pointer',
                                        }}
                                    >
                                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{opt.label}</span>
                                            {opt.badge && (
                                                <span style={{
                                                    fontSize: 10, fontWeight: 700, padding: '1px 5px', borderRadius: 999,
                                                    background: active ? '#CCFBF1' : '#F1F5F9',
                                                    color: active ? '#0F766E' : '#475569',
                                                    flexShrink: 0,
                                                }}>
                                                    {opt.badge}
                                                </span>
                                            )}
                                        </span>
                                        {active && (
                                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#0D9488" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
                                                <polyline points="20 6 9 17 4 12" />
                                            </svg>
                                        )}
                                    </button>
                                </div>
                            );
                        })
                    ) : (
                        <div style={{ padding: '12px 10px', fontSize: 12.5, color: '#64748B', textAlign: 'center' }}>
                            No matches for &ldquo;{query}&rdquo;
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
