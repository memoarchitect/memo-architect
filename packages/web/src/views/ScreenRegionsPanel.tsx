// ─── Regions panel of the screen editor ──────────────────────────────────────
//
// Beside the canvas, the regions of the screen being edited, numbered as the reader numbers them, each with the
// prose the reader shows: its name, its one-line summary (`@MemoIdentity shortDescription`) and its description (the
// native `doc`). The selected region is open for editing; choosing another selects it on the canvas too.
//
// One save per region: every write rebuilds the model, so the changed fields are staged together and applied once.
import { useEffect, useRef, useState } from 'react';
import type { MemoElement } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { COLOR, FONT } from '../styles/tokens';
import type { ScreenChapter } from '../lib/ui-screen-book';

const field = { width: '100%', boxSizing: 'border-box', border: `1px solid ${COLOR.border}`, borderRadius: 6, padding: '6px 8px', fontSize: 12, fontFamily: 'inherit', color: COLOR.primary, background: '#FFFFFF' } as const;
const caption = { display: 'block', color: COLOR.muted, fontSize: 10, fontWeight: 600, letterSpacing: '.04em', textTransform: 'uppercase', margin: '10px 0 4px' } as const;

const proseOf = (element: MemoElement) => ({
    name: element.name,
    summary: element.attributes?.['shortDescription'] ?? '',
    description: element.doc ?? '',
});

function RegionForm({ element }: { element: MemoElement }) {
    const updateElementField = useModelStore(s => s.updateElementField);
    const updateElementAttribute = useModelStore(s => s.updateElementAttribute);
    const applyEdit = useModelStore(s => s.applyEdit);
    const save = useModelStore(s => (s.elementSave?.elementId === element.id ? s.elementSave : null));
    const saved = proseOf(element);
    const [draft, setDraft] = useState(saved);
    // Take up saved text that changed (this save coming back, or an edit elsewhere); an unrelated rebuild leaves a draft alone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    useEffect(() => setDraft(proseOf(element)), [element.id, saved.name, saved.summary, saved.description]);
    const differs = (text: typeof draft) => text.name.trim() !== saved.name || text.summary.trim() !== saved.summary.trim()
        || text.description.trim() !== saved.description.trim();
    const changed = differs(draft);
    /** Stage what changed and write it once. */
    // What was last sent, so text already on its way is not written a second time while the model rebuilds.
    const written = useRef<string>();
    const persist = (text: typeof draft, from: typeof saved) => {
        if (!text.name.trim() || written.current === JSON.stringify(text)) return;
        written.current = JSON.stringify(text);
        if (text.name.trim() !== from.name) updateElementField(element.id, 'name', text.name.trim());
        if (text.summary.trim() !== from.summary.trim()) updateElementAttribute(element.id, 'shortDescription', text.summary.trim());
        if (text.description.trim() !== from.description.trim()) updateElementField(element.id, 'doc', text.description.trim());
        void applyEdit(element.id);
    };
    const submit = () => { if (changed) persist(draft, saved); };
    // Text typed and not saved is saved when the form closes — Done, another region, a box on the canvas — rather than
    // lost without a word. Discard is the way to drop it.
    const pending = useRef({ draft, saved, changed });
    pending.current = { draft, saved, changed };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    useEffect(() => () => { if (pending.current.changed) persist(pending.current.draft, pending.current.saved); }, [element.id]);
    return <div style={{ padding: '2px 12px 12px' }}>
        <label style={caption} htmlFor={`region-name-${element.id}`}>Name</label>
        <input id={`region-name-${element.id}`} style={field} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} />
        <label style={caption} htmlFor={`region-summary-${element.id}`}>Summary</label>
        <input id={`region-summary-${element.id}`} style={field} value={draft.summary} placeholder="One line: what this region is for"
            onChange={e => setDraft({ ...draft, summary: e.target.value })} />
        <label style={caption} htmlFor={`region-description-${element.id}`}>Description</label>
        <textarea id={`region-description-${element.id}`} style={{ ...field, minHeight: 110, resize: 'vertical', lineHeight: 1.45 }} value={draft.description}
            placeholder="What the user sees here and does with it" onChange={e => setDraft({ ...draft, description: e.target.value })} />
        <div className="flex items-center gap-2" style={{ marginTop: 8 }}>
            <button type="button" onClick={submit} disabled={!changed || !draft.name.trim() || save?.state === 'saving'} style={{
                border: 0, borderRadius: 6, padding: '6px 12px', fontSize: 11, fontWeight: 600, cursor: changed ? 'pointer' : 'default',
                background: changed ? '#1B3A4B' : '#E5E7EB', color: changed ? '#FFFFFF' : '#6B7280',
            }}>Save</button>
            {changed && <button type="button" onClick={() => setDraft(saved)} style={{
                border: `1px solid ${COLOR.border}`, borderRadius: 6, padding: '5px 10px', fontSize: 11, background: '#FFFFFF', color: COLOR.secondary, cursor: 'pointer',
            }}>Discard</button>}
        </div>
        {save && <p role={save.state === 'error' ? 'alert' : 'status'} style={{ margin: '8px 0 0', fontSize: FONT.xs, lineHeight: 1.4, color: save.state === 'error' ? '#B91C1C' : COLOR.muted }}>{save.message}</p>}
    </div>;
}

