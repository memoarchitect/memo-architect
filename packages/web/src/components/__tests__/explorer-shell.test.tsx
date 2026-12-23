// @vitest-environment jsdom
import { act } from 'react-dom/test-utils';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { ExplorerShell, NewButton } from '../ExplorerShell';
import { useSidePanelOpen } from '../side-panel';
import { useModelStore } from '../../store/model-store';
import { toggleBrowser, useBrowserMode } from '../../store/browser-mode';

vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });

let menuPutAway = false;
function Probe() { menuPutAway = useSidePanelOpen(); return null; }

describe('the frame every explorer stands in', () => {
    it('is folded when the app opens, and a page\'s explorer button unfolds it before it takes it away', () => {
        const state = () => [useBrowserMode.getState().books, useModelStore.getState().sidebarCollapsed];
        useModelStore.setState(useModelStore.getInitialState(), true); useBrowserMode.setState({ books: true });
        expect(state()).toEqual([true, true]);
        toggleBrowser('books'); expect(state()).toEqual([true, false]);
        toggleBrowser('books'); expect(state()).toEqual([false, false]);
    });

    it('gives any page list the title, New, Long names, collapse and the drag handle, and puts the menu away', () => {
        useModelStore.setState({ sidebarCollapsed: false });
        const onNew = vi.fn();
        const container = document.createElement('div'); document.body.append(container);
        const root = createRoot(container);
        act(() => root.render(<><Probe /><ExplorerShell title="Interfaces" actions={<NewButton label="New page" onClick={onNew} />}><p>rows</p></ExplorerShell></>));

        expect(menuPutAway).toBe(true);
        expect(container.querySelector('aside')?.textContent).toContain('Interfaces');
        expect(container.querySelector('[role="separator"]')?.getAttribute('aria-label')).toBe('Resize Interfaces');
        expect(container.querySelector('button[aria-haspopup="menu"]')).not.toBeNull();
        act(() => (container.querySelector('[aria-label="New page"]') as HTMLButtonElement).click());
        expect(onNew).toHaveBeenCalledOnce();

        act(() => (container.querySelector('[aria-label="Collapse Interfaces"]') as HTMLButtonElement).click());
        expect(container.querySelector('aside')).toBeNull();
        expect(container.querySelector('[aria-label="Expand Interfaces"]')).not.toBeNull();
        expect(menuPutAway).toBe(true);

        act(() => (container.querySelector('[aria-label="Expand Interfaces"]') as HTMLButtonElement).click());
        expect(container.querySelector('p')?.textContent).toBe('rows');
        act(() => root.unmount()); container.remove();
    });
});
