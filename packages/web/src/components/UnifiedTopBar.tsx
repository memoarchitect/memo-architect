// ─── Unified Slim Top Bar ────────────────────────────────────────────────────
//
// One calm light bar across the entire app:
//   Left:  MEMO (returns to System of Systems center) + Back to Systems when in a tool
//   Right: Search (⌘K) · Explore Tools (all model-wide exploration & admin tools) · Health Pill
//
// Zero stacked navigation bars, zero duplicate Views/Assurance tabs, zero lost features.
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useModelStore, type ActiveView } from '../store/model-store';
import { exploreRoots } from '../lib/hierarchy-explore';
import { isFeatureEnabled } from '../config/feature-flags';
import { OPEN_COMMAND_PALETTE } from './CommandPalette';
import { PinnedBanner } from './PinnedBanner';
import { ToolsAppLauncher } from './ToolsAppLauncher';
import './unified-shell.css';

export interface UnifiedTopBarProps {
    problemsOpen: boolean;
    onToggleProblems: () => void;
}

export function UnifiedTopBar({ problemsOpen, onToggleProblems }: UnifiedTopBarProps) {
    useModelStore(s => s.features);
    const model = useModelStore(s => s.model);
    const workspace = useModelStore(s => s.workspace);
    const activeView = useModelStore(s => s.activeView);
    const setActiveView = useModelStore(s => s.setActiveView);
    const setActiveMode = useModelStore(s => s.setActiveMode);
    const setExplorerTab = useModelStore(s => s.setExplorerTab);
    const explorerKinds = useModelStore(s => s.explorerKinds);
    const setExplorerKinds = useModelStore(s => s.setExplorerKinds);
    const validation = useModelStore(s => s.validation);
    const completeness = useModelStore(s => s.completeness);
    const navigate = useNavigate();
    const location = useLocation();

    const [toolsOpen, setToolsOpen] = useState(false);

    useEffect(() => {
        if (!toolsOpen) return;
        const close = () => setToolsOpen(false);
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
        window.addEventListener('click', close);
        window.addEventListener('keydown', onKey);
        return () => {
            window.removeEventListener('click', close);
            window.removeEventListener('keydown', onKey);
        };
    }, [toolsOpen]);

    const onSystemsHome = (activeView.type === 'explore' || activeView.type === 'dashboard')
        && !location.pathname.startsWith('/catalog')
        && !location.pathname.startsWith('/viewpoints');

    const violationCount = validation?.violations?.length ?? 0;
    const completenessPct = typeof completeness?.overall === 'number' ? Math.round(completeness.overall) : null;
    const metadata = model?.metadata;

    const activePart = (() => {
        if (!model) return null;
        if (workspace && model.elements[workspace]) {
            const el = model.elements[workspace];
            return { id: el.id, name: el.name || el.id };
        }
        const root = exploreRoots(model)[0];
        if (root) return { id: root.targetId, name: root.name };
        return null;
    })();

    function goPartHome(partId?: string) {
        setActiveMode('dashboard');
        if (partId) {
            setActiveView({ type: 'explore', nodeId: partId });
            navigate(`/explore?node=${encodeURIComponent(partId)}`);
        } else {
            setActiveView({ type: 'explore' });
            navigate('/explore');
        }
        setToolsOpen(false);
    }

    function goSystemsCenter() {
        goPartHome(activePart?.id);
    }

    function openView(view: ActiveView, mode: Parameters<typeof setActiveMode>[0] = 'dashboard', path?: string) {
        setActiveMode(mode);
        setActiveView(view);
        if (path) navigate(path);
        setToolsOpen(false);
    }

    return (
        <>
            <header className="us-header" data-testid="unified-topbar">
                <button
                    type="button"
                    className="us-brand"
                    onClick={goSystemsCenter}
                    title="System of Systems — Home"
                >
                    <span className="us-brand-dot" aria-hidden="true" />
                    <span>MEMO</span>
                </button>

                {!onSystemsHome && activePart && (
                    <>
                        <span className="us-sep" aria-hidden="true" />
                        <button
                            type="button"
                            className="us-util-btn"
                            onClick={() => goPartHome(activePart.id)}
                            title={`${activePart.name} — Part home`}
                            style={{ border: 0, background: 'transparent', color: '#0F172A', fontWeight: 600, padding: '0 6px' }}
                        >
                            {activePart.name}
                        </button>
                    </>
                )}

                <div style={{ flex: 1 }} />

                <div className="us-utils">
                    <button
                        type="button"
                        className="us-util-btn"
                        onClick={() => window.dispatchEvent(new Event(OPEN_COMMAND_PALETTE))}
                        title="Search elements, views, documents (⌘K)"
                        aria-label="Search model"
                    >
                        <SearchSvg />
                        <span>Search</span>
                        <span className="us-kbd">⌘K</span>
                    </button>

                    {/* Unified Microsoft 365 Style App Launcher */}
                    <ToolsAppLauncher />

                    <button
                        type="button"
                        className={`us-util-btn${problemsOpen ? ' us-util-btn--active' : ''}`}
                        onClick={onToggleProblems}
                        title="Toggle model validation problems & completeness drawer"
                        aria-expanded={problemsOpen}
                    >
                        <ShieldSvg />
                        {completenessPct !== null && <span style={{ color: '#0F8A72', fontWeight: 700 }}>{completenessPct}%</span>}
                        {violationCount > 0 && <span className="us-badge-warn">{violationCount}</span>}
                    </button>
                </div>
            </header>

            {explorerKinds.length > 0 && (
                <div role="status" className="flex items-center gap-2 px-5 py-1" style={{ background: '#E6F7F2', borderBottom: '1px solid #BFE9DD', fontSize: 12, color: '#0B3B2E' }}>
                    <span>Showing {explorerKinds.length} filtered element {explorerKinds.length === 1 ? 'type' : 'types'}.</span>
                    <button type="button" onClick={() => setExplorerKinds([])}
                        style={{ background: 'none', border: 0, cursor: 'pointer', fontWeight: 600, color: '#0F8A72', fontSize: 12 }}>Show all</button>
                </div>
            )}

            <PinnedBanner />
        </>
    );
}

function SearchSvg() {
    return (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
        </svg>
    );
}

function GridSvg() {
    return (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="3" width="7" height="7" rx="1.5" />
            <rect x="14" y="3" width="7" height="7" rx="1.5" />
            <rect x="3" y="14" width="7" height="7" rx="1.5" />
            <rect x="14" y="14" width="7" height="7" rx="1.5" />
        </svg>
    );
}

function ShieldSvg() {
    return (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#0F8A72" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z" />
            <path d="m9 12 2 2 4-4" />
        </svg>
    );
}
