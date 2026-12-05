import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useModelStore } from '../store/model-store';
import { isFeatureEnabled } from '../config/feature-flags';
import { guideWorkspaceName } from '../lib/workspace-scope';
import { requestGuide } from '../store/ws-client';
import { nextStep, stepsForRole } from '../lib/guide-view';
import { useScopedModel, useScopedValidation } from '../store/scoped-model';
import { LAYER_LABELS } from '../constants';
import type { MemoModelDTO, DashboardScope } from '@memoarchitect/tools/browser';
import { DashboardPage } from './DashboardPage';
import { HOME_DASHBOARD_ID, SCOPE_HINT, dashboardChoices, viewFor, viewpointDashboardId } from '../dashboard/dashboards';
import { AddTile, PageTile, PageTileForm, PageTiles, Segmented } from '../components/ui/PageTiles';
import { useCreateDashboard } from '../store/create-dashboard';
import { computeExplorerGroupTree, explorerRowCounts } from '../components/ExplorerPanel';
import { useOpenDomain } from '../lib/open-domain';
import { FavoritesWidget, RecentElementsWidget, RecentViewsWidget } from '../components/FavoritesWidgets';
import * as elementColors from '../lib/element-colors';

// ─── Dashboard — Home View (#36 + #131) ────────────────────────────────────
//
// Default landing view shown after the model loads. The page itself is a
// markdown dashboard (id `home`) — built-in unless the project or the user has
// customized it — and the sections below are its widgets:
//
//   {{widget:header}}      project name and date
//   {{widget:stats}}       headline stat cards (elements, relationships, …)
//   {{widget:coverage}}    CoSMA coverage tiles (risk / requirements / …)
//   {{widget:next-action}} NextActionPanel (#131)
//   {{widget:next-steps}}  NextActionPanel beside the quick-action buttons
//   {{widget:viewpoint-dashboards}}  a link to every viewpoint's dashboard
//   {{widget:diagrams}}    model view count
//   {{widget:favorites}} {{widget:recent-views}} {{widget:recent-elements}}
//                          this person's favorites and what they opened last (memo.user.yaml)
//
// Any dashboard or document can use them. See plans/memo-custom-dashboards.md.
// ─────────────────────────────────────────────────────────────────────────────

// ─── Stats computation ───────────────────────────────────────────────────────

interface DashboardStats {
    totalElements: number;
    totalRelationships: number;
    violations: number;
    completenessPercent: number;
    // Layer counts
    riskCount: number;
    requirementsCount: number;
    architectureCount: number;
    verificationCount: number;
    // Specific kind counts for NextAction
    hazardCount: number;
    requirementCount: number;
    riskControlCount: number;
    systemCount: number;
    testCount: number;
    mitigatesCount: number;
    verificationLinkCount: number;
    // Diagrams
    diagramCount: number;
    // Project name
    modelName: string;
}

/** What the explorer counts per domain and per group; see `explorerRowCounts`. */
type ExplorerCounts = ReturnType<typeof explorerRowCounts>;

