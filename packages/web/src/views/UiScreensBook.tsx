// ─── UI Screens reader ───────────────────────────────────────────────────────
//
// The screens read the way the viewpoint book reads, and with its parts: contents on the left (the software heading
// its screens, a screen as a chapter, its regions as sections), the page in the middle, previous and next at the
// foot. A page shows its picture — the whole capture for a screen, the region cropped out of it for a region — with
// the regions below it numbered on the picture, and the summary and description the model holds.
//
// Nothing is written here. "Edit screen" hands over to the screen editor at the same place.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { relationshipsOfType, type MemoElement, type MemoModelDTO } from '@engine/browser';
import { isStaticViewer } from '../config/feature-flags';
import { useModelStore, getRegistries, getRelationshipsForElement } from '../store/model-store';
import { ElementRelationships } from '../components/element-profile/ElementRelationships';
import { DisclosureButton } from '../components/ui/DisclosureButton';
import { SearchField, Segmented } from '../components/ui/Controls';
import { SystemSelect } from '../components/ui/SystemSelect';
import { MemoMarkdownView } from '../components/memo-markdown/MemoMarkdownView';
import { renderDashboardHtml } from '../dhf/document-renderer';
import { documentThemeCss } from '../dhf/document-theme';
import { elementColor } from '../lib/element-colors';
import { ontologyKindOf } from '../lib/element-presentation';
import { ontologyLabel } from '../lib/ontology-labels';
import { elementUrl } from '../router';
import { COLOR, FONT } from '../styles/tokens';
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

interface UiScreensBookProps {
    model: MemoModelDTO;
    groups: ScreenBookGroup[];
    /** The screen being read, by element id; the first screen when absent. */
    chapterId?: string;
    /** The region being read, by element id; the screen's own page when absent. */
    sectionId?: string;
    onRead: (screenId: string, regionId?: string) => void;
    onEdit: (chapter: ScreenChapter, section?: ScreenSection) => void;
    onAddScreen?: () => void;
}

const bookColors = { '--ink': COLOR.accentDark, '--sub': COLOR.secondary, '--muted': COLOR.muted,
    '--line': COLOR.borderLight, '--spot': COLOR.accent, '--paper': COLOR.surface } as CSSProperties;

export function UiScreensBook(props: UiScreensBookProps) {
    const groups = useMemo(() => props.groups.filter(group => group.chapters.length > 0), [props.groups]);
    if (groups.length === 0) return <div className="book-reader" style={bookColors}><div className="library-inner">
        <p role="status">No UI screens yet. Add a screen in Edit to begin.</p>
    </div></div>;
    return <ScreenReader {...props} groups={groups} />;
}

