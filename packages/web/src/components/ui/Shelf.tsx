// A shelf: one section of a page in a light bordered lane. Its header is a fold chevron with the title, a short note,
// and, when the section holds a rail (Rail.tsx) that runs past the edge, "Show all" and ‹ › buttons that page through it.
// "Show all" lays the rail out as a grid. The Dashboard page shows each `##` section this way.
// See docs/design/ui-guidelines.md.
//
// A view only: whether it is folded is the caller's, so the caller can keep it.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronIcon } from './ChevronIcon';
import './shelf.css';

export interface RailEdges { start: boolean; end: boolean }

/** What a rail inside a shelf tells it, and reads from it. */
export interface ShelfLink {
    /** The rail's track, once mounted; null when it goes. The first rail of a shelf is the one its buttons page. */
    attach: (track: HTMLDivElement | null) => void;
    /** Whether the rail is scrolled to its start and to its end. */
    report: (edges: RailEdges) => void;
    /** True while the shelf shows everything at once: the rail is a grid. */
    all: boolean;
    /** A short note beside the title, such as how many there are; null takes it away. */
    setNote: (note: string | null) => void;
}

export const ShelfContext = createContext<ShelfLink | null>(null);

/** Put a short note (`9 viewpoints`) beside the title of the shelf this sits in; nothing outside a shelf. */
export function useShelfNote(note: string | null) {
    const setNote = useContext(ShelfContext)?.setNote;
    useEffect(() => {
        setNote?.(note);
        return () => setNote?.(null);
    }, [setNote, note]);
}

export function Shelf({ title, note, open, onToggle, children }: {
    title: string; note?: string; open: boolean; onToggle: () => void; children: ReactNode;
}) {
    const track = useRef<HTMLDivElement | null>(null);
    const [hasRail, setHasRail] = useState(false);
    const [edges, setEdges] = useState<RailEdges>({ start: true, end: true });
    const [all, setAll] = useState(false);
    const [innerNote, setNote] = useState<string | null>(null);
    const shown = note ?? innerNote;
    const attach = useCallback((element: HTMLDivElement | null) => {
        if (element && track.current && track.current !== element) return;
        if (!element && track.current) { track.current = null; setHasRail(false); return; }
        track.current = element;
        setHasRail(!!element);
    }, []);
    const report = useCallback((next: RailEdges) => setEdges(current => current.start === next.start && current.end === next.end ? current : next), []);
    const link = useMemo<ShelfLink>(() => ({ attach, report, all, setNote }), [attach, report, all]);
    const overflows = !edges.start || !edges.end;
    const page = (direction: 1 | -1) => track.current?.scrollBy({ left: direction * track.current.clientWidth * 0.9, behavior: 'smooth' });
    return (
        <section className={open ? 'ui-shelf' : 'ui-shelf ui-shelf--folded'} aria-label={title}>
            <div className="ui-shelf-head">
                <button type="button" className="ui-shelf-fold" aria-expanded={open} onClick={onToggle}>
                    <ChevronIcon expanded={open} />
                    <span className="ui-shelf-title">{title}</span>
                </button>
                {shown && <span className="ui-shelf-note">{shown}</span>}
                <span className="ui-shelf-spacer" />
                {open && hasRail && (overflows || all) && (
                    <button type="button" className="ui-shelf-all" aria-pressed={all} onClick={() => setAll(current => !current)}>
                        {all ? 'Show less' : 'Show all'}
                    </button>
                )}
                {open && hasRail && overflows && !all && (
                    <span className="ui-shelf-pagers">
                        <button type="button" className="ui-shelf-pager" aria-label={`Scroll ${title} back`} disabled={edges.start} onClick={() => page(-1)}>
                            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M10 3.5 5.5 8l4.5 4.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" /></svg>
                        </button>
                        <button type="button" className="ui-shelf-pager" aria-label={`Scroll ${title} on`} disabled={edges.end} onClick={() => page(1)}>
                            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" /></svg>
                        </button>
                    </span>
                )}
            </div>
            <div className="ui-shelf-body" hidden={!open}><ShelfContext.Provider value={link}>{children}</ShelfContext.Provider></div>
        </section>
    );
}
