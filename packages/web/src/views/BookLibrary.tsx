import { isStaticViewer } from '../config/feature-flags';
import { useState, type ReactNode } from 'react';
import { loadSavedImage, saveImage, useProjectAssets } from '../lib/explore-images';
import { useModelStore } from '../store/model-store';
import { toggleBrowser } from '../store/browser-mode';
import { ProjectImagePicker } from './ProjectImagePicker';
import { ExplorePosterStage, posterImage } from './ExploreVisuals';
import './symmetric-explore.css';
import { Link, useNavigate } from 'react-router-dom';
import { Glyph, GLYPHS } from '../components/ui/Cards';
import { CoverCard } from '../components/ui/CoverCard';
import { SearchField } from '../components/ui/Controls';
import { Shelf } from '../components/ui/Shelf';
import { TileList, ViewSwitch } from '../components/TileViews';
import { useTileView } from '../lib/tile-view';
import { DecompositionTree, type DecompositionNode } from '../components/ui/DecompositionTree';
import { linkedChapters, type BookChapter } from '../lib/viewpoint-book';
import type { Book, Reading, systemLibraries } from '../lib/book-document';

/** The Books pages' views: the tree first shown, then tiles, table and explorer. */
const BOOK_VIEWS = ['tiles', 'table', 'explorer', 'diagram'] as const;
const count = (n: number, word: string) => `${n} ${n === 1 ? word : word + 's'}`;

/** A Books page's tree, fitted to the page; a level the caller lists in its own words. */
function BookTree({ label, meta, branches, onSelect }: { label: string; meta?: string; branches: DecompositionNode[]; onSelect: (id: string) => void }) {
    return <div className="library-tree" data-testid="book-tree"><DecompositionTree fit rootLabel={label} rootMeta={meta} branches={branches} onSelect={onSelect} /></div>;
}

function useLibraryIcons(bookId?: string) {
    const project = useModelStore(s => s.projectRoot);
    const assets = useProjectAssets();
    const [target, setTarget] = useState<string>();
    const icon = (id: string, title: string, path: string) => {
        if (isStaticViewer()) return <span className="library-icon"><Glyph path={path} /></span>;
        const key = JSON.stringify(['books', project, bookId, id]);
        const saved = loadSavedImage(key);
        const image = saved && assets.some(a => a.url === saved) ? saved : null;
        return <button type="button" className="library-icon" aria-label={'Choose icon for ' + title}
            title="Choose icon from project assets" onClick={() => setTarget(key)}>
            {image ? <img src={image} alt="" /> : <Glyph path={path} />}
            <span aria-hidden="true"><Glyph path="M4 16 17 3l4 4-13 13-5 1zM14 6l4 4" size={12} /></span>
        </button>;
    };
    const picker = target && <ProjectImagePicker assets={assets} title="Choose icon from project assets"
        onClose={() => setTarget(undefined)} onSelect={url => {
            saveImage(target, url);
            setTarget(undefined);
        }} />;
    return { icon, picker };
}

/** What a book is and what to do with one, under the title of the pages that list them. */
function BooksLead({ children }: { children: ReactNode }) {
    return <p className="library-lead">A book describes the architecture of one system. Its chapters are viewpoints: each frames the concerns of
        its stakeholders. Its sections are the views that conform to the viewpoint, drawn from the model. {children}</p>;
}

function BookShelf({ title, children }: { title: string; children: ReactNode }) {
    const [open, setOpen] = useState(true);
    return <Shelf title={title} open={open} onToggle={() => setOpen(!open)}>
        {children}
    </Shelf>;
}

