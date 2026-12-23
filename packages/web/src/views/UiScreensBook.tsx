// ─── UI Screens reader ───────────────────────────────────────────────────────
//
// The screens read the way the viewpoint book reads, and with its parts: contents on the left (the software heading
// its screens, a screen as a chapter, its regions as sections), the page in the middle, previous and next at the
// foot. A page shows its picture — the whole capture for a screen, the region cropped out of it for a region — with
// the regions below it numbered on the picture, and the summary and description the model holds.
//
// Nothing is written here. "Edit screen" hands over to the screen editor at the same place.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { MemoElement, MemoModelDTO } from '@engine/browser';
import { isStaticViewer } from '../config/feature-flags';
import { useModelStore, getRelationshipsForElement } from '../store/model-store';
import { ElementRelationships } from '../components/element-profile/ElementRelationships';
import { DisclosureButton } from '../components/ui/DisclosureButton';
import { SearchField } from '../components/ui/Controls';
import { MemoMarkdownView } from '../components/memo-markdown/MemoMarkdownView';
import { renderDashboardHtml } from '../dhf/document-renderer';
import { documentThemeCss } from '../dhf/document-theme';
import { COLOR } from '../styles/tokens';
import { citedId, figureCallouts, screenPages, type FigureCallout, type ScreenChapter, type ScreenFigure, type ScreenSection } from '../lib/ui-screen-book';
import './viewpoint-book.css';

export interface ScreenBookGroup {
    key: string;
    heading: string;
    chapters: ScreenChapter[];
}

/** The form a reader recognises ("Panel", "Button"), from `UIElementFormKind::panel`. */
const formLabel = (element: MemoElement) => {
    const raw = (element.attributes?.['formKind'] ?? '').split('::').pop() ?? '';
    return raw ? raw.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase()) : 'UI element';
};

const titleOf = (element: MemoElement) => element.attributes?.['label']?.trim() || element.name;

function Prose({ text, model }: { text: string; model: MemoModelDTO }) {
    const settings = useModelStore(s => s.dhfSettings);
    const html = useMemo(() => renderDashboardHtml(text, model, settings), [text, model, settings]);
    return <MemoMarkdownView className="memo-doc book-prose" html={html} model={model} />;
}

/**
 * One capture, cropped to the figure's frame, with numbered callouts. The crop is the whole image scaled so the frame
 * fills the box and shifted so the frame's corner is the box's corner; the box takes the frame's shape in pixels,
 * from the capture's recorded size or, when it records none, the image's own.
 */
