import { useBrowserMode } from './store/browser-mode';
import { useEffect, lazy, Suspense, useMemo, useRef, useState } from 'react';
import { elementIdOf, savedRef } from './lib/element-refs';
import { Routes, Route, useParams, useNavigate, useLocation, useNavigationType, useSearchParams } from 'react-router-dom';
import { useModelStore } from './store/model-store';
import { isPermalinkPath, isWorkLevel, isRouteOwnedPath, pathToView, slug, staticViewPaths, viewToPath, workspaceForRoute } from './view-routes';
import { elementUrl } from './router';
import { isFeatureEnabled } from './config/feature-flags';
import { connectWebSocket, loadEmbeddedData } from './store/ws-client';
import { UnifiedTopBar } from './components/UnifiedTopBar';
import { SymmetricExplorePage } from './views/SymmetricExplorePage';
import { SystemsHome } from './views/SystemsHome';
import { PartFamilyHome } from './views/PartFamilyHome';
import { BillOfMaterials } from './views/BillOfMaterials';
import { WorkReaderPage } from './views/WorkReader';
import { ExplorerPanel } from './components/ExplorerPanel';
import { UnifiedPropertiesPanel } from './components/UnifiedPropertiesPanel';
import { BulkEditPanel } from './components/BulkEditPanel';
import { GapBar } from './components/GapBar';
import { CommandPalette } from './components/CommandPalette';
import { FloatingAiChat } from './components/FloatingAiChat';
import { BulkImportModal } from './components/BulkImportModal';
import { Breadcrumb } from './components/Breadcrumb';
import { OnboardingTour } from './components/OnboardingTour';
import { RestartRequiredBanner } from './components/RestartRequiredBanner';
import { EditConflictNotice } from './components/EditConflictNotice';
import { StaleSceneNotice } from './components/StaleSceneNotice';
import { ErrorBoundary } from './components/ErrorBoundary';
import { matrixViewOf } from './lib/matrix-views';
import { CatalogHomePage } from './views/CatalogHomePage';
import { DiagramHomePage } from './views/DiagramHomePage';
import { ArchitectureDescriptionPage } from './views/ArchitectureDescriptionPage';
import { GlossaryPage } from './views/GlossaryPage';
import { ElementCollectionPage } from './views/ElementCollectionPage';
import { ontologyLabel } from './lib/ontology-labels';
import { routerAddress } from './lib/router-address';

// ─── Lazy-loaded views (code splitting for large deps like ReactFlow/ELK) ──
const AppsDirectoryPage = lazy(() => import('./views/AppsDirectoryPage').then(m => ({ default: m.AppsDirectoryPage })));
const NestedSystemExplorerPage = lazy(() => import('./views/NestedSystemExplorerPage').then(m => ({ default: m.NestedSystemExplorerPage })));
const DiagramEditor = lazy(() => import('./views/DiagramEditor').then(m => ({ default: m.DiagramEditor })));
const PageExplorer = lazy(() => import('./components/PageExplorer'));
const DSMView = lazy(() => import('./views/DSMView').then(m => ({ default: m.DSMView })));
const OntologyViewer = lazy(() => import('./views/ontology/OntologyViewer').then(m => ({ default: m.OntologyViewer })));
const TraceabilityMatrix = lazy(() => import('./views/TraceabilityMatrix').then(m => ({ default: m.TraceabilityMatrix })));
const ScenarioEditor = lazy(() => import('./views/ScenarioEditor').then(m => ({ default: m.ScenarioEditor })));
const ModelDiff = lazy(() => import('./views/ModelDiff').then(m => ({ default: m.ModelDiff })));
const StatisticsDashboard = lazy(() => import('./views/StatisticsDashboard').then(m => ({ default: m.StatisticsDashboard })));
const DhfDashboard = lazy(() => import('./views/DhfDashboard').then(m => ({ default: m.DhfDashboard })));
const DhfWorkbench = lazy(() => import('./views/DhfWorkbench').then(m => ({ default: m.DhfWorkbench })));
const AiWorkspace = lazy(() => import('./views/AiWorkspace').then(m => ({ default: m.AiWorkspace })));
const ElementDetailView = lazy(() => import('./views/ElementDetailView').then(m => ({ default: m.ElementDetailView })));
const Dashboard = lazy(() => import('./views/Dashboard').then(m => ({ default: m.Dashboard })));
const CustomDashboard = lazy(() => import('./views/Dashboard').then(m => ({ default: m.CustomDashboard })));
const DashboardList = lazy(() => import('./views/DashboardList').then(m => ({ default: m.DashboardList })));
const ReviewDashboard = lazy(() => import('./views/ReviewDashboard').then(m => ({ default: m.ReviewDashboard })));
const GuidedLayerPage = lazy(() => import('./views/GuidedLayer').then(m => ({ default: m.GuidedLayer })));
const MethodMapPage = lazy(() => import('./views/MethodMap').then(m => ({ default: m.MethodMap })));
const TabularView = lazy(() => import('./views/TabularView').then(m => ({ default: m.TabularView })));
const ImportView = lazy(() => import('./views/ImportView').then(m => ({ default: m.ImportView })));
const AnalysisWorkspace = lazy(() => import('./views/AnalysisWorkspace').then(m => ({ default: m.AnalysisWorkspace })));
const InterfacesPage = lazy(() => import('./views/InterfacesPage').then(m => ({ default: m.InterfacesPage })));
const CapabilitiesPage = lazy(() => import('./views/CapabilitiesFeaturesPage').then(m => ({ default: m.CapabilitiesPage })));
const FeaturesPage = lazy(() => import('./views/CapabilitiesFeaturesPage').then(m => ({ default: m.FeaturesPage })));
const CapabilitiesFeaturesPage = lazy(() => import('./views/CapabilitiesFeaturesPage').then(m => ({ default: m.CapabilitiesFeaturesPage })));
const SystemContextPage = lazy(() => import('./views/SystemContextPage').then(m => ({ default: m.SystemContextPage })));
const RequirementsPage = lazy(() => import('./views/RequirementsPage').then(m => ({ default: m.RequirementsPage })));
const RiskPage = lazy(() => import('./views/DisciplinePages').then(m => ({ default: m.RiskPage })));
const CybersecurityPage = lazy(() => import('./views/DisciplinePages').then(m => ({ default: m.CybersecurityPage })));
const HumanFactorsPage = lazy(() => import('./views/DisciplinePages').then(m => ({ default: m.HumanFactorsPage })));
const VerificationPage = lazy(() => import('./views/DisciplinePages').then(m => ({ default: m.VerificationPage })));
const FunctionsPage = lazy(() => import('./views/DisciplinePages').then(m => ({ default: m.FunctionsPage })));
const UiScreensWorkspace = lazy(() => import('./views/UiScreensWorkspace').then(m => ({ default: m.UiScreensWorkspace })));
const RulesWorkspace = lazy(() => import('./views/RulesWorkspace').then(m => ({ default: m.RulesWorkspace })));
const FeaturePage = lazy(() => import('./views/FeaturePage').then(m => ({ default: m.FeaturePage })));
const VariabilityPage = lazy(() => import('./views/Variability').then(m => ({ default: m.Variability })));
const SuspectLinksPage = lazy(() => import('./views/SuspectLinksPage').then(m => ({ default: m.SuspectLinksPage })));
const ChangePage = lazy(() => import('./views/Change').then(m => ({ default: m.Change })));
const SettingsPage = lazy(() => import('./views/SettingsPage').then(m => ({ default: m.SettingsPage })));
const SoupPage = lazy(() => import('./views/SoupPage').then(m => ({ default: m.SoupPage })));
const ReleasesPage = lazy(() => import('./views/Releases').then(m => ({ default: m.Releases })));

