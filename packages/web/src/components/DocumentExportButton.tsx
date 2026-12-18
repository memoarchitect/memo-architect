// ─── Export a document ────────────────────────────────────────────────────────
//
// The one Export menu a document has, wherever it is shown: the Documents workbench and the Interfaces page. Word,
// PDF (the print dialog), HTML and the markdown source, each drawn from the model as it is now.

import { useState, type ReactNode } from 'react';
import type { MemoModelDTO } from '@engine/browser';
import type { DhfDoc, DhfSettings } from '../store/model-store';
import { exportDocumentWord, exportDocumentPdf, exportDocumentHtml, exportDocumentMarkdown } from '../dhf/document-export';
import { alertDialog } from './AppDialogs';

export function DocumentExportButton({ doc, model, settings, options }: {
    options?: ReactNode;
    doc: DhfDoc;
    model: MemoModelDTO | null;
    settings: DhfSettings;
}) {
    const [open, setOpen] = useState(false);

    // A view that cannot be drawn is a note in the file; say which, so it is not found by reading the file.
    // An export that could not be made says why, instead of doing nothing.
    const tell = async (what: string, notDrawn: Promise<string[]>) => {
        let list: string[];
        try {
            list = await notDrawn;
        } catch (error) {
            await alertDialog(error instanceof Error ? error.message : String(error), `The ${what} was not made`);
            return;
        }
        if (list.length > 0) await alertDialog(`The ${what} was made. These views were not drawn, so each is a note in it:\n${list.map(n => `\u2022 ${n}`).join('\n')}`, 'Some views were not drawn');
    };

    const items: Array<{ label: string; hint: string; run: () => void }> = [
        { label: 'Word (.docx)', hint: 'Opens in Word / Pages, with the views drawn in', run: () => { void tell('Word file', exportDocumentWord(doc, model, settings)); } },
        { label: 'PDF', hint: 'Via the print dialog, with the views drawn in', run: () => { void tell('PDF', exportDocumentPdf(doc, model, settings)); } },
        { label: 'HTML', hint: 'Standalone web page, with the views drawn in', run: () => { void tell('HTML file', exportDocumentHtml(doc, model, settings)); } },
        { label: 'Markdown', hint: 'Raw document source', run: () => exportDocumentMarkdown(doc) },
    ];

    return (
        <div style={{ position: 'relative' }}>
            <button onClick={() => setOpen(v => !v)} title="Export this document" style={{
                padding: '3px 10px', borderRadius: '6px', border: '1px solid',
                borderColor: open ? '#1B3A4B' : '#E5E7EB',
                background: open ? '#F1F5F9' : '#fff', color: '#1B3A4B',
                fontSize: '11px', fontWeight: 600, cursor: 'pointer',
                display: 'flex', alignItems: 'center', gap: '4px',
            }}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                    <polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
                </svg>
                Export
            </button>
            {open && (
                <>
                    {/* click-away backdrop */}
                    <div style={{ position: 'fixed', inset: 0, zIndex: 9997 }} onClick={() => setOpen(false)} />
                    <div style={{
                        position: 'absolute', top: '28px', right: 0, zIndex: 9998,
                        background: '#fff', borderRadius: '8px', border: '1px solid #E5E7EB',
                        boxShadow: '0 8px 24px rgba(0,0,0,0.12)', padding: '4px 0', minWidth: '200px',
                    }}>
                        {options && <div style={{ padding: 8 }}>{options}</div>}
                        {items.map(item => (
                            <button key={item.label}
                                onClick={() => { setOpen(false); item.run(); }}
                                style={{
                                    display: 'flex', flexDirection: 'column', width: '100%', padding: '7px 14px',
                                    background: 'none', border: 'none', textAlign: 'left', cursor: 'pointer',
                                }}
                                onMouseEnter={e => e.currentTarget.style.background = '#F3F4F6'}
                                onMouseLeave={e => e.currentTarget.style.background = 'none'}
                            >
                                <span style={{ fontSize: '12px', fontWeight: 600, color: '#1B3A4B' }}>{item.label}</span>
                                <span style={{ fontSize: '10px', color: '#9CA3AF' }}>{item.hint}</span>
                            </button>
                        ))}
                    </div>
                </>
            )}
        </div>
    );
}