export function BookLibrary({ scope, books, chapters, onOpen, onNew }: {
    scope: ReactNode; books: Book[]; chapters: BookChapter[];
    onOpen: (bookId: string) => void; onNew: () => void;
}) {
    const [search, setSearch] = useState('');
    const query = search.trim().toLowerCase();
    const [view, setView] = useTileView('books', BOOK_VIEWS, 'diagram');
    const { icon, picker } = useLibraryIcons();
    const matches = books.map((book, index) => ({ book, index })).filter(({ book }) => book.title.toLowerCase().includes(query));
    return <div className="book-library">
        {picker}
        <div className="library-inner">
            <header className="library-head">
                <div><h1>Books</h1><div className="library-scope">{scope}</div></div>
                <div className="library-actions">
                    <ViewSwitch views={BOOK_VIEWS} value={view} onChange={setView} />
                    <SearchField value={search} onChange={setSearch} placeholder="Search books" />
                    <button
                        type="button"
                        className="library-new"
                        title="Toggle View Explorer"
                        aria-label="Toggle View Explorer"
                        onClick={() => {
                            useModelStore.getState().setExplorerTab('views');
                            toggleBrowser('books');
                        }}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                    >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <rect x="3" y="3" width="18" height="18" rx="2" />
                            <path d="M9 3v18M3 9h6M3 15h6" />
                        </svg>
                        View Explorer
                    </button>
                    {!isStaticViewer() && <button className="library-new" disabled={!chapters.length} onClick={onNew}>+ New book</button>}
                </div>
            </header>
            <BooksLead>Select a book to read it{isStaticViewer() ? '.' : ', or select New book to choose the viewpoints and views of another.'}</BooksLead>
            {!books.length ? <p>No books linked to this selection.</p> : view === 'diagram' ? (matches.length > 0
                ? <BookTree label="Books" meta={count(matches.length, 'book')} onSelect={id => onOpen(id.split('\u0000')[0])}
                    branches={matches.map(({ book: b }) => {
                        const members = linkedChapters(b, chapters);
                        return { id: b.id, label: b.title, meta: [count(members.length, 'viewpoint')],
                            children: members.map(chapter => ({ id: `${b.id}\u0000${chapter.id}`, label: chapter.title, meta: [count(chapter.sections.length, 'view')] })) };
                    })} />
                : <p role="status">No books match your search.</p>) : <>
                {matches.length > 0 && <TileList view={view} label="Books" per="own" glyph={GLYPHS.book} columns={['Book', 'Chapters', 'Views']} items={matches.map(({ book: b, index }) => {
                        const members = linkedChapters(b, chapters);
                        const count = new Set(members.flatMap(c => c.sections.map(d => d.id))).size;
                        return { id: b.id, title: b.title, cells: [members.length, count], onOpen: () => onOpen(b.id), tile: (
                            <CoverCard
                                key={b.id}
                                title={b.title}
                                meta={`${members.length} ${members.length === 1 ? 'chapter' : 'chapters'} · ${count} ${count === 1 ? 'view' : 'views'}`}
                                variant={index}
                                iconSlot={icon(b.id, b.title, GLYPHS.book)}
                                onOpen={() => onOpen(b.id)}
                            />
                        ), under: () => members.map(chapter => ({ id: chapter.id, title: chapter.title, glyph: GLYPHS.viewpoint, onOpen: () => onOpen(b.id) })) };
                    })} />}
                {!matches.length && <p role="status">No books match your search.</p>}
            </>}
        </div>
    </div>;
}

export function BookTiles({ bookId, chapters, onOpen }: {
    bookId: string; chapters: Reading[];
    onOpen: (chapter: Reading) => void;
}) {
    const [search, setSearch] = useState('');
    const query = search.trim().toLowerCase();
    const [view, setView] = useTileView('book', BOOK_VIEWS, 'diagram');
    const { icon, picker } = useLibraryIcons(bookId);
    const shown = chapters.filter(c => [c.title, c.group, ...c.sections.map(d => d.name)].join(' ').toLowerCase().includes(query));
    const groups = [...new Set(shown.map(c => c.group))];
    return <div className="book-library">
        {picker}
        <div className="library-inner">
            <header className="library-head">
                <h1>Viewpoints</h1>
                <div className="library-actions">
                    <ViewSwitch views={BOOK_VIEWS} value={view} onChange={setView} />
                    <SearchField value={search} onChange={setSearch} label="Search viewpoints and views" placeholder="Search this book" />
                    <button
                        type="button"
                        className="library-new"
                        title="Toggle View Explorer"
                        aria-label="Toggle View Explorer"
                        onClick={() => {
                            useModelStore.getState().setExplorerTab('views');
                            toggleBrowser('books');
                        }}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                    >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <rect x="3" y="3" width="18" height="18" rx="2" />
                            <path d="M9 3v18M3 9h6M3 15h6" />
                        </svg>
                        View Explorer
                    </button>
                </div>
            </header>
            {view === 'diagram' && groups.length > 0 && <BookTree label="Viewpoints" meta={count(shown.length, 'viewpoint')}
                onSelect={id => { const chapter = shown.find(c => c.id === id); if (chapter) onOpen(chapter); }}
                branches={groups.map(group => ({ id: `group\u0000${group ?? ''}`, label: group ?? 'Other',
                    children: shown.filter(c => c.group === group).map(c => ({ id: c.id, label: c.title, meta: [count(c.sections.length, 'view')] })) }))} />}
            {view !== 'diagram' && groups.map(group => <BookShelf key={group} title={group ?? 'Other'}>
                <TileList view={view} label={group ?? 'Other'} per="own" glyph={GLYPHS.viewpoint} columns={['Viewpoint', 'Views']} items={shown.filter(c => c.group === group).map(c => ({
                    id: c.id, title: c.title, cells: [c.sections.length], onOpen: () => onOpen(c),
                    under: () => c.sections.map(section => ({ id: section.id, title: section.name, onOpen: () => onOpen(c) })),
                    tile: <div key={c.id} className="library-card"><button className="library-chapter" onClick={() => onOpen(c)}>
                        <strong>{c.title}</strong>
                        <span>{c.sections.length} {c.sections.length === 1 ? 'view' : 'views'}</span>
                    </button>{icon(c.id, c.title, GLYPHS.viewpoint)}</div>,
                }))} />
            </BookShelf>)}
            {!groups.length && <p role="status">No viewpoints match your search.</p>}
        </div>
    </div>;
}

