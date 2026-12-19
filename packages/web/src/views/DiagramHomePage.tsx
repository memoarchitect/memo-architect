import { isStaticViewer } from '../config/feature-flags';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { MemoModelDTO } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { useScopedModel } from '../store/scoped-model';
import { BookEditor } from './BookControls';
import { BookLibrary, BookTiles, SystemLibraries } from './BookLibrary';
import { DisclosureButton } from '../components/ui/DisclosureButton';
import { SearchField, Segmented } from '../components/ui/Controls';
import { DocumentExportButton } from '../components/DocumentExportButton';
import { appendices, appendixTitle, bookAppendix, bookDocument, booksForSystem, systemLibraries, readBook, type ExportPart, type Book } from '../lib/book-document';
import { classifyTier } from '../lib/hierarchy-explore';
import { SystemSelect } from '../components/ui/SystemSelect';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { MemoMarkdownView } from '../components/memo-markdown/MemoMarkdownView';
import { LiveDiagramEmbed } from '../components/memo-markdown/LiveDiagramEmbed';
import { documentThemeCss } from '../dhf/document-theme';
import { renderDashboardHtml } from '../dhf/document-renderer';
import { resolveDashboard, viewpointDashboardId } from '../dashboard/dashboards';
import { bookVolumes, linkedChapters, selectedVolume, volumeArticle, chapterReading, viewpointChapters, viewWriteup } from '../lib/viewpoint-book';
import { viewNaming } from '../constants';
import { diagramUrl } from '../router';
import { COLOR } from '../styles/tokens';
import './viewpoint-book.css';

function Prose({ text, model }: { text: string; model: MemoModelDTO }) {
    const settings = useModelStore(s => s.dhfSettings);
    const html = useMemo(() => renderDashboardHtml(text, model, settings), [text, model, settings]);
    return <MemoMarkdownView className="memo-doc book-prose" html={html} model={model} />;
}

