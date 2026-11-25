// @vitest-environment jsdom
import { act } from 'react-dom/test-utils';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useModelStore } from '../../store/model-store';
import { sendUserPreferencesSave } from '../../store/ws-client';
import { AppSidebar } from '../AppSidebar';
import { WorkbenchToolbar } from '../WorkbenchToolbar';
import { NAV_ENTRIES } from '../../navigation/nav-sections';
import { setUserFeatures } from '../../config/feature-flags';
import type { GuideResult } from '../../lib/guide-view';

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
const render = async () => {
    container = document.createElement('div'); document.body.append(container); root = createRoot(container);
    act(() => root.render(<MemoryRouter initialEntries={['/']}><Location /><AppSidebar /></MemoryRouter>)); await settle();
};
const sidebar = () => container.querySelector('[data-testid="app-sidebar"]')!;
const buttons = (text: string) => [...sidebar().querySelectorAll('button')].filter(button => button.textContent?.replace(/[▾▸]/g, '').trim() === text);
const click = async (text: string) => { act(() => buttons(text)[0].click()); await settle(); };
const groups = () => [...sidebar().querySelectorAll('section')].map(section => section.getAttribute('aria-label'));
const location = () => container.querySelector('[data-testid="location"]')!.textContent;

beforeEach(() => {
    window.__MEMO_FLAGS__ = { experimental: true };
    setUserFeatures([]);
    useModelStore.setState({ guide: guide(), activeView: { type: 'dashboard' }, activeMode: 'dashboard', hiddenMethodLayers: [], foldedGroups: [], preferencesLoaded: true, features: [] });
    vi.mocked(sendUserPreferencesSave).mockClear();
});
afterEach(() => { act(() => root.unmount()); container.remove(); });

describe('the sidebar', () => {
    it('groups the method layers by the axis the method gives them, before the rest of the app', async () => {
        await render();
        expect(groups().slice(0, 2)).toEqual(['Architecture', 'Assurance']);
        expect(buttons('Functional')).toHaveLength(1);
        expect(buttons('Usability')).toHaveLength(1);
        expect(sidebar().textContent).toContain('All architecture elements');
        // The domains listed under their axis are not listed again in the Model section: only the heading is.
        expect(buttons('Architecture')).toHaveLength(1);
    });

    it('names every button: by its text, an aria-label or a title', async () => {
        await render(); await click('Functional');
        const unnamed = [...sidebar().querySelectorAll('button')].filter(button =>
            !button.textContent?.replace(/[▾▸]/g, '').trim() && !button.getAttribute('aria-label')?.trim() && !button.getAttribute('title')?.trim());
        expect(unnamed.map(button => button.outerHTML)).toEqual([]);
    });

    it('opens a layer, lists its pages and opens one in the address', async () => {
        await render(); await click('Functional');
        expect(useModelStore.getState().activeView).toEqual({ type: 'pathway', layer: 'layerFunctional' });
        expect(location()).toBe('/method/layerFunctional');
        const pages = [...sidebar().querySelectorAll('[aria-label="Functional pages"] button')].map(button => button.textContent);
        expect(pages).toEqual(['Overview', 'Functional tree', 'Functional flows', 'Allocation', 'Coverage']);
        expect(buttons('Functional tree')[0].getAttribute('aria-current')).toBe('page');
        await click('Allocation');
        expect(useModelStore.getState().activeView).toEqual({ type: 'pathway', layer: 'layerFunctional', page: 'allocation' });
        expect(location()).toBe('/method/layerFunctional?page=allocation');
        await click('Functional tree');
        expect(useModelStore.getState().activeView).toEqual({ type: 'pathway', layer: 'layerFunctional' });
    });

    it('folds a group and saves the fold for this person, but keeps the group of the open page open', async () => {
        await render(); await click('Assurance');
        expect(buttons('Usability')).toHaveLength(0);
        expect(useModelStore.getState().foldedGroups).toEqual(['assurance']);
        expect(sendUserPreferencesSave).toHaveBeenLastCalledWith(expect.objectContaining({ foldedGroups: ['assurance'] }));
        await click('Assurance');
        expect(buttons('Usability')).toHaveLength(1);
        act(() => useModelStore.setState({ foldedGroups: ['architecture'], activeView: { type: 'pathway', layer: 'layerFunctional' } })); await settle();
        expect(buttons('Functional')).toHaveLength(1);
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
            .filter(entry => !(entry.id === 'domain-architecture' ? reachable('All architecture elements') : entry.id === 'domain-assurance' ? reachable('All assurance elements') : reachable(entry.label)));
        expect(missing.map(entry => entry.id)).toEqual([]);
    });

    it('lists the extensions the model uses, by the label each declares, and opens the explorer on their kinds', async () => {
        const kinds = [
            { name: 'RosNode', label: 'ROS node', layer: 'implementation', construct: 'part def', extension: { name: 'ros', label: 'ROS 2' } },
            { name: 'RosTopic', label: 'ROS topic', layer: 'logical', construct: 'part def', extension: { name: 'ros', label: 'ROS 2' } },
            { name: 'CloudService', label: 'Cloud service', layer: 'realization', construct: 'part def', extension: { name: 'cloud', label: 'Cloud' } },
            { name: 'SoftwareComponent', label: 'Software component', layer: 'implementation', construct: 'part def' },
        ];
        const element = (id: string, kind: string) => ({ id, kind, name: id, construct: 'part', package: 'p', file: 'p.sysml', layer: 'implementation', attributes: {} });
        act(() => useModelStore.setState({ model: { elements: { a: element('a', 'RosNode'), b: element('b', 'RosTopic'), c: element('c', 'SoftwareComponent') }, relationships: [], registries: { kinds, relationships: [] } } as never }));
        await render();
        const extensions = [...sidebar().querySelectorAll('section[aria-label="Extensions"] button')].map(button => button.textContent);
        // Cloud is installed but nothing in the model is a cloud kind, so it is not listed.
        expect(extensions).toEqual(['Extensions', 'ROS 22']);
        await click('ROS 22');
        expect(useModelStore.getState().explorerKinds).toEqual(['RosNode', 'RosTopic']);
        expect(useModelStore.getState().explorerDomain).toBeNull();
        expect(location()).toBe('/catalog');
        // Wherever the explorer is reached from next, a strip says what it is narrowed to and undoes it.
        const toolbar = document.createElement('div'); document.body.append(toolbar); const toolbarRoot = createRoot(toolbar);
        act(() => toolbarRoot.render(<MemoryRouter initialEntries={['/catalog/HAZ']}><WorkbenchToolbar /></MemoryRouter>)); await settle();
        const strip = toolbar.querySelector('[role="status"]')!;
        expect(strip.textContent).toBe('Showing ROS 2 elements only.Show all');
        act(() => strip.querySelector('button')!.click()); await settle();
        expect(useModelStore.getState().explorerKinds).toEqual([]);
        expect(toolbar.querySelector('[role="status"]')).toBeNull();
        act(() => toolbarRoot.unmount()); toolbar.remove();
        // Opening a domain afterwards lists every kind again.
        await click('ROS 22');
        await click('All architecture elements');
        expect(useModelStore.getState().explorerKinds).toEqual([]);
        act(() => useModelStore.setState({ model: null }));
    });

    it('falls back to the Model Explorer domains when Guided Pathways is off', async () => {
        setUserFeatures([], ['guide']);
        await render();
        expect(groups()).not.toContain('Architecture');
        expect(buttons('Architecture')).toHaveLength(1);
        expect(buttons('Assurance')).toHaveLength(1);
    });
});
