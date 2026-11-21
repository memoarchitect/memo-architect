// ─── The sidebar: one navigation for the whole app ───────────────────────────
//
// Home and the method map, then the method's layers grouped by the axis the
// method gives each (Architecture, Assurance), then the rest of Architect by
// its navigation sections. The groups and their layers come from the model's
// method, not a list here. The open layer expands into its pages.
//
// A person may fold any group and hide layers they do not work in; both are
// theirs alone, kept in memo.user.yaml. Whether the sidebar is shown at all is
// a convenience of this browser. On a narrow window it opens over the page
// from the toolbar's ☰ and closes when a page is chosen.
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useModelStore } from '../store/model-store';
import { isFeatureEnabled } from '../config/feature-flags';
import { NAV_ENTRIES, NAV_SECTIONS, sectionOf, type NavEntry, type NavSectionId } from '../navigation/nav-sections';
import { useNavigation } from '../navigation/use-navigation';
import { axesOf, layerOfAddress, layerPages, taskPageId, type GuideLayer } from '../lib/pathways';
import { words } from '../lib/guide-view';
import { WorkspaceManager } from './WorkspaceManager';
import { SidebarIcon } from './sidebar-icons';
import './app-sidebar.css';

const DOCS_URL = '/help/';
const OPEN_KEY = 'memo:navigation-open';
/** Below this width the sidebar opens over the page instead of beside it. */
const NARROW = '(max-width: 1100px)';

function readOpen(): boolean | null {
    try { const saved = localStorage.getItem(OPEN_KEY); return saved === null ? null : saved === 'true'; } catch { return null; }
}

function writeOpen(open: boolean): void {
    try { localStorage.setItem(OPEN_KEY, String(open)); } catch { /* unavailable storage */ }
}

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

