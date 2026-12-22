import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { MemoElement, MemoModelDTO } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { WorkbenchToolbar } from '../components/WorkbenchToolbar';
import { useToolMenu } from '../components/ToolsAppLauncher';
import { FlowExplorer } from '../components/ui/FlowExplorer';
import { ExploreTile } from '../components/ui/ExploreSection';
import { GLYPHS, Glyph } from '../components/ui/Cards';
import { BookChapter, BookContents, BookFrame, BookTurn } from '../components/ui/BookFrame';
import { SearchField, Segmented } from '../components/ui/Controls';
import { FilterRow, FilterSection } from '../components/ui/FilterSection';
import { Rail } from '../components/ui/Rail';
import { Shelf } from '../components/ui/Shelf';
import { LiveDiagramEmbed } from '../components/memo-markdown/LiveDiagramEmbed';
import { DecompositionTree, type DecompositionNode } from '../components/ui/DecompositionTree';
import { resolveElementImageUrl, useProjectAssets } from '../lib/explore-images';
import { exploreRoots } from '../lib/hierarchy-explore';
import { functionParts, kindLabel, stepOpenings, systemWork, useCaseDiagram, workCatalog, workFacts, type Feature, type StepUse, type WorkCatalog, type WorkLevel } from '../lib/work-levels';
import { StepFacts, effortText, missingStepFacts, usedType } from '../components/StepFacts';
import { attributeLabel, ontologyLabel } from '../lib/ontology-labels';
import { stepLinks } from '../lib/operational-steps';
import './work-reader.css';
import './operational-pages.css';

const LEVELS: Record<WorkLevel, { title: string; about: string; empty: string; edit: string }> = {
    clinical: {
        title: 'Procedure - Use case',
        about: 'What the care team treats and how, whatever system they use.',
        empty: 'This model has no clinical use cases or workflows yet.',
        edit: 'Clinical Use Case Explorer',
    },
    operational: {
        title: 'Operational',
        about: 'The same work done with the system. The system is a black box here: one of the performers, next to the people.',
        empty: 'This model has no operational use cases yet.',
        edit: 'Operational Use Case Explorer',
    },
    functional: {
        title: 'Functional',
        about: 'Inside the system. Each step the system performs needs a function, and each function is broken down into parts.',
        empty: 'The system performs no operational step yet, so there is nothing to analyse. Give the system a step on the Operational page first.',
        edit: 'Function Explorer',
    },
};

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const plural = (label: string) => label.endsWith('s') ? label : `${label}s`;
const unique = (items: (MemoElement | undefined)[]) => [...new Map(items.flatMap(item => item ? [[item.id, item] as const] : [])).values()];
const listed = (items: ReactNode[], last = 'and') => items.flatMap((item, i) => i === 0 ? [item] : [i === items.length - 1 ? ` ${last} ` : ', ', item]);
const scenarioKind = (item: MemoElement) => attributeLabel(item.attributes.scenarioKind?.split('::').at(-1) || 'nominal');

/** The sentence that opens a description. */
const opening = (text?: string) => text?.split(/\n\s*\n/)[0].replace(/\s*\n\s*/g, ' ').trim().match(/^.*?[.!?](?=\s|$)/)?.[0] ?? text?.trim();

const BOUNDS = [['trigger', 'Starts when'], ['preCondition', 'Before it starts'], ['successOutcome', 'Done when'], ['expectedResult', 'Result'], ['postCondition', 'When it ends']] as const;
const saysBounds = (element: MemoElement) => BOUNDS.some(([key]) => element.attributes[key]);

// ─── The parts every page is made of ─────────────────────────────────────────

/** A description as the author wrote it: blank lines separate paragraphs. */
function Prose({ text }: { text?: string }) {
    const paragraphs = (text ?? '').split(/\n\s*\n/).map(part => part.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);
    return <>{paragraphs.map((part, i) => <p key={i} className="wr-lead">{part}</p>)}</>;
}

/** Where the work begins and ends, one card for each condition the element states. */
function Bounds({ element }: { element: MemoElement }) {
    return saysBounds(element) && <div className="wr-profile-grid">{BOUNDS.filter(([key]) => element.attributes[key]).map(([key, label]) => (
        <div key={key} className="wr-profile-card"><h3>{label}</h3><p>{element.attributes[key]}</p></div>
    ))}</div>;
}

interface Address { subject?: string; group?: string; workflow?: string; scenario?: string; tab?: string }

/** One page of a chapter. `under`: pages reached from it, such as the scenarios of a workflow, which the contents do not list. */
interface Page { id: string; title: string; body: () => ReactNode; under?: { id: string; title: string; address: Address; body: () => ReactNode }[] }
interface Chapter { kind: string; element: MemoElement; address: Address; pages: (Page | false | undefined)[] }

