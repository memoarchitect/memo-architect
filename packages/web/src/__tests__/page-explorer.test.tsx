// @vitest-environment jsdom
// Each page's own tree in the side panel: what it holds, what a row opens, and that the open item is marked.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Tree, type TreeItem } from '../components/TileViews';
import PageExplorer from '../components/PageExplorer';
import { useModelStore } from '../store/model-store';

vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
let host: HTMLElement, root: Root, path = '';
function At() { const at = useLocation(); path = at.pathname + at.search; return null; }
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); useModelStore.setState(useModelStore.getInitialState(), true); });
const render = (node: React.ReactNode, at = '/') => act(() => root.render(<MemoryRouter initialEntries={[at]}><At />{node}</MemoryRouter>));
const rows = () => [...host.querySelectorAll<HTMLElement>('[role="treeitem"]')].map(row => `${row.getAttribute('aria-selected') === 'true' ? '*' : ''}${row.title}`);
const click = (selector: string) => act(() => host.querySelector<HTMLElement>(selector)!.click());

it('unfolds the way to the open item, marks it, and keeps the rows that match a search', () => {
    const item = (id: string, under: TreeItem[] = []): TreeItem => ({ id, title: id, onOpen: () => undefined, under: () => under });
    const shared = item('Flow', [item('Default')]);
    const items = [item('First', [shared]), item('Second', [shared, item('Other')])];
    render(<Tree items={items} at={['Second', 'Flow']} />);
    expect(rows()).toEqual(['First', 'Second', '*Flow', 'Default', 'Other']);
    render(<Tree items={items} query="oth" />);
    expect(rows()).toEqual(['Second', 'Other']);
    render(<Tree items={items} query="zzz" />);
    expect(host.textContent).toBe('Nothing matches.');
});

it('nests a system’s subsystems and components, and opens each on the System page', () => {
    const el = (id: string, kind: string, name: string, more = {}) => ({ id, kind, name, construct: 'part', attributes: {}, ...more });
    const elements = [el('Cell', 'SystemOfSystems', 'Cell', { isDefinition: true }), el('Arm', 'System', 'Arm', { isDefinition: true }),
        el('Arm::motion', 'LogicalSubsystem', 'motion', { owner: 'Arm' }), el('Motion', 'LogicalSubsystem', 'Motion', { isDefinition: true }), el('Motion::joint', 'LogicalComponent', 'joint', { owner: 'Motion' })];
    const ids = elements.map(item => item.id);
    useModelStore.setState({ sidebarCollapsed: false, model: {
        elements: Object.fromEntries(elements.map(item => [item.id, item])), relationships: [], diagrams: [], registries: { kinds: [], relationships: [] },
        workspaceMembership: { missingSystem: false, workspaces: [{ root: 'Cell', name: 'Cell', scope: 'sos', members: ids }, { root: 'Arm', name: 'Arm', scope: 'system', members: ids.slice(1) }],
            home: { Arm: 'Arm', 'Arm::motion': 'Arm', Motion: 'Arm', 'Motion::joint': 'Arm' }, definitionOf: { 'Arm::motion': 'Motion' }, parents: { Arm: ['Cell'] } },
    } as never });
    render(<PageExplorer page="systems" />);
    for (const name of [...host.querySelectorAll<HTMLElement>('[aria-label^="Expand Cell"]')].map(() => 'Cell').concat(['Arm', 'motion'])) click(`[aria-label="Expand ${name}"]`);
    expect(rows()).toEqual(expect.arrayContaining(['Arm', 'motion', 'joint']));
    click('[title="joint"][role="treeitem"]');
    expect(path).toBe('/explore?node=Motion%3A%3Ajoint');
    expect(rows()).toContain('*joint');
});

it('lists the books themselves, then their viewpoints and views, with the one being read marked', () => {
    useModelStore.setState({ sidebarCollapsed: false,
        model: { elements: {}, relationships: [], registries: { kinds: [], relationships: [] }, viewpoints: [{ id: 'VP', label: 'Logical Viewpoint' }], diagrams: [{ id: 'V1', name: 'Arm parts', viewpointId: 'VP', diagramType: 'BDD', elements: [], elementIds: [] }] } as never,
        dashboards: ['Eye', 'Arm'].map(name => ({ id: `viewpoint-book-${name}`, scope: 'shared', title: name,
            content: `---\nviewpoint-book: ${JSON.stringify({ systemId: name, chapters: ['VP'], sections: { VP: ['V1'] } })}\n---\n# ${name} design\n\n## Glossary\n\n## References\n` })) as never });
    render(<PageExplorer page="books" />);
    expect(host.querySelector('aside')!.getAttribute('aria-label')).toBe('Books');
    expect(rows()).toEqual(['Arm design', 'Eye design']);
    click('[aria-label="Expand Arm design"]'); click('[aria-label="Expand Logical Viewpoint"]');
    click('[title="Arm parts"][role="treeitem"]');
    expect(path).toBe('/viewpoints?bookSystem=ws%3AArm&book=viewpoint-book-Arm&chapter=VP&section=V1');
    expect(rows()).toEqual(['Arm design', 'Logical Viewpoint', '*Arm parts', 'Eye design']);
});

it('lists operational use cases with their workflows and scenarios, and functional flows with their scenarios', () => {
    const el = (id: string, kind: string, name: string, more = {}) => ({ id, kind, name, construct: 'action', attributes: {}, ...more });
    const elements = [el('map', 'OperationalUseCase', 'Map the site'), el('ops', 'OperationalWorkflow', 'Map with the system'), el('ops::main', 'OperativeScenario', 'Nominal mapping', { owner: 'ops' }),
        el('show', 'FunctionalFlow', 'Show the map'), el('show::main', 'FunctionalScenario', 'Nominal display', { owner: 'show' })];
    useModelStore.setState({ sidebarCollapsed: false, model: { elements: Object.fromEntries(elements.map(item => [item.id, item])), diagrams: [],
        relationships: [{ id: 'r', type: 'realizesUseCase', sourceId: 'ops', targetId: 'map' }],
        registries: { kinds: [{ name: 'Scenario' }, ...['OperativeScenario', 'FunctionalScenario'].map(name => ({ name, superType: 'Scenario' }))], relationships: [] } } as never });
    // Opened on its own, as from a step, the workflow is found under its use case.
    render(<PageExplorer page="operational" />, '/operational?workflow=ops');
    expect(rows()).toEqual(['Map the site', '*Map with the system', 'Nominal mapping']);
    click('[title="Nominal mapping"][role="treeitem"]');
    expect(path).toBe('/operational?group=map&workflow=ops&scenario=ops%3A%3Amain');
    act(() => root.unmount()); root = createRoot(host);
    render(<PageExplorer page="functional" />, '/functional?workflow=show&scenario=show%3A%3Amain');
    expect(rows()).toEqual(['Show the map', '*Nominal display']);
});
