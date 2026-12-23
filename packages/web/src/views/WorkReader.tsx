import { Fragment, lazy, Suspense, useMemo, useState, type ReactNode } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import type { MemoElement, MemoModelDTO } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { WorkbenchToolbar } from '../components/WorkbenchToolbar';
import { useToolMenu } from '../components/ToolsAppLauncher';
import { FlowExplorer } from '../components/ui/FlowExplorer';
import { Table, TableLink, TileList, ViewSwitch, type TileItem, type TreeItem } from '../components/TileViews';
import { useTileView } from '../lib/tile-view';
import { GLYPHS, Glyph } from '../components/ui/Cards';
import { BookChapter, BookContents, BookFrame, BookTurn } from '../components/ui/BookFrame';
import { SearchField } from '../components/ui/Controls';
import { FilterRow, FilterSection } from '../components/ui/FilterSection';
import { Rail } from '../components/ui/Rail';
import { Shelf } from '../components/ui/Shelf';
import { LiveDiagramEmbed } from '../components/memo-markdown/LiveDiagramEmbed';
import { PageSection, PageStats, RelationTables, type PageStat, type RelationGroup, type RelationRow } from '../components/ui/PageSections';
import { DecompositionTree, type DecompositionNode } from '../components/ui/DecompositionTree';
import { resolveElementImageUrl, useProjectAssets } from '../lib/explore-images';
import { exploreRoots } from '../lib/hierarchy-explore';
import { LEVEL_NAMES } from '../view-routes';
import { functionParts, kindLabel, levelLabel, refinedSteps, stepOpenings, systemWork, useCaseDiagram, workCatalog, workFacts, type Feature, type StepUse, type WorkCatalog, type WorkLevel } from '../lib/work-levels';
import { StepFacts, effortText, missingStepFacts, usedType } from '../components/StepFacts';
import { attributeLabel, ontologyLabel } from '../lib/ontology-labels';
import { stepLinks } from '../lib/operational-steps';
import './work-reader.css';
import './operational-pages.css';

const PageExplorer = lazy(() => import('../components/PageExplorer'));

const LEVELS: Record<WorkLevel, { title: string; about: string; empty: string; edit: string }> = {
    clinical: {
        title: LEVEL_NAMES.clinical,
        about: 'Clinical procedures with their workflows, scenarios and steps, independent of any system.',
        empty: 'No clinical procedure or clinical use case is defined in this model.',
        edit: 'Clinical Procedures Explorer',
    },
    operational: {
        title: LEVEL_NAMES.operational,
        about: 'Operational use cases with their workflows, scenarios and steps. The system is a performer, seen as a black box.',
        empty: 'No operational use case is defined in this model.',
        edit: 'Operational Use Case Explorer',
    },
    functional: {
        title: LEVEL_NAMES.functional,
        about: 'Functional flows with their scenarios and steps, and the system functions they perform.',
        empty: 'No functional flow is defined in this model, and the system performs no operative step.',
        edit: 'Function Explorer',
    },
};

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const plural = (label: string) => label.endsWith('s') ? label : /[^aeiou]y$/.test(label) ? `${label.slice(0, -1)}ies` : `${label}s`;
const unique = (items: (MemoElement | undefined)[]) => [...new Map(items.flatMap(item => item ? [[item.id, item] as const] : [])).values()];
const listed = (items: ReactNode[], last = 'and') => items.flatMap((item, i) => i === 0 ? [item] : [i === items.length - 1 ? ` ${last} ` : ', ', item]);
const scenarioKind = (item: MemoElement) => attributeLabel(item.attributes.scenarioKind?.split('::').at(-1) || 'nominal');

/** The sentence that opens a description. */
const opening = (text?: string) => text?.split(/\n\s*\n/)[0].replace(/\s*\n\s*/g, ' ').trim().match(/^.*?[.!?](?=\s|$)/)?.[0] ?? text?.trim();

const BOUNDS = ['trigger', 'preCondition', 'successOutcome', 'expectedResult', 'postCondition'] as const;
const saysBounds = (element: MemoElement) => BOUNDS.some(key => element.attributes[key]);

// ─── The parts every page is made of ─────────────────────────────────────────

/** A description as the author wrote it: blank lines separate paragraphs. */
function Prose({ text }: { text?: string }) {
    const paragraphs = (text ?? '').split(/\n\s*\n/).map(part => part.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);
    return <>{paragraphs.map((part, i) => <p key={i} className="wr-lead">{part}</p>)}</>;
}

/** Where the work begins and ends, one section for each condition the element states. */
function Bounds({ element }: { element: MemoElement }) {
    return <>{BOUNDS.filter(key => element.attributes[key]).map(key => (
        <PageSection key={key} title={attributeLabel(key)}><p className="wr-text">{element.attributes[key]}</p></PageSection>
    ))}</>;
}

interface Address { subject?: string; group?: string; workflow?: string; scenario?: string; tab?: string;
    /** The list a page opens at. */
    show?: string }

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
                        active={c === sheet.c} expanded={(unfolded ?? sheet.c) === c} onToggle={() => c === sheet.c ? setUnfolded((unfolded ?? sheet.c) === c ? -1 : c) : read(chapter.address)}
                        sections={sheets.filter(item => item.c === c && item.own).map(item => ({ id: item.page.id, number: item.p + 1, title: item.title, current: item.page === sheet.page, onOpen: () => read(item.address) }))} /></div>
                ))}</BookContents>
                <article key={index} className="book-page"><div className="book-sheet">
                    <header>
                        <div><small>{sheet.chapter.kind} · Chapter {String(sheet.c + 1).padStart(2, '0')}</small><h2>{sheet.chapter.element.name}</h2></div>
                        <button type="button" onClick={() => select(sheet.address.scenario ?? sheet.chapter.element.id)}>Open element</button>
                    </header>
                    <div className="book-heading"><h1><span>{sheet.c + 1}.{sheet.p + 1}</span> {sheet.title}</h1></div>
                    <div className="wr-page wr-sheet">{sheet.body()}</div>
                    <BookTurn previous={turn(sheets[index - 1])} next={turn(sheets[index + 1])} />
                </div></article>
            </div>}
        </BookFrame>
    );
}

/** What opens a page: its numbers, then what the element is, beside its picture. `also`: what is the same thing and says more. */
function About({ element, also, image, children }: { element: MemoElement; also?: MemoElement; image?: Picture; children?: ReactNode }) {
    const goalStatement = element.attributes.goalStatement ?? also?.attributes.goalStatement;
    const said = goalStatement && element.name.trim().toLowerCase() !== goalStatement.replace(/\.$/, '').trim().toLowerCase() && !element.doc?.includes(goalStatement);
    return (
        <>{children}<div className={`wr-hero${image ? ' wr-hero--picture' : ''}`}>
            <div className="wr-hero-copy">{said && <p className="wr-lead">{goalStatement}</p>}<Prose text={element.doc} />{also !== element && <Prose text={also?.doc} />}</div>
            {image && <figure className="wr-figure"><img src={image.src} alt={image.of.name} />{image.of !== element && <figcaption>{image.of.name}</figcaption>}</figure>}
        </div></>
    );
}