/** What a page is about, read as a book: numbered contents, one page at a time. The page is part of the address. */
function WorkBook({ title, back, onBack, chapters, at, go, actions }: { title: string; back: string; onBack: () => void; chapters: Chapter[]; at: Address; go: Go; actions?: ReactNode }) {
    const select = useModelStore(s => s.selectElement);
    const [params, setParams] = useSearchParams();
    const [open, setOpen] = useState(false);
    const [unfolded, setUnfolded] = useState<number>();
    const tiles = params.get('layout') === 'tiles';
    const same = (address: Address) => (['group', 'subject', 'workflow', 'scenario'] as const).every(key => (address[key] ?? '') === (at[key] ?? ''));
    const sheets = chapters.flatMap((chapter, c) => chapter.pages.filter((page): page is Page => !!page).flatMap((page, p) => [
        { chapter, page, c, p, title: page.title, body: page.body, address: { ...chapter.address, tab: p ? page.id : undefined }, own: true },
        ...(page.under ?? []).map(item => ({ chapter, page, c, p, title: item.title, body: item.body, address: item.address, own: false })),
    ]));
    const sheet = sheets.find(item => same(item.address) && (!item.own || item.page.id === at.tab)) ?? sheets.find(item => same(item.address)) ?? sheets[0];
    const index = sheets.indexOf(sheet);
    const read = (address: Address) => { setOpen(false); setUnfolded(undefined); go(address); };
    const turn = (item: typeof sheet | undefined) => item && { title: item.title, onOpen: () => read(item.address) };
    const layout = (value: 'book' | 'tiles') => { const next = new URLSearchParams(params); if (value === 'tiles') next.set('layout', 'tiles'); else next.delete('layout'); setParams(next); };
    return (
        <BookFrame title={title} back={back} onBack={onBack} actions={actions} open={open} onOpen={setOpen} layout={tiles ? 'tiles' : 'book'} onLayout={layout}>
            {tiles ? <div className="book-library wr-page"><div className="library-inner">{chapters.map((chapter, c) => (
                <Row key={c} title={chapter.element.name} note={chapter.kind} per={4.25}>{sheets.filter(item => item.c === c && item.own).map(item => (
                    <div key={item.page.id} className="library-card">
                        <button type="button" className="library-chapter" onClick={() => read(item.address)}><strong>{item.title}</strong>{!!item.page.under?.length && <span>{count(item.page.under.length, 'page')}</span>}</button>
                        <span className="library-icon" aria-hidden="true"><Glyph path={GLYPHS.page} /></span>
                    </div>
                ))}</Row>
            ))}</div></div> : <div className="book-body">
                <BookContents>{chapters.map((chapter, c) => (
                    <div key={c}><BookChapter number={c + 1} title={chapters.some((other, o) => o !== c && other.element.name === chapter.element.name) ? chapter.kind : chapter.element.name}
                        active={c === sheet.c} expanded={(unfolded ?? sheet.c) === c} onToggle={() => setUnfolded((unfolded ?? sheet.c) === c ? -1 : c)}
                        sections={sheets.filter(item => item.c === c && item.own).map(item => ({ id: item.page.id, number: item.p + 1, title: item.title, current: item.page === sheet.page, onOpen: () => read(item.address) }))} /></div>
                ))}</BookContents>
                <article key={index} className="book-page"><div className="book-sheet">
                    <header>
                        <div><small>{sheet.chapter.kind} · Chapter {String(sheet.c + 1).padStart(2, '0')}</small><h2>{sheet.chapter.element.name}</h2></div>
                        <button type="button" onClick={() => select(sheet.address.scenario ?? sheet.chapter.element.id)}>Open in the model ↗</button>
                    </header>
                    <div className="book-heading"><h1><span>{sheet.c + 1}.{sheet.p + 1}</span> {sheet.title}</h1></div>
                    <div className="wr-page wr-sheet">{sheet.body()}</div>
                    <BookTurn previous={turn(sheets[index - 1])} next={turn(sheets[index + 1])} />
                </div></article>
            </div>}
        </BookFrame>
    );
}

/** What an element is about, in the author's words. */
function About({ element, image }: { element: MemoElement; image?: string }) {
    const { goalStatement } = element.attributes;
    const said = goalStatement && element.name.trim().toLowerCase() !== goalStatement.replace(/\.$/, '').trim().toLowerCase() && !element.doc?.includes(goalStatement);
    return (
        <div className="wr-hero">
            {image && <img className="wr-thumb" src={image} alt="" />}
            <div className="wr-hero-copy">{said && <p className="wr-lead">{goalStatement}</p>}<Prose text={element.doc} /></div>
        </div>
    );
}

/** One row of tiles or one table under a heading that folds. */
function Row({ title, note, per, children }: { title: string; note?: string; per?: number; children: ReactNode }) {
    const [open, setOpen] = useState(true);
    return <Shelf title={title} note={note} open={open} onToggle={() => setOpen(!open)}>{per ? <Rail label={title} per={per}>{children}</Rail> : children}</Shelf>;
}

interface Entry { element: MemoElement; meta?: string; image?: string; cells: ReactNode[]; onOpen: () => void }

/** The same things as tiles or as a table. */
function Listing({ rows, glyph, columns, empty }: { rows: Entry[]; glyph: string; columns: string[]; empty: string }) {
    const [mode, setMode] = useState<'tiles' | 'table'>('tiles');
    if (!rows.length) return <p className="wr-muted">{empty}</p>;
    return (
        <>
            <div className="wr-view-bar">
                <div className="wr-segmented" role="group" aria-label="Display mode">
                    <button type="button" aria-pressed={mode === 'tiles'} onClick={() => setMode('tiles')}>Tiles</button>
                    <button type="button" aria-pressed={mode === 'table'} onClick={() => setMode('table')}>Table</button>
                </div>
            </div>
            {mode === 'tiles' ? (
                <div className="wr-tiles">{rows.map((row, index) => <ExploreTile key={row.element.id} index={index} title={row.element.name} meta={row.meta} image={row.image} glyph={glyph} onOpen={row.onOpen} />)}</div>
            ) : (
                <Table columns={columns} rows={rows.map(row => ({ id: row.element.id, onOpen: row.onOpen, cells: [<button type="button" className="wr-link" onClick={event => { event.stopPropagation(); row.onOpen(); }}>{row.element.name}</button>, ...row.cells] }))} />
            )}
        </>
    );
}

function Table({ columns, rows }: { columns: string[]; rows: { id: string; cells: ReactNode[]; onOpen?: () => void }[] }) {
    return (
        <div className="wr-table"><table>
            <thead><tr>{columns.map(column => <th key={column}>{column}</th>)}</tr></thead>
            <tbody>{rows.map(row => <tr key={row.id} onClick={row.onOpen} className={row.onOpen && 'wr-row-link'}>{row.cells.map((cell, i) => <td key={i}>{cell || '—'}</td>)}</tr>)}</tbody>
        </table></div>
    );
}

/** What the element leads to and what leads to it, one band for each relation. */
function Relations({ bands }: { bands: Band[] }) {
    return <>{bands.map(band => (
        <section key={band.title} className="wr-band" aria-label={band.title}>
            <h3>{band.title}</h3>
            <div className="wr-tags">{band.items.map(item => <button type="button" key={item.id} className="wr-tag" onClick={() => band.onOpen(item)}>{item.name}</button>)}</div>
        </section>
    ))}</>;
}
interface Band { title: string; items: MemoElement[]; onOpen: (item: MemoElement) => void }
const relationsPage = (bands: Band[], also?: ReactNode): Page | false => {
    const filled = bands.filter(band => band.items.length);
    return (filled.length > 0 || !!also) && { id: 'relations', title: 'Relations', body: () => <><Relations bands={filled} />{also}</> };
};

/** Every attribute the model gives the element. */
function propertiesPage(element: MemoElement): Page {
    const rows = [['Type', attributeLabel(element.kind)], ['Id', element.shortId ?? ''], ...Object.entries(element.attributes)
        .filter(([key]) => key !== 'label' && key !== 'usageType').map(([key, value]) => [attributeLabel(key), String(value ?? '').split('::').at(-1)!])].filter(([, value]) => value.trim());
    return { id: 'properties', title: 'Properties', body: () => (
        <dl className="wr-props">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    ) };
}