function computeDashboardStats(
    model: MemoModelDTO, violations: number, completenessPercent: number, explorer: ExplorerCounts,
): DashboardStats {
    const elements = Object.values(model.elements);

    const kindLower: Record<string, number> = {};
    for (const el of elements) {
        kindLower[el.kind.toLowerCase()] = (kindLower[el.kind.toLowerCase()] || 0) + 1;
    }

    const relTypeCounts: Record<string, number> = {};
    for (const rel of model.relationships) {
        relTypeCounts[rel.type.toLowerCase()] = (relTypeCounts[rel.type.toLowerCase()] || 0) + 1;
    }

    return {
        totalElements: elements.length,
        totalRelationships: model.relationships.length,
        violations,
        completenessPercent,
        // The coverage tiles read the explorer's own placement (the ontology's
        // ExplorerClassification), so a tile and the explorer branch it names
        // agree. Reading `el.layer` here counted layer ids the ontology no
        // longer declares (`risk`, `assurance`), and Risk and Verification
        // showed 0 beside an explorer listing hundreds.
        riskCount: explorer.byGroup.get('safety-risk') ?? 0,
        requirementsCount: explorer.byGroup.get('requirements') ?? 0,
        architectureCount: explorer.byDomain.get('architecture') ?? 0,
        verificationCount: explorer.byGroup.get('verification-validation') ?? 0,
        hazardCount: kindLower['hazard'] || 0,
        // All ontology requirement defs: Requirement (requirementType:
        // system/software/hardware/…), SecurityRequirement
        requirementCount: Object.entries(kindLower)
            .filter(([k]) => k.endsWith('requirement'))
            .reduce((sum, [, n]) => sum + n, 0),
        riskControlCount: kindLower['riskcontrol'] || 0,
        systemCount: (kindLower['system'] || 0) + (kindLower['subsystem'] || 0)
            + (kindLower['softwaresystem'] || 0) + (kindLower['logicalcomponent'] || 0)
            + (kindLower['hardwareassembly'] || 0) + (kindLower['softwarecomponent'] || 0)
            + (kindLower['processingnode'] || 0),
        // Ontology verification kinds (VerificationCase, ValidationCase,
        // TestArtifact) plus the legacy "Test" kind
        testCount: (kindLower['verificationcase'] || 0) + (kindLower['validationcase'] || 0)
            + (kindLower['testartifact'] || 0) + (kindLower['test'] || 0),
        // Relationship names vary between legacy ("mitigates") and ontology
        // ("MitigatesHazard", "MitigatedByControl") conventions
        mitigatesCount: Object.entries(relTypeCounts)
            .filter(([t]) => t.startsWith('mitigat'))
            .reduce((sum, [, n]) => sum + n, 0),
        // Verification traceability: VerifiedBy, Validates, TestedByUsability
        // (ontology) or legacy "verifies"
        verificationLinkCount: Object.entries(relTypeCounts)
            .filter(([t]) => t.startsWith('verif') || t.startsWith('validate') || t === 'testedbyusability')
            .reduce((sum, [, n]) => sum + n, 0),
        diagramCount: model.diagrams?.length ?? 0,
        modelName: model.metadata?.modelName || (model as any).name || 'My Device Model',
    };
}

// ─── Sub-components ──────────────────────────────────────────────────────────

function StatCard({ label, value, color, subtitle }: { label: string; value: number | string; color: string; subtitle?: string }) {
    return (
        <div style={{
            background: '#FFFFFF', border: '1px solid #E5E5E0', borderRadius: '12px',
            padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: '4px',
        }}>
            <div style={{ fontSize: '28px', fontWeight: 800, color, lineHeight: 1 }}>{value}</div>
            <div style={{ fontSize: '12px', fontWeight: 600, color: '#374151' }}>{label}</div>
            {subtitle && <div style={{ fontSize: '11px', color: '#9CA3AF' }}>{subtitle}</div>}
        </div>
    );
}