export function UnifiedCanvas() {
    const activeView = useModelStore(s => s.activeView);
    const model = useModelStore(s => s.model);
    const activeMode = useModelStore(s => s.activeMode);
    const selectedViewpointId = useModelStore(s => s.selectedViewpointId);
    const selectedDiagramId = useModelStore(s => s.selectedDiagramId);
    const selectDiagram = useModelStore(s => s.selectDiagram);
    const setActiveMode = useModelStore(s => s.setActiveMode);
    const setExplorerTab = useModelStore(s => s.setExplorerTab);

    // Sync legacy selectedDiagramId with activeView for DiagramCanvas compatibility
    useEffect(() => {
        if (activeView.type === 'diagram') {
            if (selectedDiagramId !== activeView.diagramId) {
                selectDiagram(activeView.diagramId);
            }

            // A diagram bound to a viewpoint belongs to the Viewpoints
            // workspace. Keeping the model explorer after opening one made the
            // breadcrumb and the left pane contradict each other. Scenario
            // diagrams intentionally retain their scenario workspace.
            const diagram = model?.diagrams?.find(item => item.id === activeView.diagramId);
            if (diagram?.viewpointId && diagram.viewpointId !== '__model' && activeMode !== 'scenario') {
                if (activeMode !== 'diagram') setActiveMode('diagram');
                setExplorerTab('views');
            }
        }
    }, [activeView, activeMode, model, selectedDiagramId, selectDiagram, setActiveMode, setExplorerTab]);

    const renderView = () => {
        switch (activeView.type) {
            case 'diagram':
                return <DiagramEditor diagramId={activeView.diagramId} />;
            case 'dsm':
                return <DSMView />;
            case 'traceability':
                return isFeatureEnabled('analysis') ? <TraceabilityMatrix /> : <Dashboard />;
            case 'tabular':
                return <TabularView />;
            case 'ontology':
            case 'ontology-detail':
                return isFeatureEnabled('ontology') ? <OntologyViewer /> : <Dashboard />;
            case 'scenario-editor':
                return <ScenarioEditor />;
            case 'model-diff':
                return isFeatureEnabled('model-tools') ? <ModelDiff /> : <Dashboard />;
            case 'statistics':
                return isFeatureEnabled('model-tools') ? <StatisticsDashboard /> : <Dashboard />;
            case 'dhf-dashboard':
            case 'dhf-document':
                return <DhfWorkbench />;
            case 'dhf-dashboard-legacy':
                return <DhfDashboard />;
            case 'ai':
            case 'ask':
            case 'sysml-generator':
            case 'ai-pending':
                // Gated here too, not only in the nav: /ask and /generate are
                // bookmarkable, so the flag has to hold at the view level.
                return isFeatureEnabled('ai-tools') ? <AiWorkspace /> : <Dashboard />;
            case 'element-detail':
                return <ElementDetailView />;
            case 'dashboard':
                return <Dashboard />;
            case 'systems':
                return <SystemsHome />;
            case 'logical':
            case 'software':
            case 'hardware':
                return <PartFamilyHome key={activeView.type} family={activeView.type} />;
            case 'sbom':
            case 'bom':
                return <BillOfMaterials key={activeView.type} family={activeView.type === 'sbom' ? 'software' : 'hardware'} />;
            case 'clinical':
            case 'operational':
            case 'functional':
                return <WorkReaderPage level={activeView.type} />;
            case 'explore':
                return <SymmetricExplorePage nodeId={activeView.nodeId} />;
            case 'apps-directory':
                return <AppsDirectoryPage />;
            case 'nested-system-explorer':
                return <NestedSystemExplorerPage />;
            case 'dashboards':
                return isFeatureEnabled('custom-dashboards') ? <DashboardList /> : <Dashboard />;
            case 'custom-dashboard':
                return isFeatureEnabled('custom-dashboards') ? <CustomDashboard dashboardId={activeView.dashboardId} scope={activeView.scope} /> : <Dashboard />;
            case 'review-dashboard':
                return isFeatureEnabled('model-tools') ? <ReviewDashboard /> : <Dashboard />;
            case 'pathway':
                return isFeatureEnabled('guide') ? <GuidedLayerPage layer={activeView.layer} /> : <Dashboard />;
            case 'guide':
                return isFeatureEnabled('guide') ? <MethodMapPage /> : <Dashboard />;
            case 'import':
                return isFeatureEnabled('import') ? <ImportView /> : <Dashboard />;
            case 'analysis':
                return isFeatureEnabled('analysis') ? <AnalysisWorkspace /> : <Dashboard />;
            case 'ui-screens':
                return <UiScreensWorkspace />;
            case 'interfaces':
                return <InterfacesPage />;
            case 'rules':
                return <RulesWorkspace />;
            case 'variability':
                return <VariabilityPage />;
            case 'capabilities':
                return <CapabilitiesPage />;
            case 'features':
                return <FeaturesPage />;
            case 'capabilities-features':
                return <CapabilitiesFeaturesPage />;
            case 'context':
                return <SystemContextPage />;
            case 'requirements':
                return <RequirementsPage />;
            case 'risk':
                return <RiskPage view={activeView.view} />;
            case 'human-factors':
                return <HumanFactorsPage />;
            case 'cybersecurity':
                return <CybersecurityPage view={activeView.view} />;
            case 'verification':
                return <VerificationPage view={activeView.view} />;
            case 'functions':
                return <FunctionsPage />;
            case 'feature':
                return <FeaturePage featureId={activeView.featureId} />;
            case 'suspect-links':
                return <SuspectLinksPage />;
            case 'change':
                return <ChangePage />;
            case 'releases':
                return <ReleasesPage />;
            case 'soup':
                return <SoupPage tab={activeView.tab} initialSystem={activeView.system} initialItem={activeView.item} initialSection={activeView.section} />;
            case 'settings':
                return <SettingsPage />;
            case 'welcome':
            default:
                return <WelcomeCanvas />;
        }
    };

    // Keep every destination inside Suspense, including the first visit to Home.
    return (
        <Suspense fallback={<ViewLoadingFallback />}>
            {renderView()}
        </Suspense>
    );
}

