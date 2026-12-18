import { useState } from 'react';
import type { BookChapter } from '../lib/viewpoint-book';
import { Sheet } from '../components/ui/Sheet';
import { dashboardIdFromTitle, uniqueDashboardId } from '../dashboard/dashboards';
import { useModelStore } from '../store/model-store';
import { saveDashboard } from '../store/ws-client';
import { appendices, appendixTitle, bookMarkdown, modelPage, type Book } from '../lib/book-document';

export function BookEditor({ book, templates, chapters, onClose, onSaved }: {
    book: Book; templates: Book[]; chapters: BookChapter[]; onClose: () => void; onSaved: (id: string) => void;
}) {
    const pages = useModelStore(s => s.dashboards);
    const groups = [...new Set(chapters.map(c => c.group))];
    const presets = groups.map(group => ({ ...book, id: 'group:' + group, title: group,
        chapters: chapters.filter(c => c.group === group).map(c => c.id) }));
    const [draft, setDraft] = useState(book);
    const setViews = (chapter: BookChapter, ids: string[]) => {
        const sections = { ...draft.sections, [chapter.id]: ids };
        setDraft({ ...draft, sections, chapters: Array.from(new Set([...draft.chapters, chapter.id])).filter(id => sections[id]?.length) });
    };
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [shared, setShared] = useState<typeof appendices[number]>();
    const [text, setText] = useState('');
    const save = async () => {
        setBusy(true);
        try {
            if (shared) {
                await saveDashboard(modelPage(shared), 'shared', text);
                setShared(undefined);
            } else {
                const id = draft.id || uniqueDashboardId(pages, 'viewpoint-book-' + dashboardIdFromTitle(draft.title), 'shared');
                await saveDashboard(id, 'shared', bookMarkdown(draft));
                onSaved(id);
            }
        } catch (e) { setError(String(e)); }
        finally { setBusy(false); }
    };
    return <Sheet title={shared ? 'Model ' + shared : draft.id ? 'Edit book' : 'New book'} onClose={onClose}>
        <div className="book-form">
            {shared ? <>
                <p>Shared by every book in this project. Changes apply to everyone.</p>
                <textarea rows={12} aria-label={shared} value={text} onChange={e => setText(e.target.value)} />
                <button onClick={() => setShared(undefined)}>Cancel</button>
            </> : <>
                {!draft.id && <label>Start from a template<select defaultValue="" onChange={e => {
                    const source = [...presets, ...templates].find(t => t.id === e.target.value) ?? book;
                    const chosen = chapters.filter(c => source.chapters.includes(c.id));
                    setDraft({ ...draft, chapters: chosen.map(c => c.id),
                        sections: Object.fromEntries(chosen.map(c => [c.id, source.id.startsWith('group:') ? c.sections.map(d => d.id) : source.sections?.[c.id] ?? []])),
                        glossary: source.glossary, references: source.references });
                }}>
                    <option value="">Choose viewpoints and views</option>
                    <optgroup label="By discipline">{presets.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</optgroup>
                    {!!templates.length && <optgroup label="From existing books">{templates.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</optgroup>}
                </select></label>}
                <label>Book title<input value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} /></label>
                <fieldset><legend>Viewpoint chapters</legend>
                    {groups.map(group => <div key={group}><h3>{group}</h3>
                    {chapters.filter(c => c.group === group).map(c => {
                        const ids = draft.sections?.[c.id] ?? [];
                        const selected = c.sections.filter(d => ids.includes(d.id));
                        const all = selected.length === c.sections.length;
                        return <details key={c.id}>
                            <summary>{c.title} ({selected.length}/{c.sections.length})</summary>
                            <label><input type="checkbox" checked={all}
                                onChange={() => setViews(c, all ? [] : c.sections.map(d => d.id))} /> All current views</label>
                            {c.sections.map(d => <label key={d.id}>
                                <input type="checkbox" checked={ids.includes(d.id)} onChange={e =>
                                    setViews(c, e.target.checked ? [...ids, d.id] : ids.filter(id => id !== d.id))} />
                                {' '}{d.name} {d.shortId && <small>{d.shortId}</small>}
                            </label>)}
                        </details>;
                    })}
                    </div>)}
                </fieldset>
                {appendices.map(name => <div key={name}>
                    <label>{appendixTitle[name]} for this book<textarea rows={3} value={draft[name]} placeholder="Markdown"
                        onChange={e => setDraft({ ...draft, [name]: e.target.value })} /></label>
                    <button onClick={() => {
                        setText(pages.find(p => p.scope === 'shared' && p.id === modelPage(name))?.content ?? '');
                        setShared(name);
                    }}>Edit model {name}</button>
                </div>)}
            </>}
            {error && <p role="alert">{error}</p>}
            <button className="book-save" disabled={busy || (!shared && (!draft.title.trim() || !chapters.some(c => c.sections.some(d => draft.sections?.[c.id]?.includes(d.id)))))}
                onClick={save}>{shared ? 'Save model ' + shared : 'Save shared book'}</button>
        </div>
    </Sheet>;
}
