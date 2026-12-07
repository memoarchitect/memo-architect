// ─── New Document Wizard ──────────────────────────────────────────────────────
//
// Guided three-step flow for creating DHF documents:
//   1. Category  — typical medical-device document categories plus custom
//                  categories from project templates and "Other"
//   2. Template  — project templates (dhf/templates/), MEMO built-in templates
//                  (can be hidden per user or project-wide), or blank document
//   3. Confirm   — preview computed document IDs, adjust titles, create
//
// Repo templates are listed/read through the dev server (dhf:templates:*).
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useMemo, useState } from 'react';
import { useModelStore } from '../store/model-store';
import type { DhfDoc } from '../store/model-store';
import { sendDhfTemplatesList, sendDhfTemplateRead, sendDhfTemplateSave } from '../store/ws-client';
import type { DhfRepoTemplateInfo } from '@memoarchitect/tools/browser';
import {
    DHF_GROUPS, OTHER_GROUP_COLOR,
    buildCategoriesForWizard, prefixFromTitle,
} from './dhf-groups';
import type { WizardCategory } from './dhf-groups';
import { kindParents } from '../analysis/kind-hierarchy';
import { isSystemKind } from '../lib/system-grouping';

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

interface PickState {
    builtIn: Set<string>;
    repo: Set<string>;
    blank: boolean;
}

const MODAL_BG = {
    position: 'fixed' as const, inset: 0, zIndex: 9999,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    background: 'rgba(0,0,0,0.4)',
};
const MODAL = {
    background: '#fff', borderRadius: '12px', padding: '20px',
    width: '520px', maxWidth: '94vw', maxHeight: '620px', display: 'flex', flexDirection: 'column' as const,
    boxShadow: '0 20px 60px rgba(0,0,0,0.2)',
};
const STEP_LABELS = ['Category', 'Template', 'Confirm'];