export function ScreenFigureView({ figure, callouts = [], label, onCallout, maxHeight = 460 }: {
    figure: ScreenFigure; callouts?: FigureCallout[]; label: string;
    onCallout?: (id: string) => void; maxHeight?: number;
}) {
    const [natural, setNatural] = useState<{ width: number; height: number }>();
    const width = figure.pixelWidth ?? natural?.width;
    const height = figure.pixelHeight ?? natural?.height;
    const { frame } = figure;
    const aspect = width && height ? (frame.width * width) / (frame.height * height) : undefined;
    const box: CSSProperties = {
        position: 'relative', overflow: 'hidden', borderRadius: 8, border: `1px solid ${COLOR.border}`, background: COLOR.surfaceAlt,
        width: aspect ? `min(100%, ${Math.round(maxHeight * aspect)}px)` : '100%',
        aspectRatio: aspect ? String(aspect) : '16 / 10',
    };
    return <figure style={{ margin: '0 0 24px' }}>
        <div style={box} role="img" aria-label={label}>
            <img src={figure.imageUri} alt="" draggable={false}
                onLoad={event => setNatural({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
                style={{
                    position: 'absolute', maxWidth: 'none', userSelect: 'none',
                    width: `${100 / frame.width}%`, height: `${100 / frame.height}%`,
                    left: `${(-frame.x / frame.width) * 100}%`, top: `${(-frame.y / frame.height) * 100}%`,
                }} />
            {callouts.map(callout => {
                const color = callout.color ?? '#0F766E';
                return <button key={callout.id} type="button" title={`Region ${callout.label}`} aria-label={`Go to region ${callout.label}`}
                    onClick={() => onCallout?.(callout.id)}
                    style={{
                        position: 'absolute', padding: 0, cursor: onCallout ? 'pointer' : 'default',
                        left: `${callout.rect.x * 100}%`, top: `${callout.rect.y * 100}%`,
                        width: `${callout.rect.width * 100}%`, height: `${callout.rect.height * 100}%`,
                        border: `2px solid ${color}`, borderRadius: 4, background: 'transparent',
                    }}>
                    <span style={{
                        position: 'absolute', left: -2, top: -2, minWidth: 20, height: 20, padding: '0 5px', borderRadius: '4px 0 6px 0',
                        background: color, color: '#FFFFFF', fontSize: 11, fontWeight: 700, lineHeight: '20px', textAlign: 'center',
                    }}>{callout.label}</span>
                </button>;
            })}
        </div>
    </figure>;
}

export function UiScreensBook({ model, groups, chapterId, sectionId, onRead, onEdit }: {
    model: MemoModelDTO;
    groups: ScreenBookGroup[];
    /** The screen being read, by element id; the first screen when absent. */
    chapterId?: string;
    /** The region being read, by element id; the screen's own page when absent. */
    sectionId?: string;
    onRead: (screenId: string, regionId?: string) => void;
    onEdit: (chapter: ScreenChapter, section?: ScreenSection) => void;
}) {
    const settings = useModelStore(s => s.dhfSettings);
    const theme = useMemo(() => documentThemeCss(settings), [settings]);
    const [search, setSearch] = useState('');
    const [expanded, setExpanded] = useState<string | null>(null);
    const [open, setOpen] = useState(false);
    const toc = useRef<HTMLElement>(null);
    const chapters = useMemo(() => groups.flatMap(group => group.chapters), [groups]);
    const chapter = chapters.find(c => c.screen.id === chapterId) ?? chapters[0];
    const section = chapter?.sections.find(s => s.element.id === sectionId);
    const query = search.trim().toLowerCase();
    useEffect(() => setExpanded(null), [chapter?.screen.id]);
    useEffect(() => {
        if (!query) toc.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
    }, [chapter, section, query]);

    const colors = { '--ink': COLOR.accentDark, '--sub': COLOR.secondary, '--muted': COLOR.muted,
        '--line': COLOR.borderLight, '--spot': COLOR.accent, '--paper': COLOR.surface } as CSSProperties;
    if (!chapter) return <div className="book-reader" style={colors}><div className="library-inner">
        <p role="status">No UI screens yet. Add a screen in Edit to begin.</p>
    </div></div>;

    const read = (screenId: string, regionId?: string) => { onRead(screenId, regionId); setOpen(false); setSearch(''); };
    const pages = screenPages(chapters);
    const index = pages.findIndex(page => page.chapter === chapter && page.section === section);
    const element = section?.element ?? chapter.screen;
    const relationships = useMemo(() => {
        const all = getRelationshipsForElement(model, element.id);
        return {
            outgoing: all.filter(r => r.sourceId === element.id),
            incoming: all.filter(r => r.targetId === element.id),
        };
    }, [model, element.id]);
    const summary = element.attributes?.['shortDescription']?.trim() ?? '';
    const description = element.doc?.trim() ?? '';
    const labelText = element.attributes?.['labelText']?.trim();
    const figure = section ? section.figure : chapter.figure;
    const childIds = section ? section.childIds : chapter.childIds;
    const callouts = figureCallouts(figure, childIds, chapter.sections);
    const children = childIds.flatMap(id => chapter.sections.find(s => s.element.id === id) ?? []);
    const heading = section ? section.number : String(chapter.number);
    const matches = (s: ScreenSection) => !query || [titleOf(s.element), s.number, citedId(s.element),
        s.element.attributes?.['shortDescription'], s.element.doc].join(' ').toLowerCase().includes(query);

    return <div className="book-reader" style={colors} data-open={open}>
        <style>{theme}{'.ui-screens-toolbar{display:none}@media (max-width:760px){.book-reader .ui-screens-toolbar{display:flex}}'}</style>
        <header className="book-toolbar ui-screens-toolbar" style={{ alignItems: 'center', gap: 12, padding: '10px 20px', borderBottom: `1px solid ${COLOR.borderLight}` }}>
            <strong style={{ flex: 1 }}>UI Screens</strong>
            <button className="book-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close' : 'Contents'}</button>
        </header>
        <div className="book-body">
            <aside className="book-index">
                <h2>Screens</h2>
                <SearchField value={search} onChange={setSearch} placeholder="Search screens and regions" />
                <nav ref={toc} aria-label="Screens and regions">
                    {groups.map(group => {
                        const shown = group.chapters.filter(c => !query
                            || [titleOf(c.screen), citedId(c.screen), c.screen.attributes?.['shortDescription']].join(' ').toLowerCase().includes(query)
                            || c.sections.some(matches));
                        if (!shown.length) return null;
                        return <div key={group.key}>
                            <h3>{group.heading}</h3>
                            {shown.map(c => {
                                const active = c === chapter;
                                const unfolded = !!query || (expanded ?? chapter.screen.id) === c.screen.id;
                                return <div key={c.screen.id}>
                                    <DisclosureButton className="book-chapter" data-active={active} expanded={unfolded}
                                        aria-current={active && !section ? 'page' : undefined}
                                        onClick={() => { if (!active || section) read(c.screen.id); setExpanded(unfolded && active && !section ? '' : c.screen.id); }}>
                                        <span>{c.number}.</span>{titleOf(c.screen)}
                                    </DisclosureButton>
                                    {unfolded && c.sections.filter(matches).map(s =>
                                        <button key={s.element.id} className="book-section" style={{ paddingLeft: 24 + (s.depth - 1) * 14 }}
                                            aria-current={active && s === section ? 'page' : undefined}
                                            onClick={() => read(c.screen.id, s.element.id)}>
                                            <span>{s.number}</span>{titleOf(s.element)}
                                        </button>)}
                                </div>;
                            })}
                        </div>;
                    })}
                    {query && <p className="book-empty">No matching screens or regions</p>}
                </nav>
            </aside>
            <article key={element.id} className="book-page">
                <div className="book-sheet">
                    <header>
                        <div><small>{groups.find(g => g.chapters.includes(chapter))?.heading} · Screen {String(chapter.number).padStart(2, '0')}</small>
                            <h2>{titleOf(chapter.screen)}</h2></div>
                    </header>
                    <div className="book-heading">
                        <h1><span>{heading}</span> {titleOf(element)}</h1>
                        {!isStaticViewer() && <button className="book-edit" style={{ border: 0, cursor: 'pointer' }}
                            onClick={() => onEdit(chapter, section)}>
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                                <path d="m4 16 13-13 4 4-13 13-5 1zM14 6l4 4"/></svg>Edit screen
                        </button>}
                    </div>
                    <div className="book-meta">{[citedId(element), formLabel(element), labelText && `Label “${labelText}”`].filter(Boolean).join(' · ')}</div>
                    {summary && <Prose text={summary} model={model} />}
                    {description && description.replace(/\s+/g, ' ') !== summary.replace(/\s+/g, ' ') && <Prose text={description} model={model} />}
                    {!summary && !description && <p className="book-intro" style={{ fontStyle: 'italic' }}>
                        No description yet.{!isStaticViewer() && ' Add one with Edit screen.'}</p>}
                    {section?.visibilityNote && <p role="note" style={{ fontSize: 13, color: COLOR.warning, margin: '0 0 14px' }}>{section.visibilityNote}</p>}
                    {figure
                        ? <ScreenFigureView figure={figure} callouts={callouts} label={`${heading} ${titleOf(element)}`}
                            onCallout={id => read(chapter.screen.id, id)} />
                        : <p className="book-meta">{section && !section.rect && chapter.figure
                            ? 'This region has no bounds yet, so it cannot be cut out of the capture. Draw it in Edit screen.'
                            : 'No screen capture is attached to this screen.'}</p>}
                    {children.length > 0 && <section>
                        <h3 style={{ fontSize: 15, fontWeight: 650, margin: '8px 0 10px' }}>{section ? 'Parts of this region' : 'Regions of this screen'}</h3>
                        <ol style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 10 }}>
                            {children.map(child => <li key={child.element.id} style={{ display: 'flex', gap: 12 }}>
                                <span style={{ color: 'var(--teal)', fontVariantNumeric: 'tabular-nums', minWidth: 44 }}>{child.number}</span>
                                <div>
                                    <button style={{ background: 'none', border: 0, padding: 0, font: 'inherit', fontWeight: 600, color: 'var(--ink)', cursor: 'pointer', textAlign: 'left' }}
                                        onClick={() => read(chapter.screen.id, child.element.id)}>{titleOf(child.element)}</button>
                                    <div style={{ color: 'var(--sub)', fontSize: 13, lineHeight: 1.5 }}>
                                        {child.element.attributes?.['shortDescription']?.trim() || <em style={{ color: 'var(--muted)' }}>No description yet.</em>}
                                    </div>
                                </div>
                            </li>)}
                        </ol>
                    </section>}
                    <section aria-label="Traceability and relations" style={{ marginTop: 24 }}>
                        <ElementRelationships
                            element={element}
                            outgoing={relationships.outgoing}
                            incoming={relationships.incoming}
                            density="page"
                        />
                    </section>
                    <footer>{[-1, 1].map(delta => {
                        const page = pages[index + delta];
                        if (!page) return null;
                        const target = page.section?.element ?? page.chapter.screen;
                        return <button data-next={delta > 0} key={delta} onClick={() => read(page.chapter.screen.id, page.section?.element.id)}>
                            <small>{delta < 0 ? '← Previous' : 'Next →'}</small>{page.section?.number ?? page.chapter.number} {titleOf(target)}
                        </button>;
                    })}</footer>
                </div>
            </article>
        </div>
    </div>;
}