export interface ReaderProps {
    model: MemoModelDTO;
    /** A project picture for an element, when it has one. */
    picture: (el: MemoElement) => string | undefined;
    /** What the page offers besides reading, such as opening its editor. */
    actions?: ReactNode;
}

function useReaderNav() {
    const [params, setParams] = useSearchParams();
    const select = useModelStore(s => s.selectElement);
    /** Goes to a page of this level; a name left out is not part of its address. */
    const go = (address: Address) => {
        setParams(new URLSearchParams(Object.entries(address).filter((entry): entry is [string, string] => !!entry[1])), { replace: false });
        document.querySelector('.wr-home')?.closest('.el-page')?.scrollTo?.({ top: 0 });
    };
    return { go, select, subject: params.get('subject') ?? undefined, group: params.get('group') ?? undefined, workflow: params.get('workflow') ?? undefined, scenario: params.get('scenario') ?? undefined, tab: params.get('tab') ?? undefined };
}
type Go = (address: Address) => void;

// ─── Clinical and operational: use case, subject, workflow, scenario ──────────

export function WorkflowReader({ model, picture, level, actions }: ReaderProps & { level: 'clinical' | 'operational' }) {
    const catalog = useMemo(() => workCatalog(model, level), [model, level]);
    const { go, select, ...at } = useReaderNav();
    const openLevel = useOpenLevel();
    const { subjects } = catalog;
    const group = catalog.useCases.find(item => item.id === at.group);
    const workflow = catalog.workflows.find(item => item.id === at.workflow);
    const scenario = workflow && catalog.scenarios(workflow.id).find(item => item.id === at.scenario);
    const subject = subjects.subjects.find(item => item.id === at.subject) ?? (workflow ? subjects.subjectsOf(workflow.id)[0] : undefined);
    // Without a picture of its own, a subject has that of the use case it carries out. A wider use case may picture something else.
    const pictureOf = (item: MemoElement): string | undefined =>
        [item, ...subjects.workflowsOf(item).flatMap(found => catalog.uses(found.id))].map(picture).find(Boolean);
    const shared: ViewProps = { model, catalog, go, select, openLevel, picture: pictureOf };
    // What the reader opened, then the workflows that say how it is done.
    const top = subject ?? group ?? workflow;
    if (!top) return <Home actions={actions}><LevelHome {...shared} /></Home>;
    const from: Address = subject ? { subject: subject.id } : group ? { group: group.id } : {};
    const workflows = unique([...(subject ? subjects.workflowsOf(subject) : group ? catalog.realizedBy(group.id).filter(item => !subjects.subjectsOf(item.id).length) : []), workflow]);
    const chapters = [
        ...(subject ? [subjectChapter(shared, subject, workflows)] : group ? [useCaseChapter(shared, group)] : []),
        ...workflows.map(item => workflowChapter(shared, item, from)),
    ];
    return <WorkBook key={top.id} title={top.name} back={LEVELS[level].title} onBack={() => go({})} chapters={chapters} go={go} actions={actions}
        at={{ ...from, workflow: workflow?.id, scenario: scenario?.id, tab: at.tab }} />;
}

interface ViewProps { model: MemoModelDTO; catalog: WorkCatalog; go: Go; select: (id: string) => void; openLevel: ReturnType<typeof useOpenLevel>; picture: ReaderProps['picture'] }

/** The first page of a level, as wide as the Home page. */
function Home({ actions, children }: { actions?: ReactNode; children: ReactNode }) {
    return <div className="el-page op-page"><div className="el-content wr-page">
        {actions && <nav className="wr-topnav" aria-label="Page">{actions}</nav>}
        {children}
    </div></div>;
}

/** One thing a level lists: a use case, or what carries it out, such as a procedure. */
interface Listed { element: MemoElement; useCase?: MemoElement; address: Address; meta: string }

