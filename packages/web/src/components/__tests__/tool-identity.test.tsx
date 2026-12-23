// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { WorkbenchToolbar } from '../WorkbenchToolbar';

it('keeps the tool name, icon and current tile together across nested routes and launches', () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const host = document.createElement('div');
    const root = createRoot(host);
    function checkTool(label: string) {
        act(() => host.querySelector<HTMLButtonElement>('.tal-trigger')!.click());
        const current = host.querySelectorAll('[aria-current="page"]');
        expect(current).toHaveLength(1);
        expect(current[0].textContent).toBe(label);
        expect(host.querySelector('.tal-name')?.textContent).toBe(label);
        expect(host.querySelector('.tal-symbol svg')?.outerHTML).toBe(current[0].querySelector('svg')?.outerHTML);
    }
    try {
        act(() => root.render(<MemoryRouter initialEntries={['/viewpoints/ibd/example']}><WorkbenchToolbar /></MemoryRouter>));
        checkTool('Books');
        const target = Array.from(host.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
            .find(tile => tile.textContent === 'Interfaces')!;
        act(() => target.click());
        expect(host.querySelector('[role="menu"]')).toBeNull();
        checkTool('Interfaces');
    } finally {
        act(() => root.unmount());
        vi.unstubAllGlobals();
    }
});

it('remembers independent browser choices for Books and System Explorer', async () => {
    const { useBrowserMode } = await import('../../store/browser-mode');
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const host = document.createElement('div');
    const root = createRoot(host);
    const render = (path: string) => {
        act(() => root.render(<MemoryRouter key={path} initialEntries={[path]}>
            <WorkbenchToolbar explorerTool={path === '/explore' ? 'explore-home' : undefined} />
        </MemoryRouter>));
        return host.querySelector<HTMLButtonElement>('.us-browser');
    };
    try {
        useBrowserMode.setState({ books: false, systems: false });
        const books = render('/viewpoints')!;
        act(() => books.click());
        expect(books.getAttribute('aria-pressed')).toBe('true');
        const systems = render('/explore')!;
        expect(systems.getAttribute('aria-pressed')).toBe('false');
        act(() => systems.click());
        expect(render('/')).toBeNull();
        expect(render('/viewpoints')!.getAttribute('aria-pressed')).toBe('true');
        expect(render('/explore')!.getAttribute('aria-pressed')).toBe('true');
    } finally {
        act(() => root.unmount());
        useBrowserMode.setState({ books: false, systems: false });
        vi.unstubAllGlobals();
    }
});

/** The menu, opened at an address: each section with its entries, and the entry marked as open. */
function openMenuAt(path: string) {
    const host = document.createElement('div');
    const root = createRoot(host);
    act(() => root.render(<MemoryRouter initialEntries={[path]}><WorkbenchToolbar /></MemoryRouter>));
    act(() => host.querySelector<HTMLButtonElement>('.tal-trigger')!.click());
    const text = (el: Element) => el.textContent;
    const read = {
        sections: Object.fromEntries(Array.from(host.querySelectorAll('.tal-group:has(.tal-group-label)')).map(group =>
            [group.querySelector('.tal-group-label')!.textContent, Array.from(group.querySelectorAll('[role="menuitem"]')).map(text)])),
        current: Array.from(host.querySelectorAll('[aria-current="page"]')).map(text),
    };
    act(() => root.unmount());
    return read;
}

it('groups the layers of the method with the tools whose kind each holds', async () => {
    const { useModelStore } = await import('../../store/model-store');
    const { useBrowserMode } = await import('../../store/browser-mode');
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const layer = (name: string, label: string, axis: string, elementKinds: string[], workbench?: string) =>
        ({ id: `m::${name}`, name, label, axis, elementKinds, workbench, stages: [], viewpoints: [], importable: false, methodology: 'm' });
    try {
        const bare = openMenuAt('/soup');
        expect(bare.sections['Tools & workspace']).toEqual(expect.arrayContaining(['Systems', 'Interfaces', 'SOUP', 'Risk Analysis', 'Cybersecurity']));
        useModelStore.setState({ guide: { steps: [], methodologies: [], roleViews: [], layers: [
            layer('layerContext', 'Context', 'architecture', ['User']),
            layer('layerOperational', 'Operational', 'architecture', ['ClinicalUseCase', 'OperationalUseCase'], 'operational'),
            layer('layerFunctional', 'Functional', 'architecture', ['SystemFunction'], 'functional'),
            layer('layerLogical', 'Logical design', 'architecture', ['System', 'LogicalInterface'], 'architecture'),
            layer('layerImplementation', 'Implementation', 'architecture', ['UIElement', 'SOUPSoftwareModule'], 'architecture'),
            layer('layerRealization', 'Realization', 'architecture', [], 'architecture'),
            layer('disciplineSafetyRisk', 'Safety and risk', 'assurance', ['Hazard']),
        ] } as never });
        const { sections } = openMenuAt('/');
        expect(Object.keys(sections)).toEqual(['Explore', 'Behavioral', 'Structural', 'Assurance', 'Tools & workspace']);
        expect(sections.Explore).toEqual(['Home', 'Books', 'Pathways', 'View Explorer', 'Model Explorer']);
        expect(sections.Behavioral).toEqual(['Context', 'Clinical Procedures', 'Operational', 'Functional', 'Functions']);
        expect(sections.Structural).toEqual(['Systems', 'Logical design', 'Interfaces', 'Implementation', 'Realization', 'SOUP', 'UI Screens']);
        expect(sections.Assurance).toEqual(['Safety and risk']);
        // A tool whose kind is in no layer of this method stays reachable.
        expect(sections['Tools & workspace']).toEqual(expect.arrayContaining(['Cybersecurity']));
        expect(openMenuAt('/method/layerLogical').current).toEqual(['Logical design']);
        expect(openMenuAt('/method/layerContext').current).toEqual(['Context']);
        expect(openMenuAt('/method/disciplineSafetyRisk').current).toEqual(['Safety and risk']);
        expect(openMenuAt('/method/operational?work=clinical').current).toEqual(['Clinical Procedures']);
        expect(openMenuAt('/method').current).toEqual(['Pathways']);
        expect(openMenuAt('/systems').current).toEqual(['Systems']);
        useBrowserMode.setState({ books: true });
        expect(openMenuAt('/viewpoints').current).toEqual(['View Explorer']);
        expect(openMenuAt('/viewpoints/ibd/example').current).toEqual(['Books']);
    } finally {
        useModelStore.setState({ guide: null });
        useBrowserMode.setState({ books: false, systems: false });
        vi.unstubAllGlobals();
    }
});