function ViewLoadingFallback() {
    return (
        <div className="flex-1 flex items-center justify-center" style={{ background: '#F7F7F5' }}>
            <div className="text-center" style={{ color: '#9CA3AF' }}>
                <img src="/logo.png" alt="MEMO Logo" style={{ width: '180px', marginBottom: '24px', opacity: 0.4, filter: 'grayscale(1)' }} className="animate-pulse" />
                <div className="text-xs mt-2">Loading view...</div>
            </div>
        </div>
    );
}

const WELCOME_GRADIENT = 'linear-gradient(135deg, #EEF7F3 0%, #EAF2F8 55%, #F2EEF8 100%)';

function WelcomeCanvas() {
    const model = useModelStore(s => s.model);
    const setActiveView = useModelStore(s => s.setActiveView);
    const selectElement = useModelStore(s => s.selectElement);
    const setExplorerTab = useModelStore(s => s.setExplorerTab);

    const diagramCount = model?.diagrams?.length ?? 0;
    const elementCount = model ? Object.keys(model.elements).length : 0;

    // Quick-browse: up to 8 elements sampled across kinds for variety
    const quickElements = useMemo(() => {
        if (!model) return [];
        const byKind = new Map<string, typeof model.elements[string]>();
        for (const el of Object.values(model.elements)) {
            if (!byKind.has(el.kind)) byKind.set(el.kind, el);
        }
        return Array.from(byKind.values()).slice(0, 8);
    }, [model]);

    function openElement(id: string) {
        selectElement(id);
        setActiveView({ type: 'element-detail', elementId: id });
    }

    return (
        <div
            className="flex-1 flex flex-col items-center justify-center overflow-auto"
            style={{ background: WELCOME_GRADIENT, padding: '48px 40px' }}
        >
            {/* Logo */}
            <img
                src="/logo.png"
                alt="MEMO Logo"
                style={{ width: '520px', maxWidth: '80vw', maxHeight: '40vh', objectFit: 'contain', marginBottom: '-36px', opacity: 0.97 }}
            />

            {/* Headline */}
            <h2 style={{ fontSize: '18px', fontWeight: 700, color: '#1B3A4B', marginBottom: '6px', marginTop: 0 }}>
                MEMO Architect
            </h2>
            <p style={{ fontSize: '14px', color: '#4B6E80', marginTop: 0, marginBottom: '24px', maxWidth: '480px', textAlign: 'center', lineHeight: '1.6' }}>
                SysML-based medical device architecture tool, aligned with ISO&nbsp;14971 and IEC&nbsp;62304.
            </p>

            {/* Stats pill */}
            {elementCount > 0 && (
                <div className="flex items-center gap-4 mb-6" style={{ fontSize: '13px', color: '#4B6E80' }}>
                    <span><strong style={{ color: '#1B3A4B' }}>{elementCount}</strong> elements</span>
                    <span style={{ color: '#CBD5DB' }}>·</span>
                    <span><strong style={{ color: '#1B3A4B' }}>{diagramCount}</strong> diagrams</span>
                    {model?.relationships && (
                        <>
                            <span style={{ color: '#CBD5DB' }}>·</span>
                            <span><strong style={{ color: '#1B3A4B' }}>{model.relationships.length}</strong> relationships</span>
                        </>
                    )}
                </div>
            )}

            {/* CTA buttons */}
            <div className="flex gap-3 mb-8">
                <button
                    onClick={() => setExplorerTab('model')}
                    className="px-5 py-2.5 text-sm font-semibold rounded-lg transition-all"
                    style={{ background: '#1B3A4B', color: '#FFFFFF', border: 'none', cursor: 'pointer' }}
                    onMouseEnter={e => e.currentTarget.style.background = '#244D63'}
                    onMouseLeave={e => e.currentTarget.style.background = '#1B3A4B'}
                >
                    Browse Model
                </button>
                {diagramCount > 0 && (
                    <button
                        onClick={() => setExplorerTab('views')}
                        className="px-5 py-2.5 text-sm font-semibold rounded-lg transition-all"
                        style={{ background: '#2DD4A815', color: '#1B3A4B', border: '1px solid #2DD4A840', cursor: 'pointer' }}
                        onMouseEnter={e => e.currentTarget.style.background = '#2DD4A830'}
                        onMouseLeave={e => e.currentTarget.style.background = '#2DD4A815'}
                    >
                        View Diagrams ({diagramCount})
                    </button>
                )}
            </div>

            {/* Quick Browse */}
            {quickElements.length > 0 && (
                <div style={{ width: '100%', maxWidth: '680px' }}>
                    <div style={{ fontSize: '11px', fontWeight: 600, color: '#7A9BAA', letterSpacing: '0.08em', marginBottom: '10px' }}>
                        Quick Browse
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '8px' }}>
                        {quickElements.map(el => (
                            <button
                                key={el.id}
                                onClick={() => openElement(el.id)}
                                style={{
                                    textAlign: 'left', background: 'rgba(255,255,255,0.7)', border: '1px solid rgba(255,255,255,0.9)',
                                    borderRadius: '8px', padding: '10px 12px', cursor: 'pointer', transition: 'all 0.15s',
                                    backdropFilter: 'blur(4px)',
                                }}
                                onMouseEnter={e => {
                                    e.currentTarget.style.background = 'rgba(255,255,255,0.95)';
                                    e.currentTarget.style.boxShadow = '0 2px 8px rgba(0,0,0,0.08)';
                                    e.currentTarget.style.transform = 'translateY(-1px)';
                                }}
                                onMouseLeave={e => {
                                    e.currentTarget.style.background = 'rgba(255,255,255,0.7)';
                                    e.currentTarget.style.boxShadow = 'none';
                                    e.currentTarget.style.transform = 'none';
                                }}
                            >
                                <div style={{ fontSize: '10px', color: '#7A9BAA', fontWeight: 600, letterSpacing: '0.05em', marginBottom: '3px' }}>
                                    {ontologyLabel(useModelStore.getState().model?.registries, el.kind)}
                                </div>
                                <div style={{ fontSize: '13px', color: '#1B3A4B', fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                    {el.name}
                                </div>
                                {el.shortId && (
                                    <div style={{ fontSize: '10px', color: '#9CB8C5', marginTop: '2px', fontFamily: 'monospace' }}>
                                        {el.shortId}
                                    </div>
                                )}
                            </button>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}

export function App() {
    // Re-render when a feature is switched on or off in Settings: isFeatureEnabled reads the saved list.
    useModelStore(state => state.features);
    const connected = useModelStore(s => s.connected);
    const model = useModelStore(s => s.model);
    const activeView = useModelStore(s => s.activeView);
    const selectedElementIds = useModelStore(s => s.selectedElementIds);
    const selectedElementId = useModelStore(s => s.selectedElementId);
    const selectedRelationshipId = useModelStore(s => s.selectedRelationshipId);
    const { pathname, search } = useLocation();
    // A region that failed renders again once the user goes somewhere else: a new address or a new active view.
    const resetKey = `${pathname}${search}|${JSON.stringify(activeView)}`;
    // Diagram routes still use the workbench's right-hand properties browser.
    // Only catalog pages are self-contained full-page routes.
    const isCatalogRoute = pathname.startsWith('/catalog');
    const activeMode = useModelStore(s => s.activeMode);
    const toggleGapBar = useModelStore(s => s.toggleGapBar);

    // Cmd+Shift+P toggles the GapBar (Problems/Completeness panel) (#20)
    useEffect(() => {
        const handler = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key === 'P') {
                e.preventDefault();
                toggleGapBar();
            }
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [toggleGapBar]);

    // Only hide the explorer for views with their own full-page internal explorer,
    // or tool views that are self-contained (DSM has its own filter toolbar).
    // The AI workspace is self-contained too: it owns its own tool switcher, and
    // the model tree was only ever there because the entry point lived in it.
    // Pages that are whole pages of their own, with no tree to browse beside them: the explorer a
    // previous page left open (Viewpoints, say) would sit next to Settings and mean nothing there.
    const standalonePages: ReadonlySet<string> = new Set([
        'settings', 'change', 'releases', 'guide', 'pathway', 'suspect-links', 'variability', 'capabilities', 'features', 'capabilities-features', 'context', 'requirements', 'risk', 'human-factors', 'cybersecurity', 'verification', 'functions', 'model-diff',
        'statistics', 'review-dashboard', 'import', 'soup', 'rules', 'logical', 'software', 'hardware', 'sbom', 'bom',
    ]);

    const [problemsOpen, setProblemsOpen] = useState(false);
    const booksBrowser = useBrowserMode(s => s.books);
    // Books opens on its own tree again once a person has left the View Explorer.
    useEffect(() => { if (!pathname.startsWith('/viewpoints')) useBrowserMode.setState({ books: false }); }, [pathname]);

    const isArchitectureHome = (activeView.type === 'explore' || activeView.type === 'dashboard' || isWorkLevel(activeView.type))
        && !isCatalogRoute
        && location.pathname !== '/viewpoints';

    const readingBook = pathname === '/viewpoints';
    /** The page's own tree (components/PageExplorer.tsx), in place of the Model Explorer or the View Explorer. */
    const pageExplorer = readingBook ? (booksBrowser ? undefined : 'books' as const) : activeView.type === 'systems' && !isCatalogRoute ? 'systems' as const : undefined;
    const showExplorer = readingBook ? true : isCatalogRoute
        ? true
        : isArchitectureHome
            ? false
            : !standalonePages.has(activeView.type)
            && activeView.type !== 'dsm'
            && activeView.type !== 'traceability'
            && activeView.type !== 'interfaces'
            && activeView.type !== 'dashboard'
            && activeView.type !== 'explore'
            && activeView.type !== 'dashboards'
            && activeView.type !== 'ai'
            && activeView.type !== 'ask'
            && activeView.type !== 'sysml-generator'
            && activeView.type !== 'ai-pending'
            && activeView.type !== 'analysis'
            && activeView.type !== 'ui-screens'
            && activeView.type !== 'dhf-dashboard'
            && activeView.type !== 'dhf-document';

    useEffect(() => {
        if (!loadEmbeddedData()) {
            connectWebSocket();
        }
    }, []);

    const elementCount = model ? Object.keys(model.elements).length : 0;

    // Connection state
    if (!connected) {
        return (
            <div className="flex flex-col h-screen" style={{ background: '#F8FAFB', color: '#0F172A' }}>
                <UnifiedTopBar problemsOpen={false} onToggleProblems={() => {}} />
                <div className="flex-1 flex items-center justify-center">
                    <div className="text-center max-w-md">
                        <img src="/logo.png" alt="MEMO Logo" style={{ width: '360px', maxWidth: '80vw', display: 'block', margin: '0 auto -20px auto', opacity: 0.45, filter: 'grayscale(1)' }} className="animate-pulse" />
                        <h2 style={{ fontSize: '18px', fontWeight: 700, color: '#1B3A4B', marginBottom: '8px' }}>
                            MEMO Architect
                        </h2>
                        <p style={{ color: '#6B7280', fontSize: '14px', marginBottom: '20px' }}>Connecting to dev server…</p>
                        <div style={{ color: '#6B7280', fontSize: '13px', lineHeight: '1.6', textAlign: 'left', background: 'rgba(255,255,255,0.6)', borderRadius: '10px', padding: '16px 20px', border: '1px solid rgba(255,255,255,0.9)' }}>
                            <p style={{ fontWeight: 600, color: '#374151', marginBottom: '8px' }}>Start Architect in your model's folder:</p>
                            <code style={{
                                display: 'block', margin: '0 0 12px', padding: '8px 14px',
                                background: '#1B3A4B', color: '#2DD4A8', borderRadius: '6px',
                                fontFamily: 'monospace', fontSize: '13px',
                            }}>
                                memo-architect dev
                            </code>
                            <p style={{ color: '#9CA3AF', marginBottom: '8px' }}>Or open a bundled example (memo-architect examples lists them):</p>
                            <code style={{
                                display: 'block', padding: '8px 14px',
                                background: '#1B3A4B', color: '#2DD4A8', borderRadius: '6px',
                                fontFamily: 'monospace', fontSize: '13px',
                            }}>
                                memo-architect --example gpca
                            </code>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    // Waiting for model
    if (!model) {
        return (
            <div className="flex flex-col h-screen" style={{ background: '#F8FAFB', color: '#0F172A' }}>
                <UnifiedTopBar problemsOpen={false} onToggleProblems={() => {}} />
                <div className="flex-1 flex items-center justify-center">
                    <div className="text-center">
                        <img src="/logo.png" alt="MEMO Logo" style={{ width: '360px', maxWidth: '80vw', display: 'block', margin: '0 auto -20px auto', opacity: 0.45, filter: 'grayscale(1)' }} className="animate-pulse" />
                        <h2 style={{ fontSize: '18px', fontWeight: 700, color: '#1B3A4B', marginBottom: '6px' }}>MEMO Architect</h2>
                        <p style={{ color: '#6B7280', fontSize: '14px' }}>Loading model data…</p>
                    </div>
                </div>
            </div>
        );
    }

    // Empty model
    if (elementCount === 0) {
        return (
            <div className="flex flex-col h-screen" style={{ background: '#F8FAFB', color: '#0F172A' }}>
                <UnifiedTopBar problemsOpen={false} onToggleProblems={() => {}} />
                <div className="flex-1 flex items-center justify-center">
                    <div className="text-center max-w-lg" style={{ lineHeight: '1.7' }}>
                        <img src="/logo.png" alt="MEMO Logo" style={{ width: '380px', maxWidth: '80vw', display: 'block', margin: '0 auto -20px auto', opacity: 0.35, filter: 'grayscale(1)' }} />
                        <h2 style={{ fontSize: '20px', fontWeight: 700, color: '#1B3A4B', marginBottom: '8px' }}>
                            Your model is empty
                        </h2>
                        <p style={{ fontSize: '14px', color: '#4B6E80', marginBottom: '20px' }}>
                            Connected successfully — but no <code>.sysml</code> elements found yet.
                        </p>
                        <div style={{
                            textAlign: 'left', background: 'rgba(255,255,255,0.65)', borderRadius: '10px',
                            padding: '16px 20px', fontSize: '13px', border: '1px solid rgba(255,255,255,0.9)',
                        }}>
                            <p style={{ fontWeight: 600, marginBottom: '8px', color: '#1B3A4B' }}>Get started:</p>
                            <ol style={{ paddingLeft: '18px', margin: 0, color: '#4B6E80' }}>
                                <li style={{ marginBottom: '6px' }}>
                                    Create a <code>.sysml</code> file in your <code>model/</code> directory
                                </li>
                                <li style={{ marginBottom: '6px' }}>
                                    Import from CSV: <code>pnpm memo-architect import template elements</code>
                                </li>
                                <li>
                                    Scaffold a new project: <code>pnpm memo-architect init my-device</code>
                                </li>
                            </ol>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    const isPureExplorePage = (
        activeView.type === 'dashboard'
        || isWorkLevel(activeView.type)
        || activeView.type === 'explore'
    ) && !isCatalogRoute && location.pathname !== '/viewpoints';

    // ─── Unified Calm Shell Layout ─────────────────────────────────────────
    return (
        <div className="flex flex-col h-screen overflow-hidden" style={{ background: isPureExplorePage ? '#FFFFFF' : '#F8FAFB', color: '#0F172A' }}>
            {/* Sync URL → store on load / navigation */}
            <UrlNavigationSync />
            <ScopeUrlSync />

            {/* Pure landing & systems-grid pages own their own minimalist header; other pages use UnifiedTopBar */}
            {!isPureExplorePage && <UnifiedTopBar problemsOpen={problemsOpen} onToggleProblems={() => setProblemsOpen(v => !v)} />}

            {/* Main 3-panel layout (left Tree Outline & right Properties Inspector are opt-in) */}
            <div className="flex flex-1 overflow-hidden relative">
                {/* Left: Explorer — shown for viewpoints/catalog/scenarios or when browsing Books */}
                {showExplorer && (
                    <ErrorBoundary label="The Explorer" resetKey={resetKey}>
                        {pageExplorer ? <Suspense fallback={null}><PageExplorer page={pageExplorer} /></Suspense> : <ExplorerPanel browser={readingBook ? "diagram" : undefined} />}
                    </ErrorBoundary>
                )}

                {/* Center: route-aware canvas */}
                <div className="flex-1 flex flex-col" style={{ minWidth: 0 }}>
                    {!isArchitectureHome && location.pathname !== '/viewpoints' && <Breadcrumb />}
                    <DiagramReturnBar />
                    <ErrorBoundary label="This view" resetKey={resetKey}>
                    <Routes>
                        {/* Catalog routes — new deep-link pages */}
                        <Route path="/catalog" element={<CatalogHomePage />} />
                        <Route path="/catalog/:family" element={<FamilyRoute />} />
                        <Route path="/catalog/:family/:shortId" element={<ElementPermalinkRoute />} />
                        {/* Diagram routes */}
                        <Route path="/viewpoints" element={<DiagramHomePage />} />
                        <Route path="/architecture-description" element={<ArchitectureDescriptionPage />} />
                        <Route path="/glossary" element={<GlossaryPage />} />
                        <Route path="/viewpoints/:diagramType/:diagramId" element={<DiagramPermalinkRoute />} />
                        {/* Every remaining view is addressable too, so any
                            destination can be bookmarked and reloaded into.
                            Paths come from view-routes.ts, the single table
                            that also drives the store → URL direction. */}
                        {staticViewPaths().map(path => (
                            <Route key={path} path={path} element={<UnifiedCanvas />} />
                        ))}
                        <Route path="/soup/:tab" element={<UnifiedCanvas />} />
                        <Route path="/settings/:section" element={<UnifiedCanvas />} />
                        <Route path="/ontology/:packageName" element={<UnifiedCanvas />} />
                        <Route path="/ontology/:packageName/:layerId" element={<UnifiedCanvas />} />
                        <Route path="/documents/:docId" element={<UnifiedCanvas />} />
                        <Route path="/dashboards/:dashboardId" element={<UnifiedCanvas />} />
                        {/* Default: existing state-driven canvas */}
                        <Route path="*" element={<UnifiedCanvas />} />
                    </Routes>
                    </ErrorBoundary>
                </div>

                {/* Right: Properties Panel — hidden in element-detail, catalog, DHF, scenario, and ontology modes */}
                {/* Switches to BulkEditPanel when 2+ elements selected */}
                {!readingBook && activeView.type !== 'element-detail'
                    && activeView.type !== 'scenario-editor'
                    && activeView.type !== 'ontology'
                    && activeView.type !== 'ontology-detail'
                    && activeView.type !== 'ai'
                    && activeView.type !== 'ask'
                    && activeView.type !== 'sysml-generator'
                    && activeView.type !== 'ai-pending'
                    && activeView.type !== 'analysis'
                    && !isCatalogRoute
                    && activeMode !== 'dhf'
                    && activeView.type !== 'dhf-dashboard' && activeView.type !== 'dhf-document'
                    && activeMode !== 'ontology'
                    // Nothing selected, nothing to show; an open diagram is the exception, as it has properties of its own.
                    && (selectedElementId || selectedRelationshipId || selectedElementIds.size > 0 || activeView.type === 'diagram') && (
                    <ErrorBoundary label="The properties panel" resetKey={`${resetKey}|${selectedElementId}|${selectedRelationshipId}`}>
                        {selectedElementIds.size >= 2
                            ? <BulkEditPanel />
                            : <UnifiedPropertiesPanel />}
                    </ErrorBoundary>
                )}

                {/* Right edge: the method beside the work, when opened from the toolbar */}
            </div>

            {/* Bottom panel: Problems + Completeness (toggled cleanly from the top bar Health Pill) */}
            {problemsOpen && <GapBar />}

            {/* Command palette (Cmd+K) */}
            <CommandPalette />

            {/* Floating AI Model Assistant chat button & right sidebar */}
            {isFeatureEnabled('ai-tools') && <FloatingAiChat />}

            {/* Bulk import modal (↓ Import CSV in toolbar) */}
            <BulkImportModal />

            {/* First-run onboarding tour */}
            <OnboardingTour />

            {/* Ontology restart-required overlay — blocks UI on mid-session ontology change */}
            <RestartRequiredBanner />
            <StaleSceneNotice />
            <EditConflictNotice />
        </div>
    );
}

// ─── URL-driven route components ─────────────────────────────────────────────

/** Renders /catalog/:family */
function FamilyRoute() {
    const { family = '' } = useParams<{ family: string }>();
    return <ElementCollectionPage family={family.toUpperCase()} />;
}

/** Renders /catalog/:family/:shortId — finds element by shortId and shows its detail */
function ElementPermalinkRoute() {
    const { shortId = '' } = useParams<{ shortId: string }>();
    const model = useModelStore(s => s.model);
    const setActiveView = useModelStore(s => s.setActiveView);
    const selectElement = useModelStore(s => s.selectElement);

    useEffect(() => {
        if (!model) return;
        const decoded = decodeURIComponent(shortId);
        const element = Object.values(model.elements).find(el => el.attributes?.providedId?.trim() === decoded)
            ?? Object.values(model.elements).find(el => (el.shortId ?? el.id) === decoded);
        if (element) {
            const store = useModelStore.getState();
            store.setActiveMode('catalog');
            store.setExplorerTab('model');
            selectElement(element.id);
            setActiveView({ type: 'element-detail', elementId: element.id });
        }
    }, [shortId, model, setActiveView, selectElement]);

    // Render the ElementDetailView via the active view state
    return (
        <Suspense fallback={<ViewLoadingFallback />}>
            <ElementDetailView />
        </Suspense>
    );
}

/** Renders /viewpoints/:diagramType/:diagramId */
/** A diagram opened from a guided page, such as a scenario's, offers the way back to that page. */
function DiagramReturnBar() {
    const target = useModelStore(s => s.diagramReturn);
    const activeView = useModelStore(s => s.activeView);
    const setActiveView = useModelStore(s => s.setActiveView);
    const navigate = useNavigate();
    if (!target || activeView.type !== 'diagram' || activeView.diagramId !== target.diagramId) return null;
    return <div role="navigation" aria-label="Return" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 16px', background: '#F4F1FB', borderBottom: '1px solid #E5E0F2', fontSize: 13 }}>
        <button type="button" onClick={() => {
            // The store drives the view while the person clicks, so the guided page is set as well as the address.
            const [pathname, search = ''] = target.path.split('?');
            const view = pathToView(pathname, search ? `?${search}` : '');
            useModelStore.getState().setDiagramReturn(null);
            if (pathname === '/viewpoints') {
                setActiveView({ type: 'welcome' });
                navigate(target.path, { replace: true });
                return;
            }
            if (view) setActiveView(view);
            navigate(target.path);
        }}
            style={{ border: 0, background: 'transparent', color: '#503688', fontWeight: 600, cursor: 'pointer', padding: 0, font: 'inherit' }}>‹ Back to {target.label}</button>
        <span style={{ color: '#6B7280' }}>Saved changes appear when you return.</span>
    </div>;
}

function DiagramPermalinkRoute() {
    const { diagramId = '' } = useParams<{ diagramType: string; diagramId: string }>();
    const navigate = useNavigate();
    const model = useModelStore(s => s.model);
    const selectDiagram = useModelStore(s => s.selectDiagram);
    const setActiveView = useModelStore(s => s.setActiveView);
    useEffect(() => {
        if (!model) return;
        const diagram = model.diagrams?.find(
            d => d.id === diagramId
                || d.id.toLowerCase() === diagramId.toLowerCase()
                || d.shortId?.toLowerCase() === diagramId.toLowerCase()
        );
        if (!diagram) return;
        const matrix = matrixViewOf(diagram);
        if (matrix) {
            setActiveView(matrix);
            navigate(viewToPath(matrix) ?? `/${matrix.type}`, { replace: true });
            return;
        }
        selectDiagram(diagram.id);
        setActiveView({ type: 'diagram', diagramId: diagram.id });
    }, [diagramId, model, navigate, selectDiagram, setActiveView]);

    // The canvas alone would drop the editor chrome the same diagram has when
    // it is opened from the store — the Visual / Split / Text switcher, the
    // source path and its save state. Addressable diagrams render through the
    // same canvas dispatcher as every other addressable view.
    return <UnifiedCanvas />;
}

/**
 * Listens to location changes and syncs the store's navigation back to the URL
 * when the user navigates via the sidebar (store → URL push).
 * Also handles deep-link on initial load.
 */
/**
 * What the pages are showing, in the address: `?domain=architecture` for the explorer's domain and
 * `?workspace=<system's short id>` for the chosen workspace. A pasted link opens the same slice of the model, and
 * Back and Forward move between slices. The paths themselves stay as they are, so /catalog is still
 * /catalog with the domain beside it.
 *
 * The URL is authoritative on first load and on Back/Forward; the store is authoritative while the
 * person clicks, and writes the address with `replace` so a choice is not a history step of its own.
 * A saved workspace preference is never cleared by a link that does not name one.
 */
export function ScopeUrlSync() {
    const preferencesLoaded = useModelStore(s => s.preferencesLoaded);
    const domain = useModelStore(s => s.explorerDomain);
    const setDomain = useModelStore(s => s.setExplorerDomain);
    const workspace = useModelStore(s => s.workspace);
    const setWorkspace = useModelStore(s => s.setWorkspace);
    const modelLoaded = useModelStore(s => s.model !== null);
    const setActiveView = useModelStore(s => s.setActiveView);
    const navigate = useNavigate();
    const location = useLocation();
    const navigationType = useNavigationType();
    const first = useRef(true);
    const lastKey = useRef(location.key);
    /** The link that was opened. The view sync can rewrite the address, without the slice, before the preferences arrive. */
    const opened = useRef(location.search);
    /** What the address named on the previous run, to tell a link that names a slice from one that just drops it. */
    const lastUrl = useRef<{ domain: string | null; workspace: string | null }>({ domain: null, workspace: null });

    useEffect(() => {
        // The address as the browser has it now: the router's `location` can still be the previous page for a
        // render after a push, and replacing that would undo the push.
        const here = routerAddress();
        if (!preferencesLoaded && !window.__MEMO_DATA__) return;
        const params = new URLSearchParams(here.search);
        const asked = first.current ? new URLSearchParams(opened.current) : params;
        const urlDomain = asked.get('domain');
        const urlWorkspace = workspaceForRoute(here.pathname, asked.get('workspace'));
        // The navigation type keeps its last value (POP, after a page load) until the next navigation, so
        // Back and Forward lead only when the location itself has just changed.
        const moved = location.key !== lastKey.current;
        lastKey.current = location.key;
        const fromHistory = first.current || (moved && navigationType === 'POP');
        first.current = false;
        // The address leads on first load, on Back/Forward, and when a link names a slice it did not name before
        // (an in-app link to /catalog?domain=assurance). A link that merely leaves the slice out does not clear it.
        const domainLed = fromHistory || (urlDomain !== null && urlDomain !== lastUrl.current.domain);
        const workspaceLed = urlWorkspace !== null && (fromHistory || urlWorkspace !== lastUrl.current.workspace);
        lastUrl.current = { domain: urlDomain, workspace: urlWorkspace };
        // Strict Mode can replay this effect with the render that preceded an
        // adoption. Read the live scope before writing it back to the address.
        const { explorerDomain: currentDomain, workspace: currentWorkspace, model } = useModelStore.getState();
        // The address names the workspace by short id, as memo.user.yaml does; the store keeps the element id.
        const linkedWorkspace = urlWorkspace && elementIdOf(model, urlWorkspace);
        const adoptDomain = domainLed && urlDomain !== currentDomain;
        const adoptWorkspace = workspaceLed && linkedWorkspace !== currentWorkspace;
        if (adoptDomain) setDomain(urlDomain);
        if (adoptWorkspace) setWorkspace(linkedWorkspace);
        if (adoptDomain || adoptWorkspace) return;

        let changed = false;
        const workspaceRef = workspaceForRoute(here.pathname, currentWorkspace && savedRef(model, currentWorkspace));
        for (const [name, value] of [['domain', currentDomain], ['workspace', workspaceRef]] as const) {
            if ((params.get(name) ?? null) === (value ?? null)) continue;
            if (value) params.set(name, value); else params.delete(name);
            changed = true;
        }
        if (changed) {
            const query = params.toString();
            navigate({ pathname: here.pathname, search: query ? `?${query}` : '', hash: here.hash }, { replace: true });
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [location.pathname, location.search, domain, workspace, preferencesLoaded, modelLoaded]);

    return null;
}

function UrlNavigationSync() {
    const activeView = useModelStore(s => s.activeView);
    const model = useModelStore(s => s.model);
    const setActiveView = useModelStore(s => s.setActiveView);
    const setActiveMode = useModelStore(s => s.setActiveMode);
    const selectedElementId = useModelStore(s => s.selectedElementId);
    const navigate = useNavigate();
    const location = useLocation();
    const navigationType = useNavigationType();

    // The two directions must not chase each other. The URL is authoritative on
    // first load (a bookmark or pasted link) and on Back/Forward; the store is
    // authoritative whenever the user navigates inside the app. `suppressPush`
    // marks the tick where a URL-driven change is still in flight, so the
    // store → URL effect does not push the view it is about to replace.
    const urlConsumed = useRef(false);
    const suppressPush = useRef(false);
    /** The permalink path whose view the store has actually taken up. */
    const adoptedPermalink = useRef<string | null>(null);
    const [pendingElementParam, setPendingElementParam] = useState<string | null>(null);
    /** The diagram the last push effect ran for, so a diagram switch can drop
     *  a selection that belonged to the one just left — see its use below. */
    const previousDiagramId = useRef<string | null>(null);

    // ── URL → Store ──────────────────────────────────────────────────────
    // Applies on first load and on Back/Forward. In-app navigation is already
    // reflected in the store, so re-applying it here would only fight the push.
    // Element and diagram permalinks have their own route components, which
    // resolve the identifier against the model; everything else maps directly.
    useEffect(() => {
        const isInitial = !urlConsumed.current;
        urlConsumed.current = true;
        if (!isInitial && navigationType !== 'POP') return;

        const view = pathToView(location.pathname, location.search);
        // The book owns its contents panel. Leave the editor's sidebar preference alone.
        if (location.pathname === '/viewpoints') {
            setActiveMode('diagram');
            useModelStore.getState().setExplorerTab('views');
            if (activeView.type !== 'welcome') {
                suppressPush.current = true;
                setActiveView({ type: 'welcome' });
            }
        }
        // A direct /use-cases load must restore both halves of the workbench:
        // the center view and its custom explorer, even when the persisted
        // active view already happens to be scenario-editor.
        if (view?.type === 'scenario-editor') setActiveMode('scenario');
        if (view && JSON.stringify(view) !== JSON.stringify(activeView)) {
            suppressPush.current = true;
            setActiveView(view);
        }

        // Restore element selection if we are not in element-detail
        if (view && view.type !== 'element-detail' && view.type !== 'welcome') {
            const params = new URLSearchParams(location.search);
            const elParam = params.get('element');
            if (elParam) {
                setPendingElementParam(elParam);
            } else if (useModelStore.getState().selectedElementId) {
                useModelStore.getState().inspectElement(null);
            }
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [location.pathname, location.search, navigationType]);

    useEffect(() => {
        if (pendingElementParam && model) {
            const target = Object.values(model.elements).find(e => (e.shortId ?? e.id) === pendingElementParam)?.id ?? pendingElementParam;
            if (target !== useModelStore.getState().selectedElementId) {
                useModelStore.getState().inspectElement(target);
            }
            setPendingElementParam(null);
        }
    }, [pendingElementParam, model]);

    // ── Store → URL ──────────────────────────────────────────────────────
    // Every view the user reaches by clicking also lands in the address bar,
    // so the page can be bookmarked, shared, or reloaded into.
    useEffect(() => {
        if (!urlConsumed.current) return;
        if (suppressPush.current) { suppressPush.current = false; return; }

        // 'welcome' is the app's neutral state, used by route-driven pages such
        // as /catalog and /viewpoints that have no view of their own. Pushing '/'
        // for it would drag those pages back to the root.
        if (activeView.type === 'welcome' && location.pathname !== '/') return;

        // The catalog and diagram index pages own their address outright: they
        // have no view to adopt, so there is never a moment when pushing over
        // them is right.
        if (isRouteOwnedPath(location.pathname)) return;

        let url: string | null = null;

        // A selection made on one diagram must not survive a navigation to a
        // different one: this effect used to append `?element=<selectedElementId>`
        // to whatever diagram URL it was about to push regardless of which
        // diagram that element was actually selected on, so switching from
        // sampleActionFlowView to sampleInterconnectionView produced
        // /viewpoints/ibd/INT-1?element=RCV-1 — an action id, on the IBD's URL.
        const diagramChanged = activeView.type === 'diagram'
            && previousDiagramId.current !== null
            && previousDiagramId.current !== activeView.diagramId;
        previousDiagramId.current = activeView.type === 'diagram' ? activeView.diagramId : null;
        if (diagramChanged && selectedElementId) useModelStore.getState().inspectElement(null);

        if (activeView.type === 'element-detail' && model) {
            const element = model.elements[activeView.elementId];
            if (element) {
                url = elementUrl(element);
            }
        } else if (activeView.type === 'diagram' && model) {
            const diagram = model.diagrams?.find(d => d.id === activeView.diagramId);
            // Diagram permalinks need the type slug, which only the model knows.
            if (diagram) {
                url = `/viewpoints/${slug(diagram.diagramType)}/${encodeURIComponent(diagram.shortId ?? diagram.id)}`;
            }
        } else {
            url = viewToPath(activeView);
        }

        const viewAddress = url;
        const carriedElementId = diagramChanged ? null : selectedElementId;
        if (url && activeView.type !== 'element-detail' && activeView.type !== 'welcome' && carriedElementId) {
            const el = model?.elements[carriedElementId];
            const shortId = el?.shortId ?? carriedElementId;
            const sep = url.includes('?') ? '&' : '?';
            url += `${sep}element=${encodeURIComponent(shortId)}`;
        }

        // A permalink resolves against the model in its own route component,
        // which cannot run until the model has loaded. Until that route has
        // taken the link up, the active view is whatever the last session left
        // behind — and it is a diagram, so asking only whether the view IS a
        // diagram called it adopted and pushed the restored view's address over
        // the one being opened. Following a link to any diagram landed on the
        // previous one, which looked like the click doing nothing.
        //
        // Adoption is a question about identity: the view is this permalink's
        // when the address it would push is the address already there. Once
        // taken up, the path is remembered so that navigating away from it
        // still works.
        if (isPermalinkPath(location.pathname) && adoptedPermalink.current !== location.pathname) {
            if (!url || url.split('?')[0] !== location.pathname) return;
            adoptedPermalink.current = location.pathname;
        }

        // Explorer and guided pages navigate directly. The browser can already
        // be at the destination while React Router still reports the origin.
        // Pushing the same destination twice makes the first Back appear inert.
        if ((activeView.type === 'pathway' || activeView.type === 'explore' || isWorkLevel(activeView.type)) && url) {
            const address = routerAddress();
            const current = pathToView(address.pathname, address.search);
            if (current?.type === activeView.type && viewToPath(current) === viewAddress
                && address.pathname + address.search !== location.pathname + location.search) return;
        }

        // Parameters a page keeps in its own address (?focus=, ?domain=) are not this sync's to drop when it rewrites
        // the same path. The ones it does own are written from the view, so they are not carried.
        if (url && url.split('?')[0] === location.pathname) {
            const written = new URLSearchParams(url.split('?')[1] ?? '');
            const owned = new Set(['element', 'definition', 'viewpoint', 'diagram', 'scope']);
            if (activeView.type === 'pathway') for (const name of ['view', 'work', 'artifact', 'createCase', 'page']) owned.add(name);
            if (activeView.type === 'interfaces') for (const name of ['a', 'b', 'ports', 'doc']) owned.add(name);
            for (const [name, value] of new URLSearchParams(location.search)) {
                if (!owned.has(name) && !written.has(name)) written.set(name, value);
            }
            const query = written.toString();
            url = query ? `${url.split('?')[0]}?${query}` : url.split('?')[0];
        }

        if (url && location.pathname + location.search !== url) {
            const pathOnly = url.split('?')[0];
            // Clinical and system work share a layer path, so moving between them is a search change; it is still a
            // page of its own, which Back returns from. A selection within one level only replaces the address.
            // An address that names no level yet is only being completed, so that one is still replaced.
            const fromLevel = new URLSearchParams(location.search).get('work');
            const levelChange = activeView.type === 'pathway' && !!fromLevel && new URLSearchParams(url.split('?')[1] ?? '').get('work') !== fromLevel;
            const isJustSearchChange = pathOnly === location.pathname && !levelChange;
            navigate(url, { replace: isJustSearchChange });
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeView, model, selectedElementId]);

    return null;
}
