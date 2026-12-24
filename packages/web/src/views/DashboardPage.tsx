// ─── DashboardPage ───────────────────────────────────────────────────────────
//
// One markdown dashboard: prose, live read-only diagram embeds and widgets.
// View mode is the page; Edit opens the markdown beside a live preview and
// writes the file on Save. The file lives in one of two scopes — shared
// (committed) or user (dashboards/user/, git-ignored) — and can be moved between them.
//
// The home dashboard (`/`) is this page for id `home`, which falls back to a
// built-in page until someone customizes it.
//
// Each `##` section is a shelf that folds; what a person folds is kept per page in
// memo.user.yaml. On the built-in Home, Arrange hides sections and puts them in
// another order for this person alone.
//
// Design: plans/memo-custom-dashboards.md.
// ─────────────────────────────────────────────────────────────────────────────

import { confirmDialog } from '../components/AppDialogs';
import { DocumentExportButton } from '../components/DocumentExportButton';
import { dashboardToDhfDoc, nextDashboardDocumentId } from '../dhf/dashboard-to-doc';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DashboardScope, MemoModelDTO } from '@engine/browser';
import { useModelStore, type DhfDoc, type DhfSettings } from '../store/model-store';
import { useScopedModel } from '../store/scoped-model';
import { saveDashboard, deleteDashboard, moveDashboard } from '../store/ws-client';
import { renderDashboardHtml } from '../dhf/document-renderer';
import { documentThemeCss } from '../dhf/document-theme';
import { extractFrontmatterScalar } from '../dhf/template-utils';
import { MemoMarkdownView, preprocessMemoWidgetFences, type SectionFolds, type WidgetRegistry } from '../components/memo-markdown/MemoMarkdownView';
import { Sheet, SheetList, SheetRow, Switch } from '../components/ui/Sheet';
import { SystemSelect, type SystemSelectLine } from '../components/ui/SystemSelect';
import { ToolButton } from '../components/ui/Controls';
import { useSystemScopedElements, type ElementScope } from '../hooks/useSystemScopedElements';
import { modelWidgetRegistry } from '../dashboard/model-widgets';
import { WidgetInsertDialog } from '../dashboard/WidgetInsertDialog';
import { DashboardSidebar } from './DashboardSidebar';
import {
    HOME_DASHBOARD_ID, SCOPE_HINT, SCOPE_LABEL, arrangedHomeSections, builtinDashboards, homeSectionRef, resolveDashboard, viewFor,
    type ResolvedDashboard, type ResolvedScope,
} from '../dashboard/dashboards';

const PAGE_BACKGROUND = '#F3F5F8';

/** Dashboard-only adjustments on top of the shared document theme. */
const DASHBOARD_CSS = `
.memo-doc.memo-dashboard{max-width:1040px;margin:0 auto}
.memo-doc.memo-dashboard h2{font-size:19px;font-weight:700;letter-spacing:-0.01em;color:#0b1e2d;border:none;padding:0;margin:30px 0 4px}
.memo-doc.memo-dashboard .ui-shelf-title{font-size:18px}
.memo-doc.memo-dashboard h2 + p{font-size:13px;color:#5c7188;margin:0 0 12px}
.memo-doc .memo-widget h1,.memo-doc .memo-widget h2{border:none;padding:0}
.memo-doc .memo-embed-note{font-size:12px;color:#9CA3AF;padding:12px}
.memo-doc.memo-dashboard ul{list-style:disc}
.memo-doc.memo-dashboard ol{list-style:decimal}
`;

const SCOPE_BADGE: Record<ResolvedScope, { bg: string; fg: string }> = {
    shared: { bg: '#E0F2FE', fg: '#075985' },
    user: { bg: '#F3E8FF', fg: '#6B21A8' },
    builtin: { bg: '#F1F5F9', fg: '#475569' },
};

export function ScopeBadge({ scope }: { scope: ResolvedScope }) {
    const c = SCOPE_BADGE[scope];
    return (
        <span title={SCOPE_HINT[scope]} style={{
            fontSize: '10px', fontWeight: 700, letterSpacing: '0.06em',
            padding: '2px 8px', borderRadius: '999px', background: c.bg, color: c.fg, whiteSpace: 'nowrap',
        }}>
            {SCOPE_LABEL[scope]}
        </span>
    );
}