export function DiagramHomePage() {
    const workspace = useModelStore(s => s.workspace);
    const whole = useModelStore(s => s.model);
    const role = useModelStore(s => s.role);
    const roles = useModelStore(s => s.methodology?.roleViews);
    const dashboards = useModelStore(s => s.dashboards);
    const setReturn = useModelStore(s => s.setDiagramReturn);
    const settings = useModelStore(s => s.dhfSettings);
    const theme = useMemo(() => documentThemeCss(settings), [settings]);
    const [editing, setEditing] = useState<Book>();
    const [part, setPart] = useState<ExportPart>('Book');
    const [appendix, setAppendix] = useState<typeof appendices[number]>();
    const [params, setParams] = useSearchParams();
    const [search, setSearch] = useState('');
    const [open, setOpen] = useState(false);
    const [expanded, setExpanded] = useState<string | null>(null);
    const [focus, setFocus] = useState(false);
    const toc = useRef<HTMLElement>(null);
    const templates = useMemo(() => dashboards.map(readBook).filter((g): g is Book => !!g), [dashboards]);
    const catalog = useMemo(() => {
        if (!whole) return { chapters: [], volumes: [] };
        const chapters = viewpointChapters(whole, whole.diagrams ?? [], role, roles);
        return { chapters, volumes: bookVolumes(whole, templates) };
    }, [whole, role, roles, templates]);
    const systems = catalog.volumes;
    const system = selectedVolume(systems, params, workspace);
    const scoped = useScopedModel(system ? system.root ?? null : undefined);
    useEffect(() => {
        setAppendix(undefined);
    }, [system?.key, params.get('subsystem'), params.get('book')]);
    const subsystems = useMemo(() => {
        if (!whole || !scoped || (system && system.scope !== 'system')) return [];
        return Object.values(scoped.elements).flatMap(el => {
            if (!el.kind.toLowerCase().includes('subsystem') || classifyTier(whole, el) !== 'subsystem'
                || el.attributes?.origin?.split('::').pop() === 'external') return [];
            return [{ id: el.id, label: el.attributes?.label || el.name }];
        });
    }, [whole, scoped, system]);
    const subsystem = subsystems.find(s => s.id === params.get('subsystem'));
    const singleSystem = system ? undefined : whole?.workspaceMembership?.workspaces.find(w => w.scope === 'system');
    const systemId = system?.root ?? (system ? system.key : singleSystem?.root);
    const scopeLabel = [system?.label ?? singleSystem?.name, subsystem?.label].filter(Boolean).join(' / ') || 'Model';
    const libraries = useMemo(() => systemLibraries(systems, catalog.chapters, templates, whole), [systems, catalog, templates, whole]);
    const books = useMemo(() => booksForSystem(templates, systemId, subsystem?.id), [templates, systemId, subsystem]);
    const requestedBook = params.get('book');
    const selected = books.find(b => b.id === requestedBook);
    const book: Book = selected ?? { id: '', title: '', systemId, subsystemId: subsystem?.id, chapters: [], sections: {}, glossary: '', references: '' };
    const wrongScope = (params.has('bookSystem') && params.get('bookSystem') !== (system?.key ?? 'ws:' + systemId))
        || (params.has('subsystem') && !subsystem)
        || (requestedBook && requestedBook !== 'all' && !selected);
    const chapters = useMemo(() => {
        if (!whole || !selected) return [];
        return linkedChapters(selected, catalog.chapters).map(c => {
            const owned = new Set(c.sections.map(d => d.id));
            const article = resolveDashboard(dashboards, viewpointDashboardId(c.id))?.content.trim() ?? '';
            return chapterReading(c, volumeArticle(article, whole, owned), id => resolveDashboard(dashboards, id)?.content);
        });
    }, [whole, selected, catalog, dashboards]);
    const model = useMemo(() => whole && ({ ...whole, diagrams: chapters.flatMap(c => c.sections) }), [whole, chapters]);
    const chapter = params.has('chapter') ? chapters.find(c => c.id === params.get('chapter')) : chapters[0];
    const section = params.has('section') ? chapter?.sections.find(d => d.id === params.get('section')) : chapter?.sections[0];
    const article = chapter?.article;
    const reading = !!selected;
    const directory = systems.length > 0 && !reading && !params.has('bookSystem') && !params.has('subsystem') && params.get('library') !== 'system';
    const tiles = reading && params.get('layout') === 'tiles';
    const exportDoc = useMemo(() => reading && !tiles && !wrongScope && chapter && section && model
        ? bookDocument(part, book, chapters, chapter, section.id, model, scopeLabel, dashboards, systemId)
        : undefined, [reading, tiles, wrongScope, chapter, section, model, part, book, chapters, scopeLabel, dashboards, systemId]);
    useEffect(() => setExpanded(null), [chapter?.id, section?.id, book.id]);
    const overview = !!article && params.get('overview') === '1';
    const query = search.trim().toLowerCase();
    useEffect(() => {
        if (!query) toc.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
    }, [chapter, section, overview, query, open, tiles]);
    if (!model) return <p role="status">Loading viewpoints…</p>;
    if (wrongScope) return <div className="library-inner">
        <p role="status">This selection is unavailable for this system.</p>
        <Link to="/viewpoints" className="all-libraries">‹ All systems</Link>
    </div>;

    function changeScope(key: 'subsystem' | 'book' | 'library', value: string) {
        const next = new URLSearchParams(params);
        for (const name of ['book', 'chapter', 'section', 'overview', 'layout']) next.delete(name);
        if (key === 'book') {
            next.set(key, value);
            next.set('layout', 'tiles');
        }
        else if (value) next.set(key, value);
        else if (key !== 'library') next.delete(key);
        if (system) next.set('bookSystem', system.key);
        setParams(next);
        setSearch('');
        setAppendix(undefined);
        setEditing(undefined);
        setOpen(false);
    }
    function address(id: string, view: string) {
        const next = new URLSearchParams(params);
        if (system) next.set('bookSystem', system.key);
        next.delete('layout');
        next.set('chapter', id);
        next.delete('overview');
        next.set('section', view);
        return next;
    }
    function read(id: string, view: string) {
        setAppendix(undefined);
        setParams(address(id, view));
        setOpen(false);
        setSearch('');
    }
    function toggleOverview() {
        if (!chapter || !section) return;
        const next = address(chapter.id, section.id);
        if (!overview) next.set('overview', '1');
        setParams(next);
    }
    const pages = chapters.flatMap(c => c.sections.map(d => ({ c, d })));
    const index = pages.findIndex(p => p.c === chapter && p.d === section);
    const number = chapter ? chapters.indexOf(chapter) + 1 : 0;
    const { shortDesc, longDesc } = viewWriteup(model, section);
    const passage = section && chapter?.passages.get(section.id);
    const chapterNumber = (n: number) => String(n).padStart(2, '0');
    let lastGroup: string | undefined;
    const colors = { '--ink': COLOR.accentDark, '--sub': COLOR.secondary, '--muted': COLOR.muted,
        '--line': COLOR.borderLight, '--spot': COLOR.accent, '--paper': COLOR.surface } as CSSProperties;
    const backToBooks = () => changeScope('library', 'system');
    const layout = <Segmented label="Book layout" options={[{ value: 'book', label: 'Book' }, { value: 'tiles', label: 'Tiles' }]}
        value={tiles ? 'tiles' : 'book'} onChange={value => {
            if (tiles === (value === 'tiles')) return;
            const next = new URLSearchParams(params);
            if (value === 'tiles') next.set('layout', 'tiles');
            else next.delete('layout');
            setOpen(false);
            setParams(next);
        }} />;
    return <div className="book-reader" style={colors} data-open={open} data-focus={focus}>
        <style>{theme}</style>
        {editing && <BookEditor book={editing} chapters={catalog.chapters} templates={templates}
            onClose={() => setEditing(undefined)} onSaved={id => changeScope('book', id)} />}
        {reading && <header className="book-toolbar">
            <button className="all-libraries" onClick={backToBooks}>‹ All books</button>
            <strong title={book.title}>{book.title}</strong>
            {!isStaticViewer() && book.id && <button className="all-libraries" onClick={() => setEditing(book)}>Edit book</button>}
            {!tiles && <button className="book-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close' : 'Contents'}</button>}
            {!tiles && <button className="book-focus" aria-pressed={focus} title={focus ? 'Show navigation' : 'Focus on reading'}
                aria-label="Focus on reading" onClick={() => setFocus(!focus)}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d={focus ? 'M3 8h5V3m8 0v5h5M3 16h5v5m8 0v-5h5' : 'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6'} />
                </svg>
            </button>}
            {layout}
        </header>}
        {directory ? <SystemLibraries libraries={libraries} /> : !reading ? <BookLibrary books={books} chapters={catalog.chapters}
            onOpen={id => changeScope('book', id)}
            onNew={() => setEditing(book)}
            scope={<>
                {system ? <><Link className="all-libraries" to="/viewpoints">‹ All systems</Link><strong>{system.label}</strong></> : scopeLabel}
                {!!subsystems.length && <SystemSelect label="Choose subsystem" searchable value={subsystem?.id ?? ''}
                    leading={[{ label: 'Whole system', value: '' }]}
                    choices={subsystems.map(s => ({ key: s.id, value: s.id, label: s.label, depth: 1, tag: 'Subsystem' }))}
                    onChange={value => changeScope('subsystem', value)} />}
            </>} /> : tiles ? <BookTiles key={book.id} bookId={book.id} chapters={chapters}
                onOpen={c => read(c.id, c.sections[0].id)} /> : <div className="book-body">
        <aside className="book-index">
            <h2>Contents</h2>
            <SearchField value={search} onChange={setSearch} placeholder="Search chapters and views" />
            <nav ref={toc} aria-label="Table of contents">
                {chapters.map((c, i) => {
                    const active = c === chapter;
                    const matches = c.sections.map((d, j) => ({ d, j })).filter(({ d }) => {
                        if (!query || [c.group, c.title].join(' ').toLowerCase().includes(query)) return true;
                        const prose = viewWriteup(model, d);
                        return [d.name, d.shortId, d.id, prose.shortDesc, prose.longDesc, c.passages.get(d.id)].join(' ').toLowerCase().includes(query);
                    });
                    if (!matches.length) return null;
                    const unfolded = !!query || (expanded ?? chapter?.id) === c.id;
                    const first = lastGroup !== c.group;
                    lastGroup = c.group;
                    return <div key={c.id}>
                        {first && <h3>{c.group}</h3>}
                        {query ? <button className="book-chapter" onClick={() => read(c.id, matches[0].d.id)}>
                            <span>{i + 1}.</span>{c.title}
                        </button> : <DisclosureButton className="book-chapter" data-active={active} expanded={unfolded}
                            onClick={() => setExpanded(unfolded ? '' : c.id)}>
                            <span>{i + 1}.</span>{c.title}
                        </DisclosureButton>}
                        {unfolded && matches.map(({ d, j }) =>
                            <button className="book-section" key={d.id} aria-current={active && d === section && !overview && !appendix ? 'page' : undefined}
                                onClick={() => read(c.id, d.id)}><span>{i + 1}.{j + 1}</span>{d.name}</button>)}
                    </div>;
                })}
                {!query && appendices.map(name => bookAppendix(book, dashboards, name) &&
                    <button key={name} className="book-appendix" aria-current={appendix === name ? 'page' : undefined}
                        onClick={() => { setAppendix(name); setOpen(false); }}>{appendixTitle[name]}</button>)}
                {query && <p className="book-empty">No matching views</p>}
            </nav>
        </aside>
        {appendix ? <article className="book-page"><div className="book-sheet">
            <button onClick={() => setAppendix(undefined)}>← Back to {book.title}</button>
            <h1>{appendixTitle[appendix]}</h1>
            <Prose model={model} text={bookAppendix(book, dashboards, appendix)} />
        </div></article> : chapter && section ? <article key={JSON.stringify([system?.key, chapter.id, section.id, overview])} className="book-page">
            <div className="book-sheet">
                <header>
                    <div><small>{chapter.group} · Chapter {chapterNumber(number)}</small><h2>{chapter.title}</h2></div>
                    <div className="book-export">
                        {exportDoc && <DocumentExportButton settings={settings} model={model} doc={exportDoc}
                            options={<Segmented<ExportPart> label="Export scope" value={part} onChange={setPart}
                                options={[{ value: 'Book', label: 'Whole book' }, { value: 'Viewpoint', label: 'Chapter' }, { value: 'View', label: 'View' }]} />} />}
                    </div>
                    {article && <button onClick={toggleOverview}>{overview ? 'Read sections' : 'Chapter overview'}</button>}
                    {chapter.featureId && <Link to={'/features/' + encodeURIComponent(chapter.featureId)}>Feature details</Link>}
                </header>
                {overview && article ? <Prose model={model} text={article.replace(/^# (.+)$/m, (line, title) => title.trim() === chapter.title ? '' : line)} /> : <>
                    {chapter.intro && section === chapter.sections[0] && <div className="book-intro">{chapter.intro}</div>}
                    <div className="book-heading" id="book-section">
                        <h1><span>{number}.{chapter.sections.indexOf(section) + 1}</span> {section.name}</h1>
                        <Link className="book-edit" to={diagramUrl(section.diagramType, section.shortId ?? section.id)}
                            onClick={() => setReturn({ diagramId: section.id, label: 'Books', path: '/viewpoints?' + address(chapter.id, section.id) })}>
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                                <path d="m4 16 13-13 4 4-13 13-5 1zM14 6l4 4"/></svg>{isStaticViewer() ? 'Open view' : 'Edit view'}
                        </Link>
                    </div>
                    <div className="book-meta">{[section.shortId, viewNaming(section)?.fullName ?? section.diagramType].filter(Boolean).join(' · ')}</div>
                    {shortDesc && <Prose text={shortDesc} model={model} />}
                    {longDesc && <Prose text={longDesc} model={model} />}
                    {!longDesc && passage && passage !== shortDesc && <Prose text={passage} model={model} />}
                    <div id="book-figure"><ErrorBoundary label="This diagram" resetKey={section.id}>
                        <LiveDiagramEmbed diagramRef={section.id} model={model} options={{ height: '440', caption: 'false' }} showOpenButton={false} />
                    </ErrorBoundary></div>
                    <footer>{[-1, 1].map(delta => {
                        const page = pages[index + delta];
                        return page && <button data-next={delta > 0} key={delta} onClick={() => read(page.c.id, page.d.id)}>
                            <small>{delta < 0 ? '← Previous section' : 'Next section →'}</small>{page.d.name}
                        </button>;
                    })}</footer>
                </>}
            </div>
        </article> : <p role="status">No linked views in this selection.</p>}
        {chapter && section && !appendix && !overview && <nav className="book-outline" aria-label="On this page">
            <h3>On this page</h3>
            <button onClick={() => document.getElementById('book-section')?.closest('article')?.scrollTo({ top: 0 })}>{section.name}</button>
            <button onClick={() => document.getElementById('book-figure')?.scrollIntoView({ block: 'start' })}>
                {viewNaming(section)?.fullName ?? 'Diagram'}
            </button>
        </nav>}
        </div>}
    </div>;
}
