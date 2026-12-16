// @vitest-environment jsdom
import { act } from 'react-dom/test-utils';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useModelStore } from '../../store/model-store';
import { sendUserPreferencesSave } from '../../store/ws-client';
import { AppSidebar } from '../AppSidebar';
import { useSidePanel } from '../side-panel';
import { WorkbenchToolbar } from '../WorkbenchToolbar';
import { NAV_ENTRIES } from '../../navigation/nav-sections';
import { setUserFeatures } from '../../config/feature-flags';
import type { GuideResult } from '../../lib/guide-view';

// Pages and features read localStorage, which this test environment lacks.
const saved = new Map<string, string>();
vi.stubGlobal('localStorage', {
    getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => { saved.set(key, String(value)); },
    removeItem: (key: string) => { saved.delete(key); }, clear: () => saved.clear(),
});


vi.mock('../../store/ws-client', () => ({ sendUserPreferencesSave: vi.fn() }));
vi.mock('../WorkspaceManager', () => ({ WorkspaceManager: () => null }));
vi.mock('../PinnedBanner', () => ({ PinnedBanner: () => null }));

const tree = { id: 'm::taskTree', label: 'Functional tree', kind: 'decomposition', primary: true, subjectKind: 'SystemFunction', allocationKinds: ['System'] };
const flows = { id: 'm::taskFlows', label: 'Functional flows', kind: 'sequence', primary: true, subjectKind: 'FunctionalFlow' };
const guide = (): GuideResult => ({ scope: 'system', workspace: 'Host', methodologies: ['m'], roleViews: [], steps: [], layers: [
    { id: 'm::layerContext', name: 'layerContext', label: 'Context', axis: 'architecture', stages: [], viewpoints: [], importable: false, methodology: 'm' },
    { id: 'm::layerFunctional', name: 'layerFunctional', label: 'Functional', axis: 'architecture', workbench: 'functional', tasks: [tree, flows], stages: [], viewpoints: [], importable: false, methodology: 'm' },
    { id: 'm::layerRisk', name: 'layerRisk', label: 'Safety and risk', axis: 'assurance', stages: [], viewpoints: [], importable: false, methodology: 'm' },
    { id: 'm::layerUsability', name: 'layerUsability', label: 'Usability', axis: 'assurance', stages: [], viewpoints: [], importable: false, methodology: 'm' },
] } as unknown as GuideResult);

let container: HTMLElement;
let root: Root;
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
function Location() { const location = useLocation(); return <span data-testid="location">{location.pathname}{location.search}</span>; }
/** Draws the sidebar; it always starts as the strip, so `open` (the default) presses ☰ as the person would. */
const render = async ({ open = true } = {}) => {
    container = document.createElement('div'); document.body.append(container); root = createRoot(container);
    act(() => root.render(<MemoryRouter initialEntries={['/']}><Location /><AppSidebar /></MemoryRouter>)); await settle();
    if (open) act(() => (container.querySelector('[aria-label="Show the menu"]') as HTMLButtonElement).click());
    await settle();
};
const sidebar = () => container.querySelector('[data-testid="app-sidebar"]')!;
const buttons = (text: string) => [...sidebar().querySelectorAll('button')].filter(button => button.textContent?.replace(/[▾▸]/g, '').trim() === text);
const click = async (text: string) => { act(() => buttons(text)[0].click()); await settle(); };
const groups = () => [...sidebar().querySelectorAll('section')].map(section => section.getAttribute('aria-label'));
const location = () => container.querySelector('[data-testid="location"]')!.textContent;
/** ☰ on the strip: choosing a page puts the menu away, so a test that looks again opens it again. */
const showMenu = async () => { act(() => (container.querySelector('[aria-label="Show the menu"]') as HTMLButtonElement).click()); await settle(); };

/** Every group the tests' sidebar draws, opened, so each test sees what it looks for. */
const ALL_OPEN = ['guided-pathways', 'architecture', 'assurance', 'model', 'views', 'advanced', 'settings', 'guide'];