function requestFromServer<T>(send: (requestId: string) => void, timeoutMs = 10000): Promise<T> {
    const { registerLlmRequest } = useModelStore.getState();
    const requestId = `dhf-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    return new Promise<T>((resolve, reject) => {
        registerLlmRequest(requestId, resolve, reject);
        send(requestId);
        setTimeout(() => reject(new Error('Request timed out.')), timeoutMs);
    });
}

function categorySummary(cat: WizardCategory, showMemoTemplates: boolean): string {
    const proj = cat.projectTemplates.length;
    const memo = showMemoTemplates ? cat.memoTemplates.length : 0;
    if (proj > 0 && memo > 0) return `${proj} project · ${memo} MEMO`;
    if (proj > 0) return `${proj} project template${proj === 1 ? '' : 's'}`;
    if (memo > 0) return `${memo} MEMO template${memo === 1 ? '' : 's'}`;
    return 'Blank or add project template';
}

export function NewDocumentWizard({ initialGroupId, existingDocs, numberingPrefix, onCreate, onClose }: {
    /** Preselect a category (right-click entry) and skip to step 2 */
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
    const [step, setStep] = useState(initialBuiltInGroup ? 1 : 0);
    const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(initialBuiltInGroup?.id ?? null);
    const [isOtherCategory, setIsOtherCategory] = useState(false);
    const [customLabel, setCustomLabel] = useState('');
    const [filterText, setFilterText] = useState('');
    const [picks, setPicks] = useState<PickState>({ builtIn: new Set(), repo: new Set(), blank: false });
    const [blankTitle, setBlankTitle] = useState('Untitled Document');
    const [repoTemplates, setRepoTemplates] = useState<DhfRepoTemplateInfo[] | null>(null);
    const [repoError, setRepoError] = useState<string | null>(null);
    const [addTemplate, setAddTemplate] = useState(false);
    const [newTemplateTitle, setNewTemplateTitle] = useState('');
    const [newTemplateContent, setNewTemplateContent] = useState('');
    const [titleOverrides, setTitleOverrides] = useState<Record<string, string>>({});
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

    // Load project templates immediately when connected so Step 1 shows accurate counts.
    useEffect(() => {
        if (!connected || repoTemplates !== null) return;
        requestFromServer<DhfRepoTemplateInfo[]>(id => sendDhfTemplatesList(id))
            .then(setRepoTemplates)
            .catch(e => setRepoError(e?.message ?? 'Could not list repository files.'));
    }, [connected, repoTemplates]);

    const categories = useMemo(
        () => buildCategoriesForWizard(repoTemplates ?? [], showMemoTemplates),
        [repoTemplates, showMemoTemplates],
    );

    const activeCategory = useMemo(
        () => (!isOtherCategory && selectedCategoryId ? categories.find(c => c.id === selectedCategoryId) ?? null : null),
        [categories, selectedCategoryId, isOtherCategory],
    );

    const isOther = isOtherCategory && step > 0;
    const groupLabel = isOther ? (customLabel.trim() || 'Other') : activeCategory?.label ?? '';
    const groupColor = activeCategory?.color ?? OTHER_GROUP_COLOR;

    const query = filterText.trim().toLowerCase();

    const visibleCategories = useMemo(() => {
        if (!query) return categories;
        return categories.filter(cat =>
            cat.label.toLowerCase().includes(query)
            || cat.projectTemplates.some(t =>
                t.title.toLowerCase().includes(query)
                || (t.standard?.toLowerCase().includes(query) ?? false),
            )
            || (showMemoTemplates && cat.memoTemplates.some(t =>
                t.title.toLowerCase().includes(query)
                || (t.standard?.toLowerCase().includes(query) ?? false),
            )),
        );
    }, [categories, query, showMemoTemplates]);

    // Project templates shown in Step 2: templates categorized under the chosen category
    // first, followed by uncategorized templates from `dhf/templates/` (or all when Other).
    const step2ProjectTemplates = useMemo(() => {
        const all = repoTemplates ?? [];
        const list = isOther
            ? all
            : [
                ...(activeCategory?.projectTemplates ?? []),
                ...all.filter(t => !t.category?.trim()),
            ];
        if (!query) return list;
        return list.filter(t =>
            t.title.toLowerCase().includes(query)
            || t.path.toLowerCase().includes(query)
            || (t.standard?.toLowerCase().includes(query) ?? false),
        );
    }, [repoTemplates, isOther, activeCategory, query]);

    const step2MemoTemplates = useMemo(() => {
        if (!showMemoTemplates || !activeCategory) return [];
        const list = activeCategory.memoTemplates;
        if (!query) return list;
        return list.filter(t =>
            t.title.toLowerCase().includes(query)
            || (t.standard?.toLowerCase().includes(query) ?? false)
            || t.id.toLowerCase().includes(query),
        );
    }, [showMemoTemplates, activeCategory, query]);

    // ─── Selection → draft documents for the confirm step ───────────────────
    interface Draft { key: string; defaultTitle: string; prefix: string; templateId: string; }
    const drafts: Draft[] = useMemo(() => {
        const out: Draft[] = [];
        for (const t of activeCategory?.memoTemplates ?? []) {
            if (picks.builtIn.has(t.id)) out.push({ key: t.id, defaultTitle: t.title, prefix: t.prefix, templateId: t.id });
        }
        for (const path of picks.repo) {
            const info = repoTemplates?.find(t => t.path === path);
            const title = info?.title ?? path.split('/').pop()!.replace(/\.md$/, '');
            out.push({ key: `repo:${path}`, defaultTitle: title, prefix: prefixFromTitle(title), templateId: `repo:${path}` });
        }
        if (picks.blank) {
            out.push({ key: 'blank', defaultTitle: blankTitle.trim() || 'Untitled Document', prefix: prefixFromTitle(blankTitle), templateId: 'blank' });
        }
        if (addTemplate && newTemplateTitle.trim()) {
            const title = newTemplateTitle.trim();
            out.push({ key: 'new-template', defaultTitle: title, prefix: prefixFromTitle(title), templateId: 'new-template' });
        }
        return out;
    }, [picks, activeCategory, repoTemplates, blankTitle, addTemplate, newTemplateTitle]);

    const draftTitle = (d: Draft) => (titleOverrides[d.key] ?? d.defaultTitle);
    /** Built-ins keep their registry prefix; blank/repo docs derive one from the title */
    const draftPrefix = (d: Draft) =>
        d.templateId === 'blank' || d.templateId === 'new-template' || d.templateId.startsWith('repo:')
            ? prefixFromTitle(draftTitle(d)) : d.prefix;

    /** Preview IDs with the same numbering rule used at creation */
    const previewIds = useMemo(() => {
        const counts = new Map<string, number>();
        return drafts.map(d => {
            const idPrefix = `${numberingPrefix}-${draftPrefix(d)}-`;
            const already = existingDocs.filter(doc => doc.id.startsWith(idPrefix)).length;
            const offset = counts.get(idPrefix) ?? 0;
            counts.set(idPrefix, offset + 1);
            return `${idPrefix}${String(already + offset + 1).padStart(3, '0')}`;
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [drafts, titleOverrides, existingDocs, numberingPrefix]);

    async function handleCreate() {
        setCreating(true);
        setCreateError(null);
        try {
            const specs: NewDocSpec[] = [];
            for (const d of drafts) {
                let content: string | null = null;
                if (d.templateId.startsWith('repo:')) {
                    content = await requestFromServer<string>(id => sendDhfTemplateRead(id, d.templateId.slice(5)));
                } else if (d.templateId === 'new-template') {
                    const templateBody = newTemplateContent.trim() || `# ${draftTitle(d)}\n\n_[TODO: Add template content]_\n`;
                    const saved = await requestFromServer<{ path: string }>(id =>
                        sendDhfTemplateSave(id, draftTitle(d), templateBody, groupLabel),
                    );
                    specs.push({
                        title: draftTitle(d), prefix: draftPrefix(d),
                        templateId: `repo:${saved.path}`, groupLabel, systemId: systemId || undefined, content: templateBody,
                    });
                    continue;
                } else if (d.templateId === 'blank') {
                    content = `# ${draftTitle(d)}\n\n_[TODO: Add content]_\n`;
                }
                specs.push({ title: draftTitle(d), prefix: draftPrefix(d), templateId: d.templateId, groupLabel, systemId: systemId || undefined, content });
            }
            onCreate(specs);
        } catch (e: any) {
            setCreateError(e?.message ?? 'Could not read template.');
            setCreating(false);
        }
    }

    const canNext = step === 0
        ? (isOtherCategory || activeCategory !== null)
        : step === 1
            ? drafts.length > 0
            : drafts.length > 0 && !creating;

    return (
        <div style={MODAL_BG} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
            <div style={MODAL}>
                {/* Header + step indicator */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                    <span style={{ fontSize: '14px', fontWeight: 700, color: '#1B3A4B', flex: 1 }}>New Document</span>
                    <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#9CA3AF', fontSize: '18px', lineHeight: 1 }}>×</button>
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

                {/* Filter + MEMO built-in template toggle (Steps 1 & 2) */}
                {step < 2 && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                        <input
                            value={filterText}
                            onChange={e => setFilterText(e.target.value)}
                            placeholder={step === 0 ? 'Search document types or categories…' : 'Filter templates…'}
                            style={{
                                flex: 1, padding: '6px 10px', border: '1px solid #E5E7EB', borderRadius: '6px',
                                fontSize: '12px', color: '#1B3A4B', outline: 'none',
                            }}
                        />
                        <label
                            title={projectMemoTemplates ? 'Toggle built-in MEMO templates (saved in memo.user.yaml)' : 'Hidden by default in memo.package.yaml; toggle to override for yourself'}
                            style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', color: '#4B5563', cursor: 'pointer', whiteSpace: 'nowrap', userSelect: 'none' }}
                        >
                            <input
                                type="checkbox"
                                checked={showMemoTemplates}
                                onChange={e => setShowMemoTemplates(e.target.checked)}
                                style={{ accentColor: '#1B3A4B' }}
                            />
                            MEMO templates
                        </label>
                    </div>
                )}

                {/* ── Step 1: Category ── */}
                {step === 0 && (
                    <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        {visibleCategories.map(cat => (
                            <CategoryRow
                                key={cat.id}
                                label={cat.label}
                                color={cat.color}
                                detail={categorySummary(cat, showMemoTemplates)}
                                selected={!isOtherCategory && activeCategory?.id === cat.id}
                                onClick={() => {
                                    setIsOtherCategory(false);
                                    setSelectedCategoryId(cat.id);
                                    setPicks({ builtIn: new Set(), repo: new Set(), blank: false });
                                }}
                            />
                        ))}
                        <CategoryRow
                            label="Other"
                            color={OTHER_GROUP_COLOR}
                            detail="Custom category — blank or project template"
                            selected={isOtherCategory}
                            onClick={() => {
                                setIsOtherCategory(true);
                                setSelectedCategoryId(null);
                                if (!customLabel) setCustomLabel('Other');
                                setPicks({ builtIn: new Set(), repo: new Set(), blank: false });
                            }}
                        />
                        {isOtherCategory && (
                            <input value={customLabel} onChange={e => setCustomLabel(e.target.value)}
                                placeholder="Category name, e.g. Clinical"
                                autoFocus
                                style={{ margin: '2px 0 0 26px', padding: '6px 8px', border: '1px solid #D1D5DB', borderRadius: '5px', fontSize: '12px', color: '#1B3A4B', outline: 'none' }} />
                        )}
                    </div>
                )}

                {/* ── Step 2: Template ── */}
                {step === 1 && (
                    <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: '#6B7280' }}>
                            <span style={{ width: '9px', height: '9px', borderRadius: '50%', background: groupColor, display: 'inline-block' }} />
                            <strong style={{ color: '#1B3A4B' }}>{groupLabel}</strong>
                            <span>— pick one or more sources</span>
                        </div>

                        <Section title="Project templates" hint="Reusable templates in dhf/templates/">
                            {!connected && <Note text="Dev server not connected — project templates unavailable." />}
                            {connected && repoError && <Note text={repoError} error />}
                            {connected && !repoError && repoTemplates === null && <Note text="Loading project templates…" />}
                            {connected && !repoError && repoTemplates !== null && step2ProjectTemplates.length === 0 && (
                                <Note text={query ? 'No matching project templates in this category.' : 'No project templates in this category yet.'} />
                            )}
                            {connected && step2ProjectTemplates.map(t => (
                                <PickRow key={t.path}
                                    label={t.title} sub={t.standard ? t.standard.split(':')[0] : t.path} color={groupColor}
                                    checked={picks.repo.has(t.path)}
                                    onToggle={() => setPicks(p => {
                                        const next = new Set(p.repo);
                                        next.has(t.path) ? next.delete(t.path) : next.add(t.path);
                                        return { ...p, repo: next };
                                    })} />
                            ))}
                            <PickRow label="Add new template" sub="Save and reuse in this project" color={groupColor}
                                checked={addTemplate}
                                disabled={!connected}
                                disabledNote={!connected ? 'server unavailable' : undefined}
                                onToggle={() => setAddTemplate(value => !value)} />
                            {addTemplate && (
                                <div style={{ marginLeft: '22px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                    <input value={newTemplateTitle} onChange={e => setNewTemplateTitle(e.target.value)}
                                        placeholder="Template title"
                                        style={{ padding: '6px 8px', border: '1px solid #D1D5DB', borderRadius: '5px', fontSize: '12px', color: '#1B3A4B', outline: 'none' }} />
                                    <textarea value={newTemplateContent} onChange={e => setNewTemplateContent(e.target.value)}
                                        placeholder="Template Markdown (headings, instructions, and model queries)"
                                        rows={4}
                                        style={{ padding: '6px 8px', border: '1px solid #D1D5DB', borderRadius: '5px', fontSize: '11px', fontFamily: 'monospace', color: '#1B3A4B', outline: 'none', resize: 'vertical' }} />
                                </div>
                            )}
                        </Section>

                        {showMemoTemplates && step2MemoTemplates.length > 0 && (
                            <Section title="MEMO templates" hint="Standard medical-device templates with model queries">
                                {step2MemoTemplates.map(t => (
                                    <PickRow key={t.id}
                                        label={t.title} sub={t.standard} color={groupColor}
                                        checked={picks.builtIn.has(t.id)}
                                        onToggle={() => setPicks(p => {
                                            const next = new Set(p.builtIn);
                                            next.has(t.id) ? next.delete(t.id) : next.add(t.id);
                                            return { ...p, builtIn: next };
                                        })} />
                                ))}
                            </Section>
                        )}

                        {!showMemoTemplates && (activeCategory?.builtInGroup?.templates.length ?? 0) > 0 && (
                            <Note text="Built-in MEMO templates are hidden (toggle “MEMO templates” above or in Settings › Documents)." />
                        )}

                        <Section title="Blank document" hint="Start from an empty page">
                            <PickRow label={picks.blank ? '' : 'Blank document'} color={groupColor}
                                checked={picks.blank}
                                onToggle={() => setPicks(p => ({ ...p, blank: !p.blank }))}>
                                {picks.blank && (
                                    <input value={blankTitle} onChange={e => setBlankTitle(e.target.value)}
                                        onClick={e => e.stopPropagation()}
                                        style={{ flex: 1, padding: '4px 8px', border: '1px solid #D1D5DB', borderRadius: '5px', fontSize: '12px', color: '#1B3A4B', outline: 'none' }} />
                                )}
                            </PickRow>
                        </Section>
                    </div>
                )}

                {/* ── Step 3: Confirm ── */}
                {step === 2 && (
                    <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        <div style={{ fontSize: '12px', color: '#6B7280', marginBottom: '4px' }}>
                            {drafts.length} document{drafts.length === 1 ? '' : 's'} will be created in
                            <strong style={{ color: '#1B3A4B' }}> {groupLabel}</strong> and saved to <code style={{ background: '#F3F4F6', padding: '0 4px', borderRadius: '3px', fontSize: '11px' }}>dhf/documents/</code>:
                        </div>
                        {/* A DHF belongs to a device. Offered whenever the model
                            has systems in it; a single-system project can leave
                            it project-wide and see no grouping at all. */}
                        {systems.length > 0 && (
                            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: '#374151', marginBottom: '4px' }}>
                                <span style={{ whiteSpace: 'nowrap' }}>System</span>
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
                        {drafts.map((d, i) => (
                            <div key={d.key} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '7px 10px', border: '1px solid #E5E7EB', borderRadius: '6px' }}>
                                <span style={{ fontSize: '11px', fontFamily: 'monospace', fontWeight: 700, color: groupColor, whiteSpace: 'nowrap' }}>{previewIds[i]}</span>
                                <input value={draftTitle(d)}
                                    onChange={e => setTitleOverrides(o => ({ ...o, [d.key]: e.target.value }))}
                                    style={{ flex: 1, padding: '4px 8px', border: '1px solid #E5E7EB', borderRadius: '5px', fontSize: '12px', color: '#1B3A4B', outline: 'none' }} />
                                <span style={{ fontSize: '10px', color: '#9CA3AF', whiteSpace: 'nowrap' }}>
                                    {d.templateId === 'blank' ? 'Blank' : d.templateId === 'new-template' ? 'New template' : d.templateId.startsWith('repo:') ? 'Project' : 'MEMO'}
                                </span>
                            </div>
                        ))}
                        {createError && <Note text={createError} error />}
                    </div>
                )}

                {/* ── Footer ── */}
                <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '16px' }}>
                    {step > 0 && (
                        <button onClick={() => setStep(s => s - 1)} disabled={creating}
                            style={{ padding: '7px 14px', borderRadius: '6px', border: '1px solid #E5E7EB', background: '#fff', fontSize: '13px', cursor: 'pointer', color: '#374151', marginRight: 'auto' }}>
                            ← Back
                        </button>
                    )}
                    <button onClick={onClose}
                        style={{ padding: '7px 14px', borderRadius: '6px', border: '1px solid #E5E7EB', background: '#fff', fontSize: '13px', cursor: 'pointer', color: '#374151' }}>
                        Cancel
                    </button>
                    {step < 2 ? (
                        <button onClick={() => { if (step === 0) setFilterText(''); setStep(s => s + 1); }} disabled={!canNext}
                            style={{
                                padding: '7px 16px', borderRadius: '6px', border: 'none',
                                background: canNext ? '#1B3A4B' : '#E5E7EB', color: canNext ? '#fff' : '#9CA3AF',
                                fontSize: '13px', fontWeight: 600, cursor: canNext ? 'pointer' : 'default',
                            }}>
                            Next →
                        </button>
                    ) : (
                        <button onClick={handleCreate} disabled={!canNext}
                            style={{
                                padding: '7px 16px', borderRadius: '6px', border: 'none',
                                background: canNext ? groupColor : '#E5E7EB', color: canNext ? '#fff' : '#9CA3AF',
                                fontSize: '13px', fontWeight: 600, cursor: canNext ? 'pointer' : 'default',
                            }}>
                            {creating ? 'Creating…' : `Create ${drafts.length > 0 ? `(${drafts.length})` : ''}`}
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}

// ─── Small presentational pieces ──────────────────────────────────────────────

function CategoryRow({ label, color, detail, selected, onClick }: {
    label: string; color: string; detail: string; selected: boolean; onClick: () => void;
}) {
    return (
        <button onClick={onClick} style={{
            display: 'flex', alignItems: 'center', gap: '10px', padding: '9px 10px',
            borderRadius: '6px', border: `1px solid ${selected ? color : '#E5E7EB'}`,
            background: selected ? `${color}10` : '#fff', cursor: 'pointer', textAlign: 'left',
        }}>
            <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: color, flexShrink: 0 }} />
            <span style={{ flex: 1, fontSize: '13px', fontWeight: 600, color: '#1B3A4B' }}>{label}</span>
            <span style={{ fontSize: '11px', color: '#9CA3AF' }}>{detail}</span>
        </button>
    );
}

