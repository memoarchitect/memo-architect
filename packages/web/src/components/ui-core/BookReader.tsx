// Something read page by page: numbered contents with a search and a selector on the left, one section at a time with
// its tabs, and the sections before and after it below. It is made of the book's own pieces (`ui/BookFrame.tsx`).
//
// `C` is what a chapter is about and `S` what a section is about; both come back to the caller to draw.

import { useMemo, useState, type ReactNode } from 'react';
import { BookChapter, BookContents, BookFrame, BookTurn, type BookLayout } from '../ui/BookFrame';
import { SearchField, Segmented } from '../ui/Controls';
import './ui-core.css';

export interface ReaderSection<S> { id: string; title: string; data: S }
export interface ReaderChapter<C, S> { id: string; title: string; data: C; sections: readonly ReaderSection<S>[] }
export interface ReaderTab<C, S> { id: string; label: string; render: (section: ReaderSection<S>, chapter: ReaderChapter<C, S>) => ReactNode }

export interface BookReaderProps<C, S> {
    title: string;
    back: string;
    onBack: () => void;
    chapters: readonly ReaderChapter<C, S>[];
    /** The section open, by id; one that is not there gives way to the first. */
    current?: string;
    onOpen: (sectionId: string) => void;
    tabs: readonly ReaderTab<C, S>[];
    tab?: string;
    onTab?: (id: string) => void;
    /** Over the contents: which system, which edition. */
    selector?: ReactNode;
    actions?: ReactNode;
    /** One page at a time, or every section as a tile; the reader keeps the choice itself when this is not given. */
    layout?: BookLayout;
    onLayout?: (layout: BookLayout) => void;
    searchPlaceholder?: string;
    empty?: ReactNode;
}

export function BookReader<C, S>({
    title, back, onBack, chapters, current, onOpen, tabs, tab, onTab, selector, actions, layout, onLayout, searchPlaceholder = 'Search the contents…', empty = 'This book has no pages yet.',
}: BookReaderProps<C, S>) {
    const [search, setSearch] = useState('');
    const [contents, setContents] = useState(false);
    const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
    const [ownTab, setOwnTab] = useState<string>();
    const [ownLayout, setOwnLayout] = useState<BookLayout>('book');
    const shownAs = layout ?? ownLayout;
    const showAs = (next: BookLayout) => { setOwnLayout(next); onLayout?.(next); };

    const pages = useMemo(() => chapters.flatMap(chapter => chapter.sections.map(section => ({ chapter, section }))), [chapters]);
    const at = Math.max(0, pages.findIndex(({ section }) => section.id === current));
    const page = pages[at];
    const open = tabs.find(({ id }) => id === (tab ?? ownTab)) ?? tabs[0];

    const wanted = search.trim().toLowerCase();
    const matches = (text: string) => text.toLowerCase().includes(wanted);
    // Numbers are the book's, not the search's: a section found keeps the number it has.
    const listed = chapters.map((chapter, index) => ({
        chapter, number: index + 1,
        sections: chapter.sections.map((section, order) => ({ section, number: order + 1 })).filter(({ section }) => matches(chapter.title) || matches(section.title)),
    })).filter(({ chapter, sections }) => sections.length > 0 || matches(chapter.title));

    const go = (id: string) => { setContents(false); onOpen(id); };
    const turn = (to: number) => pages[to] && { title: pages[to].section.title, onOpen: () => go(pages[to].section.id) };
    const fold = (id: string) => setFolded(previous => {
        const next = new Set(previous);
        if (!next.delete(id)) next.add(id);
        return next;
    });

    return <BookFrame title={title} back={back} onBack={onBack} actions={actions} layout={shownAs} onLayout={showAs} open={contents} onOpen={setContents}>
        {shownAs === 'tiles' ? <main className="uc-tiles">{chapters.map((chapter, index) => <section key={chapter.id} aria-label={chapter.title}>
            <h2>{index + 1}. {chapter.title}</h2>
            <div>{chapter.sections.map((section, order) => <button key={section.id} type="button" onClick={() => { showAs('book'); go(section.id); }}>
                <span>{index + 1}.{order + 1}</span>{section.title}
            </button>)}</div>
        </section>)}</main> : <div className="book-body">
            <BookContents search={<>{selector}<div className="uc-book-search"><SearchField value={search} onChange={setSearch} placeholder={searchPlaceholder} /></div></>}>
                {listed.map(({ chapter, number, sections }) => <BookChapter key={chapter.id} number={number} title={chapter.title} active={page?.chapter.id === chapter.id}
                    expanded={wanted !== '' || !folded.has(chapter.id)} onToggle={() => fold(chapter.id)}
                    sections={sections.map(({ section, number: order }) => ({ id: section.id, number: order, title: section.title, current: page?.section.id === section.id, onOpen: () => go(section.id) }))} />)}
                {wanted !== '' && listed.length === 0 && <p className="uc-empty" role="status">Nothing matches “{search.trim()}”.</p>}
            </BookContents>
            <main className="book-page"><article className="book-sheet" aria-label={page?.section.title}>
                {page ? <>
                    <div className="book-heading"><h1>{page.section.title}</h1></div>
                    {tabs.length > 1 && open && <Segmented label="Page tabs" value={open.id} onChange={id => { setOwnTab(id); onTab?.(id); }} options={tabs.map(({ id, label }) => ({ value: id, label }))} />}
                    <div className="uc-book-body" key={page.section.id}>{open?.render(page.section, page.chapter)}</div>
                    <BookTurn previous={turn(at - 1)} next={turn(at + 1)} />
                </> : <p className="uc-empty">{empty}</p>}
            </article></main>
        </div>}
    </BookFrame>;
}

export interface Callout {
    id: string;
    label: string;
    detail?: ReactNode;
    /** Where its number stands on the figure, as shares of its width and height. Left out, it is only listed. */
    x?: number;
    y?: number;
    onOpen?: () => void;
}

/** A picture with numbered marks on it, and what each number is beside it. Pointing at either shows the other. */
export function AnnotatedFigure({ label, callouts, children }: { label: string; callouts: readonly Callout[]; children: ReactNode }) {
    const [pointed, setPointed] = useState<string>();
    const point = (id: string) => ({ onMouseEnter: () => setPointed(id), onMouseLeave: () => setPointed(undefined), onFocus: () => setPointed(id), onBlur: () => setPointed(undefined) });
    return <figure className="uc-figure" aria-label={label}>
        <div className="uc-figure-picture">
            {children}
            {callouts.map(({ id, label: name, x, y, onOpen }, index) => x !== undefined && y !== undefined && <button key={id} type="button" className="uc-mark" aria-label={`${index + 1}. ${name}`}
                data-pointed={pointed === id} style={{ left: `${x * 100}%`, top: `${y * 100}%` }} onClick={() => { setPointed(id); onOpen?.(); }} {...point(id)}>{index + 1}</button>)}
        </div>
        {callouts.length > 0 && <ol>{callouts.map(({ id, label: name, detail, onOpen }) => <li key={id} data-pointed={pointed === id} {...point(id)}>
            {onOpen ? <button type="button" className="uc-link" onClick={onOpen}>{name}</button> : <strong>{name}</strong>}
            {detail && <div>{detail}</div>}
        </li>)}</ol>}
    </figure>;
}
