// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { UnifiedCanvas } from '../App';
import { useModelStore } from '../store/model-store';

let finishLoading: () => void;
const pending = new Promise<void>(resolve => { finishLoading = resolve; });
vi.mock('../views/Dashboard', async () => {
    await pending;
    return { Dashboard: () => <main>Home ready</main> };
});
vi.mock('../views/SymmetricExplorePage', () => ({
    SymmetricExplorePage: () => <button onClick={() => useModelStore.getState().setActiveView({ type: 'dashboard' })}>Home</button>,
}));

it('shows the loading fallback when Home is opened synchronously from Explorer before its module loads', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const host = document.createElement('div');
    const root = createRoot(host);
    const original = useModelStore.getState();
    try {
        useModelStore.setState({ activeView: { type: 'explore' } });
        act(() => root.render(<MemoryRouter><UnifiedCanvas /></MemoryRouter>));
        act(() => host.querySelector('button')!.click());
        expect(host.textContent).toContain('Loading view...');
        await act(async () => {
            finishLoading();
            await vi.dynamicImportSettled();
        });
        expect(host.textContent).toBe('Home ready');
    } finally {
        finishLoading();
        act(() => root.unmount());
        useModelStore.setState(original, true);
        vi.unstubAllGlobals();
    }
});