function ToolbarButton({ children, onClick, primary, danger, disabled, title }: {
    children: React.ReactNode; onClick: () => void; primary?: boolean; danger?: boolean; disabled?: boolean; title?: string;
}) {
    return (
        <button type="button" onClick={onClick} disabled={disabled} title={title} style={{
            padding: '6px 12px', borderRadius: '7px', fontSize: '12px', fontWeight: 600, whiteSpace: 'nowrap',
            cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.5 : 1,
            border: primary ? 'none' : `1px solid ${danger ? '#FECACA' : '#D8E0E4'}`,
            background: primary ? '#1B3A4B' : '#FFFFFF',
            color: primary ? '#FFFFFF' : danger ? '#B91C1C' : '#1B3A4B',
        }}>
            {children}
        </button>
    );
}

export function DashboardPage({ dashboardId, scope, widgets }: {
    dashboardId: string;
    scope?: DashboardScope;
    widgets: WidgetRegistry;
}) {
    const model = useScopedModel();
    const dashboards = useModelStore(s => s.dashboards);
    const dashboardsLoaded = useModelStore(s => s.dashboardsLoaded);
    const dhfSettings = useModelStore(s => s.dhfSettings);
    const dhfDocuments = useModelStore(s => s.dhfDocuments);
    const addDhfDocument = useModelStore(s => s.addDhfDocument);
    const setActiveView = useModelStore(s => s.setActiveView);

    const hiddenSections = useModelStore(s => s.hiddenSections);
    const sectionOrder = useModelStore(s => s.sectionOrder);
    const foldedSections = useModelStore(s => s.foldedSections);
    const setSectionFolded = useModelStore(s => s.setSectionFolded);
    const builtins = useMemo(
        () => builtinDashboards(model, { hidden: hiddenSections, order: sectionOrder }),
        [model, hiddenSections, sectionOrder],
    );
    const folds = useMemo<SectionFolds>(() => ({
        isOpen: key => !foldedSections.includes(`${dashboardId}/${key}`),
        toggle: key => setSectionFolded(`${dashboardId}/${key}`, !foldedSections.includes(`${dashboardId}/${key}`)),
    }), [dashboardId, foldedSections, setSectionFolded]);
    const [arranging, setArranging] = useState(false);
    const closeArrange = useCallback(() => setArranging(false), []);
    const resolved = useMemo(
        () => resolveDashboard(dashboards, dashboardId, scope, builtins),
        [dashboards, dashboardId, scope, builtins],
    );
    const builtin = builtins.find(b => b.id === dashboardId);

    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    /** Where Save writes. For a built-in page this is chosen when customizing. */
    const [targetScope, setTargetScope] = useState<DashboardScope>('user');

    // Leaving the page or switching dashboards drops an open editor.
    useEffect(() => { setEditing(false); setError(null); }, [dashboardId, scope]);

    const content = editing ? draft : resolved?.content ?? '';

    // Optional page-level `systemSelector: concrete | all | sos-and-system | software` frontmatter
    const systemSelectorMode = useMemo(
        () => extractFrontmatterScalar(content, 'systemSelector')?.toLowerCase(),
        [content],
    );
    const showSystemSelector = Boolean(systemSelectorMode && systemSelectorMode !== 'none' && systemSelectorMode !== 'false');
    const selectorScope: ElementScope = systemSelectorMode === 'software'
        ? 'software'
        : (systemSelectorMode === 'sos' || systemSelectorMode === 'sos-and-system')
            ? 'sos-and-system'
            : 'concrete-system';
    const scopedSystems = useSystemScopedElements({ scope: selectorScope });
    const [allSystemsSelected, setAllSystemsSelected] = useState(false);
    const activeSystemId = showSystemSelector
        ? (systemSelectorMode === 'all' && allSystemsSelected ? undefined : scopedSystems.systemId)
        : undefined;

    const mergedWidgets = useMemo<WidgetRegistry>(
        () => ({ ...modelWidgetRegistry(model, activeSystemId), ...widgets }),
        [model, activeSystemId, widgets],
    );

    const html = useMemo(
        () => renderDashboardHtml(preprocessMemoWidgetFences(content), model, dhfSettings),
        [content, model, dhfSettings],
    );
    const css = useMemo(() => documentThemeCss(dhfSettings) + DASHBOARD_CSS, [dhfSettings]);
    const exportDoc = useMemo<DhfDoc>(() => dashboardToDhfDoc({
        id: resolved?.id ?? dashboardId,
        title: resolved?.title ?? dashboardId,
        content,
    }), [resolved?.id, resolved?.title, dashboardId, content]);
    const createDocFromDashboard = useCallback(() => {
        if (!resolved) return;
        const id = nextDashboardDocumentId(dhfDocuments, dhfSettings.documentNumberingPrefix);
        const doc = dashboardToDhfDoc({ id, title: resolved.title, content });
        addDhfDocument(doc);
        setActiveView({ type: 'dhf-document', docId: id });
    }, [resolved, dhfDocuments, dhfSettings.documentNumberingPrefix, content, addDhfDocument, setActiveView]);

    const run = async (action: () => Promise<void>) => {
        setBusy(true);
        setError(null);
        try { await action(); return true; }
        catch (e) { setError(e instanceof Error ? e.message : String(e)); return false; }
        finally { setBusy(false); }
    };

    const startEdit = (into?: DashboardScope) => {
        if (!resolved) return;
        setDraft(resolved.content);
        // Home is a personal landing page first; a viewpoint's commentary is
        // the team's, so its generated page customizes into the shared folder.
        const firstScope: DashboardScope = builtin?.viewpointId ? 'shared' : 'user';
        setTargetScope(into ?? (resolved.scope === 'builtin' ? firstScope : resolved.scope));
        setEditing(true);
    };

    const save = async () => {
        if (await run(() => saveDashboard(dashboardId, targetScope, draft))) {
            setEditing(false);
            // A save into a different scope than the one pinned in the URL
            // would otherwise leave the page showing the untouched file.
            if (scope && scope !== targetScope) setActiveView(viewFor(dashboardId, targetScope));
        }
    };

    if (!dashboardsLoaded && !builtin) {
        return <CenteredNote>Loading dashboards…</CenteredNote>;
    }

    if (!resolved) {
        return (
            <CenteredNote>
                <div style={{ fontSize: '14px', fontWeight: 600, color: '#1B3A4B', marginBottom: 6 }}>
                    No {scope ? `${scope} ` : ''}dashboard “{dashboardId}”
                </div>
                <div style={{ marginBottom: 14 }}>It may have been deleted, moved to the other scope, or not pulled yet.</div>
                <ToolbarButton primary onClick={() => setActiveView({ type: 'dashboards' })}>All dashboards</ToolbarButton>
            </CenteredNote>
        );
    }

    return (
        <div className="ds-shell">
            <DashboardSidebar activeId={dashboardId} defaultCollapsed />
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, minWidth: 0, background: PAGE_BACKGROUND }}>
            <DashboardToolbar
                resolved={resolved}
                editing={editing}
                busy={busy}
                targetScope={targetScope}
                onTargetScope={setTargetScope}
                onEdit={startEdit}
                onArrange={resolved.scope === 'builtin' && dashboardId === HOME_DASHBOARD_ID ? () => setArranging(true) : undefined}
                onCreateDoc={createDocFromDashboard}
                exportDoc={exportDoc}
                model={model}
                dhfSettings={dhfSettings}
                systemSelector={showSystemSelector && scopedSystems.choices.length > 0 ? {
                    choices: scopedSystems.choices,
                    value: systemSelectorMode === 'all' && allSystemsSelected ? '__all__' : (scopedSystems.systemId ?? ''),
                    allowAll: systemSelectorMode === 'all',
                    onChange: val => {
                        if (val === '__all__') { setAllSystemsSelected(true); }
                        else { setAllSystemsSelected(false); scopedSystems.setSystem(val); }
                    },
                } : undefined}
                onSave={save}
                onCancel={() => { setEditing(false); setError(null); }}
                onAll={() => setActiveView({ type: 'dashboards' })}
                onMove={to => run(async () => {
                    await moveDashboard(dashboardId, resolved.scope as DashboardScope, to);
                    if (scope) setActiveView(viewFor(dashboardId, to));
                })}
                onDelete={async () => {
                    if (!await confirmDialog({
                        title: resolved.builtin ? `Reset “${resolved.title}” to the generated page?` : `Delete “${resolved.title}”?`,
                        message: `This deletes ${resolved.path}.`, danger: true, confirmLabel: resolved.builtin ? 'Reset' : 'Delete',
                    })) return;
                    void run(async () => {
                        await deleteDashboard(dashboardId, resolved.scope as DashboardScope);
                        if (!resolved.builtin && !resolved.shadows) setActiveView({ type: 'dashboards' });
                        else if (scope) setActiveView(viewFor(dashboardId));
                    });
                }}
            />

            {error && (
                <div role="alert" style={{
                    margin: '10px 24px 0', padding: '8px 12px', borderRadius: '8px', fontSize: '12px',
                    background: '#FEF2F2', border: '1px solid #FECACA', color: '#B91C1C',
                }}>
                    {error}
                </div>
            )}

            <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
                {editing && (
                    <MarkdownEditor value={draft} onChange={setDraft} onSave={save} systemId={activeSystemId} />
                )}
                <div style={{ flex: 1, minWidth: 0, overflowY: 'auto', padding: '28px 40px' }}>
                    <style>{css}</style>
                    <MemoMarkdownView className="memo-doc memo-dashboard hd" html={html} model={model} widgets={mergedWidgets} sections={folds} />
                </div>
            </div>
            {arranging && <ArrangeHomeSheet onClose={closeArrange} onEdit={() => { setArranging(false); startEdit(); }} />}
            </div>
        </div>
    );
}

