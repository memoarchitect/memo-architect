import { create } from 'zustand';
import { useModelStore } from './model-store';

/** Keep the two layout preferences independent of navigation and the shared panel width. */
export type BrowserPage = 'books' | 'systems';

const STORAGE_KEY = 'memo.browserMode';

function readInitial(): { books: boolean; systems: boolean } {
    try {
        const raw = typeof window !== 'undefined' ? window.localStorage?.getItem(STORAGE_KEY) : null;
        if (!raw) return { books: false, systems: false };
        const parsed = JSON.parse(raw);
        const state = parsed?.state ?? parsed;
        return { books: !!state?.books, systems: !!state?.systems };
    } catch {
        return { books: false, systems: false };
    }
}

export const useBrowserMode = create<{ books: boolean; systems: boolean }>(readInitial);

useBrowserMode.subscribe(state => {
    try {
        if (typeof window !== 'undefined') {
            window.localStorage?.setItem(STORAGE_KEY, JSON.stringify({ state }));
        }
    } catch {
        // Ignore storage write errors in restricted contexts.
    }
});

/** Unfold the left explorer, for a person who asked for it; it is folded when the app opens. */
export const openExplorer = () => useModelStore.setState({ sidebarCollapsed: false });

/** A page's button for its explorer: shows it, unfolded, or takes it away when it can be read already. */
export function toggleBrowser(page: BrowserPage) {
    const shown = useBrowserMode.getState()[page] && !useModelStore.getState().sidebarCollapsed;
    if (!shown) openExplorer();
    useBrowserMode.setState({ [page]: !shown });
}
