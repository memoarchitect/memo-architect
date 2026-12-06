// How an explorer shows a name too long for its row: clipped with "…" (the default), wrapped onto more lines, or the
// panel widened to fit the longest (up to the panel's widest). ONE setting for the whole app, held here and kept in
// this browser: every explorer frame (ExplorerShell) and every explorer row (ExplorerTreeRow) reads it, so a tree
// follows it wherever it is drawn, and choosing it in one place changes it everywhere at once. explorer-text.css
// does the drawing, over the rows' own `truncate` and ellipsis styles.

import { useSyncExternalStore } from 'react';
import { MenuButton } from './ui/MenuButton';
import './explorer-text.css';

export type ExplorerTextMode = 'clip' | 'wrap' | 'fit';

const KEY = 'memo:explorer-text';
function read(): ExplorerTextMode {
    try { const saved = localStorage.getItem(KEY); return (['clip', 'wrap', 'fit'] as const).includes(saved as ExplorerTextMode) ? saved as ExplorerTextMode : 'clip'; } catch { return 'clip'; }
}

let current: ExplorerTextMode | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const snapshot = (): ExplorerTextMode => (current ??= read());

function setExplorerTextMode(mode: ExplorerTextMode): void {
    current = mode;
    try { localStorage.setItem(KEY, mode); } catch { /* unavailable storage */ }
    listeners.forEach(listener => listener());
}

/** The app's one Long names setting, and the way to change it. */
export function useExplorerTextMode(): [ExplorerTextMode, (mode: ExplorerTextMode) => void] {
    return [useSyncExternalStore(subscribe, snapshot, snapshot), setExplorerTextMode];
}

/** The class the panel takes for the mode. */
export const explorerTextClass = (mode: ExplorerTextMode) => `ex-text--${mode}`;

const glyph = (path: string) => (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d={path} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
);

const OPTIONS = [
    { value: 'clip' as const, label: 'Cut off with …', icon: glyph('M2 8h7M11.5 8h.01M14 8h.01') },
    { value: 'wrap' as const, label: 'Wrap onto more lines', icon: glyph('M2 4h12M2 8h10a2 2 0 0 1 0 4H9m1.5-1.5L9 12l1.5 1.5M2 12h4') },
    { value: 'fit' as const, label: 'Widen the panel to fit', icon: glyph('M2 8h12M4.5 5.5 2 8l2.5 2.5M11.5 5.5 14 8l-2.5 2.5') },
];

/** "Aa" with a line under it: this button is about how text shows. */
const TEXT_ICON = (
    <svg width="18" height="16" viewBox="0 0 18 16" fill="none" aria-hidden="true">
        <path d="M2 11 5 3l3 8M3.1 8.2h3.8M13.5 11V7.2M13.5 7.6a2 2 0 1 0 0 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M2 14h14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
);

export function ExplorerTextModeButton({ mode, onChange }: { mode: ExplorerTextMode; onChange: (mode: ExplorerTextMode) => void }) {
    return <MenuButton label="Long names" icon={TEXT_ICON} options={OPTIONS} value={mode} onChange={onChange} />;
}
