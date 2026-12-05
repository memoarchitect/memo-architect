// A rail: one row of cards that scrolls sideways, snapping card by card, with an arrow at an edge while there is
// more that way. The Dashboard page shows favorites, recents and dashboards this way. See docs/design/ui-guidelines.md.
//
// Inside a shelf (Shelf.tsx) the shelf's header pages it instead of the arrows, and "Show all" turns it into a grid.
//
// A view only: what a card opens is the caller's.

import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ShelfContext } from './Shelf';
import './rail.css';

/** `per`: how many cards a row shows (3.2 shows three and the edge of a fourth); absent, each card keeps its own width. */
export function Rail({ label, per, children }: { label: string; per?: number; children: ReactNode }) {
    const track = useRef<HTMLDivElement>(null);
    const shelf = useContext(ShelfContext);
    const [edges, setEdges] = useState({ start: true, end: true });
    const measure = () => {
        const element = track.current;
        if (!element) return;
        const next = { start: element.scrollLeft <= 2, end: element.scrollLeft + element.clientWidth >= element.scrollWidth - 2 };
        setEdges(next);
        shelf?.report(next);
    };
    useEffect(() => {
        shelf?.attach(track.current);
        return () => shelf?.attach(null);
    }, [shelf?.attach]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => {
        measure();
        if (typeof ResizeObserver === 'undefined' || !track.current) return;
        const observer = new ResizeObserver(measure);
        observer.observe(track.current);
        // Cards come and go (a recent view opened, a dashboard made): measure again when they do.
        const cards = typeof MutationObserver === 'undefined' ? null : new MutationObserver(measure);
        cards?.observe(track.current, { childList: true });
        return () => { observer.disconnect(); cards?.disconnect(); };
    }, [shelf?.all]); // eslint-disable-line react-hooks/exhaustive-deps
    const all = !!shelf?.all;
    const arrows = !shelf;
    const scroll = (direction: 1 | -1) => track.current?.scrollBy({ left: direction * track.current.clientWidth * 0.8, behavior: 'smooth' });
    return (
        <div className={`ui-rail memo-widget${all ? ' ui-rail--all' : ''}${per ? ' ui-rail--per' : ''}`}
            style={per ? { ['--rail-per' as string]: per, ['--rail-min' as string]: `${Math.round(1000 / per)}px` } : undefined} data-at-start={all || edges.start} data-at-end={all || edges.end}>
            <div ref={track} className="ui-rail-track" role="group" aria-label={label} onScroll={measure}>{children}</div>
            {arrows && !edges.start && <button type="button" className="ui-rail-arrow ui-rail-arrow--back" aria-label={`Scroll ${label} back`} onClick={() => scroll(-1)}>
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M10 3.5 5.5 8l4.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>}
            {arrows && !edges.end && <button type="button" className="ui-rail-arrow ui-rail-arrow--on" aria-label={`Scroll ${label} on`} onClick={() => scroll(1)}>
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>}
        </div>
    );
}

/**
 * One card in a rail: a small line above the title (what it is, its id), the title, an optional caption, and an
 * optional control in its corner such as a star.
 */
export function RailCard({ kicker, title, caption, onOpen, corner, faded }: {
    kicker?: ReactNode; title: string; caption?: string; onOpen?: () => void; corner?: ReactNode; faded?: boolean;
}) {
    return (
        <div className={faded ? 'ui-card ui-card--faded' : 'ui-card'}>
            <button type="button" className="ui-card-open" onClick={onOpen} disabled={!onOpen}>
                {kicker && <span className="ui-card-kicker">{kicker}</span>}
                <span className="ui-card-title">{title}</span>
                {caption && <span className="ui-card-caption">{caption}</span>}
            </button>
            {corner && <span className="ui-card-corner">{corner}</span>}
        </div>
    );
}
