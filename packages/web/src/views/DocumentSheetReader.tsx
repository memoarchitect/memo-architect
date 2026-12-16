// ─── Full-page controlled-document reader, Markdown editor & Word export ─────
//
// Shared by Design History (ReleaseDocuments.tsx) and SOUP DHF (SoupPage.tsx).
// Opens as a dedicated page with a Back button, Preview / Edit Markdown toggle,
// Download Word (.docx), and Download Markdown (.md). Any Markdown edits update
// the live preview and the downloaded Word document immediately.
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useModelStore } from '../store/model-store';
import { useNavigation } from '../navigation/use-navigation';
import { Segmented } from '../components/ui/Controls';
import { escapeHtml, renderMarkdownBody } from '../dhf/document-renderer';
import { exportBuiltMarkdownAsWord } from '../dhf/document-export';
import './design-history.css';

export interface SheetDocumentMeta {
    id: string;
    documentNumber?: string;
    title: string;
    revision?: string;
    author?: string;
    releaseDate?: string;
    project?: string;
    /** Matching project document id in `dhfDocuments`, when editable in DHF Workbench. */
    workbenchDocId?: string;
}

type ReaderMode = 'preview' | 'edit';
const MODES: readonly { value: ReaderMode; label: string }[] = [
    { value: 'preview', label: 'Preview' },
    { value: 'edit', label: 'Edit Markdown' },
];

