// ─── Design System Tokens ────────────────────────────────────────────────────
//
// Shared constants for consistent Miro-quality rendering across all components.
// ─────────────────────────────────────────────────────────────────────────────

export const FONT = {
    badge: '12px',
    xs: '12px',
    sm: '13px',
    md: '14px',
    lg: '15px',
    /** Explorer panel specific sizes */
    explorer: {
        heading: '15px',
        group: '14px',
        kind: '14px',
        item: '14px',
        element: '14px',
        count: '12px',
        search: '14px',
        tab: '14px',
    },
} as const;

/** Semantic text colors — ensures consistent contrast throughout the UI */
export const COLOR = {
    /** Primary text — headings, element names */
    primary: '#082744',
    /** Secondary text — descriptions, sub-labels */
    secondary: '#324E67',
    /** Muted text — metadata, inactive items */
    muted: '#5C7188',
    /** Faint text — placeholders, disabled */
    faint: '#8CA0B1',
    /** Surface backgrounds */
    surface: '#FFFFFF',
    surfaceAlt: '#EEF4F7',
    /** Borders */
    border: '#D8E2E9',
    borderLight: '#E6EDF2',
    /** Accent */
    accent: '#2DD4A8',
    accentDark: '#0B1E2D',
    /** A finding beside the thing it is about (⚠ 2) */
    warning: '#B45309',
    /** A SysML package, wherever it is drawn as a folder. */
    packageFolder: '#F6C945',
    packageFolderEdge: '#C9971A',
} as const;

/** Tree icons for file-explorer style */
/** How well a share is going, as Home's donuts colour it: good from 70%, warn from 40%, bad below. */
export type StatTone = 'good' | 'warn' | 'bad';
export const STAT_COLOR: Record<StatTone, string> = { good: '#2DD4A8', warn: '#F5B041', bad: '#FF6B6B' };
export const statTone = (percent: number): StatTone => percent >= 70 ? 'good' : percent >= 40 ? 'warn' : 'bad';

export const ICON = {
    folderOpen: '📂',
    folderClosed: '📁',
    document: '📄',
    chevronRight: '▶',
    chevronDown: '▼',
} as const;

export const SHADOW = {
    sm: '0 1px 3px rgba(0,0,0,0.08)',
    md: '0 2px 8px rgba(0,0,0,0.1)',
    lg: '0 4px 16px rgba(0,0,0,0.12)',
    hover: '0 4px 20px rgba(0,0,0,0.15)',
    selected: '0 0 0 2px #2DD4A8, 0 4px 12px rgba(45, 212, 168, 0.3)',
} as const;

export const RADIUS = {
    sm: '6px',
    md: '10px',
    lg: '14px',
    xl: '20px',
} as const;

export const TRANSITION = {
    fast: '150ms ease',
    normal: '200ms ease',
    slow: '300ms ease',
} as const;

export const EDGE = {
    defaultWidth: 2,
    flowWidth: 2.5,
    successionWidth: 1,
    hoverWidth: 3,
    arrowSize: 16,
    labelBgPadding: [6, 4] as [number, number],
    labelBgRadius: 6,
    labelBgStyle: {
        fill: '#FFFFFF',
        fillOpacity: 0.92,
        stroke: '#E5E5E0',
        strokeWidth: 0.5,
    },
} as const;
