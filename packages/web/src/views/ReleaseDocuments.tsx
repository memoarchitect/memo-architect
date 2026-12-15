// ─── The documents of one release ────────────────────────────────────────────
//
// The design history of a release is a list of documents, as a bill of materials is a list of parts. Each is held
// elsewhere and recorded here by revision and link, built by MEMO from the model, or missing. A document can be
// added to the list before anyone has written it.
// ─────────────────────────────────────────────────────────────────────────────

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { DhfRepoTemplateInfo, DocumentAddRequest } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { readReleaseDhf, requestDocumentAdd, requestReleaseDhf, sendDhfTemplatesList } from '../store/ws-client';
import {
    designHistoryFile, documentName, otherDefinitions, projectTemplateId, releaseDocuments, type DocumentRow, type DocumentState, type ReleaseDhf,
} from '../lib/design-history-view';
import { attributeLabel } from '../lib/ontology-labels';
import type { ReleaseRecordRow } from '../lib/releases-view';
import { listBuiltInTemplates } from '../dhf/built-in-templates';
import { requestFromServer } from '../dhf/request-from-server';
import { escapeHtml, renderMarkdownBody } from '../dhf/document-renderer';
import './design-history.css';

const STATE: Record<DocumentState, string> = { recorded: 'Recorded', built: 'Built by MEMO', buildable: 'Not built yet', missing: 'Missing' };
const message = (error: unknown) => error instanceof Error ? error.message : String(error);

