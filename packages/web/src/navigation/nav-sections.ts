// ─── The navigation: seven sections, every page in exactly one ───────────────
//
//   Home · Model Explorer · Views · Advanced · Settings
//
// The product-family plan (A2) names these sections. Each page Architect has
// belongs to exactly one, through `SECTION_OF_VIEW`, a Record over every
// `ActiveView` type: a page added to the store without a section does not
// compile. `NAV_ENTRIES` is what the drawer lists. Each entry is gated by the
// same feature flag that gates the page itself in App.tsx, so the drawer never
// offers a page that would render the dashboard instead.
//
// Advanced holds the specialist pages: analysis tools, variability, change, working sets, AI tools.
// Rules and Methodology are opened from Settings > Model, so the drawer does not list them.
// ─────────────────────────────────────────────────────────────────────────────

import type { ActiveView } from '../store/model-store';
import type { FeatureId } from '../config/feature-flags';

export type NavSectionId = 'guide' | 'model' | 'views' | 'advanced' | 'settings';

export const NAV_SECTIONS: readonly { id: NavSectionId; label: string; icon: string }[] = [
    // The section that holds the Dashboard. It was named for the Guide page, which is an experimental feature
    // (Settings > Features) and only appears in this section when switched on.
    { id: 'guide', label: 'Home', icon: '⌂' },
    { id: 'views', label: 'Views', icon: '⊟' },
    { id: 'model', label: 'Model Explorer', icon: '☰' },
    { id: 'advanced', label: 'Advanced', icon: '◫' },
    { id: 'settings', label: 'Settings', icon: '⚙' },
];

/** The section every page belongs to. `welcome` is decided by the mode; see `sectionOf`. */
export const SECTION_OF_VIEW: Record<ActiveView['type'], NavSectionId> = {
    dashboard: 'guide',
    explore: 'guide',
    systems: 'guide',
    logical: 'guide',
    software: 'guide',
    hardware: 'guide',
    sbom: 'guide',
    bom: 'guide',
    context: 'guide',
    requirements: 'guide',
    risk: 'guide',
    'human-factors': 'guide',
    cybersecurity: 'guide',
    verification: 'guide',
    functions: 'guide',
    clinical: 'guide',
    operational: 'guide',
    functional: 'guide',
    capabilities: 'guide',
    features: 'guide',
    'capabilities-features': 'guide',
    dashboards: 'guide',
    'apps-directory': 'guide',
    'nested-system-explorer': 'guide',
    'custom-dashboard': 'guide',
    guide: 'guide',
    pathway: 'guide',
    welcome: 'guide',
    'element-detail': 'model',
    variability: 'advanced',
    feature: 'views',
    interfaces: 'views',
    'scenario-editor': 'views',
    ai: 'advanced',
    ask: 'advanced',
    'sysml-generator': 'advanced',
    'ai-pending': 'advanced',
    diagram: 'views',
    tabular: 'views',
    'ui-screens': 'views',
    rules: 'settings',
    analysis: 'advanced',
    dsm: 'advanced',
    traceability: 'views',
    'suspect-links': 'advanced',
    statistics: 'advanced',
    'review-dashboard': 'advanced',
    change: 'advanced',
    'model-diff': 'model',
    releases: 'views',
    soup: 'views',
    'dhf-dashboard': 'views',
    'dhf-document': 'views',
    'dhf-dashboard-legacy': 'views',
    import: 'settings',
    ontology: 'settings',
    'ontology-detail': 'settings',
    settings: 'settings',
};

/**
 * The explorer modes the store keeps (`activeMode`). Each opens a page with a
 * left explorer, and the drawer reaches it through the mode rather than a bare
 * view, because entering a mode also opens the right explorer tab and URL.
 */
export type NavModeId = 'dashboard' | 'catalog' | 'diagram' | 'ui-screens' | 'dhf' | 'scenario' | 'rules' | 'ai';

