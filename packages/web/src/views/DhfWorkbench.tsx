// ─── DHF Workbench (center canvas) ───────────────────────────────────────────
//
// Renders the markdown editor for a selected DHF document.
// The left panel (document tree) lives in ExplorerPanel's DhfExplorerContent.
//
// Toolbar features:
//   - Edit / Split / Preview toggle
//   - Draft with AI button
//   - Settings gear (opens DhfSettingsPanel)
//   - Snippets toggle (shows reusable scriptlet library)
//
// Document Properties bar (collapsible, below toolbar):
//   - Per-document authors and approvers (Name | Role, one per line)
//   - Rendered inline in the approval-block section of the preview
//
// Preview rules:
//   - {{project.*}} with a value → rendered as plain text inline
//   - {{project.*}} missing → red error badge "⚠ not set"
//   - {{include:shared/snippets/approval-block.md}} → rendered from per-doc authors/approvers
//   - All other {{include:...}}, {{toc}}, {{glossary}} → grey placeholder
// ─────────────────────────────────────────────────────────────────────────────

import { isDHF, setDHF } from '../dhf/template-utils';
import { useState, useEffect, useMemo, useRef, useCallback, useDeferredValue, lazy, Suspense, type CSSProperties } from 'react';
import { useModelStore } from '../store/model-store';
import { sendLlmDraft } from '../store/ws-client';
import type { MemoModelDTO } from '@engine/browser';
import type { DhfSettings, DhfDoc } from '../store/model-store';
import { INTERFACES_PREVIEW_LIMIT, renderDhfDocumentHtml } from '../dhf/document-renderer';
import { MemoMarkdownView } from '../components/memo-markdown/MemoMarkdownView';
import './design-history.css';
import { DASHBOARD_WIDGETS } from './Dashboard';
import { documentThemeCss } from '../dhf/document-theme';
import { DocumentExportButton } from '../components/DocumentExportButton';
import { MemoBrandMark } from '../components/MemoBrandMark';
import { SaveAsTemplateModal } from '../dhf/SaveAsTemplateModal';
import { InsertFromModelModal } from '../dhf/InsertFromModelModal';
import { insertMarkdownBlock } from '../dhf/template-utils';
import { resolveDocumentChrome } from '../dhf/document-chrome';
import { kindParents } from '../analysis/kind-hierarchy';
import { isSystemKind } from '../lib/system-grouping';

const DhfSettingsPanel = lazy(() =>
    import('./DhfSettingsPanel').then(m => ({ default: m.DhfSettingsPanel }))
);

type EditMode = 'edit' | 'preview' | 'split';

// ─── Built-in snippets ────────────────────────────────────────────────────────

interface Snippet {
    id: string;
    label: string;
    description: string;
    category: 'query' | 'script' | 'include' | 'directive';
    code: string;
}

const BUILT_IN_SNIPPETS: Snippet[] = [
    { id: 'q-hazards', label: 'Hazard Table', description: 'All hazards in the risk layer', category: 'query',
        code: '```memo-query\nkind: Hazard\ndisplay: table\ncolumns: name, layer, doc\nsort: name\nempty: "No hazards defined."\n```' },
    { id: 'q-hazardous-situations', label: 'Hazardous Situations', description: 'All hazardous situations', category: 'query',
        code: '```memo-query\nkind: HazardousSituation\ndisplay: table\ncolumns: name, layer, doc\nsort: name\n```' },
    { id: 'q-risk-controls', label: 'Risk Controls', description: 'All risk control measures', category: 'query',
        code: '```memo-query\nkind: RiskControlMeasure\ndisplay: table\ncolumns: name, layer, doc\nsort: name\n```' },
    { id: 'q-requirements', label: 'Requirements', description: 'All system requirements', category: 'query',
        code: '```memo-query\nkind: Requirement\ndisplay: table\ncolumns: name, layer, doc\nsort: name\n```' },
    { id: 'q-soup', label: 'SOUP List', description: 'All SOUP components', category: 'query',
        code: '```memo-query\nkind: [SOUPSoftwareModule, OTSSoftwareModule]\ndisplay: table\ncolumns: name, layer, doc\n```' },
    { id: 'q-sw-items', label: 'Software Items', description: 'All software items', category: 'query',
        code: '```memo-query\nkind: SoftwareElement\ndisplay: table\ncolumns: name, layer, doc\n```' },
    { id: 'q-test-cases', label: 'Test Cases', description: 'All test cases', category: 'query',
        code: '```memo-query\nkind: TestCase\ndisplay: table\ncolumns: name, layer, doc\n```' },
    { id: 'q-hazard-count', label: 'Hazard Count (metric)', description: 'Metric badge with hazard count', category: 'query',
        code: '```memo-query\nkind: Hazard\ndisplay: count\nlabel: Total hazards\n```' },
    { id: 's-unmitigated', label: 'Unmitigated Hazards', description: 'Hazards without risk controls', category: 'script',
        code: "```memo-script\nconst hazards = query({ kind: 'Hazard' });\nconst unmitigated = hazards.filter(h => h.mitigatedBy?.length === 0);\nif (unmitigated.length === 0) return 'All hazards have associated risk controls.';\nreturn table(unmitigated, ['name', 'layer', 'doc']);\n```" },
    { id: 's-coverage', label: 'Requirements Coverage', description: 'Requirements with/without test cases', category: 'script',
        code: "```memo-script\nconst reqs = query({ kind: 'Requirement' });\nconst covered = reqs.filter(r => r.verifiedBy?.length > 0);\nreturn count(covered, `covered of ${reqs.length} requirements`);\n```" },
    { id: 'i-doc-header', label: 'Document Control Header', description: 'Standard doc control table', category: 'include',
        code: '{{include:shared/snippets/document-control-header.md}}' },
    { id: 'i-approval', label: 'Approval Block', description: 'Reviewer/approver signature table', category: 'include',
        code: '{{include:shared/snippets/approval-block.md}}' },
    { id: 'i-revision', label: 'Revision History', description: 'Revision history table', category: 'include',
        code: '{{include:shared/snippets/revision-history-table.md}}' },
    { id: 'i-references', label: 'References Section', description: 'Normative references block', category: 'include',
        code: '{{include:shared/snippets/references-section.md}}' },
    { id: 'd-toc', label: 'Table of Contents', description: 'Auto-generated TOC (on export)', category: 'directive', code: '{{toc}}' },
    { id: 'd-glossary', label: 'Glossary', description: 'Auto-generated glossary (on export)', category: 'directive', code: '{{glossary}}' },
];

