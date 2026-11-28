// ─── "Your change": the SysML an edit would write ────────────────────────────
//
// Shown before anything is saved: each file's diff, and whether the selected
// compiler accepted it. A change it refuses is not offered for saving; the
// compiler's reason is shown instead.
// ─────────────────────────────────────────────────────────────────────────────

import type { ReactNode } from 'react';
import type { PreviewAnswer } from '../lib/write-preview';
import { COLOR, FONT } from '../styles/tokens';

export function WritePreviewBlock({ title = 'Your change', answer, checking, children }: {
    title?: string;
    /** The preview's answer; absent while there is nothing to preview yet. */
    answer?: PreviewAnswer;
    checking?: boolean;
    /** The actions (Save, Discard) shown under it. */
    children?: ReactNode;
}) {
    const accepted = answer?.success === true && answer.preview?.accepted === true;
    return <section aria-label={title} style={{ border: `1px solid ${COLOR.border}`, borderRadius: 10, padding: 12, background: COLOR.surface, marginTop: 12 }}>
        <div style={{ fontSize: FONT.sm, fontWeight: 600, color: COLOR.primary, marginBottom: 6 }}>{title}</div>
        {checking && <p role="status" style={{ margin: 0, color: COLOR.muted, fontSize: FONT.xs }}>Checking with the compiler…</p>}
        {!checking && answer?.preview?.files.map(file => <div key={file.file} style={{ marginBottom: 8 }}>
            <div style={{ fontSize: FONT.xs, color: COLOR.muted, fontFamily: 'ui-monospace, Menlo, monospace' }}>{file.file}</div>
            <pre aria-label={`Diff of ${file.file}`} style={{ margin: '4px 0 0', padding: 8, background: COLOR.surfaceAlt, borderRadius: 6, overflowX: 'auto', fontSize: 12 }}>
                {file.diff.split('\n').filter(line => !line.startsWith('---') && !line.startsWith('+++')).map((line, index) =>
                    <div key={index} style={{ color: line.startsWith('+') ? '#116329' : line.startsWith('-') ? '#B42318' : line.startsWith('@@') ? COLOR.faint : COLOR.secondary,
                        background: line.startsWith('+') ? 'rgba(17,99,41,0.08)' : line.startsWith('-') ? 'rgba(180,35,24,0.08)' : 'transparent' }}>{line || ' '}</div>)}
            </pre>
        </div>)}
        {!checking && answer && (accepted
            ? <p role="status" style={{ margin: '4px 0', color: '#116329', fontSize: FONT.xs, fontWeight: 600 }}>✓ Valid SysML v2, checked by the selected compiler</p>
            : <p role="alert" style={{ margin: '4px 0', color: '#B42318', fontSize: FONT.xs }}>Not accepted: {answer.error ?? 'the compiler refused the change.'}</p>)}
        {children && <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>{children}</div>}
    </section>;
}
