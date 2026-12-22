import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { MemoElement, MemoModelDTO } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { WorkbenchToolbar } from '../components/WorkbenchToolbar';
import { useToolMenu } from '../components/ToolsAppLauncher';
import { FlowExplorer, type FlowExplorerView } from '../components/ui/FlowExplorer';
import { ExploreTile } from '../components/ui/ExploreSection';
import { GLYPHS } from '../components/ui/Cards';
import { DecompositionTree, type DecompositionNode } from '../components/ui/DecompositionTree';
import { resolveElementImageUrl, useProjectAssets } from '../lib/explore-images';
import { exploreRoots } from '../lib/hierarchy-explore';
import { functionParts, kindLabel, stepOpenings, systemWork, workCatalog, type Feature, type WorkCatalog, type WorkLevel } from '../lib/work-levels';
import { StepFacts, missingStepFacts } from '../components/StepFacts';
import { attributeLabel, ontologyLabel } from '../lib/ontology-labels';
import { stepLinks } from '../lib/operational-steps';
import './work-reader.css';

const LEVELS: Record<WorkLevel, { title: string; about: string; empty: string; edit: string }> = {
    clinical: {
        title: 'Clinical',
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
const ORDER: WorkLevel[] = ['clinical', 'operational', 'functional'];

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

interface Crumb { label: string; onOpen?: () => void }

function Crumbs({ items }: { items: Crumb[] }) {
    return (
        <nav className="wr-crumb" aria-label="Where you are">
            {items.map((item, i) => (
                <Fragment key={i}>
                    {i > 0 && <span aria-hidden="true">/</span>}
                    {item.onOpen ? <button type="button" className="wr-crumb-link" onClick={item.onOpen}>{item.label}</button> : <span className="wr-crumb-current">{item.label}</span>}
                </Fragment>
            ))}
        </nav>
    );
}

/** The top of a page: what it is about, in the author's words. */
function Hero({ eyebrow, element, image, children }: { eyebrow: string; element: MemoElement; image?: string; children?: ReactNode }) {
    const select = useModelStore(s => s.selectElement);
    const { goalStatement } = element.attributes;
    const said = goalStatement && element.name.trim().toLowerCase() !== goalStatement.replace(/\.$/, '').trim().toLowerCase();
    return (
        <header className="wr-hero">
            {image && <img className="wr-thumb" src={image} alt="" />}
            <div className="wr-hero-copy">
                <div className="wr-hero-top">
                    <div><span className="wr-eyebrow">{eyebrow}</span><h1>{element.name}</h1></div>
                    <button type="button" className="wr-link" onClick={() => select(element.id)}>Open in the model ↗</button>
                </div>
                {said && !element.doc?.includes(goalStatement) && <p className="wr-lead">{goalStatement}</p>}
                <Prose text={element.doc} />
                {children}
            </div>
        </header>
    );
}

interface Tab { id: string; title: string; count?: number; body: () => ReactNode }

/** One tab for each kind of thing the page has, so a page shows one of them at a time. The tab is part of the address. */
function Tabs({ label, tabs }: { label: string; tabs: (Tab | false | undefined)[] }) {
    const [params, setParams] = useSearchParams();
    const shown = tabs.filter((tab): tab is Tab => !!tab);
    const active = shown.find(tab => tab.id === params.get('tab')) ?? shown[0];
    const open = (id: string) => { const next = new URLSearchParams(params); next.set('tab', id); setParams(next, { replace: true }); };
    return (
        <>
            <nav className="wr-tabs" role="tablist" aria-label={label}>
                {shown.map(tab => (
                    <button type="button" role="tab" key={tab.id} aria-selected={tab === active} className="wr-tab" onClick={() => open(tab.id)}>
                        <span>{tab.title}</span>{tab.count !== undefined && <span className="wr-tab-badge">{tab.count}</span>}
                    </button>
                ))}
            </nav>
            <div className="wr-tab-panel" role="tabpanel" aria-label={active.title}>{active.body()}</div>
        </>
    );
}

interface Row { element: MemoElement; meta?: string; image?: string; cells: ReactNode[]; onOpen: () => void }

/** The same things as tiles or as a table. */
function Listing({ rows, glyph, columns, empty }: { rows: Row[]; glyph: string; columns: string[]; empty: string }) {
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

/** Picture cards for the things a level starts from. */
function Cards({ entries, picture }: { entries: { element: MemoElement; count?: number; onOpen: () => void }[]; picture: ReaderProps['picture'] }) {
    return (
        <div className="wr-cards">
            {entries.map(({ element, count: number, onOpen }) => {
                const said = element.attributes.goalStatement || opening(element.doc);
                return (
                    <button type="button" key={element.id} className="wr-card" onClick={onOpen}>
                        <span className="wr-card-head"><strong>{element.name}</strong>{!!number && <span className="wr-count">{number}</span>}</span>
                        {picture(element) && <img src={picture(element)} alt="" loading="lazy" />}
                        {(said || element.attributes.successOutcome) && <span className="wr-card-meta">
                            {said && <span className="wr-pill"><span>{said}</span></span>}
                            {element.attributes.successOutcome && <span className="wr-pill wr-pill--soft"><span><b>Done when</b> {element.attributes.successOutcome}</span></span>}
                        </span>}
                    </button>
                );
            })}
        </div>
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
const relationsTab = (bands: Band[], also?: ReactNode): Tab | false => {
    const filled = bands.filter(band => band.items.length);
    return (filled.length > 0 || !!also) && { id: 'relations', title: 'Relations', count: filled.reduce((sum, band) => sum + band.items.length, 0), body: () => <><Relations bands={filled} />{also}</> };
};

/** Every attribute the model gives the element. */
function propertiesTab(element: MemoElement): Tab {
    const rows = [['Type', attributeLabel(element.kind)], ['Id', element.shortId ?? ''], ...Object.entries(element.attributes)
        .filter(([key]) => key !== 'label' && key !== 'usageType').map(([key, value]) => [attributeLabel(key), String(value ?? '').split('::').at(-1)!])].filter(([, value]) => value.trim());
    return { id: 'properties', title: 'Properties', count: rows.length, body: () => (
        <dl className="wr-props">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    ) };
}

export interface ReaderProps {
    model: MemoModelDTO;
    /** A project picture for an element, when it has one. */
    picture: (el: MemoElement) => string | undefined;
}

type Address = { subject?: string; group?: string; workflow?: string; scenario?: string; tab?: string };

function useReaderNav() {
    const [params, setParams] = useSearchParams();
    const select = useModelStore(s => s.selectElement);
    /** Goes to a page of this level; a name left out is not part of its address. */
    const go = (address: Address) => {
        setParams(new URLSearchParams(Object.entries(address).filter((entry): entry is [string, string] => !!entry[1])), { replace: false });
        document.querySelector('.wr-home')?.closest('main')?.scrollTo?.({ top: 0 });
    };
    return { go, select, subject: params.get('subject') ?? undefined, group: params.get('group') ?? undefined, workflow: params.get('workflow') ?? undefined, scenario: params.get('scenario') ?? undefined };
}
type Go = ReturnType<typeof useReaderNav>['go'];

// ─── Clinical and operational: use case, subject, workflow, scenario ──────────

export function WorkflowReader({ model, picture, level }: ReaderProps & { level: 'clinical' | 'operational' }) {
    const catalog = useMemo(() => workCatalog(model, level), [model, level]);
    const { go, select, ...at } = useReaderNav();
    const group = catalog.useCases.find(item => item.id === at.group);
    const workflow = catalog.workflows.find(item => item.id === at.workflow);
    const scenario = workflow && catalog.scenarios(workflow.id).find(item => item.id === at.scenario);
    const subject = catalog.subjects.subjects.find(item => item.id === at.subject) ?? (workflow ? catalog.subjects.subjectsOf(workflow.id)[0] : undefined);
    // Without a picture of its own, a subject has that of the use case it carries out. A wider use case may picture something else.
    const pictureOf = (item: MemoElement): string | undefined =>
        [item, ...catalog.subjects.workflowsOf(item).flatMap(found => catalog.uses(found.id))].map(picture).find(Boolean);
    // The trail names only what the reader came through, and keeps it on the way down.
    const trail: Crumb[] = [
        { label: LEVELS[level].title, onOpen: () => go({}) },
        ...(group ? [{ label: group.name, onOpen: () => go({ group: group.id }) }] : []),
        ...(subject ? [{ label: subject.name, onOpen: () => go({ group: group?.id, subject: subject.id }) }] : []),
        // A workflow often has the name of the subject that has it: the trail then says which of the two it is.
        ...(workflow ? [{ label: workflow.name === subject?.name ? 'Workflow' : workflow.name, onOpen: () => go({ group: group?.id, subject: subject?.id, workflow: workflow.id }) }] : []),
        ...(scenario ? [{ label: scenario.name }] : []),
    ];
    const crumbs = trail.map((item, i) => i === trail.length - 1 ? { label: item.label } : item);
    const page = scenario ?? workflow ?? subject ?? group;
    const shared = { model, catalog, go, select, picture: pictureOf };
    if (page) return (
        <section className="wr-home" key={page.id} aria-label={page.name}>
            <Crumbs items={crumbs} />
            {workflow && scenario ? <ScenarioView {...shared} workflow={workflow} scenario={scenario} at={{ group: group?.id, subject: subject?.id }} />
                : workflow ? <WorkflowView {...shared} workflow={workflow} at={{ group: group?.id, subject: subject?.id }} />
                    : subject ? <SubjectView {...shared} subject={subject} at={{ group: group?.id }} />
                        : <UseCaseView {...shared} group={group!} />}
        </section>
    );
    return <LevelHome {...shared} />;
}

interface ViewProps { model: MemoModelDTO; catalog: WorkCatalog; go: Go; select: (id: string) => void; picture: ReaderProps['picture'] }

/** The first page of a level: its use cases as picture cards, then what has a workflow and the shared workflows, each in a tab. */
function LevelHome({ model, catalog, go, picture }: ViewProps) {
    const { level, families, roots, shared, unlinked, subjects } = catalog;
    // One family that no workflow of its own carries out is what the page is about, and what it includes are the cards.
    const own = (item: MemoElement) => catalog.realizedBy(item.id).some(found => !shared.includes(found));
    const family = families.length === 1 && !own(families[0]) ? families[0] : undefined;
    const cases = family ? [...catalog.children(family.id), ...roots.filter(item => item !== family)] : roots;
    const kinds = [...new Set(subjects.subjects.map(item => item.kind))];
    return (
        <section className="wr-home" aria-label={LEVELS[level].title}>
            <header className="wr-heading">
                <span className="wr-eyebrow">{family ? `${LEVELS[level].title} use cases` : LEVELS[level].title}</span>
                <h1>{family?.name ?? `${LEVELS[level].title} use cases`}</h1>
                <p className="wr-lead">{family ? opening(family.doc) || family.attributes.goalStatement : LEVELS[level].about}</p>
                {family && <button type="button" className="wr-link" onClick={() => go({ group: family.id })}>About this use case →</button>}
            </header>
            <Tabs label={`${LEVELS[level].title} work`} tabs={[
                cases.length > 0 && { id: 'cases', title: 'Use cases', count: cases.length, body: () => (
                    cases.some(picture) ? <Cards picture={picture} entries={cases.map(item => ({ element: item, count: catalog.children(item.id).length, onOpen: () => go({ group: item.id }) }))} />
                        : <Listing glyph={GLYPHS.viewpoint} columns={['Use case', 'Workflows', 'Description']} empty="" rows={cases.map(item => {
                            const number = catalog.realizedBy(item.id).length, included = catalog.children(item.id).length;
                            return { element: item, meta: [count(number, 'workflow'), included && `includes ${count(included, 'use case')}`].filter(Boolean).join(' · '), cells: [number, item.attributes.goalStatement || opening(item.doc)], onOpen: () => go({ group: item.id }) };
                        })} />
                ) },
                ...kinds.map((kind): Tab => {
                    const items = subjects.subjects.filter(item => item.kind === kind);
                    return { id: kind, title: plural(kindLabel(model, kind)), count: items.length, body: () => <SubjectList {...{ model, catalog, picture }} items={items} open={item => go({ subject: item.id })} /> };
                }),
                shared.length > 0 && { id: 'shared', title: 'Shared workflows', count: shared.length, body: () => <WorkflowList {...{ catalog, picture }} items={shared} open={item => go({ workflow: item.id })} /> },
                unlinked.length > 0 && { id: 'unlinked', title: 'Without a use case', count: unlinked.length, body: () => <WorkflowList {...{ catalog, picture }} items={unlinked} open={item => go({ workflow: item.id })} /> },
            ]} />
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

function UseCaseView({ model, catalog, group, go, select, picture }: ViewProps & { group: MemoElement }) {
    const included = catalog.children(group.id);
    const below = (item: MemoElement, seen: Set<string> = new Set()): MemoElement[] => seen.has(item.id) ? [] : (seen.add(item.id), [item, ...catalog.children(item.id).flatMap(child => below(child, seen))]);
    const all = below(group);
    const workflows = unique(all.flatMap(item => catalog.realizedBy(item.id)));
    const subjects = unique(workflows.flatMap(item => catalog.subjects.subjectsOf(item.id)));
    const loose = workflows.filter(item => !catalog.subjects.subjectsOf(item.id).length);
    const above = catalog.roots.filter(root => root !== group && below(root).includes(group));
    const capabilities = unique([...all, ...above].flatMap(item => catalog.capabilitiesFor(item.id)));
    const kinds = [...new Set(subjects.map(item => item.kind))];
    const overview = included.length > 0 || saysBounds(group);
    return (
        <>
            <Hero eyebrow={kindLabel(model, group.kind)} element={group} image={picture(group)} />
            <Tabs label="Use case" tabs={[
                overview && { id: 'overview', title: 'Overview', body: () => <>
                    {included.length > 0 && <section className="wr-band" aria-label="Included use cases">
                        <h3>Included use cases</h3>
                        <div className="wr-tags">{included.map(item => <button type="button" key={item.id} className="wr-case" onClick={() => go({ group: item.id })}>{item.name}</button>)}</div>
                    </section>}
                    <Bounds element={group} />
                </> },
                ...kinds.map((kind): Tab => {
                    const items = subjects.filter(item => item.kind === kind);
                    return { id: kind, title: plural(kindLabel(model, kind)), count: items.length, body: () => <SubjectList {...{ model, catalog, picture }} items={items} open={item => go({ group: group.id, subject: item.id })} /> };
                }),
                // A use case nothing carries out says so here.
                (loose.length > 0 || !subjects.length) && { id: 'workflows', title: 'Workflows', count: loose.length, body: () => loose.length
                    ? <WorkflowList {...{ catalog, picture }} items={loose} open={item => go({ group: group.id, workflow: item.id })} />
                    : <p className="wr-muted">No workflow carries out this use case yet.</p> },
                capabilities.length > 0 && { id: 'capabilities', title: 'Capabilities', count: capabilities.length, body: () => (
                    <Listing glyph={GLYPHS.capability} columns={['Capability', 'Description']} empty="" rows={capabilities.map(item => ({ element: item, image: picture(item), meta: item.doc, cells: [item.doc], onOpen: () => select(item.id) }))} />
                ) },
                propertiesTab(group),
            ]} />
        </>
    );
}

/** What an element's kind has a place for, one card each, and its workflows in a tab. */
function SubjectView({ model, catalog, subject, at, go, select, picture }: ViewProps & { subject: MemoElement; at: Address }) {
    const { features, isWorkflowFeature, workflowsOf } = catalog.subjects;
    const workflows = workflowsOf(subject);
    const useCases = unique(workflows.flatMap(item => catalog.uses(item.id)));
    return (
        <>
            <Hero eyebrow={kindLabel(model, subject.kind)} element={subject} image={picture(subject)} />
            <Tabs label={kindLabel(model, subject.kind)} tabs={[
                { id: 'overview', title: 'Overview', body: () => (
                    <div className="wr-profile-grid">
                        {features(subject).filter(item => !isWorkflowFeature(item)).map(feature => <FeatureCard key={feature.name} model={model} feature={feature} select={select} />)}
                        {useCases.length > 0 && <div className="wr-profile-card"><h3>Carries out</h3><p>{listed(useCases.map(item => <button type="button" key={item.id} className="wr-link" onClick={() => go({ group: item.id })}>{item.name}</button>))}</p></div>}
                    </div>
                ) },
                { id: 'workflows', title: 'Workflows', count: workflows.length, body: () => <WorkflowList {...{ catalog, picture }} items={workflows} open={item => go({ ...at, subject: subject.id, workflow: item.id })} /> },
                propertiesTab(subject),
            ]} />
        </>
    );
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
            {!feature.values.length ? <p className="wr-muted">None recorded yet.</p>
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

/** A workflow says when the work starts and ends. Its scenarios say how it goes, each on its own page. */
function WorkflowView({ model, catalog, workflow, at, go, picture }: ViewProps & { workflow: MemoElement; at: Address }) {
    const openLevel = useOpenLevel();
    const clinical = catalog.level === 'clinical';
    const scenarios = catalog.scenarios(workflow.id);
    const subjects = catalog.subjects.subjectsOf(workflow.id);
    const composes = catalog.composes(workflow.id);
    const openings = useOpenings(model, catalog);
    // The link is on a step; what a reader wants to open is the workflow that holds it.
    const other = useMemo(() => workCatalog(model, clinical ? 'operational' : 'clinical'), [model, clinical]);
    const steps = scenarios.flatMap(item => catalog.path(item.id).steps.map(step => step.step));
    const linked = catalog.realizes(workflow.id).filter(item => other.workflows.includes(item));
    const partners = unique(clinical ? steps.flatMap(step => openings?.(step.id, workflow.id).map(item => item.workflow) ?? [])
        : linked.length ? linked : steps.flatMap(step => catalog.realizes(step.id)).map(step => other.workflowOf(step.id)));
    const openWorkflow = (item: MemoElement) => go({ workflow: item.id });
    return (
        <>
            <Hero eyebrow={kindLabel(model, workflow.kind)} element={workflow} image={picture(workflow)}>
                {saysBounds(workflow) ? <Bounds element={workflow} /> : <p className="wr-muted">This workflow does not say yet when it starts and ends.</p>}
            </Hero>
            <Tabs label="Workflow" tabs={[
                { id: 'scenarios', title: 'Scenarios', count: scenarios.length, body: () => (
                    <Listing glyph={GLYPHS.scenario} columns={['Scenario', 'Kind', 'Steps', 'Summary']} empty="No scenario describes this workflow yet."
                        rows={scenarios.map(item => {
                            const number = catalog.path(item.id).steps.length;
                            return { element: item, image: picture(item), meta: `${scenarioKind(item)} · ${count(number, 'step')}`, cells: [scenarioKind(item), number, item.attributes.pathSummary || item.doc], onOpen: () => go({ ...at, workflow: workflow.id, scenario: item.id }) };
                        })} />
                ) },
                relationsTab([
                    { title: 'Carries out', items: catalog.uses(workflow.id), onOpen: item => go({ group: item.id }) },
                    ...[...new Set(subjects.map(item => item.kind))].map(kind => ({ title: kindLabel(model, kind), items: subjects.filter(item => item.kind === kind), onOpen: (item: MemoElement) => go({ subject: item.id }) })),
                    { title: 'Builds on', items: catalog.composedFrom(workflow.id), onOpen: openWorkflow },
                    { title: 'Reused by', items: composes, onOpen: openWorkflow },
                    { title: clinical ? 'Done with the system in' : 'Clinical work it serves', items: partners, onOpen: item => openLevel(other.level, { workflow: item.id }) },
                    { title: 'Functions behind its steps', items: clinical ? [] : catalog.uses(workflow.id), onOpen: item => openLevel('functional', { group: item.id }) },
                ], !partners.length && !composes.length && <p className="wr-muted">{clinical ? 'No operational workflow says yet how this is done with the system.' : 'This workflow is not linked to clinical work yet.'}</p>),
                propertiesTab(workflow),
            ]} />
        </>
    );
}

function useOpenings(model: MemoModelDTO, catalog: WorkCatalog) {
    return useMemo(() => catalog.level === 'clinical' ? stepOpenings(model, catalog, workCatalog(model, 'operational')) : undefined, [model, catalog]);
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

/** The steps of one scenario, as a diagram, tiles, a table or a tree, and what each step leads to at the next level. */
function ScenarioView({ model, catalog, workflow, scenario, at, go, select, picture }: ViewProps & { workflow: MemoElement; scenario: MemoElement; at: Address }) {
    const links = useMemo(() => stepLinks(model), [model]);
    const openings = useOpenings(model, catalog);
    const path = catalog.path(scenario.id);
    const others = catalog.scenarios(workflow.id).filter(item => item !== scenario);
    const missing = missingStepFacts(path.steps.map(item => item.step), links);
    const hides = hiddenFor(catalog, workflow.id);
    const isOwn = (step: MemoElement) => step.id.startsWith(workflow.id + '::');
    const next = openings ? operationalView({ model, path, links, openings: id => openings(id, workflow.id), select }) : functionView({ path, links, select });
    return (
        <>
            <header className="wr-hero"><div className="wr-hero-copy">
                <div className="wr-hero-top">
                    <div><span className="wr-eyebrow">{scenarioKind(scenario)} scenario</span><h1>{scenario.name}</h1></div>
                    <button type="button" className="wr-link" onClick={() => select(scenario.id)}>Open in the model ↗</button>
                </div>
                {scenario.doc && scenario.attributes.pathSummary && <Prose text={scenario.doc} />}
                <Bounds element={scenario} />
                {others.length > 0 && <div className="wr-others"><span>Other scenarios</span>{others.map(item => <button type="button" key={item.id} className="wr-case" onClick={() => go({ ...at, workflow: workflow.id, scenario: item.id })}>{item.name}</button>)}</div>}
            </div></header>
            {!path.steps.length ? <p className="wr-muted">No steps yet.</p> : <FlowExplorer model={model} flowId={scenario.id} diagramType="ofd" title={scenario.name}
                summary={scenario.attributes.pathSummary || scenario.doc}
                steps={path.steps.map(item => ({ element: item.step, actors: item.actors, children: isOwn(item.step) ? item.children : item.children.filter(child => item.chosen.includes(child)), image: picture(item.step),
                    facts: <><StepFacts model={model} stepId={item.step.id} links={links} hides={hides} />{stepNotes(item, links, isOwn(item.step)).map(note => <small key={note}>{note}</small>)}</> }))}
                controls={path.controls} ordered={path.ordered} branching={path.branching} diagrams={path.diagrams} views={next ? [next] : []}
                traceabilityNote="A step is performed by people or by the system. The steps the system performs are answered by its functions."
                onSelectElement={select} />}
            {missing && <p className="wr-note">{missing}</p>}
        </>
    );
}

/** Each clinical step with the operational steps that carry it out, who performs them and the function behind them. */
function operationalView({ model, path, links, openings, select }: { model: MemoModelDTO; path: ReturnType<WorkCatalog['path']>; links: ReturnType<typeof stepLinks>; openings: (id: string) => ReturnType<ReturnType<typeof stepOpenings>>; select: (id: string) => void }): FlowExplorerView | undefined {
    const button = (item: MemoElement, title = item.name) => <button type="button" key={item.id} className="wr-link" onClick={() => select(item.id)}>{title}</button>;
    // A step inside another is done by whoever does that one, unless it says otherwise.
    const performersOf = (step: MemoElement, scenario: MemoElement): MemoElement[] => {
        const own = links.performers(step.id), above = model.elements[step.parentAction ?? ''];
        return own.length || !above || above.id === scenario.id ? own : performersOf(above, scenario);
    };
    const rows = path.steps.flatMap(({ step, title }) => openings(step.id).flatMap(({ scenario, steps }) => steps.map(found => ({ step, title, scenario, found }))));
    if (!rows.length) return undefined;
    return { id: 'system', label: 'With the system', body: (
        <Table columns={['Clinical step', 'Operational step', 'Performed by', 'Function']} rows={rows.map(({ step, title, scenario, found }, i) => {
            const functions = links.functions(found.id);
            return { id: step.id + found.id, cells: [
                rows[i - 1]?.step === step ? ' ' : title, button(found, links.title(found)), performersOf(found, scenario).map(item => item.name).join(', '),
                (functions.length ? functions : links.flows(found.id)).length ? listed((functions.length ? functions : links.flows(found.id)).map(item => button(item))) : undefined,
            ] };
        })} />
    ) };
}

/** The steps the system performs and the function that answers each: where functional analysis starts. */
function functionView({ path, links, select }: { path: ReturnType<WorkCatalog['path']>; links: ReturnType<typeof stepLinks>; select: (id: string) => void }): FlowExplorerView | undefined {
    const steps = path.steps.filter(item => links.helped(item.step.id));
    return steps.length ? { id: 'system', label: 'What the system does', body: <Duties steps={steps.map(item => ({ ...item, flows: links.flows(item.step.id) }))} select={select} /> } : undefined;
}

function Duties({ steps, select }: { steps: { step: MemoElement; title: string; systems?: MemoElement[]; actors?: MemoElement[]; functions: MemoElement[]; flows: MemoElement[] }[]; select: (id: string) => void }) {
    const button = (item: MemoElement, title = item.name) => <button type="button" key={item.id} className="wr-link" onClick={() => select(item.id)}>{title}</button>;
    return <Table columns={['Step', 'Performed by', 'Function']} rows={steps.map(({ step, title, systems, actors = [], functions, flows }) => ({ id: step.id, cells: [
        button(step, title), (systems ?? actors).map(item => item.name).join(', '),
        functions.length + flows.length ? listed((functions.length ? functions : flows).map(item => button(item))) : <span className="wr-muted">No function yet</span>,
    ] }))} />;
}

// ─── Functional: the steps the system performs, their functions, the parts ───

export function FunctionReader({ model, picture }: ReaderProps) {
    const links = useMemo(() => stepLinks(model), [model]);
    const work = useMemo(() => systemWork(model), [model]);
    const tree = useMemo(() => functionParts(model), [model]);
    const openLevel = useOpenLevel();
    const { go, select, ...at } = useReaderNav();
    const home = { label: LEVELS.functional.title, onOpen: () => go({}) };
    const chapter = work.useCases.find(item => item.useCase.id === at.group);
    const flow = work.flows.find(item => item.id === at.scenario);
    const flowList = (flows: MemoElement[], group?: string) => <Listing glyph={GLYPHS.workflow} columns={['Flow', 'Steps', 'Description']} empty="No flow yet." rows={flows.map(item => {
        const number = work.path(item.id).steps.length;
        return { element: item, image: picture(item), meta: count(number, 'step'), cells: [number, item.doc], onOpen: () => go({ group, scenario: item.id }) };
    })} />;

    if (flow) {
        const path = work.path(flow.id);
        return (
            <section className="wr-home" key={flow.id} aria-label={flow.name}>
                <Crumbs items={[home, ...(chapter ? [{ label: chapter.useCase.name, onOpen: () => go({ group: chapter.useCase.id }) }] : []), { label: flow.name }]} />
                <header className="wr-hero"><div className="wr-hero-copy"><div className="wr-hero-top">
                    <div><span className="wr-eyebrow">Functional flow</span><h1>{flow.name}</h1></div>
                    <button type="button" className="wr-link" onClick={() => select(flow.id)}>Open in the model ↗</button>
                </div></div></header>
                <FlowExplorer model={model} flowId={flow.id} diagramType="ffd" title={flow.name} summary={flow.doc}
                    steps={path.steps.map(item => ({ element: item.step, actors: item.actors, children: item.children, image: picture(item.step), facts: <StepFacts model={model} stepId={item.step.id} links={links} /> }))}
                    ordered={path.ordered} branching={path.branching} diagrams={path.diagrams}
                    traceabilityNote="Each step performs a function and is allocated to a part of the system."
                    onSelectElement={select} />
            </section>
        );
    }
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
            <section className="wr-home" key={useCase.id} aria-label={useCase.name}>
                <Crumbs items={[home, { label: useCase.name }]} />
                <Hero eyebrow="Functional analysis" element={useCase} image={picture(useCase)}>
                    {missing > 0 && <p className="wr-muted">{count(missing, 'step')} {missing === 1 ? 'has' : 'have'} no function yet.</p>}
                </Hero>
                <Tabs label="Functional analysis" tabs={[
                    { id: 'steps', title: 'Steps the system performs', count: steps.length, body: () => steps.length ? <Duties steps={steps} select={select} /> : <p className="wr-muted">The system performs no step of this use case yet.</p> },
                    functions.length > 0 && { id: 'functions', title: 'Functions', count: functions.length, body: () => <DecompositionTree rootLabel={systems.map(item => item.name).join(', ') || 'The system'} onSelect={select} branches={functions.filter(fn => !inside(fn)).map(fn => branch(fn))} /> },
                    flows.length > 0 && { id: 'flows', title: 'Functional flows', count: flows.length, body: () => flowList(flows, useCase.id) },
                    relationsTab([{ title: 'Operational use case', items: [useCase], onOpen: item => openLevel('operational', { group: item.id }) }]),
                    propertiesTab(useCase),
                ]} />
            </section>
        );
    }
    return (
        <section className="wr-home" aria-label={LEVELS.functional.title}>
            <header className="wr-heading"><span className="wr-eyebrow">{LEVELS.functional.title}</span><h1>What the system does</h1><p className="wr-lead">{LEVELS.functional.about}</p></header>
            <Tabs label="Functional work" tabs={[
                work.useCases.length > 0 && { id: 'cases', title: 'By use case', count: work.useCases.length, body: () => (
                    <Listing glyph={GLYPHS.workflow} columns={['Use case', 'Steps by the system', 'Functions']} empty="" rows={work.useCases.map(({ useCase, steps, functions }) => ({
                        element: useCase, image: picture(useCase), meta: steps.length ? `${count(steps.length, 'step')} · ${count(functions.length, 'function')}` : 'No step by the system yet', cells: [steps.length, functions.length], onOpen: () => go({ group: useCase.id }),
                    }))} />
                ) },
                work.uncalled.length > 0 && { id: 'uncalled', title: 'Flows no step calls yet', count: work.uncalled.length, body: () => flowList(work.uncalled) },
            ]} />
        </section>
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

/** `/clinical`, `/operational` and `/functional`: one page that reads the model at three levels. */
export function WorkReaderPage({ level }: { level: WorkLevel }) {
    const model = useModelStore(s => s.model);
    const setActiveMode = useModelStore(s => s.setActiveMode);
    const setActiveView = useModelStore(s => s.setActiveView);
    const navigate = useNavigate();
    const openLevel = useOpenLevel();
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

    const goHome = () => { setActiveMode('dashboard'); setActiveView({ type: 'dashboard' }); navigate('/'); };

    return (
        <>
            <WorkbenchToolbar />
            <main className="el-page" data-testid={`${level}-reader-page`}>
                <div className="el-content wr-page">
                    <nav className="wr-topnav" aria-label="Level">
                        <div className="wr-actions">
                            <button type="button" className="wr-ghost" onClick={goHome}>← Home</button>
                            <div className="wr-segmented">
                                {ORDER.map(item => <button type="button" key={item} aria-pressed={item === level} onClick={() => openLevel(item)}>{LEVELS[item].title}</button>)}
                            </div>
                        </div>
                        <div className="wr-actions">
                            {system && <button type="button" className="wr-ghost" onClick={() => goSystem(system.targetId)}>Explore system →</button>}
                            {tool && <button type="button" className="wr-edit" onClick={edit}>
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="5" rx="1" /><rect x="14" y="16" width="7" height="5" rx="1" /><path d="M6.5 8v10.5H14" /></svg>
                                {LEVELS[level].edit}
                            </button>}
                        </div>
                    </nav>
                    {!model || !has?.[level] ? <section className="wr-home"><h1>{LEVELS[level].title}</h1><p className="wr-lead">{LEVELS[level].empty}</p></section>
                        : level === 'functional' ? <FunctionReader model={model} picture={picture} />
                            : <WorkflowReader key={level} model={model} picture={picture} level={level} />}
                </div>
            </main>
        </>
    );
}
