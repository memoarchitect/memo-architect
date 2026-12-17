import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useModelStore } from '../store/model-store';
import './home-dashboard.css';
import { isFeatureEnabled } from '../config/feature-flags';
import { guideWorkspaceName } from '../lib/workspace-scope';
import { requestGuide } from '../store/ws-client';
import { nextStep, stepsForRole } from '../lib/guide-view';
import { useScopedModel, useScopedValidation } from '../store/scoped-model';
import { LAYER_LABELS, normalizeLayerId } from '../constants';
import { healthNumbers, healthTrend, type DashboardScope, type HealthNumbers, type MemoElement, type MemoModelDTO } from '@engine/browser';
import { DashboardPage } from './DashboardPage';
import { HOME_DASHBOARD_ID, SCOPE_HINT, dashboardChoices, dashboardFirstLine, listedViewpoints, viewpointsInCategory, viewpointsWithoutCategory, viewFor, viewpointDashboardId } from '../dashboard/dashboards';
import { AddTile, PageTile, PageTileForm, PageTiles } from '../components/ui/PageTiles';
import { Segmented } from '../components/ui/Controls';
import { ArtCard, Bar, BarTable, Bars, GLYPHS, NextCard, PreviewCard, WideCard, toneOf } from '../components/ui/Cards';
import { Rail } from '../components/ui/Rail';
import { useShelfNote } from '../components/ui/Shelf';
import { useCreateDashboard } from '../store/create-dashboard';
import { explorerTaxonomy } from '../components/ExplorerPanel';
import { coverageBySystem, coverageOf, type Coverage, type Placement } from '../lib/system-coverage';
import { listsBySystem } from '../lib/system-sections';
import { useOpenDomain } from '../lib/open-domain';
import { NAV_ENTRIES, NAV_SECTIONS } from '../navigation/nav-sections';
import { useNavigation } from '../navigation/use-navigation';
import { Donut } from '../components/ui/Donut';
import { Sparkline } from '../components/ui/Sparkline';
import { FavoritesWidget, JumpBackInWidget, RecentElementsWidget, RecentViewsWidget } from '../components/FavoritesWidgets';
import * as elementColors from '../lib/element-colors';
import { ExploreLandingPage } from './ExploreLandingPage';

// ─── Dashboard — Home View (#36 + #131) ────────────────────────────────────
//
// Default landing view shown after the model loads. The page itself is a
// markdown dashboard (id `home`) — built-in unless the project or the user has
// customized it — and the sections below are its widgets:
//
//   {{widget:title}}       project name and what it holds, as the page's title
//   {{widget:header}}      project name and date, with the numbers
//   {{widget:health}}      the numbers, layer coverage and the method's next step
//   {{widget:jump-back-in}}  recent views, recent elements and favorites, one at a time
//   {{widget:feature-dashboards}}  Architect's own pages built from the model (traceability, review, …)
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