/** The first page of a level: how the use cases relate, then one row of tiles or one table for each group of them. */
function LevelHome({ model, catalog, go, picture }: ViewProps) {
    const { level, groups, unlinked, subjects } = catalog;
    const [query, setQuery] = useState('');
    const [mode, setMode] = useState<'tiles' | 'table'>('tiles');
    const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
    const own = (item: MemoElement) => subjects.features(item).filter(feature => !subjects.isWorkflowFeature(feature));
    const rows = useMemo(() => {
        const listOf = (useCase: MemoElement): Listed[] => {
            const workflows = catalog.realizedBy(useCase.id), found = unique(workflows.flatMap(item => subjects.subjectsOf(item.id)));
            return found.length ? found.map(element => asSubject(element, useCase)) : [{ element: useCase, useCase, address: { group: useCase.id }, meta: count(workflows.length, 'workflow') }];
        };
        const asSubject = (element: MemoElement, useCase?: MemoElement): Listed => ({ element, useCase, address: { subject: element.id },
            meta: own(element).find(feature => feature.values.length)?.values.map(value => value.name).join(', ') ?? count(subjects.workflowsOf(element).length, 'workflow') });
        const list = groups.map(({ heading, cases }) => ({ heading, title: heading?.name ?? (groups.length > 1 ? 'Other use cases' : 'Use cases'), entries: cases.flatMap(listOf) }));
        const placed = new Set(list.flatMap(row => row.entries.map(item => item.element.id)));
        const rest = [...subjects.subjects.filter(item => !placed.has(item.id)).map(item => asSubject(item)),
            ...unlinked.map((element): Listed => ({ element, address: { workflow: element.id }, meta: count(catalog.scenarios(element.id).length, 'scenario') }))];
        return rest.length ? [...list, { heading: undefined, title: 'Without a use case', entries: rest }] : list;
    }, [catalog]); // eslint-disable-line react-hooks/exhaustive-deps
    // A feature narrows the list when some of its values are shared; one that differs everywhere, such as an endpoint, does not.
    const filters = useMemo(() => {
        const by = new Map<string, { title: string; values: Map<string, { item: MemoElement; count: number }> }>();
        for (const subject of subjects.subjects) for (const feature of own(subject)) {
            const at = by.get(feature.name) ?? { title: feature.title, values: new Map() };
            for (const item of feature.values) at.values.set(item.id, { item, count: (at.values.get(item.id)?.count ?? 0) + 1 });
            by.set(feature.name, at);
        }
        return [...by.values()].filter(filter => [...filter.values.values()].some(value => value.count > 1));
    }, [catalog]); // eslint-disable-line react-hooks/exhaustive-deps
    const words = query.trim().toLowerCase();
    const has = (item?: MemoElement) => !!item?.name.toLowerCase().includes(words);
    const kept = (row: typeof rows[number]) => row.entries.filter(entry => (!words || has(row.heading) || has(entry.element) || has(entry.useCase) || own(entry.element).some(feature => feature.values.some(has)))
        && filters.every(filter => { const wanted = [...filter.values.keys()].filter(id => chosen.has(id)); return !wanted.length || own(entry.element).some(feature => feature.values.some(value => wanted.includes(value.id))); }));
    const shown = rows.map(row => ({ ...row, kept: kept(row) })).filter(row => row.kept.length);
    const toggle = (id: string) => setChosen(previous => { const next = new Set(previous); if (!next.delete(id)) next.add(id); return next; });
    const titles = [...new Set(subjects.subjects.flatMap(item => own(item).filter(feature => feature.values.length).map(feature => feature.title)))];
    const kind = subjects.subjects[0] && kindLabel(model, subjects.subjects[0].kind);
    const diagrams = unique(catalog.families).flatMap(item => useCaseDiagram(model, item.id) ?? []);
    return (
        <section className="wr-home" aria-label={LEVELS[level].title}>
            <header className="wr-heading"><h1>{LEVELS[level].title}</h1><p className="wr-lead">{LEVELS[level].about}</p></header>
            {diagrams.map(diagram => <Row key={diagram.id} title={diagram.name}><LiveDiagramEmbed diagramRef={diagram.id} model={model} options={{ height: '600', caption: 'false' }} /></Row>)}
            <div className="op-tools">
                <SearchField value={query} onChange={setQuery} placeholder={kind ? `Find a ${kind.toLowerCase()} or use case` : 'Find a use case'} />
                <Segmented label="Display mode" options={[{ value: 'tiles', label: 'Tiles' }, { value: 'table', label: 'Table' }]} value={mode} onChange={setMode} />
            </div>
            {filters.map(filter => { const ids = [...filter.values.keys()]; return (
                <FilterSection key={filter.title} things={filter.title.toLowerCase()} chosen={ids.filter(id => chosen.has(id)).length} onShowAll={() => setChosen(new Set([...chosen].filter(id => !ids.includes(id))))}>
                    {[...filter.values.values()].sort((a, b) => a.item.name.localeCompare(b.item.name)).map(({ item, count: number }) => <FilterRow key={item.id} label={item.name} count={number} checked={chosen.has(item.id)} onToggle={() => toggle(item.id)} />)}
                </FilterSection>
            ); })}
            {shown.map(row => <Row key={row.title} title={row.title} note={row.kept.length === row.entries.length ? String(row.entries.length) : `${row.kept.length} of ${row.entries.length}`} per={mode === 'tiles' ? 4.25 : undefined}>
                {mode === 'tiles' ? row.kept.map((entry, index) => <ExploreTile key={entry.element.id} index={index} title={entry.element.name} meta={entry.meta} image={picture(entry.element)} glyph={GLYPHS.workflow} onOpen={() => go(entry.address)} />)
                    : <Table columns={[...(kind ? [kind] : []), 'Use case', ...(kind ? titles : ['Description']), 'Scenarios']} rows={row.kept.map(({ element, useCase, address }) => {
                        const isSubject = subjects.subjects.includes(element), workflows = isSubject ? subjects.workflowsOf(element) : useCase ? catalog.realizedBy(useCase.id) : [element];
                        const opens = (item: MemoElement, to: Address) => <button type="button" className="wr-link" onClick={event => { event.stopPropagation(); go(to); }}>{item.name}</button>;
                        return { id: element.id, onOpen: () => go(address), cells: [
                            ...(kind ? [isSubject || !useCase ? opens(element, address) : undefined] : []), useCase ? opens(useCase, { group: useCase.id }) : kind ? undefined : opens(element, address),
                            ...(kind ? titles.map(title => isSubject && own(element).find(feature => feature.title === title)?.values.map(value => value.name).join(', ')) : [element.attributes.goalStatement || opening(element.doc)]),
                            workflows.reduce((sum, item) => sum + catalog.scenarios(item.id).length, 0),
                        ] };
                    })} />}
            </Row>)}
            {!shown.length && <p className="op-note">Nothing matches. <button type="button" className="op-link" onClick={() => { setQuery(''); setChosen(new Set()); }}>Show all</button></p>}
            {level === 'clinical' && <p className="wr-note">Conceptual architecture model derived from the MEMO model; not a clinical protocol.</p>}
        </section>
    );
}

function WorkflowList({ catalog, items, picture, open }: { catalog: WorkCatalog; items: MemoElement[]; picture: ReaderProps['picture']; open: (item: MemoElement) => void }) {
    return <Listing glyph={GLYPHS.workflow} columns={['Workflow', 'Scenarios', 'Use cases', 'Description']} empty="No workflow yet."
        rows={items.map(item => {
            const scenarios = catalog.scenarios(item.id).length, reused = catalog.composes(item.id).length;
            return { element: item, image: picture(item), onOpen: () => open(item), meta: [count(scenarios, 'scenario'), reused && `reused by ${reused}`].filter(Boolean).join(' · '),
                cells: [scenarios, catalog.uses(item.id).length, opening(item.doc)] };
        })} />;
}

/** What has a workflow, such as a procedure. The table compares them by what their kind declares. */
function SubjectList({ model, catalog, items, picture, open }: Pick<ViewProps, 'model' | 'catalog' | 'picture'> & { items: MemoElement[]; open: (item: MemoElement) => void }) {
    const { features, isWorkflowFeature, workflowsOf } = catalog.subjects;
    const own = (item: MemoElement) => features(item).filter(feature => !isWorkflowFeature(feature));
    const titles = [...new Set(items.flatMap(item => own(item).filter(feature => feature.values.length).map(feature => feature.title)))];
    return <Listing glyph={GLYPHS.workflow} columns={[items[0] ? kindLabel(model, items[0].kind) : 'Name', ...titles]} empty="None yet."
        rows={items.map(item => ({ element: item, image: picture(item), onOpen: () => open(item), meta: own(item).find(feature => feature.values.length)?.values.map(value => value.name).join(', ') ?? count(workflowsOf(item).length, 'workflow'),
            cells: titles.map(title => own(item).find(feature => feature.title === title)?.values.map(value => value.name).join(', ')) }))} />;
}

const diagramPage = (model: MemoModelDTO, element: MemoElement): Page | undefined => {
    const diagram = useCaseDiagram(model, element.id);
    return diagram && { id: 'diagram', title: 'Use case diagram', body: () => <>
        <Prose text={diagram.description} />
        <LiveDiagramEmbed diagramRef={diagram.id} model={model} options={{ height: '440', caption: 'false' }} />
    </> };
};