const SNIPPET_CATEGORY_COLORS: Record<Snippet['category'], string> = {
    query: '#2563eb', script: '#7c3aed', include: '#0891b2', directive: '#6B7280',
};
const SNIPPET_CATEGORY_LABELS: Record<Snippet['category'], string> = {
    query: 'Query', script: 'Script', include: 'Snippet', directive: 'Directive',
};

// ─── Component ────────────────────────────────────────────────────────────────

export function DhfWorkbench() {
    const model = useModelStore(s => s.model);
    const activeView = useModelStore(s => s.activeView);
    const dhfDocuments = useModelStore(s => s.dhfDocuments);
    const updateDhfDocumentContent = useModelStore(s => s.updateDhfDocumentContent);
    const updateDhfDocumentMeta = useModelStore(s => s.updateDhfDocumentMeta);
    const llmAvailable = useModelStore(s => s.llmAvailable);
    const registerLlmRequest = useModelStore(s => s.registerLlmRequest);
    const dhfSettings = useModelStore(s => s.dhfSettings);
    const updateDhfSettings = useModelStore(s => s.updateDhfSettings);
    const connected = useModelStore(s => s.connected);
    const availableOntologies = useModelStore(s => s.availableOntologies);
    const systems = useMemo(() => {
        const parents = kindParents(availableOntologies);
        return Object.values(model?.elements ?? {})
            .filter(el => isSystemKind(el.kind, parents))
            .sort((a, b) => (a.name || a.id).localeCompare(b.name || b.id));
    }, [model, availableOntologies]);

    const initialViewMode: EditMode = activeView.type === 'dhf-document' && activeView.initialMode
        ? activeView.initialMode
        : 'split';
    const [editMode, setEditMode] = useState<EditMode>(initialViewMode);
    useEffect(() => {
        if (activeView.type === 'dhf-document' && activeView.initialMode) {
            setEditMode(activeView.initialMode);
        }
    }, [activeView]);
    const editorRef = useRef<HTMLTextAreaElement>(null);
    const [draftLoading, setDraftLoading] = useState(false);
    const [draftError, setDraftError] = useState<string | null>(null);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [snippetsOpen, setSnippetsOpen] = useState(false);
    const [propsOpen, setPropsOpen] = useState(false);
    const [saveTemplateOpen, setSaveTemplateOpen] = useState(false);
    const [savedTemplatePath, setSavedTemplatePath] = useState<string | null>(null);
    const [insertPickerTab, setInsertPickerTab] = useState<'diagram' | 'interface' | null>(null);
    const [snippetFilter, setSnippetFilter] = useState<Snippet['category'] | 'all'>('all');

    const draftWithAI = useCallback(async (docId: string, templateId: string) => {
        setDraftLoading(true);
        setDraftError(null);
        const requestId = `draft-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        const docTypeId = templateId.split('/').pop() ?? templateId;
        try {
            const result = await new Promise<{ markdown: string; summary: string }>((resolve, reject) => {
                registerLlmRequest(requestId, resolve, reject);
                sendLlmDraft(requestId, docTypeId);
                setTimeout(() => reject(new Error('Request timed out after 120 seconds.')), 120000);
            });
            updateDhfDocumentContent(docId, result.markdown);
        } catch (e: any) {
            setDraftError(e?.message ?? 'Unknown error');
        } finally {
            setDraftLoading(false);
        }
    }, [registerLlmRequest, updateDhfDocumentContent]);

    const insertMarkdown = useCallback((markdown: string) => {
        const currentDocId = activeView.type === 'dhf-document' ? activeView.docId : null;
        const currentDoc = currentDocId ? dhfDocuments.find(d => d.id === currentDocId) : null;
        if (!currentDoc) return;
        const el = editorRef.current;
        const { value, caret } = insertMarkdownBlock(el ? el.value : currentDoc.content, markdown, el);
        updateDhfDocumentContent(currentDoc.id, value);
        if (el) {
            requestAnimationFrame(() => {
                el.focus();
                el.setSelectionRange(caret, caret);
            });
        }
    }, [activeView, dhfDocuments, updateDhfDocumentContent]);

    const insertSnippet = useCallback((snippet: Snippet) => {
        insertMarkdown(snippet.code);
    }, [insertMarkdown]);

    const docId = activeView.type === 'dhf-document' ? activeView.docId : null;
    const doc = docId ? dhfDocuments.find(d => d.id === docId) : null;

    // Incomplete settings check: which project fields are missing
    const missingFields = useMemo(() => {
        const missing: string[] = [];
        if (!dhfSettings.company) missing.push('company');
        if (!dhfSettings.product && !doc?.systemId) missing.push('product');
        return missing;
    }, [dhfSettings, doc?.systemId]);

    // ── Empty state ──────────────────────────────────────────────────────────
    if (!doc) {
        return (
            <>
                <div style={{
                    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                    height: '100%', background: '#F7F7F5', color: '#9CA3AF', gap: '12px',
                }}>
                    <MemoBrandMark size={190} />
                    <div style={{ textAlign: 'center' }}>
                        <div style={{ fontSize: '14px', fontWeight: 600, color: '#6B7280', marginBottom: '6px' }}>No document selected</div>
                        <div style={{ fontSize: '12px', color: '#9CA3AF', maxWidth: '280px', lineHeight: '1.6' }}>
                            Use <strong>+</strong> beside Documents to create one, then click it to open.
                        </div>
                    </div>
                    <button onClick={() => setSettingsOpen(true)} style={{
                        marginTop: '8px', padding: '7px 16px', borderRadius: '6px',
                        border: '1px solid #E5E7EB', background: '#fff',
                        fontSize: '12px', color: '#6B7280', cursor: 'pointer',
                        display: 'flex', alignItems: 'center', gap: '6px',
                    }}>
                        <GearIcon size={13} /> DHF Settings
                    </button>
                </div>
                {settingsOpen && <Suspense fallback={null}><DhfSettingsPanel onClose={() => setSettingsOpen(false)} /></Suspense>}
            </>
        );
    }

    const filteredSnippets = snippetFilter === 'all' ? BUILT_IN_SNIPPETS : BUILT_IN_SNIPPETS.filter(s => s.category === snippetFilter);

    return (
        <>
            <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#fff', overflow: 'hidden' }}>

                {/* ── Toolbar ── */}
                <div className="dh-tb">
                    <button
                        type="button"
                        className="dh-tb-icon-btn"
                        title="Go back"
                        aria-label="Go back"
                        onClick={() => {
                            if (window.history.length > 1) {
                                window.history.back();
                            } else {
                                useModelStore.getState().setActiveView({ type: 'explore', mode: 'documents' });
                            }
                        }}
                    >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                            <line x1="19" y1="12" x2="5" y2="12" />
                            <polyline points="12 19 5 12 12 5" />
                        </svg>
                    </button>

                    <div className="dh-tb-title">
                        <span className="dh-tb-id">{doc.id}</span>
                        <span className="dh-tb-name">{doc.title}</span>
                    </div>

                    {/* Authoring tools (shown when editing) */}
                    {(editMode === 'edit' || editMode === 'split') && (
                        <>
                            <div className="dh-tb-group">
                                <button
                                    type="button"
                                    className="dh-tb-icon-btn"
                                    onClick={() => setInsertPickerTab('diagram')}
                                    disabled={!model}
                                    title="Insert diagram or interface table from model"
                                    aria-label="Insert from model"
                                >
                                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <rect x="3" y="3" width="18" height="18" rx="2" />
                                        <line x1="12" y1="8" x2="12" y2="16" />
                                        <line x1="8" y1="12" x2="16" y2="12" />
                                    </svg>
                                </button>
                                <button
                                    type="button"
                                    className={`dh-tb-icon-btn${snippetsOpen ? ' is-active' : ''}`}
                                    onClick={() => setSnippetsOpen(v => !v)}
                                    title="Scriptlets & snippets library"
                                    aria-label="Snippets"
                                >
                                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <polyline points="16 18 22 12 16 6" />
                                        <polyline points="8 6 2 12 8 18" />
                                    </svg>
                                </button>
                                <button
                                    type="button"
                                    className="dh-tb-icon-btn"
                                    onClick={() => draftWithAI(doc.id, doc.templateId)}
                                    disabled={!llmAvailable || draftLoading}
                                    title={llmAvailable ? 'Draft empty sections with AI' : 'Set ANTHROPIC_API_KEY or OPENAI_API_KEY to enable AI drafting'}
                                    aria-label="Draft with AI"
                                >
                                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z" />
                                    </svg>
                                </button>
                            </div>
                            <span className="dh-tb-sep" aria-hidden="true" />
                        </>
                    )}

                    {/* Document actions */}
                    <div className="dh-tb-group">
                        <button
                            type="button"
                            className={`dh-tb-icon-btn${propsOpen ? ' is-active' : ''}`}
                            onClick={() => setPropsOpen(v => !v)}
                            title="Document properties (system, authors, approvers)"
                            aria-label="Document properties"
                        >
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <line x1="4" y1="21" x2="4" y2="14" /><line x1="4" y1="10" x2="4" y2="3" />
                                <line x1="12" y1="21" x2="12" y2="12" /><line x1="12" y1="8" x2="12" y2="3" />
                                <line x1="20" y1="21" x2="20" y2="16" /><line x1="20" y1="12" x2="20" y2="3" />
                                <line x1="1" y1="14" x2="7" y2="14" /><line x1="9" y1="8" x2="15" y2="8" /><line x1="17" y1="16" x2="23" y2="16" />
                            </svg>
                        </button>
                        <button
                            type="button"
                            className="dh-tb-icon-btn"
                            onClick={() => setSaveTemplateOpen(true)}
                            disabled={!connected}
                            title={connected ? 'Save as reusable template' : 'Connect dev server to save templates'}
                            aria-label="Save as template"
                        >
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                            </svg>
                        </button>
                        <DocumentExportButton doc={doc} model={model} settings={dhfSettings} />
                    </div>

                    <span className="dh-tb-sep" aria-hidden="true" />

                    {/* Single doc / Pages segmented toggle */}
                    {(editMode === 'preview' || editMode === 'split') && (() => {
                        const paged = dhfSettings.showPageBreaks ?? false;
                        const paper = PAPER_SIZES[dhfSettings.paperSize ?? 'letter'];
                        return (
                            <div
                                className="dh-tb-seg"
                                title={`Document layout (${paper.label} — change paper size in Settings)`}
                            >
                                <button
                                    type="button"
                                    className={`dh-tb-seg-btn${!paged ? ' is-active' : ''}`}
                                    onClick={() => updateDhfSettings({ showPageBreaks: false })}
                                    title="Continuous single document"
                                >
                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                                        <polyline points="14 2 14 8 20 8" />
                                    </svg>
                                    Single
                                </button>
                                <button
                                    type="button"
                                    className={`dh-tb-seg-btn${paged ? ' is-active' : ''}`}
                                    onClick={() => updateDhfSettings({ showPageBreaks: true })}
                                    title={`Paginated sheets (${paper.shortLabel})`}
                                >
                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <rect x="4" y="2" width="16" height="7" rx="1" />
                                        <rect x="4" y="15" width="16" height="7" rx="1" />
                                        <line x1="2" y1="12" x2="22" y2="12" strokeDasharray="2 2" />
                                    </svg>
                                    Pages
                                </button>
                            </div>
                        );
                    })()}

                    {/* Preview / Split / Edit segmented toggle */}
                    <div className="dh-tb-seg">
                        {([
                            { id: 'preview', label: 'View', title: 'Preview mode' },
                            { id: 'split', label: 'Split', title: 'Split editor and preview' },
                            { id: 'edit', label: 'Edit', title: 'Markdown editor' },
                        ] as { id: EditMode; label: string; title: string }[]).map(m => (
                            <button
                                key={m.id}
                                type="button"
                                className={`dh-tb-seg-btn${editMode === m.id ? ' is-active' : ''}`}
                                onClick={() => setEditMode(m.id)}
                                title={m.title}
                            >
                                {m.id === 'preview' && (
                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" />
                                    </svg>
                                )}
                                {m.id === 'split' && (
                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <rect x="3" y="3" width="18" height="18" rx="2" /><line x1="12" y1="3" x2="12" y2="21" />
                                    </svg>
                                )}
                                {m.id === 'edit' && (
                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <path d="M12 20h9" /><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                                    </svg>
                                )}
                                {m.label}
                            </button>
                        ))}
                    </div>

                    {/* Settings gear */}
                    <button
                        type="button"
                        className="dh-tb-icon-btn"
                        onClick={() => setSettingsOpen(true)}
                        title="Document & page settings (paper size, branding, headers)"
                        aria-label="Document settings"
                    >
                        <GearIcon size={15} />
                    </button>
                </div>

                {/* ── Banners ── */}
                {savedTemplatePath && (
                    <div style={{ padding: '6px 16px', background: '#ECFDF5', borderBottom: '1px solid #A7F3D0', fontSize: '12px', color: '#065F46', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
                        <span>Saved reusable project template to <code style={{ background: '#D1FAE5', padding: '0 4px', borderRadius: '3px', fontSize: '11px' }}>{savedTemplatePath}</code></span>
                        <button onClick={() => setSavedTemplatePath(null)} aria-label="Dismiss template saved banner" style={{ background: 'none', border: 'none', color: '#065F46', cursor: 'pointer', fontSize: '14px' }}>✕</button>
                    </div>
                )}
                {draftError && (
                    <div style={{ padding: '6px 16px', background: '#fef2f2', borderBottom: '1px solid #fecaca', fontSize: '12px', color: '#dc2626', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
                        <span>AI draft failed: {draftError}</span>
                        <button onClick={() => setDraftError(null)} style={{ background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer', fontSize: '14px' }}>✕</button>
                    </div>
                )}
                {missingFields.length > 0 && (
                    <div style={{ padding: '5px 16px', background: '#FFFBEB', borderBottom: '1px solid #FDE68A', fontSize: '11px', color: '#92400E', display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                            <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
                            <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
                        </svg>
                        <span>Project settings incomplete — <strong>{missingFields.join(', ')}</strong> not set. <code style={{ background: '#FEF3C7', padding: '0 3px', borderRadius: '2px' }}>{'{{project.*}}'}</code> will show as errors in preview.</span>
                        <button onClick={() => setSettingsOpen(true)} style={{ background: 'none', border: 'none', color: '#92400E', cursor: 'pointer', fontWeight: 700, fontSize: '11px', padding: 0, textDecoration: 'underline' }}>Configure</button>
                    </div>
                )}

                {/* ── Document Properties panel ── */}
                {propsOpen && (
                    <DocPropertiesBar
                        doc={doc}
                        systems={systems}
                        onUpdate={patch => {
                            if (patch.content !== undefined) updateDhfDocumentContent(doc.id, patch.content);
                            else updateDhfDocumentMeta(doc.id, patch);
                        }}
                    />
                )}

                {/* ── Content panes ── */}
                <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
                    {/* Editor pane */}
                    {(editMode === 'edit' || editMode === 'split') && (
                        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', borderRight: editMode === 'split' ? '1px solid #e5e7eb' : 'none' }}>
                            <textarea ref={editorRef} value={doc.content} onChange={e => updateDhfDocumentContent(doc.id, e.target.value)}
                                spellCheck={false} style={{
                                    flex: 1, padding: '20px', fontFamily: "'SF Mono', 'Fira Code', 'Consolas', monospace",
                                    fontSize: '13px', lineHeight: '1.7', border: 'none', outline: 'none',
                                    resize: 'none', background: '#fafafa', color: '#1B3A4B', tabSize: 2,
                                }} placeholder="Start writing your DHF document here..." />
                        </div>
                    )}

                    {/* Preview pane */}
                    {(editMode === 'preview' || editMode === 'split') && (
                        <div style={{ flex: 1, overflowY: 'auto', padding: '24px 28px 40px', background: 'var(--color-bg, #f3f4f6)' }}>
                            <MarkdownPreview content={doc.content} model={model} settings={dhfSettings} doc={doc} centered={editMode === 'preview'} />
                        </div>
                    )}

                    {/* Snippets sidebar */}
                    {snippetsOpen && (
                        <div style={{ width: '260px', borderLeft: '1px solid #E5E7EB', display: 'flex', flexDirection: 'column', background: '#FAFAFA', flexShrink: 0, overflow: 'hidden' }}>
                            <div style={{ padding: '10px 12px', borderBottom: '1px solid #E5E7EB', flexShrink: 0 }}>
                                <div style={{ fontSize: '12px', fontWeight: 700, color: '#1B3A4B', marginBottom: '8px' }}>Scriptlets & Snippets</div>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                                    {(['all', 'query', 'script', 'include', 'directive'] as const).map(cat => (
                                        <button key={cat} onClick={() => setSnippetFilter(cat)} style={{
                                            padding: '2px 8px', borderRadius: '10px', border: 'none',
                                            fontSize: '10px', fontWeight: 600, cursor: 'pointer',
                                            background: snippetFilter === cat ? (cat === 'all' ? '#1B3A4B' : SNIPPET_CATEGORY_COLORS[cat]) : '#E5E7EB',
                                            color: snippetFilter === cat ? '#fff' : '#6B7280',
                                        }}>
                                            {cat === 'all' ? 'All' : SNIPPET_CATEGORY_LABELS[cat]}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <div style={{ flex: 1, overflowY: 'auto', padding: '8px' }}>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: '8px' }}>
                                    <button type="button" onClick={() => setInsertPickerTab('diagram')} disabled={!model} style={{
                                        padding: '6px 8px', borderRadius: '6px', border: '1px solid #D1D5DB', background: '#fff',
                                        fontSize: '11px', fontWeight: 600, color: model ? '#1B3A4B' : '#9CA3AF',
                                        cursor: model ? 'pointer' : 'not-allowed', textAlign: 'left',
                                    }}>
                                        + Pick Diagram from Model…
                                    </button>
                                    <button type="button" onClick={() => setInsertPickerTab('interface')} disabled={!model} style={{
                                        padding: '6px 8px', borderRadius: '6px', border: '1px solid #D1D5DB', background: '#fff',
                                        fontSize: '11px', fontWeight: 600, color: model ? '#1B3A4B' : '#9CA3AF',
                                        cursor: model ? 'pointer' : 'not-allowed', textAlign: 'left',
                                    }}>
                                        + Pick Interface from Model…
                                    </button>
                                </div>
                                {filteredSnippets.map(snippet => (
                                    <SnippetCard key={snippet.id} snippet={snippet} onInsert={() => insertSnippet(snippet)} />
                                ))}
                                <div style={{ fontSize: '11px', color: '#9CA3AF', padding: '8px 4px', lineHeight: '1.5' }}>
                                    Custom scriptlets can be added to <code style={{ background: '#E5E7EB', padding: '1px 3px', borderRadius: '2px' }}>shared/snippets/</code>.
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {settingsOpen && <Suspense fallback={null}><DhfSettingsPanel onClose={() => setSettingsOpen(false)} /></Suspense>}
            {saveTemplateOpen && (
                <SaveAsTemplateModal
                    doc={doc}
                    onSaved={path => {
                        setSaveTemplateOpen(false);
                        setSavedTemplatePath(path);
                    }}
                    onClose={() => setSaveTemplateOpen(false)}
                />
            )}
            {insertPickerTab && (
                <InsertFromModelModal
                    model={model}
                    initialTab={insertPickerTab}
                    onInsert={md => {
                        insertMarkdown(md);
                        setInsertPickerTab(null);
                    }}
                    onClose={() => setInsertPickerTab(null)}
                />
            )}
        </>
    );
}


// ─── Document Properties Bar ─────────────────────────────────────────────────

function DocPropertiesBar({ doc, systems, onUpdate }: {
    doc: DhfDoc;
    systems: { id: string; name?: string }[];
    onUpdate: (patch: Partial<Pick<DhfDoc, 'authors' | 'approvers' | 'systemId' | 'content'>>) => void;
}) {
    return (
        <div style={{
            borderBottom: '1px solid #E5E7EB', background: '#F9FAFB', padding: '10px 16px',
            display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', flexShrink: 0,
        }}>
            <label className="flex items-center gap-2" style={{ gridColumn: '1 / -1' }}>
                <input type="checkbox" checked={isDHF(doc.content)}
                    onChange={e => onUpdate({ content: setDHF(doc.content, e.target.checked) })} />
                Include in design history file (DHF)
            </label>
            {systems.length > 0 && (
                <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <label style={{ fontSize: '10px', fontWeight: 700, color: '#6B7280', letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>
                        System / Product Scope
                    </label>
                    <select
                        aria-label="Document system"
                        value={doc.systemId ?? ''}
                        onChange={e => onUpdate({ systemId: e.target.value || undefined })}
                        style={{
                            flex: 1, maxWidth: '340px', padding: '5px 8px', border: '1px solid #D1D5DB', borderRadius: '5px',
                            fontSize: '12px', color: '#1B3A4B', background: '#fff', outline: 'none',
                        }}
                    >
                        <option value="">Global — model-wide</option>
                        {systems.map(sys => (
                            <option key={sys.id} value={sys.id}>{sys.name || sys.id}</option>
                        ))}
                    </select>
                    <span style={{ fontSize: '11px', color: '#9CA3AF' }}>
                        Resolves <code>{'{{system.name}}'}</code> and <code>{'{{project.product}}'}</code>
                    </span>
                </div>
            )}
            <div>
                <label style={{ fontSize: '10px', fontWeight: 700, color: '#6B7280', letterSpacing: '0.05em', display: 'block', marginBottom: '4px' }}>
                    Authors <span style={{ color: '#9CA3AF', textTransform: 'none', fontWeight: 400 }}>(Name | Role, one per line)</span>
                </label>
                <textarea
                    value={doc.authors}
                    onChange={e => onUpdate({ authors: e.target.value })}
                    placeholder={"Jane Smith | Lead Engineer\nBob Jones | Quality Assurance"}
                    rows={3}
                    style={{
                        width: '100%', padding: '6px 8px', border: '1px solid #D1D5DB', borderRadius: '5px',
                        fontSize: '12px', color: '#1B3A4B', resize: 'none', fontFamily: 'inherit',
                        background: '#fff', outline: 'none', boxSizing: 'border-box', lineHeight: '1.5',
                    }}
                />
            </div>
            <div>
                <label style={{ fontSize: '10px', fontWeight: 700, color: '#6B7280', letterSpacing: '0.05em', display: 'block', marginBottom: '4px' }}>
                    Approvers <span style={{ color: '#9CA3AF', textTransform: 'none', fontWeight: 400 }}>(Name | Role, one per line)</span>
                </label>
                <textarea
                    value={doc.approvers}
                    onChange={e => onUpdate({ approvers: e.target.value })}
                    placeholder={"Alice Brown | Regulatory Affairs\nDr. Carol White | Clinical Safety"}
                    rows={3}
                    style={{
                        width: '100%', padding: '6px 8px', border: '1px solid #D1D5DB', borderRadius: '5px',
                        fontSize: '12px', color: '#1B3A4B', resize: 'none', fontFamily: 'inherit',
                        background: '#fff', outline: 'none', boxSizing: 'border-box', lineHeight: '1.5',
                    }}
                />
            </div>
            <div style={{ gridColumn: '1 / -1', fontSize: '11px', color: '#9CA3AF', marginTop: '-4px' }}>
                These populate <code style={{ background: '#E5E7EB', padding: '0 3px', borderRadius: '2px' }}>{'{{include:shared/snippets/approval-block.md}}'}</code> in the preview and exported document.
            </div>
        </div>
    );
}

// ─── Snippet Card ─────────────────────────────────────────────────────────────

function SnippetCard({ snippet, onInsert }: { snippet: Snippet; onInsert: () => void }) {
    const [hovered, setHovered] = useState(false);
    const color = SNIPPET_CATEGORY_COLORS[snippet.category];
    return (
        <div onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)} style={{
            padding: '8px 10px', borderRadius: '6px', marginBottom: '4px',
            border: `1px solid ${hovered ? color + '60' : '#E5E7EB'}`,
            background: hovered ? color + '08' : '#fff', cursor: 'default',
        }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '2px' }}>
                <span style={{ fontSize: '9px', fontWeight: 700, padding: '1px 5px', borderRadius: '3px', background: color + '18', color }}>
                    {SNIPPET_CATEGORY_LABELS[snippet.category]}
                </span>
                <span style={{ fontSize: '12px', fontWeight: 600, color: '#1B3A4B', flex: 1 }}>{snippet.label}</span>
            </div>
            <div style={{ fontSize: '11px', color: '#6B7280', marginBottom: '6px', lineHeight: '1.4' }}>{snippet.description}</div>
            <button onClick={onInsert} style={{
                padding: '3px 10px', borderRadius: '4px', border: 'none', background: color, color: '#fff',
                fontSize: '10px', fontWeight: 600, cursor: 'pointer', opacity: hovered ? 1 : 0.7,
            }}>Insert</button>
        </div>
    );
}

// ─── Gear icon ────────────────────────────────────────────────────────────────

function GearIcon({ size }: { size: number }) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="3"/>
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
        </svg>
    );
}

// ─── Markdown preview ─────────────────────────────────────────────────────────
//
// Rendering lives in ../dhf/document-renderer.ts; styling in ../dhf/document-theme.ts
// so exports share the exact same output. {{diagram:…}} and {{widget:…}} markers
// are filled with live content by MemoMarkdownView — the same component that
// renders dashboards.

const PAPER_SIZES: Record<NonNullable<DhfSettings['paperSize']>, { label: string; shortLabel: string; widthPx: number; heightPx: number }> = {
    letter: { label: 'US Letter (8.5 × 11 in)', shortLabel: 'Letter', widthPx: 816, heightPx: 1056 },
    a4: { label: 'A4 (210 × 297 mm)', shortLabel: 'A4', widthPx: 794, heightPx: 1123 },
    legal: { label: 'US Legal (8.5 × 14 in)', shortLabel: 'Legal', widthPx: 816, heightPx: 1344 },
    tabloid: { label: 'Tabloid (11 × 17 in)', shortLabel: 'Tabloid', widthPx: 1056, heightPx: 1632 },
};

const EMBED_SPLIT_RE = /(<!--memo-embed:[\s\S]*?-->)/g;
const HEADING_TAG_RE = /^<h[1-4]\b/i;

/** Splits rendered document HTML into atomic top-level blocks (preserving embed markers). */
function splitHtmlBlocks(html: string): string[] {
    if (typeof document === 'undefined') return [html];
    const blocks: string[] = [];
    for (const part of html.split(EMBED_SPLIT_RE)) {
        if (!part || !part.trim()) continue;
        if (part.startsWith('<!--memo-embed:')) {
            blocks.push(part);
            continue;
        }
        const host = document.createElement('div');
        host.innerHTML = part;
        for (const child of Array.from(host.childNodes)) {
            if (child.nodeType === Node.ELEMENT_NODE) {
                blocks.push((child as HTMLElement).outerHTML);
            } else if (child.nodeType === Node.TEXT_NODE && child.textContent?.trim()) {
                blocks.push(`<p>${child.textContent.trim()}</p>`);
            }
        }
    }
    return blocks.length > 0 ? blocks : [html];
}

function MarkdownPreview({ content, model, settings, doc, centered = true }: {
    content: string;
    model: MemoModelDTO | null;
    settings: DhfSettings;
    doc: DhfDoc;
    centered?: boolean;
}) {
    // A section over a part with thousands of interfaces takes a noticeable moment to draw; deferred, the preview
    // catches up after the keystrokes instead of holding each one back.
    const shown = useDeferredValue(content);
    const html = useMemo(() => renderDhfDocumentHtml(shown, model, settings, doc, { previewLimit: INTERFACES_PREVIEW_LIMIT, resolveToc: true }), [shown, model, settings, doc]);
    const chrome = useMemo(() => resolveDocumentChrome(shown, model, settings, doc), [shown, model, settings, doc]);
    const css = useMemo(() => documentThemeCss(settings), [settings]);

    const paper = PAPER_SIZES[settings.paperSize ?? 'letter'];
    const showPageBreaks = settings.showPageBreaks ?? false;
    const blocks = useMemo(() => (showPageBreaks ? splitHtmlBlocks(html) : [html]), [html, showPageBreaks]);
    const measureRef = useRef<HTMLDivElement>(null);
    const [pages, setPages] = useState<string[]>([html]);

    // Measure atomic block heights at the exact paper width and pack into discrete pages
    useEffect(() => {
        if (!showPageBreaks) {
            setPages([html]);
            return;
        }
        const host = measureRef.current;
        if (!host) {
            setPages([html]);
            return;
        }
        // Available body height per sheet: paper height minus sheet padding (72px), header (~82px), footer (~86px)
        const maxBodyHeight = Math.max(360, paper.heightPx - 240);
        const children = Array.from(host.children) as HTMLElement[];
        const heights = blocks.map((blk, i) => {
            if (blk.startsWith('<!--memo-embed:')) return 380;
            const el = children[i];
            if (!el) return 40;
            const style = window.getComputedStyle(el);
            const mt = parseFloat(style.marginTop) || 0;
            const mb = parseFloat(style.marginBottom) || 0;
            return el.offsetHeight + mt + mb;
        });

        const packed: string[][] = [];
        let cur: string[] = [];
        let curH = 0;

        for (let i = 0; i < blocks.length; i++) {
            const blk = blocks[i];
            const h = heights[i];
            const isHeading = HEADING_TAG_RE.test(blk);
            const nextH = i + 1 < blocks.length ? Math.min(heights[i + 1], 120) : 0;
            const needed = isHeading ? h + nextH : h;

            if (cur.length > 0 && curH + needed > maxBodyHeight) {
                packed.push(cur);
                cur = [blk];
                curH = h;
            } else {
                cur.push(blk);
                curH += h;
            }
        }
        if (cur.length > 0) packed.push(cur);
        setPages(packed.length > 0 ? packed.map(p => p.join('\n')) : [html]);
    }, [blocks, html, paper.heightPx, paper.widthPx, showPageBreaks]);

    const logoUrl = chrome.compactLogoUrl || chrome.logoUrl || settings.compactLogoUrl || settings.logoUrl;
    const company = settings.company?.trim() || '';
    const docId = doc.id;
    const rev = settings.version;
    const prefix = [docId, rev ? `Rev ${rev}` : undefined].filter(Boolean).join(' ');
    const headerBanner = prefix ? `${prefix} : ${doc.title}` : doc.title;
    const confidentiality = settings.confidentialityNotice?.trim()
        || `This document and all information contained herein is the sole property of ${company || 'the organization'}. Any reproduction in whole or in part without written permission is prohibited.`;
    const uncontrolled = settings.uncontrolledNotice?.trim()
        || 'This document is UNCONTROLLED in printed form.';

    const sheetVars = {
        maxWidth: `${paper.widthPx}px`,
        ...(settings.fontFamily ? { '--doc-font': `${settings.fontFamily}, Arial, sans-serif` } : {}),
        ...(settings.primaryColor ? { '--doc-heading': settings.primaryColor } : {}),
        ...(settings.tableHeaderFill ? { '--doc-th-fill': settings.tableHeaderFill } : {}),
    } as CSSProperties;

    const renderSheet = (pageHtml: string, pageIndex: number, totalPages: number) => (
        <div
            key={pageIndex}
            className={`dh-sheet${centered ? ' dh-sheet--centered' : ''}${showPageBreaks ? ' dh-sheet--page' : ''}`}
            style={{ ...sheetVars, ...(showPageBreaks ? { minHeight: `${paper.heightPx}px` } : {}) }}
        >
            <header className="dh-chrome-header">
                <div className="dh-chrome-logo">
                    {logoUrl ? <img src={logoUrl} alt={company || 'Organization logo'} /> : <span>{company || 'MEMO'}</span>}
                </div>
                <div className="dh-chrome-title">{headerBanner}</div>
            </header>
            <div className="dh-document memo-doc dh-sheet-body">
                <MemoMarkdownView html={pageHtml} model={model} widgets={DASHBOARD_WIDGETS} />
            </div>
            <footer className="dh-chrome-footer">
                <div className="dh-chrome-footer-left">
                    <strong>SENSITIVE AND CONFIDENTIAL</strong>
                    <span>{confidentiality}</span>
                </div>
                <div className="dh-chrome-footer-center">
                    {showPageBreaks
                        ? <>Page {pageIndex + 1} of {totalPages}{rev ? ` · Rev ${rev}` : ''}</>
                        : (rev ? `Rev ${rev}` : 'Draft')}
                </div>
                <div className="dh-chrome-footer-right">{uncontrolled}</div>
            </footer>
        </div>
    );

    return (
        <>
            <style>{css}</style>
            {/* Hidden offscreen measurer at exact paper width for clean block-level pagination */}
            {showPageBreaks && (
                <div
                    ref={measureRef}
                    className="dh-document memo-doc dh-page-measurer"
                    style={{ ...sheetVars, width: `${paper.widthPx - 88}px` }}
                    aria-hidden="true"
                >
                    {blocks.map((blk, i) => (
                        blk.startsWith('<!--memo-embed:')
                            ? <div key={i} style={{ height: 380 }} />
                            : <div key={i} dangerouslySetInnerHTML={{ __html: blk }} />
                    ))}
                </div>
            )}
            <div className={showPageBreaks ? 'dh-pages-stack' : undefined}>
                {pages.map((pageHtml, idx) => renderSheet(pageHtml, idx, pages.length))}
            </div>
        </>
    );
}