/** The built-in Home's sections, each with a switch to show it and arrows to move it: this person's own layout. */
function ArrangeHomeSheet({ onClose, onEdit }: { onClose: () => void; onEdit: () => void }) {
    const hidden = useModelStore(s => s.hiddenSections);
    const order = useModelStore(s => s.sectionOrder);
    const setHidden = useModelStore(s => s.setSectionHidden);
    const setOrder = useModelStore(s => s.setSectionOrder);
    const model = useScopedModel();
    const sections = arrangedHomeSections({ order }, model);
    const move = (index: number, by: -1 | 1) => {
        const refs = sections.map(section => homeSectionRef(section.key));
        const to = index + by;
        if (to < 0 || to >= refs.length) return;
        [refs[index], refs[to]] = [refs[to], refs[index]];
        setOrder(refs);
    };
    return (
        <Sheet title="Arrange Home" note="Choose which sections the Home shows, and in what order. Only you see this layout." onClose={onClose}>
            <SheetList>
                {sections.map((section, index) => {
                    const ref = homeSectionRef(section.key);
                    return (
                        <SheetRow key={section.key}>
                            <ToolButton label={`Move ${section.title} up`} onClick={() => move(index, -1)}>
                                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4 10l4-4 4 4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
                            </ToolButton>
                            <ToolButton label={`Move ${section.title} down`} onClick={() => move(index, 1)}>
                                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
                            </ToolButton>
                            <span style={{ flex: 1, fontSize: 14, fontWeight: 500, color: '#0B1E2D' }}>{section.title}</span>
                            <Switch label={`Show ${section.title}`} on={!hidden.includes(ref)} onChange={on => setHidden(ref, !on)} />
                        </SheetRow>
                    );
                })}
            </SheetList>
            <button type="button" onClick={onEdit} style={{ alignSelf: 'flex-start', border: 'none', background: 'none', padding: 0, font: 'inherit', fontSize: 13, fontWeight: 500, color: '#0E8F6E', cursor: 'pointer' }}>
                Edit the page as markdown instead
            </button>
        </Sheet>
    );
}