/** What a use case is about, when it is done, and how it relates to the others. */
function UseCaseFacts({ catalog, useCase, go, picture }: Pick<ViewProps, 'catalog' | 'go' | 'picture'> & { useCase: MemoElement }) {
    const bands = [['A kind of', catalog.generalOf(useCase.id)], ['Kinds', catalog.kindsOf(useCase.id)], ['Can include', catalog.includes(useCase.id)]] as const;
    return <>
        <About element={useCase} image={picture(useCase)} />
        <Bounds element={useCase} />
        <Relations bands={bands.filter(([, items]) => items.length).map(([title, items]) => ({ title, items: [...items], onOpen: item => go({ group: item.id }) }))} />
    </>;
}

function useCaseChapter({ model, catalog, go, select, picture }: ViewProps, group: MemoElement): Chapter {
    const below = (item: MemoElement, seen: Set<string> = new Set()): MemoElement[] => seen.has(item.id) ? [] : (seen.add(item.id), [item, ...catalog.kindsOf(item.id).flatMap(child => below(child, seen))]);
    const all = below(group);
    const above = (item: MemoElement, seen: Set<string> = new Set()): MemoElement[] => seen.has(item.id) ? [] : (seen.add(item.id), [item, ...catalog.generalOf(item.id).flatMap(parent => above(parent, seen))]);
    const workflows = unique(all.flatMap(item => catalog.realizedBy(item.id)));
    const subjects = unique(workflows.flatMap(item => catalog.subjects.subjectsOf(item.id)));
    const loose = workflows.filter(item => !catalog.subjects.subjectsOf(item.id).length && !catalog.realizedBy(group.id).includes(item));
    const capabilities = unique([...all, ...above(group)].flatMap(item => catalog.capabilitiesFor(item.id)));
    return { kind: kindLabel(model, group.kind), element: group, address: { group: group.id }, pages: [
        { id: 'overview', title: 'Overview', body: () => <>
            <UseCaseFacts {...{ catalog, go, picture }} useCase={group} />
            {!workflows.length && <p className="wr-muted">No workflow carries out this use case yet.</p>}
        </> },
        diagramPage(model, group),
        ...[...new Set(subjects.map(item => item.kind))].map((kind): Page => ({ id: kind, title: plural(kindLabel(model, kind)),
            body: () => <SubjectList {...{ model, catalog, picture }} items={subjects.filter(item => item.kind === kind)} open={item => go({ subject: item.id })} /> })),
        loose.length > 0 && { id: 'workflows', title: 'Workflows', body: () => <WorkflowList {...{ catalog, picture }} items={loose} open={item => go({ workflow: item.id })} /> },
        capabilities.length > 0 && { id: 'capabilities', title: 'Capabilities', body: () => (
            <Listing glyph={GLYPHS.capability} columns={['Capability', 'Description']} empty="" rows={capabilities.map(item => ({ element: item, image: picture(item), meta: item.doc, cells: [item.doc], onOpen: () => select(item.id) }))} />
        ) },
        propertiesPage(group),
    ] };
}

/** How long the steps take together, or how many of them say so. */
function totalTime(model: MemoModelDTO, times: readonly (string | undefined)[]): string | undefined {
    const stated = times.flatMap(time => effortText(model, { time }).time ?? []);
    if (!stated.length) return undefined;
    const parts = stated.map(time => /^([\d.]+) (\S+)$/.exec(time));
    const unit = parts[0]?.[2];
    const sum = parts.every(part => part && part[2] === unit) ? `${parts.reduce((total, part) => total + Number(part![1]), 0)} ${unit}` : listed(stated).join('');
    return stated.length === times.length ? sum : `${sum} for the ${stated.length} of ${count(times.length, 'step')} that say so`;
}

function subjectChapter({ model, catalog, go, select, picture }: ViewProps, subject: MemoElement, workflows: MemoElement[]): Chapter {
    const { features, isWorkflowFeature } = catalog.subjects;
    const useCases = unique(workflows.flatMap(item => catalog.uses(item.id)));
    const facts = workFacts(model, catalog, workflows);
    const time = totalTime(model, facts.times);
    const clinical = catalog.level === 'clinical';
    const callOut = (title: string, body: ReactNode) => <div className="wr-profile-card"><h3>{title}</h3>{body}</div>;
    const names = (items: StepUse[], none: string) => items.length ? <p>{listed(items.map(({ element }) => <button type="button" key={element.id} className="wr-link" onClick={() => select(element.id)}>{element.name}</button>))}</p> : <p className="wr-muted">{none}</p>;
    // The type is a column when it says more than the name does.
    const typed = (items: StepUse[]) => items.some(({ element }) => usedType(model, element));
    const usePage = (id: string, title: string, column: string, items: StepUse[], none: string, about?: string): Page => ({ id, title, body: () => <>
        {about && <p className="wr-lead">{about}</p>}
        {items.length ? <Table columns={[column, ...(typed(items) ? ['Type'] : []), 'Steps']} rows={items.map(({ element, steps }) => ({ id: element.id, onOpen: () => select(element.id), cells: [
            <button type="button" className="wr-link" onClick={event => { event.stopPropagation(); select(element.id); }}>{element.name}</button>, ...(typed(items) ? [usedType(model, element)] : []), steps.map(step => step.name).join(', '),
        ] }))} /> : <p className="wr-muted">{none}</p>}
    </> });
    const noSystem = clinical ? 'Not recorded: no operational workflow says how this is done with a system.' : 'Not recorded';
    return { kind: kindLabel(model, subject.kind), element: subject, address: { subject: subject.id }, pages: [
        { id: 'overview', title: 'Overview', body: () => <>
            <About element={subject} image={picture(subject)} />
            <div className="wr-profile-grid">
                {features(subject).filter(item => !isWorkflowFeature(item)).map(feature => <FeatureCard key={feature.name} model={model} feature={feature} select={select} />)}
                {callOut('Total time', time ? <p>{time}</p> : <p className="wr-muted">{facts.times.length ? `Not recorded: none of its ${count(facts.times.length, 'step')} says how long it takes.` : 'Not recorded'}</p>)}
                {callOut('Instruments used', names(facts.instruments, 'Not recorded'))}
                {callOut('Systems used', names(facts.systems, noSystem))}
                {callOut('People', names(facts.people, 'Not recorded'))}
            </div>
        </> },
        ...useCases.map((useCase, i): Page => ({ id: i ? `use-case-${i + 1}` : 'use-case', title: useCases.length > 1 ? useCase.name : 'Use case', body: () => <>
            <Relations bands={[{ title: 'Carries out', items: [useCase], onOpen: item => go({ group: item.id }) }]} />
            <UseCaseFacts {...{ catalog, go }} picture={() => undefined} useCase={useCase} />
            {diagramPage(model, useCase)?.body()}
        </> })),
        usePage('people', 'People', 'Person', facts.people, 'No step says yet who performs it.'),
        usePage('instruments', 'Instruments', 'Instrument', facts.instruments, 'No step says yet what it uses.'),
        usePage('systems', 'Systems', 'System', facts.systems, noSystem, clinical && facts.systems.length ? 'A clinical step names no system. These perform the operational steps that refine it.' : undefined),
        propertiesPage(subject),
    ] };
}

