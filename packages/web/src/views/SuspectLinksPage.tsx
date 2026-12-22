// ─── Suspect links (Assurance) ───────────────────────────────────────────────
//
// What a re-import left for review: links a person wrote to an imported record
// that has since moved to another revision, or gone from its source. A moved
// record's links are cleared by review, which rewrites the revision they were made
// against; a withdrawn record has no revision to review against, so its links are
// removed. Nothing is stored about the review: the link is no longer suspect
// because it no longer disagrees with the record.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState } from 'react';
import { useModelStore } from '../store/model-store';
import { requestRelationshipDelete, requestSuspectReview } from '../store/ws-client';
import { suspectRows, type SuspectRow } from '../lib/suspect-queue';
import { PageEmpty, PageFrame } from '../components/ui/PageFrame';
import './functional-map.css';

const REASON_LABEL: Record<SuspectRow['reason'], string> = {
    'revision-moved': 'Revision moved',
    'source-withdrawn': 'Left the source',
};

export function SuspectLinksPage() {
    const model = useModelStore(s => s.model);
    const workspace = useModelStore(s => s.workspace);
    const connected = useModelStore(s => s.connected);
    const rows = useMemo(() => (model ? suspectRows(model, workspace) : []), [model, workspace]);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

    const review = async (targets: SuspectRow[]) => {
        setBusy(true);
        setMessage(null);
        try {
            const result = await requestSuspectReview(targets.map(t => ({ relationshipId: t.relationshipId, elementId: t.elementId })));
            setMessage(result.success
                ? { ok: true, text: `${result.reviewed.length} link(s) reviewed.` }
                : { ok: false, text: result.error ?? 'The review could not be written.' });
        } catch (error) {
            setMessage({ ok: false, text: error instanceof Error ? error.message : String(error) });
        } finally {
            setBusy(false);
        }
    };

    const remove = async (row: SuspectRow) => {
        setBusy(true);
        setMessage(null);
        try {
            const result = await requestRelationshipDelete({ relationshipId: row.relationshipId });
            setMessage(result.success
                ? { ok: true, text: 'Link removed.' }
                : { ok: false, text: result.error ?? 'The link could not be removed.' });
        } catch (error) {
            setMessage({ ok: false, text: error instanceof Error ? error.message : String(error) });
        } finally {
            setBusy(false);
        }
    };

    const moved = rows.filter(row => row.reason === 'revision-moved');
    const enabled = !busy && connected;

    return (
        <PageFrame title="Suspect links" tone={3}
            about="Links you wrote to an imported record that has since moved to another revision or left its source. Review a link once you have checked it against the new revision; remove a link to a record that left."
            tools={rows.length > 0 ? <>
                <span className="pf-note" data-testid="suspect-count">{rows.length} suspect</span>
                {moved.length > 0 && <button type="button" className="ui-pill" disabled={!enabled} onClick={() => review(moved)}>Mark {moved.length} moved link(s) reviewed</button>}
                {message && <span className={message.ok ? 'pf-note' : 'pf-note pf-note--bad'}>{message.text}</span>}
            </> : message ? <span className="pf-note">{message.text}</span> : undefined}>
            <div data-testid="suspect-links">
                {rows.length === 0
                    ? <PageEmpty title={`No suspect links${workspace ? ' in this workspace' : ''}`}
                        text="A link becomes suspect when a re-import moves the record it points to. Nothing needs review now." />
                    : <div className="fm-table"><table>
                        <thead><tr>{['Imported record', 'Link', 'Linked to', 'Made against', 'Now', ''].map(heading => <th key={heading}>{heading}</th>)}</tr></thead>
                        <tbody>
                            {rows.map(row => (
                                <tr key={`${row.relationshipId}|${row.elementId}`} data-testid="suspect-row">
                                    <td><strong>{row.elementLabel}</strong><small>{row.sourceSystem} · {row.sourceIdentifier}</small></td>
                                    <td>{row.relationshipType}<small>{REASON_LABEL[row.reason]}</small></td>
                                    <td>{row.otherLabel}</td>
                                    <td>{row.baseline}</td>
                                    <td>{row.reason === 'source-withdrawn' ? 'withdrawn' : row.current}</td>
                                    <td>{row.reason === 'source-withdrawn'
                                        ? <button type="button" className="ui-pill" disabled={!enabled} onClick={() => remove(row)}>Remove link</button>
                                        : <button type="button" className="ui-pill" disabled={!enabled} onClick={() => review([row])}>Mark reviewed</button>}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table></div>}
            </div>
        </PageFrame>
    );
}
