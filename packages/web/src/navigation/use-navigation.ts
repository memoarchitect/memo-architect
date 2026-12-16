// ─── Opening a page from the navigation ──────────────────────────────────────
//
// The one way a navigation entry is opened, and the one test of which entry is
// the current page. The sidebar and the Home's feature dashboards use it; nothing else opens a NAV_ENTRIES item.
// ─────────────────────────────────────────────────────────────────────────────

import { useNavigate } from 'react-router-dom';
import { homeOfView, type DiagramDTO } from '@engine/browser';
import { useModelStore, type ActiveView } from '../store/model-store';
import { diagramUrl } from '../router';
import { viewToPath } from '../view-routes';
import { pageOfView } from '../lib/views-menu';
import { VIEW_OF_MODE, type NavEntry, type NavModeId } from './nav-sections';

/** Modes that have a left explorer: opening one again folds its explorer (VS Code pattern). */
const EXPLORER_MODES: NavModeId[] = ['catalog', 'diagram', 'dhf', 'scenario'];

export function useNavigation() {
    const activeMode = useModelStore(s => s.activeMode);
    const setActiveMode = useModelStore(s => s.setActiveMode);
    const activeView = useModelStore(s => s.activeView);
    const setActiveView = useModelStore(s => s.setActiveView);
    const setExplorerTab = useModelStore(s => s.setExplorerTab);
    const inspectElement = useModelStore(s => s.inspectElement);
    const sidebarCollapsed = useModelStore(s => s.sidebarCollapsed);
    const toggleSidebar = useModelStore(s => s.toggleSidebar);
    const explorerDomain = useModelStore(s => s.explorerDomain);
    const setExplorerDomain = useModelStore(s => s.setExplorerDomain);
    const setExplorerKinds = useModelStore(s => s.setExplorerKinds);
    const navigate = useNavigate();

    // The explorer mode the current page shows, so opening it again folds its explorer.
    const activeNavMode: string = (() => {
        if (activeView.type === 'dhf-dashboard' || activeView.type === 'dhf-document' || activeMode === 'dhf') return 'dhf';
        if (activeView.type === 'scenario-editor') return 'scenario';
        // Custom dashboards are shown in the Dashboard page, so it is the current entry on them.
        if (activeView.type === 'dashboards' || activeView.type === 'custom-dashboard') return 'dashboard';
        if (activeMode === 'scenario' && activeView.type === 'diagram') return 'scenario';
        if (activeView.type === 'diagram' || (activeView.type === 'welcome' && activeMode === 'diagram')) return 'diagram';
        if (activeView.type === 'welcome' && activeMode === 'catalog') return 'catalog';
        const mode = (Object.keys(VIEW_OF_MODE) as NavModeId[])
            .find(id => VIEW_OF_MODE[id] === activeView.type && activeView.type !== 'welcome');
        return mode ?? '';
    })();

    const isActiveEntry = (entry: NavEntry): boolean =>
        'mode' in entry.target
            ? entry.target.mode === activeNavMode && (entry.target.domain ?? null) === (entry.target.mode === 'catalog' ? explorerDomain : null)
            : entry.target.view.type === activeView.type;

    // The catalog and viewpoint index pages own their address, and the store → URL sync never pushes over them
    // (isRouteOwnedPath). So every page opened here is navigated to as well as set.
    function show(view: ActiveView) {
        setActiveView(view);
        const path = viewToPath(view);
        if (path) navigate(path);
    }

    function openMode(modeId: NavModeId) {
        if (modeId === activeNavMode && EXPLORER_MODES.includes(modeId)) { toggleSidebar(); return; }
        if (EXPLORER_MODES.includes(modeId) && sidebarCollapsed) toggleSidebar();
        setActiveMode(modeId);
        switch (modeId) {
            case 'dashboard': show({ type: 'dashboard' }); break;
            // The catalog page is route-driven rather than view-driven.
            case 'catalog': setActiveView({ type: 'welcome' }); navigate('/catalog'); break;
            // Show the viewpoint explorer so the user can pick a model view.
            case 'diagram': setExplorerTab('views'); setActiveView({ type: 'welcome' }); navigate('/viewpoints'); break;
            case 'ui-screens': setActiveView({ type: 'ui-screens' }); navigate('/ui-screens'); break;
            case 'rules': setActiveView({ type: 'rules' }); navigate('/rules'); break;
            case 'dhf': show({ type: 'dhf-dashboard' }); break;
            case 'scenario': show({ type: 'scenario-editor' }); break;
            case 'ai': show({ type: 'ai' }); break;
        }
    }

    function openEntry(entry: NavEntry) {
        if (!('mode' in entry.target)) { show(entry.target.view); return; }
        const domain = entry.target.domain ?? null;
        setExplorerDomain(domain);
        setExplorerKinds([]);
        // Opening a section or domain leaves the element that was selected before it.
        inspectElement(null);
        // Moving between domains while the explorer is open only changes what it shows.
        if (domain && activeNavMode === 'catalog') {
            if (sidebarCollapsed) toggleSidebar();
            setActiveView({ type: 'welcome' });
            navigate('/catalog');
        } else openMode(entry.target.mode);
    }

    /** Open the Model Explorer on these element kinds alone (an extension's), across every domain. */
    function openKinds(kinds: string[]) {
        setExplorerDomain(null);
        setExplorerKinds(kinds);
        inspectElement(null);
        if (sidebarCollapsed) toggleSidebar();
        setActiveMode('catalog');
        setActiveView({ type: 'welcome' });
        navigate('/catalog');
    }

    /** Open a method layer, and one of its pages. Another page of the open layer keeps the work selected in it. */
    function openLayer(layer: string, page?: string) {
        setActiveMode('diagram');
        if (activeView.type === 'pathway' && activeView.layer === layer) {
            const { page: _previous, ...rest } = activeView;
            show(page ? { ...rest, page } : rest);
            return;
        }
        show({ type: 'pathway', layer, ...(page ? { page } : {}) });
    }

    /**
     * Open a view on its page, in the system it belongs to: a catalog every system shares is shown whole, not only the
     * part the chosen system uses. Where the whole model is shown, it stays so.
     */
    function openViewPage(view: DiagramDTO) {
        const { workspace, model, setWorkspace } = useModelStore.getState();
        const home = homeOfView(view, model?.workspaceMembership);
        if (workspace && home && home !== workspace) setWorkspace(home);
        setActiveMode('diagram');
        const page = pageOfView(view);
        show(page);
        // A diagram's address needs its type, which only the view knows.
        if (page.type === 'diagram') navigate(diagramUrl(view.diagramType, view.shortId ?? view.id));
    }

    return { openEntry, openKinds, openLayer, openViewPage, isActiveEntry, show };
}
