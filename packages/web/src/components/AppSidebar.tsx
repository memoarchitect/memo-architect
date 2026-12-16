// ─── The sidebar: one navigation for the whole app ───────────────────────────
//
// Home and the method map, then the method's layers grouped by the axis the
// method gives each (Architecture, Assurance), then the rest of Architect by
// its navigation sections. The groups and their layers come from the model's
// method, not a list here. The open layer expands into its pages.
//
// The one thing a person keeps of the menu is which method layers it shows
// (memo.user.yaml). Nothing else about it is saved: it starts as the strip,
// its groups start folded, and a group opened by hand stays open for the visit. On a narrow window, and while a side panel
// (the Model Explorer, the Viewpoints tree) is open beside the page, it opens
// over the page from ☰ and closes when a page is chosen: the
// panel keeps the room, and the menu never pushes it along. Put away, the menu
// leaves a slim strip of icons on the left (SidebarRail), so it is never gone.
// ☰ sits at the top of the strip and, in the same place, heads the open menu:
// one button, one spot, opens the menu and puts it away.
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useMemo, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { useModelStore } from '../store/model-store';
import { isFeatureEnabled } from '../config/feature-flags';
import { NAV_ENTRIES, NAV_SECTIONS, sectionOf, type NavEntry, type NavSectionId } from '../navigation/nav-sections';
import { useNavigation } from '../navigation/use-navigation';
import { axesOf, layerOfAddress, layerPages, type GuideLayer } from '../lib/pathways';
import { words } from '../lib/guide-view';
import { openViewOf, viewsMenuEntries } from '../lib/views-menu';
import { WorkspaceManager } from './WorkspaceManager';
import { SidebarIcon } from './sidebar-icons';
import { useSidePanelOpen } from './side-panel';
import './app-sidebar.css';

const DOCS_URL = '/help/';
/** The fold key of the method layers nested under Guided Pathways. */
const PATHWAYS_GROUP = 'guided-pathways';
/** Below this width the sidebar opens over the page instead of beside it. */
const NARROW = '(max-width: 1100px)';



function useNarrow(): boolean {
    const query = typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(NARROW) : null;
    const [narrow, setNarrow] = useState(() => query?.matches ?? false);
    useEffect(() => {
        if (!query) return;
        const change = () => setNarrow(query.matches);
        query.addEventListener?.('change', change);
        return () => query.removeEventListener?.('change', change);
    }, [query]);
    return narrow;
}

