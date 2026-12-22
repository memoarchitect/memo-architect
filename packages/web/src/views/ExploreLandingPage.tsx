import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useModelStore } from '../store/model-store';
import { WorkbenchToolbar } from '../components/WorkbenchToolbar';
import { Rail } from '../components/ui/Rail';
import { useToolMenu } from '../components/ToolsAppLauncher';
import { GLYPHS, toneOf, WideCard } from '../components/ui/Cards';
import { ExploreSection, ExploreTile } from '../components/ui/ExploreSection';
import { exploreDirectChildren, exploreGroupedSystems, exploreNodeInfo, exploreRoots } from '../lib/hierarchy-explore';
import { loadSavedImage, resolveElementImageUrl, saveImage, useProjectAssets } from '../lib/explore-images';
import { overviewContent } from '../lib/overview-content';
import { SystemArtwork } from './SystemArtwork';
import { clinicalProcedures } from '../lib/clinical-procedures';
import { readBook, type Book } from '../lib/book-document';
import { bookVolumes } from '../lib/viewpoint-book';
import './explore-landing.css';

export function ExploreLandingPage({ children }: { children?: ReactNode }) {
    const model = useModelStore(s => s.model);
    const dashboards = useModelStore(s => s.dashboards);
    const setActiveMode = useModelStore(s => s.setActiveMode);
    const setActiveView = useModelStore(s => s.setActiveView);
    const setExplorerTab = useModelStore(s => s.setExplorerTab);
    const navigate = useNavigate();
    const { modeling } = useToolMenu();

    const books = useMemo(() => {
        const parsed = dashboards.map(readBook).filter((b): b is Book => !!b);
        if (!model || !parsed.length) return [];
        const volumes = bookVolumes(model, parsed);
        return parsed.map(book => {
            const vol = volumes.find(v => (book.systemId && (v.root === book.systemId || v.key === book.systemId)));
            return { book, systemKey: vol?.key, systemLabel: vol?.label };
        });
    }, [dashboards, model]);

    // Determine landing root: SoS if one exists; otherwise the single System
    const rootInfo = useMemo(() => {
        if (!model) return null;
        const roots = exploreRoots(model);
        if (roots.length === 0) return null;
        const sosRoot = roots.find(r => r.bucket === 'sos');
        const picked = sosRoot ?? roots[0];
        // If an SoS has only 1 constituent system and no other systems, keep SoS if explicitly modeled as SoS;
        // if there is no SoS and only 1 System, `picked` is that single System.
        return exploreNodeInfo(model, picked.targetId, 360);
    }, [model]);

    const section = useMemo(() => {
        if (!model || !rootInfo) return null;
        if (rootInfo.level !== 'sos') return exploreDirectChildren(model, rootInfo.id);
        const { internalGroups } = exploreGroupedSystems(model, rootInfo.id);
        return { heading: 'Systems', items: internalGroups.flatMap(group => group.systems) };
    }, [model, rootInfo]);
    const assets = useProjectAssets();
    const clinical = useMemo(() => model && clinicalProcedures(model), [model]);
    const hasClinical = !!clinical && (clinical.goals.length > 0 || clinical.workflows.length > 0);
    const clinicalPreview = useMemo(() => {
        if (!clinical || !hasClinical) return null;
        const roots = clinical.families.length ? clinical.families : clinical.roots;
        const root = roots[0];
        const groups = root && clinical.children(root.id).length ? clinical.children(root.id) : roots;
        return {
            title: root && groups !== roots ? root.name : 'Clinical procedures',
            items: groups.length ? groups : clinical.workflows,
            isGroup: groups.length > 0,
        };
    }, [clinical, hasClinical]);
    const clinicalPictures = useMemo(() => new Map(assets.filter(a => a.folder === 'clinical')
        .map(a => [a.name.replace(/\.[^.]+$/, ''), a.url])), [assets]);
    const [pickerOpen, setPickerOpen] = useState(false);
    const [assetQuery, setAssetQuery] = useState('');
    const [failedImage, setFailedImage] = useState<string | null>(null);
    const selected = rootInfo && loadSavedImage(rootInfo.id);
    const imageUrl = selected ?? resolveElementImageUrl(model, rootInfo?.id)
        ?? resolveElementImageUrl(model, rootInfo?.definitionId) ?? assets.find(a => !a.folder)?.url;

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
        setFailedImage(null);
        saveImage(rootInfo.id, url);
        setPickerOpen(false);
    }

    function openBooks(book?: { book: Book; systemKey?: string }) {
        setActiveMode('diagram');
        setExplorerTab('views');
        setActiveView({ type: 'welcome' });
        if (book) {
            const params = new URLSearchParams();
            if (book.systemKey) params.set('bookSystem', book.systemKey);
            params.set('layout', 'tiles');
            params.set('book', book.book.id);
            navigate(`/viewpoints?${params.toString()}`);
            return;
        }
        navigate('/viewpoints');
    }

    function explore(nodeId: string) {
        setActiveMode('diagram');
        setActiveView({ type: 'explore', nodeId });
        navigate(`/explore?node=${encodeURIComponent(nodeId)}`);
    }

    function openClinical(query?: { group?: string; workflow?: string }) {
        setActiveMode('diagram');
        setActiveView({ type: 'clinical' });
        const params = new URLSearchParams();
        if (query?.group) params.set('group', query.group);
        if (query?.workflow) params.set('workflow', query.workflow);
        const search = params.toString();
        navigate(search ? `/clinical?${search}` : '/clinical');
    }

    return (
        <>
        <WorkbenchToolbar />
        <main className="el-page" data-testid="explore-landing-page">
            <div className="el-content">
                {rootInfo && (
                    <section className="el-hero">
                        <div className="el-media">
                            {imageUrl && imageUrl !== failedImage
                                ? <img src={imageUrl} alt={rootInfo.name} onError={() => setFailedImage(imageUrl)} />
                                : <SystemArtwork />}
                            <button type="button" className="el-media-change" onClick={() => setPickerOpen(true)}>
                                {imageUrl ? 'Change image' : 'Choose image'}
                            </button>
                        </div>
                        <div className="el-copy">
                            <h1>{rootInfo.name}</h1>
                            <p>{overviewContent(rootInfo.element, rootInfo.summary).summary || rootInfo.summary}</p>
                            <div className="el-actions" role="group" aria-label="Explore">
                                <span className="el-actions-label">Explore</span>
                                <div className="el-actions-row">
                                    {/* Always offered: an empty Clinical page is where clinical use cases are started. */}
                                    <button type="button" className="el-action-btn" onClick={() => openClinical()}>Clinical</button>
                                    <button type="button" className="el-action-btn el-action-btn--primary" onClick={() => explore(rootInfo.id)}>System</button>
                                    <button type="button" className="el-action-btn" onClick={() => openBooks()}>Books</button>
                                </div>
                            </div>
                        </div>
                    </section>
                )}
                {!rootInfo && <h1>{model?.metadata?.modelName ?? 'Home'}</h1>}
                {clinicalPreview && clinicalPreview.items.length > 0 && (
                    <ExploreSection
                        title="Clinical"
                        subtitle={`${clinical!.goals.length} clinical ${clinical!.goals.length === 1 ? 'goal' : 'goals'} · ${clinical!.workflows.length} ${clinical!.workflows.length === 1 ? 'workflow' : 'workflows'}`}
                        actionLabel="Explore clinical"
                        onAction={() => openClinical()}
                    >
                        {clinicalPreview.items.map((item, index) => {
                            const pic = clinicalPictures.get(item.attributes.providedId ?? '')
                                ?? clinicalPictures.get(item.shortId ?? '')
                                ?? resolveElementImageUrl(model, item.id);
                            const subCount = clinicalPreview.isGroup ? clinical!.children(item.id).length : 0;
                            return (
                                <ExploreTile
                                    key={item.id}
                                    index={index}
                                    title={item.name}
                                    meta={subCount > 0 ? `${subCount} ${subCount === 1 ? 'indication' : 'indications'}` : undefined}
                                    image={pic ?? undefined}
                                    fallback={<SystemArtwork compact variant={index + 2} />}
                                    onOpen={() => openClinical(clinicalPreview.isGroup ? { group: item.id } : { workflow: item.id })}
                                />
                            );
                        })}
                    </ExploreSection>
                )}
                {!hasClinical && (
                    <ExploreSection title="Clinical" subtitle="No clinical use cases or workflows yet" actionLabel="Start clinical" onAction={() => openClinical()}>
                        {null}
                    </ExploreSection>
                )}
                {section && section.items.length > 0 && (
                    <ExploreSection
                        title={section.heading}
                        subtitle={`${section.items.length} ${section.items.length === 1 ? 'system' : 'systems'}`}
                        actionLabel={rootInfo ? 'Explore system' : undefined}
                        onAction={rootInfo ? () => explore(rootInfo.id) : undefined}
                    >
                        {section.items.map((item, index) => {
                            const image = loadSavedImage(item.id) ?? loadSavedImage(item.targetId)
                                ?? resolveElementImageUrl(model, item.id) ?? resolveElementImageUrl(model, item.targetId);
                            return (
                                <ExploreTile
                                    key={item.id}
                                    index={index}
                                    title={item.name}
                                    image={image ?? undefined}
                                    fallback={<SystemArtwork compact variant={index} />}
                                    onOpen={() => explore(item.targetId)}
                                />
                            );
                        })}
                    </ExploreSection>
                )}
                {books.length > 0 && (
                    <ExploreSection
                        title="Books"
                        subtitle={`${books.length} architecture ${books.length === 1 ? 'book' : 'books'}`}
                        actionLabel="Explore books"
                        onAction={() => openBooks()}
                    >
                        {books.map((entry, index) => (
                            <ExploreTile
                                key={entry.book.id}
                                index={index}
                                title={entry.book.title}
                                meta={`${entry.systemLabel ? `${entry.systemLabel} · ` : ''}${entry.book.chapters.length} ${entry.book.chapters.length === 1 ? 'chapter' : 'chapters'}`}
                                glyph={GLYPHS.book}
                                onOpen={() => openBooks(entry)}
                            />
                        ))}
                    </ExploreSection>
                )}
                <section>
                    <h2>Modeling</h2>
                    <Rail label="Modeling" per={3}>
                        {modeling.map((tool, index) => (
                            <WideCard key={tool.id} title={tool.label} icon={tool.glyph} tone={toneOf(index)}
                                caption={tool.caption} onOpen={tool.onLaunch} />
                        ))}
                    </Rail>
                </section>
                {children}
            </div>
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
                            {selected && (
                                <button
                                    type="button"
                                    onClick={() => handlePickImage(null)}
                                    style={{ border: '1px solid #FCA5A5', background: '#FEF2F2', color: '#B91C1C', borderRadius: 8, padding: '7px 12px', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}
                                >
                                    Reset image
                                </button>
                            )}
                        </div>

                        <div className="el-asset-grid">
                            {filteredAssets.length > 0 ? (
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
        </main>
        </>
    );
}
