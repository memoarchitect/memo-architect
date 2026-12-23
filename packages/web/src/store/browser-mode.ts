import { create } from 'zustand';
import { useModelStore } from './model-store';

/** Whether the panel beside Books holds the View Explorer, chosen in the menu, rather than the tree of books. */
export const useBrowserMode = create<{ books: boolean }>(() => ({ books: false }));

/** Unfold the left explorer, for a person who asked for it; it is folded when the app opens. */
export const openExplorer = () => useModelStore.setState({ sidebarCollapsed: false });