/** `overPanel`: a side panel is open beside the page, so the menu opens over it instead of beside it. */
export function AppSidebar({ overPanel = false }: { overPanel?: boolean }) {
    // Re-render when a feature is switched on or off in Settings: isFeatureEnabled reads the saved list.
    useModelStore(s => s.features);
    const activeView = useModelStore(s => s.activeView);
    const activeMode = useModelStore(s => s.activeMode);
    const guide = useModelStore(s => s.guide);
    const hidden = useModelStore(s => s.hiddenMethodLayers);
    const setLayerHidden = useModelStore(s => s.setLayerHidden);
    const model = useModelStore(s => s.model);
    const viewsMenu = useModelStore(s => s.viewsMenu);
    const ownEntries = useMemo(() => viewsMenuEntries(viewsMenu, model), [viewsMenu, model]);
    const groupFolds = useModelStore(s => s.groupFolds);
    const setGroupOpen = useModelStore(s => s.setGroupOpen);
    // Every group drawn, so an older saved layout keeps its look when it is first changed.
    const { openEntry, openLayer, openViewPage, isActiveEntry } = useNavigation();
    // Opens over the page, from ☰, instead of standing beside it.
    // `overPanel` is App's own explorer; a page's own panel says so through useSidePanel.
    const pagePanel = useSidePanelOpen();
    const besidePanel = overPanel || pagePanel;
    const narrow = useNarrow() || besidePanel;
    // One state: the menu is shown or put away to its strip. Where it is drawn (beside the page, or over it on a narrow
    // window or beside a side panel) is only how it looks; every way of opening and closing it is the same everywhere.
    // Not saved: every visit starts with the menu put away, and ☰ opens it.
    const [shown, setShown] = useState(false);
    const [peek, setPeek] = useState<ReadonlySet<string>>(new Set());
    const [menu, setMenu] = useState<{ layer: string; hidden: boolean; x: number; y: number } | null>(null);
    // A side panel coming up puts the menu away, so it never covers the panel it was opened beside.
    useEffect(() => { if (besidePanel) setShown(false); }, [besidePanel, setShown]);
    // Escape puts the menu away when it is open over the page.
    useEffect(() => {
        if (!(narrow && shown)) return;
        const key = (event: KeyboardEvent) => { if (event.key === 'Escape') setShown(false); };
        window.addEventListener('keydown', key);
        return () => window.removeEventListener('keydown', key);
    }, [narrow, shown, setShown]);

    useEffect(() => {
        const toggle = () => setShown(value => !value);
        window.addEventListener('memo:toggle-navigation', toggle);
        return () => window.removeEventListener('memo:toggle-navigation', toggle);
    }, [setShown]);
    useEffect(() => {
        if (!menu) return;
        const close = () => setMenu(null);
        const key = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
        window.addEventListener('click', close);
        window.addEventListener('keydown', key);
        return () => { window.removeEventListener('click', close); window.removeEventListener('keydown', key); };
    }, [menu]);

    // THE rule, in one place: whatever row of the menu opens a page (an entry, a method layer, one of a layer's pages,
    // the current page again) does it through `navRow`, which then puts the menu away to its strip, on every page
    // (docs/design/ui-guidelines.md). Headings and the hidden-layers note fold or show rows; they open no page and
    // are not nav rows, so the menu stays for them.
    const navRow = ({ key, label, go, current, className = 'sb-row', icon, onContextMenu }: {
        key: string; label: string; go: () => void; current?: boolean; className?: string; icon?: ReactNode;
        onContextMenu?: (event: ReactMouseEvent) => void;
    }) => <button key={key} type="button" className={className} aria-current={current ? 'page' : undefined}
        data-nav-row="" onClick={() => { go(); setShown(false); }} onContextMenu={onContextMenu}>
        {icon}<span className="sb-label">{label}</span>
    </button>;
    const entries = (section: NavSectionId) => NAV_ENTRIES.filter(entry => entry.section === section && (!entry.feature || isFeatureEnabled(entry.feature)));
    if (!shown) return <SidebarRail entries={entries} isActive={isActiveEntry} onPick={entry => openEntry(entry)}
        onMenu={() => window.dispatchEvent(new Event('memo:toggle-navigation'))} />;
    const currentSection = sectionOf(activeView, activeMode);

    // The method's layers, by axis, when Guided Pathways is on and the method is read.
    const guided = isFeatureEnabled('guide') && !!guide?.layers.length;
    const axes = guided ? axesOf(guide) : [];
    const openRow = guided && activeView.type === 'pathway' ? layerOfAddress(guide!.layers, activeView.layer) : undefined;
    const openPage = activeView.type === 'pathway' ? activeView.page : undefined;

    // Nothing expands on its own: a group is open only when it was opened during this visit, and that is not saved
    // (docs/design/ui-guidelines.md). A folded group that holds the open page is marked instead.
    const isGroupOpen = (key: string) => groupFolds[key] ?? false;

    const group = (key: string, label: string, body: ReactNode, current = false) => {
        // A folded group that holds the current page says so on its heading.
        const isOpen = isGroupOpen(key);
        const holdsPage = current && !isOpen;
        return <section key={key} aria-label={label} className="sb-group">
            <button type="button" className={`sb-heading${holdsPage ? ' sb-heading--holds-page' : ''}`} aria-expanded={isOpen}
                title={holdsPage ? `The open page is in ${label}` : undefined}
                onClick={() => setGroupOpen(key, !isOpen)}>
                <SidebarIcon name="chevron" className="sb-chevron" />{label}
            </button>
            {isOpen && <div className="sb-items">{body}</div>}
        </section>;
    };

    const openMenu = (layer: GuideLayer, isHidden: boolean, x: number, y: number) => setMenu({ layer: layer.name, hidden: isHidden, x, y });

    const layerButton = (layer: GuideLayer, isHidden: boolean) => {
        const current = openRow?.name === layer.name;
        const pages = current ? layerPages(layer) : [];
        const defaultPage = layerPages(layer).find(page => page.default)?.id;
        const activePage = openPage ?? defaultPage;
        // A layer with pages is the open group of them; one without is the page itself.
        const isPage = current && pages.length === 0;
        return <div key={layer.id} className="sb-layer">
            {navRow({
                key: 'layer', label: layer.label, go: () => openLayer(layer.name), current: isPage,
                className: `sb-row${current && !isPage ? ' sb-row--open' : ''}${isHidden ? ' sb-row--hidden' : ''}`,
                onContextMenu: event => { event.preventDefault(); openMenu(layer, isHidden, event.clientX, event.clientY); },
            })}
            <button type="button" className="sb-more" aria-label={`${layer.label} options`} aria-haspopup="menu" aria-expanded={menu?.layer === layer.name}
                onClick={event => { event.stopPropagation(); const box = event.currentTarget.getBoundingClientRect(); openMenu(layer, isHidden, box.left, box.bottom + 4); }}>
                <SidebarIcon name="more" />
            </button>
            {pages.length > 0 && <nav aria-label={`${layer.label} pages`} className="sb-pages">{pages.map(page => navRow({
                key: page.id, label: page.label, current: page.id === activePage,
                go: () => openLayer(layer.name, page.id === defaultPage ? undefined : page.id),
            }))}</nav>}
        </div>;
    };

    const axisGroup = (axis: string) => {
        const layers = guide!.layers.filter(layer => layer.axis === axis);
        const hiddenHere = layers.filter(layer => hidden.includes(layer.name) && layer.name !== openRow?.name);
        const peeking = peek.has(axis);
        return group(axis, words(axis), <>
            {layers.filter(layer => !hiddenHere.includes(layer) || peeking).map(layer => layerButton(layer, hiddenHere.includes(layer)))}
            {hiddenHere.length > 0 && <button type="button" className="sb-row sb-note" aria-expanded={peeking}
                onClick={() => setPeek(previous => { const next = new Set(previous); if (next.has(axis)) next.delete(axis); else next.add(axis); return next; })}>
                {peeking ? 'Hide again' : `${hiddenHere.length} hidden · Show`}
            </button>}
        </>, !!openRow && openRow.axis === axis);
    };

    const entryButton = (entry: NavEntry, icon = true) => navRow({
        key: entry.id, label: entry.label, go: () => openEntry(entry), current: isActiveEntry(entry),
        icon: icon ? <SidebarIcon name={entry.id} /> : undefined,
    });

    // Guided Pathways holds the method's layers, by axis: a chevron says so, and folds them like any group.
    // Folded on a layer's page, the row is marked instead.
    const pathwaysOpen = isGroupOpen(PATHWAYS_GROUP);
    const pathwaysHoldPage = !pathwaysOpen && activeView.type === 'pathway';
    // The chevron sits in the icon column, where every folding heading has its chevron. The row keeps that shape while
    // the method is still being read: a note stands in for the layers until they come.
    const guidedPathways = (entry: NavEntry) => <div key={entry.id}>
        <div className={`sb-folding${pathwaysHoldPage ? ' sb-folding--holds-page' : ''}`}>
            {entryButton(entry, false)}
            <button type="button" className="sb-toggle" aria-expanded={pathwaysOpen}
                aria-label={pathwaysOpen ? 'Hide the method layers' : 'Show the method layers'}
                onClick={event => { event.stopPropagation(); setGroupOpen(PATHWAYS_GROUP, !pathwaysOpen); }}>
                <SidebarIcon name="chevron" className="sb-chevron" />
            </button>
        </div>
        {pathwaysOpen && <div className="sb-nested">
            {axes.length > 0 ? axes.map(axisGroup) : <div className="sb-row sb-note">{guide ? 'This method names no layers' : 'Reading the method…'}</div>}
        </div>}
    </div>;

    // The project's own entries in Views (preferences.viewsMenu): a heading that folds, as any group, and under it one row
    // per viewpoint. The row opens the first view of the viewpoint; the page has the others as tabs (ViewsMenuTabs).
    const isOwnOpen = (entry: typeof ownEntries[number]) => !!openViewOf(entry.views, activeView);
    const ownGroups = [...new Set(ownEntries.map(entry => entry.heading))].map(heading => {
        const rows = ownEntries.filter(entry => entry.heading === heading);
        return group(`views/${heading}`, heading, rows.map(entry => navRow({
            key: entry.id, label: entry.label, current: isOwnOpen(entry), go: () => openViewPage(entry.views[0]),
        })), rows.some(isOwnOpen));
    });

    const top = entries('guide');
    const settings = entries('settings');
    const sections = NAV_SECTIONS.filter(section => section.id !== 'guide' && section.id !== 'settings');
    const aside = <aside aria-label="Main navigation" data-testid="app-sidebar" className={`sb${narrow ? ' sb--overlay' : ''}`}>
        {/* ☰ where the strip has it, heading a row of its own so it leaves no blank beside it: it puts the menu away. */}
        <button type="button" className="sb-menu-head" title="Hide the menu" aria-label="Hide the menu"
            onClick={() => window.dispatchEvent(new Event('memo:toggle-navigation'))}>
            <span className="sb-menu-head-icon"><SidebarIcon name="menu" /></span>
            <span className="sb-menu-head-label">Menu</span>
        </button>
        <nav aria-label="Model" className="sb-nav">
            {top.map(entry => entry.id === 'guide' ? guidedPathways(entry) : entryButton(entry))}
            {sections.map(section => {
                const list = entries(section.id);
                if (list.length === 0) return null;
                return group(section.id, section.label, <>
                    {list.map(entry => entryButton(entry))}
                    {section.id === 'views' && ownGroups}
                    {section.id === 'advanced' && <div className="sb-row" style={{ cursor: 'default' }}><SidebarIcon name="working-sets" /><span className="sb-label">Working sets</span><WorkspaceManager /></div>}
                </>, currentSection === section.id && (list.some(isActiveEntry) || (section.id === 'views' && ownEntries.some(isOwnOpen))));
            })}
        </nav>
        <div className="sb-footer">
            <hr className="sb-rule" />
            {settings.map(entry => entryButton(entry))}
            <a href={DOCS_URL} target="_blank" rel="noopener noreferrer" className="sb-row"><SidebarIcon name="help" /><span className="sb-label">Help</span></a>
        </div>
        {menu && <div role="menu" aria-label="Layer" className="sb-menu" style={{ left: menu.x, top: menu.y }} onClick={event => event.stopPropagation()}>
            <button type="button" role="menuitem" autoFocus onClick={() => { setLayerHidden(menu.layer, !menu.hidden); setMenu(null); }}>
                {menu.hidden ? 'Show in sidebar' : 'Hide from sidebar'}
            </button>
        </div>}
    </aside>;
    if (!narrow) return aside;
    return <>
        <div className="sb-scrim" onClick={() => setShown(false)} />
        {aside}
    </>;
}

