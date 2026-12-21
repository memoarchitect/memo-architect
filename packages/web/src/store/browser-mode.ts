import { create } from 'zustand';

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
