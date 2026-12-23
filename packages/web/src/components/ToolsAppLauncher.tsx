// ─── Shared Microsoft 365 / Office Online Style App Launcher ──────────────────
// Used identically in both UnifiedTopBar and SymmetricExplorePage so the Tools
// entries never change across contexts.

import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useModelStore, type ActiveView } from '../store/model-store';
import { openExplorer, useBrowserMode } from '../store/browser-mode';
import { isFeatureEnabled } from '../config/feature-flags';
import { LEVEL_NAMES, viewToPath } from '../view-routes';
import { itemColor, type ItemGroup } from '../lib/item-colors';
import { OPEN_AI_CHAT } from './FloatingAiChat';
import { launcherIsAvailable, openLauncher } from '../lib/launcher-client';
import { SidebarIcon } from './sidebar-icons';
import { Glyph, GLYPHS } from './ui/Cards';
import { layerOfAddress, type GuideLayer } from '../lib/pathways';
import { words } from '../lib/guide-view';
import { guideWorkspaceName } from '../lib/workspace-scope';
import { requestGuide } from '../store/ws-client';
import './tools-app-launcher.css';

interface AppTile {
    id: string;
    label: string;
    path: string;
    /** The group whose colour a layer has that is in no group. */
    group?: ItemGroup;
    icon: React.ReactNode;
    onLaunch: () => void;
    /** The ontology kind the tool works on: the method layer that holds the kind is the layer the tool is listed in. */
    kind?: string;
    /** The tool is the page of its layer, so the layer's own tile opens it. */
    layerPage?: boolean;
}

const colorOf = (app: AppTile) => itemColor(app.id, app.group);

interface ToolGroup { title: string; apps: AppTile[] }

/** The order of the Structural section: the systems first. A layer or tool not named here comes last. */
const STRUCTURAL_ORDER = ['explore-home', 'logical', 'layer:layerLogical', 'interfaces'];

const STRUCTURAL = 'Structural';
/** A list of parts with their quantities. */
const BILL_GLYPH = 'M5 3h14v18H5zM9 8h6M9 12h6M9 16h3';

/** The icon of a method layer, by its name in the method; a layer a project adds has the general one. */
const LAYER_ICONS: Record<string, string> = {
    layerContext: 'ontology',
    layerLogical: 'diagram',
    disciplineRequirements: 'working-sets',
    disciplineHumanFactors: 'person',
    disciplineVerification: 'review-dashboard',
};

