// How a page shows a list of things: as tiles, as a table, or as the explorer's tree. A page opens in its first view when
// the app is loaded, and a choice made on it holds until the next load. A page can ask to keep the choice in this browser.

import { useState } from 'react';

export type TileView = 'tiles' | 'table' | 'explorer';

const KEY = 'memo.tileView';
const read = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { return {}; } };
const chosen = new Map<string, string>();

/** Every page as when the app is loaded. */
export const forgetTileViews = () => chosen.clear();

/** `page` names whose choice it is; `views` are those the page has; `first` is shown until one is chosen; `kept` keeps
 * the choice in this browser. */
export function useTileView<T extends string = TileView>(page: string, views: readonly T[] = ['tiles', 'table', 'explorer'] as unknown as T[], first: T = views[0], kept = false) {
    const [view, setView] = useState<string | undefined>(() => chosen.get(page) ?? (kept ? read()[page] : undefined));
    const choose = (next: T) => {
        setView(next);
        chosen.set(page, next);
        if (kept) try { localStorage.setItem(KEY, JSON.stringify({ ...read(), [page]: next })); } catch { /* No storage: held until the next load. */ }
    };
    return [views.find(item => item === view) ?? first, choose] as const;
}
