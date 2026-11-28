// ─── The element page's SysML tab ────────────────────────────────────────────
//
// The element's declaration as its file states it, with the lines it spans.
// "Edit here" replaces exactly that declaration: the change is previewed ("Your
// change", the compiler's verdict) and saved only when the compiler accepts it.
// "Open in editor" opens the file. A library or other dependency declaration is
// shown read-only, with its source.
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useRef, useState } from 'react';
import type { ElementSourceResultMessage, MemoElement } from '@memoarchitect/tools/browser';
import { requestElementSource, saveElementSource, sendOpenFile } from '../store/ws-client';
import { WritePreviewBlock } from '../components/WritePreviewBlock';
import type { PreviewAnswer } from '../lib/write-preview';
import { COLOR, FONT } from '../styles/tokens';

type Source = ElementSourceResultMessage['payload'];

const PREVIEW_DELAY_MS = 500;
const button = { padding: '5px 12px', borderRadius: 8, border: `1px solid ${COLOR.border}`, background: COLOR.surface, color: COLOR.primary, fontSize: FONT.sm, cursor: 'pointer' } as const;
const mono = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 12.5 } as const;

export function ElementSource({ element, revision }: {
    element: MemoElement;
    /** The model's revision of the element's file: the source is read again when it changes. */
    revision?: string;
}) {
    const [source, setSource] = useState<Source>();
    const [draft, setDraft] = useState<string>();
    const [answer, setAnswer] = useState<PreviewAnswer>();
    const [checking, setChecking] = useState(false);
    const [saving, setSaving] = useState(false);
    const generation = useRef(0);

    useEffect(() => {
        let live = true;
        setSource(undefined);
        requestElementSource(element.id).then(result => { if (live) setSource(result); },
            error => { if (live) setSource({ requestId: '', id: element.id, operation: 'load', success: false, error: String(error?.message ?? error) }); });
        return () => { live = false; };
    }, [element.id, revision]);

    useEffect(() => {
        if (draft === undefined || !source?.success || saving || draft === source.text) { setAnswer(undefined); setChecking(false); return; }
        const mine = ++generation.current;
        setChecking(true);
        const timer = setTimeout(() => {
            void saveElementSource({ id: element.id, text: draft, revision: source.revision!, preview: true }).then(result => {
                if (generation.current !== mine) return;
                setAnswer({ success: result.success, error: result.error, preview: result.preview });
                setChecking(false);
            }, error => { if (generation.current === mine) { setAnswer({ success: false, error: String(error?.message ?? error) }); setChecking(false); } });
        }, PREVIEW_DELAY_MS);
        return () => clearTimeout(timer);
    }, [draft, source, saving, element.id]);

    const save = async () => {
        if (draft === undefined || !source?.revision) return;
        setSaving(true);
        try {
            const result = await saveElementSource({ id: element.id, text: draft, revision: source.revision });
            if (result.success) { setDraft(undefined); setAnswer(undefined); }
            else setAnswer({ success: false, error: result.error });
        } finally { setSaving(false); }
    };

    if (!source) return <p role="status" style={{ color: COLOR.muted, fontSize: FONT.sm, margin: 0 }}>Reading the source…</p>;
    if (!source.success) return <p role="alert" style={{ color: '#B42318', fontSize: FONT.sm, margin: 0 }}>{source.error}</p>;
    const lines = (source.text ?? '').split('\n');
    return <div aria-label="SysML">
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
            <code style={{ ...mono, color: COLOR.secondary }}>{source.file}{source.wholeFile ? '' : ` · lines ${source.startLine}–${source.endLine}`}</code>
            {!source.writable && <span style={{ fontSize: FONT.xs, color: COLOR.muted }}>Read-only: declared in a library or another dependency{source.wholeFile ? '; its whole file is shown' : ''}. Its links are yours.</span>}
            <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
                {source.writable && draft === undefined && <button type="button" style={button} onClick={() => setDraft(source.text)}>Edit here</button>}
                {source.writable && <button type="button" style={button} onClick={() => sendOpenFile(source.file!)}>Open in editor</button>}
            </span>
        </div>
        {draft === undefined
            ? <pre aria-label="Declaration" style={{ ...mono, margin: 0, padding: 10, background: COLOR.surfaceAlt, borderRadius: 8, overflowX: 'auto' }}>
                {lines.map((line, index) => <div key={index}><span style={{ color: COLOR.faint, userSelect: 'none', display: 'inline-block', width: 40 }}>{(source.startLine ?? 1) + index}</span>{line}</div>)}
            </pre>
            : <textarea aria-label="Edit the declaration" value={draft} disabled={saving} onChange={event => setDraft(event.target.value)} spellCheck={false}
                style={{ ...mono, width: '100%', minHeight: Math.max(120, lines.length * 20 + 24), padding: 10, border: `1px solid ${COLOR.border}`, borderRadius: 8 }} />}
        {draft !== undefined && <WritePreviewBlock answer={draft === source.text ? undefined : answer} checking={checking}>
            <button type="button" style={{ ...button, background: COLOR.primary, color: '#fff', border: 0 }} disabled={saving || checking || draft === source.text || !(answer?.success && answer.preview?.accepted)} onClick={() => void save()}>{saving ? 'Saving…' : 'Save'}</button>
            <button type="button" style={button} disabled={saving} onClick={() => { setDraft(undefined); setAnswer(undefined); }}>Cancel</button>
        </WritePreviewBlock>}
    </div>;
}