/** The section a mode's pages belong to. */
export const SECTION_OF_MODE: Record<NavModeId, NavSectionId> = {
    dashboard: 'guide',
    catalog: 'model',
    scenario: 'views',
    ai: 'advanced',
    diagram: 'views',
    'ui-screens': 'views',
    rules: 'settings',
    dhf: 'views',
};

/**
 * The section the current page is in. The empty canvas behind the catalog or
 * the viewpoints belongs to whichever of those is open.
 */
export function sectionOf(view: ActiveView, activeMode: string): NavSectionId {
    if (view.type === 'welcome' && activeMode in SECTION_OF_MODE) return SECTION_OF_MODE[activeMode as NavModeId];
    return SECTION_OF_VIEW[view.type];
}

export type NavTarget =
    | { mode: NavModeId; /** A top-level domain of the Model Explorer to open on; absent opens the whole tree. */ domain?: string }
    | { view: ActiveView };

export interface NavEntry {
    id: string;
    label: string;
    icon: string;
    section: NavSectionId;
    /** A heading of its own inside the section, which folds; absent lists the entry in the section itself. */
    group?: string;
    target: NavTarget;
    /** The flag the page itself is gated on in App.tsx; absent means always shown. */
    feature?: FeatureId;
}

/** What the drawer lists, in order within each section. */
export const NAV_ENTRIES: readonly NavEntry[] = [
    { id: 'explore', label: 'System Explorer', icon: '◈', section: 'guide', target: { view: { type: 'explore' } } },
    { id: 'nested-system-explorer', label: 'Nested System Explorer', icon: '❖', section: 'guide', target: { view: { type: 'nested-system-explorer' } } },
    { id: 'dashboard', label: 'Dashboard', icon: '⌂', section: 'guide', target: { mode: 'dashboard' } },
    { id: 'apps-directory', label: 'Apps & Tools Guide', icon: '⊞', section: 'guide', target: { view: { type: 'apps-directory' } } },
    { id: 'guide', label: 'Guided Pathways', icon: '🧭', section: 'guide', target: { view: { type: 'guide' } }, feature: 'guide' },

    // The Model Explorer section: each domain entry opens the explorer on that one top-level group
    // (and the explorer offers the whole tree again).
    { id: 'domain-architecture', label: 'Architecture', icon: '◈', section: 'model', target: { mode: 'catalog', domain: 'architecture' } },
    { id: 'domain-assurance', label: 'Assurance', icon: '⚖', section: 'model', target: { mode: 'catalog', domain: 'assurance' } },
    { id: 'model-diff', label: 'Model Diff', icon: '⇄', section: 'model', target: { view: { type: 'model-diff' } }, feature: 'model-tools' },

    { id: 'diagram', label: 'Books', icon: '⊟', section: 'views', target: { mode: 'diagram' } },
    { id: 'scenario', label: 'Use Cases', icon: '▶', section: 'views', target: { mode: 'scenario' } },
    { id: 'ui-screens', label: 'UI Screens', icon: '▣', section: 'views', target: { mode: 'ui-screens' } },
    { id: 'interfaces', label: 'Interfaces', icon: '⇌', section: 'views', target: { view: { type: 'interfaces' } } },
    { id: 'traceability', label: 'Traceability', icon: '☷', section: 'views', target: { view: { type: 'traceability' } }, feature: 'analysis' },
    { id: 'dhf', label: 'Documents', icon: '⊞', section: 'views', target: { mode: 'dhf' } },
    { id: 'releases', label: 'Releases', icon: '⬢', section: 'views', target: { view: { type: 'releases' } } },
    { id: 'soup', label: 'SOUP', icon: '⧉', section: 'views', group: 'Software', target: { view: { type: 'soup' } } },

    { id: 'variability', label: 'Variability', icon: '⑂', section: 'advanced', target: { view: { type: 'variability' } } },
    { id: 'capabilities-features', label: 'Features & Capabilities', icon: '★', section: 'guide', target: { view: { type: 'capabilities-features' } } },
    { id: 'change', label: 'Projects and Impact', icon: '↔', section: 'advanced', target: { view: { type: 'change' } } },
    { id: 'suspect-links', label: 'Suspect Links', icon: '⚑', section: 'advanced', target: { view: { type: 'suspect-links' } } },
    { id: 'dsm', label: 'Design Structure Matrix', icon: '▤', section: 'advanced', target: { view: { type: 'dsm' } }, feature: 'analysis' },
    { id: 'analysis', label: 'Jupyter Notebooks', icon: '⌁', section: 'advanced', target: { view: { type: 'analysis' } }, feature: 'analysis' },
    { id: 'review-dashboard', label: 'Design Review', icon: '📋', section: 'advanced', target: { view: { type: 'review-dashboard' } }, feature: 'model-tools' },
    { id: 'statistics', label: 'Statistics', icon: '⊠', section: 'advanced', target: { view: { type: 'statistics' } }, feature: 'model-tools' },
    { id: 'ai', label: 'AI Tools', icon: '✦', section: 'advanced', target: { mode: 'ai' }, feature: 'ai-tools' },

    { id: 'settings', label: 'Settings', icon: '⚙', section: 'settings', target: { view: { type: 'settings' } } },
    { id: 'import', label: 'Import', icon: '↓', section: 'settings', target: { view: { type: 'import' } }, feature: 'import' },
    { id: 'ontology', label: 'Ontology', icon: '◉', section: 'settings', target: { view: { type: 'ontology' } }, feature: 'ontology' },
];