function computeDashboardStats(
    model: MemoModelDTO, violations: number, completenessPercent: number, coverage: Coverage,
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
        // Placed as the explorer places them, by the ontology's ExplorerClassification. Reading `el.layer` here counted layer ids the ontology no
        // longer declares (`risk`, `assurance`), and Risk and Verification
        // showed 0 beside an explorer listing hundreds.
        riskCount: coverage.risk,
        requirementsCount: coverage.requirements,
        architectureCount: coverage.architecture,
        verificationCount: coverage.verification,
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

type StatTone = 'good' | 'warn' | 'bad';

const TONE_COLOR: Record<StatTone, string> = { good: '#2DD4A8', warn: '#F5B041', bad: '#FF6B6B' };

/** How a number moved since the last merge to the main line: the change, and whether that is good. */
interface StatChange {
    by: number;
    /** The main line the history was read from, as the project's settings name it: never named here. */
    branch: string;
    /** What the change is measured from, for the chip's tooltip. */
    since: string;
    /** "pts" for a percentage. */
    unit?: string;
    /** Fewer is better (open problems). */
    fewerIsBetter?: boolean;
}

/**
 * One number on the Home: the number (a percentage as a donut, the app's one way to show a share), the change
 * since the last merge to the main line, and its line through every merge to now.
 */
function StatCard({ label, value, percent, tone, subtitle, onClick, change, series, color, branch }: {
    label: string; value?: number | string; percent?: number; tone?: StatTone; subtitle?: string; onClick?: () => void;
    change?: StatChange; series?: readonly number[]; color: string; branch?: string;
}) {
    const className = tone ? `hd-stat hd-stat--${tone}` : 'hd-stat';
    const better = change && change.by !== 0 ? (change.by > 0) !== !!change.fewerIsBetter : undefined;
    const body = <>
        <span className="hd-stat-head">
            <span className="hd-stat-label">{label}</span>
            {change && (
                <span className={`hd-stat-change${better === undefined ? '' : better ? ' hd-stat-change--good' : ' hd-stat-change--bad'}`}
                    title={`Since the last merge to ${change.branch}: ${change.since}`}>
                    {change.by > 0 ? '+' : change.by < 0 ? '−' : '±'}{Math.abs(change.by).toLocaleString()}{change.unit ? ` ${change.unit}` : ''}
                </span>
            )}
        </span>
        {percent !== undefined
            ? <span className="hd-stat-value"><Donut percent={percent} label={label} color={tone ? TONE_COLOR[tone] : color} size={60} /></span>
            : <span className="hd-stat-value">{value}</span>}
        {series && <Sparkline values={series} color={color} label={`${label} at each merge to ${branch ?? 'the main line'}, then now`} />}
        {subtitle && <span className="hd-stat-note">{subtitle}</span>}
    </>;
    return onClick ? <button type="button" className={className} onClick={onClick}>{body}</button> : <div className={className}>{body}</div>;
}

function CoverageTile({ label, count, color, onClick }: {
    layer: string; label: string; count: number; color: string; onClick: () => void;
}) {
    const hasContent = count > 0;
    return (
        <button type="button" onClick={onClick} className={hasContent ? 'hd-cover' : 'hd-cover hd-cover--empty'}>
            <span className="hd-cover-head">
                <span className="hd-cover-name">{label}</span>
                <span className="hd-cover-count">{hasContent ? `${count} elements` : 'Not started'}</span>
            </span>
            <span className="hd-cover-bar">
                <span className="hd-cover-fill" style={{ display: 'block', background: color, width: hasContent ? `${Math.min(100, (count / 10) * 100)}%` : '0' }} />
            </span>
        </button>
    );
}

function QuickActionButton({ icon, label, onClick, variant = 'secondary' }: {
    icon: string; label: string; onClick: () => void; variant?: 'primary' | 'secondary';
}) {
    return (
        <button type="button" onClick={onClick} className={variant === 'primary' ? 'hd-action hd-action--primary' : 'hd-action'}>
            <span aria-hidden="true">{icon}</span><span>{label}</span>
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

    const coverage = useMemo(
        () => coverageOf(Object.values(model?.elements ?? {}), placementBy(availableOntologies)),
        [model, availableOntologies],
    );
    const stats = useMemo(
        () => model ? computeDashboardStats(model, violationCount, completenessPercent, coverage) : null,
        [model, violationCount, completenessPercent, coverage]
    );
    return { stats, violationCount, completenessPercent };
}

const SECTION_HEADING: React.CSSProperties = {
    fontSize: '11px', fontWeight: 700, letterSpacing: '0.08em', color: '#7A9BAA', margin: '0 0 12px 0',
};

// ─── Widgets ─────────────────────────────────────────────────────────────────

/** The model's name as the page's title, and its numbers. */
function HeaderWidget() {
    const { stats } = useDashboardData();
    const viewpoints = useModelStore(s => s.model?.viewpoints?.length ?? 0);
    if (!stats) return null;
    return (
        <div className="memo-widget hd-hero">
            <h1 className="hd-title">{stats.modelName}</h1>
            <p className="hd-subtitle">
                {stats.diagramCount} views across {viewpoints} viewpoints · {new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
            </p>
            <StatRow />
        </div>
    );
}

/**
 * The model's four numbers, for the chosen system, counted by memo-tools' `healthNumbers`. With a history of them
 * (store `healthHistory`, empty until its source ships: KANBAN.md, "Home numbers over time") each card adds its
 * change since the last merge to the main line the history names and its line through the merges.
 */
function StatRow() {
    const model = useModelStore(s => s.model);
    const validation = useModelStore(s => s.validation);
    const completeness = useModelStore(s => s.completeness);
    const workspace = useModelStore(s => s.workspace);
    const history = useModelStore(s => s.healthHistory);
    const toggleGapBar = useModelStore(s => s.toggleGapBar);
    const now = useMemo(() => (model ? healthNumbers(model, validation, completeness, workspace) : null), [model, validation, completeness, workspace]);
    if (!now) return null;
    const trend = healthTrend(now, history, workspace);
    const since = trend.since ? `${trend.since.subject} (${new Date(trend.since.date).toLocaleDateString()})` : '';
    const changeOf = (key: keyof HealthNumbers, extra: Partial<StatChange> = {}): StatChange | undefined =>
        trend.change && history ? { by: trend.change[key], branch: history.branch, since, ...extra } : undefined;
    const percentTone: StatTone = now.completeness >= 70 ? 'good' : now.completeness >= 40 ? 'warn' : 'bad';
    return (
        <div className="hd-stats">
            <StatCard label="Elements" value={now.elements.toLocaleString()} color="#3B7DD8"
                change={changeOf('elements')} series={trend.series.elements} branch={history?.branch} />
            <StatCard label="Relationships" value={now.relationships.toLocaleString()} color="#7C5CD6"
                change={changeOf('relationships')} series={trend.series.relationships} branch={history?.branch} />
            <StatCard label="Completeness" percent={now.completeness} tone={percentTone} color={TONE_COLOR[percentTone]}
                change={changeOf('completeness', { unit: 'pts' })} series={trend.series.completeness} branch={history?.branch} />
            <StatCard label="Violations" value={now.problems.toLocaleString()} tone={now.problems === 0 ? 'good' : 'bad'} color="#D9534F"
                change={changeOf('problems', { fewerIsBetter: true })} series={trend.series.problems} branch={history?.branch}
                subtitle={now.problems === 0 ? 'All rules passing' : 'Open the problems'} onClick={now.problems ? toggleGapBar : undefined} />
        </div>
    );
}

/** The numbers alone, for a page without the header. */
function StatsWidget() {
    return <div className="memo-widget"><StatRow /></div>;
}

/** Where the ontology places an element: by its kind, else by the layer it reports. */
function placementBy(ontologies: Parameters<typeof explorerTaxonomy>[0]): (element: MemoElement) => Placement {
    const taxonomy = explorerTaxonomy(ontologies);
    return element => {
        const layer = normalizeLayerId(element.layer ?? '');
        const domain = taxonomy.groupDomain.get(layer);
        return taxonomy.byKind.get(element.kind) ?? (domain ? { domain, group: layer } : taxonomy.placement.get(layer));
    };
}

/** Each system's elements by layer. Always every system, whichever is open: the table is there to compare them. */
function SystemCoverageTable() {
    const model = useModelStore(s => s.model);
    const ontologies = useModelStore(s => s.availableOntologies);
    const openDomain = useOpenDomain();
    const membership = model?.workspaceMembership;
    const rows = useMemo(
        () => (model && listsBySystem(membership) ? coverageBySystem(Object.values(model.elements), placementBy(ontologies), membership) : []),
        [model, membership, ontologies],
    );
    return (
        <BarTable title="Coverage by system" unit="elements" rowsAre="System"
            columns={[
                { key: 'requirements', label: 'Requirements', color: elementColors.kindColor('MemoRequirementElement'), onOpen: () => openDomain('assurance') },
                { key: 'risk', label: 'Risk', color: elementColors.kindColor('RiskItem'), onOpen: () => openDomain('assurance') },
                { key: 'architecture', label: 'Architecture', color: elementColors.kindColor('LogicalComponent'), onOpen: () => openDomain('architecture') },
                { key: 'verification', label: 'Verification', color: elementColors.kindColor('MemoVerificationCase'), onOpen: () => openDomain('assurance') },
            ]}
            rows={rows.map(row => ({ key: row.key, label: row.label, counts: row.coverage }))}
        />
    );
}

function CoverageWidget() {
    const bySystem = useModelStore(s => listsBySystem(s.model?.workspaceMembership));
    const { stats } = useDashboardData();
    const setActiveView = useModelStore(s => s.setActiveView);
    const setExplorerTab = useModelStore(s => s.setExplorerTab);
    const openDomain = useOpenDomain();
    const navigate = useNavigate();
    if (!stats) return null;
    const layers = [
        { label: 'Requirements', count: stats.requirementsCount, color: elementColors.kindColor('MemoRequirementElement'), open: () => openDomain('assurance') },
        { label: 'Risk', count: stats.riskCount, color: elementColors.kindColor('RiskItem'), open: () => openDomain('assurance') },
        { label: 'Architecture', count: stats.architectureCount, color: elementColors.kindColor('LogicalComponent'), open: () => { setExplorerTab('views'); navigate('/viewpoints'); } },
        { label: 'Verification', count: stats.verificationCount, color: elementColors.kindColor('MemoVerificationCase'), open: () => setActiveView({ type: 'traceability' }) },
    ];
    if (bySystem) return <div className="memo-widget hd-coverage-card"><SystemCoverageTable /></div>;
    const most = Math.max(1, ...layers.map(layer => layer.count));
    return (
        <div className="memo-widget hd-coverage-card">
            <Bars title="Coverage by layer" unit="elements">
                {layers.map(layer => <Bar key={layer.label} label={layer.label} count={layer.count} share={layer.count / most} color={layer.color} onOpen={layer.open} />)}
            </Bars>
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
        <NextCard
            eyebrow={compact ? 'Next step' : 'Next step of the method'}
            title={!guide ? 'Reading the method…' : guide.error ? 'The method could not be read' : next ? (next.label ?? next.name) : done ? 'Every step is done' : 'No step is open'}
            text={guide?.error ?? (next ? `${next.objective ?? ''}${next.reasons.length > 0 ? ` Missing: ${next.reasons.join('; ')}.` : ''}` : done ? 'Open Guided Pathways to see each step.' : 'The remaining steps wait behind one that is not done.')}
            action={next ? 'Continue in Guided Pathways' : 'Open Guided Pathways'}
            onAction={() => setActiveView({ type: 'guide' })}
        />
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

/**
 * A card per viewpoint, each opening its dashboard, generated or written. `category` lists the viewpoints in one
 * category (by its id); `loose` lists those in none.
 */
function ViewpointDashboardsWidget({ category, loose }: { category?: string; loose?: boolean }) {
    const model = useModelStore(s => s.model);
    const dashboards = useModelStore(s => s.dashboards);
    const setActiveView = useModelStore(s => s.setActiveView);
    const viewpoints = useMemo(
        () => category ? viewpointsInCategory(model, category) : loose ? viewpointsWithoutCategory(model) : listedViewpoints(model),
        [model, category, loose],
    );
    useShelfNote(viewpoints.length ? `${viewpoints.length} viewpoint${viewpoints.length === 1 ? '' : 's'}` : null);
    if (!viewpoints.length) return null;
    return (
        <Rail label="Viewpoint dashboards" per={4.25}>
            {viewpoints.map((vp, index) => {
                const id = viewpointDashboardId(vp.id);
                const file = dashboards.find(d => d.id === id);
                const views = vp.viewCount;
                return <ArtCard key={vp.id} icon={GLYPHS.viewpoint} tone={toneOf(index)} kicker="Viewpoint" title={vp.label}
                    onOpen={() => setActiveView({ type: 'custom-dashboard', dashboardId: id })}
                    caption={`${views} view${views === 1 ? '' : 's'} · ${file ? (file.scope === 'shared' ? 'written by the team' : 'your notes') : 'not written yet'}`} />;
            })}
        </Rail>
    );
}

/** The custom dashboards, each a tile, and a tile to start one. */
function CustomDashboardsWidget() {
    const model = useModelStore(s => s.model);
    const dashboards = useModelStore(s => s.dashboards);
    const setActiveView = useModelStore(s => s.setActiveView);
    const { others } = useMemo(() => dashboardChoices(dashboards, model), [dashboards, model]);
    useShelfNote(`${others.length} dashboard${others.length === 1 ? '' : 's'}`);
    if (!isFeatureEnabled('custom-dashboards')) return null;
    const mine = new Set(dashboards.filter(d => d.scope === 'user').map(d => d.id));
    return (
        <Rail label="Custom dashboards" per={3.2}>
            {others.map(d => {
                // A shared file hidden by the person's own copy opens pinned, so both stay reachable.
                const hidden = d.scope === 'shared' && mine.has(d.id);
                return <PreviewCard key={`${d.scope}:${d.id}`} title={d.title} excerpt={dashboardFirstLine(d.content, d.title)}
                    badge={d.scope === 'user' ? 'Only me' : 'Shared'} badgeTone={d.scope === 'user' ? 2 : 1}
                    caption={hidden ? 'your copy hides it' : undefined}
                    onOpen={() => setActiveView(viewFor(d.id, hidden ? 'shared' : undefined))} />;
            })}
            <NewDashboardTile />
        </Rail>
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

/** The model's name as the page's title, and what it holds, without the numbers: the Home shows those under Model health. */
function TitleWidget() {
    const { stats } = useDashboardData();
    const viewpoints = useModelStore(s => s.model?.viewpoints?.filter(vp => !vp.id.startsWith('__')).length ?? 0);
    if (!stats) return null;
    return (
        <div className="memo-widget hd-hero hd-hero--plain">
            <p className="hd-eyebrow">{greeting()}</p>
            <h1 className="hd-title">{stats.modelName}</h1>
            <p className="hd-subtitle">{stats.diagramCount} views across {viewpoints} viewpoints · {new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</p>
        </div>
    );
}

function greeting(): string {
    const hour = new Date().getHours();
    return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

/** Layer coverage beside the method's next step. */
function HealthWidget() {
    const { stats, completenessPercent, violationCount } = useDashboardData();
    useShelfNote(stats ? `${completenessPercent}% complete · ${violationCount} open problems` : null);
    if (!stats) return null;
    return (
        <div className="memo-widget hd-health">
            <CoverageWidget />
            {isFeatureEnabled('guide') && <NextActionPanel stats={stats} compact />}
        </div>
    );
}


/** The pages in the navigation that Architect builds from the model, each switched on, as tiles. */
const FEATURE_PAGES = ['traceability', 'review-dashboard', 'statistics', 'suspect-links', 'interfaces', 'releases', 'change', 'dsm'];

function FeatureDashboardsWidget() {
    const { openEntry } = useNavigation();
    const entries = FEATURE_PAGES.map(id => NAV_ENTRIES.find(entry => entry.id === id))
        .filter((entry): entry is (typeof NAV_ENTRIES)[number] => !!entry && (!entry.feature || isFeatureEnabled(entry.feature)));
    useShelfNote(entries.length ? `${entries.length} pages` : null);
    if (entries.length === 0) return <p className="memo-widget hd-empty"><em>Switch on a feature in Settings to list its pages here.</em></p>;
    return (
        <Rail label="Feature dashboards" per={2.12}>
            {entries.map((entry, index) => (
                <WideCard key={entry.id} icon={FEATURE_GLYPHS[entry.id] ?? GLYPHS.page} tone={toneOf(index + 3)} title={entry.label}
                    caption={FEATURE_CAPTIONS[entry.id]} chips={[NAV_SECTIONS.find(section => section.id === entry.section)?.label ?? '']}
                    onOpen={() => openEntry(entry)} />
            ))}
        </Rail>
    );
}

const FEATURE_GLYPHS: Record<string, string> = {
    traceability: 'M3 4h18v16H3zM3 10h18M3 15h18M9 4v16M15 4v16',
    'review-dashboard': 'M9 4h6v3H9zM6 6h12v15H6zM9 13l2 2 4-4',
    statistics: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
    'suspect-links': 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
    interfaces: 'M4 12h6M14 12h6M10 8v8M14 8v8',
    releases: 'M12 2l9 5v10l-9 5-9-5V7z',
    change: 'M4 7h13l-3-3M20 17H7l3 3',
    dsm: 'M3 3h18v18H3zM3 9h18M3 15h18M9 3v18M15 3v18',
};

const FEATURE_CAPTIONS: Record<string, string> = {
    traceability: 'What traces to what',
    'review-dashboard': 'Ready for a design review?',
    statistics: 'Counts across the model',
    'suspect-links': 'Links to check after a change',
    interfaces: 'Ports and what flows through them',
    releases: 'The documents and SOUP of each release',
    change: 'Projects and their impact',
    dsm: 'Who depends on whom',
};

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
export const DASHBOARD_WIDGETS: Record<string, (options: Record<string, string>) => ReactNode> = {
    title: () => <TitleWidget />,
    header: () => <HeaderWidget />,
    health: () => <HealthWidget />,
    'feature-dashboards': () => <FeatureDashboardsWidget />,
    stats: () => <StatsWidget />,
    coverage: () => <CoverageWidget />,
    'next-action': () => <NextActionWidget />,
    'next-steps': () => <NextStepsWidget />,
    'viewpoint-dashboards': options => <ViewpointDashboardsWidget category={options.category} loose={options.loose === 'yes'} />,
    dashboards: () => <CustomDashboardsWidget />,
    diagrams: () => <DiagramsWidget />,
};

/** A person's own widgets: on a dashboard, never in a DHF document, which the team shares. */
export const PERSONAL_WIDGETS: Record<string, () => ReactNode> = {
    favorites: () => <FavoritesWidget />,
    'recent-views': () => <RecentViewsWidget />,
    'recent-elements': () => <RecentElementsWidget />,
    'jump-back-in': () => <JumpBackInWidget />,
};

const DASHBOARD_PAGE_WIDGETS = { ...DASHBOARD_WIDGETS, ...PERSONAL_WIDGETS };

// ─── Home dashboard ──────────────────────────────────────────────────────────

export function Dashboard() {
    // Re-render when a feature is switched on or off in Settings: isFeatureEnabled reads the saved list.
    useModelStore(state => state.features);
    const model = useModelStore(state => state.model);
    const hasRecent = useModelStore(state => !!(state.recentViews.length || state.recentlyVisited.length));
    const hasFavorites = useModelStore(state => state.favorites.length > 0);
    const viewpoints = useMemo(() => listedViewpoints(model), [model]);
    return (
        <ExploreLandingPage>
            {(hasRecent || hasFavorites) && (
                <section><h2>Jump back in</h2>{hasRecent ? <JumpBackInWidget /> : <FavoritesWidget />}</section>
            )}
            {isFeatureEnabled('custom-dashboards') && viewpoints.length > 0 && (
                <section><h2>Viewpoint dashboards</h2><ViewpointDashboardsWidget /></section>
            )}
        </ExploreLandingPage>
    );
}

/** Any custom dashboard, by id; `scope` pins a shadowed shared copy. */
export function CustomDashboard({ dashboardId, scope }: { dashboardId: string; scope?: DashboardScope }) {
    return <DashboardPage dashboardId={dashboardId} scope={scope} widgets={DASHBOARD_PAGE_WIDGETS} />;
}