export function AppSidebar() {
    // Re-render when a feature is switched on or off in Settings: isFeatureEnabled reads the saved list.
    useModelStore(s => s.features);
    const activeView = useModelStore(s => s.activeView);
    const activeMode = useModelStore(s => s.activeMode);
    const guide = useModelStore(s => s.guide);
    const hidden = useModelStore(s => s.hiddenMethodLayers);
    const setLayerHidden = useModelStore(s => s.setLayerHidden);
    const folded = useModelStore(s => s.foldedGroups);
    const setGroupFolded = useModelStore(s => s.setGroupFolded);
    const { openEntry, openKinds, openLayer, isActiveEntry } = useNavigation();
    const model = useModelStore(s => s.model);
    const explorerKinds = useModelStore(s => s.explorerKinds);
    // The extensions the model uses: those whose kinds its elements are, labelled as each extension declares itself.
    const extensions = useMemo(() => {
        const byKind = new Map((model?.registries?.kinds ?? []).flatMap(kind => kind.extension ? [[kind.name, kind.extension] as const] : []));
        const used = new Map<string, { label: string; kinds: string[]; count: number }>();
        for (const kind of model?.registries?.kinds ?? []) {
            if (!kind.extension) continue;
            const entry = used.get(kind.extension.name) ?? { label: kind.extension.label, kinds: [], count: 0 };
            entry.kinds.push(kind.name);
            used.set(kind.extension.name, entry);
        }
        for (const element of Object.values(model?.elements ?? {})) {
            const extension = byKind.get(element.kind);
            if (extension) used.get(extension.name)!.count++;
        }
        return [...used.entries()].filter(([, entry]) => entry.count > 0).map(([name, entry]) => ({ name, ...entry }));
    }, [model?.registries?.kinds, model?.elements]);
    const narrow = useNarrow();
    const [open, setOpen] = useState(() => readOpen() ?? true);
    const [overlay, setOverlay] = useState(false);
    const [peek, setPeek] = useState<ReadonlySet<string>>(new Set());
    const [menu, setMenu] = useState<{ layer: string; hidden: boolean; x: number; y: number } | null>(null);
    const shown = narrow ? overlay : open;

    useEffect(() => {
        const toggle = () => {
            if (narrow) { setOverlay(value => !value); return; }
            setOpen(value => { writeOpen(!value); return !value; });
        };
        window.addEventListener('memo:toggle-navigation', toggle);
        return () => window.removeEventListener('memo:toggle-navigation', toggle);
    }, [narrow]);
    useEffect(() => {
        if (!menu) return;
        const close = () => setMenu(null);
        const key = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
        window.addEventListener('click', close);
        window.addEventListener('keydown', key);
        return () => { window.removeEventListener('click', close); window.removeEventListener('keydown', key); };
    }, [menu]);

    if (!shown) return null;
    const done = () => { if (narrow) setOverlay(false); };
    const pick = (entry: NavEntry) => { openEntry(entry); done(); };
    const entries = (section: NavSectionId) => NAV_ENTRIES.filter(entry => entry.section === section && (!entry.feature || isFeatureEnabled(entry.feature)));
    const currentSection = sectionOf(activeView, activeMode);

    // The method's layers, by axis, when Guided Pathways is on and the method is read.
    const guided = isFeatureEnabled('guide') && !!guide?.layers.length;
    const axes = guided ? axesOf(guide) : [];
    const openRow = guided && activeView.type === 'pathway' ? layerOfAddress(guide!.layers, activeView.layer) : undefined;
    const openPage = activeView.type === 'pathway' ? activeView.page : undefined;
    // An axis's elements open the Model Explorer on the domain of the same name, where the explorer has one.
    const domainOf = (axis: string) => NAV_ENTRIES.find(entry => 'mode' in entry.target && entry.target.domain === axis);
    const listedDomains = new Set(axes.map(domainOf).filter((entry): entry is NavEntry => !!entry).map(entry => entry.id));

    const group = (key: string, label: string, body: ReactNode, current = false) => {
        // The group holding the current page stays open, so where you are is always in view.
        const isOpen = current || !folded.includes(key);
        return <section key={key} aria-label={label} className="sb-group">
            <button type="button" className="sb-heading" aria-expanded={isOpen} disabled={current}
                onClick={() => setGroupFolded(key, isOpen)}>
                <SidebarIcon name="chevron" className="sb-chevron" />{label}
            </button>
            {isOpen && <div className="sb-items">{body}</div>}
        </section>;
    };

    const openMenu = (layer: GuideLayer, isHidden: boolean, x: number, y: number) => setMenu({ layer: layer.name, hidden: isHidden, x, y });

    const layerButton = (layer: GuideLayer, isHidden: boolean) => {
        const current = openRow?.name === layer.name;
        const pages = current ? layerPages(layer) : [];
        const defaultPage = layer.tasks?.find(task => task.kind === 'decomposition');
        const activePage = openPage ?? (defaultPage ? taskPageId(defaultPage) : undefined);
        // A layer with pages is the open group of them; one without is the page itself.
        const isPage = current && pages.length === 0;
        return <div key={layer.id} className="sb-layer">
            <button type="button" aria-current={isPage ? 'page' : undefined}
                className={`sb-row${current && !isPage ? ' sb-row--open' : ''}${isHidden ? ' sb-row--hidden' : ''}`}
                onClick={() => { openLayer(layer.name); done(); }}
                onContextMenu={event => { event.preventDefault(); openMenu(layer, isHidden, event.clientX, event.clientY); }}>
                <span className="sb-label">{layer.label}</span>
            </button>
            <button type="button" className="sb-more" aria-label={`${layer.label} options`} aria-haspopup="menu" aria-expanded={menu?.layer === layer.name}
                onClick={event => { event.stopPropagation(); const box = event.currentTarget.getBoundingClientRect(); openMenu(layer, isHidden, box.left, box.bottom + 4); }}>
                <SidebarIcon name="more" />
            </button>
            {pages.length > 0 && <nav aria-label={`${layer.label} pages`} className="sb-pages">{pages.map(page => {
                const active = page.id === activePage;
                return <button key={page.id} type="button" className="sb-row" aria-current={active ? 'page' : undefined}
                    onClick={() => { openLayer(layer.name, page.id === (defaultPage && taskPageId(defaultPage)) ? undefined : page.id); done(); }}>
                    <span className="sb-label">{page.label}</span>
                </button>;
            })}</nav>}
        </div>;
    };

    const axisGroup = (axis: string) => {
        const layers = guide!.layers.filter(layer => layer.axis === axis);
        const hiddenHere = layers.filter(layer => hidden.includes(layer.name) && layer.name !== openRow?.name);
        const peeking = peek.has(axis);
        const domain = domainOf(axis);
        return group(axis, words(axis), <>
            {layers.filter(layer => !hiddenHere.includes(layer) || peeking).map(layer => layerButton(layer, hiddenHere.includes(layer)))}
            {hiddenHere.length > 0 && <button type="button" className="sb-row sb-note" aria-expanded={peeking}
                onClick={() => setPeek(previous => { const next = new Set(previous); if (next.has(axis)) next.delete(axis); else next.add(axis); return next; })}>
                {peeking ? 'Hide again' : `${hiddenHere.length} hidden · Show`}
            </button>}
            {domain && <button type="button" className="sb-row sb-link" aria-current={isActiveEntry(domain) ? 'page' : undefined}
                title={`Every ${words(axis).toLowerCase()} element, in the Model Explorer`} onClick={() => pick(domain)}>
                <span className="sb-label">All {words(axis).toLowerCase()} elements</span><SidebarIcon name="browse" />
            </button>}
        </>, !!openRow && openRow.axis === axis);
    };

    const entryButton = (entry: NavEntry, icon = true) => {
        const active = isActiveEntry(entry);
        return <button key={entry.id} type="button" className="sb-row" aria-current={active ? 'page' : undefined} onClick={() => pick(entry)}>
            {icon && <SidebarIcon name={entry.id} />}<span className="sb-label">{entry.label}</span>
        </button>;
    };

    const top = entries('guide');
    const settings = entries('settings');
    const sections = NAV_SECTIONS.filter(section => section.id !== 'guide' && section.id !== 'settings');
    const aside = <aside aria-label="Main navigation" data-testid="app-sidebar" className={`sb${narrow ? ' sb--overlay' : ''}`}>
        <nav aria-label="Model" className="sb-nav">
            {top.map(entry => entryButton(entry))}
            {axes.map(axisGroup)}
            {extensions.length > 0 && group('extensions', 'Extensions', extensions.map(extension => {
                const active = activeMode === 'catalog' && activeView.type === 'welcome' && explorerKinds.length === extension.kinds.length
                    && extension.kinds.every(kind => explorerKinds.includes(kind));
                return <button key={extension.name} type="button" className="sb-row" aria-current={active ? 'page' : undefined}
                    title={`${extension.count} ${extension.count === 1 ? 'element' : 'elements'} of the ${extension.label} extension`}
                    onClick={() => { openKinds(extension.kinds); done(); }}>
                    <span className="sb-label">{extension.label}</span><span className="sb-count">{extension.count}</span>
                </button>;
            }))}
            {sections.map(section => {
                const list = entries(section.id).filter(entry => !listedDomains.has(entry.id));
                if (list.length === 0) return null;
                return group(section.id, section.label, <>
                    {list.map(entry => entryButton(entry))}
                    {section.id === 'advanced' && <div className="sb-row" style={{ cursor: 'default' }}><SidebarIcon name="working-sets" /><span className="sb-label">Working sets</span><WorkspaceManager /></div>}
                </>, currentSection === section.id && list.some(isActiveEntry));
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
        <div className="sb-scrim" onClick={() => setOverlay(false)} />
        {aside}
    </>;
}
