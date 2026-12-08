// ─── New Document Wizard ──────────────────────────────────────────────────────
//
// Guided two-step flow for creating a DHF document:
//   1. Template — collapsible category → template tree (single selection) with
//                 a "Show MEMO templates" toggle switch, plus Blank document
//                 and New project template options
//   2. Confirm  — review/edit document title, preview ID, category, and system
//
// Repo templates are listed/read through the dev server (dhf:templates:*).
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useMemo, useRef, useState } from 'react';
import { useModelStore } from '../store/model-store';
import type { DhfDoc } from '../store/model-store';
import { sendDhfTemplatesList, sendDhfTemplateRead, sendDhfTemplateSave } from '../store/ws-client';
import type { DhfRepoTemplateInfo } from '@memoarchitect/tools/browser';
import {
    DHF_GROUPS, OTHER_GROUP_COLOR,
    buildCategoriesForWizard, groupColorForLabel, prefixFromTitle,
} from './dhf-groups';
import type { WizardCategory } from './dhf-groups';
import { kindParents } from '../analysis/kind-hierarchy';
import { isSystemKind } from '../lib/system-grouping';
import { ExplorerFolderRow } from '../components/ExplorerFolderRow';
import { ExplorerTreeRow } from '../components/ExplorerTreeRow';
import { COLOR } from '../styles/tokens';