const SELF = new Set<string>(['label', 'usageType', 'providedId', 'actionType', 'behaviorKind']);

/** One thing the kind has a place for: what is there by name, with what each says and leads to. */
function FeatureCard({ model, feature, select }: { model: MemoModelDTO; feature: Feature; select: (id: string) => void }) {
    const traces = new Set((model.registries?.relationships ?? []).filter(item => item.isTrace).map(item => item.name));
    const button = (item: MemoElement) => <button type="button" key={item.id} className="wr-link" onClick={() => select(item.id)}>{item.name}</button>;
    const said = (item: MemoElement) => Object.entries(item.attributes).filter(([key, value]) => value && !SELF.has(key));
    const leads = (item: MemoElement) => model.relationships.filter(edge => edge.sourceId === item.id && traces.has(edge.type) && model.elements[edge.targetId]);
    const plain = feature.values.every(item => !item.doc && !said(item).length && !leads(item).length);
    return (
        <div className="wr-profile-card">
            <h3>{feature.title}</h3>
            {!feature.values.length ? <p className="wr-muted">Not recorded</p>
                : plain ? <p>{listed(feature.values.map(button))}</p>
                    : feature.values.map(item => <Fragment key={item.id}>
                        <p>{button(item)}</p>
                        {item.doc && <p>{item.doc}</p>}
                        {said(item).map(([key, value]) => <p key={key}>{attributeLabel(key)}: {value}</p>)}
                        {leads(item).map(edge => <p key={edge.id}>{ontologyLabel(model.registries, edge.type)}: {button(model.elements[edge.targetId])}</p>)}
                    </Fragment>)}
        </div>
    );
}

/** A workflow says what the work is, and when it starts and ends. Its scenarios say how it goes, each on its own page. */
function workflowChapter(shared: ViewProps, workflow: MemoElement, from: Address): Chapter {
    const { model, catalog, go, openLevel, picture } = shared;
    const clinical = catalog.level === 'clinical';
    const scenarios = catalog.scenarios(workflow.id);
    const subjects = catalog.subjects.subjectsOf(workflow.id);
    const address = { ...from, workflow: workflow.id };
    const openWorkflow = (item: MemoElement) => go({ workflow: item.id });
    const cover = (scenario: MemoElement) => [scenario, ...catalog.path(scenario.id).steps.map(item => item.step)].map(picture).find(Boolean) ?? picture(workflow);
    const relations = () => {
        // The link is on a step; what a reader wants to open is the workflow that holds it.
        const other = workCatalog(model, clinical ? 'operational' : 'clinical');
        const openings = clinical ? stepOpenings(model, catalog, other) : undefined;
        const steps = scenarios.flatMap(item => catalog.path(item.id).steps.map(step => step.step));
        const linked = catalog.realizes(workflow.id).filter(item => other.workflows.includes(item));
        const partners = unique(clinical ? steps.flatMap(step => openings?.(step.id, workflow.id).map(item => item.workflow) ?? [])
            : linked.length ? linked : steps.flatMap(step => catalog.realizes(step.id)).map(step => other.workflowOf(step.id)));
        const composes = catalog.composes(workflow.id);
        const bands: Band[] = [
            { title: 'Carries out', items: catalog.uses(workflow.id), onOpen: item => go({ group: item.id }) },
            ...[...new Set(subjects.map(item => item.kind))].map(kind => ({ title: kindLabel(model, kind), items: subjects.filter(item => item.kind === kind), onOpen: (item: MemoElement) => go({ subject: item.id }) })),
            { title: 'Builds on', items: catalog.composedFrom(workflow.id), onOpen: openWorkflow },
            { title: 'Reused by', items: composes, onOpen: openWorkflow },
            { title: clinical ? 'Done with the system in' : 'Clinical work it serves', items: partners, onOpen: item => openLevel(other.level, { workflow: item.id }) },
            { title: 'Functional analysis', items: clinical ? [] : catalog.uses(workflow.id), onOpen: item => openLevel('functional', { group: item.id }) },
        ];
        return <><Relations bands={bands.filter(band => band.items.length)} />
            {!partners.length && !composes.length && <p className="wr-muted">{clinical ? 'No operational workflow says yet how this is done with the system.' : 'This workflow is not linked to clinical work yet.'}</p>}</>;
    };
    return { kind: kindLabel(model, workflow.kind), element: workflow, address, pages: [
        { id: 'about', title: 'About the workflow', body: () => <>
            <About element={workflow} />
            {saysBounds(workflow) ? <Bounds element={workflow} /> : <p className="wr-muted">This workflow does not say yet when it starts and ends.</p>}
        </> },
        { id: 'scenarios', title: 'Scenarios',
            body: () => scenarios.length ? <Rail label="Scenarios" per={3.2}>{scenarios.map((item, index) => (
                <ExploreTile key={item.id} index={index} title={item.name} meta={`${scenarioKind(item)} · ${count(catalog.path(item.id).steps.length, 'step')}`} image={cover(item)} glyph={GLYPHS.scenario} onOpen={() => go({ ...address, scenario: item.id })} />
            ))}</Rail> : <p className="wr-muted">No scenario describes this workflow yet.</p>,
            under: scenarios.map(item => ({ id: item.id, title: item.name, address: { ...address, scenario: item.id }, body: () => <ScenarioView {...shared} workflow={workflow} scenario={item} address={address} /> })) },
        { id: 'relations', title: 'Relations', body: relations },
        propertiesPage(workflow),
    ] };
}

/** On a page of one subject, what belongs to another that shares the step is left out. */
const hiddenFor = (catalog: WorkCatalog, workflowId: string) => {
    const own = catalog.subjects.subjectsOf(workflowId);
    return (item: MemoElement) => own.length > 0 && catalog.subjects.subjects.some(subject => subject.id === item.owner && !own.includes(subject));
};

type PathStep = ReturnType<WorkCatalog['path']>['steps'][number];