/** The page a mode opens, for matching an entry against the current view. */
export const VIEW_OF_MODE: Record<NavModeId, ActiveView['type']> = {
    dashboard: 'dashboard',
    catalog: 'welcome',
    scenario: 'scenario-editor',
    ai: 'ai',
    diagram: 'welcome',
    'ui-screens': 'ui-screens',
    rules: 'rules',
    dhf: 'dhf-dashboard',
};

/** The section an entry opens. */
export function sectionOfEntry(entry: NavEntry): NavSectionId {
    if ('mode' in entry.target) return SECTION_OF_MODE[entry.target.mode];
    if ('view' in entry.target) return SECTION_OF_VIEW[entry.target.view.type];
    return 'settings';
}

/** Pages reached from inside another entry's page, and the entry they belong to. */
const PAGE_OF_ENTRY: Partial<Record<ActiveView['type'], string>> = {
    'ontology-detail': 'ontology',
    'dhf-document': 'dhf',
    'dhf-dashboard-legacy': 'dhf',
};

/**
 * The place the open page is in, named and opened as the menu names and opens it: the side panel's title and the
 * page's name bar both read this, so the menu, the panel and the bar say the same thing. A mode several entries share
 * (the Model Explorer's domains) is named by their section and opens without a domain. An element's page, or the
 * empty canvas, is in the place of the mode that is open. Undefined where no menu entry leads (a diagram).
 */
export function placeOf(view: ActiveView, activeMode: string): NavEntry | undefined {
    const byId = PAGE_OF_ENTRY[view.type];
    if (byId) return NAV_ENTRIES.find(entry => entry.id === byId);
    const direct = NAV_ENTRIES.find(entry => 'view' in entry.target && entry.target.view.type === view.type);
    if (direct) return direct;
    const ofMode = NAV_ENTRIES.filter(entry => 'mode' in entry.target && entry.target.mode === activeMode);
    if (ofMode.length === 0) return undefined;
    const mode = activeMode as NavModeId;
    const inMode = view.type === VIEW_OF_MODE[mode] || view.type === 'welcome' || view.type === 'element-detail';
    if (!inMode) return undefined;
    if (ofMode.length === 1) return ofMode[0];
    const section = NAV_SECTIONS.find(candidate => candidate.id === ofMode[0].section);
    return { ...ofMode[0], label: section?.label ?? ofMode[0].label, target: { mode } };
}