export { viewFor } from '../dashboard/dashboards';

function CenteredNote({ children }: { children: React.ReactNode }) {
    return (
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#F7F7F5' }}>
            <div style={{ fontSize: '13px', color: '#6B7280', textAlign: 'center', maxWidth: 420 }}>{children}</div>
        </div>
    );
}

// ─── Toolbar ─────────────────────────────────────────────────────────────────

function DashboardToolbar({
    resolved, editing, busy, targetScope, onTargetScope,
    onEdit, onArrange, onCreateDoc, exportDoc, model, dhfSettings, systemSelector, onSave, onCancel, onAll, onMove, onDelete,
}: {
    resolved: ResolvedDashboard;
    editing: boolean;
    busy: boolean;
    targetScope: DashboardScope;
    onTargetScope: (scope: DashboardScope) => void;
    onEdit: (into?: DashboardScope) => void;
    /** Set on the built-in Home: open the sheet that hides and orders its sections. */
    onArrange?: () => void;
    onCreateDoc: () => void;
    exportDoc: DhfDoc;
    model: MemoModelDTO | null;
    dhfSettings: DhfSettings;
    systemSelector?: {
        choices: readonly SystemSelectLine[];
        value: string;
        allowAll: boolean;
        onChange: (value: string) => void;
    };
    onSave: () => void;
    onCancel: () => void;
    onAll: () => void;
    onMove: (to: DashboardScope) => void;
    onDelete: () => void;
}) {
    const other: DashboardScope | null = resolved.scope === 'shared' ? 'user' : resolved.scope === 'user' ? 'shared' : null;

    return (
        <div style={{
            display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap',
            padding: '8px 24px', borderBottom: '1px solid rgba(27,58,75,0.08)', background: 'rgba(255,255,255,0.55)',
            backdropFilter: 'blur(6px)',
        }}>
            <button type="button" onClick={onAll} title="All dashboards" style={{
                background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontSize: '12px', color: '#4B6E80', fontWeight: 600,
            }}>
                Dashboards
            </button>
            <span style={{ color: '#CBD5E1' }}>/</span>
            <span style={{ fontSize: '13px', fontWeight: 700, color: '#1B3A4B', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 320 }}>
                {resolved.title}
            </span>
            <ScopeBadge scope={resolved.scope} />
            {resolved.shadows && (
                <span style={{ fontSize: '11px', color: '#6B7280' }} title={`Hides ${resolved.shadows.path}`}>
                    overrides the shared copy
                </span>
            )}
            {resolved.path && (
                <code style={{ fontSize: '11px', color: '#94A3B8', background: 'none' }}>{resolved.path}</code>
            )}

            <div style={{ flex: 1 }} />

            {systemSelector && (
                <SystemSelect
                    label="Dashboard system scope"
                    choices={systemSelector.choices}
                    value={systemSelector.value}
                    leading={systemSelector.allowAll ? [{ value: '__all__', label: 'All systems' }] : []}
                    onChange={systemSelector.onChange}
                />
            )}

            <DocumentExportButton doc={exportDoc} model={model} settings={dhfSettings} />
            <ToolbarButton onClick={onCreateDoc} disabled={busy} title="Create a DHF document from this dashboard's markdown">
                Create document
            </ToolbarButton>

            {editing ? (
                <>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '12px', color: '#4B6E80' }}>
                        Save to
                        <select
                            aria-label="Save to scope"
                            value={targetScope}
                            onChange={e => onTargetScope(e.target.value as DashboardScope)}
                            style={{ fontSize: '12px', padding: '4px 6px', borderRadius: 6, border: '1px solid #D8E0E4', background: '#FFFFFF' }}
                        >
                            <option value="user">Only me — dashboards/user/</option>
                            <option value="shared">Shared — dashboards/</option>
                        </select>
                    </label>
                    <ToolbarButton onClick={onCancel} disabled={busy}>Cancel</ToolbarButton>
                    <ToolbarButton primary onClick={onSave} disabled={busy} title="Save (⌘S)">{busy ? 'Saving…' : 'Save'}</ToolbarButton>
                </>
            ) : resolved.scope === 'builtin' ? (
                <>
                    {onArrange && <ToolbarButton onClick={onArrange} title="Hide sections and put them in your order">Arrange</ToolbarButton>}
                    <ToolbarButton primary onClick={() => onEdit()} title="Copy the generated page into a file you can edit">
                        Customize
                    </ToolbarButton>
                </>
            ) : (
                <>
                    {other && (
                        <ToolbarButton onClick={() => onMove(other)} disabled={busy}
                            title={other === 'shared' ? 'Move to dashboards/ so it is committed' : 'Move to dashboards/user/ so it is not committed'}>
                            {other === 'shared' ? 'Share' : 'Unshare'}
                        </ToolbarButton>
                    )}
                    <ToolbarButton danger onClick={onDelete} disabled={busy}>
                        {resolved.shadows ? 'Remove override' : resolved.builtin ? 'Reset to generated' : 'Delete'}
                    </ToolbarButton>
                    <ToolbarButton primary onClick={() => onEdit()}>Edit</ToolbarButton>
                </>
            )}
        </div>
    );
}

