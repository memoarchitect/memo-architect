import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** Keep the two layout preferences independent of navigation and the shared panel width. */
export type BrowserPage = 'books' | 'systems';
export const useBrowserMode = create(persist(() => ({
    books: false,
    systems: false,
}), {
    name: 'memo.browserMode',
    storage: createJSONStorage(() => ({
        getItem: key => window.localStorage?.getItem(key) ?? null,
        setItem: (key, value) => window.localStorage?.setItem(key, value),
        removeItem: key => window.localStorage?.removeItem(key),
    })),
}));