export function ScreenRegionsPanel({ chapter, selectedId, onSelect }: {
    chapter?: ScreenChapter;
    selectedId?: string | null;
    onSelect: (element: MemoElement) => void;
}) {
    const rows = chapter ? [{ element: chapter.screen, number: String(chapter.number), depth: 0 }, ...chapter.sections] : [];
    // Folded to a strip when the canvas needs the room; the editor beside it keeps every other tool.
    const [folded, setFolded] = useState(false);
    if (folded) return <aside aria-label="Regions of this screen" style={{ width: 34, flexShrink: 0, background: '#FFFFFF', borderLeft: '1px solid #E5E5E0' }}>
        <button type="button" onClick={() => setFolded(false)} title="Show the regions panel" aria-label="Show the regions panel" style={{
            width: '100%', padding: '12px 0', border: 0, background: 'none', cursor: 'pointer', color: COLOR.secondary, fontSize: 11, fontWeight: 600,
            writingMode: 'vertical-rl',
        }}>‹ Regions</button>
    </aside>;
    return <aside aria-label="Regions of this screen" style={{
        width: 300, flexShrink: 0, overflowY: 'auto', background: '#FFFFFF', borderLeft: '1px solid #E5E5E0',
    }}>
        <div style={{ padding: '12px 12px 8px', borderBottom: '1px solid #EEF0EE' }}>
            <div className="flex items-center">
                <strong style={{ fontSize: 13, color: COLOR.primary, flex: 1 }}>Regions</strong>
                <button type="button" onClick={() => setFolded(true)} title="Hide the regions panel" aria-label="Hide the regions panel" style={{
                    border: 0, background: 'none', cursor: 'pointer', color: COLOR.muted, fontSize: 14, padding: '0 2px',
                }}>›</button>
            </div>
            <div style={{ fontSize: 10, color: COLOR.muted, marginTop: 2, lineHeight: 1.4 }}>
                Name and describe each region. The reader shows this text beside the region cut out of the capture. Text is saved when you leave a region.
            </div>
        </div>
        {!chapter && <p style={{ padding: 12, fontSize: FONT.xs, color: COLOR.muted }}>Choose a screen.</p>}
        {rows.map(row => {
            const open = row.element.id === selectedId;
            const described = !!(row.element.attributes?.['shortDescription']?.trim() || row.element.doc?.trim());
            return <div key={row.element.id} style={{ borderBottom: '1px solid #F1F2F0', background: open ? '#F0FDFA' : undefined }}>
                <button type="button" aria-expanded={open} onClick={() => onSelect(row.element)} style={{
                    display: 'flex', alignItems: 'baseline', gap: 8, width: '100%', padding: `8px 12px 8px ${12 + row.depth * 10}px`,
                    background: 'none', border: 0, textAlign: 'left', cursor: 'pointer', fontSize: 12, color: COLOR.primary,
                }}>
                    <span style={{ color: '#0F766E', fontVariantNumeric: 'tabular-nums', minWidth: 34, fontSize: 11 }}>{row.number}</span>
                    <span className="truncate" style={{ flex: 1, fontWeight: open ? 600 : 400 }}>{row.element.attributes?.['label']?.trim() || row.element.name}</span>
                    {!described && <span title="No description yet" style={{ fontSize: 10, color: COLOR.warning }}>no text</span>}
                </button>
                {open && <RegionForm element={row.element} />}
            </div>;
        })}
    </aside>;
}
