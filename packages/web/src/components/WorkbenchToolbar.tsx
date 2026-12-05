import { useLocation, useNavigate } from 'react-router-dom';
import { useModelStore } from '../store/model-store';
import { PinnedBanner } from './PinnedBanner';
import { isFeatureEnabled } from '../config/feature-flags';
import { ARCHITECT_VERSION } from '../config/app-version';
import { SidebarIcon } from './sidebar-icons';

export function WorkbenchToolbar() {
    const model = useModelStore(s => s.model);
    const setActiveView = useModelStore(s => s.setActiveView);
    const setActiveMode = useModelStore(s => s.setActiveMode);
    const navigate = useNavigate();
    const { pathname } = useLocation();
    const explorerDomain = useModelStore(s => s.explorerDomain);
    const setExplorerDomain = useModelStore(s => s.setExplorerDomain);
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

    function openMethodMap() {
        setActiveMode('diagram');
        setActiveView({ type: 'guide' });
        navigate('/method');
    }

    function goHome() {
        setActiveMode('dashboard');
        setActiveView({ type: 'dashboard' });
        navigate('/');
    }

    return (
        <>
        <div
            className="flex items-center gap-3 px-4 py-2"
            style={{ background: '#0B1E2D', borderBottom: '1px solid rgba(255,255,255,0.06)', position: 'relative', zIndex: 10 }}
        >
            {/* Main navigation drawer */}
            <button
                onClick={() => window.dispatchEvent(new Event('memo:toggle-navigation'))}
                title="Show or hide the sidebar" aria-label="Show or hide the sidebar"
                style={{
                    width: '40px', height: '40px', borderRadius: '8px',
                    background: 'none', border: 'none', cursor: 'pointer', color: '#2DD4A8',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '24px', flexShrink: 0,
                    transition: 'color 150ms',
                }}
                onMouseEnter={e => { e.currentTarget.style.background = 'rgba(45,212,168,0.12)'; }}
                onMouseLeave={e => { e.currentTarget.style.background = 'none'; }}
            >
                ☰
            </button>

            <button
                onClick={goHome}
                className="text-sm font-bold transition-opacity"
                style={{ color: '#2DD4A8', letterSpacing: '0.04em', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                onMouseEnter={e => e.currentTarget.style.opacity = '0.75'}
                onMouseLeave={e => e.currentTarget.style.opacity = '1'}
                title="Go to home"
            >
                MEMO Architect
            </button>

            <div className="flex-1" />

            {isFeatureEnabled('guide') && (
                // An icon, the sidebar's compass for Guided Pathways: one click to the method map while the sidebar is shut.
                <button
                    type="button"
                    data-testid="open-method-map"
                    onClick={openMethodMap}
                    aria-label="Guided Pathways"
                    title="Guided Pathways: the method map, every layer and discipline, and where to start"
                    className="flex items-center justify-center"
                    style={{ width: 32, height: 32, background: 'transparent', border: 'none', color: '#2DD4A8', borderRadius: 8, cursor: 'pointer' }}
                    onMouseEnter={e => e.currentTarget.style.background = 'rgba(45,212,168,0.14)'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                >
                    <span style={{ display: 'inline-flex', width: 20, height: 20 }}><SidebarIcon name="guide" className="" /></span>
                </button>
            )}

            {(metadata?.modelName || metadata?.gitUser) && (
                <span
                    title="Current model and Git revision"
                    style={{ color: 'rgba(255,255,255,0.62)', fontSize: '12px', whiteSpace: 'nowrap' }}
                >
                    {metadata?.modelName && <span style={{ color: 'rgba(255,255,255,0.8)', fontWeight: 600 }}>{metadata.modelName}</span>}
                    {metadata?.modelName && metadata?.gitUser && <span style={{ margin: '0 8px', color: 'rgba(255,255,255,0.32)' }}>|</span>}
                    {metadata?.gitUser && <>
                        @{metadata.gitUser}
                        {metadata.gitBranch && <> · {metadata.gitBranch}</>}
                        {metadata.gitCommitShort && (
                            <span style={{ marginLeft: 4, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}>
                                {metadata.gitCommitShort}{metadata.gitDirty ? '*' : ''}
                            </span>
                        )}
                    </>}
                </span>
            )}

            <a href="https://memoarchitect.com" target="_blank" rel="noopener noreferrer"
                title={ARCHITECT_VERSION ? `MEMO Architect ${ARCHITECT_VERSION} · memoarchitect.com` : 'memoarchitect.com'}
                className="flex items-center" style={{ gap: 6, textDecoration: 'none' }}>
                {ARCHITECT_VERSION && (
                    <span data-testid="architect-version" style={{ color: 'rgba(255,255,255,0.45)', fontSize: 11, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}>
                        v{ARCHITECT_VERSION}
                    </span>
                )}
                <img src="/logo.png" alt="MEMO" style={{ height: 40, opacity: 0.9 }} />
            </a>
        </div>
        {/* Every page lists the model as the explorer's domain shows it, so say so, and how to undo it. The catalog has the domain chips. */}
        {explorerDomain && !pathname.startsWith('/catalog') && (
            <div role="status" className="flex items-center gap-2 px-4 py-1" style={{ background: '#E6F7F2', borderBottom: '1px solid #BFE9DD', fontSize: 12, color: '#0B3B2E' }}>
                <span>Showing the {explorerDomain} domain only.</span>
                <button type="button" onClick={() => setExplorerDomain(null)}
                    style={{ background: 'none', border: 0, cursor: 'pointer', fontWeight: 600, color: '#0E7490', fontSize: 12 }}>Show all</button>
            </div>
        )}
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
