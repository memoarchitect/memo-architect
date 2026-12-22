import { useBrowserMode, type BrowserPage } from '../store/browser-mode';
import { useLocation, useNavigate } from 'react-router-dom';
import { useModelStore } from '../store/model-store';
import { PinnedBanner } from './PinnedBanner';
import { ARCHITECT_VERSION } from '../config/app-version';
import { SidebarIcon } from './sidebar-icons';

import { useRef, type ReactNode } from 'react';
import { OPEN_COMMAND_PALETTE } from './CommandPalette';
import { ToolsAppLauncher, useToolMenu } from './ToolsAppLauncher';
import './unified-shell.css';

interface ToolbarProps {
    drawerButton?: ReactNode;
    children?: ReactNode;
    explorerTool?: Parameters<typeof useToolMenu>[0];
    health?: ReactNode;
}

export function WorkbenchToolbar({ drawerButton, children, explorerTool, health }: ToolbarProps) {
    const menu = useToolMenu(explorerTool);
    const { pathname } = useLocation();
    const browser: BrowserPage | undefined = explorerTool ? 'systems' : pathname === '/viewpoints' ? 'books' : undefined;
    const browsing = useBrowserMode(s => browser ? s[browser] : false);
    const project = useRef<HTMLDetailsElement>(null);
    const model = useModelStore(s => s.model);
    const setActiveView = useModelStore(s => s.setActiveView);
    const setActiveMode = useModelStore(s => s.setActiveMode);
    const navigate = useNavigate();
    const explorerKinds = useModelStore(s => s.explorerKinds);
    const setExplorerKinds = useModelStore(s => s.setExplorerKinds);
    // The extension the listed kinds are, when they are exactly one extension's (as the sidebar opens them).
    const kindsExtension = (() => {
        if (!explorerKinds.length) return undefined;
        const kinds = model?.registries?.kinds ?? [];
        const extension = kinds.find(kind => kind.name === explorerKinds[0])?.extension;
        if (!extension) return undefined;
        const own = kinds.filter(kind => kind.extension?.name === extension.name).map(kind => kind.name);
        return own.length === explorerKinds.length && own.every(kind => explorerKinds.includes(kind)) ? extension.label : undefined;
    })();
    const metadata = model?.metadata;
    const projectLabel = metadata?.gitDirty ? 'Current model and Git revision (modified)' : 'Current model and Git revision';

    function goHome() {
        setActiveMode('dashboard');
        setActiveView({ type: 'dashboard' });
        navigate('/');
    }

    return (
        <>
        <header className="us-header" data-testid="unified-topbar">
            {drawerButton}
            <div className="us-product">
                <button type="button" className="us-home" onClick={goHome} title="Go to home" aria-label="MEMO Architect home">
                    <img src="/logo.png" alt="" />
                    <span>MEMO Architect</span>
                </button>
                {ARCHITECT_VERSION && (
                    <a href="https://memoarchitect.com" target="_blank" rel="noopener noreferrer" data-testid="architect-version"
                        title={`MEMO Architect ${ARCHITECT_VERSION} · memoarchitect.com`}>
                        v{ARCHITECT_VERSION}
                    </a>
                )}
            </div>
            <div className="us-context">{children}</div>
            <div className="us-actions">
                {browser && (
                    <button type="button" className="us-action us-browser" aria-pressed={browsing}
                        aria-label={browser === 'books' ? 'Browse viewpoints and views' : 'Browse model elements'}
                        title={browser === 'books' ? 'Browse viewpoints and views' : 'Browse model elements'}
                        onClick={() => {
                            const store = useModelStore.getState();
                            if (!browsing && store.sidebarCollapsed) store.toggleSidebar();
                            useBrowserMode.setState({ [browser]: !browsing });
                        }}>
                        <SidebarIcon name="diagram" className="" />
                    </button>
                )}
                <button type="button" className="us-action us-search" aria-label="Search model" title="Search model (⌘K)"
                    onClick={() => window.dispatchEvent(new Event(OPEN_COMMAND_PALETTE))}>
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                        <circle cx="11" cy="11" r="7" /><path d="m16 16 5 5" />
                    </svg>
                    <span>Search</span><kbd>⌘K</kbd>
                </button>
                {menu.guide && (
                    <button type="button" data-testid="open-method-map" className="us-action us-guide"
                        onClick={menu.guide.onLaunch}
                        aria-label="Guided Pathways" title="Guided Pathways">
                        <SidebarIcon name="guide" className="" />
                    </button>
                )}
                {health}
                {(metadata?.modelName || metadata?.gitUser) && (
                    <details className="us-project" ref={project}
                        onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false; }}
                        onKeyDown={event => { if (event.key === 'Escape' && project.current) project.current.open = false; }}>
                        <summary aria-label={projectLabel} title={projectLabel}>
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                                <circle cx="6" cy="5" r="3"/><circle cx="6" cy="19" r="3"/><circle cx="18" cy="5" r="3"/>
                                <path d="M6 8v8m12-8q0 6-6 6t-6 2"/>
                            </svg>
                            <span>{metadata.modelName ?? metadata.gitUser}</span>
                            {metadata.gitDirty && <strong className="us-modified" aria-hidden="true">*</strong>}
                            <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="2"/></svg>
                        </summary>
                        <dl>
                            {metadata.modelName && <><dt>Model</dt><dd>{metadata.modelName}</dd></>}
                            {metadata.gitBranch && <><dt>Branch</dt><dd>{metadata.gitBranch}</dd></>}
                            {metadata.gitCommitShort && <><dt>Revision</dt><dd><code>{metadata.gitCommitShort}</code>{metadata.gitDirty && ' · Modified'}</dd></>}
                            {metadata.gitUser && <><dt>Author</dt><dd>{metadata.gitUser}</dd></>}
                        </dl>
                    </details>
                )}
            </div>
            <ToolsAppLauncher {...menu} />
        </header>
        {/* The explorer lists only some kinds (an extension's, or types ticked in its filter) wherever it is reached from. */}
        {explorerKinds.length > 0 && (
            <div role="status" className="flex items-center gap-2 px-4 py-1" style={{ background: '#E6F7F2', borderBottom: '1px solid #BFE9DD', fontSize: 12, color: '#0B3B2E' }}>
                <span>{kindsExtension ? `Showing ${kindsExtension} elements only.` : `Showing ${explorerKinds.length} element ${explorerKinds.length === 1 ? 'type' : 'types'} only.`}</span>
                <button type="button" onClick={() => setExplorerKinds([])}
                    style={{ background: 'none', border: 0, cursor: 'pointer', fontWeight: 600, color: '#0E7490', fontSize: 12 }}>Show all</button>
            </div>
        )}
        <PinnedBanner />
        </>
    );
}
