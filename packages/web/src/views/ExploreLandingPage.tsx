// ─── Page 1: System of Systems / Single-System Landing Page ──────────────────
//
// Shows the model's System of Systems root (or the single System if only one
// system exists). Users can pick a product/system hero image from the project's
// `assets/` directory, saved per root element.
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useModelStore } from '../store/model-store';
import { OPEN_COMMAND_PALETTE } from '../components/CommandPalette';
import { exploreNodeInfo, exploreRoots, exploreSoSSystems } from '../lib/hierarchy-explore';
import { TierHeroSchematic } from './ExploreVisuals';
import './explore-landing.css';

interface ProjectAsset {
    url: string;
    name: string;
    folder: string;
}

const storageKey = (rootId: string) => `memo:explore:heroImage:${rootId}`;

function readSavedImage(rootId: string | undefined): string | null {
    if (!rootId) return null;
    try {
        return localStorage.getItem(storageKey(rootId));
    } catch {
        return null;
    }
}

function saveImage(rootId: string, url: string | null) {
    try {
        if (url) localStorage.setItem(storageKey(rootId), url);
        else localStorage.removeItem(storageKey(rootId));
    } catch {
        /* ignore unavailable storage */
    }
}

export interface ExploreLandingPageProps {
    /** Called when clicking "Explore systems" / "Explore subsystems". */
    onExploreChildren?: (rootId: string) => void;
}