beforeEach(() => {
    window.__MEMO_FLAGS__ = { experimental: true };
    setUserFeatures([]);
    useModelStore.setState({ guide: guide(), activeView: { type: 'dashboard' }, activeMode: 'dashboard', hiddenMethodLayers: [], groupFolds: Object.fromEntries(ALL_OPEN.map(key => [key, true])), preferencesLoaded: true, features: [] });
    vi.mocked(sendUserPreferencesSave).mockClear();
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

describe('the sidebar', () => {
    it('lists the project\'s own viewpoints under a heading in Views, folded, and opens their first view in its system', async () => {
        useModelStore.setState({
            viewsMenu: { Software: { Libraries: 'vpLibraries' } }, workspace: 'p::Arm',
            model: {
                elements: {}, relationships: [], viewpoints: [{ id: 'VP-1', name: 'vpLibraries', label: 'Libraries' }],
                diagrams: [{ id: 'GRID-1', name: 'All', diagramType: 'bdd', viewpointId: 'VP-1', auto: false, elementIds: ['p::lib'], package: 'catalog' }],
                workspaceMembership: {
                    workspaces: [{ root: 'p::Cell', scope: 'sos', parents: [] }, { root: 'p::Arm', scope: 'system', parents: ['p::Cell'] }],
                    home: { 'p::lib': 'p::Cell' }, packageHome: { catalog: 'p::Cell' }, sharedPackages: ['catalog'],
                },
            } as never,
        });
        await render();
        expect(buttons('Libraries')).toHaveLength(0);
        await click('Software');
        await click('Libraries');
        expect(useModelStore.getState().activeView).toEqual({ type: 'diagram', diagramId: 'GRID-1' });
        expect(useModelStore.getState().workspace).toBe('p::Cell');
        expect(location()).toContain('GRID-1');
        useModelStore.setState({ viewsMenu: {}, model: null, workspace: null });
    });

    it('always starts as the strip: whether the menu is open is not saved', async () => {
        await render({ open: false });
        expect(container.querySelector('[data-testid="app-sidebar"]')).toBeNull();
        expect(container.querySelector('[data-testid="app-sidebar-rail"]')).not.toBeNull();
    });

    it('puts itself away to the strip while a page has a panel beside it, and ☰ opens it over the page', async () => {
        function PagePanel() { useSidePanel(); return null; }
        container = document.createElement('div'); document.body.append(container); root = createRoot(container);
        act(() => root.render(<MemoryRouter initialEntries={['/']}><Location /><PagePanel /><AppSidebar /></MemoryRouter>)); await settle();
        expect(container.querySelector('[data-testid="app-sidebar"]')).toBeNull();
        const rail = container.querySelector('[data-testid="app-sidebar-rail"]')!;
        act(() => (rail.querySelector('[aria-label="Show the menu"]') as HTMLButtonElement).click()); await settle();
        expect(sidebar().classList.contains('sb--overlay')).toBe(true);
        expect(container.querySelector('.sb-scrim')).not.toBeNull();
    });

    it('has ☰ at its top, where the strip has it, to put itself away', async () => {
        await render();
        act(() => (sidebar().querySelector('[aria-label="Hide the menu"]') as HTMLButtonElement).click()); await settle();
        expect(container.querySelector('[data-testid="app-sidebar"]')).toBeNull();
        expect(container.querySelector('[data-testid="app-sidebar-rail"]')).not.toBeNull();
    });

    it('leaves a strip of icons when put away: each opens its page, ☰ shows the whole menu', async () => {
        await render({ open: false });
        const rail = () => container.querySelector('[data-testid="app-sidebar-rail"]')!;
        const labels = [...rail().querySelectorAll('.sb-rail-btn')].map(button => button.getAttribute('aria-label'));
        expect(labels).toEqual(expect.arrayContaining(['Show the menu', 'Dashboard', 'Architecture', 'Assurance', 'Viewpoints', 'Settings', 'Help']));
        expect(labels).not.toContain('Variability');
        expect(rail().querySelector('[aria-current="page"]')?.getAttribute('aria-label')).toBe('Dashboard');
        act(() => (rail().querySelector('[aria-label="Interfaces"]') as HTMLButtonElement).click()); await settle();
        expect(location()).toContain('interfaces');
        act(() => (rail().querySelector('[aria-label="Show the menu"]') as HTMLButtonElement).click()); await settle();
        expect(container.querySelector('[data-testid="app-sidebar"]')).not.toBeNull();
        expect(container.querySelector('[data-testid="app-sidebar-rail"]')).toBeNull();
    });

    it('opens nothing on its own: every group starts folded, and nothing is saved', async () => {
        act(() => useModelStore.setState({ groupFolds: {} }));
        await render();
        const headings = [...sidebar().querySelectorAll('.sb-heading')];
        expect(headings.length).toBeGreaterThan(0);
        expect(headings.filter(heading => heading.getAttribute('aria-expanded') !== 'false').map(heading => heading.textContent)).toEqual([]);
        expect(sidebar().querySelector('.sb-folding .sb-toggle')?.getAttribute('aria-expanded')).toBe('false');
        expect(sidebar().querySelector('.sb-nested')).toBeNull();
    });

    it('nests the method layers, by axis, under Guided Pathways, and lists the domains in the Model Explorer', async () => {
        await render();
        expect(groups().slice(0, 4)).toEqual(['Architecture', 'Assurance', 'Views', 'Model Explorer']);
        const nested = [...sidebar().querySelectorAll('.sb-nested > section')].map(section => section.getAttribute('aria-label'));
        expect(nested).toEqual(['Architecture', 'Assurance']);
        expect(buttons('Functional')).toHaveLength(1);
        expect(buttons('Usability')).toHaveLength(1);
        expect(sidebar().textContent).not.toContain('All architecture elements');
        const explorer = [...sidebar().querySelectorAll('section[aria-label="Model Explorer"] .sb-items button')].map(button => button.textContent);
        expect(explorer.slice(0, 2)).toEqual(['Architecture', 'Assurance']);
    });

    it('names every button: by its text, an aria-label or a title', async () => {
        await render(); await click('Functional'); await showMenu();
        const unnamed = [...sidebar().querySelectorAll('button')].filter(button =>
            !button.textContent?.replace(/[▾▸]/g, '').trim() && !button.getAttribute('aria-label')?.trim() && !button.getAttribute('title')?.trim());
        expect(unnamed.map(button => button.outerHTML)).toEqual([]);
    });

    it('opens a layer, lists its pages and opens one in the address', async () => {
        await render(); await click('Functional');
        expect(useModelStore.getState().activeView).toEqual({ type: 'pathway', layer: 'layerFunctional' });
        expect(location()).toBe('/method/layerFunctional');
        expect(sidebar()).toBeNull();
        await showMenu();
        const pages = [...sidebar().querySelectorAll('[aria-label="Functional pages"] button')].map(button => button.textContent);
        expect(pages).toEqual(['Overview', 'Functional tree', 'Functional flows', 'Allocation', 'Coverage']);
        expect(buttons('Functional tree')[0].getAttribute('aria-current')).toBe('page');
        await click('Allocation');
        expect(useModelStore.getState().activeView).toEqual({ type: 'pathway', layer: 'layerFunctional', page: 'allocation' });
        expect(location()).toBe('/method/layerFunctional?page=allocation');
        // Choosing a page puts the menu away to its strip; ☰ brings it back.
        expect(sidebar()).toBeNull();
        await showMenu();
        await click('Functional tree');
        expect(useModelStore.getState().activeView).toEqual({ type: 'pathway', layer: 'layerFunctional' });
    });

    it('folds a group for this visit without saving it, and a group folded by hand stays folded on its page, marking the heading', async () => {
        await render(); await click('Assurance');
        expect(buttons('Usability')).toHaveLength(0);
        expect(useModelStore.getState().groupFolds.assurance).toBe(false);
        expect(sendUserPreferencesSave).not.toHaveBeenCalled();
        await click('Assurance');
        expect(buttons('Usability')).toHaveLength(1);
        act(() => useModelStore.setState({ groupFolds: { ...useModelStore.getState().groupFolds, architecture: false }, activeView: { type: 'pathway', layer: 'layerFunctional' } })); await settle();
        // Folded by hand, the group stays folded, and its heading says the open page is in it.
        expect(buttons('Functional')).toHaveLength(0);
        const heading = buttons('Architecture')[0];
        expect(heading.className).toContain('sb-heading--holds-page');
        expect(heading.disabled).toBe(false);
    });

    it('hides a layer from its context menu, counts it, shows it on request and saves the choice', async () => {
        await render();
        act(() => { buttons('Usability')[0].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 10, clientY: 10 })); }); await settle();
        act(() => (container.querySelector('[role="menuitem"]') as HTMLButtonElement).click()); await settle();
        expect(useModelStore.getState().hiddenMethodLayers).toEqual(['layerUsability']);
        expect(sendUserPreferencesSave).toHaveBeenLastCalledWith(expect.objectContaining({ hiddenLayers: ['layerUsability'] }));
        expect(buttons('Usability')).toHaveLength(0);
        await click('1 hidden · Show');
        expect(buttons('Usability')).toHaveLength(1);
        act(() => { buttons('Usability')[0].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })); }); await settle();
        expect(container.querySelector('[role="menuitem"]')?.textContent).toBe('Show in sidebar');
        act(() => (container.querySelector('[role="menuitem"]') as HTMLButtonElement).click()); await settle();
        expect(useModelStore.getState().hiddenMethodLayers).toEqual([]);
    });

    it('keeps a hidden layer listed while it is the open page', async () => {
        act(() => useModelStore.setState({ hiddenMethodLayers: ['layerRisk'], activeView: { type: 'pathway', layer: 'layerRisk' } }));
        await render();
        expect(buttons('Safety and risk')[0].getAttribute('aria-current')).toBe('page');
        expect(sidebar().textContent).not.toContain('hidden · Show');
    });

    it('reaches every page the navigation lists that is switched on', async () => {
        await render();
        const labels = [...sidebar().querySelectorAll('button')].map(button => button.textContent ?? '');
        const reachable = (label: string) => labels.some(text => text.includes(label));
        const missing = NAV_ENTRIES.filter(entry => !entry.feature || entry.feature === 'guide' || entry.feature === 'custom-dashboards' || entry.feature === 'ai-tools')
            .filter(entry => !reachable(entry.label));
        expect(missing.map(entry => entry.id)).toEqual([]);
    });

    it('folds the method layers from the chevron in Guided Pathways\' icon column, and leaves them folded on a layer page', async () => {
        await render();
        const toggle = () => sidebar().querySelector('.sb-folding .sb-toggle') as HTMLButtonElement;
        expect(toggle().getAttribute('aria-expanded')).toBe('true');
        act(() => toggle().click()); await settle();
        expect(sidebar().querySelector('.sb-nested')).toBeNull();
        expect(useModelStore.getState().groupFolds['guided-pathways']).toBe(false);
        // The row itself still opens the Guided Pathways page; only the chevron folds.
        expect(buttons('Guided Pathways')).toHaveLength(1);
        act(() => useModelStore.setState({ activeView: { type: 'pathway', layer: 'layerFunctional' } })); await settle();
        expect(sidebar().querySelector('.sb-nested')).toBeNull();
        expect(sidebar().querySelector('.sb-folding--holds-page')).not.toBeNull();
        expect(toggle().disabled).toBe(false);
        act(() => toggle().click()); await settle();
        expect(sidebar().querySelector('.sb-nested')).not.toBeNull();
        expect(sidebar().querySelector('.sb-folding--holds-page')).toBeNull();
    });

    it('keeps Guided Pathways\' chevron while the method is still being read', async () => {
        act(() => useModelStore.setState({ guide: null }));
        await render();
        const toggle = sidebar().querySelector('.sb-folding .sb-toggle');
        expect(toggle?.getAttribute('aria-expanded')).toBe('true');
        expect(sidebar().querySelector('.sb-nested')?.textContent).toBe('Reading the method…');
    });

    it('lists no Extensions group: technologies are a filter in the Model Explorer', async () => {
        await render();
        expect(groups()).not.toContain('Extensions');
    });

    it('lists custom dashboards in the Dashboard page, not as an entry of their own, and marks Dashboard on them', async () => {
        act(() => useModelStore.setState({ activeView: { type: 'custom-dashboard', dashboardId: 'notes' }, activeMode: 'dashboard' }));
        await render();
        expect(buttons('Custom Dashboards')).toHaveLength(0);
        expect(buttons('Dashboard')[0].getAttribute('aria-current')).toBe('page');
    });

    it('falls back to the Model Explorer domains when Guided Pathways is off', async () => {
        setUserFeatures([], ['guide']);
        await render();
        expect(groups()).not.toContain('Architecture');
        expect(sidebar().querySelector('.sb-nested')).toBeNull();
        expect(buttons('Architecture')).toHaveLength(1);
        expect(buttons('Assurance')).toHaveLength(1);
    });

    // Every row that opens a page behaves the same: the menu goes back to its strip. Not one entry at a time: every
    // row the menu draws, on a plain page and beside a side panel, including a layer's pages and the current page.
    for (const beside of [false, true]) it(`puts itself away after every page row is chosen${beside ? ', beside a side panel' : ''}`, async () => {
        function PagePanel() { useSidePanel(); return null; }
        container = document.createElement('div'); document.body.append(container); root = createRoot(container);
        act(() => root.render(<MemoryRouter initialEntries={['/']}><Location />{beside && <PagePanel />}<AppSidebar /></MemoryRouter>)); await settle();
        const chosen: string[] = [];
        for (let index = 0; ; index++) {
            if (!container.querySelector('[data-testid="app-sidebar"]')) await showMenu();
            const rows = [...sidebar().querySelectorAll<HTMLButtonElement>('[data-nav-row]')];
            if (index >= rows.length) break;
            const label = rows[index].textContent!.trim();
            act(() => rows[index].click()); await settle();
            expect({ label, menu: Boolean(container.querySelector('[data-testid="app-sidebar"]')) }).toEqual({ label, menu: false });
            chosen.push(label);
        }
        expect(chosen).toEqual(expect.arrayContaining(['Dashboard', 'Context', 'Functional', 'Overview', 'Functional tree', 'Functional flows', 'Safety and risk', 'Traceability Matrix', 'Architecture']));
    });
});