interface Picture { src: string; of: MemoElement }
/** An element's own picture, or that of the nearest wider use case, which the page then names. */
function pictureFor({ catalog, picture }: Pick<ViewProps, 'catalog' | 'picture'>, element: MemoElement): Picture | undefined {
    const own = picture(element);
    if (own) return { src: own, of: element };
    let at = catalog.useCases.includes(element) ? catalog.generalOf(element.id) : unique(catalog.subjects.workflowsOf(element).flatMap(item => catalog.uses(item.id)));
    for (const seen = new Set<string>(); at.length; at = unique(at.flatMap(item => catalog.generalOf(item.id)))) {
        for (const of of at) { const src = picture(of); if (src) return { src, of }; }
        if (at.every(item => seen.has(item.id))) return undefined;
        at.forEach(item => seen.add(item.id));
    }
    return undefined;
}

/** One row of tiles or one table under a heading that folds. */
function Row({ title, note, per, children }: { title: string; note?: string; per?: number; children: ReactNode }) {
    const [open, setOpen] = useState(true);
    return <Shelf title={title} note={note} open={open} onToggle={() => setOpen(!open)}>{per ? <Rail label={title} per={per}>{children}</Rail> : children}</Shelf>;
}

interface Entry { element: MemoElement; meta?: string; image?: string; cells?: ReactNode[]; onOpen: () => void; under?: () => TreeItem[] }
const asTile = ({ element, ...entry }: Entry, row?: ReactNode[]): TileItem => ({ id: element.id, title: element.name, element, ...entry, row });

/** The things a page lists. The switch stands over them, or in the heading of the section they are in. */
function Listing({ rows, glyph, columns, empty, label = columns[0], heading }: { rows: Entry[]; glyph: string; columns: string[]; empty: string; label?: string; heading?: string }) {
    const [view, setView] = useTileView('lists');
    const list = rows.length ? <TileList view={view} label={label} glyph={glyph} columns={columns} items={rows.map(row => asTile(row))} /> : <p className="wr-muted">{empty}</p>;
    const views = rows.length > 0 && <ViewSwitch value={view} onChange={setView} />;
    return heading ? <PageSection title={heading} count={rows.length} actions={views}>{list}</PageSection> : <>{views && <div className="wr-view-bar">{views}</div>}{list}</>;
}

/** What is under a use case, a procedure or a workflow in the explorer: how it is carried out, down to the scenarios. */
export function underOf(catalog: WorkCatalog, go: Go, from: Address = {}) {
    const scenarios = (workflow: MemoElement, at: Address) => (): TreeItem[] => catalog.scenarios(workflow.id).map(item => ({ id: item.id, title: item.name, element: item, onOpen: () => go({ ...at, scenario: item.id }) }));
    const workflows = (items: MemoElement[], at: Address): TreeItem[] => items.map(item => ({ id: item.id, title: item.name, element: item, onOpen: () => go({ ...at, workflow: item.id }), under: scenarios(item, { ...at, workflow: item.id }) }));
    return (item: MemoElement): (() => TreeItem[]) | undefined => {
        if (catalog.subjects.subjects.includes(item)) return () => workflows(catalog.subjects.workflowsOf(item), { subject: item.id });
        if (catalog.useCases.includes(item)) return () => workflows(catalog.realizedBy(item.id), { group: item.id });
        if (catalog.workflows.includes(item)) return scenarios(item, { ...from, workflow: item.id });
        return undefined;
    };
}

/** What a level's tree starts from: all that its first page lists. */
export function workRoots(catalog: WorkCatalog): { element: MemoElement; address: Address }[] {
    const { subjects, subjectsOf } = catalog.subjects;
    const bare = unique(catalog.groups.flatMap(group => group.cases)).filter(item => !subjects.includes(item) && !catalog.realizedBy(item.id).some(workflow => subjectsOf(workflow.id).length));
    return [...subjects.map(element => ({ element, address: { subject: element.id } })), ...bare.map(element => ({ element, address: { group: element.id } })),
        ...catalog.unlinked.filter(item => !subjectsOf(item.id).length).map(element => ({ element, address: { workflow: element.id } }))];
}

/** Things related to the page's element in one way. `steps`: the steps that make the relation, by element id. */
interface Related { group?: string; items: MemoElement[]; relation: string; direction: RelationRow['direction']; steps?: (id: string) => string | undefined }

/** One table for each kind of thing, in the order given. A thing related twice in the same way is listed once. */
function relationGroups(model: MemoModelDTO, related: readonly Related[]): RelationGroup[] {
    const groups = new Map<string, RelationGroup>(), { carriedBy } = workCatalog(model);
    for (const { group, items, relation, direction, steps } of related) for (const found of items) {
        // A procedure is the use case it carries out: it is named once, and its workflow is already linked to it.
        const carrier = carriedBy(found.id), item = carrier ?? found;
        if (carrier && carrier !== found && relation === 'realizesUseCase') continue;
        const label = group ?? plural(kindLabel(model, item.kind)), relLabel = ontologyLabel(model.registries, relation);
        const at = groups.get(label) ?? { type: label, label, rows: [] }, id = `${relLabel}:${direction}:${item.id}`;
        if (!at.rows.some(row => row.id === id)) at.rows.push({ id, relLabel, direction, peerId: item.id, peerName: item.name, peerKind: item.kind, peerShortId: item.shortId, steps: steps?.(item.id) });
        groups.set(label, at);
    }
    return [...groups.values()];
}

/** The links the model states on the element itself, past the steps a scenario performs. */
function ownRelations(model: MemoModelDTO, id: string): Related[] {
    const links = model.relationships.flatMap(edge => {
        const direction = edge.sourceId === id ? 'outgoing' as const : 'incoming' as const, other = model.elements[direction === 'outgoing' ? edge.targetId : edge.sourceId];
        return (edge.sourceId === id || edge.targetId === id) && other && edge.type !== 'performs' ? [{ items: [other], relation: edge.type, direction }] : [];
    });
    // The language's plain dependency says nothing when the model also says what the link means.
    return links.filter(link => link.relation !== 'dependency' || !links.some(other => other !== link && other.relation !== 'dependency' && other.items[0] === link.items[0]));
}

type Facts = ReturnType<typeof workFacts>;
/** Who takes part, which systems and what is used, each with the steps that say so. */
function stepRelations(facts: Facts): Related[] {
    const of = (group: string, uses: StepUse[], relation: string, direction: RelationRow['direction']): Related => ({ group, items: uses.map(item => item.element), relation, direction,
        steps: id => uses.find(item => item.element.id === id)?.steps.map(step => step.name).join(', ') });
    return [of('People', facts.people, 'performs', 'incoming'), of('Systems', facts.systems, 'performs', 'incoming'), of('Instruments', facts.instruments, 'uses', 'outgoing')];
}

/** Opens at the list the address names, such as the people. */
function RelationList(props: Omit<Parameters<typeof RelationTables>[0], 'shown'>) {
    const shown = useSearchParams()[0].get('show') ?? undefined;
    return <RelationTables key={shown} shown={shown} {...props} />;
}

const relationsPage = (model: MemoModelDTO, related: Related[], open: (item: MemoElement) => void, also?: ReactNode): Page => ({ id: 'relations', title: 'Relations', body: () => <>
    <RelationList groups={relationGroups(model, related)} onOpen={id => open(model.elements[id])} empty="No relation is specified." />
    {also && <div className="wr-others">{also}</div>}
</> });

/** Where a use case is read: as the procedure that is its one carrier, or on its own page when it groups others. */
const useCaseAddress = (catalog: WorkCatalog, useCase: MemoElement): Address => {
    const subject = catalog.carriedBy(useCase.id);
    return subject ? { subject: subject.id } : { group: useCase.id };
};