function Section({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
    return (
        <div>
            <div style={{ fontSize: '10px', fontWeight: 700, color: '#6B7280', letterSpacing: '0.05em', marginBottom: '2px' }}>
                {title} <span style={{ fontWeight: 400, textTransform: 'none', letterSpacing: 0, color: '#9CA3AF' }}>— {hint}</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>{children}</div>
        </div>
    );
}

function PickRow({ label, sub, color, checked, disabled, disabledNote, onToggle, children }: {
    label: string; sub?: string; color: string; checked: boolean;
    disabled?: boolean; disabledNote?: string; onToggle: () => void; children?: React.ReactNode;
}) {
    return (
        <label style={{
            display: 'flex', alignItems: 'center', gap: '10px', padding: '6px 8px',
            borderRadius: '6px', cursor: disabled ? 'not-allowed' : 'pointer',
            background: checked ? `${color}10` : 'transparent', opacity: disabled ? 0.45 : 1,
        }}>
            <input type="checkbox" checked={checked} disabled={disabled}
                onChange={() => !disabled && onToggle()} style={{ accentColor: color }} />
            {label && <span style={{ fontSize: '13px', color: '#1B3A4B' }}>{label}</span>}
            {children}
            {sub && <span style={{ marginLeft: 'auto', fontSize: '10px', fontFamily: 'monospace', color: '#9CA3AF', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '180px' }}>{sub}</span>}
            {disabled && disabledNote && <span style={{ fontSize: '10px', color: '#9CA3AF' }}>{disabledNote}</span>}
        </label>
    );
}

function Note({ text, error }: { text: string; error?: boolean }) {
    return (
        <div style={{ fontSize: '11px', color: error ? '#DC2626' : '#9CA3AF', fontStyle: 'italic', padding: '4px 8px' }}>
            {text}
        </div>
    );
}