// ─── Markdown editor ─────────────────────────────────────────────────────────

function MarkdownEditor({ value, onChange, onSave, systemId }: {
    value: string;
    onChange: (value: string) => void;
    onSave: () => void;
    systemId?: string;
}) {
    const model = useScopedModel();
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const [showAddWidget, setShowAddWidget] = useState(false);
    const diagrams = useMemo(
        () => [...(model?.diagrams ?? [])].sort((a, b) => a.name.localeCompare(b.name)),
        [model?.diagrams],
    );

    /** Insert a directive on its own line at the cursor — the parser needs that. */
    const insertBlock = (text: string) => {
        const el = textareaRef.current;
        const start = el?.selectionStart ?? value.length;
        const end = el?.selectionEnd ?? value.length;
        const before = value.slice(0, start);
        const after = value.slice(end);
        const lead = before === '' || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
        const trail = after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
        const next = `${before}${lead}${text}${trail}${after}`;
        onChange(next);
        const caret = before.length + lead.length + text.length;
        requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(caret, caret); });
    };

    return (
        <div style={{
            width: '44%', minWidth: 340, maxWidth: 720, display: 'flex', flexDirection: 'column',
            borderRight: '1px solid #E2E8F0', background: '#FFFFFF',
        }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderBottom: '1px solid #EEF2F6', background: '#F8FAFC', flexWrap: 'wrap' }}>
                <button
                    type="button"
                    onClick={() => setShowAddWidget(true)}
                    title="Build and insert a live memo-widget block"
                    style={{
                        padding: '4px 10px',
                        borderRadius: 6,
                        border: 'none',
                        background: '#0E8F6E',
                        color: '#FFFFFF',
                        fontSize: '12px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                    }}
                >
                    + Add widget
                </button>
                <select
                    aria-label="Insert diagram"
                    value=""
                    onChange={e => { if (e.target.value) insertBlock(`{{diagram:${e.target.value}}}`); }}
                    style={{ fontSize: '12px', padding: '4px 6px', borderRadius: 6, border: '1px solid #D8E0E4', background: '#FFFFFF', maxWidth: 220 }}
                >
                    <option value="">Insert diagram…</option>
                    {diagrams.map(d => (
                        <option key={d.id} value={d.id}>{d.name} · {d.viewKind || d.diagramType}</option>
                    ))}
                </select>
                <select
                    aria-label="Insert widget"
                    value=""
                    onChange={e => { if (e.target.value) insertBlock(`{{widget:${e.target.value}}}`); }}
                    style={{ fontSize: '12px', padding: '4px 6px', borderRadius: 6, border: '1px solid #D8E0E4', background: '#FFFFFF' }}
                >
                    <option value="">Insert built-in…</option>
                    {['title', 'header', 'stats', 'health', 'coverage', 'next-action', 'jump-back-in', 'favorites', 'recent-views', 'recent-elements', 'viewpoint-dashboards', 'feature-dashboards', 'dashboards', 'diagrams'].map(w => <option key={w} value={w}>{w}</option>)}
                </select>
                <span style={{ flex: 1 }} />
                <span style={{ fontSize: '11px', color: '#94A3B8' }}>Markdown · preview is live</span>
            </div>
            <textarea
                ref={textareaRef}
                aria-label="Dashboard markdown"
                value={value}
                spellCheck={false}
                onChange={e => onChange(e.target.value)}
                onKeyDown={e => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); onSave(); }
                }}
                style={{
                    flex: 1, resize: 'none', border: 'none', outline: 'none', padding: '14px 16px',
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '13px', lineHeight: 1.6,
                    color: '#1E293B', background: '#FFFFFF',
                }}
            />
            {showAddWidget && (
                <WidgetInsertDialog
                    model={model}
                    systemId={systemId}
                    onInsert={block => insertBlock(block)}
                    onClose={() => setShowAddWidget(false)}
                />
            )}
        </div>
    );
}