/** The reader itself; `groups` has at least one, and each has at least one screen. */
function ScreenReader({ model, groups, chapterId, sectionId, onRead, onEdit, onAddScreen }: UiScreensBookProps) {
    const settings = useModelStore(s => s.dhfSettings);
    const connected = useModelStore(s => s.connected);
    const pinned = useModelStore(s => s.pinned);
    const createRelationship = useModelStore(s => s.createRelationship);
    const theme = useMemo(() => documentThemeCss(settings), [settings]);
    const navigate = useNavigate();
    const [selectedGroupKey, setSelectedGroupKey] = useState<string>('');
    const [search, setSearch] = useState('');
    const [expanded, setExpanded] = useState<string | null>(null);
    const [open, setOpen] = useState(false);
    const [activeTab, setActiveTab] = useState<'description' | 'relations'>('description');
    const [collapsedAggGroups, setCollapsedAggGroups] = useState<Set<string>>(() => new Set());
    const [linkingScreen, setLinkingScreen] = useState(false);
    const [linkBusy, setLinkBusy] = useState(false);
    const [linkStatus, setLinkStatus] = useState<string | null>(null);
    const toc = useRef<HTMLElement>(null);

    const allChapters = useMemo(() => groups.flatMap(group => group.chapters), [groups]);
    const activeGroup = useMemo(() => {
        if (selectedGroupKey) {
            const found = groups.find(g => g.key === selectedGroupKey);
            if (found) return found;
        }
        if (chapterId) {
            const byChapter = groups.find(g => g.chapters.some(c => c.screen.id === chapterId));
            if (byChapter) return byChapter;
        }
        return groups[0];
    }, [groups, selectedGroupKey, chapterId]);

    const chapters = useMemo(() => activeGroup.chapters, [activeGroup]);
    const chapter = chapters.find(c => c.screen.id === chapterId) ?? chapters[0];
    const section = chapter.sections.find(s => s.element.id === sectionId);
    const query = search.trim().toLowerCase();
    useEffect(() => { setExpanded(null); setLinkingScreen(false); setLinkStatus(null); }, [chapter.screen.id, section?.element.id]);
    useEffect(() => {
        if (!query) toc.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
    }, [chapter, section, query]);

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
    const descendantSections = useMemo(() => {
        if (!section) return chapter.sections;
        const byId = new Map(chapter.sections.map(s => [s.element.id, s]));
        const out: ScreenSection[] = [];
        const walk = (ids: readonly string[], seen: Set<string>) => {
            for (const id of ids) {
                if (seen.has(id)) continue;
                seen.add(id);
                const s = byId.get(id);
                if (!s) continue;
                out.push(s);
                walk(s.childIds, seen);
            }
        };
        walk(section.childIds, new Set([section.element.id]));
        return out;
    }, [chapter.sections, section]);

    const aggregatedChildRelations = useMemo(() => {
        if (descendantSections.length === 0) return [];
        const registries = getRegistries(model);
        const scopeIds = new Set([element.id, ...descendantSections.map(s => s.element.id)]);
        const byType = new Map<string, {
            kind: string;
            label: string;
            rows: { key: string; target: MemoElement; relationLabel: string; viaSection: ScreenSection }[];
        }>();
        for (const childSec of descendantSections) {
            const rels = getRelationshipsForElement(model, childSec.element.id);
            for (const rel of rels) {
                const isOut = rel.sourceId === childSec.element.id;
                const otherId = isOut ? rel.targetId : rel.sourceId;
                if (scopeIds.has(otherId)) continue;
                const other = model.elements[otherId];
                if (!other) continue;
                const kind = ontologyKindOf(model, registries, other.kind) || other.kind;
                const label = ontologyLabel(model.registries, kind);
                const dir = isOut ? '→' : '←';
                const relationLabel = `${rel.type.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase())} ${dir}`;
                const entry = byType.get(label) ?? { kind, label, rows: [] };
                const key = `${other.id}|${relationLabel}|${childSec.element.id}`;
                if (!entry.rows.some(r => r.key === key)) {
                    entry.rows.push({ key, target: other, relationLabel, viaSection: childSec });
                }
                byType.set(label, entry);
            }
        }
        return [...byType.values()].sort((a, b) => a.label.localeCompare(b.label));
    }, [model, element.id, descendantSections]);

    const directRelCount = relationships.outgoing.length + relationships.incoming.length;
    const aggRelCount = aggregatedChildRelations.reduce((sum, g) => sum + g.rows.length, 0);
    const totalRelCount = directRelCount + aggRelCount;

    const screenById = useMemo(() => new Map(allChapters.map(c => [c.screen.id, c])), [allChapters]);
    const sectionOwnerById = useMemo(() => {
        const map = new Map<string, { chapter: ScreenChapter; section: ScreenSection }>();
        for (const c of allChapters) {
            for (const s of c.sections) map.set(s.element.id, { chapter: c, section: s });
        }
        return map;
    }, [allChapters]);

    const navigation = useMemo(() => relationshipsOfType(model, 'navigatesTo'), [model]);
    // Outgoing `navigatesTo` links (activating this region/screen opens another screen/window).
    const opensScreens = useMemo(() => {
        const seen = new Set<string>();
        const out: ScreenChapter[] = [];
        for (const rel of navigation) {
            if (rel.sourceId !== element.id) continue;
            const target = screenById.get(rel.targetId);
            if (target && !seen.has(target.screen.id)) {
                seen.add(target.screen.id);
                out.push(target);
            }
        }
        return out;
    }, [navigation, element.id, screenById]);

    // Incoming `navigatesTo` links (which regions/screens open this screen).
    const openedFrom = useMemo(() => {
        const out: { id: string; label: string; screenId: string; regionId?: string }[] = [];
        const seen = new Set<string>();
        for (const rel of navigation) {
            if (rel.targetId !== element.id || seen.has(rel.sourceId)) continue;
            seen.add(rel.sourceId);
            const sec = sectionOwnerById.get(rel.sourceId);
            if (sec) {
                out.push({
                    id: rel.sourceId,
                    label: `${titleOf(sec.chapter.screen)} › ${sec.section.number} ${titleOf(sec.section.element)}`,
                    screenId: sec.chapter.screen.id,
                    regionId: sec.section.element.id,
                });
            } else {
                const srcScreen = screenById.get(rel.sourceId);
                if (srcScreen) {
                    out.push({ id: rel.sourceId, label: titleOf(srcScreen.screen), screenId: srcScreen.screen.id });
                }
            }
        }
        return out;
    }, [navigation, element.id, sectionOwnerById, screenById]);

    const writable = connected && !pinned && !isStaticViewer();
    const linkableScreens = useMemo(() => {
        const already = new Set([chapter.screen.id, ...opensScreens.map(c => c.screen.id)]);
        return allChapters.filter(c => !already.has(c.screen.id));
    }, [allChapters, chapter.screen.id, opensScreens]);

    const handleLinkScreen = async (targetScreenId: string) => {
        setLinkBusy(true);
        setLinkStatus(null);
        const outcome = await createRelationship({
            type: 'NavigatesTo',
            sourceId: element.id,
            targetId: targetScreenId,
            direction: 'outgoing',
            selectedElementId: element.id,
        });
        setLinkBusy(false);
        if (outcome.success) {
            setLinkingScreen(false);
            setLinkStatus('Linked navigation target.');
        } else {
            setLinkStatus(outcome.error ?? 'Could not link screen.');
        }
    };

    const openTargetProfile = (target: MemoElement) => {
        useModelStore.getState().selectElement(target.id);
        useModelStore.getState().setActiveMode('catalog');
        useModelStore.getState().setActiveView({ type: 'element-detail', elementId: target.id });
        navigate(elementUrl(target));
    };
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

    return <div className="book-reader" style={bookColors} data-open={open}>
        <style>{theme}{'.ui-screens-toolbar{display:none}@media (max-width:760px){.book-reader .ui-screens-toolbar{display:flex}}'}</style>
        <header className="book-toolbar ui-screens-toolbar" style={{ alignItems: 'center', gap: 12, padding: '10px 20px', borderBottom: `1px solid ${COLOR.borderLight}` }}>
            <strong style={{ flex: 1 }}>UI Screens</strong>
            <button className="book-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close' : 'Contents'}</button>
        </header>
        <div className="book-body">
            <aside className="book-index">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
                    <h2 style={{ margin: 0 }}>Screens</h2>
                    {onAddScreen && !isStaticViewer() && (
                        <button type="button" className="ui-pill" style={{ fontSize: 11.5, padding: '3px 9px' }} onClick={onAddScreen}>
                            + Add screen
                        </button>
                    )}
                </div>
                {groups.length > 0 && (
                    <div style={{ marginBottom: 8 }}>
                        <SystemSelect
                            label="Software system"
                            choices={groups.map(g => ({
                                key: g.key,
                                value: g.key,
                                label: g.heading,
                                depth: 0,
                            }))}
                            value={activeGroup.key}
                            onChange={nextKey => {
                                setSelectedGroupKey(nextKey);
                                const nextGroup = groups.find(g => g.key === nextKey);
                                if (nextGroup?.chapters[0]) read(nextGroup.chapters[0].screen.id);
                            }}
                            style={{ width: '100%' }}
                        />
                    </div>
                )}
                <SearchField value={search} onChange={setSearch} placeholder="Search screens and regions" />
                <nav ref={toc} aria-label="Screens and regions">
                    {activeGroup && (() => {
                        const shown = activeGroup.chapters.filter(c => !query
                            || [titleOf(c.screen), citedId(c.screen), c.screen.attributes?.['shortDescription']].join(' ').toLowerCase().includes(query)
                            || c.sections.some(matches));
                        if (!shown.length) return null;
                        return <div key={activeGroup.key}>
                            <h3>{activeGroup.heading}</h3>
                            {shown.map((c, idx) => {
                                const active = c === chapter;
                                const unfolded = !!query || (expanded ?? chapter.screen.id) === c.screen.id;
                                return <div key={c.screen.id}>
                                    <DisclosureButton className="book-chapter" data-active={active} expanded={unfolded}
                                        aria-current={active && !section ? 'page' : undefined}
                                        onClick={() => { if (!active || section) read(c.screen.id); setExpanded(unfolded && active && !section ? '' : c.screen.id); }}>
                                        <span>{idx + 1}.</span>{titleOf(c.screen)}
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
                    })()}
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
                    <div style={{ margin: '12px 0 18px', paddingBottom: 10, borderBottom: `1px solid ${COLOR.borderLight}` }}>
                        <Segmented
                            label="Screen tabs"
                            options={[
                                { value: 'description' as const, label: 'Description' },
                                { value: 'relations' as const, label: `Relations (${totalRelCount})` },
                            ]}
                            value={activeTab}
                            onChange={setActiveTab}
                        />
                    </div>
                    {activeTab === 'description' && <>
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
                        <section style={{ marginTop: 12 }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, margin: '8px 0 10px' }}>
                                <h3 style={{ fontSize: 15, fontWeight: 650, margin: 0 }}>
                                    {section ? 'Parts of this region' : 'Regions of this screen'} ({children.length})
                                </h3>
                                {!isStaticViewer() && (
                                    <button type="button" className="ui-pill" style={{ fontSize: 12 }} onClick={() => onEdit(chapter, section)}>
                                        + Define child region
                                    </button>
                                )}
                            </div>
                            {children.length > 0 ? (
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
                            ) : (
                                <p style={{ margin: 0, fontSize: 13, color: COLOR.faint, fontStyle: 'italic' }}>
                                    No child regions defined yet.
                                </p>
                            )}
                        </section>

                        {/* Screen / window navigation (`NavigatesTo`): clicking a region or menu item opens another screen */}
                        {(opensScreens.length > 0 || openedFrom.length > 0 || writable) && (
                            <section aria-label="Screen navigation" style={{ marginTop: 20, paddingTop: 14, borderTop: `1px solid ${COLOR.borderLight}`, display: 'grid', gap: 10 }}>
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                                    <h3 style={{ fontSize: 14, fontWeight: 650, margin: 0, color: COLOR.primary }}>Screen / window navigation</h3>
                                    {writable && linkableScreens.length > 0 && (
                                        <button type="button" className="ui-pill" style={{ fontSize: 12 }} onClick={() => setLinkingScreen(v => !v)}>
                                            {linkingScreen ? 'Cancel' : '+ Link opens screen'}
                                        </button>
                                    )}
                                </div>
                                {linkingScreen && (
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '8px 10px', borderRadius: 8, background: COLOR.surfaceAlt, border: `1px solid ${COLOR.borderLight}` }}>
                                        <span style={{ fontSize: 12, color: COLOR.muted }}>Clicking this opens:</span>
                                        <select
                                            aria-label="Target screen to open"
                                            disabled={linkBusy}
                                            defaultValue=""
                                            onChange={e => { if (e.target.value) void handleLinkScreen(e.target.value); }}
                                            style={{ fontSize: 12.5, padding: '4px 8px', borderRadius: 6, border: `1px solid ${COLOR.border}`, background: '#FFFFFF' }}
                                        >
                                            <option value="" disabled>Choose a screen…</option>
                                            {linkableScreens.map(c => (
                                                <option key={c.screen.id} value={c.screen.id}>{titleOf(c.screen)}</option>
                                            ))}
                                        </select>
                                    </div>
                                )}
                                {linkStatus && <div style={{ fontSize: 12, color: COLOR.muted }}>{linkStatus}</div>}
                                {opensScreens.length > 0 && (
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                                        {opensScreens.map(target => (
                                            <button
                                                key={target.screen.id}
                                                type="button"
                                                onClick={() => {
                                                    const ownerGroup = groups.find(g => g.chapters.some(c => c.screen.id === target.screen.id));
                                                    if (ownerGroup) setSelectedGroupKey(ownerGroup.key);
                                                    read(target.screen.id);
                                                }}
                                                style={{
                                                    display: 'inline-flex', alignItems: 'center', gap: 6,
                                                    padding: '6px 12px', borderRadius: 8,
                                                    border: `1px solid ${COLOR.border}`, background: '#EFF6FF',
                                                    color: '#0F628B', fontSize: 12.5, fontWeight: 600, cursor: 'pointer',
                                                }}
                                            >
                                                <span>Opens → {titleOf(target.screen)}</span>
                                            </button>
                                        ))}
                                    </div>
                                )}
                                {openedFrom.length > 0 && (
                                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, fontSize: 12, color: COLOR.muted }}>
                                        <span>Opened from:</span>
                                        {openedFrom.map(src => (
                                            <button
                                                key={src.id}
                                                type="button"
                                                onClick={() => {
                                                    const ownerGroup = groups.find(g => g.chapters.some(c => c.screen.id === src.screenId));
                                                    if (ownerGroup) setSelectedGroupKey(ownerGroup.key);
                                                    read(src.screenId, src.regionId);
                                                }}
                                                style={{
                                                    border: `1px solid ${COLOR.borderLight}`, background: COLOR.surfaceAlt,
                                                    borderRadius: 999, padding: '2px 9px', color: COLOR.secondary,
                                                    fontSize: 12, cursor: 'pointer',
                                                }}
                                            >
                                                ← {src.label}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </section>
                        )}
                    </>}
                    {activeTab === 'relations' && (
                        <div style={{ display: 'grid', gap: 20 }}>
                            <section aria-label="Direct relations">
                                <ElementRelationships
                                    element={element}
                                    outgoing={relationships.outgoing}
                                    incoming={relationships.incoming}
                                    density="page"
                                />
                            </section>
                            {descendantSections.length > 0 && (
                                <section aria-label="Aggregated child region relations" style={{ display: 'grid', gap: 8 }}>
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                                        <h3 style={{ margin: 0, fontSize: 14, fontWeight: 650, color: COLOR.primary }}>
                                            From child regions ({aggRelCount})
                                        </h3>
                                        <span style={{ fontSize: 12, color: COLOR.muted }}>
                                            Aggregated across {descendantSections.length} child region{descendantSections.length === 1 ? '' : 's'}
                                        </span>
                                    </div>
                                    {aggregatedChildRelations.length === 0 ? (
                                        <p style={{ margin: 0, fontSize: FONT.sm, color: COLOR.faint, fontStyle: 'italic' }}>
                                            No relationships linked on child regions yet.
                                        </p>
                                    ) : aggregatedChildRelations.map(group => {
                                        const collapsed = collapsedAggGroups.has(group.label);
                                        const color = elementColor({ kind: group.kind }, model);
                                        return (
                                            <div key={group.label} style={{ border: `1px solid ${COLOR.borderLight}`, borderRadius: 10, overflow: 'hidden', background: COLOR.surface }}>
                                                <button
                                                    type="button"
                                                    aria-expanded={!collapsed}
                                                    onClick={() => setCollapsedAggGroups(prev => {
                                                        const next = new Set(prev);
                                                        if (next.has(group.label)) next.delete(group.label); else next.add(group.label);
                                                        return next;
                                                    })}
                                                    style={{
                                                        display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '8px 12px',
                                                        border: 0, background: `linear-gradient(90deg, ${color}12, ${COLOR.surfaceAlt} 70%)`,
                                                        cursor: 'pointer', textAlign: 'left', fontSize: 13, fontWeight: 650, color: COLOR.primary,
                                                    }}
                                                >
                                                    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
                                                        style={{ color: COLOR.secondary, flexShrink: 0, transform: collapsed ? 'rotate(-90deg)' : 'rotate(0deg)', transition: 'transform 120ms ease' }}>
                                                        <path d="M4 6l4 4 4-4" />
                                                    </svg>
                                                    <span style={{ width: 8, height: 8, borderRadius: 999, background: color, flexShrink: 0 }} />
                                                    <span style={{ flex: 1 }}>{group.label}</span>
                                                    <span style={{ fontSize: 11, fontWeight: 600, color: COLOR.muted, background: '#E8EEF3', borderRadius: 999, padding: '1px 8px' }}>
                                                        {group.rows.length}
                                                    </span>
                                                </button>
                                                {!collapsed && (
                                                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                                                        <thead>
                                                            <tr style={{ borderTop: `1px solid ${COLOR.borderLight}`, borderBottom: `1px solid ${COLOR.borderLight}`, background: '#FAFBFD' }}>
                                                                <th style={{ textAlign: 'left', padding: '5px 10px', fontSize: 11, fontWeight: 600, color: COLOR.muted, width: 110 }}>ID</th>
                                                                <th style={{ textAlign: 'left', padding: '5px 10px', fontSize: 11, fontWeight: 600, color: COLOR.muted }}>Name</th>
                                                                <th style={{ textAlign: 'left', padding: '5px 10px', fontSize: 11, fontWeight: 600, color: COLOR.muted, width: 145 }}>Relation</th>
                                                                <th style={{ textAlign: 'left', padding: '5px 10px', fontSize: 11, fontWeight: 600, color: COLOR.muted, width: 180 }}>From region</th>
                                                            </tr>
                                                        </thead>
                                                        <tbody>
                                                            {group.rows.map((row, idx) => (
                                                                <tr key={row.key} style={{ borderTop: idx === 0 ? 0 : `1px solid ${COLOR.borderLight}`, background: idx % 2 === 0 ? COLOR.surface : '#FAFBFD' }}>
                                                                    <td style={{ padding: '5px 10px', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: 11.5, color: COLOR.muted, whiteSpace: 'nowrap' }}>
                                                                        {row.target.shortId ?? String(row.target.attributes?.providedId ?? '—')}
                                                                    </td>
                                                                    <td style={{ padding: '5px 10px' }}>
                                                                        <button type="button" onClick={() => openTargetProfile(row.target)}
                                                                            style={{ border: 0, padding: 0, background: 'none', color: '#0F628B', cursor: 'pointer', textAlign: 'left', fontSize: 12.5, fontWeight: 500 }}>
                                                                            {row.target.name}
                                                                        </button>
                                                                    </td>
                                                                    <td style={{ padding: '5px 10px' }}>
                                                                        <span style={{ display: 'inline-block', fontSize: 11, fontWeight: 600, color: '#1D4ED8', background: '#EFF6FF', borderRadius: 999, padding: '2px 8px', whiteSpace: 'nowrap' }}>
                                                                            {row.relationLabel}
                                                                        </span>
                                                                    </td>
                                                                    <td style={{ padding: '5px 10px', fontSize: 12 }}>
                                                                        <button type="button" onClick={() => read(chapter.screen.id, row.viaSection.element.id)}
                                                                            style={{ border: 0, padding: 0, background: 'none', color: COLOR.secondary, cursor: 'pointer', textAlign: 'left', fontSize: 12 }}>
                                                                            {row.viaSection.number} {titleOf(row.viaSection.element)}
                                                                        </button>
                                                                    </td>
                                                                </tr>
                                                            ))}
                                                        </tbody>
                                                    </table>
                                                )}
                                            </div>
                                        );
                                    })}
                                </section>
                            )}
                        </div>
                    )}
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
