// How an explorer shows a name too long for its row: clipped with "…" (the default), wrapped onto more lines, or the
// panel widened to fit the longest (up to the panel's widest). One setting for the panel, so every explorer it holds
// (the Model Explorer, Use Cases, Viewpoints, Documents) follows it; kept in this browser. explorer-text.css does
// the drawing, over the rows' own `truncate` and ellipsis styles.

import { useEffect, useState } from 'react';
import { ToolButton } from './ui/Controls';
import './explorer-text.css';

export type ExplorerTextMode = 'clip' | 'wrap' | 'fit';

const KEY = 'memo:explorer-text';
const MODES: readonly ExplorerTextMode[] = ['clip', 'wrap', 'fit'];
const SAID: Record<ExplorerTextMode, string> = { clip: 'Long names are clipped', wrap: 'Long names wrap', fit: 'The panel widens to fit long names' };
const NEXT: Record<ExplorerTextMode, string> = { clip: 'wrap them', wrap: 'widen the panel to fit them', fit: 'clip them' };

function read(): ExplorerTextMode {
    try { const saved = localStorage.getItem(KEY); return MODES.includes(saved as ExplorerTextMode) ? saved as ExplorerTextMode : 'clip'; } catch { return 'clip'; }
}

export function useExplorerTextMode(): [ExplorerTextMode, () => void] {
    const [mode, setMode] = useState<ExplorerTextMode>(read);
    useEffect(() => { try { localStorage.setItem(KEY, mode); } catch { /* unavailable storage */ } }, [mode]);
    const next = () => setMode(current => MODES[(MODES.indexOf(current) + 1) % MODES.length]);
    return [mode, next];
}

/** The class the panel takes for the mode. */
export const explorerTextClass = (mode: ExplorerTextMode) => `ex-text--${mode}`;

const ICONS: Record<ExplorerTextMode, string> = {
    clip: 'M2 5h12M2 8.5h7M11 8.5h.01M12.8 8.5h.01M2 12h12',
    wrap: 'M2 4h12M2 8h10a2 2 0 0 1 0 4H9m1.5-1.5L9 12l1.5 1.5M2 12h4',
    fit: 'M2 8h12M4.5 5.5 2 8l2.5 2.5M11.5 5.5 14 8l-2.5 2.5',
};

export function ExplorerTextModeButton({ mode, onNext }: { mode: ExplorerTextMode; onNext: () => void }) {
    return (
        <ToolButton label={`${SAID[mode]}. Click to ${NEXT[mode]}.`} onClick={onNext} pressed={mode !== 'clip'} dataState={mode}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d={ICONS[mode]} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
        </ToolButton>
    );
}