export function DocumentSheetReader({
    meta,
    content,
    onBack,
    backLabel = 'Back',
    testId = 'document-reader',
}: {
    meta: SheetDocumentMeta;
    content?: string;
    onBack: () => void;
    backLabel?: string;
    testId?: string;
}) {
    const settings = useModelStore(s => s.dhfSettings);
    const { show } = useNavigation();
    const [mode, setMode] = useState<ReaderMode>('preview');
    const [draft, setDraft] = useState<string>(content ?? '');
    const [exporting, setExporting] = useState(false);

    useEffect(() => {
        if (content !== undefined) setDraft(content);
    }, [content]);

    const activeMarkdown = content === undefined ? undefined : draft;
    const isModified = content !== undefined && draft !== content;

    const html = useMemo(
        () => activeMarkdown === undefined
            ? ''
            : renderMarkdownBody(
                activeMarkdown
                    .replace(/<!--[\s\S]*?-->/g, '')
                    .split(/\r?\n/)
                    .map(line => (line.trim().startsWith('<') ? escapeHtml(line) : line))
                    .join('\n'),
            ),
        [activeMarkdown],
    );

    const logoUrl = settings.compactLogoUrl || settings.logoUrl;
    const company = settings.company?.trim() || '';
    const docId = meta.documentNumber || meta.id;
    const rev = meta.revision || settings.version;
    const headerBanner = [docId, rev ? `Rev ${rev}` : undefined].filter(Boolean).join(' ')
        ? `${[docId, rev ? `Rev ${rev}` : undefined].filter(Boolean).join(' ')} : ${meta.title}`
        : meta.title;
    const confidentiality = settings.confidentialityNotice?.trim()
        || `This document and all information contained herein is the sole property of ${company || 'the organization'}. Any reproduction in whole or in part without written permission is prohibited.`;
    const uncontrolled = settings.uncontrolledNotice?.trim()
        || 'This document is UNCONTROLLED in printed form.';

    const sheetVars = {
        ...(settings.fontFamily ? { '--doc-font': `${settings.fontFamily}, Arial, sans-serif` } : {}),
        ...(settings.primaryColor ? { '--doc-heading': settings.primaryColor } : {}),
        ...(settings.tableHeaderFill ? { '--doc-th-fill': settings.tableHeaderFill } : {}),
    } as CSSProperties;

    const downloadDocx = async () => {
        if (activeMarkdown === undefined) return;
        setExporting(true);
        try {
            await exportBuiltMarkdownAsWord(activeMarkdown, meta, settings);
        } finally {
            setExporting(false);
        }
    };

    const downloadMarkdown = () => {
        if (activeMarkdown === undefined) return;
        const blob = new Blob([activeMarkdown], { type: 'text/markdown;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${(meta.documentNumber || meta.id).replace(/[^\w.-]+/g, '-')}.md`;
        a.click();
        URL.revokeObjectURL(url);
    };

    return (
        <section className="dh-reader-page" data-testid={testId} aria-label={meta.title}>
            <div className="dh-reader-topbar">
                <button type="button" className="dh-button" data-testid="reader-back" onClick={onBack}>
                    ← {backLabel}
                </button>
                <div className="dh-reader-title">
                    <strong>{meta.title}</strong>
                    {docId && <span className="dh-muted">{docId}{rev ? ` · Rev ${rev}` : ''}</span>}
                    {isModified && <span className="dh-muted">(edited)</span>}
                </div>
                <div className="dh-reader-actions">
                    {activeMarkdown !== undefined && (
                        <Segmented label="Document mode" options={MODES} value={mode} onChange={setMode} />
                    )}
                    {isModified && (
                        <button type="button" className="dh-button" onClick={() => setDraft(content ?? '')}>
                            Reset
                        </button>
                    )}
                    {meta.workbenchDocId && (
                        <button
                            type="button"
                            className="dh-button"
                            onClick={() => show({ type: 'dhf-document', docId: meta.workbenchDocId! })}
                        >
                            Open in Workbench
                        </button>
                    )}
                    {activeMarkdown !== undefined && (
                        <>
                            <button type="button" className="dh-button" data-testid="download-md" onClick={downloadMarkdown}>
                                Download .md
                            </button>
                            <button
                                type="button"
                                className="dh-button dh-button--main"
                                data-testid="download-docx"
                                disabled={exporting}
                                onClick={() => void downloadDocx()}
                            >
                                {exporting ? 'Exporting…' : 'Download Word (.docx)'}
                            </button>
                        </>
                    )}
                </div>
            </div>

            <div className="dh-reader-body">
                {activeMarkdown === undefined ? (
                    <p className="dh-muted" style={{ padding: '24px 0' }}>Reading…</p>
                ) : mode === 'edit' ? (
                    <div className="dh-editor-split">
                        <div className="dh-editor-pane">
                            <div className="dh-editor-label">Markdown source</div>
                            <textarea
                                className="dh-editor-textarea"
                                data-testid="reader-markdown-editor"
                                value={draft}
                                onChange={e => setDraft(e.target.value)}
                                spellCheck={false}
                            />
                        </div>
                        <div className="dh-editor-preview">
                            <div className="dh-sheet" style={sheetVars}>
                                <header className="dh-chrome-header">
                                    <div className="dh-chrome-logo">
                                        {logoUrl ? <img src={logoUrl} alt={company || 'Organization logo'} /> : <span>{company || 'MEMO'}</span>}
                                    </div>
                                    <div className="dh-chrome-title">{headerBanner}</div>
                                </header>
                                <div className="dh-document" dangerouslySetInnerHTML={{ __html: html }} />
                                <footer className="dh-chrome-footer">
                                    <div className="dh-chrome-footer-left">
                                        <strong>SENSITIVE AND CONFIDENTIAL</strong>
                                        <span>{confidentiality}</span>
                                    </div>
                                    <div className="dh-chrome-footer-center">
                                        {rev ? `Rev ${rev}` : 'Draft'}
                                    </div>
                                    <div className="dh-chrome-footer-right">{uncontrolled}</div>
                                </footer>
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="dh-sheet dh-sheet--centered" style={sheetVars}>
                        <header className="dh-chrome-header">
                            <div className="dh-chrome-logo">
                                {logoUrl ? <img src={logoUrl} alt={company || 'Organization logo'} /> : <span>{company || 'MEMO'}</span>}
                            </div>
                            <div className="dh-chrome-title">{headerBanner}</div>
                        </header>

                        <div className="dh-document" dangerouslySetInnerHTML={{ __html: html }} />

                        <footer className="dh-chrome-footer">
                            <div className="dh-chrome-footer-left">
                                <strong>SENSITIVE AND CONFIDENTIAL</strong>
                                <span>{confidentiality}</span>
                            </div>
                            <div className="dh-chrome-footer-center">
                                {rev ? `Rev ${rev}` : 'Draft'}
                            </div>
                            <div className="dh-chrome-footer-right">{uncontrolled}</div>
                        </footer>
                    </div>
                )}
            </div>
        </section>
    );
}