function CoverageTile({ layer, label, count, color, onClick }: {
    layer: string; label: string; count: number; color: string; onClick: () => void;
}) {
    const hasContent = count > 0;
    return (
        <button
            onClick={onClick}
            style={{
                background: hasContent ? `${color}12` : '#F9FAFB',
                border: `1px solid ${hasContent ? color + '30' : '#E5E5E0'}`,
                borderRadius: '12px', padding: '16px', cursor: 'pointer',
                textAlign: 'left', transition: 'all 0.15s',
            }}
            onMouseEnter={e => {
                e.currentTarget.style.background = hasContent ? `${color}20` : '#F3F4F6';
                e.currentTarget.style.transform = 'translateY(-1px)';
                e.currentTarget.style.boxShadow = '0 4px 12px rgba(0,0,0,0.08)';
            }}
            onMouseLeave={e => {
                e.currentTarget.style.background = hasContent ? `${color}12` : '#F9FAFB';
                e.currentTarget.style.transform = 'none';
                e.currentTarget.style.boxShadow = 'none';
            }}
        >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                <span style={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.06em', color: hasContent ? color : '#9CA3AF' }}>
                    {label}
                </span>
                <span style={{
                    fontSize: '10px', fontWeight: 600, padding: '2px 8px', borderRadius: '999px',
                    background: hasContent ? color + '20' : '#F3F4F6',
                    color: hasContent ? color : '#9CA3AF',
                }}>
                    {count} elements
                </span>
            </div>
            <div style={{ width: '100%', height: '4px', background: '#F3F4F6', borderRadius: '2px' }}>
                <div style={{
                    height: '100%', borderRadius: '2px', background: hasContent ? color : 'transparent',
                    width: hasContent ? `${Math.min(100, (count / 10) * 100)}%` : '0',
                    transition: 'width 0.4s ease',
                }} />
            </div>
            <div style={{ fontSize: '11px', color: '#9CA3AF', marginTop: '8px' }}>
                {hasContent ? 'Click to explore →' : 'Not started'}
            </div>
        </button>
    );
}

function QuickActionButton({ icon, label, onClick, variant = 'secondary' }: {
    icon: string; label: string; onClick: () => void; variant?: 'primary' | 'secondary';
}) {
    const isPrimary = variant === 'primary';
    return (
        <button
            onClick={onClick}
            style={{
                display: 'flex', alignItems: 'center', gap: '8px',
                padding: '10px 16px', borderRadius: '8px', cursor: 'pointer',
                fontSize: '13px', fontWeight: 600, border: 'none',
                background: isPrimary ? '#1B3A4B' : 'rgba(255,255,255,0.7)',
                color: isPrimary ? '#FFFFFF' : '#374151',
                backdropFilter: 'blur(4px)',
                transition: 'all 0.15s',
            }}
            onMouseEnter={e => {
                e.currentTarget.style.background = isPrimary ? '#244D63' : 'rgba(255,255,255,0.95)';
                e.currentTarget.style.boxShadow = '0 2px 8px rgba(0,0,0,0.1)';
            }}
            onMouseLeave={e => {
                e.currentTarget.style.background = isPrimary ? '#1B3A4B' : 'rgba(255,255,255,0.7)';
                e.currentTarget.style.boxShadow = 'none';
            }}
        >
            <span>{icon}</span>
            <span>{label}</span>
        </button>
    );
}

// ─── Widget data ─────────────────────────────────────────────────────────────

function useDashboardData() {
    const model = useScopedModel();
    const validation = useScopedValidation();
    const completeness = useModelStore(s => s.completeness);
    const availableOntologies = useModelStore(s => s.availableOntologies);

    const violationCount = validation?.violations?.length ?? 0;
    const completenessPercent = useMemo(() => {
        if (typeof completeness?.overall === 'number') return Math.round(completeness.overall);
        if (!completeness?.layers || completeness.layers.length === 0) return 0;
        const avg = completeness.layers.reduce((sum: number, l: any) => sum + (l.completeness || 0), 0) / completeness.layers.length;
        return Math.round(avg);
    }, [completeness]);

    const explorer = useMemo(
        () => explorerRowCounts(model ? computeExplorerGroupTree(
            Object.values(model.elements),
            '',
            model.registries?.kinds ?? [],
            availableOntologies,
            model.packages ?? [],
            undefined,
            model.relationships ?? [],
            model.viewpoints ?? [],
        ) : []),
        [model, availableOntologies],
    );
    const stats = useMemo(
        () => model ? computeDashboardStats(model, violationCount, completenessPercent, explorer) : null,
        [model, violationCount, completenessPercent, explorer]
    );
    return { stats, violationCount, completenessPercent };
}

const SECTION_HEADING: React.CSSProperties = {
    fontSize: '11px', fontWeight: 700, letterSpacing: '0.08em', color: '#7A9BAA', margin: '0 0 12px 0',
};

// ─── Widgets ─────────────────────────────────────────────────────────────────

function HeaderWidget() {
    const { stats } = useDashboardData();
    if (!stats) return null;
    return (
        <div className="memo-widget" style={{ marginBottom: '28px' }}>
            <div style={{ position: 'relative', width: 260, height: 154, overflow: 'hidden', margin: '0 auto -10px', opacity: 0.62 }} title="MEMO Architect" aria-label="MEMO Architect">
                <img src="/logo.png" alt="" aria-hidden="true" style={{ width: 260, height: 260, objectFit: 'contain', transform: 'translateY(-32px)', mixBlendMode: 'multiply' }} />
                <span style={{ position: 'absolute', left: '59%', top: 115, color: '#8B949E', fontSize: 20, fontWeight: 600, letterSpacing: '0.02em', whiteSpace: 'nowrap' }}>
                    Architect
                </span>
            </div>
            <div>
                <h1 style={{ fontSize: '22px', fontWeight: 800, color: '#1B3A4B', margin: '0 0 4px 0' }}>
                    {stats.modelName}
                </h1>
                <p style={{ fontSize: '13px', color: '#4B6E80', margin: 0 }}>
                    Model dashboard · {new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
                </p>
            </div>
        </div>
    );
}

function StatsWidget() {
    const { stats, violationCount, completenessPercent } = useDashboardData();
    if (!stats) return null;
    return (
        <div className="memo-widget" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px', marginBottom: '24px' }}>
            <StatCard label="Elements" value={stats.totalElements} color="#1B3A4B" />
            <StatCard label="Relationships" value={stats.totalRelationships} color="#4A90D9" />
            <StatCard
                label="Completeness"
                value={`${completenessPercent}%`}
                color={completenessPercent >= 70 ? '#2ECC71' : completenessPercent >= 40 ? '#F39C12' : '#E74C3C'}
            />
            <StatCard
                label="Violations"
                value={violationCount}
                color={violationCount === 0 ? '#2ECC71' : '#E74C3C'}
                subtitle={violationCount === 0 ? 'All rules passing' : 'Open the GapBar'}
            />
        </div>
    );
}

function CoverageWidget() {
    const { stats } = useDashboardData();
    const setActiveView = useModelStore(s => s.setActiveView);
    const setExplorerTab = useModelStore(s => s.setExplorerTab);
    const openDomain = useOpenDomain();
    const navigate = useNavigate();
    if (!stats) return null;
    return (
        <div className="memo-widget" style={{ marginBottom: '24px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
                <CoverageTile
                    layer="requirements" label="Requirements"
                    count={stats.requirementsCount}
                    color={elementColors.kindColor('MemoRequirementElement')}
                    onClick={() => openDomain('assurance')}
                />
                <CoverageTile
                    layer="risk" label="Risk"
                    count={stats.riskCount}
                    color={elementColors.kindColor('RiskItem')}
                    onClick={() => openDomain('assurance')}
                />
                <CoverageTile
                    layer="logical" label="Architecture"
                    count={stats.architectureCount}
                    color={elementColors.kindColor('LogicalComponent')}
                    onClick={() => { setExplorerTab('views'); navigate('/viewpoints'); }}
                />
                <CoverageTile
                    layer="verification" label="Verification"
                    count={stats.verificationCount}
                    color={elementColors.kindColor('MemoVerificationCase')}
                    onClick={() => setActiveView({ type: 'traceability' })}
                />
            </div>
        </div>
    );
}

/**
 * The next step of the method, from the Guide: the first step the person's role works at that is open for
 * the workspace they are in. It replaces a hand-written ladder of kind counts, which named kinds and
 * thresholds of its own and knew nothing of the method the model is governed by.
 */
function NextActionPanel({ compact }: { stats?: DashboardStats; compact?: boolean }) {
    const guide = useModelStore(s => s.guide);
    const role = useModelStore(s => s.role);
    const workspace = useModelStore(s => s.workspace);
    const model = useModelStore(s => s.model);
    const connected = useModelStore(s => s.connected);
    const setActiveView = useModelStore(s => s.setActiveView);
    const revision = model?.revision;
    useEffect(() => {
        if (!connected) return;
        requestGuide(guideWorkspaceName(model, workspace)).catch(() => undefined);
    }, [connected, workspace, revision]); // eslint-disable-line react-hooks/exhaustive-deps
    const steps = stepsForRole(guide?.steps ?? [], role);
    const next = nextStep(steps);
    const done = steps.length > 0 && steps.every(step => step.state === 'done' || step.state === 'no-criterion');
    return (
        <div data-testid="next-action" style={{
            background: next ? 'rgba(243,156,18,0.06)' : 'rgba(46,204,113,0.06)',
            border: `1px solid ${next ? '#F39C1230' : '#2ECC7130'}`,
            borderRadius: '12px', padding: '16px 20px',
        }}>
            {!compact && (
                <div style={{ ...SECTION_HEADING, marginBottom: '10px' }}>
                    🧭 Next Step of the Method
                </div>
            )}
            <div style={{ fontSize: '14px', fontWeight: 700, color: '#1B3A4B', marginBottom: '6px' }}>
                {!guide ? 'Reading the method…' : guide.error ? 'The method could not be read' : next ? (next.label ?? next.name) : done ? 'Every step is done' : 'No step is open'}
            </div>
            <div style={{ fontSize: '12px', color: '#4B6E80', lineHeight: '1.6' }}>
                {guide?.error ?? (next ? `${next.objective ?? ''}${next.reasons.length > 0 ? ` Missing: ${next.reasons.join('; ')}.` : ''}` : done ? 'Open the Guide to see each step.' : 'The remaining steps wait behind one that is not done.')}
            </div>
            <button
                onClick={() => setActiveView({ type: 'guide' })}
                style={{
                    marginTop: '14px', padding: '8px 14px', fontSize: '12px', fontWeight: 600,
                    background: '#1B3A4B', color: '#FFFFFF', border: 'none',
                    borderRadius: '6px', cursor: 'pointer',
                }}
            >
                Open the Guide →
            </button>
        </div>
    );
}

function NextActionWidget() {
    const { stats } = useDashboardData();
    if (!stats || !isFeatureEnabled('guide')) return null;
    return <div className="memo-widget" style={{ marginBottom: '16px' }}><NextActionPanel stats={stats} compact /></div>;
}

/**
 * The original two-column card: next step beside quick actions.
 *
 * Kept for pages that already use it. The built-in home now writes the quick
 * actions as a markdown link list, which a user can read and edit.
 */
function NextStepsWidget() {
    const { stats } = useDashboardData();
    const setActiveView = useModelStore(s => s.setActiveView);
    const setExplorerTab = useModelStore(s => s.setExplorerTab);
    const toggleGapBar = useModelStore(s => s.toggleGapBar);
    const navigate = useNavigate();
    if (!stats) return null;

    return (
        <div className="memo-widget" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px', marginBottom: '24px' }}>
            {isFeatureEnabled('guide') && <NextActionPanel stats={stats} />}

            {/* Quick actions */}
            <div style={{
                background: 'rgba(255,255,255,0.6)', border: '1px solid rgba(255,255,255,0.9)',
                borderRadius: '12px', padding: '20px', backdropFilter: 'blur(4px)',
            }}>
                <div style={{ ...SECTION_HEADING, marginBottom: '14px' }}>
                    Quick Actions
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {/* The explorer is a side panel, and `showExplorer`
                        in App.tsx hides it on the dashboard — so
                        setting its tab without also leaving the
                        dashboard changes a tab on a panel that is not
                        mounted, which is why these two did nothing at
                        all. The layer-coverage cards above always got
                        this right; these did not. */}
                    <QuickActionButton icon="🗂️" label="Browse Model" onClick={() => { setExplorerTab('model'); navigate('/catalog'); }} />
                    <QuickActionButton icon="📊" label="Open Viewpoints" onClick={() => { setExplorerTab('views'); navigate('/viewpoints'); }} />
                    <QuickActionButton icon="↔️" label="Traceability Matrix" onClick={() => setActiveView({ type: 'traceability' })} />
                    <QuickActionButton icon="📋" label="First Review Dashboard" onClick={() => setActiveView({ type: 'review-dashboard' })} />
                    <QuickActionButton icon="✅" label="Check Completeness" onClick={() => toggleGapBar()} />
                    <QuickActionButton icon="📈" label="Full Statistics" onClick={() => setActiveView({ type: 'statistics' })} />
                </div>
            </div>
        </div>
    );
}

/** One row per viewpoint, each linking to its dashboard — generated or customized. */
function ViewpointDashboardsWidget() {
    const model = useModelStore(s => s.model);
    const dashboards = useModelStore(s => s.dashboards);
    const setActiveView = useModelStore(s => s.setActiveView);
    const viewpoints = useMemo(
        () => (model?.viewpoints ?? []).filter(vp => !vp.id.startsWith('__'))
            .sort((a, b) => (a.explorerOrder ?? 999) - (b.explorerOrder ?? 999) || a.label.localeCompare(b.label)),
        [model?.viewpoints],
    );
    if (viewpoints.length === 0) {
        return <p className="memo-widget" style={{ fontSize: 12, color: '#6B7280' }}><em>This model declares no viewpoints yet.</em></p>;
    }
    return (
        <PageTiles label="Viewpoint dashboards">
            {viewpoints.map(vp => {
                const id = viewpointDashboardId(vp.id);
                const file = dashboards.find(d => d.id === id);
                const views = (model?.diagrams ?? []).filter(d => d.viewpointId === vp.id || d.viewpointIds?.includes(vp.id)).length;
                return <PageTile key={vp.id} title={vp.label} onOpen={() => setActiveView({ type: 'custom-dashboard', dashboardId: id })}
                    caption={`${views} view${views === 1 ? '' : 's'} · ${file ? (file.scope === 'shared' ? 'written by the team' : 'your notes') : 'not written yet'}`} />;
            })}
        </PageTiles>
    );
}

/** The custom dashboards, each a tile, and a tile to start one. */
function CustomDashboardsWidget() {
    const model = useModelStore(s => s.model);
    const dashboards = useModelStore(s => s.dashboards);
    const setActiveView = useModelStore(s => s.setActiveView);
    const { others } = useMemo(() => dashboardChoices(dashboards, model), [dashboards, model]);
    if (!isFeatureEnabled('custom-dashboards')) return null;
    const mine = new Set(dashboards.filter(d => d.scope === 'user').map(d => d.id));
    return (
        <PageTiles label="Your dashboards">
            {others.map(d => {
                // A shared file hidden by the person's own copy opens pinned, so both stay reachable.
                const hidden = d.scope === 'shared' && mine.has(d.id);
                return <PageTile key={`${d.scope}:${d.id}`} title={d.title}
                    caption={d.scope === 'user' ? 'Only me' : hidden ? 'Shared · your copy hides it' : 'Shared'}
                    onOpen={() => setActiveView(viewFor(d.id, hidden ? 'shared' : undefined))} />;
            })}
            <NewDashboardTile />
        </PageTiles>
    );
}

const SCOPE_CHOICES = [
    { value: 'user' as const, label: 'Only me', title: SCOPE_HINT.user },
    { value: 'shared' as const, label: 'Shared', title: SCOPE_HINT.shared },
];

/** "New dashboard": a tile that opens into a name and who sees it, in place. */
function NewDashboardTile() {
    const { create, busy, error } = useCreateDashboard();
    const [open, setOpen] = useState(false);
    const [title, setTitle] = useState('');
    const [scope, setScope] = useState<DashboardScope>('user');
    if (!open) return <AddTile label="New dashboard" onAdd={() => setOpen(true)} />;
    const close = () => { setOpen(false); setTitle(''); };
    return (
        <PageTileForm>
            <form onSubmit={event => { event.preventDefault(); void create(title, scope).then(made => { if (made) close(); }); }}
                onKeyDown={event => { if (event.key === 'Escape') close(); }} style={{ display: 'contents' }}>
                <input className="pt-input" aria-label="New dashboard title" placeholder="Title" autoFocus
                    value={title} onChange={event => setTitle(event.target.value)} />
                <div className="pt-actions">
                    <Segmented label="Who sees it" options={SCOPE_CHOICES} value={scope} onChange={setScope} />
                    <span className="pt-spacer" />
                    <button type="button" className="pt-button" onClick={close}>Cancel</button>
                    <button type="submit" className="pt-button pt-button--primary" disabled={busy || !title.trim()}>{busy ? 'Creating…' : 'Create'}</button>
                </div>
                {error && <div role="alert" className="pt-error">{error}</div>}
            </form>
        </PageTileForm>
    );
}

function DiagramsWidget() {
    const { stats } = useDashboardData();
    const setExplorerTab = useModelStore(s => s.setExplorerTab);
    const navigate = useNavigate();
    if (!stats || stats.diagramCount === 0) return null;
    return (
        <div className="memo-widget" style={{
            background: 'rgba(255,255,255,0.6)', border: '1px solid rgba(255,255,255,0.9)',
            borderRadius: '12px', padding: '16px 20px', backdropFilter: 'blur(4px)', marginBottom: '24px',
        }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ fontSize: '13px', fontWeight: 600, color: '#374151' }}>
                    {stats.diagramCount} model view{stats.diagramCount !== 1 ? 's' : ''} in this project
                </div>
                <button
                    onClick={() => { setExplorerTab('views'); navigate('/viewpoints'); }}
                    style={{
                        fontSize: '12px', color: '#4A90D9', background: 'none', border: 'none',
                        cursor: 'pointer', fontWeight: 600,
                    }}
                >
                    Browse viewpoints →
                </button>
            </div>
        </div>
    );
}

/** Every `{{widget:name}}` a dashboard or document can use. */
export const DASHBOARD_WIDGETS: Record<string, () => ReactNode> = {
    header: () => <HeaderWidget />,
    stats: () => <StatsWidget />,
    coverage: () => <CoverageWidget />,
    'next-action': () => <NextActionWidget />,
    'next-steps': () => <NextStepsWidget />,
    'viewpoint-dashboards': () => <ViewpointDashboardsWidget />,
    dashboards: () => <CustomDashboardsWidget />,
    diagrams: () => <DiagramsWidget />,
};

/** A person's own widgets: on a dashboard, never in a DHF document, which the team shares. */
export const PERSONAL_WIDGETS: Record<string, () => ReactNode> = {
    favorites: () => <FavoritesWidget />,
    'recent-views': () => <RecentViewsWidget />,
    'recent-elements': () => <RecentElementsWidget />,
};

const DASHBOARD_PAGE_WIDGETS = { ...DASHBOARD_WIDGETS, ...PERSONAL_WIDGETS };

// ─── Home dashboard ──────────────────────────────────────────────────────────

export function Dashboard() {
    // Re-render when a feature is switched on or off in Settings: isFeatureEnabled reads the saved list.
    useModelStore(state => state.features);
    return <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0, minHeight: 0 }}><DashboardPage dashboardId={HOME_DASHBOARD_ID} widgets={DASHBOARD_PAGE_WIDGETS} /></div>;
}

/** Any custom dashboard, by id; `scope` pins a shadowed shared copy. */
export function CustomDashboard({ dashboardId, scope }: { dashboardId: string; scope?: DashboardScope }) {
    return <DashboardPage dashboardId={dashboardId} scope={scope} widgets={DASHBOARD_PAGE_WIDGETS} />;
}