export function ExploreLandingPage({ onExploreChildren }: ExploreLandingPageProps) {
    const model = useModelStore(s => s.model);
    const setActiveMode = useModelStore(s => s.setActiveMode);
    const setActiveView = useModelStore(s => s.setActiveView);
    const setExplorerTab = useModelStore(s => s.setExplorerTab);
    const navigate = useNavigate();

    // Determine landing root: SoS if one exists; otherwise the single System
    const rootInfo = useMemo(() => {
        if (!model) return null;
        const roots = exploreRoots(model);
        if (roots.length === 0) return null;
        const sosRoot = roots.find(r => r.bucket === 'sos');
        const picked = sosRoot ?? roots[0];
        // If an SoS has only 1 constituent system and no other systems, keep SoS if explicitly modeled as SoS;
        // if there is no SoS and only 1 System, `picked` is that single System.
        return exploreNodeInfo(model, picked.targetId);
    }, [model]);

    const isSoS = rootInfo?.level === 'sos';
    const childCount = useMemo(() => {
        if (!model || !rootInfo) return 0;
        return isSoS ? exploreSoSSystems(model, rootInfo.id).length : 0;
    }, [model, rootInfo, isSoS]);

    const [imageUrl, setImageUrl] = useState<string | null>(() => readSavedImage(rootInfo?.id));
    const [pickerOpen, setPickerOpen] = useState(false);
    const [assets, setAssets] = useState<ProjectAsset[]>([]);
    const [assetsLoading, setAssetsLoading] = useState(false);
    const [assetQuery, setAssetQuery] = useState('');

    useEffect(() => {
        setImageUrl(readSavedImage(rootInfo?.id));
    }, [rootInfo?.id]);

    // Fetch project assets when picker opens (or once on mount to auto-pick if none saved)
    useEffect(() => {
        if (!pickerOpen) return;
        let cancelled = false;
        setAssetsLoading(true);
        fetch('/api/project-assets')
            .then(r => (r.ok ? r.json() : { assets: [] }))
            .then((data: { assets?: ProjectAsset[] }) => {
                if (!cancelled) setAssets(data.assets ?? []);
            })
            .catch(() => {
                if (!cancelled) setAssets([]);
            })
            .finally(() => {
                if (!cancelled) setAssetsLoading(false);
            });
        return () => { cancelled = true; };
    }, [pickerOpen]);

    useEffect(() => {
        if (!pickerOpen) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPickerOpen(false); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [pickerOpen]);

    const filteredAssets = useMemo(() => {
        const q = assetQuery.trim().toLowerCase();
        if (!q) return assets;
        return assets.filter(a => a.name.toLowerCase().includes(q) || a.folder.toLowerCase().includes(q));
    }, [assets, assetQuery]);

    function handlePickImage(url: string | null) {
        if (!rootInfo) return;
        setImageUrl(url);
        saveImage(rootInfo.id, url);
        setPickerOpen(false);
    }

    function openViewpoints() {
        setActiveMode('diagram');
        setExplorerTab('views');
        setActiveView({ type: 'welcome' });
        navigate('/viewpoints');
    }

    function openSearch() {
        window.dispatchEvent(new Event(OPEN_COMMAND_PALETTE));
    }

    if (!model || !rootInfo) {
        return (
            <div className="el-page" style={{ alignItems: 'center', justifyContent: 'center', color: '#6B7280', fontSize: 14 }}>
                Loading system…
            </div>
        );
    }

    const primaryCtaLabel = isSoS && childCount > 0 ? 'Explore systems' : 'Explore subsystems';

    return (
        <div className="el-page" data-testid="explore-landing-page">
            {/* ── Clean Minimalist Top Bar ───────────────────────────────── */}
            <header className="el-header">
                <button
                    type="button"
                    className="el-brand"
                    onClick={() => navigate('/explore')}
                >
                    <MemoLayersMark />
                    <span>MEMO Explore</span>
                </button>

                <div className="el-header-title" title={rootInfo.name}>
                    {rootInfo.name}
                </div>

                <button
                    type="button"
                    className="el-search-btn"
                    onClick={openSearch}
                    title="Search model (⌘K)"
                    aria-label="Search model"
                >
                    <SearchIcon />
                </button>
            </header>

            {/* ── Centered Pure White Hero ───────────────────────────────── */}
            <main className="el-main">
                <div className="el-hero-grid">
                    {/* Left: Hero Image from project assets/ */}
                    <div className="el-media">
                        {imageUrl ? (
                            <>
                                <img
                                    src={imageUrl}
                                    alt={rootInfo.name}
                                    className="el-media-img"
                                    onError={() => setImageUrl(null)}
                                />
                                <button
                                    type="button"
                                    className="el-media-change"
                                    onClick={() => setPickerOpen(true)}
                                >
                                    <ImageIcon size={14} />
                                    <span>Change image</span>
                                </button>
                            </>
                        ) : (
                            <div
                                className="el-media-placeholder"
                                style={{ borderStyle: 'solid', borderColor: '#E5E7EB', background: 'linear-gradient(145deg, #F8FCFB 0%, #F1F7FA 100%)' }}
                                onClick={() => setPickerOpen(true)}
                                role="button"
                                tabIndex={0}
                                onKeyDown={e => e.key === 'Enter' && setPickerOpen(true)}
                            >
                                <div style={{ transform: 'scale(1.35)' }}>
                                    <TierHeroSchematic tier={rootInfo.tier} />
                                </div>
                                <button
                                    type="button"
                                    className="el-media-change"
                                    style={{ opacity: 0.92 }}
                                    onClick={e => { e.stopPropagation(); setPickerOpen(true); }}
                                >
                                    <ImageIcon size={14} />
                                    <span>Choose image from assets</span>
                                </button>
                            </div>
                        )}
                    </div>

                    {/* Right: Display Title, Concise Summary, 2 Clean CTAs */}
                    <div className="el-copy">
                        <h1 className="el-title">{rootInfo.name}</h1>
                        <p className="el-desc">{rootInfo.summary}</p>
                        <div className="el-actions">
                            <button
                                type="button"
                                className="el-primary-btn"
                                onClick={() => onExploreChildren?.(rootInfo.id)}
                            >
                                {primaryCtaLabel}
                            </button>
                            <button
                                type="button"
                                className="el-secondary-link"
                                onClick={openViewpoints}
                            >
                                <span>Explore viewpoints</span>
                                <span aria-hidden="true">→</span>
                            </button>
                        </div>
                    </div>
                </div>
            </main>

            {/* ── Project Asset Image Picker Modal ───────────────────────── */}
            {pickerOpen && (
                <div className="el-modal-backdrop" onClick={() => setPickerOpen(false)}>
                    <div className="el-modal" onClick={e => e.stopPropagation()} role="dialog" aria-label="Choose image from assets">
                        <div className="el-modal-header">
                            <div>
                                <div style={{ fontSize: 16, fontWeight: 700, color: '#111827' }}>Choose image from assets</div>
                                <div style={{ fontSize: 12.5, color: '#6B7280', marginTop: 2 }}>
                                    Showing images from your project&apos;s <code>assets/</code> folder
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setPickerOpen(false)}
                                style={{ border: '1px solid #E5E7EB', background: '#FFFFFF', borderRadius: 8, padding: '6px 12px', fontSize: 13, fontWeight: 550, cursor: 'pointer' }}
                            >
                                Close
                            </button>
                        </div>

                        <div className="el-modal-toolbar">
                            <input
                                type="search"
                                className="el-modal-search"
                                placeholder="Filter by file name or folder…"
                                value={assetQuery}
                                onChange={e => setAssetQuery(e.target.value)}
                                autoFocus
                            />
                            {imageUrl && (
                                <button
                                    type="button"
                                    onClick={() => handlePickImage(null)}
                                    style={{ border: '1px solid #FCA5A5', background: '#FEF2F2', color: '#B91C1C', borderRadius: 8, padding: '7px 12px', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}
                                >
                                    Remove image
                                </button>
                            )}
                        </div>

                        <div className="el-asset-grid">
                            {assetsLoading ? (
                                <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 36, color: '#6B7280', fontSize: 13.5 }}>
                                    Scanning project assets…
                                </div>
                            ) : filteredAssets.length > 0 ? (
                                filteredAssets.map(asset => (
                                    <button
                                        key={asset.url}
                                        type="button"
                                        className={`el-asset-card${imageUrl === asset.url ? ' el-asset-card--selected' : ''}`}
                                        onClick={() => handlePickImage(asset.url)}
                                    >
                                        <div className="el-asset-thumb">
                                            <img src={asset.url} alt={asset.name} loading="lazy" />
                                        </div>
                                        <div className="el-asset-meta">
                                            <div className="el-asset-name" title={asset.name}>{asset.name}</div>
                                            <div className="el-asset-folder" title={asset.folder}>{asset.folder}</div>
                                        </div>
                                    </button>
                                ))
                            ) : (
                                <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 36, color: '#6B7280', fontSize: 13.5 }}>
                                    {assetQuery.trim()
                                        ? `No images match "${assetQuery.trim()}".`
                                        : 'No images found in this project\'s assets/ folder. Drop a PNG, JPG, WebP, or SVG into assets/ to select it here.'}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

function MemoLayersMark() {
    return (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 2.5L21 7.25L12 12L3 7.25L12 2.5Z" fill="#5EEAD4" />
            <path d="M3 12L12 16.75L21 12" stroke="#14B8A6" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M3 16.75L12 21.5L21 16.75" stroke="#0F8A72" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
}

function SearchIcon() {
    return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.8-3.8" />
        </svg>
    );
}

function ImageIcon({ size = 20 }: { size?: number }) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="4" width="18" height="16" rx="2.5" />
            <circle cx="8.5" cy="9.5" r="1.5" />
            <path d="m21 15-5-5L5 20" />
        </svg>
    );
}
