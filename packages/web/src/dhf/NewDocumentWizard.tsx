// ─── New Document Wizard ──────────────────────────────────────────────────────
//
// Guided workflow for creating DHF documents and reusable project templates:
//   1. Template        — collapsible category → template tree (single pick),
//                        "Show MEMO templates" switch, inline "Copy to project"
//                        action on MEMO templates, plus Blank & New project template
//   2. Template Editor — create or fork a project template in dhf/templates/
//                        from blank, any MEMO template, or an existing project one
//   3. Confirm         — review/edit document title, preview ID, category, system,
//                        and optional "Also save as project template" toggle
//
// Repo templates are listed/read/saved through the dev server (dhf:templates:*).
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useMemo, useRef, useState } from 'react';
import { useModelStore } from '../store/model-store';
import type { DhfDoc } from '../store/model-store';
import { sendDhfTemplatesList, sendDhfTemplateRead, sendDhfTemplateSave } from '../store/ws-client';
import type { DhfRepoTemplateInfo } from '@engine/browser';
import { requestFromServer } from './request-from-server';
import {
    DHF_GROUPS, OTHER_GROUP_COLOR,
    buildCategoriesForWizard, groupColorForLabel, prefixFromTitle,
} from './dhf-groups';
import type { WizardCategory } from './dhf-groups';
import { getBuiltInTemplate } from './built-in-templates';
import { extractFrontmatterScalar, insertMarkdownBlock, slugifyTemplatePath, stripFrontmatterBlock } from './template-utils';
import { kindParents } from '../analysis/kind-hierarchy';
import { isSystemKind } from '../lib/system-grouping';
import { ExplorerFolderRow } from '../components/ExplorerFolderRow';
import { ExplorerTreeRow } from '../components/ExplorerTreeRow';
import { InsertFromModelModal } from './InsertFromModelModal';
import { nextDocumentId } from './workbench-documents';
import { COLOR } from '../styles/tokens';

/** One document the wizard resolved for creation */
export interface NewDocSpec {
    dhf?: boolean;
    title: string;
    prefix: string;
    /** Built-in template id, `repo:<path>`, or `blank` */
    templateId: string;
    groupLabel: string;
    /** System the document belongs to; absent means project-wide. */
    systemId?: string;
    /** Resolved markdown body; null → caller loads the built-in template */
    content: string | null;
}

type ViewMode = 'tree' | 'confirm' | 'template-editor';

type Selection =
    | {
        kind: 'repo';
        path: string;
        title: string;
        categoryId: string;
        categoryLabel: string;
        color: string;
        standard?: string;
    }
    | {
        kind: 'memo';
        templateId: string;
        title: string;
        prefix: string;
        categoryId: string;
        categoryLabel: string;
        color: string;
        standard?: string;
    }
    | { kind: 'blank' };

const MODAL_BG = {
    position: 'fixed' as const, inset: 0, zIndex: 9999,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    background: 'rgba(0,0,0,0.4)',
};
const MODAL = {
    background: '#fff', borderRadius: '12px', padding: '20px',
    width: '580px', maxWidth: '94vw', maxHeight: '680px', display: 'flex', flexDirection: 'column' as const,
    boxShadow: '0 20px 60px rgba(0,0,0,0.2)',
};
const STEP_LABELS = ['Template', 'Confirm'];

function categoryCountLabel(cat: WizardCategory, showMemoTemplates: boolean): string {
    const proj = cat.projectTemplates.length;
    const memo = showMemoTemplates ? cat.memoTemplates.length : 0;
    if (!showMemoTemplates) return `${proj}`;
    if (proj > 0 && memo > 0) return `${proj} project · ${memo} MEMO`;
    if (proj > 0) return `${proj} project`;
    return `${memo} MEMO`;
}

function selectionKey(sel: Selection | null): string | null {
    if (!sel) return null;
    if (sel.kind === 'repo') return `repo:${sel.path}`;
    if (sel.kind === 'memo') return `memo:${sel.templateId}`;
    return sel.kind;
}

function categoryIdForLabel(label: string): string {
    const match = DHF_GROUPS.find(g => g.label.toLowerCase() === label.trim().toLowerCase());
    if (match) return match.id;
    const slug = label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return slug || 'uncategorized';
}