/** One document the wizard resolved for creation */
export interface NewDocSpec {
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
    | { kind: 'blank' }
    | { kind: 'new-template' };

const MODAL_BG = {
    position: 'fixed' as const, inset: 0, zIndex: 9999,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    background: 'rgba(0,0,0,0.4)',
};
const MODAL = {
    background: '#fff', borderRadius: '12px', padding: '20px',
    width: '560px', maxWidth: '94vw', maxHeight: '660px', display: 'flex', flexDirection: 'column' as const,
    boxShadow: '0 20px 60px rgba(0,0,0,0.2)',
};
const STEP_LABELS = ['Template', 'Confirm'];

function requestFromServer<T>(send: (requestId: string) => void, timeoutMs = 10000): Promise<T> {
    const { registerLlmRequest } = useModelStore.getState();
    const requestId = `dhf-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    return new Promise<T>((resolve, reject) => {
        registerLlmRequest(requestId, resolve, reject);
        send(requestId);
        setTimeout(() => reject(new Error('Request timed out.')), timeoutMs);
    });
}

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

export function NewDocumentWizard({ initialGroupId, existingDocs, numberingPrefix, onCreate, onClose }: {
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

    const [step, setStep] = useState(0);
    const [selection, setSelection] = useState<Selection | null>(null);
    const [filterText, setFilterText] = useState('');
    const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set(initialBuiltInGroup ? [initialBuiltInGroup.id] : []));
    const userToggledRef = useRef(false);

    const [repoTemplates, setRepoTemplates] = useState<DhfRepoTemplateInfo[] | null>(null);
    const [repoError, setRepoError] = useState<string | null>(null);

    const [titleInput, setTitleInput] = useState('');
    const [categoryInput, setCategoryInput] = useState(initialBuiltInGroup?.label ?? 'Other');
    const [newTemplateContent, setNewTemplateContent] = useState('');
    const [creating, setCreating] = useState(false);
    const [createError, setCreateError] = useState<string | null>(null);

    // A DHF is per-device, and a system-of-systems project has several devices
    // in it. Project-wide is the default because most documents are, and it is
    // the honest answer when the author has not decided.
    const [systemId, setSystemId] = useState<string>('');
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

    // Default expansion: right-clicked category if present; else all categories when
    // showing project templates only; else categories containing project templates (or first).
    useEffect(() => {
        if (userToggledRef.current) return;
        if (initialGroupId && categories.some(c => c.id === initialGroupId)) {
            setExpandedIds(new Set([initialGroupId]));
            return;
        }
        if (!showMemoTemplates) {
            setExpandedIds(new Set(categories.map(c => c.id)));
            return;
        }
        const withProject = categories.filter(c => c.projectTemplates.length > 0).map(c => c.id);
        if (withProject.length > 0) {
            setExpandedIds(new Set(withProject));
        } else if (categories.length > 0) {
            setExpandedIds(new Set([categories[0].id]));
        } else {
            setExpandedIds(new Set());
        }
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
        setCreateError(null);
        if (next.kind === 'repo' || next.kind === 'memo') {
            setTitleInput(next.title);
            setCategoryInput(next.categoryId === 'uncategorized' ? (initialBuiltInGroup?.label ?? 'Other') : next.categoryLabel);
        } else if (next.kind === 'blank') {
            setTitleInput('Untitled Document');
            setCategoryInput(initialBuiltInGroup?.label ?? 'Other');
        } else {
            setTitleInput('Custom Template');
            setCategoryInput(initialBuiltInGroup?.label ?? 'Other');
        }
        if (advance) setStep(1);
    }

    const needsEditableCategory = selection !== null && (
        selection.kind === 'blank'
        || selection.kind === 'new-template'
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

    const previewId = useMemo(() => {
        const idPrefix = `${numberingPrefix}-${resolvedPrefix}-`;
        const already = existingDocs.filter(doc => doc.id.startsWith(idPrefix)).length;
        return `${idPrefix}${String(already + 1).padStart(3, '0')}`;
    }, [numberingPrefix, resolvedPrefix, existingDocs]);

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
                spec = {
                    title: finalTitle,
                    prefix: resolvedPrefix,
                    templateId: selection.templateId,
                    groupLabel: resolvedGroupLabel,
                    systemId: systemId || undefined,
                    content: null,
                };
            } else if (selection.kind === 'new-template') {
                const templateBody = newTemplateContent.trim() || `# ${finalTitle}\n\n_[TODO: Add template content]_\n`;
                const saved = await requestFromServer<{ path: string }>(id =>
                    sendDhfTemplateSave(id, finalTitle, templateBody, resolvedGroupLabel),
                );
                spec = {
                    title: finalTitle,
                    prefix: resolvedPrefix,
                    templateId: `repo:${saved.path}`,
                    groupLabel: resolvedGroupLabel,
                    systemId: systemId || undefined,
                    content: templateBody,
                };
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
            onCreate([spec]);
        } catch (e: any) {
            setCreateError(e?.message ?? 'Could not read template.');
            setCreating(false);
        }
    }

    const activeSelKey = selectionKey(selection);
    const canNext = step === 0 ? selection !== null : Boolean(selection && finalTitle && !creating);

    return (
        <div style={MODAL_BG} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
            <div style={MODAL}>
                {/* Header + step indicator */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                    <span style={{ fontSize: '14px', fontWeight: 700, color: '#1B3A4B', flex: 1 }}>New Document</span>
                    <button onClick={onClose} aria-label="Close" style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#9CA3AF', fontSize: '18px', lineHeight: 1 }}>×</button>
                </div>
                <div style={{ display: 'flex', gap: '6px', marginBottom: '12px' }}>
                    {STEP_LABELS.map((label, i) => (
                        <div key={label} style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', fontWeight: i === step ? 700 : 500, color: i === step ? '#1B3A4B' : i < step ? '#059669' : '#9CA3AF' }}>
                            <span style={{
                                width: '16px', height: '16px', borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                                fontSize: '9px', fontWeight: 700, color: '#fff',
                                background: i === step ? '#1B3A4B' : i < step ? '#059669' : '#D1D5DB',
                            }}>{i < step ? '✓' : i + 1}</span>
                            {label}
                            {i < STEP_LABELS.length - 1 && <span style={{ color: '#D1D5DB' }}>—</span>}
                        </div>
                    ))}
                </div>

                {/* ── Step 1: Template Tree ── */}
                {step === 0 && (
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
                                sub="Save in dhf/templates/ and create document"
                                color={OTHER_GROUP_COLOR}
                                selected={activeSelKey === 'new-template'}
                                disabled={!connected}
                                disabledNote={!connected ? 'server unavailable' : undefined}
                                onClick={() => applySelection({ kind: 'new-template' })}
                                onDoubleClick={() => { if (connected) applySelection({ kind: 'new-template' }, true); }}
                            />
                        </div>
                    </>
                )}

                {/* ── Step 2: Confirm ── */}
                {step === 1 && selection && (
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
                                {selection.kind === 'blank' ? 'Blank' : selection.kind === 'new-template' ? 'New template' : selection.kind === 'repo' ? 'Project' : 'MEMO'}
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
                        {systems.length > 0 && (
                            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: '#374151' }}>
                                <span style={{ width: '64px', flexShrink: 0 }}>System</span>
                                <select
                                    value={systemId}
                                    onChange={e => setSystemId(e.target.value)}
                                    style={{ flex: 1, padding: '5px 8px', border: '1px solid #E5E7EB', borderRadius: '5px', fontSize: '12px', color: '#1B3A4B', background: '#fff' }}
                                >
                                    <option value="">Global — model-wide</option>
                                    {systems.map(system => (
                                        <option key={system.id} value={system.id}>{system.name || system.id}</option>
                                    ))}
                                </select>
                            </label>
                        )}

                        {selection.kind === 'new-template' && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                <label style={{ fontSize: '12px', color: '#374151' }}>Template content</label>
                                <textarea
                                    value={newTemplateContent}
                                    onChange={e => setNewTemplateContent(e.target.value)}
                                    placeholder="Template Markdown (headings, instructions, and model queries)"
                                    rows={5}
                                    style={{ padding: '6px 8px', border: '1px solid #D1D5DB', borderRadius: '5px', fontSize: '11px', fontFamily: 'monospace', color: '#1B3A4B', outline: 'none', resize: 'vertical' }}
                                />
                            </div>
                        )}

                        {createError && <Note text={createError} error />}
                    </div>
                )}

                {/* ── Footer ── */}
                <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '16px' }}>
                    {step > 0 && (
                        <button type="button" onClick={() => setStep(0)} disabled={creating}
                            style={{ padding: '7px 14px', borderRadius: '6px', border: '1px solid #E5E7EB', background: '#fff', fontSize: '13px', cursor: 'pointer', color: '#374151', marginRight: 'auto' }}>
                            ← Back
                        </button>
                    )}
                    <button type="button" onClick={onClose}
                        style={{ padding: '7px 14px', borderRadius: '6px', border: '1px solid #E5E7EB', background: '#fff', fontSize: '13px', cursor: 'pointer', color: '#374151' }}>
                        Cancel
                    </button>
                    {step === 0 ? (
                        <button type="button" onClick={() => setStep(1)} disabled={!canNext}
                            style={{
                                padding: '7px 16px', borderRadius: '6px', border: 'none',
                                background: canNext ? '#1B3A4B' : '#E5E7EB', color: canNext ? '#fff' : '#9CA3AF',
                                fontSize: '13px', fontWeight: 600, cursor: canNext ? 'pointer' : 'default',
                            }}>
                            Next →
                        </button>
                    ) : (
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

function TreeTemplateRow({ id, title, standard, badge, color, selected, onSelect }: {
    id: string; title: string; standard?: string; badge: 'Project' | 'MEMO';
    color: string; selected: boolean; onSelect: (advance: boolean) => void;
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