export function SystemLibraries({ libraries }: { libraries: ReturnType<typeof systemLibraries> }) {
    const [search, setSearch] = useState('');
    const [view, setView] = useTileView('books', BOOK_VIEWS, 'diagram');
    const navigate = useNavigate();
    const query = search.toLowerCase().trim();
    const results = libraries.flatMap(owner => {
        const match = [owner.label, owner.category, owner.shelf].join(' ').toLowerCase().includes(query) || owner.search.includes(query);
        const linked = match ? owner.linked : owner.linked.filter(b => b.title.toLowerCase().includes(query));
        if (!match && !linked.length) return [];
        const group = owner.scope === 'sos' ? 0 : owner.scope === 'system' ? 1 : 2;
        const title = group === 0 ? 'System of systems' : group === 1 ? owner.shelf ?? 'Systems' : 'Shared views';
        return [{ ...owner, linked, group, title, match }];
    }).sort((a, b) => a.group - b.group || a.order - b.order);
    const shelves = new Map<string, typeof results>();
    for (const row of results) {
        const key = row.group + '/' + row.title;
        const shelf = shelves.get(key);
        if (shelf) shelf.push(row);
        else shelves.set(key, [row]);
    }
    return <div className="book-library">
        <div className="library-inner library-directory">
            <header className="library-head">
                <h1>Books</h1>
                <div className="library-actions">
                    <ViewSwitch views={BOOK_VIEWS} value={view} onChange={setView} />
                    <SearchField value={search} onChange={setSearch} placeholder="Search systems and books" />
                    <button
                        type="button"
                        className="library-new"
                        title="Toggle View Explorer"
                        aria-label="Toggle View Explorer"
                        onClick={() => {
                            useModelStore.getState().setExplorerTab('views');
                            toggleBrowser('books');
                        }}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                    >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <rect x="3" y="3" width="18" height="18" rx="2" />
                            <path d="M9 3v18M3 9h6M3 15h6" />
                        </svg>
                        View Explorer
                    </button>
                </div>
            </header>
            <BooksLead>Select a book to read it, or a system to see its books{isStaticViewer() ? '.' : ' and create one.'}</BooksLead>
            {view === 'diagram' && results.length > 0 && <BookTree label="Books" meta={count(results.length, 'system')}
                onSelect={id => {
                    const [ownerKey, bookId] = id.split('\u0000');
                    const path = '/viewpoints?' + new URLSearchParams({ bookSystem: ownerKey, library: 'system' });
                    navigate(bookId ? path + '&layout=tiles&book=' + encodeURIComponent(bookId) : path);
                }}
                branches={results.map(owner => ({ id: owner.key, label: owner.label, meta: [owner.title, count(owner.linked.length, 'book')],
                    children: owner.linked.map(book => ({ id: `${owner.key}\u0000${book.id}`, label: book.title })) }))} />}
            {view !== 'diagram' && Array.from(shelves, ([key, rows]) => {
                const { title, group } = rows[0];
                return <section key={key} aria-label={title}>
                    <div className="se-shelf-head">
                        <h2 className="se-shelf-title">{title}</h2>
                        <span className="se-shelf-count">{rows.length}</span>
                    </div>
                    <TileList view={view} label={title} per="own" glyph={GLYPHS.book} columns={['System', 'Books']} items={rows.map(owner => {
                            const path = '/viewpoints?' + new URLSearchParams({ bookSystem: owner.key, library: 'system' });
                            const links = owner.match
                                ? [{ id: '', title: 'All books' }, ...owner.linked] : owner.linked;
                            const bookPath = (id: string) => path + '&layout=tiles&book=' + encodeURIComponent(id);
                            return { id: owner.key, title: owner.label, onOpen: () => navigate(path), cells: [owner.linked.map(book => book.title).join(', ')],
                                under: () => owner.linked.map(book => ({ id: book.id, title: book.title, glyph: GLYPHS.book, onOpen: () => navigate(bookPath(book.id)) })), tile: <article key={owner.key} className="se-poster owner-card" aria-label={owner.label}>
                                <Link className="owner-name" to={path} title={owner.label}>
                                    <ExplorePosterStage image={posterImage(owner.id, owner.targetId)} name={owner.label}
                                        tier={owner.scope === 'sos' ? 'sos' : 'system'} />
                                    <div className="se-poster-meta">
                                        <div className="se-poster-eyebrow">{owner.category || (group === 1 ? 'Internal system' : title)}</div>
                                        <div className="se-poster-title">{owner.label}</div>
                                        {owner.description && <p className="se-poster-desc">{owner.description}</p>}
                                    </div>
                                </Link>
                                <div className="owner-links">
                                    {links.slice(0, 2).map(book => <Link key={book.id} className="se-poster-tag" title={book.title}
                                        to={book.id ? bookPath(book.id) : path}>
                                        <Glyph path={GLYPHS.book} size={14} /><span>{book.title}</span>
                                    </Link>)}
                                    {links.length > 2 ? <Link to={path} aria-label={'All books for ' + owner.label}>+{links.length - 2}</Link>
                                        : links.length === 1 && <span>{owner.linked.length} {owner.linked.length === 1 ? 'book' : 'books'}</span>}
                                </div>
                            </article> };
                        })} />
                </section>;
            })}
            {!results.length && <p role="status">No systems or books match your search.</p>}
        </div>
    </div>;
}