export function NewDocumentWizard({ initialGroupId, existingDocs, numberingPrefix, onCreate, onClose, initialSystemId, initialDHF = true }: {
    initialSystemId?: string;
    initialDHF?: boolean;
    /** Preselect/expand a category (right-click entry) */
    initialGroupId?: string;
    existingDocs: DhfDoc[];
    numberingPrefix: string;
    onCreate: (specs: NewDocSpec[]) => void;
    onClose: () => void;
}) {
    const connected = useModelStore(s => s.connected);
    const showMemoTemplates = useModelStore(s => s.memoTemplates);
    const setShowMemoTemplates = useModelStore(s => s.setMemoTemplates);
    const projectMemoTemplates = useModelStore(s => s.projectMemoTemplates);

    const initialBuiltInGroup = DHF_GROUPS.find(g => g.id === initialGroupId) ?? null;

    const [viewMode, setViewMode] = useState<ViewMode>('tree');
    const [selection, setSelection] = useState<Selection | null>(null);
    const [filterText, setFilterText] = useState('');
    const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set(initialBuiltInGroup ? [initialBuiltInGroup.id] : []));
    const userToggledRef = useRef(false);

    const [repoTemplates, setRepoTemplates] = useState<DhfRepoTemplateInfo[] | null>(null);
    const [repoError, setRepoError] = useState<string | null>(null);
    const [treeStatus, setTreeStatus] = useState<string | null>(null);

    // Confirm step state
    const [titleInput, setTitleInput] = useState('');
    const [categoryInput, setCategoryInput] = useState(initialBuiltInGroup?.label ?? 'Other');
    const [alsoSaveAsTemplate, setAlsoSaveAsTemplate] = useState(false);
    const [creating, setCreating] = useState(false);
    const [createError, setCreateError] = useState<string | null>(null);

    // Create / copy project template editor state
    const [tplStartFrom, setTplStartFrom] = useState<string>('blank');
    const [tplSourceBadge, setTplSourceBadge] = useState<string | null>(null);
    const [tplTitle, setTplTitle] = useState('');
    const [tplCategory, setTplCategory] = useState(initialBuiltInGroup?.label ?? 'Other');
    const [tplStandard, setTplStandard] = useState('');
    const [tplHeader, setTplHeader] = useState('');
    const [tplFooter, setTplFooter] = useState('');
    const [tplBody, setTplBody] = useState('');
    const [tplLoadingSource, setTplLoadingSource] = useState(false);
    const [tplSaving, setTplSaving] = useState(false);
    const [tplError, setTplError] = useState<string | null>(null);
    const [tplInsertTab, setTplInsertTab] = useState<'diagram' | 'interface' | null>(null);
    const tplBodyRef = useRef<HTMLTextAreaElement>(null);

    // A DHF is per-device, and a system-of-systems project has several devices
    // in it. Project-wide is the default because most documents are, and it is
    // the honest answer when the author has not decided.
    const [systemId, setSystemId] = useState(initialSystemId ?? '');
    const [dhf, setDHF] = useState(initialDHF);
    const model = useModelStore(s => s.model);
    const availableOntologies = useModelStore(s => s.availableOntologies);
    const systems = useMemo(() => {
        const parents = kindParents(availableOntologies);
        return Object.values(model?.elements ?? {})
            .filter(element => isSystemKind(element.kind, parents))
            .sort((a, b) => (a.name || a.id).localeCompare(b.name || b.id));
    }, [model, availableOntologies]);

    // Load project templates immediately when connected.
    useEffect(() => {
        if (!connected || repoTemplates !== null) return;
        requestFromServer<DhfRepoTemplateInfo[]>(id => sendDhfTemplatesList(id))
            .then(setRepoTemplates)
            .catch(e => setRepoError(e?.message ?? 'Could not list repository files.'));
    }, [connected, repoTemplates]);

    // Clear a MEMO template selection if the user turns MEMO templates off.
    useEffect(() => {
        if (!showMemoTemplates && selection?.kind === 'memo') {
            setSelection(null);
            setAlsoSaveAsTemplate(false);
        }
    }, [showMemoTemplates, selection]);

    const categories = useMemo(
        () => buildCategoriesForWizard(repoTemplates ?? [], showMemoTemplates),
        [repoTemplates, showMemoTemplates],
    );

    // Reset manual expansion override whenever the toggle flips.
    useEffect(() => {
        userToggledRef.current = false;
    }, [showMemoTemplates]);

    // Default expansion: all categories collapsed unless opened via a right-click on one category.
    useEffect(() => {
        if (userToggledRef.current) return;
        if (initialGroupId && categories.some(c => c.id === initialGroupId)) {
            setExpandedIds(new Set([initialGroupId]));
            return;
        }
        setExpandedIds(new Set());
    }, [categories, showMemoTemplates, initialGroupId]);

    const query = filterText.trim().toLowerCase();

    const visibleCategories = useMemo(() => {
        if (!query) return categories;
        const out: WizardCategory[] = [];
        for (const cat of categories) {
            const catMatches = cat.label.toLowerCase().includes(query);
            if (catMatches) {
                out.push(cat);
                continue;
            }
            const projectTemplates = cat.projectTemplates.filter(t =>
                t.title.toLowerCase().includes(query)
                || t.path.toLowerCase().includes(query)
                || (t.standard?.toLowerCase().includes(query) ?? false),
            );
            const memoTemplates = showMemoTemplates
                ? cat.memoTemplates.filter(t =>
                    t.title.toLowerCase().includes(query)
                    || t.id.toLowerCase().includes(query)
                    || (t.standard?.toLowerCase().includes(query) ?? false),
                )
                : [];
            if (projectTemplates.length > 0 || memoTemplates.length > 0) {
                out.push({ ...cat, projectTemplates, memoTemplates });
            }
        }
        return out;
    }, [categories, query, showMemoTemplates]);

    const categorySuggestions = useMemo(() => {
        const labels = new Set<string>(DHF_GROUPS.map(g => g.label));
        for (const cat of categories) {
            if (cat.id !== 'uncategorized') labels.add(cat.label);
        }
        return [...labels];
    }, [categories]);

    function toggleCategory(id: string) {
        userToggledRef.current = true;
        setExpandedIds(prev => {
            const next = new Set(prev);
            next.has(id) ? next.delete(id) : next.add(id);
            return next;
        });
    }

    function applySelection(next: Selection, advance = false) {
        setSelection(next);
        setAlsoSaveAsTemplate(false);
        setCreateError(null);
        if (next.kind === 'repo' || next.kind === 'memo') {
            setTitleInput(next.title);
            setCategoryInput(next.categoryId === 'uncategorized' ? (initialBuiltInGroup?.label ?? 'Other') : next.categoryLabel);
        } else {
            setTitleInput('Untitled Document');
            setCategoryInput(initialBuiltInGroup?.label ?? 'Other');
        }
        if (advance) setViewMode('confirm');
    }

    function populateFromMemoTemplate(templateId: string, categoryLabelOverride?: string) {
        const group = DHF_GROUPS.find(g => g.templates.some(t => t.id === templateId));
        const info = group?.templates.find(t => t.id === templateId);
        const raw = getBuiltInTemplate(templateId) ?? '';
        const fullStandard = extractFrontmatterScalar(raw, 'standard') ?? info?.standard ?? '';
        const body = stripFrontmatterBlock(raw).replace(/^\r?\n+/, '');
        setTplStartFrom(`memo:${templateId}`);
        setTplSourceBadge(info ? `Starting from MEMO · ${info.title}` : null);
        setTplTitle(info?.title ?? '');
        setTplCategory(categoryLabelOverride ?? group?.label ?? initialBuiltInGroup?.label ?? 'Other');
        setTplStandard(fullStandard);
        setTplHeader(extractFrontmatterScalar(raw, 'header') ?? '');
        setTplFooter(extractFrontmatterScalar(raw, 'footer') ?? '');
        setTplBody(body);
        setTplError(null);
    }

    function openTemplateEditorFromMemo(templateId: string, categoryLabel: string) {
        populateFromMemoTemplate(templateId, categoryLabel);
        setViewMode('template-editor');
    }

    function openBlankTemplateEditor() {
        setTplStartFrom('blank');
        setTplSourceBadge(null);
        setTplTitle('');
        setTplCategory(initialBuiltInGroup?.label ?? 'Other');
        setTplStandard('');
        setTplHeader('');
        setTplFooter('');
        setTplBody('');
        setTplError(null);
        setViewMode('template-editor');
    }

    async function handleStartFromChange(value: string) {
        setTplStartFrom(value);
        setTplError(null);
        if (value === 'blank') {
            setTplSourceBadge(null);
            setTplTitle('');
            setTplCategory(initialBuiltInGroup?.label ?? 'Other');
            setTplStandard('');
            setTplHeader('');
            setTplFooter('');
            setTplBody('');
            return;
        }
        if (value.startsWith('memo:')) {
            populateFromMemoTemplate(value.slice(5));
            return;
        }
        if (value.startsWith('repo:')) {
            const path = value.slice(5);
            const info = repoTemplates?.find(t => t.path === path);
            setTplLoadingSource(true);
            try {
                const raw = await requestFromServer<string>(id => sendDhfTemplateRead(id, path));
                setTplSourceBadge(`Starting from project · ${info?.title ?? path}`);
                setTplTitle(info?.title ? `${info.title} Copy` : '');
                setTplCategory(info?.category?.trim() || initialBuiltInGroup?.label || 'Other');
                setTplStandard(extractFrontmatterScalar(raw, 'standard') ?? info?.standard ?? '');
                setTplHeader(extractFrontmatterScalar(raw, 'header') ?? '');
                setTplFooter(extractFrontmatterScalar(raw, 'footer') ?? '');
                setTplBody(stripFrontmatterBlock(raw).replace(/^\r?\n+/, ''));
            } catch (e: any) {
                setTplError(e?.message ?? 'Could not read project template.');
            } finally {
                setTplLoadingSource(false);
            }
        }
    }

    async function saveTemplateFromEditor(andCreateDocument: boolean) {
        const cleanTitle = tplTitle.trim();
        if (!cleanTitle) return;
        const cleanCategory = tplCategory.trim();
        const cleanStandard = tplStandard.trim();
        const cleanHeader = tplHeader.trim();
        const cleanFooter = tplFooter.trim();
        setTplSaving(true);
        setTplError(null);
        try {
            const saved = await requestFromServer<{ path: string }>(id =>
                sendDhfTemplateSave(
                    id,
                    cleanTitle,
                    tplBody,
                    cleanCategory || undefined,
                    cleanStandard,
                    (cleanHeader || cleanFooter) ? {
                        ...(cleanHeader ? { header: cleanHeader } : {}),
                        ...(cleanFooter ? { footer: cleanFooter } : {}),
                    } : undefined,
                ),
            );
            let refreshed = repoTemplates;
            try {
                refreshed = await requestFromServer<DhfRepoTemplateInfo[]>(id => sendDhfTemplatesList(id));
                setRepoTemplates(refreshed);
            } catch {
                const synthetic: DhfRepoTemplateInfo = {
                    path: saved.path,
                    title: cleanTitle,
                    ...(cleanCategory ? { category: cleanCategory } : {}),
                    ...(cleanStandard ? { standard: cleanStandard } : {}),
                };
                refreshed = [...(repoTemplates ?? []), synthetic];
                setRepoTemplates(refreshed);
            }

            const catId = cleanCategory ? categoryIdForLabel(cleanCategory) : 'uncategorized';
            const catLabel = cleanCategory || 'Uncategorized';
            const catColor = cleanCategory ? groupColorForLabel(cleanCategory) : OTHER_GROUP_COLOR;
            const repoSel: Selection = {
                kind: 'repo',
                path: saved.path,
                title: cleanTitle,
                categoryId: catId,
                categoryLabel: catLabel,
                color: catColor,
                standard: cleanStandard || undefined,
            };

            userToggledRef.current = true;
            setExpandedIds(prev => new Set([...prev, catId]));
            setSelection(repoSel);
            setAlsoSaveAsTemplate(false);
            setTitleInput(cleanTitle);
            setCategoryInput(cleanCategory || initialBuiltInGroup?.label || 'Other');

            if (andCreateDocument) {
                setViewMode('confirm');
            } else {
                setTreeStatus(`Saved ${saved.path}`);
                setViewMode('tree');
            }
        } catch (e: any) {
            setTplError(e?.message ?? 'Could not save template.');
        } finally {
            setTplSaving(false);
        }
    }

    const needsEditableCategory = selection !== null && (
        selection.kind === 'blank'
        || (selection.kind === 'repo' && selection.categoryId === 'uncategorized')
    );

    const resolvedGroupLabel = useMemo(() => {
        if (!selection) return '';
        if (!needsEditableCategory && (selection.kind === 'repo' || selection.kind === 'memo')) {
            return selection.categoryLabel;
        }
        return categoryInput.trim() || 'Other';
    }, [selection, needsEditableCategory, categoryInput]);

    const resolvedColor = useMemo(() => {
        if (!selection) return OTHER_GROUP_COLOR;
        if (!needsEditableCategory && (selection.kind === 'repo' || selection.kind === 'memo')) {
            return selection.color;
        }
        return groupColorForLabel(resolvedGroupLabel);
    }, [selection, needsEditableCategory, resolvedGroupLabel]);

    const finalTitle = titleInput.trim();
    const resolvedPrefix = useMemo(() => {
        if (!selection) return 'DOC';
        if (selection.kind === 'memo') return selection.prefix;
        return prefixFromTitle(finalTitle || selection.kind);
    }, [selection, finalTitle]);

    const previewId = nextDocumentId(existingDocs, numberingPrefix, resolvedPrefix);

    async function handleCreate() {
        if (!selection || !finalTitle) return;
        setCreating(true);
        setCreateError(null);
        try {
            let spec: NewDocSpec;
            if (selection.kind === 'repo') {
                const content = await requestFromServer<string>(id => sendDhfTemplateRead(id, selection.path));
                spec = {
                    title: finalTitle,
                    prefix: resolvedPrefix,
                    templateId: `repo:${selection.path}`,
                    groupLabel: resolvedGroupLabel,
                    systemId: systemId || undefined,
                    content,
                };
            } else if (selection.kind === 'memo') {
                if (alsoSaveAsTemplate && connected) {
                    const raw = getBuiltInTemplate(selection.templateId) ?? '';
                    const fullStandard = extractFrontmatterScalar(raw, 'standard') ?? selection.standard ?? '';
                    const body = stripFrontmatterBlock(raw).replace(/^\r?\n+/, '');
                    const saved = await requestFromServer<{ path: string }>(id =>
                        sendDhfTemplateSave(
                            id,
                            finalTitle,
                            body,
                            resolvedGroupLabel || undefined,
                            fullStandard,
                        ),
                    );
                    spec = {
                        title: finalTitle,
                        prefix: prefixFromTitle(finalTitle),
                        templateId: `repo:${saved.path}`,
                        groupLabel: resolvedGroupLabel,
                        systemId: systemId || undefined,
                        content: body || raw,
                    };
                } else {
                    spec = {
                        title: finalTitle,
                        prefix: resolvedPrefix,
                        templateId: selection.templateId,
                        groupLabel: resolvedGroupLabel,
                        systemId: systemId || undefined,
                        content: null,
                    };
                }
            } else {
                spec = {
                    title: finalTitle,
                    prefix: resolvedPrefix,
                    templateId: 'blank',
                    groupLabel: resolvedGroupLabel,
                    systemId: systemId || undefined,
                    content: `# ${finalTitle}\n\n_[TODO: Add content]_\n`,
                };
            }
            onCreate([initialDHF && dhf ? spec : { ...spec, dhf }]);
        } catch (e: any) {
            setCreateError(e?.message ?? 'Could not create document.');
            setCreating(false);
        }
    }

    const activeSelKey = selectionKey(selection);
    const activeStep = viewMode === 'confirm' ? 1 : 0;
    const canNext = viewMode === 'tree'
        ? selection !== null
        : viewMode === 'confirm'
            ? Boolean(selection && finalTitle && !creating)
            : Boolean(tplTitle.trim() && !tplSaving && !tplLoadingSource);

    return (
        <div style={MODAL_BG} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
            <div style={MODAL}>
                {/* Header + step indicator */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                    <span style={{ fontSize: '14px', fontWeight: 700, color: '#1B3A4B', flex: 1 }}>
                        {viewMode === 'template-editor' ? 'New Project Template' : 'New Document'}
                    </span>
                    <button onClick={onClose} aria-label="Close" style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#9CA3AF', fontSize: '18px', lineHeight: 1 }}>×</button>
                </div>

                {viewMode !== 'template-editor' ? (
                    <div style={{ display: 'flex', gap: '6px', marginBottom: '12px' }}>
                        {STEP_LABELS.map((label, i) => (
                            <div key={label} style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', fontWeight: i === activeStep ? 700 : 500, color: i === activeStep ? '#1B3A4B' : i < activeStep ? '#059669' : '#9CA3AF' }}>
                                <span style={{
                                    width: '16px', height: '16px', borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                                    fontSize: '9px', fontWeight: 700, color: '#fff',
                                    background: i === activeStep ? '#1B3A4B' : i < activeStep ? '#059669' : '#D1D5DB',
                                }}>{i < activeStep ? '✓' : i + 1}</span>
                                {label}
                                {i < STEP_LABELS.length - 1 && <span style={{ color: '#D1D5DB' }}>—</span>}
                            </div>
                        ))}
                    </div>
                ) : (
                    <div style={{ fontSize: '11px', color: '#6B7280', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span>Create or fork a reusable template in <code style={{ background: '#F3F4F6', padding: '0 4px', borderRadius: '3px' }}>dhf/templates/</code></span>
                        {tplSourceBadge && (
                            <span style={{ fontSize: '10px', fontWeight: 600, padding: '1px 7px', borderRadius: '999px', background: '#EFF6FF', color: '#1D4ED8' }}>
                                {tplSourceBadge}
                            </span>
                        )}
                    </div>
                )}

                {/* ── Step 1: Template Tree ── */}
                {viewMode === 'tree' && (
                    <>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
                            <input
                                value={filterText}
                                onChange={e => setFilterText(e.target.value)}
                                placeholder="Search templates or categories…"
                                style={{
                                    flex: 1, padding: '6px 10px', border: '1px solid #E5E7EB', borderRadius: '6px',
                                    fontSize: '12px', color: '#1B3A4B', outline: 'none',
                                }}
                            />
                            <div
                                title={projectMemoTemplates ? 'Toggle built-in MEMO templates (saved in memo.user.yaml)' : 'Hidden by default in memo.package.yaml; toggle to override for yourself'}
                                style={{ display: 'flex', alignItems: 'center', gap: '6px', whiteSpace: 'nowrap', userSelect: 'none' }}
                            >
                                <button
                                    type="button"
                                    role="switch"
                                    aria-label="Show MEMO templates"
                                    aria-checked={showMemoTemplates}
                                    onClick={() => setShowMemoTemplates(!showMemoTemplates)}
                                    style={{
                                        width: '36px', height: '20px', borderRadius: '10px', border: 0, padding: '2px',
                                        cursor: 'pointer',
                                        background: showMemoTemplates ? COLOR.accent : '#D1D5DB',
                                        display: 'flex', justifyContent: showMemoTemplates ? 'flex-end' : 'flex-start',
                                        transition: 'background 120ms',
                                    }}
                                >
                                    <span style={{ width: '16px', height: '16px', borderRadius: '50%', background: '#fff', boxShadow: '0 1px 2px rgba(0,0,0,0.25)' }} />
                                </button>
                                <span
                                    onClick={() => setShowMemoTemplates(!showMemoTemplates)}
                                    style={{ fontSize: '12px', color: '#4B5563', cursor: 'pointer' }}
                                >
                                    Show MEMO templates
                                </span>
                            </div>
                        </div>

                        {treeStatus && (
                            <div style={{
                                marginBottom: '8px', padding: '6px 10px', borderRadius: '6px',
                                background: '#ECFDF5', border: '1px solid #A7F3D0', color: '#065F46',
                                fontSize: '11px', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                            }}>
                                <span>{treeStatus}</span>
                                <button type="button" onClick={() => setTreeStatus(null)} aria-label="Dismiss status"
                                    style={{ background: 'none', border: 'none', color: '#065F46', cursor: 'pointer', fontSize: '12px', lineHeight: 1 }}>×</button>
                            </div>
                        )}

                        <div role="tree" aria-label="Document templates" style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '2px', minHeight: '220px' }}>
                            {connected && repoError && <Note text={repoError} error />}
                            {connected && !repoError && repoTemplates === null && !showMemoTemplates && (
                                <Note text="Loading project templates…" />
                            )}
                            {!connected && !showMemoTemplates && (
                                <Note text="Dev server not connected — project templates unavailable." />
                            )}

                            {visibleCategories.length === 0 && !(connected && repoTemplates === null && !showMemoTemplates) && (
                                <Note
                                    text={
                                        query
                                            ? 'No templates match your search.'
                                            : showMemoTemplates
                                                ? 'No templates available.'
                                                : 'No project templates found in dhf/templates/. Toggle “Show MEMO templates” above, or choose Blank document / New project template below.'
                                    }
                                />
                            )}

                            {visibleCategories.map(cat => {
                                const isExpanded = query.length > 0 || expandedIds.has(cat.id);
                                const totalCount = cat.projectTemplates.length + (showMemoTemplates ? cat.memoTemplates.length : 0);
                                return (
                                    <div key={cat.id}>
                                        <ExplorerFolderRow
                                            id={`cat:${cat.id}`}
                                            label={cat.label}
                                            color={cat.color}
                                            count={totalCount}
                                            countTitle={categoryCountLabel(cat, showMemoTemplates)}
                                            expanded={isExpanded}
                                            heading
                                            onToggle={() => toggleCategory(cat.id)}
                                        />

                                        {isExpanded && (
                                            <div role="group" style={{ display: 'flex', flexDirection: 'column', gap: '1px' }}>
                                                {cat.projectTemplates.map(t => {
                                                    const sel: Selection = {
                                                        kind: 'repo',
                                                        path: t.path,
                                                        title: t.title,
                                                        categoryId: cat.id,
                                                        categoryLabel: cat.label,
                                                        color: cat.color,
                                                        standard: t.standard,
                                                    };
                                                    return (
                                                        <TreeTemplateRow
                                                            key={`repo:${t.path}`}
                                                            id={`repo:${t.path}`}
                                                            title={t.title}
                                                            standard={t.standard?.split(':')[0]?.trim()}
                                                            badge="Project"
                                                            color={cat.color}
                                                            selected={activeSelKey === `repo:${t.path}`}
                                                            onSelect={advance => applySelection(sel, advance)}
                                                        />
                                                    );
                                                })}
                                                {showMemoTemplates && cat.memoTemplates.map(t => {
                                                    const sel: Selection = {
                                                        kind: 'memo',
                                                        templateId: t.id,
                                                        title: t.title,
                                                        prefix: t.prefix,
                                                        categoryId: cat.id,
                                                        categoryLabel: cat.label,
                                                        color: cat.color,
                                                        standard: t.standard,
                                                    };
                                                    return (
                                                        <TreeTemplateRow
                                                            key={`memo:${t.id}`}
                                                            id={`memo:${t.id}`}
                                                            title={t.title}
                                                            standard={t.standard}
                                                            badge="MEMO"
                                                            color={cat.color}
                                                            selected={activeSelKey === `memo:${t.id}`}
                                                            onSelect={advance => applySelection(sel, advance)}
                                                            onCopyToProject={() => openTemplateEditorFromMemo(t.id, cat.label)}
                                                            copyDisabled={!connected}
                                                        />
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>

                        {/* Compact footer options for Blank & New project template */}
                        <div style={{ borderTop: '1px solid #E5E7EB', marginTop: '10px', paddingTop: '8px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                            <SingleOptionRow
                                label="Blank document"
                                sub="Start from an empty page"
                                color={OTHER_GROUP_COLOR}
                                selected={activeSelKey === 'blank'}
                                onClick={() => applySelection({ kind: 'blank' })}
                                onDoubleClick={() => applySelection({ kind: 'blank' }, true)}
                            />
                            <SingleOptionRow
                                label="New project template"
                                sub="Start blank or from a MEMO template →"
                                color={OTHER_GROUP_COLOR}
                                selected={false}
                                disabled={!connected}
                                disabledNote={!connected ? 'server unavailable' : undefined}
                                onClick={openBlankTemplateEditor}
                                onDoubleClick={openBlankTemplateEditor}
                            />
                        </div>
                    </>
                )}

                {/* ── Template Editor (create or fork a project template) ── */}
                {viewMode === 'template-editor' && (
                    <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: '#374151' }}>
                            <span style={{ width: '82px', flexShrink: 0 }}>Start from</span>
                            <select
                                aria-label="Start from"
                                value={tplStartFrom}
                                onChange={e => void handleStartFromChange(e.target.value)}
                                disabled={tplSaving || tplLoadingSource}
                                style={{ flex: 1, padding: '5px 8px', border: '1px solid #E5E7EB', borderRadius: '5px', fontSize: '12px', color: '#1B3A4B', background: '#fff' }}
                            >
                                <option value="blank">Blank template</option>
                                {(repoTemplates ?? []).length > 0 && (
                                    <optgroup label="Project templates">
                                        {(repoTemplates ?? []).map(t => (
                                            <option key={t.path} value={`repo:${t.path}`}>{t.title}</option>
                                        ))}
                                    </optgroup>
                                )}
                                {DHF_GROUPS.map(g => (
                                    <optgroup key={g.id} label={`MEMO · ${g.label}`}>
                                        {g.templates.map(t => (
                                            <option key={t.id} value={`memo:${t.id}`}>{t.title}</option>
                                        ))}
                                    </optgroup>
                                ))}
                            </select>
                        </label>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: '#374151' }}>
                                <span style={{ width: '82px', flexShrink: 0 }}>Template title</span>
                                <input
                                    aria-label="Template title"
                                    value={tplTitle}
                                    onChange={e => setTplTitle(e.target.value)}
                                    placeholder="e.g. Software Architecture Specification"
                                    autoFocus
                                    style={{ flex: 1, padding: '5px 8px', border: '1px solid #E5E7EB', borderRadius: '5px', fontSize: '12px', color: '#1B3A4B', outline: 'none' }}
                                />
                            </label>
                            <div style={{ marginLeft: '90px', fontSize: '10px', fontFamily: 'monospace', color: '#6B7280' }}>
                                File: {slugifyTemplatePath(tplTitle)}
                            </div>
                        </div>

                        <div style={{ display: 'flex', gap: '8px' }}>
                            <label style={{ flex: 1, display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: '#374151' }}>
                                <span style={{ width: '82px', flexShrink: 0 }}>Category</span>
                                <input
                                    aria-label="Template category"
                                    list="dhf-template-editor-categories"
                                    value={tplCategory}
                                    onChange={e => setTplCategory(e.target.value)}
                                    placeholder="e.g. Architecture & Design"
                                    style={{ flex: 1, padding: '5px 8px', border: '1px solid #E5E7EB', borderRadius: '5px', fontSize: '12px', color: '#1B3A4B', outline: 'none' }}
                                />
                                <datalist id="dhf-template-editor-categories">
                                    {categorySuggestions.map(label => <option key={label} value={label} />)}
                                </datalist>
                            </label>
                        </div>

                        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: '#374151' }}>
                            <span style={{ width: '82px', flexShrink: 0 }}>Standard</span>
                            <input
                                aria-label="Template standard"
                                value={tplStandard}
                                onChange={e => setTplStandard(e.target.value)}
                                placeholder="Optional, e.g. IEC 62304:2006+AMD1:2015"
                                style={{ flex: 1, padding: '5px 8px', border: '1px solid #E5E7EB', borderRadius: '5px', fontSize: '12px', color: '#1B3A4B', outline: 'none' }}
                            />
                        </label>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                            <label style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontSize: '11px', color: '#374151' }}>
                                <span>Page header (optional override)</span>
                                <input
                                    aria-label="Template page header"
                                    value={tplHeader}
                                    onChange={e => setTplHeader(e.target.value)}
                                    placeholder="Inherits from DHF Global Settings"
                                    style={{ padding: '5px 8px', border: '1px solid #E5E7EB', borderRadius: '5px', fontSize: '11px', fontFamily: 'monospace', color: '#1B3A4B', outline: 'none' }}
                                />
                            </label>
                            <label style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontSize: '11px', color: '#374151' }}>
                                <span>Page footer (optional override)</span>
                                <input
                                    aria-label="Template page footer"
                                    value={tplFooter}
                                    onChange={e => setTplFooter(e.target.value)}
                                    placeholder="Inherits from DHF Global Settings"
                                    style={{ padding: '5px 8px', border: '1px solid #E5E7EB', borderRadius: '5px', fontSize: '11px', fontFamily: 'monospace', color: '#1B3A4B', outline: 'none' }}
                                />
                            </label>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                <label style={{ fontSize: '12px', color: '#374151' }}>Template Markdown</label>
                                {model && (
                                    <button
                                        type="button"
                                        onClick={() => setTplInsertTab('diagram')}
                                        style={{
                                            padding: '2px 8px', borderRadius: '5px', border: '1px solid #D1D5DB',
                                            background: '#fff', color: '#1B3A4B', fontSize: '11px', fontWeight: 600, cursor: 'pointer',
                                        }}
                                    >
                                        + Insert diagram / interface…
                                    </button>
                                )}
                            </div>
                            <textarea
                                ref={tplBodyRef}
                                aria-label="Template Markdown"
                                value={tplBody}
                                onChange={e => setTplBody(e.target.value)}
                                placeholder="Template Markdown (headings, instructions, and memo-query blocks)"
                                rows={9}
                                disabled={tplLoadingSource}
                                style={{
                                    padding: '8px 10px', border: '1px solid #D1D5DB', borderRadius: '6px',
                                    fontSize: '11px', fontFamily: 'monospace', color: '#1B3A4B',
                                    outline: 'none', resize: 'vertical', lineHeight: '1.5',
                                }}
                            />
                        </div>

                        {tplLoadingSource && <Note text="Loading template content…" />}
                        {tplError && <Note text={tplError} error />}
                    </div>
                )}

                {/* ── Step 2: Confirm ── */}
                {viewMode === 'confirm' && selection && (
                    <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        <div style={{ fontSize: '12px', color: '#6B7280' }}>
                            Document will be saved to <code style={{ background: '#F3F4F6', padding: '0 4px', borderRadius: '3px', fontSize: '11px' }}>dhf/documents/</code>:
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 10px', border: '1px solid #E5E7EB', borderRadius: '6px' }}>
                            <span style={{ fontSize: '11px', fontFamily: 'monospace', fontWeight: 700, color: resolvedColor, whiteSpace: 'nowrap' }}>{previewId}</span>
                            <input
                                aria-label="Document title"
                                value={titleInput}
                                onChange={e => setTitleInput(e.target.value)}
                                placeholder="Document title"
                                autoFocus
                                style={{ flex: 1, padding: '4px 8px', border: '1px solid #E5E7EB', borderRadius: '5px', fontSize: '12px', color: '#1B3A4B', outline: 'none' }}
                            />
                            <span style={{ fontSize: '10px', color: '#9CA3AF', whiteSpace: 'nowrap' }}>
                                {selection.kind === 'blank' ? 'Blank' : selection.kind === 'repo' ? 'Project' : 'MEMO'}
                            </span>
                        </div>

                        {needsEditableCategory ? (
                            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: '#374151' }}>
                                <span style={{ width: '64px', flexShrink: 0 }}>Category</span>
                                <input
                                    aria-label="Category"
                                    list="dhf-wizard-categories"
                                    value={categoryInput}
                                    onChange={e => setCategoryInput(e.target.value)}
                                    placeholder="Category name, e.g. Clinical"
                                    style={{ flex: 1, padding: '5px 8px', border: '1px solid #E5E7EB', borderRadius: '5px', fontSize: '12px', color: '#1B3A4B', outline: 'none' }}
                                />
                                <datalist id="dhf-wizard-categories">
                                    {categorySuggestions.map(label => <option key={label} value={label} />)}
                                </datalist>
                            </label>
                        ) : (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: '#374151' }}>
                                <span style={{ width: '64px', flexShrink: 0 }}>Category</span>
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '3px 8px', borderRadius: '999px', background: `${resolvedColor}15`, color: '#1B3A4B', fontSize: '12px', fontWeight: 500 }}>
                                    <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: resolvedColor }} />
                                    {resolvedGroupLabel}
                                </span>
                            </div>
                        )}

                        {/* A DHF belongs to a device. Offered whenever the model
                            has systems in it; a single-system project can leave
                            it project-wide and see no grouping at all. */}
                        <label className="flex items-center gap-2">
                            <input type="checkbox" checked={dhf} onChange={e => setDHF(e.target.checked)} />
                            Include in design history file (DHF)
                        </label>
                        {systems.length > 0 && (
                            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: '#374151' }}>
                                <span style={{ width: '64px', flexShrink: 0 }}>System</span>
                                <select
                                    value={systemId}
                                    onChange={e => setSystemId(e.target.value)}
                                    style={{ flex: 1, padding: '5px 8px', border: '1px solid #E5E7EB', borderRadius: '5px', fontSize: '12px', color: '#1B3A4B', background: '#fff' }}
                                >
                                    <option value="">Global — model-wide</option>
                                    {initialSystemId && !systems.some(el => el.id === initialSystemId) &&
                                        <option value={initialSystemId}>{model?.elements[initialSystemId]?.name ?? initialSystemId}</option>}
                                    {systems.map(system => (
                                        <option key={system.id} value={system.id}>{system.name || system.id}</option>
                                    ))}
                                </select>
                            </label>
                        )}

                        {selection.kind === 'memo' && connected && (
                            <div style={{
                                marginTop: '2px', padding: '8px 10px', borderRadius: '6px',
                                border: '1px solid #E5E7EB', background: '#F9FAFB',
                                display: 'flex', flexDirection: 'column', gap: '4px',
                            }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                    <button
                                        type="button"
                                        role="switch"
                                        aria-label="Also save as project template"
                                        aria-checked={alsoSaveAsTemplate}
                                        onClick={() => setAlsoSaveAsTemplate(v => !v)}
                                        style={{
                                            width: '34px', height: '18px', borderRadius: '9px', border: 0, padding: '2px',
                                            cursor: 'pointer', flexShrink: 0,
                                            background: alsoSaveAsTemplate ? COLOR.accent : '#D1D5DB',
                                            display: 'flex', justifyContent: alsoSaveAsTemplate ? 'flex-end' : 'flex-start',
                                            transition: 'background 120ms',
                                        }}
                                    >
                                        <span style={{ width: '14px', height: '14px', borderRadius: '50%', background: '#fff', boxShadow: '0 1px 2px rgba(0,0,0,0.25)' }} />
                                    </button>
                                    <span
                                        onClick={() => setAlsoSaveAsTemplate(v => !v)}
                                        style={{ fontSize: '12px', fontWeight: 500, color: '#1B3A4B', cursor: 'pointer' }}
                                    >
                                        Also save as project template
                                    </span>
                                </div>
                                <div style={{ marginLeft: '42px', fontSize: '10px', color: '#6B7280', fontFamily: alsoSaveAsTemplate ? 'monospace' : 'inherit' }}>
                                    {alsoSaveAsTemplate
                                        ? `Creates ${slugifyTemplatePath(finalTitle || selection.title)} and binds this document to it`
                                        : 'Copy this MEMO template into dhf/templates/ so the team can customize and reuse it'}
                                </div>
                            </div>
                        )}

                        {createError && <Note text={createError} error />}
                    </div>
                )}

                {/* ── Footer ── */}
                <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '16px' }}>
                    {viewMode !== 'tree' && (
                        <button type="button" onClick={() => setViewMode('tree')} disabled={creating || tplSaving}
                            style={{ padding: '7px 14px', borderRadius: '6px', border: '1px solid #E5E7EB', background: '#fff', fontSize: '13px', cursor: 'pointer', color: '#374151', marginRight: 'auto' }}>
                            ← Back
                        </button>
                    )}
                    <button type="button" onClick={onClose}
                        style={{ padding: '7px 14px', borderRadius: '6px', border: '1px solid #E5E7EB', background: '#fff', fontSize: '13px', cursor: 'pointer', color: '#374151' }}>
                        Cancel
                    </button>
                    {viewMode === 'tree' && (
                        <button type="button" onClick={() => setViewMode('confirm')} disabled={!canNext}
                            style={{
                                padding: '7px 16px', borderRadius: '6px', border: 'none',
                                background: canNext ? '#1B3A4B' : '#E5E7EB', color: canNext ? '#fff' : '#9CA3AF',
                                fontSize: '13px', fontWeight: 600, cursor: canNext ? 'pointer' : 'default',
                            }}>
                            Next →
                        </button>
                    )}
                    {viewMode === 'template-editor' && (
                        <>
                            <button type="button" onClick={() => void saveTemplateFromEditor(false)} disabled={!canNext}
                                style={{
                                    padding: '7px 14px', borderRadius: '6px',
                                    border: `1px solid ${canNext ? '#1B3A4B' : '#E5E7EB'}`,
                                    background: '#fff', color: canNext ? '#1B3A4B' : '#9CA3AF',
                                    fontSize: '13px', fontWeight: 600, cursor: canNext ? 'pointer' : 'default',
                                }}>
                                {tplSaving ? 'Saving…' : 'Save Template'}
                            </button>
                            <button type="button" onClick={() => void saveTemplateFromEditor(true)} disabled={!canNext}
                                style={{
                                    padding: '7px 16px', borderRadius: '6px', border: 'none',
                                    background: canNext ? '#1B3A4B' : '#E5E7EB', color: canNext ? '#fff' : '#9CA3AF',
                                    fontSize: '13px', fontWeight: 600, cursor: canNext ? 'pointer' : 'default',
                                }}>
                                {tplSaving ? 'Saving…' : 'Save & Create Document →'}
                            </button>
                        </>
                    )}
                    {viewMode === 'confirm' && (
                        <button type="button" onClick={handleCreate} disabled={!canNext}
                            style={{
                                padding: '7px 16px', borderRadius: '6px', border: 'none',
                                background: canNext ? resolvedColor : '#E5E7EB', color: canNext ? '#fff' : '#9CA3AF',
                                fontSize: '13px', fontWeight: 600, cursor: canNext ? 'pointer' : 'default',
                            }}>
                            {creating ? 'Creating…' : 'Create'}
                        </button>
                    )}
                </div>
            </div>
            {tplInsertTab && (
                <InsertFromModelModal
                    model={model}
                    initialTab={tplInsertTab}
                    onInsert={md => {
                        const el = tplBodyRef.current;
                        const { value, caret } = insertMarkdownBlock(tplBody, md, el);
                        setTplBody(value);
                        setTplInsertTab(null);
                        if (el) {
                            requestAnimationFrame(() => {
                                el.focus();
                                el.setSelectionRange(caret, caret);
                            });
                        }
                    }}
                    onClose={() => setTplInsertTab(null)}
                />
            )}
        </div>
    );
}