/** `not endpointMet` as "unless endpoint met". */
const conditionText = (when: string) => { const [, not, name] = /^(not\s+)?(.*)$/.exec(when.trim())!; return `${not ? 'Unless' : 'If'} ${/^\w+$/.test(name) ? attributeLabel(name).toLowerCase() : name}`; };

/** What a step is made of and where it can lead back to: the parts and alternatives a scenario picked, or all it offers when nothing is picked. */
function stepNotes(item: PathStep, links: ReturnType<typeof stepLinks>, own: boolean): string[] {
    const names = (items: MemoElement[], last?: string) => listed(items.map(el => el.name), last).join('');
    const varied = item.children.filter(child => links.alternatives(child.id).length), plain = item.children.filter(child => !varied.includes(child));
    const included = own ? plain : plain.filter(child => item.chosen.includes(child));
    return [
        ...(included.length ? [`Includes ${names(included)}`] : []),
        ...varied.map(child => {
            const picked = links.alternatives(child.id).filter(option => item.chosen.includes(option));
            return own ? `${child.name}, one of: ${names(links.alternatives(child.id), 'or')}` : picked.length ? `${child.name}: ${names(picked)}` : `${child.name} not chosen yet`;
        }),
        ...item.back.map(({ to, when }) => `${when ? `${conditionText(when)}, go back to` : 'Goes back to'} “${links.title(to)}”`),
    ];
}

/** The steps of one scenario, as a diagram, tiles, a table or a tree. Another level is on its own page, linked from the workflow. */
function ScenarioView({ model, catalog, workflow, scenario, address, go, select, picture }: ViewProps & { workflow: MemoElement; scenario: MemoElement; address: Address }) {
    const links = useMemo(() => stepLinks(model), [model]);
    const path = catalog.path(scenario.id);
    const others = catalog.scenarios(workflow.id).filter(item => item !== scenario);
    const missing = missingStepFacts(path.steps.map(item => item.step), links);
    const hides = hiddenFor(catalog, workflow.id);
    const isOwn = (step: MemoElement) => step.id.startsWith(workflow.id + '::');
    return (
        <>
            <p className="wr-muted">{scenarioKind(scenario)} scenario</p>
            {scenario.doc && scenario.attributes.pathSummary && <Prose text={scenario.doc} />}
            <Bounds element={scenario} />
            {others.length > 0 && <div className="wr-others"><span>Other scenarios</span>{others.map(item => <button type="button" key={item.id} className="wr-case" onClick={() => go({ ...address, scenario: item.id })}>{item.name}</button>)}</div>}
            {!path.steps.length ? <p className="wr-muted">No steps yet.</p> : <FlowExplorer model={model} flowId={scenario.id} diagramType="ofd" title={scenario.name}
                summary={scenario.attributes.pathSummary || scenario.doc}
                steps={path.steps.map(item => ({ element: item.step, actors: item.actors, children: isOwn(item.step) ? item.children : item.children.filter(child => item.chosen.includes(child)), image: picture(item.step),
                    facts: <><StepFacts model={model} stepId={item.step.id} links={links} hides={hides} />{stepNotes(item, links, isOwn(item.step)).map(note => <small key={note}>{note}</small>)}</> }))}
                controls={path.controls} ordered={path.ordered} branching={path.branching} diagrams={path.diagrams}
                traceabilityNote={catalog.level === 'clinical' ? 'A clinical step says who performs it and what it uses, whatever system they have.' : 'A step is performed by people or by the system, which is a black box here.'}
                onSelectElement={select} />}
            {missing && <p className="wr-note">{missing}</p>}
        </>
    );
}

function Duties({ steps, select }: { steps: { step: MemoElement; title: string; systems?: MemoElement[]; actors?: MemoElement[]; functions: MemoElement[]; flows: MemoElement[] }[]; select: (id: string) => void }) {
    const button = (item: MemoElement, title = item.name) => <button type="button" key={item.id} className="wr-link" onClick={() => select(item.id)}>{title}</button>;
    return <Table columns={['Step', 'Performed by', 'Function']} rows={steps.map(({ step, title, systems, actors = [], functions, flows }) => ({ id: step.id, cells: [
        button(step, title), (systems ?? actors).map(item => item.name).join(', '),
        functions.length + flows.length ? listed((functions.length ? functions : flows).map(item => button(item))) : <span className="wr-muted">No function yet</span>,
    ] }))} />;
}

// ─── Functional: the steps the system performs, their functions, the parts ───

