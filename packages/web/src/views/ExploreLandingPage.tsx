import { LEVEL_NAMES } from '../view-routes';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useModelStore } from '../store/model-store';
import { WorkbenchToolbar } from '../components/WorkbenchToolbar';
import { Rail } from '../components/ui/Rail';
import { useToolMenu } from '../components/ToolsAppLauncher';
import { GLYPHS, WideCard } from '../components/ui/Cards';
import { ItemColors } from '../components/ui/ItemColors';
import { ExploreSection } from '../components/ui/ExploreSection';
import { TileList, ViewSwitch } from '../components/TileViews';
import { useTileView } from '../lib/tile-view';
import { exploreDirectChildren, exploreGroupedSystems, exploreNodeInfo, exploreRoots } from '../lib/hierarchy-explore';
import { loadSavedImage, resolveElementImageUrl, saveImage, useProjectAssets } from '../lib/explore-images';
import { overviewContent } from '../lib/overview-content';
import { SystemArtwork } from './SystemArtwork';
import { kindLabel, workCatalog } from '../lib/work-levels';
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
    const clinical = useMemo(() => model && workCatalog(model), [model]);
    const hasClinical = !!clinical && (clinical.useCases.length > 0 || clinical.workflows.length > 0);
    const clinicalPreview = useMemo(() => {
        if (!clinical || !hasClinical) return null;
        const headings = clinical.groups.flatMap(group => group.heading ?? []);
        const items = headings.length > 1 ? headings : clinical.groups.flatMap(group => group.cases);
        return { items: items.length ? items : clinical.workflows, isGroup: items.length > 0 };
    }, [clinical, hasClinical]);
    /** The procedures of a use case: its own and those of the use cases that are a kind of it. */
    const proceduresUnder = (id: string, seen = new Set<string>()): string[] => seen.has(id) ? [] : (seen.add(id),
        [...new Set([...clinical!.realizedBy(id).flatMap(item => clinical!.subjects.subjectsOf(item.id).map(subject => subject.id)), ...clinical!.kindsOf(id).flatMap(item => proceduresUnder(item.id, seen))])]);
    const hasProcedures = !!clinical?.subjects.subjects.length;
    const counted = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
    const clinicalPictures = useMemo(() => new Map(assets.filter(a => a.folder === 'clinical')
        .map(a => [a.name.replace(/\.[^.]+$/, ''), a.url])), [assets]);
    const [view, setView] = useTileView('home');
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

    function openSystems() {
        setActiveMode('diagram');
        setActiveView({ type: 'systems' });
        navigate('/systems');
    }

    function openClinical(query?: { subject?: string; group?: string; workflow?: string }) {
        setActiveMode('diagram');
        setActiveView({ type: 'clinical' });
        const params = new URLSearchParams();
        if (query?.subject) params.set('subject', query.subject);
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
                                    {/* Always offered: an empty Clinical Procedures page is where they are started. */}
                                    <button type="button" className="el-action-btn" onClick={() => openClinical()}>{LEVEL_NAMES.clinical}</button>
                                    <button type="button" className="el-action-btn el-action-btn--primary" onClick={openSystems}>System</button>
                                    <button type="button" className="el-action-btn" onClick={() => openBooks()}>Books</button>
                                </div>
                            </div>
                        </div>
                    </section>
                )}
                {!rootInfo && <h1>{model?.metadata?.modelName ?? 'Home'}</h1>}
                {(!!clinicalPreview?.items.length || !!section?.items.length || books.length > 0) && <div className="el-view-bar"><ViewSwitch value={view} onChange={setView} /></div>}
                {clinicalPreview && clinicalPreview.items.length > 0 && (
                    <ExploreSection
                        plain
                        title={LEVEL_NAMES.clinical}
                        subtitle={clinical!.subjects.subjects.length ? counted(clinical!.subjects.subjects.length, 'procedure') : `${counted(clinical!.useCases.length, 'use case')} · ${counted(clinical!.workflows.length, 'workflow')}`}
                        actionLabel={LEVEL_NAMES.clinical}
                        onAction={() => openClinical()}
                    >
                        <ItemColors of="clinical"><TileList view={view} label={LEVEL_NAMES.clinical} per={4.25} columns={[kindLabel(model!, clinicalPreview.items[0].kind), hasProcedures ? 'Procedures' : 'Use cases']} items={clinicalPreview.items.map((item, index) => {
                            const pic = clinicalPictures.get(item.attributes.providedId ?? '')
                                ?? clinicalPictures.get(item.shortId ?? '')
                                ?? resolveElementImageUrl(model, item.id);
                            const subCount = !clinicalPreview.isGroup ? 0 : hasProcedures ? proceduresUnder(item.id).length : clinical!.kindsOf(item.id).length;
                            const below = clinicalPreview.isGroup ? clinical!.members(item.id) : [];
                            return {
                                id: item.id, title: item.name, element: item, image: pic ?? undefined, cells: [subCount],
                                meta: subCount > 0 ? counted(subCount, hasProcedures ? 'procedure' : 'use case') : undefined,
                                fallback: <SystemArtwork compact variant={index + 2} />,
                                onOpen: () => openClinical(clinical!.carriedBy(item.id) ? { subject: clinical!.carriedBy(item.id)!.id } : clinicalPreview.isGroup ? { group: item.id } : { workflow: item.id }),
                                under: () => below.map(child => { const procedure = clinical!.carriedBy(child.id), element = procedure ?? child; return { id: element.id, title: element.name, element, onOpen: () => openClinical(procedure ? { subject: procedure.id } : { group: child.id }) }; }),
                            };
                        })} /></ItemColors>
                    </ExploreSection>
                )}
                {!hasClinical && (
                    <ExploreSection title={LEVEL_NAMES.clinical} subtitle="Not specified" actionLabel={LEVEL_NAMES.clinical} onAction={() => openClinical()}>
                        {null}
                    </ExploreSection>
                )}
                {section && section.items.length > 0 && (
                    <ExploreSection
                        plain
                        title={section.heading}
                        subtitle={`${section.items.length} ${section.items.length === 1 ? 'system' : 'systems'}`}
                        actionLabel={rootInfo ? 'System' : undefined}
                        onAction={rootInfo ? () => explore(rootInfo.id) : undefined}
                    >
                        <ItemColors of="explore-home"><TileList view={view} label={section.heading} per={4.25} columns={['System', 'Description']} items={section.items.map((item, index) => {
                            const image = loadSavedImage(item.id) ?? loadSavedImage(item.targetId)
                                ?? resolveElementImageUrl(model, item.id) ?? resolveElementImageUrl(model, item.targetId);
                            const element = model?.elements[item.targetId] ?? model?.elements[item.id];
                            return { id: item.id, title: item.name, element, image: image ?? undefined, cells: [element?.doc],
                                fallback: <SystemArtwork compact variant={index} />, onOpen: () => explore(item.targetId) };
                        })} /></ItemColors>
                    </ExploreSection>
                )}
                {books.length > 0 && (
                    <ExploreSection
                        plain
                        title="Books"
                        subtitle={`${books.length} architecture ${books.length === 1 ? 'book' : 'books'}`}
                        actionLabel="Books"
                        onAction={() => openBooks()}
                    >
                        <ItemColors of="viewpoints"><TileList view={view} label="Books" per={4.25} glyph={GLYPHS.book} columns={['Book', 'System', 'Chapters']} items={books.map(entry => ({
                            id: entry.book.id, title: entry.book.title, cells: [entry.systemLabel, entry.book.chapters.length], onOpen: () => openBooks(entry),
                            meta: `${entry.systemLabel ? `${entry.systemLabel} · ` : ''}${entry.book.chapters.length} ${entry.book.chapters.length === 1 ? 'chapter' : 'chapters'}`,
                        }))} /></ItemColors>
                    </ExploreSection>
                )}
                <section>
                    <h2>Modeling</h2>
                    <Rail label="Modeling" per={3}>
                        {modeling.map(tool => (
                            <ItemColors key={tool.id} of={tool.id}><WideCard title={tool.label} icon={tool.glyph} tone={0}
                                caption={tool.caption} onOpen={tool.onLaunch} /></ItemColors>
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