// ─── Small presentational pieces ──────────────────────────────────────────────

function RadioDot({ selected, color }: { selected: boolean; color: string }) {
    return (
        <span style={{
            width: '14px', height: '14px', borderRadius: '50%', flexShrink: 0,
            border: `1.5px solid ${selected ? color : '#D1D5DB'}`,
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            background: '#fff',
        }}>
            {selected && <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: color }} />}
        </span>
    );
}

function TreeTemplateRow({ id, title, standard, badge, color, selected, onSelect, onCopyToProject, copyDisabled }: {
    id: string; title: string; standard?: string; badge: 'Project' | 'MEMO';
    color: string; selected: boolean; onSelect: (advance: boolean) => void;
    onCopyToProject?: () => void; copyDisabled?: boolean;
}) {
    return (
        <ExplorerTreeRow
            id={id}
            label={title}
            ariaLabel={title}
            depth={1}
            hasChildren={false}
            expanded={false}
            selected={selected}
            color={color}
            icon={<RadioDot selected={selected} color={color} />}
            onClick={event => onSelect(event.detail >= 2)}
            trailing={(
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginLeft: 'auto', flexShrink: 0 }}>
                    {standard && (
                        <span style={{ fontSize: '10px', fontFamily: 'monospace', color: '#9CA3AF', whiteSpace: 'nowrap' }}>
                            {standard}
                        </span>
                    )}
                    <span style={{
                        fontSize: '10px', fontWeight: 600, padding: '1px 6px', borderRadius: '999px', whiteSpace: 'nowrap',
                        background: badge === 'Project' ? '#ECFDF5' : '#F3F4F6',
                        color: badge === 'Project' ? '#047857' : '#6B7280',
                    }}>
                        {badge}
                    </span>
                </span>
            )}
            tools={onCopyToProject ? (
                <button
                    type="button"
                    className={selected ? 'ex-row-keep' : undefined}
                    aria-label={`Copy ${title} as project template`}
                    title={copyDisabled ? 'Connect dev server to create project templates' : 'Copy and customize as a reusable project template in dhf/templates/'}
                    disabled={copyDisabled}
                    onClick={e => {
                        e.stopPropagation();
                        if (!copyDisabled) onCopyToProject();
                    }}
                    style={{
                        padding: '2px 7px', borderRadius: '4px', border: '1px solid #D1D5DB',
                        background: '#fff', color: '#1B3A4B', fontSize: '10px', fontWeight: 600,
                        cursor: copyDisabled ? 'not-allowed' : 'pointer', whiteSpace: 'nowrap',
                        opacity: copyDisabled ? 0.5 : 1,
                    }}
                >
                    Copy to project
                </button>
            ) : undefined}
        />
    );
}

