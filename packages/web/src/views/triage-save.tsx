// Saving what triage writes: one checked edit, and the row of a form that says where it goes.

import { useState } from 'react';
import type { MemoElement, TriageWriteContext } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { awaitSavedElement } from '../store/await-element';
import { sendElementCreate } from '../store/ws-client';
import { COLOR, FONT } from '../styles/tokens';

export const NOTE = { color: COLOR.muted, fontSize: FONT.sm, margin: '0 0 8px' };

export function useWritable() {
    const connected = useModelStore(s => s.connected), pinned = useModelStore(s => s.pinned);
    return connected && !pinned;
}

/** Save one triage write and wait for it to be in the model. Throws what the server said when it is refused. */
async function saveTriage(home: MemoElement, context: Record<string, unknown>): Promise<void> {
    const result = await sendElementCreate({ id: '', file: home.file, triageContext: { ...context, homeId: home.id } as TriageWriteContext });
    if (!result.success || !result.elementId) throw new Error(result.error ?? 'The change could not be saved.');
    await awaitSavedElement(result.elementId);
}

export function useSave(onSaved: () => void) {
    const [busy, setBusy] = useState(false), [error, setError] = useState('');
    const save = async (home: MemoElement, context: Record<string, unknown>) => {
        setBusy(true); setError('');
        try { await saveTriage(home, context); onSaved(); } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); } finally { setBusy(false); }
    };
    return { busy, error, save };
}

const NO_HOME = 'No file of this project can take the change. Choose a system whose files the project can write to.';

export function SaveRow({ label, home, busy, error, ready }: { label: string; home?: MemoElement; busy: boolean; error: string; ready: boolean }) {
    return (
        <>
            <p style={{ ...NOTE, overflowWrap: 'anywhere' }}>{home ? `Saved in ${home.file}.` : NO_HOME}</p>
            <div><button className="pathway-button pathway-button--primary" disabled={busy || !home || !ready}>{busy ? 'Saving…' : label}</button></div>
            {error && <p role="alert">{error}</p>}
        </>
    );
}
