// ─── iOS-style diagram toolbar primitives ────────────────────────────────────
//
// Small, reusable controls for the diagram header toolbar: segmented controls,
// icon toggles, and clustered icon buttons. Styled after the iOS / SF Symbols
// idiom — a translucent gray track with a raised white pill for the selected
// segment, filled accent pills for active toggles, and hairline-divided
// clusters that group related actions.
// ─────────────────────────────────────────────────────────────────────────────
import React from 'react';

const TRACK = '#ECEBE6';
const ACTIVE = '#1B3A4B';
const IDLE_FG = '#5B6470';
const PILL_SHADOW = '0 1px 2px rgba(0,0,0,0.16), 0 0 0 0.5px rgba(0,0,0,0.05)';

// ─── SF-Symbol-flavoured inline icons (24×24 grid, 16px rendered) ────────────
type IconProps = { size?: number };
const svg = (size: number, children: React.ReactNode) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
        stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round"
        aria-hidden="true" style={{ display: 'block' }}>
        {children}
    </svg>
);

export const Icon = {
    arrowRight: ({ size = 16 }: IconProps) => svg(size, <><path d="M4 12h14" /><path d="M13 6l6 6-6 6" /></>),
    arrowDown: ({ size = 16 }: IconProps) => svg(size, <><path d="M12 4v14" /><path d="M6 13l6 6 6-6" /></>),
    arrowUp: ({ size = 16 }: IconProps) => svg(size, <><path d="M12 20V6" /><path d="m6 11 6-6 6 6" /></>),
    panelCollapse: ({ size = 16 }: IconProps) => svg(size, <><path d="M18 4v16" /><path d="m13 7-5 5 5 5" /></>),
    elements: ({ size = 16 }: IconProps) => svg(size, <><rect x="4" y="4" width="6" height="6" rx="1" /><circle cx="17" cy="7" r="3" /><path d="m7 14 4 6H3z" /><path d="m17 14 3 3-3 3-3-3z" /></>),
    tools: ({ size = 16 }: IconProps) => svg(size, <path d="M7 10h3V7L6.5 3.5a6 6 0 0 1 8 8l6 6a2 2 0 0 1-3 3l-6-6a6 6 0 0 1-8-8z" />),
    overlay: ({ size = 16 }: IconProps) => svg(size, <><rect x="4" y="7" width="12" height="12" rx="1.5" /><rect x="8" y="3" width="12" height="12" rx="1.5" /></>),
    eye: ({ size = 16 }: IconProps) => svg(size, <><path d="M2.5 12s3.4-5 9.5-5 9.5 5 9.5 5-3.4 5-9.5 5-9.5-5-9.5-5Z" /><circle cx="12" cy="12" r="2.2" /></>),
    split: ({ size = 16 }: IconProps) => svg(size, <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M12 4v16" /></>),
    code: ({ size = 16 }: IconProps) => svg(size, <><path d="m8 7-4 5 4 5M16 7l4 5-4 5M14 4l-4 16" /></>),
    lanes: ({ size = 16 }: IconProps) => svg(size, <><rect x="3" y="5" width="18" height="3.4" rx="1.3" /><rect x="3" y="10.3" width="18" height="3.4" rx="1.3" /><rect x="3" y="15.6" width="18" height="3.4" rx="1.3" /></>),
    lanesOff: ({ size = 16 }: IconProps) => svg(size, <><rect x="3" y="5" width="18" height="3.4" rx="1.3" /><rect x="3" y="15.6" width="18" height="3.4" rx="1.3" /><path d="M4 20 20 4" /></>),
    grid: ({ size = 16 }: IconProps) => svg(size, <><rect x="3.5" y="3.5" width="17" height="17" rx="2.5" /><path d="M9.2 3.5v17M14.8 3.5v17M3.5 9.2h17M3.5 14.8h17" /></>),
    gridOff: ({ size = 16 }: IconProps) => svg(size, <><rect x="3.5" y="3.5" width="17" height="17" rx="2.5" /><path d="M4 20 20 4" /></>),
    expand: ({ size = 16 }: IconProps) => svg(size, <><path d="M15 4h5v5" /><path d="M9 20H4v-5" /><path d="M20 4l-7 7" /><path d="M4 20l7-7" /></>),
    collapse: ({ size = 16 }: IconProps) => svg(size, <><path d="M14 10h5" /><path d="M19 10V5" /><path d="M10 14H5" /><path d="M5 14v5" /><path d="M20 4l-6 6" /><path d="M4 20l6-6" /></>),
    filter: ({ size = 16 }: IconProps) => svg(size, <path d="M4 5h16l-6.2 7.4V19l-3.6 1.8v-8.4z" />),
    back: ({ size = 16 }: IconProps) => svg(size, <><path d="M11 5l-6 7 6 7" /><path d="M5 12h14" /></>),
    rectangle: ({ size = 16 }: IconProps) => svg(size, <><rect x="3.5" y="5" width="17" height="14" rx="2" /><path d="M8 5v14M16 5v14" strokeDasharray="2 2" /></>),
    upload: ({ size = 16 }: IconProps) => svg(size, <><path d="M12 16V4" /><path d="M7.5 8.5 12 4l4.5 4.5" /><path d="M4 15v4h16v-4" /></>),
    capture: ({ size = 16 }: IconProps) => svg(size, <><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M8 6l1.5-2h5L16 6" /><circle cx="12" cy="12.5" r="3.2" /></>),
    info: ({ size = 16 }: IconProps) => svg(size, <><circle cx="12" cy="12" r="9" /><path d="M12 10.5v6" /><path d="M12 7.5h.01" /></>),
    plus: ({ size = 16 }: IconProps) => svg(size, <><path d="M12 5v14" /><path d="M5 12h14" /></>),
    minus: ({ size = 16 }: IconProps) => svg(size, <path d="M5 12h14" />),
    library: ({ size = 16 }: IconProps) => svg(size, <><rect x="4" y="4" width="5" height="16" rx="1" /><rect x="10" y="4" width="5" height="16" rx="1" /><path d="M17 5l3 14" /></>),
    // View modes of a block diagram, each drawn as the thing it shows.
    modeGraph: ({ size = 16 }: IconProps) => svg(size, <><circle cx="6" cy="6" r="2.5" /><circle cx="18" cy="8" r="2.5" /><circle cx="9" cy="18" r="2.5" /><path d="m8.4 7 7.2.7M7 8.3l1.5 7.3M16.6 10l-5.5 6.5" /></>),
    modeTree: ({ size = 16 }: IconProps) => svg(size, <><rect x="9" y="3" width="6" height="4" rx="1" /><rect x="3" y="17" width="6" height="4" rx="1" /><rect x="15" y="17" width="6" height="4" rx="1" /><path d="M12 7v5M6 17v-5h12v5" /></>),
    modeNested: ({ size = 16 }: IconProps) => svg(size, <><rect x="3" y="4" width="18" height="16" rx="2" /><rect x="6.5" y="9" width="5" height="7" rx="1" /><rect x="13" y="9" width="5" height="7" rx="1" /></>),
    modeTable: ({ size = 16 }: IconProps) => svg(size, <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9.5h18M3 14.8h18M9 9.5V20" /></>),
    // Outline controls: whole branches opening and closing, as in a spreadsheet's grouped rows.
    rowsExpand: ({ size = 16 }: IconProps) => svg(size, <><path d="M4 5h16M4 12h16M4 19h16" /><path d="m9 8 3 2.5L15 8" /></>),
    rowsCollapse: ({ size = 16 }: IconProps) => svg(size, <><path d="M4 5h16M4 12h16M4 19h16" /><path d="m9 9.5 3-2.5 3 2.5" /></>),
    detect: ({ size = 16 }: IconProps) => svg(size, <><path d="M8 4H4v4M16 4h4v4M8 20H4v-4M16 20h4v-4" /><rect x="7" y="8" width="10" height="8" rx="1.5" strokeDasharray="2 2" /></>),
    // Two connectors settling into parallel orthogonal lanes.
    tidy: ({ size = 16 }: IconProps) => svg(size, <><path d="M3 7h6l4-4h8" /><path d="M3 17h6l4 4h8" /><circle cx="3" cy="7" r="1.3" /><circle cx="3" cy="17" r="1.3" /></>),
    arrange: ({ size = 16 }: IconProps) => svg(size, <><rect x="4" y="4" width="5" height="5" rx="1" /><rect x="15" y="4" width="5" height="5" rx="1" /><rect x="4" y="15" width="5" height="5" rx="1" /><rect x="15" y="15" width="5" height="5" rx="1" /><path d="m10.5 7 3 0M12 10.5v3" /></>),
    download: ({ size = 16 }: IconProps) => svg(size, <><path d="M12 4v11" /><path d="M7.5 10.5 12 15l4.5-4.5" /><path d="M4 16v3h16v-3" /></>),
    save: ({ size = 16 }: IconProps) => svg(size, <><path d="M5 3h12l3 3v15H5z" /><path d="M8 3v6h8V3M8 20v-7h8v7" /></>),
    /** A level in a hierarchy, written in the tile itself ("All", "L1"): a cycling tile has to show where it is. */
    level: ({ size = 16, text }: IconProps & { text: string }) => svg(size, <>
        <rect x="2.5" y="4.5" width="19" height="15" rx="3.5" />
        <text x="12" y="15.2" textAnchor="middle" fontSize={text.length > 2 ? 8 : 10} fontWeight={700} fill="currentColor" stroke="none" fontFamily="inherit">{text}</text>
    </>),
    // Connector routing, one glyph per way of drawing a line between two boxes.
    routeManhattan: ({ size = 16 }: IconProps) => svg(size, <><circle cx="5" cy="18" r="1.6" /><circle cx="19" cy="6" r="1.6" /><path d="M6.6 18H9v-4h4v-4h2V6h2.4" /></>),
    routeElbow: ({ size = 16 }: IconProps) => svg(size, <><circle cx="5" cy="18" r="1.6" /><circle cx="19" cy="6" r="1.6" /><path d="M6.6 18H19V7.6" /></>),
    routeStraight: ({ size = 16 }: IconProps) => svg(size, <><circle cx="5" cy="18" r="1.6" /><circle cx="19" cy="6" r="1.6" /><path d="M6.4 16.8 17.6 7.2" /></>),
    routeOrthogonal: ({ size = 16 }: IconProps) => svg(size, <><circle cx="5" cy="18" r="1.6" /><circle cx="19" cy="6" r="1.6" /><path d="M6.6 18H12V6h5.4" /></>),
    routeRounded: ({ size = 16 }: IconProps) => svg(size, <><circle cx="5" cy="18" r="1.6" /><circle cx="19" cy="6" r="1.6" /><path d="M6.6 18H9a3 3 0 0 0 3-3V9a3 3 0 0 1 3-3h2.4" /></>),
    routeCurved: ({ size = 16 }: IconProps) => svg(size, <><circle cx="5" cy="18" r="1.6" /><circle cx="19" cy="6" r="1.6" /><path d="M6.6 18C13 18 11 6 17.4 6" /></>),
    routeArc: ({ size = 16 }: IconProps) => svg(size, <><circle cx="5" cy="18" r="1.6" /><circle cx="19" cy="6" r="1.6" /><path d="M6 16.6C6 9 11 6 17.6 5.4" /></>),
    /** Save as you type: a disk with the arrow of something that repeats. */
    autosave: ({ size = 16 }: IconProps) => svg(size, <><path d="M5 3h10l3 3v6" /><path d="M8 3v5h6V3" /><path d="M5 3v18h6" /><path d="M21 15a5 5 0 1 0-1.5 3.5" /><path d="M21 12.5V16h-3.5" /></>),
    captions: ({ size = 16 }: IconProps) => svg(size, <><path d="M4 7h8" /><path d="M4 12h16" /><path d="M4 17h12" /></>),
    manual: ({ size = 16 }: IconProps) => svg(size, <><path d="M7 4l10 7-4.5 1.2L15 17l-2.2 1-2.4-4.7L7 16z" /></>),
    automatic: ({ size = 16 }: IconProps) => svg(size, <><path d="M5 19 16 8" /><path d="m14 6 1-3 1 3 3 1-3 1-1 3-1-3-3-1z" /></>),
    shorten: ({ size = 16 }: IconProps) => svg(size, <><path d="M4 12h6" /><path d="M20 12h-6" /><path d="m8 8 4 4-4 4" transform="translate(-0 0)" /><path d="m16 8-4 4 4 4" /></>),
    ports: ({ size = 16 }: IconProps) => svg(size, <><rect x="6" y="6" width="12" height="12" rx="1.5" /><rect x="2.5" y="9.5" width="3" height="5" rx=".8" /><rect x="18.5" y="9.5" width="3" height="5" rx=".8" /></>),
    /** Direct bypass arc skipping a dashed intermediary node (binding/delegate bypass). */
    bypass: ({ size = 16 }: IconProps) => svg(size, <><circle cx="4.5" cy="14" r="2" /><circle cx="19.5" cy="14" r="2" /><rect x="9.5" y="11.5" width="5" height="5" rx="1" strokeDasharray="2 1.5" /><path d="M5.5 12C7 6 17 6 18.5 12" /><path d="m16.5 9.5 2 2.5 1.8-2.5" /></>),
    /** Key / swatch list for the diagram notation legend. */
    legend: ({ size = 16 }: IconProps) => svg(size, <><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="7.5" cy="9" r="1.4" fill="currentColor" stroke="none" /><path d="M11 9h6.5" /><circle cx="7.5" cy="15" r="1.4" fill="currentColor" stroke="none" /><path d="M11 15h6.5" /></>),
    /** Port square beside a short caption line. */
    portLabel: ({ size = 16 }: IconProps) => svg(size, <><rect x="3.5" y="8" width="6" height="8" rx="1" /><path d="M12.5 10h8M12.5 14h5.5" /></>),
    /** Connector line carrying a centered label pill. */
    edgeLabel: ({ size = 16 }: IconProps) => svg(size, <><path d="M3 16h18" /><rect x="6.5" y="6" width="11" height="6" rx="1.5" /><path d="M9.5 9h5" /></>),
    /** Animated flow chevrons along a connector. */
    flowAnim: ({ size = 16 }: IconProps) => svg(size, <><path d="M3 12h3" /><path d="m8 8 4 4-4 4" /><path d="m14 8 4 4-4 4" /></>),
    clock: ({ size = 16 }: IconProps) => svg(size, <><circle cx="12" cy="12" r="8" /><path d="M12 7v5l3 2" /></>),
};

// ─── Divider between toolbar groups ──────────────────────────────────────────
export function ToolbarSep({ hidden = false }: { hidden?: boolean }) {
    if (hidden) return null;
    return <span aria-hidden="true" style={{ width: 1, height: 18, background: '#E2E1DB', margin: '0 3px', borderRadius: 1 }} />;
}

// ─── Segmented control (mutually-exclusive choice) ───────────────────────────
export type SegmentOption<T extends string> = { value: T; icon?: React.ReactNode; label?: string; title?: string };

export function Segmented<T extends string>({ options, value, onChange }: {
    options: SegmentOption<T>[];
    value: T;
    onChange: (v: T) => void;
}) {
    return (
        <div role="tablist" style={{ display: 'inline-flex', alignItems: 'center', gap: 2, padding: 2, background: TRACK, borderRadius: 9 }}>
            {options.map(opt => {
                const active = opt.value === value;
                return (
                    <button
                        key={opt.value}
                        role="tab"
                        aria-selected={active}
                        onClick={() => onChange(opt.value)}
                        title={opt.title}
                        className="flex items-center gap-1.5 text-xs font-semibold"
                        style={{
                            padding: opt.label ? '3px 9px' : '4px 7px',
                            borderRadius: 7,
                            border: 'none',
                            cursor: 'pointer',
                            color: active ? ACTIVE : IDLE_FG,
                            background: active ? '#FFFFFF' : 'transparent',
                            boxShadow: active ? PILL_SHADOW : 'none',
                            transition: 'background 140ms ease, color 140ms ease, box-shadow 140ms ease',
                        }}
                    >
                        {opt.icon}
                        {opt.label && <span>{opt.label}</span>}
                    </button>
                );
            })}
        </div>
    );
}

// ─── Clustered icon buttons (grouped related actions) ────────────────────────
export function ToolbarCluster({ children }: { children: React.ReactNode }) {
    return (
        <div style={{ display: 'inline-flex', alignItems: 'center', background: '#FFFFFF', border: '1px solid #E2E1DB', borderRadius: 9, overflow: 'hidden' }}>
            {React.Children.toArray(children).map((child, i) => (
                <React.Fragment key={i}>
                    {i > 0 && <span aria-hidden="true" style={{ width: 1, alignSelf: 'stretch', background: '#EDECE7' }} />}
                    {child}
                </React.Fragment>
            ))}
        </div>
    );
}

// ─── Icon button / toggle ────────────────────────────────────────────────────
export function IconButton({ icon, label, onClick, active = false, title, ariaExpanded, ariaLabel }: {
    icon: React.ReactNode;
    label?: React.ReactNode;
    onClick: () => void;
    active?: boolean;
    title?: string;
    ariaExpanded?: boolean;
    /** Accessible name for icon-only buttons (no visible label). */
    ariaLabel?: string;
}) {
    return (
        <button
            onClick={onClick}
            title={title}
            aria-label={ariaLabel}
            aria-pressed={active}
            aria-expanded={ariaExpanded}
            className="flex items-center gap-1.5 text-xs font-semibold"
            style={{
                padding: label ? '5px 9px' : '5px 7px',
                border: 'none',
                cursor: 'pointer',
                color: active ? '#FFFFFF' : IDLE_FG,
                background: active ? ACTIVE : 'transparent',
                transition: 'background 140ms ease, color 140ms ease',
            }}
        >
            {icon}
            {label && <span>{label}</span>}
        </button>
    );
}

// ─── Standalone icon toggle (rounded, own border) ────────────────────────────
export function IconToggle({ icon, label, onClick, active = false, title, badge, fullWidth = false }: {
    icon: React.ReactNode;
    label?: React.ReactNode;
    onClick: () => void;
    active?: boolean;
    title?: string;
    badge?: React.ReactNode;
    /** Fill the available toolbar cell (used by the full-width filter action). */
    fullWidth?: boolean;
}) {
    return (
        <button
            onClick={onClick}
            title={title}
            aria-pressed={active}
            className="flex items-center gap-1.5 text-xs font-semibold"
            style={{
                width: fullWidth ? '100%' : undefined,
                justifyContent: fullWidth ? 'center' : undefined,
                padding: (badge != null || label != null) ? '5px 9px' : '5px 7px',
                borderRadius: 9,
                border: `1px solid ${active ? ACTIVE : '#E2E1DB'}`,
                cursor: 'pointer',
                color: active ? '#FFFFFF' : IDLE_FG,
                background: active ? ACTIVE : '#FFFFFF',
                transition: 'background 140ms ease, color 140ms ease, border-color 140ms ease',
            }}
        >
            {icon}
            {label != null && <span>{label}</span>}
            {badge != null && (
                <span style={{
                    fontSize: 11, fontWeight: 700, lineHeight: 1, padding: '2px 5px', borderRadius: 6,
                    background: active ? 'rgba(255,255,255,0.22)' : '#F0EFEA', color: active ? '#FFFFFF' : '#6B7280',
                }}>{badge}</span>
            )}
        </button>
    );
}

// ─── Dropdown (native select, styled like the toggles) ───────────────────────
export function ToolbarSelect({ value, options, onChange, title, ariaLabel }: {
    value: string;
    options: ReadonlyArray<{ value: string; label: string }>;
    onChange: (value: string) => void;
    title?: string;
    ariaLabel: string;
}) {
    return (
        <select
            value={value}
            title={title}
            aria-label={ariaLabel}
            onChange={event => onChange(event.target.value)}
            className="text-xs font-semibold"
            style={{
                padding: '5px 4px', borderRadius: 9, border: '1px solid #E2E1DB', background: '#FFFFFF', width: '100%', minWidth: 0,
                color: IDLE_FG, cursor: 'pointer',
            }}
        >
            {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
    );
}

/**
 * Drill-down breadcrumb shared by the IBD, state-machine, and action-flow
 * toolbars: a step back to the parent, a jump to the whole diagram, and the
 * ancestry in between. All three drill-downs behave the same way, so they read
 * the same way too.
 */
export function DrillBreadcrumb({ path, nameOf, onFocus, rootLabel }: {
    path: string[];
    nameOf: (id: string) => string;
    onFocus: (id: string | null) => void;
    rootLabel: string;
}) {
    if (path.length === 0) return null;
    // One level up, not all the way out — the common move when reading a deep
    // hierarchy. `⌂` remains the escape hatch to the top.
    const parentId = path.length > 1 ? path[path.length - 2] : null;
    return (
        <>
            <ToolbarSep />
            <IconToggle
                icon={<Icon.back />}
                label="Parent"
                onClick={() => onFocus(parentId)}
                title={parentId ? `Back to ${nameOf(parentId)}` : rootLabel}
            />
            <button
                onClick={() => onFocus(null)}
                className="px-1.5 py-0.5 text-xs font-medium rounded"
                style={{ background: '#F7F7F5', color: '#2563EB', border: '1px solid #E5E5E0' }}
                title={rootLabel}
            >
                ⌂ All
            </button>
            {path.map((id, i) => {
                const last = i === path.length - 1;
                return (
                    <span key={id} className="flex items-center gap-1" style={{ color: '#9CA3AF' }}>
                        <span>›</span>
                        <button
                            onClick={() => onFocus(id)}
                            disabled={last}
                            className="text-xs font-medium"
                            style={{
                                color: last ? '#1a1a1a' : '#2563EB',
                                fontWeight: last ? 700 : 500,
                                cursor: last ? 'default' : 'pointer',
                            }}
                            title={last ? undefined : `Focus ${nameOf(id)}`}
                        >
                            {nameOf(id)}
                        </button>
                    </span>
                );
            })}
        </>
    );
}
