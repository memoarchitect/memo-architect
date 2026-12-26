import { DocumentScopeFields } from '../dhf/DocumentScopeFields';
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

import { isDHF, setDHF, extractFrontmatterScalar } from '../dhf/template-utils';
import { Fragment, useState, useEffect, useMemo, useRef, useCallback, useDeferredValue, lazy, Suspense, type CSSProperties } from 'react';
import { RegulatedDevices } from '../components/RegulatedDevices';
import { useModelStore } from '../store/model-store';
import { sendLlmDraft, requestDocumentAdd } from '../store/ws-client';
import { documentInRelease, type MemoModelDTO } from '@engine/browser';
import { releaseRecords } from '../lib/releases-view';
import { designHistoryFile, documentName, releaseDocuments } from '../lib/design-history-view';
import { attributeLabel } from '../lib/ontology-labels';
import { NewDocumentWizard } from '../dhf/NewDocumentWizard';
import { createWorkbenchDocuments } from '../dhf/workbench-documents';
import { SearchableSelect } from '../components/ui/SearchableSelect';
import './soup-page.css';
import './symmetric-explore.css';
import type { DhfSettings, DhfDoc } from '../store/model-store';
import { INTERFACES_PREVIEW_LIMIT, renderDhfDocumentHtml } from '../dhf/document-renderer';
import { MemoMarkdownView } from '../components/memo-markdown/MemoMarkdownView';
import './design-history.css';
import { DASHBOARD_WIDGETS } from './Dashboard';
import { documentThemeCss } from '../dhf/document-theme';
import { DocumentExportButton } from '../components/DocumentExportButton';
import { DhfStart } from './DhfStart';
import { SaveAsTemplateModal } from '../dhf/SaveAsTemplateModal';
import { InsertFromModelModal } from '../dhf/InsertFromModelModal';
import { insertMarkdownBlock } from '../dhf/template-utils';
import { effectiveVersion, resolveDocumentChrome } from '../dhf/document-chrome';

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
    const [dirSystem, setDirSystem] = useState<string>('');
    const [dirVersion, setDirVersion] = useState<string>('working');
    const [dirCategory, setDirCategory] = useState<string>('all');
    const [dirSearch, setDirSearch] = useState('');
    const [addDocOpen, setAddDocOpen] = useState(false);
    const [wizardOpen, setWizardOpen] = useState(false);
    const [newDocNumber, setNewDocNumber] = useState('');
    const [newDocTitle, setNewDocTitle] = useState('');
    const [newDocKind, setNewDocKind] = useState('RequirementSpecification');
    const [addDocBusy, setAddDocBusy] = useState(false);
    const [addDocError, setAddDocError] = useState<string | null>(null);
    const [colsOpenSection, setColsOpenSection] = useState<string | null>(null);
    const [dhfStartView, setDhfStartView] = useState<'directory' | 'templates'>('directory');
    const [collapsedSections, setCollapsedSections] = useState<Set<string>>(() => new Set());
    const toggleSection = (key: string) => setCollapsedSections(prev => {
        const next = new Set(prev);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
    });
    const [hiddenCols, setHiddenCols] = useState<Set<string>>(() => new Set());
    const toggleCol = (key: string) => setHiddenCols(prev => {
        const next = new Set(prev);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
    });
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

    // ── Arena / Greenlight Guru-style DHF Directory (ISO 13485 clause 7.3 categories) ──
    const DHF_CATEGORIES = useMemo(() => [
        { key: 'planning', label: 'Design & Development Planning', ref: 'ISO 13485 §7.3.2' },
        { key: 'inputs', label: 'User Needs & Design Inputs', ref: 'ISO 13485 §7.3.3' },
        { key: 'outputs', label: 'Design Outputs & Architecture', ref: 'ISO 13485 §7.3.4' },
        { key: 'risk', label: 'Risk Management', ref: 'ISO 14971' },
        { key: 'verification', label: 'Design Verification', ref: 'ISO 13485 §7.3.6' },
        { key: 'validation', label: 'Design Validation & Usability', ref: 'ISO 13485 §7.3.7' },
        { key: 'transfer', label: 'Reviews, Transfer & Changes', ref: 'ISO 13485 §7.3.5, §7.3.8, §7.3.9' },
    ] as const, []);

    const classifyDhfCategory = useCallback((group: string, title: string, templateId: string, kind: string): string => {
        const hay = `${group} ${title} ${templateId} ${kind}`.toLowerCase();
        if (/risk|hazard|fmea|14971|anomaly|safety/.test(hay)) return 'risk';
        if (/valid|clinical|usability|62366|summative|formative/.test(hay)) return 'validation';
        if (/verif|test|protocol|traceability|trace|v&v/.test(hay)) return 'verification';
        if (/plan|sdp|rmp|schedule/.test(hay)) return 'planning';
        if (/need|input|requirement|prd|srs|hrs|irs|specification/.test(hay) && !/architecture/.test(hay)) return 'inputs';
        if (/review|transfer|dmr|change|eco|release/.test(hay)) return 'transfer';
        return 'outputs';
    }, []);

    const systemChoices = useMemo(() => {
        if (!model) return [] as { root: string; name: string; scope: 'sos' | 'system' }[];
        const byRoot = new Map<string, { root: string; name: string; scope: 'sos' | 'system' }>();
        for (const ws of model.workspaceMembership?.workspaces ?? []) {
            byRoot.set(ws.root, { root: ws.root, name: ws.name, scope: ws.scope === 'sos' ? 'sos' : 'system' });
        }
        // Also include any SystemOfSystems or System elements not already in workspaces
        for (const el of Object.values(model.elements)) {
            if (!el.isDefinition) continue;
            const k = el.kind.toLowerCase();
            if (k === 'systemofsystems' || k === 'system') {
                if (!byRoot.has(el.id)) {
                    byRoot.set(el.id, { root: el.id, name: el.name, scope: k === 'systemofsystems' ? 'sos' : 'system' });
                }
            }
        }
        const list = [...byRoot.values()];
        const sos = list.filter(w => w.scope === 'sos').sort((a, b) => a.name.localeCompare(b.name));
        const sys = list.filter(w => w.scope !== 'sos').sort((a, b) => a.name.localeCompare(b.name));
        return [...sos, ...sys];
    }, [model]);

    const activeSystemId = useMemo(() => {
        if (dirSystem && systemChoices.some(w => w.root === dirSystem)) return dirSystem;
        return systemChoices[0]?.root ?? '';
    }, [dirSystem, systemChoices]);

    const versionChoices = useMemo(() => {
        if (!model || !activeSystemId) return [];
        const direct = releaseRecords(model, null, activeSystemId);
        return direct.length > 0 ? direct : releaseRecords(model, null, null);
    }, [model, activeSystemId]);

    useEffect(() => {
        if (dirVersion !== 'working' && !versionChoices.some(r => r.id === dirVersion)) {
            setDirVersion('working');
        }
    }, [dirVersion, versionChoices]);

    const directoryRows = useMemo(() => {
        const q = dirSearch.trim().toLowerCase();
        const sysMap = new Map(systemChoices.map(w => [w.root, w.name]));
        const selectedRelease = dirVersion !== 'working' ? versionChoices.find(r => r.id === dirVersion) : undefined;

        type Row = {
            id: string;
            docId?: string;
            memoId: string;
            externalId: string;
            title: string;
            templateId: string;
            kindLabel: string;
            categoryKey: string;
            systemLabel: string;
            versionLabel: string;
            releaseDate: string;
            statusLabel: string;
            url?: string;
            state: 'authored' | 'recorded' | 'built' | 'buildable' | 'missing';
        };

        const rows: Row[] = [];
        const seenIds = new Set<string>();
        const seenTemplates = new Set<string>();

        const activeWs = systemChoices.find(w => w.root === activeSystemId);

        for (const d of dhfDocuments) {
            if (activeSystemId && d.systemId && d.systemId !== activeSystemId) continue;
            if (activeSystemId && !d.systemId && activeWs?.scope !== 'sos') continue;
            if (selectedRelease) {
                if (!documentInRelease(d, { systemId: d.systemId, recordId: selectedRelease.id, draft: !selectedRelease.modelCommit })) continue;
            }
            seenIds.add(d.id);
            if (d.templateId) seenTemplates.add(d.templateId);
            const title = d.title || d.id;
            const kindLabel = isDHF(d.content) ? (d.group || 'DHF Document') : 'General';
            const categoryKey = classifyDhfCategory(d.group || '', title, d.templateId || '', kindLabel);
            const systemLabel = d.systemId ? (sysMap.get(d.systemId) ?? model?.elements[d.systemId]?.name ?? d.systemId) : 'System of Systems';
            const versionLabel = selectedRelease ? (selectedRelease.revision ? `rev ${selectedRelease.revision}` : selectedRelease.label) : (d.versionId || 'Latest');
            const fmStatus = extractFrontmatterScalar(d.content, 'status')?.trim();
            const fmExternalId = extractFrontmatterScalar(d.content, 'externalId')?.trim()
                || extractFrontmatterScalar(d.content, 'documentNumber')?.trim()
                || '';
            const fmUrl = extractFrontmatterScalar(d.content, 'url')?.trim()
                || extractFrontmatterScalar(d.content, 'uri')?.trim()
                || '';
            const fmReleaseDate = extractFrontmatterScalar(d.content, 'releaseDate')?.trim()
                || extractFrontmatterScalar(d.content, 'releasedAt')?.trim()
                || extractFrontmatterScalar(d.content, 'date')?.trim()
                || (selectedRelease ? model?.elements[selectedRelease.id]?.attributes?.releaseDate : '')
                || '';
            const statusLabel = fmStatus
                ? attributeLabel(fmStatus)
                : selectedRelease?.status
                    ? attributeLabel(selectedRelease.status)
                    : 'Draft';
            if (q && !`${d.id} ${fmExternalId} ${title} ${kindLabel} ${d.templateId ?? ''} ${systemLabel} ${statusLabel}`.toLowerCase().includes(q)) continue;
            rows.push({
                id: d.id,
                docId: d.id,
                memoId: d.id,
                externalId: fmExternalId || '—',
                title,
                templateId: d.templateId || '',
                kindLabel,
                categoryKey,
                systemLabel,
                versionLabel,
                releaseDate: fmReleaseDate || '—',
                statusLabel,
                url: /^https?:\/\//i.test(fmUrl) ? fmUrl : undefined,
                state: 'authored',
            });
        }

        // Also pull model-declared DocumentDefinitions for the selected system/release
        if (model && activeSystemId) {
            const releaseId = selectedRelease?.id ?? '';
            const relDocs = releaseDocuments(model, activeSystemId, releaseId, undefined);
            for (const entry of relDocs.rows) {
                if (seenIds.has(entry.id) || (entry.templateId && seenTemplates.has(entry.templateId))) continue;
                const el = model.elements[entry.id];
                const memoId = el?.shortId || el?.attributes?.providedId || '—';
                const externalId = el?.attributes?.documentNumber || entry.number || '—';
                const title = entry.title || entry.name || entry.id;
                const kindLabel = entry.kind ? entry.kind.replace(/([a-z])([A-Z])/g, '$1 $2') : 'Document definition';
                const categoryKey = classifyDhfCategory('', title, entry.templateId ?? '', kindLabel);
                const sysLabel = sysMap.get(activeSystemId) ?? activeSystemId;
                const revStatus = entry.revisions[0]?.status ? attributeLabel(entry.revisions[0].status) : (selectedRelease?.status ? attributeLabel(selectedRelease.status) : '—');
                const revEl = entry.revisions[0] ? model.elements[entry.revisions[0].id] : undefined;
                const releaseDate = revEl?.attributes?.releaseDate
                    || revEl?.attributes?.releasedAt
                    || el?.attributes?.releaseDate
                    || (selectedRelease ? model.elements[selectedRelease.id]?.attributes?.releaseDate : '')
                    || '—';
                const rawUrl = entry.revisions[0]?.uri || el?.attributes?.uri || el?.attributes?.url || '';
                if (q && !`${memoId} ${externalId} ${title} ${kindLabel} ${entry.templateId ?? ''} ${sysLabel} ${revStatus}`.toLowerCase().includes(q)) continue;
                rows.push({
                    id: entry.id,
                    memoId,
                    externalId,
                    title,
                    templateId: entry.templateId ?? '',
                    kindLabel,
                    categoryKey,
                    systemLabel: sysLabel,
                    versionLabel: entry.revisions[0]?.revision ? `rev ${entry.revisions[0].revision}` : (selectedRelease ? 'No revision yet' : 'Latest'),
                    releaseDate,
                    statusLabel: revStatus,
                    url: /^https?:\/\//i.test(rawUrl) ? rawUrl : undefined,
                    state: entry.state,
                });
            }
        }

        return rows.sort((a, b) => a.title.localeCompare(b.title));
    }, [dhfDocuments, activeSystemId, dirVersion, dirSearch, model, systemChoices, versionChoices, classifyDhfCategory]);

    if (!doc) {
        const totalCount = directoryRows.length;
        const readyCount = directoryRows.filter(r => r.state === 'authored' || r.state === 'recorded' || r.state === 'built').length;
        const buildableCount = directoryRows.filter(r => r.state === 'buildable').length;
        const missingCount = directoryRows.filter(r => r.state === 'missing').length;

        const groupedSections = DHF_CATEGORIES
            .map(cat => ({
                ...cat,
                items: directoryRows.filter(r => r.categoryKey === cat.key),
            }));

        const visibleSections = dirCategory === 'all'
            ? groupedSections
            : groupedSections.filter(s => s.key === dirCategory);

        const visibleColCount = 2 + (['memoId', 'externalId', 'kind', 'revision', 'releaseDate', 'status', 'source'] as const).filter(k => !hiddenCols.has(k)).length;

        const sourceMeta = (state: 'authored' | 'recorded' | 'built' | 'buildable' | 'missing', hasTemplate: boolean) => {
            const isMemo = state === 'authored' || state === 'built' || state === 'buildable' || hasTemplate;
            return isMemo
                ? { label: 'MEMO', cls: 'soup-badge soup-badge--ok' }
                : { label: 'External', cls: 'soup-badge' };
        };

        const statusBadgeClass = (status: string) => {
            const s = status.toLowerCase();
            if (s.includes('approved') || s.includes('released') || s.includes('final')) return 'soup-badge soup-badge--ok';
            if (s.includes('review') || s.includes('draft') || s.includes('in progress')) return 'soup-badge soup-badge--warn';
            if (s.includes('obsolete') || s.includes('rejected') || s.includes('superseded')) return 'soup-badge soup-badge--gap';
            return 'soup-badge';
        };

        const submitExternalDoc = async (e: React.FormEvent) => {
            e.preventDefault();
            if (!model) return;
            const title = newDocTitle.trim();
            if (!title) return;
            const targetSystemId = activeSystemId || (systemChoices[0]?.root ?? '');
            if (!targetSystemId) {
                setAddDocError('Select a system first to register this document.');
                return;
            }
            const relId = dirVersion !== 'working' ? dirVersion : '';
            const targetFile = designHistoryFile(model, relId, targetSystemId);
            setAddDocBusy(true);
            setAddDocError(null);
            try {
                const res = await requestDocumentAdd({
                    systemId: targetSystemId,
                    file: targetFile,
                    document: {
                        name: documentName(model, title),
                        title,
                        number: newDocNumber.trim() || undefined,
                        kind: newDocKind || undefined,
                    },
                });
                if (!res.success) {
                    setAddDocError(res.error ?? 'Could not register document in the model.');
                } else {
                    setNewDocNumber('');
                    setNewDocTitle('');
                    setAddDocOpen(false);
                }
            } catch (err) {
                setAddDocError(err instanceof Error ? err.message : String(err));
            } finally {
                setAddDocBusy(false);
            }
        };

        if (dhfStartView === 'templates') {
            return (
                <>
                    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
                        <div className="soup-top">
                            <h1>Design History File</h1>
                            <div style={{ display: 'inline-flex', gap: 6 }}>
                                <button type="button" className="dh-button" onClick={() => setDhfStartView('directory')}>Directory</button>
                                <button type="button" className="dh-button" style={{ fontWeight: 700, borderColor: '#0D9488', color: '#0F766E', background: '#F0FDFA' }}>Templates</button>
                            </div>
                        </div>
                        <div style={{ flex: 1, overflowY: 'auto' }}>
                            <DhfStart onSettings={() => setSettingsOpen(true)} />
                        </div>
                    </div>
                    {settingsOpen && <Suspense fallback={null}><DhfSettingsPanel onClose={() => setSettingsOpen(false)} /></Suspense>}
                </>
            );
        }

        return (
            <>
                <div className="soup-shell" data-testid="dhf-directory-page">
                    <div className="soup-top">
                        <h1>Design History File</h1>
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                            <button type="button" className="dh-button" style={{ fontWeight: 700, borderColor: '#0D9488', color: '#0F766E', background: '#F0FDFA' }}>Directory</button>
                            <button type="button" className="dh-button" onClick={() => setDhfStartView('templates')}>Templates</button>
                        </div>
                        <div style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                            <button
                                type="button"
                                className="dh-button"
                                disabled={!connected}
                                title={connected ? 'Add a document by identifier or author one in MEMO' : 'Connect to a writable project to add documents'}
                                onClick={() => { setAddDocOpen(v => !v); setAddDocError(null); }}
                                style={{
                                    display: 'inline-flex', alignItems: 'center', gap: 6,
                                    background: '#0D9488', color: '#fff', borderColor: '#0D9488', fontWeight: 600,
                                }}
                            >
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <line x1="12" y1="5" x2="12" y2="19" />
                                    <line x1="5" y1="12" x2="19" y2="12" />
                                </svg>
                                Add document
                            </button>
                            <button type="button" className="dh-button" onClick={() => setSettingsOpen(true)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                <GearIcon size={13} /> DHF Settings
                            </button>
                        </div>
                    </div>

                    <div className="soup-system-scroll">
                        <div className="soup-system-inner">
                            <RegulatedDevices />
                            {addDocOpen && (
                                <form
                                    onSubmit={e => void submitExternalDoc(e)}
                                    style={{
                                        display: 'flex', flexDirection: 'column', gap: 10,
                                        padding: '14px 16px', borderRadius: 10,
                                        border: '1px solid #CBD5E1', background: '#F8FAFC',
                                    }}
                                >
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                                        <div>
                                            <strong style={{ fontSize: 13.5, color: '#0F172A' }}>Track external or reused document by identifier</strong>
                                            <span className="soup-muted" style={{ marginLeft: 8, fontSize: 12 }}>
                                                Registers a DocumentDefinition in the DHF list even when authored outside MEMO.
                                            </span>
                                        </div>
                                        <button
                                            type="button"
                                            className="dh-button"
                                            onClick={() => { setAddDocOpen(false); setWizardOpen(true); }}
                                        >
                                            Or author in MEMO from template →
                                        </button>
                                    </div>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                                        <input
                                            type="text"
                                            value={newDocNumber}
                                            onChange={e => setNewDocNumber(e.target.value)}
                                            placeholder="Document ID (e.g. DOC-RMP-001)"
                                            disabled={addDocBusy}
                                            style={{ flex: '0 1 200px', padding: '7px 10px', borderRadius: 6, border: '1px solid #CBD5E1', background: '#fff', fontSize: 13 }}
                                        />
                                        <input
                                            type="text"
                                            value={newDocTitle}
                                            onChange={e => setNewDocTitle(e.target.value)}
                                            placeholder="Document title…"
                                            disabled={addDocBusy}
                                            autoFocus
                                            style={{ flex: '1 1 240px', padding: '7px 10px', borderRadius: 6, border: '1px solid #CBD5E1', background: '#fff', fontSize: 13 }}
                                        />
                                        <select
                                            aria-label="Document kind"
                                            value={newDocKind}
                                            onChange={e => setNewDocKind(e.target.value)}
                                            disabled={addDocBusy}
                                            style={{ padding: '7px 10px', borderRadius: 6, border: '1px solid #CBD5E1', background: '#fff', fontSize: 13 }}
                                        >
                                            <option value="DesignPlan">Design & Development Plan</option>
                                            <option value="RequirementSpecification">Requirement Specification</option>
                                            <option value="ArchitectureDescription">Architecture / Design Output</option>
                                            <option value="RiskRecord">Risk Management Record</option>
                                            <option value="TestProtocol">Verification Test Protocol</option>
                                            <option value="TestReport">Verification Test Report</option>
                                            <option value="ValidationReport">Validation / Usability Report</option>
                                            <option value="DesignReviewRecord">Design Review / Transfer Record</option>
                                        </select>
                                        <button
                                            type="submit"
                                            className="dh-button"
                                            disabled={addDocBusy || !newDocTitle.trim()}
                                            style={{ background: '#0D9488', color: '#fff', borderColor: '#0D9488', fontWeight: 600 }}
                                        >
                                            {addDocBusy ? 'Adding…' : 'Register document'}
                                        </button>
                                        <button type="button" className="dh-button" disabled={addDocBusy} onClick={() => setAddDocOpen(false)}>
                                            Cancel
                                        </button>
                                    </div>
                                    {addDocError && <div style={{ color: '#B91C1C', fontSize: 12.5 }}>{addDocError}</div>}
                                </form>
                            )}
                            <div className="soup-system-bar">
                                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                                    <span style={{ fontSize: 13, color: 'var(--color-text-muted)', fontWeight: 500 }}>System</span>
                                    <SearchableSelect
                                        ariaLabel="Select system or system of systems"
                                        placeholder="Type to filter systems…"
                                        options={systemChoices.map(ws => ({
                                            value: ws.root,
                                            label: ws.name,
                                            badge: ws.scope === 'sos' ? 'SoS' : undefined,
                                            depth: ws.scope === 'sos' ? 0 : 1,
                                            group: ws.scope === 'sos' ? 'System of Systems' : 'Systems',
                                        }))}
                                        value={activeSystemId}
                                        onChange={setDirSystem}
                                        minWidth={280}
                                    />
                                </div>

                                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                                    <span style={{ fontSize: 13, color: 'var(--color-text-muted)', fontWeight: 500 }}>Release</span>
                                    <SearchableSelect
                                        ariaLabel="Select release version or latest"
                                        placeholder="Type to filter releases…"
                                        options={[
                                            { value: 'working', label: 'Latest (working model)', badge: 'Live' },
                                            ...versionChoices.map(rel => ({
                                                value: rel.id,
                                                label: `${rel.label}${rel.revision ? ` · rev ${rel.revision}` : ''}`,
                                                badge: rel.status || undefined,
                                                group: 'Releases',
                                            })),
                                        ]}
                                        value={dirVersion}
                                        onChange={setDirVersion}
                                        minWidth={260}
                                    />
                                </div>

                                <input
                                    type="search"
                                    placeholder="Filter documents…"
                                    value={dirSearch}
                                    onChange={e => setDirSearch(e.target.value)}
                                    style={{
                                        marginLeft: 'auto',
                                        padding: '6px 10px',
                                        borderRadius: 6,
                                        border: '1px solid var(--color-border)',
                                        background: 'var(--color-surface)',
                                        fontSize: 13,
                                        minWidth: 200,
                                    }}
                                />
                            </div>

                            <div className="soup-kpi-grid">
                                <button type="button" className="soup-kpi" onClick={() => setDirCategory('all')}>
                                    <span className="soup-kpi-label">DHF documents</span>
                                    <span className="soup-kpi-value">{totalCount}</span>
                                    <span className="soup-kpi-sub">
                                        Across {groupedSections.length} {groupedSections.length === 1 ? 'category' : 'categories'}
                                    </span>
                                </button>
                                <button type="button" className="soup-kpi" onClick={() => setDirCategory('all')}>
                                    <span className="soup-kpi-label">Authored / Recorded</span>
                                    <span className="soup-kpi-value">{readyCount} / {totalCount}</span>
                                    <span className={readyCount === totalCount && totalCount > 0 ? 'soup-kpi-sub soup-kpi-sub--ok' : 'soup-kpi-sub'}>
                                        {readyCount === totalCount && totalCount > 0 ? 'All documents ready' : `${totalCount - readyCount} pending`}
                                    </span>
                                </button>
                                <button type="button" className="soup-kpi" onClick={() => setDirCategory('all')}>
                                    <span className="soup-kpi-label">Buildable by MEMO</span>
                                    <span className="soup-kpi-value">{buildableCount}</span>
                                    <span className={buildableCount > 0 ? 'soup-kpi-sub soup-kpi-sub--gap' : 'soup-kpi-sub'}>
                                        {buildableCount > 0 ? 'Template ready to generate' : 'None waiting to build'}
                                    </span>
                                </button>
                                <button type="button" className="soup-kpi" onClick={() => setDirCategory('all')}>
                                    <span className="soup-kpi-label">Missing revisions</span>
                                    <span className="soup-kpi-value">{missingCount}</span>
                                    <span className={missingCount > 0 ? 'soup-kpi-sub soup-kpi-sub--gap' : 'soup-kpi-sub soup-kpi-sub--ok'}>
                                        {missingCount > 0 ? `${missingCount} without revision` : 'No missing revisions'}
                                    </span>
                                </button>
                            </div>

                            {groupedSections.length > 0 && (
                                <div className="soup-subtabs" role="tablist" aria-label="DHF categories" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                                    <button
                                        type="button"
                                        className="dh-button"
                                        aria-pressed={dirCategory === 'all'}
                                        onClick={() => setDirCategory('all')}
                                        style={dirCategory === 'all' ? { fontWeight: 700, borderColor: '#0D9488', color: '#0F766E', background: '#F0FDFA' } : undefined}
                                    >
                                        All categories ({totalCount})
                                    </button>
                                    {groupedSections.map(cat => {
                                        const active = dirCategory === cat.key;
                                        return (
                                            <button
                                                key={cat.key}
                                                type="button"
                                                className="dh-button"
                                                aria-pressed={active}
                                                onClick={() => setDirCategory(cat.key)}
                                                style={active ? { fontWeight: 700, borderColor: '#0D9488', color: '#0F766E', background: '#F0FDFA' } : undefined}
                                            >
                                                {cat.label} ({cat.items.length})
                                            </button>
                                        );
                                    })}
                                </div>
                            )}

                            <table className="dh-table soup-table">
                                <thead>
                                    <tr>
                                        {([
                                            ['memoId', 'MEMO ID'],
                                            ['externalId', 'External ID'],
                                        ] as const).map(([key, label]) => !hiddenCols.has(key) && (
                                            <th key={key}>
                                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                                                    <span>{label}</span>
                                                    <button
                                                        type="button"
                                                        title={`Hide ${label} column`}
                                                        aria-label={`Hide ${label} column`}
                                                        onClick={() => toggleCol(key)}
                                                        style={{
                                                            border: 0, background: 'transparent', padding: 1, cursor: 'pointer',
                                                            color: '#94A3B8', display: 'inline-flex', alignItems: 'center',
                                                        }}
                                                    >
                                                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                            <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
                                                            <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
                                                            <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
                                                            <line x1="2" y1="2" x2="22" y2="22" />
                                                        </svg>
                                                    </button>
                                                </span>
                                            </th>
                                        ))}
                                        <th>Document</th>
                                        {([
                                            ['kind', 'Kind'],
                                            ['revision', 'Revision'],
                                            ['releaseDate', 'Release date'],
                                            ['status', 'Status'],
                                            ['source', 'Source'],
                                        ] as const).map(([key, label]) => !hiddenCols.has(key) && (
                                            <th key={key}>
                                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                                                    <span>{label}</span>
                                                    <button
                                                        type="button"
                                                        title={`Hide ${label} column`}
                                                        aria-label={`Hide ${label} column`}
                                                        onClick={() => toggleCol(key)}
                                                        style={{
                                                            border: 0, background: 'transparent', padding: 1, cursor: 'pointer',
                                                            color: '#94A3B8', display: 'inline-flex', alignItems: 'center',
                                                        }}
                                                    >
                                                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                            <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
                                                            <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
                                                            <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
                                                            <line x1="2" y1="2" x2="22" y2="22" />
                                                        </svg>
                                                    </button>
                                                </span>
                                            </th>
                                        ))}
                                        <th style={{ textAlign: 'right', position: 'relative' }}>
                                            <button
                                                type="button"
                                                title="Show or hide columns"
                                                aria-label="Show or hide columns"
                                                aria-expanded={colsOpenSection === 'all'}
                                                onClick={() => setColsOpenSection(cur => cur === 'all' ? null : 'all')}
                                                style={{
                                                    border: 0, background: 'transparent', padding: '3px 5px', cursor: 'pointer',
                                                    color: hiddenCols.size > 0 ? '#0D9488' : '#64748B',
                                                    display: 'inline-flex', alignItems: 'center', gap: 4, borderRadius: 5,
                                                }}
                                            >
                                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                    <rect x="3" y="3" width="18" height="18" rx="2" />
                                                    <path d="M9 3v18M15 3v18" />
                                                </svg>
                                                {hiddenCols.size > 0 && <span style={{ fontSize: 11, fontWeight: 700 }}>{hiddenCols.size}</span>}
                                            </button>
                                            {colsOpenSection === 'all' && (
                                                <div
                                                    style={{
                                                        position: 'absolute', right: 8, top: 'calc(100% + 4px)', zIndex: 40,
                                                        minWidth: 175, padding: '8px 10px', borderRadius: 8,
                                                        background: '#fff', border: '1px solid #E2E8F0', textAlign: 'left',
                                                        boxShadow: '0 10px 24px -6px rgba(15, 23, 42, 0.16)',
                                                        display: 'flex', flexDirection: 'column', gap: 6, fontWeight: 500, textTransform: 'none',
                                                    }}
                                                >
                                                    {([
                                                        ['memoId', 'MEMO ID'],
                                                        ['externalId', 'External ID'],
                                                        ['kind', 'Kind'],
                                                        ['revision', 'Revision'],
                                                        ['releaseDate', 'Release date'],
                                                        ['status', 'Status'],
                                                        ['source', 'Source'],
                                                    ] as const).map(([key, label]) => (
                                                        <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#1E293B', cursor: 'pointer' }}>
                                                            <input
                                                                type="checkbox"
                                                                checked={!hiddenCols.has(key)}
                                                                onChange={() => toggleCol(key)}
                                                            />
                                                            <span>{label}</span>
                                                        </label>
                                                    ))}
                                                </div>
                                            )}
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {visibleSections.map(section => {
                                        const isCollapsed = collapsedSections.has(section.key);
                                        return (
                                            <Fragment key={section.key}>
                                                <tr
                                                    onClick={() => toggleSection(section.key)}
                                                    style={{
                                                        background: '#F8FAFC',
                                                        cursor: 'pointer',
                                                        borderTop: '1px solid #E2E8F0',
                                                    }}
                                                >
                                                    <td colSpan={visibleColCount} style={{ padding: '10px 12px' }}>
                                                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                                                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                                                <svg
                                                                    width="12"
                                                                    height="12"
                                                                    viewBox="0 0 24 24"
                                                                    fill="none"
                                                                    stroke="#64748B"
                                                                    strokeWidth="2.4"
                                                                    strokeLinecap="round"
                                                                    strokeLinejoin="round"
                                                                    aria-hidden="true"
                                                                    style={{ transform: isCollapsed ? 'rotate(-90deg)' : 'none', transition: 'transform 0.12s ease', flexShrink: 0 }}
                                                                >
                                                                    <polyline points="6 9 12 15 18 9" />
                                                                </svg>
                                                                <strong style={{ fontSize: 13.5, fontWeight: 700, color: '#0F172A' }}>{section.label}</strong>
                                                                <span className="soup-badge">{section.ref}</span>
                                                            </div>
                                                            <span className="soup-muted" style={{ fontSize: 12 }}>
                                                                {section.items.length} {section.items.length === 1 ? 'document' : 'documents'}
                                                            </span>
                                                        </div>
                                                    </td>
                                                </tr>
                                                {!isCollapsed && (
                                                    section.items.length > 0 ? (
                                                        section.items.map(row => {
                                                            const sourceBadge = sourceMeta(row.state, !!row.templateId);
                                                            const isReleaseLocked = dirVersion !== 'working';
                                                            const canEditDoc = Boolean(row.docId) && connected && !isReleaseLocked;
                                                            return (
                                                                <tr
                                                                    key={row.id}
                                                                    style={{ cursor: row.docId ? 'pointer' : 'default' }}
                                                                    onClick={() => {
                                                                        if (row.docId) {
                                                                            useModelStore.getState().setActiveView({ type: 'dhf-document', docId: row.docId, initialMode: 'preview' });
                                                                        }
                                                                    }}
                                                                >
                                                                    {!hiddenCols.has('memoId') && <td className="soup-muted"><code>{row.memoId}</code></td>}
                                                                    {!hiddenCols.has('externalId') && <td className="soup-muted"><code>{row.externalId}</code></td>}
                                                                    <td>
                                                                        <strong style={{ fontWeight: 600 }}>{row.title}</strong>
                                                                        {row.templateId && <div className="soup-code">{row.templateId}</div>}
                                                                    </td>
                                                                    {!hiddenCols.has('kind') && <td>{row.kindLabel}</td>}
                                                                    {!hiddenCols.has('revision') && <td className="soup-muted">{row.versionLabel}</td>}
                                                                    {!hiddenCols.has('releaseDate') && <td className="soup-muted">{row.releaseDate}</td>}
                                                                    {!hiddenCols.has('status') && (
                                                                        <td>
                                                                            {row.statusLabel !== '—'
                                                                                ? <span className={statusBadgeClass(row.statusLabel)}>{row.statusLabel}</span>
                                                                                : <span className="soup-muted">—</span>}
                                                                        </td>
                                                                    )}
                                                                    {!hiddenCols.has('source') && <td><span className={sourceBadge.cls}>{sourceBadge.label}</span></td>}
                                                                    <td className="dh-actions">
                                                                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                                                            {row.url && (
                                                                                <a
                                                                                    className="dh-button"
                                                                                    href={row.url}
                                                                                    target="_blank"
                                                                                    rel="noreferrer"
                                                                                    title="Open released document URL"
                                                                                    aria-label={`Open released URL for ${row.title}`}
                                                                                    onClick={e => e.stopPropagation()}
                                                                                    style={{ padding: '5px 7px', display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}
                                                                                >
                                                                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                                                        <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                                                                                        <polyline points="15 3 21 3 21 9" />
                                                                                        <line x1="10" y1="14" x2="21" y2="3" />
                                                                                    </svg>
                                                                                </a>
                                                                            )}
                                                                            <button
                                                                                type="button"
                                                                                className="dh-button"
                                                                                title={row.docId ? 'View document' : 'Inspect document definition'}
                                                                                aria-label={row.docId ? `View ${row.title}` : `Inspect ${row.title}`}
                                                                                onClick={e => {
                                                                                    e.stopPropagation();
                                                                                    if (row.docId) {
                                                                                        useModelStore.getState().setActiveView({ type: 'dhf-document', docId: row.docId, initialMode: 'preview' });
                                                                                    } else {
                                                                                        useModelStore.getState().inspectElement(row.id);
                                                                                    }
                                                                                }}
                                                                                style={{ padding: '5px 7px', display: 'inline-flex', alignItems: 'center' }}
                                                                            >
                                                                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                                                    <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                                                                                    <circle cx="12" cy="12" r="3" />
                                                                                </svg>
                                                                            </button>
                                                                            {canEditDoc && (
                                                                                <button
                                                                                    type="button"
                                                                                    className="dh-button"
                                                                                    title="Edit document"
                                                                                    aria-label={`Edit ${row.title}`}
                                                                                    onClick={e => {
                                                                                        e.stopPropagation();
                                                                                        useModelStore.getState().setActiveView({ type: 'dhf-document', docId: row.docId!, initialMode: 'edit' });
                                                                                    }}
                                                                                    style={{ padding: '5px 7px', display: 'inline-flex', alignItems: 'center' }}
                                                                                >
                                                                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                                                        <path d="M12 20h9" />
                                                                                        <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                                                                                    </svg>
                                                                                </button>
                                                                            )}
                                                                        </div>
                                                                    </td>
                                                                </tr>
                                                            );
                                                        })
                                                    ) : (
                                                        <tr>
                                                            <td colSpan={visibleColCount} className="soup-muted" style={{ padding: '10px 12px 10px 34px', fontSize: 12.5, fontStyle: 'italic' }}>
                                                                No documents in this section yet.
                                                            </td>
                                                        </tr>
                                                    )
                                                )}
                                            </Fragment>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
                {settingsOpen && <Suspense fallback={null}><DhfSettingsPanel onClose={() => setSettingsOpen(false)} /></Suspense>}
                {wizardOpen && (
                    <NewDocumentWizard
                        existingDocs={dhfDocuments}
                        numberingPrefix={dhfSettings.documentNumberingPrefix || 'DOC'}
                        initialSystemId={activeSystemId || undefined}
                        initialVersionId={dirVersion !== 'working' ? dirVersion : undefined}
                        onCreate={specs => {
                            const created = createWorkbenchDocuments(dhfDocuments, dhfSettings.documentNumberingPrefix || 'DOC', specs);
                            created.forEach(useModelStore.getState().addDhfDocument);
                            setWizardOpen(false);
                            if (created[0]) {
                                useModelStore.getState().setActiveView({ type: 'dhf-document', docId: created[0].id, initialMode: 'edit' });
                            }
                        }}
                        onClose={() => setWizardOpen(false)}
                    />
                )}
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
                        inheritedVersion={effectiveVersion(doc, model, dhfSettings, doc.content)}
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

function DocPropertiesBar({ doc, inheritedVersion, onUpdate }: {
    inheritedVersion: string;
    doc: DhfDoc;
    onUpdate: (patch: Partial<Pick<DhfDoc, 'authors' | 'approvers' | 'systemId' | 'versionId' | 'content'>>) => void;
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
            <div style={{ gridColumn: '1 / -1' }}>
                <DocumentScopeFields value={doc} inheritedVersion={inheritedVersion} onChange={onUpdate} allowGlobal={!isDHF(doc.content)} />
            </div>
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
    const rev = effectiveVersion(doc, model, settings, shown);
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