export function useToolMenu(explorerTool?: 'explore-home' | 'risk-analysis' | 'cybersecurity') {
    const { pathname, search } = useLocation();
    const layers = useModelStore(s => s.guide?.layers);
    const navigate = useNavigate();
    const browsingViews = useBrowserMode(s => s.books) && pathname === '/viewpoints';
    useModelStore(s => s.features);
    const setActiveMode = useModelStore(s => s.setActiveMode);
    const setActiveView = useModelStore(s => s.setActiveView);
    const setExplorerTab = useModelStore(s => s.setExplorerTab);

    const openView = (view: ActiveView, mode: Parameters<typeof setActiveMode>[0], path: string) => {
        setActiveMode(mode);
        setActiveView(view);
        navigate(path);
    };

    // Books and the View Explorer share an address: the second is Books with its tree of viewpoints and views open.
    const openBooks = (browse: boolean) => {
        if (browse) openExplorer();
        useBrowserMode.setState({ books: browse });
        setActiveMode('diagram');
        setExplorerTab('views');
        setActiveView({ type: 'welcome' });
        navigate('/viewpoints');
    };

    const explorationApps: AppTile[] = [
        {
            id: 'home', label: 'Home', path: '/',
            icon: (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round">
                    <path d="M3 10 12 3l9 7v11h-6v-7H9v7H3Z" />
                </svg>
            ),
            onLaunch: () => openView({ type: 'dashboard' }, 'dashboard', '/'),
        },
        {
            id: 'explore-home', kind: 'System',
            label: 'Systems',
            path: '/systems',
            icon: (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 2 2 7l10 5 10-5-10-5Z" />
                    <path d="m2 17 10 5 10-5" />
                    <path d="m2 12 10 5 10-5" />
                </svg>
            ),
            onLaunch: () => openView({ type: 'systems' }, 'diagram', '/systems'),
        },
        {
            id: 'model-tree',
            label: 'Model Explorer',
            path: '/catalog',
            icon: (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 6h6v4H3zM15 4h6v4h-6zM15 16h6v4h-6z" />
                    <path d="M9 8h3v10h3M12 6h3" />
                </svg>
            ),
            onLaunch: () => {
                setActiveMode('catalog');
                setExplorerTab('model');
                openExplorer();
                setActiveView({ type: 'welcome' });
                navigate('/catalog');
            },
        },
        {
            id: 'viewpoints',
            label: 'Books',
            path: '/viewpoints',
            icon: <Glyph path={GLYPHS.book} />,
            onLaunch: () => openBooks(false),
        },
        {
            id: 'view-explorer',
            label: 'View Explorer',
            path: '/viewpoints',
            icon: <Glyph path={GLYPHS.view} />,
            onLaunch: () => openBooks(true),
        },
        {
            id: 'tables',
            label: 'Tables',
            path: '/table',
            icon: (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="18" height="18" rx="2" />
                    <path d="M3 9h18M3 15h18M9 3v18" />
                </svg>
            ),
            onLaunch: () => openView({ type: 'tabular' }, 'dashboard', '/table'),
        },
        ...(isFeatureEnabled('custom-dashboards') ? [{
            id: 'dashboards',
            label: 'Dashboards',
            path: '/dashboards',
            icon: (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="8" height="10" rx="1.5" />
                    <rect x="13" y="3" width="8" height="6" rx="1.5" />
                    <rect x="13" y="11" width="8" height="10" rx="1.5" />
                    <rect x="3" y="15" width="8" height="6" rx="1.5" />
                </svg>
            ),
            onLaunch: () => openView({ type: 'dashboards' }, 'dashboard', '/dashboards'),
        }] : []),
        ...(isFeatureEnabled('guide') ? [{
            id: 'method',
            label: 'Guided Pathways',
            path: '/method',
            icon: (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="9" />
                    <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
                </svg>
            ),
            onLaunch: () => openView({ type: 'guide' }, 'diagram', '/method'),
        }] : []),
        ...(isFeatureEnabled('ai-tools') ? [{
            id: 'ai',
            label: 'AI Tools',
            path: '/ai',
            icon: (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m12 3 2.5 5.5L20 11l-5.5 2.5L12 19l-2.5-5.5L4 11l5.5-2.5L12 3Z" />
                </svg>
            ),
            onLaunch: () => {
                window.dispatchEvent(new Event(OPEN_AI_CHAT));
            },
        }] : []),
        ...(isFeatureEnabled('analysis') ? [{
            id: 'analysis',
            label: 'Jupyter Notebooks',
            path: '/analysis',
            icon: (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                    <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z" />
                </svg>
            ),
            onLaunch: () => openView({ type: 'analysis' }, 'dashboard', '/analysis'),
        }] : []),
    ];

    const operational = layers?.find(layer => layer.workbench === 'operational')?.name ?? 'layerOperational';
    const functional = layers?.find(layer => layer.workbench === 'functional')?.name ?? 'layerFunctional';
    const safety = layers?.find(layer => layer.standardReference === 'ISO 14971')?.name ?? 'disciplineSafetyRisk';
    const modelingTool = (id: string, label: string, caption: string, glyph: string, view: ActiveView) => {
        const path = viewToPath(view)!;
        return { id, label, caption, glyph, path, icon: <Glyph path={glyph} />,
            onLaunch: () => openView(view, 'diagram', path) };
    };
    const guided = isFeatureEnabled('guide');
    const useCases = guided ? (['operational', 'clinical'] as const).map(work => modelingTool(
        work, LEVEL_NAMES[work],
        work === 'clinical' ? 'Clinical workflows and scenarios' : 'System workflows and scenarios',
        work === 'clinical' ? 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z' : GLYPHS.viewpoint,
        { type: 'pathway', layer: operational, work },
    )) : [];
    const risk = modelingTool('risk-analysis', 'Risk Analysis', 'ISO 14971 · Hazards, harms and controls',
        'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10ZM12 8v4M12 16h.01',
        { type: 'risk' });
    const modeling = [...useCases, risk];
    const riskTile: AppTile = { ...risk, kind: 'Hazard', layerPage: true };
    const architectureApps: AppTile[] = [
        ...useCases,
        ...(isFeatureEnabled('analysis') ? [{
            id: 'dsm',
            label: 'Design Structure Matrix',
            path: '/dsm',
            icon: (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="18" height="18" rx="2" />
                    <path d="M9 3v18M15 3v18M3 9h18M3 15h18" />
                    <circle cx="12" cy="6" r="1" fill="currentColor" />
                    <circle cx="18" cy="12" r="1" fill="currentColor" />
                </svg>
            ),
            onLaunch: () => openView({ type: 'dsm' }, 'dashboard', '/dsm'),
        }] : []),
        {
            id: 'interfaces', kind: 'LogicalInterface',
            label: 'Interfaces',
            path: '/interfaces',
            icon: (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                    <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                </svg>
            ),
            onLaunch: () => openView({ type: 'interfaces' }, 'dashboard', '/interfaces'),
        },
        {
            id: 'use-cases',
            label: 'Use Cases',
            path: '/use-cases',
            icon: (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="6" cy="6" r="3" />
                    <circle cx="18" cy="18" r="3" />
                    <path d="M9 6h5a4 4 0 0 1 4 4v5" />
                    <path d="M6 9v5a4 4 0 0 0 4 4h5" />
                </svg>
            ),
            onLaunch: () => openView({ type: 'scenario-editor' }, 'scenario', '/use-cases'),
        },
        {
            id: 'cybersecurity', kind: 'Threat', layerPage: true,
            label: 'Cybersecurity',
            path: '/explore?section=software&sub=cybersecurity',
            icon: (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="11" width="18" height="11" rx="2" />
                    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
            ),
            onLaunch: () => openView({ type: 'explore' }, 'diagram', '/explore?section=software&sub=cybersecurity'),
        },
        {
            id: 'ui-screens', kind: 'UIElement',
            label: 'UI Screens',
            path: '/ui-screens',
            icon: (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="2" y="3" width="20" height="14" rx="2" />
                    <path d="M8 21h8M12 17v4" />
                </svg>
            ),
            onLaunch: () => openView({ type: 'ui-screens' }, 'ui-screens', '/ui-screens'),
        },
        {
            id: 'capabilities',
            label: 'Capabilities',
            path: '/capabilities',
            icon: <Glyph path={GLYPHS.capability} />,
            onLaunch: () => openView({ type: 'capabilities' }, 'diagram', '/capabilities'),
        },
        {
            id: 'features',
            label: 'Features',
            path: '/features',
            icon: (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                </svg>
            ),
            onLaunch: () => openView({ type: 'features' }, 'diagram', '/features'),
        },
        {
            id: 'variability',
            label: 'Variability',
            path: '/variability',
            icon: (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
                </svg>
            ),
            onLaunch: () => openView({ type: 'variability' }, 'dashboard', '/variability'),
        },
    ];

    const assuranceApps: AppTile[] = [
        ...(isFeatureEnabled('analysis') ? [{
            id: 'traceability',
            label: 'Traceability',
            path: '/traceability',
            icon: (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M9 11l3 3L22 4" />
                    <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                </svg>
            ),
            onLaunch: () => openView({ type: 'traceability' }, 'dashboard', '/traceability'),
        }] : []),
        {
            id: 'dhf',
            label: 'Documents',
            path: '/documents',
            icon: (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
                    <path d="M14 2v6h6M8 13h8M8 17h6" />
                </svg>
            ),
            onLaunch: () => openView({ type: 'dhf-dashboard' }, 'dhf', '/documents'),
        },
        {
            id: 'releases',
            label: 'Releases',
            path: '/releases',
            icon: (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82Z" />
                    <circle cx="7" cy="7" r="1.2" fill="currentColor" />
                </svg>
            ),
            onLaunch: () => openView({ type: 'releases' }, 'dashboard', '/releases'),
        },
        riskTile,
        {
            id: 'soup', kind: 'SOUPSoftwareModule',
            label: 'SOUP',
            path: '/soup',
            icon: (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
                    <path d="M3.27 6.96 12 12.01l8.73-5.05M12 22.08V12" />
                </svg>
            ),
            onLaunch: () => openView({ type: 'soup' }, 'dashboard', '/soup'),
        },
        ...(isFeatureEnabled('model-tools') ? [{
            id: 'review',
            label: 'Design Review',
            path: '/review',
            icon: (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                    <circle cx="12" cy="12" r="3" />
                </svg>
            ),
            onLaunch: () => openView({ type: 'review-dashboard' }, 'dashboard', '/review'),
        }] : []),
        {
            id: 'suspect',
            label: 'Suspect Links',
            path: '/suspect-links',
            icon: (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
                    <path d="M12 9v4M12 17h.01" />
                </svg>
            ),
            onLaunch: () => openView({ type: 'suspect-links' }, 'dashboard', '/suspect-links'),
        },
        {
            id: 'projects',
            label: 'Projects and Impact',
            path: '/projects',
            icon: (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="18" cy="18" r="3" />
                    <circle cx="6" cy="6" r="3" />
                    <path d="M13 6h3a2 2 0 0 1 2 2v7M6 9v12" />
                </svg>
            ),
            onLaunch: () => openView({ type: 'change' }, 'dashboard', '/projects'),
        },
        ...(isFeatureEnabled('model-tools') ? [
            {
                id: 'diff',
                label: 'Model Diff',
                path: '/diff',
                icon: (
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 3v18M5 8h4M7 6v4M15 16h4" />
                    </svg>
                ),
                onLaunch: () => openView({ type: 'model-diff' }, 'dashboard', '/diff'),
            },
            {
                id: 'statistics',
                label: 'Statistics',
                path: '/statistics',
                icon: (
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M18 20V10M12 20V4M6 20v-6" />
                    </svg>
                ),
                onLaunch: () => openView({ type: 'statistics' }, 'dashboard', '/statistics'),
            },
        ] : []),
    ];

    const workspaceApps: AppTile[] = [
        // Not a page of this app: the launcher dashboard opens in its own tab.
        ...(launcherIsAvailable() ? [{
            id: 'launcher',
            label: 'Launcher',
            path: '#launcher',
            icon: (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="7" height="7" rx="1.5" />
                    <rect x="14" y="3" width="7" height="7" rx="1.5" />
                    <rect x="3" y="14" width="7" height="7" rx="1.5" />
                    <path d="M14 17.5h7M17.5 14v7" />
                </svg>
            ),
            onLaunch: () => { void openLauncher(); },
        }] : []),
        ...(isFeatureEnabled('import') ? [{
            id: 'import',
            label: 'Import',
            path: '/import',
            icon: (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="7 10 12 15 17 10" />
                    <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
            ),
            onLaunch: () => openView({ type: 'import' }, 'dashboard', '/import'),
        }] : []),
        ...(isFeatureEnabled('ontology') ? [{
            id: 'ontology',
            label: 'Ontology',
            path: '/ontology',
            icon: (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="5" r="2.5" />
                    <circle cx="5" cy="19" r="2.5" />
                    <circle cx="19" cy="19" r="2.5" />
                    <path d="M12 7.5 6.5 16.5M12 7.5l5.5 9M7.5 19h9" />
                </svg>
            ),
            onLaunch: () => openView({ type: 'ontology' }, 'dashboard', '/ontology'),
        }] : []),
        {
            id: 'rules',
            label: 'Rules',
            path: '/rules',
            icon: (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
                    <path d="m9 12 2 2 4-4" />
                </svg>
            ),
            onLaunch: () => openView({ type: 'rules' }, 'rules', '/rules'),
        },
        {
            id: 'settings',
            label: 'Settings',
            path: '/settings',
            icon: (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="3" />
                    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
                </svg>
            ),
            onLaunch: () => openView({ type: 'settings' }, 'dashboard', '/settings'),
        },
    ];

    const reader = (type: 'clinical' | 'operational' | 'functional', kind: string, label: string, glyph: string): AppTile => ({
        id: `${type}-explorer`, kind, layerPage: true, label, path: `/${type}`, icon: <Glyph path={glyph} />,
        onLaunch: () => openView({ type }, 'diagram', `/${type}`),
    });
    const readers = [
        reader('clinical', 'ClinicalUseCase', LEVEL_NAMES.clinical, 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z'),
        reader('operational', 'OperationalUseCase', LEVEL_NAMES.operational, GLYPHS.viewpoint),
        reader('functional', 'SystemFunction', LEVEL_NAMES.functional, GLYPHS.workflow),
    ];

    const functionsTile: AppTile = {
        id: 'functions', kind: 'SystemFunction',
        label: 'Functions',
        path: '/functions',
        icon: (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <rect x="9" y="3" width="6" height="5" rx="1" />
                <rect x="2" y="16" width="6" height="5" rx="1" />
                <rect x="16" y="16" width="6" height="5" rx="1" />
                <path d="M12 8v4M5 16v-4h14v4" />
            </svg>
        ),
        onLaunch: () => openView({ type: 'functions' }, 'diagram', '/functions'),
    };

    const page = (type: 'logical' | 'software' | 'hardware' | 'sbom' | 'bom', label: string, glyph: string): AppTile => ({
        id: type, label, path: `/${type}`, icon: <Glyph path={glyph} />,
        onLaunch: () => openView({ type }, type === 'sbom' || type === 'bom' ? 'dashboard' : 'diagram', `/${type}`),
    });
    const partPages = [
        page('logical', 'Logical', GLYPHS.element),
        page('software', 'Software', 'M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16'),
        page('sbom', 'SBOM', BILL_GLYPH),
        page('hardware', 'Hardware', 'M6 6h12v12H6zM10 10h4v4h-4zM9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4'),
        page('bom', 'BOM', BILL_GLYPH),
    ];

    const allTiles: AppTile[] = [...readers, functionsTile, ...partPages, ...explorationApps, ...architectureApps, ...assuranceApps, ...workspaceApps];
    const byId = (ids: string[]) => ids.map(id => allTiles.find(a => a.id === id)).filter((a): a is AppTile => !!a);

    // The pages that read behaviour, side by side; the layers they are in are not listed again below.
    const reading = byId(['clinical-explorer', 'operational-explorer', 'functional-explorer', 'functions', 'capabilities', 'features']);
    // The other layers and their names are the method's, and so is what each holds: a tool is in the layer that
    // holds its kind. The assurance layers keep the method's order.
    const layered = byId(['explore-home', 'interfaces', 'risk-analysis']);
    const holds = (layer: GuideLayer, tool: AppTile) => !!tool.kind && !!layer.elementKinds?.includes(tool.kind);
    /** A layer's own page, then the tools that work in it. */
    const logicalTile = byId(['logical'])[0];
    const requirementsTile: AppTile = {
        id: 'requirements',
        label: 'Requirements',
        path: '/requirements',
        group: 'assurance',
        icon: <SidebarIcon name="working-sets" className="tal-layer-icon" />,
        onLaunch: () => openView({ type: 'requirements' }, 'diagram', '/requirements'),
    };
    const humanFactorsTile: AppTile = {
        id: 'human-factors',
        label: 'Human factors',
        path: '/human-factors',
        group: 'assurance',
        icon: <SidebarIcon name="domain-architecture" className="tal-layer-icon" />,
        onLaunch: () => openView({ type: 'human-factors' }, 'diagram', '/human-factors'),
    };
    const verificationTile: AppTile = {
        id: 'verification',
        label: 'Verification and validation',
        path: '/verification',
        group: 'assurance',
        icon: <SidebarIcon name="rules" className="tal-layer-icon" />,
        onLaunch: () => openView({ type: 'verification' }, 'diagram', '/verification'),
    };
    const layerTiles = (layer: GuideLayer): AppTile[] => {
        const tools = layered.filter(tool => holds(layer, tool));
        const own = tools.find(tool => tool.layerPage);
        if (layer.name === 'layerLogical' && logicalTile) {
            return [logicalTile, ...tools];
        }
        if (layer.name === 'disciplineRequirements') {
            return [requirementsTile, ...tools];
        }
        if (layer.name === 'disciplineHumanFactors') {
            return [{ ...humanFactorsTile, label: layer.label }, ...tools];
        }
        if (layer.name === 'disciplineVerification') {
            return [{ ...verificationTile, label: layer.label }, ...tools];
        }
        const view: ActiveView = { type: 'pathway', layer: layer.name };
        const page = own ? { ...own, label: layer.label } : guided ? {
            id: `layer:${layer.name}`, label: layer.label, path: viewToPath(view)!,
            group: layer.axis === 'architecture' ? 'structural' as const : 'assurance' as const,
            icon: <SidebarIcon name={LAYER_ICONS[layer.name] ?? 'domain-architecture'} className="tal-layer-icon" />,
            onLaunch: () => openView(view, 'diagram', viewToPath(view)!),
        } : undefined;
        return [...(page ? [page] : []), ...tools.filter(tool => tool !== own)];
    };
    const context = layers?.find(layer => layer.name === 'layerContext');
    const contextTile: AppTile = {
        id: 'context',
        label: 'Context',
        path: '/context',
        group: 'behavioral',
        icon: <SidebarIcon name="ontology" className="tal-layer-icon" />,
        onLaunch: () => openView({ type: 'context' }, 'diagram', '/context'),
    };
    const behavioral = [contextTile, ...reading];
    // Software and hardware each have a section, whatever the method: their pages cover the layers that build them, the one
    // that nests the two apart and the one that places by allocation, so those layers are not listed again.
    const software = byId(['software', 'ui-screens', 'soup', 'cybersecurity', 'sbom']);
    const hardware = byId(['hardware', 'bom']);
    const listed = [...reading, ...software.filter(tool => tool.layerPage)];
    const otherLayers = (layers ?? []).filter(layer => layer !== context && !layer.treeKinds?.length && !layer.placedBy?.length && !listed.some(tool => holds(layer, tool)));
    const rank = (app: AppTile) => { const at = STRUCTURAL_ORDER.indexOf(app.id); return at < 0 ? STRUCTURAL_ORDER.length : at; };
    const layerGroups: ToolGroup[] = [...new Set(otherLayers.map(layer => layer.axis ?? ''))].map(axis => {
        const tiles = otherLayers.filter(layer => (layer.axis ?? '') === axis).flatMap(layerTiles);
        return axis === 'architecture'
            ? { title: STRUCTURAL, apps: tiles.sort((a, b) => rank(a) - rank(b)) }
            : { title: axis ? words(axis) : 'Layers', apps: tiles };
    });
    const placed = new Set([...behavioral, ...layerGroups.flatMap(group => group.apps)].map(app => app.id));

    const groups: ToolGroup[] = [
        { title: 'Explore', apps: byId(['home', 'viewpoints', 'method', 'view-explorer', 'model-tree']) },
        { title: 'Behavioral', apps: behavioral },
        ...layerGroups.filter(group => group.title === STRUCTURAL),
        { title: 'Software', apps: software },
        { title: 'Hardware', apps: hardware },
        ...layerGroups.filter(group => group.title !== STRUCTURAL),
        // Review and verification tools, generated artifacts, then workspace tools and settings.
        { title: 'Review', apps: byId(['traceability', 'review', 'suspect', 'rules', 'diff', 'dsm', 'statistics']) },
        { title: 'Artifacts', apps: byId(['dhf', 'releases', 'analysis']) },
        { title: 'Tools & workspace', apps: [
            ...layered.filter(tool => !placed.has(tool.id)),
            ...byId(['variability', 'projects', 'ai', 'launcher', 'import', 'ontology', 'settings']),
        ] },
    ].filter(g => g.apps.length > 0);

    const apps = groups.flatMap(group => group.apps);
    const path = toolPath(pathname);
    const work = new URLSearchParams(search).get('work');
    const [, root, address] = pathname.split('/');
    const openLayer = root === 'method' && address ? layerOfAddress(layers ?? [], decodeURIComponent(address)) : undefined;
    const layerPath = openLayer && viewToPath({ type: 'pathway', layer: openLayer.name });
    const current = browsingViews ? apps.find(app => app.id === 'view-explorer')
        : openLayer?.name === operational ? apps.find(app => app.id === `${work ?? 'operational'}-explorer`)
        : layerPath ? apps.find(app => app.path === layerPath) : undefined;
    const active = current ?? apps.find(app => explorerTool ? app.id === explorerTool : app.path === path);
    const guide = apps.find(app => app.id === 'method');
    // A layer's page is part of Guided Pathways, so the button names that; the menu marks the layer's own entry.
    return { groups, layerTools: new Set(layered.map(tool => tool.id)), active, shown: root === 'method' ? guide ?? active : active, modeling, guide };
}

// Nested routes belong to their launcher's top-level destination.
function toolPath(pathname: string) {
    const root = '/' + pathname.split('/')[1];
    switch (root) {
        case '/ask': case '/generate': case '/ai-pending': return '/ai';
        case '/guide': case '/workflow': return '/method';
        case '/scenarios': return '/use-cases';
        case '/features': return '/variability';
        case '/dashboard': return '/';
        default: return root;
    }
}

/** The entry above or below: the nearest one in the next line of entries, since the last line of a section may be short. */
function tileInNextRow(tiles: HTMLElement[], index: number, step: 1 | -1): number {
    const from = tiles[index].getBoundingClientRect();
    const middle = (box: DOMRect) => box.left + box.width / 2;
    const boxes = tiles.map((tile, at) => ({ at, box: tile.getBoundingClientRect() }))
        .filter(({ box }) => step > 0 ? box.top >= from.bottom : box.bottom <= from.top);
    if (boxes.length === 0) return -1;
    const line = step > 0 ? Math.min(...boxes.map(({ box }) => box.top)) : Math.max(...boxes.map(({ box }) => box.top));
    return boxes.filter(({ box }) => Math.abs(box.top - line) < 8)
        .sort((a, b) => Math.abs(middle(a.box) - middle(from)) - Math.abs(middle(b.box) - middle(from)))[0].at;
}

export function ToolsAppLauncher({ groups, layerTools, active, shown }: ReturnType<typeof useToolMenu>) {
    const [open, setOpen] = useState(false);
    const wrapRef = useRef<HTMLDivElement>(null);
    const keyboardOpen = useRef(false);

    // The page is coloured as the entry it is opened from; a view, an element or a document has no entry and shows the model.
    const pageColor = itemColor(active?.id, active?.group);
    useLayoutEffect(() => {
        document.documentElement.style.setProperty('--item', pageColor);
    }, [pageColor]);

    // The layers come with the method, which only some pages ask for: opening the menu asks when no page has.
    const guide = useModelStore(s => s.guide);
    const connected = useModelStore(s => s.connected);
    const [unread, setUnread] = useState(false);
    const reading = !guide && connected && !unread;
    useEffect(() => {
        if (!open || !reading) return;
        const { model, workspace } = useModelStore.getState();
        requestGuide(guideWorkspaceName(model, workspace)).catch(() => setUnread(true));
    }, [open, reading]);

    useEffect(() => {
        if (!open) return;
        if (keyboardOpen.current) {
            wrapRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
            keyboardOpen.current = false;
        }
        const onDown = (e: MouseEvent) => {
            if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
                setOpen(false);
            }
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setOpen(false);
                wrapRef.current?.querySelector('button')?.focus();
            }
        };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDown);
            document.removeEventListener('keydown', onKey);
        };
    }, [open]);

    const entry = (app: AppTile) => (
        <button
            key={app.id}
            type="button"
            role="menuitem"
            className="tal-tile"
            aria-current={active?.id === app.id ? 'page' : undefined}
            onClick={() => { setOpen(false); app.onLaunch(); }}
        >
            <span className="tal-tile-badge" style={{ background: colorOf(app) }} aria-hidden="true">{app.icon}</span>
            <span className="tal-tile-label">{app.label}</span>
        </button>
    );

    return (
        <div className="tal-wrap" ref={wrapRef}
            onBlur={event => {
                if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
            }}
            onKeyDown={event => {
                const tiles = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
                const index = tiles.indexOf(event.target as HTMLButtonElement);
                if (index < 0 && event.key === 'ArrowDown') {
                    event.preventDefault();
                    if (open) tiles[0]?.focus();
                    else { keyboardOpen.current = true; setOpen(true); }
                    return;
                }
                if (index < 0) return;
                const next: Record<string, number> = {
                    ArrowRight: index + 1, ArrowLeft: index - 1,
                    ArrowDown: tileInNextRow(tiles, index, 1), ArrowUp: tileInNextRow(tiles, index, -1),
                    Home: 0, End: tiles.length - 1,
                };
                if (Object.hasOwn(next, event.key)) {
                    event.preventDefault();
                    tiles[next[event.key]]?.focus();
                }
            }}>
            <button
                type="button"
                className={`tal-trigger${open ? ' tal-trigger--open' : ''}`}
                onClick={event => { keyboardOpen.current = !open && event.detail === 0; setOpen(!open); }}
                aria-expanded={open}
                aria-haspopup="menu"
                aria-label={`Apps & Tools · ${shown?.label ?? 'Switch tool'}`}
                title="Switch tool"
            >
                <span className="tal-symbol" style={{ background: shown && colorOf(shown) }} aria-hidden="true">
                    {shown?.icon ?? '✦'}
                </span>
                <span className="tal-name">{shown?.label ?? 'Apps & Tools'}</span>
                <svg className="tal-chevron" width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
            </button>

            {open && (
                <div className="tal-popover" role="menu" aria-label="Apps and tools">
                    <div className="tal-popover-head">
                        <span className="tal-popover-title">MEMO Apps &amp; Tools</span>
                        <span className="tal-popover-meta">{shown?.label}</span>
                    </div>

                    <div className="tal-scroll">
                        {groups.map(group => {
                            // Until the layers are read, a tool that belongs to one is not listed outside them.
                            const apps = reading ? group.apps.filter(app => !layerTools.has(app.id)) : group.apps;
                            return (
                                <Fragment key={group.title}>
                                    <div className="tal-group">
                                        <div className="tal-group-label">{group.title}</div>
                                        <div className="tal-grid">{apps.map(entry)}</div>
                                    </div>
                                    {reading && group.title === 'Behavioral' && <div className="tal-group tal-note">Reading the method…</div>}
                                </Fragment>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
}
