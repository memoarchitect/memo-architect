// How a page shows a list of things: as tiles, as a table, or as the explorer's tree. Every page opens in its first view
// when the app is loaded; a choice made on it holds, coming back to it included, until the next load.

import { useState } from 'react';

export type TileView = 'tiles' | 'table' | 'explorer';

const chosen = new Map<string, string>();

/** Every page as when the app is loaded. */
export const forgetTileViews = () => chosen.clear();

/** `page` names whose choice it is; `views` are those the page has; `first` is shown until one is chosen. */
export function useTileView<T extends string = TileView>(page: string, views: readonly T[] = ['tiles', 'table', 'explorer'] as unknown as T[], first: T = views[0]) {
    const [view, setView] = useState<string | undefined>(() => chosen.get(page));
    const choose = (next: T) => { setView(next); chosen.set(page, next); };
    return [views.find(item => item === view) ?? first, choose] as const;
}
