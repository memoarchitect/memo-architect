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
        checkTool('Viewpoints');
        const tables = Array.from(host.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
            .find(tile => tile.textContent === 'Tables')!;
        act(() => tables.click());
        expect(host.querySelector('[role="menu"]')).toBeNull();
        checkTool('Tables');
    } finally {
        act(() => root.unmount());
        vi.unstubAllGlobals();
    }
});
