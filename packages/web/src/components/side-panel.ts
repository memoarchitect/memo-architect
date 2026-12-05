// ─── A side panel beside the page ────────────────────────────────────────────
//
// A page that stands a panel at its left (the Guided Pathways scope selector, a
// layer's guidance, the UI screens list, Settings' sections) calls
// `useSidePanel()` while the panel is shown. The sidebar reads
// `useSidePanelOpen()`: while any panel is up, the menu is put away to its strip
// of icons and opens over the page from ☰, so it never pushes a panel along
// (docs/design/ui-guidelines.md).
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useSyncExternalStore } from 'react';

let open = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(listener => listener());
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

/** Say a panel stands beside the page while `shown` holds. */
export function useSidePanel(shown = true): void {
    useEffect(() => {
        if (!shown) return;
        open += 1; emit();
        return () => { open -= 1; emit(); };
    }, [shown]);
}

/** True while any page has a side panel up. */
export function useSidePanelOpen(): boolean {
    return useSyncExternalStore(subscribe, () => open > 0, () => false);
}
