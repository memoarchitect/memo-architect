// How a page shows a list of things: as tiles, as a table, or as the explorer's tree. The choice is kept for each page.

import { useState } from 'react';

export type TileView = 'tiles' | 'table' | 'explorer';

const KEY = 'memo.tileView';
const read = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { return {}; } };

/** `page` names whose choice it is; `views` are those the page has, the first shown until one is chosen. */
export function useTileView<T extends string = TileView>(page: string, views: readonly T[] = ['tiles', 'table', 'explorer'] as unknown as T[]) {
    const [view, setView] = useState<string | undefined>(() => read()[page]);
    const choose = (next: T) => {
        setView(next);
        try { localStorage.setItem(KEY, JSON.stringify({ ...read(), [page]: next })); } catch { /* No storage: kept while the page is open. */ }
    };
    return [views.find(item => item === view) ?? views[0], choose] as const;
}
