// The frame of a book: a toolbar, numbered contents on the left, one page at a time, and the previous and next page
// below it. The viewpoint books and the pages of a procedure, use case or workflow are read this way.
// See docs/design/ui-guidelines.md.
//
// Views only: what the pages are, and which one is open, is the caller's.

import { useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { Segmented } from './Controls';
import { DisclosureButton } from './DisclosureButton';
import { COLOR } from '../../styles/tokens';
import '../../views/viewpoint-book.css';

export type BookLayout = 'book' | 'tiles';

const colors = { '--ink': COLOR.accentDark, '--sub': COLOR.secondary, '--muted': COLOR.muted,
    '--line': COLOR.borderLight, '--spot': COLOR.accent, '--paper': COLOR.surface } as CSSProperties;

/** `open`: whether a narrow screen shows the contents instead of the page. Without a title there is no toolbar. */
export function BookFrame({ title, back, onBack, actions, layout, onLayout, open, onOpen, children }: {
    title?: string; back: string; onBack: () => void; actions?: ReactNode;
    layout: BookLayout; onLayout: (layout: BookLayout) => void;
    open: boolean; onOpen: (open: boolean) => void; children: ReactNode;
}) {
    const [focus, setFocus] = useState(false);
    const reads = layout === 'book';
    return <div className="book-reader" style={colors} data-open={open} data-focus={focus}>
        {title !== undefined && <header className="book-toolbar">
            <button type="button" className="all-libraries" onClick={onBack}>‹ {back}</button>
            <strong title={title}>{title}</strong>
            {actions}
            {reads && <button type="button" className="book-toggle" aria-expanded={open} onClick={() => onOpen(!open)}>{open ? 'Close' : 'Contents'}</button>}
            {reads && <button type="button" className="book-focus" aria-pressed={focus} title={focus ? 'Show navigation' : 'Focus on reading'}
                aria-label="Focus on reading" onClick={() => setFocus(!focus)}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d={focus ? 'M3 8h5V3m8 0v5h5M3 16h5v5m8 0v-5h5' : 'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6'} />
                </svg>
            </button>}
            <Segmented<BookLayout> label="Book layout" options={[{ value: 'book', label: 'Book' }, { value: 'tiles', label: 'Tiles' }]}
                value={layout} onChange={next => { if (next !== layout) onLayout(next); }} />
        </header>}
        {children}
    </div>;
}

/** The contents beside the page. */
export function BookContents({ search, listRef, children }: { search?: ReactNode; listRef?: RefObject<HTMLElement>; children: ReactNode }) {
    return <aside className="book-index">
        <h2>Contents</h2>
        {search}
        <nav ref={listRef} aria-label="Table of contents">{children}</nav>
    </aside>;
}

export interface BookSection { id: string; number: number; title: string; current: boolean; onOpen: () => void }

/** One chapter of the contents, and its sections while it is unfolded. */
export function BookChapter({ number, title, active, expanded, onToggle, sections }: {
    number: number; title: string; active: boolean; expanded: boolean; onToggle: () => void; sections: BookSection[];
}) {
    return <>
        <DisclosureButton className="book-chapter" data-active={active} expanded={expanded} onClick={onToggle}>
            <span>{number}.</span>{title}
        </DisclosureButton>
        {expanded && <BookSections chapter={number} sections={sections} />}
    </>;
}

export function BookSections({ chapter, sections }: { chapter: number; sections: BookSection[] }) {
    return <>{sections.map(section => <button type="button" className="book-section" key={section.id} aria-current={section.current ? 'page' : undefined}
        onClick={section.onOpen}><span>{chapter}.{section.number}</span>{section.title}</button>)}</>;
}

/** The pages before and after this one. */
export function BookTurn({ previous, next }: { previous?: { title: string; onOpen: () => void }; next?: { title: string; onOpen: () => void } }) {
    return <footer>
        {previous && <button type="button" data-next={false} onClick={previous.onOpen}><small>← Previous section</small>{previous.title}</button>}
        {next && <button type="button" data-next onClick={next.onOpen}><small>Next section →</small>{next.title}</button>}
    </footer>;
}