/** Where an element is read: its own page at its level, or for a step the scenario it is in. */
export function pageOf(model: MemoModelDTO, item: MemoElement): [WorkLevel, Address] | undefined {
    for (const level of ['clinical', 'operational'] as const) {
        const catalog = workCatalog(model, level);
        if (catalog.subjects.subjects.includes(item)) return [level, { subject: item.id }];
        if (catalog.useCases.includes(item)) return [level, useCaseAddress(catalog, item)];
        if (catalog.workflows.includes(item)) return [level, { workflow: item.id }];
        const workflow = catalog.workflowOf(item.id);
        const scenario = workflow && catalog.scenarios(workflow.id).find(found => found === item || catalog.path(found.id).steps.some(({ step }) => step === item));
        if (scenario) return [level, { workflow: workflow.id, scenario: scenario.id }];
    }
    return systemWork(model).flows.includes(item) ? ['functional', { workflow: item.id }] : undefined;
}

/** Opens a related thing on its page; one without a page opens in the model. */
function opener({ model, level, go, select, openLevel }: { model: MemoModelDTO; level: WorkLevel } & Pick<ViewProps, 'go' | 'select' | 'openLevel'>) {
    return (item: MemoElement) => {
        const [at, address] = pageOf(model, item) ?? [];
        if (!at) select(item.id); else if (at === level) go(address!); else openLevel(at, { ...address });
    };
}