/** `editable` for a release in preparation: documents are added, recorded and built. A released one is only read. */
export function ReleaseDocuments({ record, editable }: { record: ReleaseRecordRow; editable: boolean }) {
    const model = useModelStore(s => s.model)!;
    const pinned = useModelStore(s => s.pinned);
    const connected = useModelStore(s => s.connected);
    const [dhf, setDhf] = useState<ReleaseDhf | undefined>();
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState<string | null>(null);
    const [open, setOpen] = useState<{ title: string; content?: string } | null>(null);
    /** The form: closed, for a document to add, or for the revision of one on the list. */
    const [adding, setAdding] = useState<DocumentRow | 'document' | null>(null);
    /** Written, and the model not rebuilt with it yet. */
    const [written, setWritten] = useState(false);
    useEffect(() => setWritten(false), [model]);
    const live = !pinned && connected;
    const canWrite = live && editable;

    useEffect(() => {
        let current = true;
        setDhf(undefined); setOpen(null); setAdding(null); setProblem(null);
        // A draft built while the release was in preparation is not the document of the released version.
        if (live) readReleaseDhf(record.id).then(r => { if (current) setDhf(!editable && r.dhf?.draft ? undefined : r.dhf); }, () => undefined);
        return () => { current = false; };
    }, [record.id, live, editable]);

    const { rows, others } = useMemo(() => releaseDocuments(model, record.item?.id, record.id, dhf), [model, record, dhf]);
    const count = (state: DocumentState) => rows.filter(r => r.state === state).length;

    const build = async () => {
        setBusy(true); setProblem(null);
        try {
            const result = await requestReleaseDhf(record.id);
            if (result.success) setDhf(result.dhf);
            else setProblem(result.error ?? 'The documents could not be built.');
        } catch (error) { setProblem(message(error)); } finally { setBusy(false); }
    };
    const read = useCallback(async (id: string, title: string) => {
        setOpen({ title });
        try {
            const result = await readReleaseDhf(record.id, id);
            if (result.success) setOpen({ title, content: result.content ?? '' });
            else { setOpen(null); setProblem(result.error ?? 'The document could not be read.'); }
        } catch (error) { setOpen(null); setProblem(message(error)); }
    }, [record.id]);

    return (
        <div data-testid="release-documents">
            <div className="dh-bar">
                <span className="dh-muted" data-testid="document-counts">
                    {rows.length === 0 ? 'No document is on the list of this system yet.'
                        : [`${rows.length} document${rows.length === 1 ? '' : 's'}`, ...(['recorded', 'built', 'buildable', 'missing'] as const)
                            .filter(s => count(s) > 0).map(s => `${count(s)} ${STATE[s].toLowerCase().replace('memo', 'MEMO')}`)].join(' · ')}
                </span>
                {canWrite && <button type="button" className="dh-button" data-testid="add-document" disabled={!record.item} onClick={() => setAdding(a => a ? null : 'document')}>{adding ? 'Close' : 'Add a document'}</button>}
                {(canWrite || (live && count('buildable') > 0)) && <button type="button" className="dh-button" data-testid="build-documents" disabled={busy} onClick={build}>{busy ? 'Building…' : dhf ? 'Build again' : 'Build documents'}</button>}
            </div>
            {dhf && <p className="dh-muted" data-testid="built-from">Built {new Date(dhf.generated).toLocaleString()} from {dhf.draft ? 'the working model, as a draft: this release names no commit yet' : `commit ${dhf.commit.slice(0, 7)}`}.</p>}
            {dhf && dhf.notes.length > (dhf.draft ? 1 : 0) && <ul className="dh-notes" data-testid="documents-notes">{(dhf.draft ? dhf.notes.slice(1) : dhf.notes).map(note => <li key={note}>{note}</li>)}</ul>}
            {problem && <p className="dh-problem" data-testid="documents-problem">{problem}</p>}
            {dhf && dhf.failed.length > 0 && <ul className="dh-problem" data-testid="documents-failed">{dhf.failed.map(f => <li key={f.id}>{f.id} was not built: {f.reason}</li>)}</ul>}
            {adding && record.item && <AddDocument key={adding === 'document' ? '' : adding.id} record={record} systemId={record.item.id} rows={rows} entry={adding === 'document' ? undefined : adding} onDone={() => { setAdding(null); setWritten(true); }} />}
            {written && <p className="dh-muted" role="status">Written. The list shows it when the model has been rebuilt.</p>}
            {rows.length > 0 && (
                <table className="dh-table" data-testid="document-list">
                    <thead><tr>{['Number', 'Document', 'Kind', 'Revision', 'Status', 'State', ''].map(h => <th key={h}>{h}</th>)}</tr></thead>
                    <tbody>
                        {rows.map(row => {
                            const revision = row.revisions[0];
                            return (
                                <tr key={row.id} data-testid="document-row" data-state={row.state}>
                                    <td>{row.number ?? '—'}</td>
                                    <td>{row.title}{!row.listed && <span className="dh-muted"> (not on the system’s list)</span>}</td>
                                    <td>{row.kind ? attributeLabel(row.kind) : '—'}</td>
                                    <td>{row.revisions.map(r => r.revision).join(', ') || '—'}</td>
                                    <td>{revision?.status ? attributeLabel(revision.status) : '—'}</td>
                                    <td><span className={`dh-state dh-state--${row.state}`}>{STATE[row.state]}</span></td>
                                    <td className="dh-actions">
                                        {revision?.uri && /^https?:\/\//i.test(revision.uri) && <a className="dh-button" href={revision.uri} target="_blank" rel="noreferrer">Open</a>}
                                        {row.builtId && <button type="button" className="dh-button" data-testid={`read-${row.name}`} onClick={() => read(row.builtId!, row.title)}>Read</button>}
                                        {canWrite && row.revisions.length === 0 && <button type="button" className="dh-button" data-testid={`record-${row.name}`} onClick={() => setAdding(row)}>Record revision</button>}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            )}
            {others.length > 0 && (
                <>
                    <h4 className="dh-heading">{rows.length > 0 ? 'Also built for this release' : 'Built from the project’s document settings'}</h4>
                    <ul className="dh-others">{others.map(d => <li key={d.id}><button type="button" className="dh-link" onClick={() => read(d.id, d.title)}>{d.title}</button></li>)}</ul>
                </>
            )}
            {open && <Reader title={open.title} content={open.content} onClose={() => setOpen(null)} />}
        </div>
    );
}

/** One document MEMO built. Raw HTML lines are shown as text: what a model says is not trusted markup. */
function Reader({ title, content, onClose }: { title: string; content?: string; onClose: () => void }) {
    const html = useMemo(() => content === undefined ? '' : renderMarkdownBody(content.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/)
        .map(line => line.trim().startsWith('<') ? escapeHtml(line) : line).join('\n')), [content]);
    return (
        <section className="dh-reader" data-testid="document-reader" aria-label={title}>
            <div className="dh-bar"><strong>{title}</strong><button type="button" className="dh-button" onClick={onClose}>Close</button></div>
            {content === undefined ? <p className="dh-muted">Reading…</p> : <div className="dh-document" dangerouslySetInnerHTML={{ __html: html }} />}
        </section>
    );
}

const NEW = '';

function AddDocument({ record, systemId, rows, entry, onDone }: {
    record: ReleaseRecordRow; systemId: string; rows: DocumentRow[]; /** A document on the list: only its revision is asked for. */ entry?: DocumentRow; onDone: () => void;
}) {
    const model = useModelStore(s => s.model)!;
    const written = useModelStore(s => s.dhfDocuments);
    const choices = useMemo(() => otherDefinitions(model, rows), [model, rows]);
    const templates = useMemo(() => listBuiltInTemplates(), []);
    const [projectTemplates, setProjectTemplates] = useState<DhfRepoTemplateInfo[]>([]);
    useEffect(() => {
        let current = true;
        requestFromServer<DhfRepoTemplateInfo[]>(id => sendDhfTemplatesList(id)).then(list => { if (current) setProjectTemplates(list); }, () => undefined);
        return () => { current = false; };
    }, []);
    const literals = (name: string) => model.enumerations?.find(e => e.name === name)?.literals ?? [];
    const [existing, setExisting] = useState(NEW);
    const [form, setForm] = useState({ title: '', number: '', kind: '', templateId: '', revision: '', status: 'released', uri: '' });
    const [problem, setProblem] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const isNew = !entry && existing === NEW;
    const file = designHistoryFile(model, record.id, systemId);
    const set = (key: keyof typeof form) => (event: { target: { value: string } }) => setForm(f => ({ ...f, [key]: event.target.value }));
    const revised = form.revision.trim() !== '';

    const submit = async () => {
        setBusy(true); setProblem(null);
        const request: DocumentAddRequest = {
            systemId, file,
            document: entry ? { existing: entry.id, listed: entry.listed } : !isNew ? { existing } : {
                name: documentName(model, form.title), title: form.title.trim(), number: form.number.trim() || undefined,
                kind: form.kind || undefined, templateId: form.templateId || undefined,
            },
            ...(revised ? { revision: { releaseId: record.id, revision: form.revision.trim(), status: form.status || undefined, uri: form.uri.trim() || undefined } } : {}),
        };
        try {
            const result = await requestDocumentAdd(request);
            if (result.success) onDone();
            else setProblem(result.error ?? 'The document could not be written.');
        } catch (error) { setProblem(message(error)); } finally { setBusy(false); }
    };
    const incomplete = isNew ? !form.title.trim() : !!entry && !revised;
    return (
        <form className="dh-form" data-testid="add-document-form" onSubmit={event => { event.preventDefault(); void submit(); }}>
            <strong>{entry ? `Record a revision of ${entry.title}` : `Add a document to the design history of ${record.item?.name}`}</strong>
            {!entry && choices.length > 0 && (
                <label><span>Document</span><select data-testid="document-existing" value={existing} onChange={e => setExisting(e.target.value)}>
                    <option value={NEW}>A new document</option>{choices.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
            )}
            {isNew && <>
                <label><span>Title</span><input data-testid="document-title" value={form.title} onChange={set('title')} placeholder="Risk management plan" /></label>
                <label><span>Number</span><input data-testid="document-number" value={form.number} onChange={set('number')} placeholder="The number it is controlled under" /></label>
                <label><span>Kind</span><select value={form.kind} onChange={set('kind')}><option value="">Not stated</option>{literals('ArtifactKind').map(k => <option key={k} value={k}>{attributeLabel(k)}</option>)}</select></label>
                <label><span>Content</span><select data-testid="document-template" value={form.templateId} onChange={set('templateId')}>
                    <option value="">Written and held elsewhere</option>
                    {written.length > 0 && <optgroup label="Documents in this project">{written.map(d => <option key={d.id} value={d.id}>{d.title}</option>)}</optgroup>}
                    {projectTemplates.length > 0 && <optgroup label="Built from a template in this project">{projectTemplates.map(t => <option key={t.path} value={projectTemplateId(t.path)}>{t.title}</option>)}</optgroup>}
                    <optgroup label="Built from a MEMO template">{templates.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</optgroup>
                </select></label>
            </>}
            <p className="dh-muted">{entry ? `The document as approved for ${record.label}.` : `The document as approved for ${record.label}. Leave the revision empty when there is none yet.`}</p>
            <label><span>Revision</span><input data-testid="document-revision" value={form.revision} onChange={set('revision')} placeholder="B" /></label>
            {revised && <>
                <label><span>Status</span><select value={form.status} onChange={set('status')}>{literals('ElementStatusKind').map(s => <option key={s} value={s}>{attributeLabel(s)}</option>)}</select></label>
                <label><span>Link</span><input data-testid="document-uri" value={form.uri} onChange={set('uri')} placeholder="https://… where the document is held" /></label>
            </>}
            <p className="dh-muted">Written to {file}.</p>
            <button type="submit" className="dh-button dh-button--main" data-testid="document-submit" disabled={busy || incomplete}>{busy ? 'Writing…' : entry ? 'Record' : 'Add'}</button>
            {problem && <p className="dh-problem" data-testid="document-add-error">{problem}</p>}
        </form>
    );
}