function SingleOptionRow({ label, sub, color, selected, disabled, disabledNote, onClick, onDoubleClick }: {
    label: string; sub: string; color: string; selected: boolean;
    disabled?: boolean; disabledNote?: string; onClick: () => void; onDoubleClick: () => void;
}) {
    return (
        <button
            type="button"
            disabled={disabled}
            onClick={() => !disabled && onClick()}
            onDoubleClick={() => !disabled && onDoubleClick()}
            style={{
                width: '100%', display: 'flex', alignItems: 'center', gap: '8px',
                padding: '6px 8px', borderRadius: '6px', border: 'none',
                background: selected ? `${color}15` : 'transparent',
                cursor: disabled ? 'not-allowed' : 'pointer', textAlign: 'left',
                opacity: disabled ? 0.45 : 1,
            }}
        >
            <RadioDot selected={selected} color={color} />
            <span style={{ fontSize: '13px', color: '#1B3A4B', fontWeight: selected ? 600 : 500 }}>{label}</span>
            <span style={{ marginLeft: 'auto', fontSize: '11px', color: '#9CA3AF' }}>
                {disabled && disabledNote ? disabledNote : sub}
            </span>
        </button>
    );
}

function Note({ text, error }: { text: string; error?: boolean }) {
    return (
        <div style={{ fontSize: '11px', color: error ? '#DC2626' : '#9CA3AF', fontStyle: 'italic', padding: '6px 8px' }}>
            {text}
        </div>
    );
}
