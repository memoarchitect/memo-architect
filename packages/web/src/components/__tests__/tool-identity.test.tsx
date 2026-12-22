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
