// ─── Save Document as Project Template Modal ─────────────────────────────────
//
// Promotes the currently open DHF document into a reusable project template
// under `dhf/templates/<slug>.md`. Document-instance frontmatter (id, system,
// authors, approvers) is stripped automatically on the server while keeping
// headings, prose, and memo-query/memo-script blocks.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState } from 'react';
import { useModelStore } from '../store/model-store';
import type { DhfDoc } from '../store/model-store';
import { sendDhfTemplateSave } from '../store/ws-client';
import { DHF_GROUPS } from './dhf-groups';
import { extractFrontmatterScalar, slugifyTemplatePath } from './template-utils';

const MODAL_BG = {
    position: 'fixed' as const, inset: 0, zIndex: 9999,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    background: 'rgba(0,0,0,0.4)',
};
const MODAL = {
    background: '#fff', borderRadius: '12px', padding: '20px',
    width: '480px', maxWidth: '94vw', display: 'flex', flexDirection: 'column' as const, gap: '12px',
    boxShadow: '0 20px 60px rgba(0,0,0,0.2)',
};

function requestSaveTemplate(
    title: string,
    content: string,
    category?: string,
    standard?: string,
    timeoutMs = 10000,
): Promise<{ path: string }> {
    const { registerLlmRequest } = useModelStore.getState();
    const requestId = `dhf-tpl-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    return new Promise((resolve, reject) => {
        registerLlmRequest(requestId, resolve, reject);
        sendDhfTemplateSave(requestId, title, content, category, standard);
        setTimeout(() => reject(new Error('Request timed out.')), timeoutMs);
    });
}

export function SaveAsTemplateModal({ doc, onSaved, onClose }: {
    doc: DhfDoc;
    onSaved: (savedPath: string) => void;
    onClose: () => void;
}) {
    const [title, setTitle] = useState(doc.title || 'Custom Template');
    const [category, setCategory] = useState(doc.group || 'Other');
    const [standard, setStandard] = useState(() => extractFrontmatterScalar(doc.content, 'standard') ?? '');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const categoryOptions = useMemo(() => DHF_GROUPS.map(g => g.label), []);
    const cleanTitle = title.trim();
    const previewPath = slugifyTemplatePath(cleanTitle);

    async function handleSave(e: React.FormEvent) {
        e.preventDefault();
        if (!cleanTitle || saving) return;
        setSaving(true);
        setError(null);
        try {
            const res = await requestSaveTemplate(
                cleanTitle,
                doc.content,
                category.trim() || undefined,
                standard.trim(),
            );
            onSaved(res.path);
        } catch (err: any) {
            setError(err?.message ?? 'Could not save template.');
            setSaving(false);
        }
    }

    return (
        <div style={MODAL_BG} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
            <form onSubmit={handleSave} style={MODAL}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '14px', fontWeight: 700, color: '#1B3A4B', flex: 1 }}>Save as Project Template</span>
                    <button type="button" onClick={onClose} aria-label="Close"
                        style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#9CA3AF', fontSize: '18px', lineHeight: 1 }}>×</button>
                </div>

                <div style={{ fontSize: '12px', color: '#6B7280', lineHeight: '1.45' }}>
                    Save a reusable copy of this document under <code style={{ background: '#F3F4F6', padding: '0 4px', borderRadius: '3px', fontSize: '11px' }}>dhf/templates/</code>.
                    Document-specific metadata (ID, system, authors, approvers) is stripped automatically while headings, prose, and model queries are preserved.
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: '#374151' }}>
                        <span style={{ width: '78px', flexShrink: 0 }}>Title</span>
                        <input
                            aria-label="Template title"
                            value={title}
                            onChange={e => setTitle(e.target.value)}
                            autoFocus
                            style={{ flex: 1, padding: '6px 8px', border: '1px solid #E5E7EB', borderRadius: '5px', fontSize: '12px', color: '#1B3A4B', outline: 'none' }}
                        />
                    </label>
                    <div style={{ marginLeft: '86px', fontSize: '10px', fontFamily: 'monospace', color: '#6B7280' }}>
                        File: {previewPath}
                    </div>
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: '#374151' }}>
                    <span style={{ width: '78px', flexShrink: 0 }}>Category</span>
                    <input
                        aria-label="Template category"
                        list="dhf-save-template-categories"
                        value={category}
                        onChange={e => setCategory(e.target.value)}
                        placeholder="e.g. Architecture & Design"
                        style={{ flex: 1, padding: '6px 8px', border: '1px solid #E5E7EB', borderRadius: '5px', fontSize: '12px', color: '#1B3A4B', outline: 'none' }}
                    />
                    <datalist id="dhf-save-template-categories">
                        {categoryOptions.map(label => <option key={label} value={label} />)}
                    </datalist>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: '#374151' }}>
                    <span style={{ width: '78px', flexShrink: 0 }}>Standard</span>
                    <input
                        aria-label="Template standard"
                        value={standard}
                        onChange={e => setStandard(e.target.value)}
                        placeholder="Optional, e.g. IEC 62304:2006"
                        style={{ flex: 1, padding: '6px 8px', border: '1px solid #E5E7EB', borderRadius: '5px', fontSize: '12px', color: '#1B3A4B', outline: 'none' }}
                    />
                </label>

                {error && (
                    <div style={{ fontSize: '11px', color: '#DC2626', fontStyle: 'italic' }}>{error}</div>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' }}>
                    <button type="button" onClick={onClose} disabled={saving}
                        style={{ padding: '7px 14px', borderRadius: '6px', border: '1px solid #E5E7EB', background: '#fff', fontSize: '13px', cursor: 'pointer', color: '#374151' }}>
                        Cancel
                    </button>
                    <button type="submit" disabled={!cleanTitle || saving}
                        style={{
                            padding: '7px 16px', borderRadius: '6px', border: 'none',
                            background: cleanTitle && !saving ? '#1B3A4B' : '#E5E7EB',
                            color: cleanTitle && !saving ? '#fff' : '#9CA3AF',
                            fontSize: '13px', fontWeight: 600,
                            cursor: cleanTitle && !saving ? 'pointer' : 'default',
                        }}>
                        {saving ? 'Saving…' : 'Save Template'}
                    </button>
                </div>
            </form>
        </div>
    );
}