export function FunctionReader({ model, picture, actions }: ReaderProps) {
    const links = useMemo(() => stepLinks(model), [model]);
    const work = useMemo(() => systemWork(model), [model]);
    const tree = useMemo(() => functionParts(model), [model]);
    const openLevel = useOpenLevel();
    const { go, select, ...at } = useReaderNav();
    const book = { back: LEVELS.functional.title, onBack: () => go({}), go, actions };
    const chapter = work.useCases.find(item => item.useCase.id === at.group);
    const flow = work.flows.find(item => item.id === at.scenario);
    const flowList = (flows: MemoElement[], group?: string) => <Rail label="Functional flows" per={3.2}>{flows.map((item, index) => (
        <ExploreTile key={item.id} index={index} title={item.name} meta={count(work.path(item.id).steps.length, 'step')} image={picture(item)} glyph={GLYPHS.workflow} onOpen={() => go({ group, scenario: item.id })} />
    ))}</Rail>;
    const flowBody = (item: MemoElement) => () => {
        const path = work.path(item.id);
        return <FlowExplorer model={model} flowId={item.id} diagramType="ffd" title={item.name} summary={item.doc}
            steps={path.steps.map(step => ({ element: step.step, actors: step.actors, children: step.children, image: picture(step.step), facts: <StepFacts model={model} stepId={step.step.id} links={links} /> }))}
            ordered={path.ordered} branching={path.branching} diagrams={path.diagrams}
            traceabilityNote="Each step performs a function and is allocated to a part of the system."
            onSelectElement={select} />;
    };

    if (flow && !chapter) return <WorkBook key={flow.id} {...book} title={flow.name} at={{ scenario: flow.id, tab: at.tab }}
        chapters={[{ kind: 'Functional flow', element: flow, address: { scenario: flow.id }, pages: [{ id: 'flow', title: 'Flow', body: flowBody(flow) }, propertiesPage(flow)] }]} />;
    if (chapter) {
        const { useCase, steps, systems, functions, flows } = chapter;
        const branch = (fn: MemoElement, seen: ReadonlySet<string> = new Set()): DecompositionNode => ({
            id: fn.id, label: fn.name,
            children: seen.has(fn.id) ? [] : tree.parts(fn.id).map(part => branch(part, new Set([...seen, fn.id]))),
        });
        const missing = steps.filter(item => !item.functions.length && !item.flows.length).length;
        // A function that is already a part of another one listed is drawn there.
        const inside = (fn: MemoElement) => { const seen = new Set<string>(); for (let up = tree.parent(fn.id); up && !seen.has(up.id); up = tree.parent(up.id)) { if (functions.some(item => item.id === up!.id)) return true; seen.add(up.id); } return false; };
        return (
            <WorkBook key={useCase.id} {...book} title={useCase.name} at={{ group: useCase.id, scenario: flow?.id, tab: at.tab }} chapters={[{ kind: 'Functional analysis', element: useCase, address: { group: useCase.id }, pages: [
                { id: 'overview', title: 'Overview', body: () => <>
                    <About element={useCase} image={picture(useCase)} />
                    {missing > 0 && <p className="wr-muted">{count(missing, 'step')} {missing === 1 ? 'has' : 'have'} no function yet.</p>}
                    <Relations bands={[{ title: 'Operational use case', items: [useCase], onOpen: item => openLevel('operational', { group: item.id }) }]} />
                </> },
                { id: 'steps', title: 'Steps the system performs', body: () => steps.length ? <Duties steps={steps} select={select} /> : <p className="wr-muted">The system performs no step of this use case yet.</p> },
                functions.length > 0 && { id: 'functions', title: 'Functions', body: () => <DecompositionTree rootLabel={systems.map(item => item.name).join(', ') || 'The system'} onSelect={select} branches={functions.filter(fn => !inside(fn)).map(fn => branch(fn))} /> },
                flows.length > 0 && { id: 'flows', title: 'Functional flows', body: () => flowList(flows, useCase.id), under: flows.map(item => ({ id: item.id, title: item.name, address: { group: useCase.id, scenario: item.id }, body: flowBody(item) })) },
                propertiesPage(useCase),
            ] }]} />
        );
    }
    return (
        <Home actions={actions}><section className="wr-home" aria-label={LEVELS.functional.title}>
            <header className="wr-heading"><h1>{LEVELS.functional.title}</h1><p className="wr-lead">{LEVELS.functional.about}</p></header>
            {work.useCases.length > 0 && <Row title="Use cases" note={String(work.useCases.length)} per={4.25}>{work.useCases.map(({ useCase, steps, functions }, index) => (
                <ExploreTile key={useCase.id} index={index} title={useCase.name} image={picture(useCase)} glyph={GLYPHS.workflow} onOpen={() => go({ group: useCase.id })}
                    meta={steps.length ? `${count(steps.length, 'step')} · ${count(functions.length, 'function')}` : 'No step by the system yet'} />
            ))}</Row>}
            {work.uncalled.length > 0 && <Row title="Flows no step calls yet" note={String(work.uncalled.length)}>{flowList(work.uncalled)}</Row>}
        </section></Home>
    );
}

// ─── The page ────────────────────────────────────────────────────────────────

/** Opens a page of the reader from anywhere in the app. */
export function useOpenLevel() {
    const navigate = useNavigate();
    const setActiveMode = useModelStore(s => s.setActiveMode);
    const setActiveView = useModelStore(s => s.setActiveView);
    return (level: WorkLevel, address: Record<string, string | undefined> = {}) => {
        const query = new URLSearchParams(Object.entries(address).filter((entry): entry is [string, string] => !!entry[1])).toString();
        setActiveMode('diagram');
        setActiveView({ type: level });
        navigate(`/${level}${query ? `?${query}` : ''}`);
    };
}

/** `/clinical`, `/operational` and `/functional`: each level on its own page, with one design. */
export function WorkReaderPage({ level }: { level: WorkLevel }) {
    const model = useModelStore(s => s.model);
    const setActiveMode = useModelStore(s => s.setActiveMode);
    const setActiveView = useModelStore(s => s.setActiveView);
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const { modeling, groups } = useToolMenu();
    const assets = useProjectAssets();
    const pictures = useMemo(() => new Map(assets.filter(a => a.folder === 'clinical').map(a => [a.name.replace(/\.[^.]+$/, ''), a.url])), [assets]);
    const picture = (el: MemoElement) => pictures.get(el.attributes.providedId ?? '') ?? pictures.get(el.shortId ?? '') ?? resolveElementImageUrl(model, el.id) ?? undefined;
    const has = useMemo(() => {
        if (!model) return undefined;
        const filled = (at: 'clinical' | 'operational') => { const found = workCatalog(model, at); return found.useCases.length + found.workflows.length > 0; };
        const work = systemWork(model);
        return { clinical: filled('clinical'), operational: filled('operational'), functional: work.useCases.length + work.flows.length > 0 };
    }, [model]);

    const tool = level === 'functional' ? groups.flatMap(group => group.apps).find(app => app.id === 'functions') : modeling.find(item => item.id === level);
    function edit() {
        const artifactId = params.get('scenario') ?? params.get('workflow') ?? params.get('group') ?? undefined;
        if (level === 'functional' || !artifactId) { tool?.onLaunch(); return; }
        setActiveMode('diagram');
        setActiveView({ type: 'pathway', layer: 'operational', work: level, artifactId });
        navigate(`/method/operational?work=${level}&artifact=${encodeURIComponent(artifactId)}`);
    }
    function goSystem(nodeId: string) {
        setActiveMode('diagram');
        setActiveView({ type: 'explore', nodeId });
        navigate(`/explore?node=${encodeURIComponent(nodeId)}`);
    }
    const system = useMemo(() => { const roots = model ? exploreRoots(model) : []; return roots.find(root => root.bucket === 'sos') ?? roots[0]; }, [model]);

    const actions = <div className="wr-actions">
        {system && <button type="button" className="wr-ghost" onClick={() => goSystem(system.targetId)}>Explore system →</button>}
        {tool && <button type="button" className="wr-edit" onClick={edit}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="5" rx="1" /><rect x="14" y="16" width="7" height="5" rx="1" /><path d="M6.5 8v10.5H14" /></svg>
            {LEVELS[level].edit}
        </button>}
    </div>;

    return (
        <>
            <WorkbenchToolbar />
            <main className="wr-main" data-testid={`${level}-reader-page`}>
                {!model || !has?.[level] ? <Home actions={actions}><section className="wr-home"><h1>{LEVELS[level].title}</h1><p className="wr-lead">{LEVELS[level].empty}</p></section></Home>
                    : level === 'functional' ? <FunctionReader model={model} picture={picture} actions={actions} />
                        : <WorkflowReader key={level} model={model} picture={picture} level={level} actions={actions} />}
            </main>
        </>
    );
}