/** The sections whose pages the rail shows one icon each; the rest (Advanced) are a ☰ away. */
const RAIL_SECTIONS: readonly NavSectionId[] = ['guide', 'model', 'views'];

/**
 * The menu put away: a slim strip of icons on the left, so it is never gone. One icon per page of Home, the Model
 * Explorer and Views, a name on hover; ☰ at the top opens the whole menu; Settings and Help at the foot.
 */
function SidebarRail({ entries, isActive, onPick, onMenu }: {
    entries: (section: NavSectionId) => NavEntry[]; isActive: (entry: NavEntry) => boolean; onPick: (entry: NavEntry) => void; onMenu: () => void;
}) {
    const icon = (entry: NavEntry) => (
        <button key={entry.id} type="button" className="sb-rail-btn" title={entry.label} aria-label={entry.label}
            aria-current={isActive(entry) ? 'page' : undefined} onClick={() => onPick(entry)}>
            <SidebarIcon name={entry.id} />
        </button>
    );
    return <nav aria-label="Main navigation" data-testid="app-sidebar-rail" className="sb-rail">
        <button type="button" className="sb-rail-btn" title="Show the menu" aria-label="Show the menu" onClick={onMenu}>
            <SidebarIcon name="menu" />
        </button>
        {RAIL_SECTIONS.map(section => {
            const list = entries(section);
            return list.length === 0 ? null : <div key={section} className="sb-rail-group">{list.map(icon)}</div>;
        })}
        <div className="sb-rail-foot">
            {entries('settings').filter(entry => entry.id === 'settings').map(icon)}
            <a href={DOCS_URL} target="_blank" rel="noopener noreferrer" className="sb-rail-btn" title="Help" aria-label="Help"><SidebarIcon name="help" /></a>
        </div>
    </nav>;
}