/** Every attribute the model gives the element. `also`: what is the same thing, such as the use case a procedure carries out. */
function propertiesPage(element: MemoElement, also?: MemoElement): Page {
    const rows = [['Type', attributeLabel(element.kind)], ['Id', element.shortId ?? ''], ...Object.entries({ ...also?.attributes, ...element.attributes })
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
    const shared: ViewProps = { model, level, catalog, go, select, openLevel, picture: pictureOf };
    // What the reader opened, then the workflows that say how it is done.
    if (group && !subject && catalog.carriedBy(group.id)) return <Navigate replace to={{ search: new URLSearchParams({ subject: catalog.carriedBy(group.id)!.id }).toString() }} />;
    const top = subject ?? group ?? workflow;
    if (!top) return <Home actions={actions}><LevelHome {...shared} /></Home>;
    const from: Address = subject ? { subject: subject.id } : group ? { group: group.id } : {};
    const workflows = unique([...(subject ? subjects.workflowsOf(subject) : group ? catalog.realizedBy(group.id).filter(item => !subjects.subjectsOf(item.id).length) : []), workflow]);
    const chapters = [
        ...(subject ? [subjectChapter(shared, subject, workflows)] : group ? [useCaseChapter(shared, group)] : []),
        ...workflows.map(item => workflowChapter(shared, item, from, !subject && !group)),
    ];
    return <WorkBook key={top.id} title={top.name} back={LEVELS[level].title} onBack={() => go({})} chapters={chapters} go={go} actions={actions}
        at={{ ...from, workflow: workflow?.id, scenario: scenario?.id, tab: at.tab }} />;
}

interface ViewProps { model: MemoModelDTO; level: WorkLevel; catalog: WorkCatalog; go: Go; select: (id: string) => void; openLevel: ReturnType<typeof useOpenLevel>; picture: ReaderProps['picture'] }

/** The first page of a level, as wide as the Home page. */
function Home({ actions, children }: { actions?: ReactNode; children: ReactNode }) {
    return <div className="el-page op-page"><div className="el-content wr-page">
        {actions && <nav className="wr-topnav" aria-label="Page">{actions}</nav>}
        {children}
    </div></div>;
}

/** The name of a level, and the switch between its views. The switch stands in the heading, so nothing below moves it. */
function LevelHeading({ level, children }: { level: WorkLevel; children: ReactNode }) {
    return <header className="wr-heading"><div className="wr-heading-row"><h1>{LEVELS[level].title}</h1>{children}</div><p className="wr-lead">{LEVELS[level].about}</p></header>;
}

/** One thing a level lists: a use case, or what carries it out, such as a procedure. */
interface Listed { element: MemoElement; useCase?: MemoElement; address: Address; meta: string }

/** The first page of a level: how the use cases relate, then one row of tiles or one table for each group of them. */
function LevelHome({ model, catalog, go, picture }: ViewProps) {
    const { level, groups, unlinked, subjects } = catalog;
    const [query, setQuery] = useState('');
    const [params, setParams] = useSearchParams();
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
        // One that others can include is no kind of them, so it stands apart, as it does under the tree.
        const other = subjects.subjects.filter(item => !placed.has(item.id)), included = other.filter(item => catalog.useCases.includes(item));
        if (included.length) list.push({ heading: undefined, title: ontologyLabel(model.registries, 'includesStep'), entries: included.map(item => asSubject(item)) });
        const rest = [...other.filter(item => !included.includes(item)).map(item => asSubject(item)),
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
    const trees = catalog.roots.filter(item => catalog.members(item.id).length);
    const views = ['tiles', 'table', 'explorer', ...(trees.length ? ['diagram' as const] : [])] as const;
    const [last, keep] = useTileView<typeof views[number]>(level, views, trees.length ? 'diagram' : 'tiles');
    const mode = views.find(item => item === params.get('view')) ?? last;
    const setMode = (value: typeof mode) => { keep(value); setParams({ view: value }); };
    const under = underOf(catalog, go);
    return (
        <section className="wr-home" aria-label={LEVELS[level].title}>
            <LevelHeading level={level}><ViewSwitch views={views} value={mode} onChange={setMode} /></LevelHeading>
            {mode !== 'diagram' && <div className="op-tools"><SearchField value={query} onChange={setQuery} placeholder={kind ? `Search ${plural(kind).toLowerCase()}` : 'Search use cases'} /></div>}
            {mode === 'diagram' ? trees.map(item => <UseCaseTree key={item.id} model={model} catalog={catalog} useCase={item} go={go} />) : <>
            {filters.map(filter => { const ids = [...filter.values.keys()]; return (
                <FilterSection key={filter.title} things={filter.title.toLowerCase()} chosen={ids.filter(id => chosen.has(id)).length} onShowAll={() => setChosen(new Set([...chosen].filter(id => !ids.includes(id))))}>
                    {[...filter.values.values()].sort((a, b) => a.item.name.localeCompare(b.item.name)).map(({ item, count: number }) => <FilterRow key={item.id} label={item.name} count={number} checked={chosen.has(item.id)} onToggle={() => toggle(item.id)} />)}
                </FilterSection>
            ); })}
            {shown.map(row => <Row key={row.title} title={row.title} note={row.kept.length === row.entries.length ? String(row.entries.length) : `${row.kept.length} of ${row.entries.length}`}>
                <TileList view={mode} label={row.title} per={4.25} glyph={GLYPHS.workflow} columns={[kind ?? levelLabel(model, level, 'useCase'), ...(kind ? titles : ['Description']), plural(levelLabel(model, level, 'scenario'))]} items={row.kept.map(({ element, useCase, address, meta }) => {
                    const isSubject = subjects.subjects.includes(element), workflows = isSubject ? subjects.workflowsOf(element) : useCase ? catalog.realizedBy(useCase.id) : [element];
                    const opens = (item: MemoElement, to: Address) => <TableLink onOpen={() => go(to)}>{item.name}</TableLink>;
                    return asTile({ element, meta, image: picture(element), under: under(element), onOpen: () => go(address) }, [
                        opens(element, address),
                        ...(kind ? titles.map(title => isSubject && own(element).find(feature => feature.title === title)?.values.map(value => value.name).join(', ')) : [element.attributes.goalStatement || opening(element.doc)]),
                        workflows.reduce((sum, item) => sum + catalog.scenarios(item.id).length, 0),
                    ]);
                })} />
            </Row>)}
            {!shown.length && <p className="op-note">Nothing matches. <button type="button" className="op-link" onClick={() => { setQuery(''); setChosen(new Set()); }}>Show all</button></p>}
            </>}
            {level === 'clinical' && <p className="wr-note">Conceptual architecture model derived from the MEMO model; not a clinical protocol.</p>}
        </section>
    );
}

function WorkflowList({ model, catalog, items, picture, open, go }: { model: MemoModelDTO; go: Go; catalog: WorkCatalog; items: MemoElement[]; picture: ReaderProps['picture']; open: (item: MemoElement) => void }) {
    return <Listing heading={plural(levelLabel(model, catalog.level, 'workflow'))} glyph={GLYPHS.workflow} columns={[levelLabel(model, catalog.level, 'workflow'), plural(levelLabel(model, catalog.level, 'scenario')), plural(levelLabel(model, catalog.level, 'useCase')), 'Description']} empty="No workflow is specified."
        rows={items.map(item => {
            const scenarios = catalog.scenarios(item.id).length, reused = catalog.composes(item.id).length;
            return { element: item, image: picture(item), onOpen: () => open(item), under: underOf(catalog, go)(item), meta: [count(scenarios, 'scenario'), reused && `reused by ${reused}`].filter(Boolean).join(' · '),
                cells: [scenarios, catalog.uses(item.id).length, opening(item.doc)] };
        })} />;
}

/** What has a workflow, such as a procedure. The table compares them by what their kind declares. */
function SubjectList({ model, catalog, items, picture, open, go }: Pick<ViewProps, 'model' | 'catalog' | 'picture' | 'go'> & { items: MemoElement[]; open: (item: MemoElement) => void }) {
    const { features, isWorkflowFeature, workflowsOf } = catalog.subjects;
    const own = (item: MemoElement) => features(item).filter(feature => !isWorkflowFeature(feature));
    const titles = [...new Set(items.flatMap(item => own(item).filter(feature => feature.values.length).map(feature => feature.title)))];
    return <Listing heading={plural(kindLabel(model, items[0].kind))} glyph={GLYPHS.workflow} columns={[kindLabel(model, items[0].kind), ...titles]} empty="None specified."
        rows={items.map(item => ({ element: item, image: picture(item), onOpen: () => open(item), under: underOf(catalog, go)(item), meta: own(item).find(feature => feature.values.length)?.values.map(value => value.name).join(', ') ?? count(workflowsOf(item).length, 'workflow'),
            cells: titles.map(title => own(item).find(feature => feature.title === title)?.values.map(value => value.name).join(', ')) }))} />;
}

/** How a workflow can go: its scenarios, each on its own page. */
function ScenarioList({ model, catalog, go, picture, workflow, address }: ViewProps & { workflow: MemoElement; address: Address }) {
    const label = (what: 'scenario' | 'step') => levelLabel(model, catalog.level, what);
    return <Listing heading={plural(label('scenario'))} glyph={GLYPHS.scenario} columns={[label('scenario'), attributeLabel('scenarioKind'), plural(label('step'))]} empty="No scenario is specified." rows={catalog.scenarios(workflow.id).map(item => {
        const { steps } = catalog.path(item.id);
        return { element: item, image: [item, ...steps.map(found => found.step)].map(picture).find(Boolean) ?? picture(workflow), meta: `${scenarioKind(item)} · ${count(steps.length, 'step')}`, cells: [scenarioKind(item), steps.length], onOpen: () => go({ ...address, scenario: item.id }) };
    })} />;
}

function CapabilityList({ items, picture, select }: Pick<ViewProps, 'picture' | 'select'> & { items: MemoElement[] }) {
    return <Listing glyph={GLYPHS.capability} columns={['Capability', 'Description']} empty="" rows={items.map(item => ({ element: item, image: picture(item), meta: item.doc, cells: [item.doc], onOpen: () => select(item.id) }))} />;
}

/** The use cases below one, as a system's Breakdown shows its parts. Each opens its page. What they can include is no kind of them, so it stands apart. */
function UseCaseTree({ model, catalog, useCase, go }: { model: MemoModelDTO; catalog: WorkCatalog; useCase: MemoElement; go: Go }) {
    const { members, carriedBy } = catalog, named = (item: MemoElement) => (carriedBy(item.id) ?? item).name;
    const node = (item: MemoElement): DecompositionNode => {
        const below = members(item.id);
        return { id: item.id, label: named(item), children: below.map(child => ({ id: child.id, label: named(child), meta: members(child.id).length ? [count(members(child.id).length, kindLabel(model, members(child.id)[0].kind).toLowerCase())] : undefined })) };
    };
    const shown = members(useCase.id), all = [useCase, ...shown, ...shown.flatMap(item => members(item.id))];
    const optional = unique(all.flatMap(item => catalog.includes(item.id))).filter(item => !all.includes(item));
    const open = (id: string) => go(useCaseAddress(catalog, model.elements[id]));
    return <div className="wr-tree">
        <DecompositionTree rootLabel={useCase.name} rootId={useCase.id} branches={shown.map(node)} onSelect={open} />
        {!!optional.length && <p className="wr-optional"><span>{ontologyLabel(model.registries, 'includesStep')}</span>{optional.map(item => <button type="button" key={item.id} className="dt-parent" onClick={() => open(item.id)}>{named(item)}</button>)}</p>}
    </div>;
}

const diagramPage = ({ model, catalog, go }: ViewProps, element: MemoElement): Page | undefined => {
    if (catalog.members(element.id).length) return { id: 'diagram', title: 'Use case tree', body: () => <UseCaseTree model={model} catalog={catalog} useCase={element} go={go} /> };
    const diagram = useCaseDiagram(model, element.id);
    return diagram && { id: 'diagram', title: 'Use case diagram', body: () => <>
        <Prose text={diagram.description} />
        <LiveDiagramEmbed diagramRef={diagram.id} model={model} options={{ height: '440', caption: 'false' }} />
    </> };
};

/** A use case, and the use cases it is a kind of, those that are a kind of it and those it can include. */
const useCaseRelations = (catalog: WorkCatalog, useCase: MemoElement): Related[] => [
    { items: catalog.generalOf(useCase.id), relation: 'specialization', direction: 'outgoing' },
    { items: catalog.kindsOf(useCase.id), relation: 'specialization', direction: 'incoming' },
    { items: catalog.includes(useCase.id), relation: 'includesStep', direction: 'outgoing' },
];

/** A use case and the more general ones it specializes. */
const aboveOf = (catalog: WorkCatalog, item: MemoElement, seen: Set<string> = new Set()): MemoElement[] => seen.has(item.id) ? [] : (seen.add(item.id), [item, ...catalog.generalOf(item.id).flatMap(parent => aboveOf(catalog, parent, seen))]);
/** What the model states on a use case besides what the use case relations say. */
const otherUseCaseLinks = (model: MemoModelDTO, id: string) => ownRelations(model, id).filter(link => !/^(specialization|includesStep)$/.test(link.relation));

function useCaseChapter(shared: ViewProps, group: MemoElement): Chapter {
    const { model, catalog, go, select, picture } = shared;
    const below = (item: MemoElement, seen: Set<string> = new Set()): MemoElement[] => seen.has(item.id) ? [] : (seen.add(item.id), [item, ...catalog.kindsOf(item.id).flatMap(child => below(child, seen))]);
    const all = below(group);
    const workflows = unique(all.flatMap(item => catalog.realizedBy(item.id)));
    const subjects = unique([...all.filter(item => catalog.subjects.subjects.includes(item)), ...workflows.flatMap(item => catalog.subjects.subjectsOf(item.id))]);
    const loose = workflows.filter(item => !catalog.subjects.subjectsOf(item.id).length);
    const capabilities = unique([...all, ...aboveOf(catalog, group)].flatMap(item => catalog.capabilitiesFor(item.id)));
    return { kind: kindLabel(model, group.kind), element: group, address: { group: group.id }, pages: [
        { id: 'overview', title: 'Overview', body: () => <>
            <About element={group} image={pictureFor(shared, group)}>{workflows.length > 0 && <WorkNumbers {...shared} facts={workFacts(model, catalog, workflows)} workflows={workflows} address={{ group: group.id }} />}</About>
            {[...new Set(subjects.map(item => item.kind))].map(kind => <SubjectList key={kind} {...{ model, catalog, picture, go }} items={subjects.filter(item => item.kind === kind)} open={item => go({ subject: item.id })} />)}
            {loose.length > 0 && <WorkflowList {...{ model, catalog, picture, go }} items={loose} open={item => go({ ...(catalog.realizedBy(group.id).includes(item) ? { group: group.id } : {}), workflow: item.id })} />}
            <Bounds element={group} />
            {!workflows.length && <p className="wr-muted">No workflow realizes this use case.</p>}
        </> },
        diagramPage(shared, group),
        capabilities.length > 0 && { id: 'capabilities', title: 'Capabilities', body: () => <CapabilityList {...{ picture, select }} items={capabilities} /> },
        relationsPage(model, [...useCaseRelations(catalog, group), ...stepRelations(workFacts(model, catalog, workflows)),
            ...otherUseCaseLinks(model, group.id)], opener(shared)),
        propertiesPage(group),
    ] };
}

/** How long the steps take together, and how many of them say so. */
function totalTime(model: MemoModelDTO, times: readonly (string | undefined)[]): { value: string; note: string } | undefined {
    const stated = times.flatMap(time => effortText(model, { time }).time ?? []);
    if (!stated.length) return undefined;
    const parts = stated.map(time => /^([\d.]+) (\S+)$/.exec(time));
    const unit = parts[0]?.[2];
    const value = parts.every(part => part && part[2] === unit) ? `${parts.reduce((total, part) => total + Number(part![1]), 0)} ${unit}` : listed(stated).join('');
    return { value, note: stated.length === times.length ? attributeLabel('expectedDuration') : `${attributeLabel('expectedDuration')}, ${stated.length} of ${count(times.length, 'step')}` };
}

/** The most demanding step, by the order the ontology gives the values, and how many steps say. */
function hardest(model: MemoModelDTO, values: readonly (string | undefined)[]): { value: string; said: number } | undefined {
    const said = values.filter((value): value is string => !!value);
    const rank = (value: string) => model.enumerations?.find(item => item.name === value.split('::').at(-2))?.literals.indexOf(value.split('::').at(-1)!) ?? -1;
    const top = [...said].sort((a, b) => rank(b) - rank(a))[0];
    return top ? { value: attributeLabel(effortText(model, { difficulty: top }).difficulty!), said: said.length } : undefined;
}

/** What the work takes: how many of each, and how long and how difficult it is where the steps say so. */
function WorkNumbers({ model, catalog, go, facts, workflows, address }: Pick<ViewProps, 'model' | 'catalog' | 'go'> & { facts: Facts; workflows: readonly MemoElement[]; address: Address }) {
    const time = totalTime(model, facts.times), difficulty = hardest(model, facts.difficulties), steps = facts.times.length;
    const scenarios = workflows.reduce((sum, item) => sum + catalog.scenarios(item.id).length, 0);
    const first = facts.scenario && workflows.find(item => catalog.scenarios(item.id).includes(facts.scenario!));
    const within = (item: MemoElement): Address => ({ ...address, workflow: item.id });
    const named = (what: 'step' | 'scenario', n: number) => { const label = levelLabel(model, catalog.level, what); return n === 1 ? label : plural(label); };
    const used = (label: string, items: StepUse[]): PageStat[] => items.length ? [{ label: items.length === 1 ? { People: 'Person', Systems: 'System', Instruments: 'Instrument' }[label]! : label, value: items.length, onOpen: () => go({ ...address, tab: 'relations', show: label }) }] : [];
    // A clinical step names no system, and needs no operative workflow: neither is missing.
    const missing = [!facts.people.length && 'people', !facts.systems.length && catalog.level !== 'clinical' && 'systems', !facts.instruments.length && 'instruments', ...(['expectedDuration', 'expectedDifficulty'] as const).map((key, i) => ![time, difficulty][i] && attributeLabel(key).toLowerCase())].filter(Boolean);
    return <>
        <PageStats stats={[
            ...used('People', facts.people), ...used('Systems', facts.systems), ...used('Instruments', facts.instruments),
            ...(steps ? [{ label: named('step', steps), value: steps, onOpen: first && (() => go({ ...within(first), scenario: facts.scenario!.id })) }] : []),
            ...(scenarios ? [{ label: named('scenario', scenarios), value: scenarios, onOpen: workflows.length === 1 && address.workflow !== workflows[0].id ? () => go(within(workflows[0])) : undefined }] : []),
            ...(time ? [{ label: time.note, value: time.value }] : []), ...(difficulty ? [{ label: `${attributeLabel('expectedDifficulty')}, highest`, value: difficulty.value }] : []),
        ]} />
        {!!missing.length && <p className="wr-muted wr-missing">Not specified: {listed(missing).join('')}.</p>}
    </>;
}

/** A procedure, read as the use case it carries out: what it achieves, its workflow with the scenarios, and when it starts and ends. */
function subjectChapter(shared: ViewProps, subject: MemoElement, workflows: MemoElement[]): Chapter {
    const { model, catalog, go, select, picture } = shared;
    const { features, isWorkflowFeature } = catalog.subjects;
    const useCase = catalog.carries(subject), others = unique(workflows.flatMap(item => catalog.uses(item.id))).filter(item => item !== useCase);
    const facts = workFacts(model, catalog, workflows);
    /** What the procedure's own relations already name. */
    const told = new Set([...(useCase === subject ? [] : workflows), ...facts.people.map(item => item.element)].map(item => item.id));
    const capabilities = useCase ? unique(aboveOf(catalog, useCase).flatMap(item => catalog.capabilitiesFor(item.id))) : [];
    return { kind: kindLabel(model, subject.kind), element: subject, address: { subject: subject.id }, pages: [
        { id: 'overview', title: 'Overview', body: () => <>
            <About element={subject} also={useCase} image={pictureFor(shared, subject)}><WorkNumbers {...shared} facts={facts} workflows={workflows} address={{ subject: subject.id }} /></About>
            {workflows.map(item => { const address = { subject: subject.id, workflow: item.id }; return <Fragment key={item.id}>
                <PageSection title={kindLabel(model, item.kind)}><div className="wr-text"><p><button type="button" className="wr-link" onClick={() => go(address)}>{item.name}</button></p>{item.doc && <p>{opening(item.doc)}</p>}</div></PageSection>
                <ScenarioList {...shared} workflow={item} address={address} />
            </Fragment>; })}
            {useCase && <Bounds element={useCase} />}
            {features(subject).filter(item => !isWorkflowFeature(item)).map(feature => <FeatureSection key={feature.name} model={model} feature={feature} select={select} />)}
        </> },
        useCase && diagramPage(shared, useCase),
        capabilities.length > 0 && { id: 'capabilities', title: 'Capabilities', body: () => <CapabilityList {...{ picture, select }} items={capabilities} /> },
        relationsPage(model, [...stepRelations(facts), ...(useCase === subject ? [] : ownRelations(model, subject.id)), ...(useCase ? [...useCaseRelations(catalog, useCase), ...otherUseCaseLinks(model, useCase.id).filter(link => !told.has(link.items[0].id))] : []),
            { items: others, relation: 'realizesUseCase', direction: 'outgoing' }], opener(shared)),
        propertiesPage(subject, useCase),
    ] };
}

const SELF = new Set<string>(['label', 'usageType', 'providedId', 'actionType', 'behaviorKind']);

/** One thing the kind has a place for: what is there by name, with what each says and leads to. */
function FeatureSection({ model, feature, select }: { model: MemoModelDTO; feature: Feature; select: (id: string) => void }) {
    const traces = new Set((model.registries?.relationships ?? []).filter(item => item.isTrace).map(item => item.name));
    const button = (item: MemoElement) => <button type="button" key={item.id} className="wr-link" onClick={() => select(item.id)}>{item.name}</button>;
    const said = (item: MemoElement) => Object.entries(item.attributes).filter(([key, value]) => value && !SELF.has(key));
    const leads = (item: MemoElement) => model.relationships.filter(edge => edge.sourceId === item.id && traces.has(edge.type) && model.elements[edge.targetId]);
    const plain = feature.values.every(item => !item.doc && !said(item).length && !leads(item).length);
    return (
        <PageSection title={feature.title}><div className="wr-text">
            {!feature.values.length ? <p className="wr-muted">Not specified</p>
                : plain ? <p>{listed(feature.values.map(button))}</p>
                    : feature.values.map(item => <Fragment key={item.id}>
                        <p>{button(item)}</p>
                        {item.doc && <p>{item.doc}</p>}
                        {said(item).map(([key, value]) => <p key={key}>{attributeLabel(key)}: {value}</p>)}
                        {leads(item).map(edge => <p key={edge.id}>{ontologyLabel(model.registries, edge.type)}: {button(model.elements[edge.targetId])}</p>)}
                    </Fragment>)}
        </div></PageSection>
    );
}

/** A workflow opens on what the work is, how it can go and when it starts and ends. Each scenario has its own page.
 * `opensBook`: no chapter before it gives the numbers. */
function workflowChapter(shared: ViewProps, workflow: MemoElement, from: Address, opensBook: boolean): Chapter {
    const { model, catalog, go, openLevel, picture } = shared;
    const open = opener(shared);
    const clinical = catalog.level === 'clinical';
    const scenarios = catalog.scenarios(workflow.id);
    const address = { ...from, workflow: workflow.id };
    const facts = workFacts(model, catalog, [workflow]);
    const other = workCatalog(model, clinical ? 'operational' : 'clinical');
    /** The clinical steps this workflow, or one of its steps, refines. */
    const refined = clinical ? [] : refinedSteps(other, catalog, workflow.id);
    const related = (): Related[] => {
        const own = ownRelations(model, workflow.id);
        const by = new Map<MemoElement, MemoElement[]>();
        if (clinical) {
            const openings = stepOpenings(model, catalog, other);
            for (const { step } of scenarios.flatMap(item => catalog.path(item.id).steps)) for (const { workflow: item } of openings(step.id, workflow.id)) by.set(item, unique([...by.get(item) ?? [], step]));
        }
        return [...stepRelations(facts), ...own,
            { items: [...by.keys()], relation: 'realizes', direction: 'incoming', steps: id => by.get(model.elements[id])?.map(step => step.name).join(', ') },
            { items: refined.map(item => item.step).filter(item => !own.some(link => link.items[0] === item)), relation: 'realizes', direction: 'outgoing' },
            { items: catalog.composedFrom(workflow.id), relation: 'performs', direction: 'outgoing' },
            { items: catalog.composes(workflow.id), relation: 'performs', direction: 'incoming' }];
    };
    const openRelated = (item: MemoElement) => {
        const place = refined.find(found => found.step === item)?.places[0];
        if (place) openLevel('clinical', { workflow: place.workflow.id, scenario: place.scenario.id }); else open(item);
    };
    return { kind: kindLabel(model, workflow.kind), element: workflow, address, pages: [
        { id: 'workflow', title: 'Overview', body: () => <>
            <About element={workflow}>{opensBook && <WorkNumbers {...shared} facts={facts} workflows={[workflow]} address={address} />}</About>
            <ScenarioList {...shared} workflow={workflow} address={address} />
            {saysBounds(workflow) ? <Bounds element={workflow} /> : <PageSection title={`${attributeLabel('preCondition')} and ${attributeLabel('postCondition').toLowerCase()}`}><p className="wr-muted">Not specified</p></PageSection>}
            {refined.length > 0 && <PageSection title={refined.length === 1 ? kindLabel(model, 'ClinicalStep') : plural(kindLabel(model, 'ClinicalStep'))}>
                <Table columns={[kindLabel(model, 'ClinicalStep'), kindLabel(model, 'ClinicalWorkflow'), kindLabel(model, 'ClinicalScenario')]} rows={refined.flatMap(({ step, places }) => places.map((place, i) => ({ id: `${step.id}:${i}`, cells: [step.name, place.workflow.name,
                    <button type="button" className="wr-link" onClick={() => openLevel('clinical', { workflow: place.workflow.id, scenario: place.scenario.id })}>{place.scenario.name}</button>] })))} />
            </PageSection>}
        </>, under: scenarios.map(item => ({ id: item.id, title: item.name, address: { ...address, scenario: item.id }, body: () => <ScenarioView {...shared} workflow={workflow} scenario={item} address={address} /> })) },
        relationsPage(model, related(), openRelated, !clinical && catalog.uses(workflow.id).map(item => <button type="button" key={item.id} className="wr-case" onClick={() => openLevel('functional', { group: item.id })}>Functional analysis: {item.name}</button>)),
        propertiesPage(workflow),
    ] };
}

/** On a page of one subject, what belongs to another that shares the step is left out. */
const hiddenFor = (catalog: WorkCatalog, workflowId: string) => {
    const own = catalog.subjects.subjectsOf(workflowId);
    return (item: MemoElement) => own.length > 0 && catalog.subjects.subjects.some(subject => subject.id === item.owner && !own.includes(subject));
};

type PathStep = ReturnType<WorkCatalog['path']>['steps'][number];

/** `not endpointMet` as "If not endpoint met". */
const conditionText = (when: string) => { const [, not, name] = /^(not\s+)?(.*)$/.exec(when.trim())!; return `If ${not ? 'not ' : ''}${/^\w+$/.test(name) ? attributeLabel(name).toLowerCase() : name}`; };

/** What a step is made of and where it can lead back to: the parts and alternatives a scenario picked, or all it offers when nothing is picked. */
function stepNotes(item: PathStep, links: ReturnType<typeof stepLinks>, own: boolean): string[] {
    const names = (items: MemoElement[], last?: string) => listed(items.map(el => el.name), last).join('');
    const varied = item.children.filter(child => links.alternatives(child.id).length), plain = item.children.filter(child => !varied.includes(child));
    const included = own ? plain : plain.filter(child => item.chosen.includes(child));
    return [
        ...(included.length ? [`Includes ${names(included)}`] : []),
        ...varied.map(child => {
            const picked = links.alternatives(child.id).filter(option => item.chosen.includes(option));
            return own ? `${child.name}, one of: ${names(links.alternatives(child.id), 'or')}` : picked.length ? `${child.name}: ${names(picked)}` : `${child.name}: not specified`;
        }),
        ...item.back.map(({ to, when }) => `${when ? `${conditionText(when)}, returns to` : 'Returns to'} “${links.title(to)}”`),
    ];
}

/** The steps of one scenario, as a diagram, tiles, a table or a tree. Another level is on its own page, linked from the workflow. */
function ScenarioView({ model, catalog, workflow, scenario, address, go, select, openLevel, picture }: ViewProps & { workflow: MemoElement; scenario: MemoElement; address: Address }) {
    const links = useMemo(() => stepLinks(model), [model]);
    const path = catalog.path(scenario.id);
    const others = catalog.scenarios(workflow.id).filter(item => item !== scenario);
    const missing = missingStepFacts(path.steps.map(item => item.step), links);
    const hides = hiddenFor(catalog, workflow.id);
    const isOwn = (step: MemoElement) => step.id.startsWith(workflow.id + '::');
    const clinical = catalog.level === 'clinical';
    /** What some steps lead to at the next level: an operative workflow, or the functions and flows the system performs. */
    const next = useMemo(() => {
        const openings = clinical ? stepOpenings(model, catalog, workCatalog(model, 'operational')) : undefined, work = clinical ? undefined : systemWork(model);
        return path.steps.map(({ step }) => ({ step, workflows: openings?.(step.id, workflow.id) ?? [], functions: work ? links.functions(step.id) : [], flows: work?.called(step.id) ?? [] }))
            .filter(item => item.workflows.length + item.functions.length + item.flows.length);
    }, [model, catalog, scenario.id]); // eslint-disable-line react-hooks/exhaustive-deps
    const openings = useMemo(() => new Map(next.flatMap(({ step, workflows: [first], flows: [flow] }) => first ? [[step.id, () => openLevel('operational', { workflow: first.workflow.id, scenario: first.scenario.id })] as const]
        : flow ? [[step.id, () => openLevel('functional', { workflow: flow.id })] as const] : [])), [next]); // eslint-disable-line react-hooks/exhaustive-deps
    const button = (item: MemoElement, open: () => void) => <button type="button" key={item.id} className="wr-link" onClick={open}>{item.name}</button>;
    return (
        <>
            <p className="wr-muted">{levelLabel(model, catalog.level, 'scenario')} · {scenarioKind(scenario)}</p>
            {scenario.doc && scenario.attributes.pathSummary && <Prose text={scenario.doc} />}
            <Bounds element={scenario} />
            {others.length > 0 && <div className="wr-others"><span>Other scenarios</span>{others.map(item => <button type="button" key={item.id} className="wr-case" onClick={() => go({ ...address, scenario: item.id })}>{item.name}</button>)}</div>}
            {!path.steps.length ? <p className="wr-muted">No step is specified.</p> : <FlowExplorer model={model} flowId={scenario.id} diagramType="ofd" title={scenario.name}
                summary={scenario.attributes.pathSummary || scenario.doc}
                steps={path.steps.map(item => ({ element: item.step, actors: item.actors, children: isOwn(item.step) ? item.children : item.children.filter(child => item.chosen.includes(child)), image: picture(item.step),
                    facts: <><StepFacts model={model} stepId={item.step.id} links={links} hides={hides} />{stepNotes(item, links, isOwn(item.step)).map(note => <small key={note}>{note}</small>)}</> }))}
                controls={path.controls} ordered={path.ordered} branching={path.branching} diagrams={path.diagrams}
                traceabilityNote={catalog.level === 'clinical' ? 'A clinical step is performed by people and uses instruments. It names no system.' : 'An operative step is performed by people or by the system.'}
                openings={openings} onSelectElement={select} />}
            {missing && <p className="wr-note">{missing}</p>}
            {next.length > 0 && clinical && <PageSection title={plural(kindLabel(model, 'OperationalWorkflow'))}>
                <Table columns={[kindLabel(model, 'ClinicalStep'), kindLabel(model, 'OperationalWorkflow'), kindLabel(model, 'OperativeScenario')]} rows={next.flatMap(({ step, workflows }) => workflows.map((item, i) => ({ id: `${step.id}:${i}`, cells: [
                    links.title(step), button(item.workflow, () => openLevel('operational', { workflow: item.workflow.id })), button(item.scenario, () => openLevel('operational', { workflow: item.workflow.id, scenario: item.scenario.id })),
                ] })))} />
            </PageSection>}
            {next.length > 0 && !clinical && <PageSection title={plural(kindLabel(model, 'SystemFunction'))}>
                <Table columns={[kindLabel(model, 'OperativeAction'), kindLabel(model, 'FunctionalFlow'), kindLabel(model, 'SystemFunction')]} rows={next.map(({ step, functions, flows }) => ({ id: step.id, cells: [
                    links.title(step), listed(flows.map(item => button(item, () => openLevel('functional', { workflow: item.id })))), listed(functions.map(item => button(item, () => select(item.id)))),
                ] }))} />
            </PageSection>}
        </>
    );
}

// ─── Functional: the flows the system performs, their scenarios, the functions ───

export function FunctionReader({ model, picture, actions }: ReaderProps) {
    const links = useMemo(() => stepLinks(model), [model]);
    const work = useMemo(() => systemWork(model), [model]);
    const tree = useMemo(() => functionParts(model), [model]);
    const openLevel = useOpenLevel();
    const { go, select, ...at } = useReaderNav();
    const open = opener({ model, level: 'functional', go, select, openLevel });
    const chapter = work.useCases.find(item => item.useCase.id === at.group);
    const flow = work.flows.find(item => item.id === at.workflow);
    const [view, setView] = useTileView('functional');
    const label = (kind: string) => kindLabel(model, kind);
    const steps = (flow: MemoElement) => work.path(flow.id).steps.length;
    const button = (item: MemoElement, title = item.name) => <button type="button" key={item.id} className="wr-link" onClick={() => open(item)}>{title}</button>;
    const flowRows = (flows: MemoElement[], group?: string): Entry[] => flows.map(item => ({
        element: item, image: picture(item), meta: count(steps(item), 'step'), cells: [work.scenarios(item.id).length, steps(item), opening(item.doc)], onOpen: () => go({ group, workflow: item.id }),
        under: () => work.scenarios(item.id).map(found => ({ id: found.id, title: found.name, element: found, onOpen: () => go({ group, workflow: item.id, scenario: found.id }) })),
    }));
    const FLOW_COLUMNS = [label('FunctionalFlow'), plural(label('FunctionalScenario')), plural(label('FunctionalStep')), 'Description'];
    const functionRow = (fn: MemoElement): TreeItem => ({ id: fn.id, title: fn.name, element: fn, onOpen: () => select(fn.id), under: () => tree.parts(fn.id).map(functionRow) });
    /** The steps of a functional scenario, or of a flow that has none, and the function each performs. */
    const stepsBody = (item: MemoElement) => {
        const path = work.path(item.id), functions = path.steps.filter(step => step.functions.length);
        return !path.steps.length ? <p className="wr-muted">No step is specified.</p> : <>
            <FlowExplorer model={model} flowId={item.id} diagramType="ffd" title={item.name} summary={item.attributes.pathSummary}
                steps={path.steps.map(step => ({ element: step.step, actors: step.actors, children: step.children, image: picture(step.step), facts: <StepFacts model={model} stepId={step.step.id} links={links} /> }))}
                ordered={path.ordered} branching={path.branching} diagrams={path.diagrams}
                traceabilityNote="A functional step performs a system function and is allocated to an element of the system."
                onSelectElement={select} />
            {functions.length > 0 && <PageSection title={plural(label('SystemFunction'))}>
                <Table columns={[label('FunctionalStep'), label('SystemFunction')]} rows={functions.map(({ step, title, functions }) => ({ id: step.id, cells: [title, listed(functions.map(found => button(found)))] }))} />
            </PageSection>}
        </>;
    };
    const flowChapter = (item: MemoElement, group?: string): Chapter => {
        const scenarios = work.scenarios(item.id), callers = work.callers(item.id), address = { group, workflow: item.id };
        const parts = new Map<MemoElement, string[]>();
        for (const { title, actors } of work.path(item.id).steps) for (const part of actors) parts.set(part, [...parts.get(part) ?? [], title]);
        return { kind: label('FunctionalFlow'), element: item, address, pages: [
            { id: 'overview', title: 'Overview', body: () => <>
                <About element={item} image={pictureFor({ catalog: workCatalog(model, 'operational'), picture }, item)} />
                {scenarios.length > 0 ? <Listing heading={plural(label('FunctionalScenario'))} glyph={GLYPHS.scenario} columns={[label('FunctionalScenario'), attributeLabel('scenarioKind'), plural(label('FunctionalStep'))]} empty="" rows={scenarios.map(found => {
                    const number = work.path(found.id).steps.length;
                    return { element: found, meta: `${scenarioKind(found)} · ${count(number, 'step')}`, cells: [scenarioKind(found), number], onOpen: () => go({ ...address, scenario: found.id }) };
                })} /> : stepsBody(item)}
                <Bounds element={item} />
                {callers.length > 0 && <PageSection title={callers.length === 1 ? label('OperativeAction') : plural(label('OperativeAction'))}><p className="wr-text">{listed(callers.map(step => button(step, links.title(step))))}</p></PageSection>}
            </>, under: scenarios.map(found => ({ id: found.id, title: found.name, address: { ...address, scenario: found.id }, body: () => <>
                <p className="wr-muted">{label('FunctionalScenario')} · {scenarioKind(found)}</p>
                <Prose text={found.doc} />
                <Bounds element={found} />
                {stepsBody(found)}
            </> })) },
            relationsPage(model, [{ items: callers, relation: 'performs', direction: 'incoming' }, { items: [...parts.keys()], relation: 'allocatedTo', direction: 'outgoing', steps: id => parts.get(model.elements[id])?.join(', ') },
                ...ownRelations(model, item.id)], open),
            propertiesPage(item),
        ] };
    };
    const book = { back: LEVELS.functional.title, onBack: () => go({}), go, actions };
    const place = { workflow: flow?.id, scenario: at.scenario, tab: at.tab };

    if (flow && !chapter) return <WorkBook key={flow.id} {...book} title={flow.name} at={place} chapters={[flowChapter(flow)]} />;
    if (chapter) {
        const { useCase, steps, systems, functions, flows } = chapter;
        const branch = (fn: MemoElement, seen: ReadonlySet<string> = new Set()): DecompositionNode => ({
            id: fn.id, label: fn.name,
            children: seen.has(fn.id) ? [] : tree.parts(fn.id).map(part => branch(part, new Set([...seen, fn.id]))),
        });
        // A function that is already a part of another one listed is drawn there.
        const inside = (fn: MemoElement) => { const seen = new Set<string>(); for (let up = tree.parent(fn.id); up && !seen.has(up.id); up = tree.parent(up.id)) { if (functions.some(item => item.id === up!.id)) return true; seen.add(up.id); } return false; };
        return (
            <WorkBook key={useCase.id} {...book} title={useCase.name} at={{ group: useCase.id, ...place }} chapters={[{ kind: 'Functional analysis', element: useCase, address: { group: useCase.id }, pages: [
                { id: 'overview', title: 'Overview', body: () => <>
                    <About element={useCase} image={pictureFor({ catalog: workCatalog(model, 'operational'), picture }, useCase)} />
                    <button type="button" className="wr-case" onClick={() => openLevel('operational', { group: useCase.id })}>{label('OperationalUseCase')}: {useCase.name}</button>
                </> },
                { id: 'steps', title: `${plural(label('OperativeAction'))} performed by the system`, body: () => steps.length ? <Table columns={[label('OperativeAction'), 'Performed by', label('FunctionalFlow'), label('SystemFunction')]} rows={steps.map(({ step, title, systems, functions, flows }) => ({ id: step.id, cells: [
                    button(step, title), systems.map(item => item.name).join(', '), listed(flows.map(item => button(item))), listed(functions.map(item => button(item)))] }))} />
                    : <p className="wr-muted">The system performs no step of this use case.</p> },
                functions.length > 0 && { id: 'functions', title: plural(label('SystemFunction')), body: () => <DecompositionTree rootLabel={systems.map(item => item.name).join(', ') || label('System')} onSelect={select} branches={functions.filter(fn => !inside(fn)).map(fn => branch(fn))} /> },
                propertiesPage(useCase),
            ] }, ...flows.map(item => flowChapter(item, useCase.id))]} />
        );
    }
    const unused = `${plural(label('FunctionalFlow'))} no ${label('OperativeAction').toLowerCase()} performs`;
    return (
        <Home actions={actions}><section className="wr-home" aria-label={LEVELS.functional.title}>
            <LevelHeading level="functional"><ViewSwitch value={view} onChange={setView} /></LevelHeading>
            {work.useCases.length > 0 && <Row title={plural(label('OperationalUseCase'))} note={String(work.useCases.length)}>
                <TileList view={view} label={plural(label('OperationalUseCase'))} per={4.25} glyph={GLYPHS.workflow} columns={['Use case', 'Steps performed by the system', plural(label('SystemFunction')), plural(label('FunctionalFlow'))]} items={work.useCases.map(({ useCase, steps, functions, flows }) => asTile({
                    element: useCase, image: picture(useCase), cells: [steps.length, functions.length, flows.length], onOpen: () => go({ group: useCase.id }),
                    meta: steps.length ? `${count(steps.length, 'step')} · ${count(functions.length, 'function')}` : 'No step performed by the system',
                    under: () => [...flowRows(flows, useCase.id).map(row => asTile(row)), ...functions.map(functionRow)],
                }))} />
            </Row>}
            {work.uncalled.length > 0 && <Row title={unused} note={String(work.uncalled.length)}>
                <TileList view={view} label={unused} per={3.2} glyph={GLYPHS.workflow} columns={FLOW_COLUMNS} items={flowRows(work.uncalled).map(row => asTile(row))} />
            </Row>}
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

    // The clinical layer names no system, and the tree beside the page is its explorer.
    const actions = level === 'clinical' ? undefined : <div className="wr-actions">
        {system && <button type="button" className="wr-ghost" onClick={() => goSystem(system.targetId)}>System</button>}
        {tool && <button type="button" className="wr-edit" onClick={edit}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="5" rx="1" /><rect x="14" y="16" width="7" height="5" rx="1" /><path d="M6.5 8v10.5H14" /></svg>
            {LEVELS[level].edit}
        </button>}
    </div>;

    return (
        <>
            <WorkbenchToolbar />
            <div className="wr-body">
            {level === 'clinical' && <Suspense fallback={null}><PageExplorer page="clinical" /></Suspense>}
            <main className="wr-main" data-testid={`${level}-reader-page`}>
                {!model || !has?.[level] ? <Home actions={actions}><section className="wr-home"><h1>{LEVELS[level].title}</h1><p className="wr-lead">{LEVELS[level].empty}</p></section></Home>
                    : level === 'functional' ? <FunctionReader model={model} picture={picture} actions={actions} />
                        : <WorkflowReader key={level} model={model} picture={picture} level={level} actions={actions} />}
            </main>
            </div>
        </>
    );
}
