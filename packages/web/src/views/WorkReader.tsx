import { useMemo, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { MemoElement, MemoModelDTO } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { WorkbenchToolbar } from '../components/WorkbenchToolbar';
import { useToolMenu } from '../components/ToolsAppLauncher';
import { FlowExplorer } from '../components/ui/FlowExplorer';
import { DecompositionTree, type DecompositionNode } from '../components/ui/DecompositionTree';
import { toneOf } from '../components/ui/Cards';
import { resolveElementImageUrl, useProjectAssets } from '../lib/explore-images';
import { exploreRoots } from '../lib/hierarchy-explore';
import { functionParts, systemWork, workCatalog, type WorkCatalog, type WorkLevel } from '../lib/work-levels';
import { UseCaseArtwork } from './OperationalArtwork';
import './work-reader.css';

const LEVELS: Record<WorkLevel, { title: string; about: string; empty: string; edit: string }> = {
    clinical: {
        title: 'Clinical',
        about: 'What the care team treats and how, whatever system they use.',
        empty: 'This model has no clinical use cases or workflows yet.',
        edit: 'Edit clinical use cases',
    },
    operational: {
        title: 'Operational',
        about: 'The same work done with the system. The system is a black box here: one of the performers, next to the people.',
        empty: 'This model has no operational use cases yet.',
        edit: 'Edit operational use cases',
    },
    functional: {
        title: 'Functional',
        about: 'Inside the system. Each step the system performs needs a function, and each function is broken down into parts.',
        empty: 'The system performs no operational step yet, so there is nothing to analyse. Give the system a step on the Operational page first.',
        edit: 'Edit functions',
    },
};
const ORDER: WorkLevel[] = ['clinical', 'operational', 'functional'];

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const listed = (items: ReactNode[]) => items.flatMap((item, i) => i === 0 ? [item] : [i === items.length - 1 ? ' and ' : ', ', item]);
const anchor = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-');

/** The sentence that opens a description. */
const opening = (text?: string) => text?.split(/\n\s*\n/)[0].replace(/\s*\n\s*/g, ' ').trim().match(/^.*?[.!?](?=\s|$)/)?.[0] ?? text?.trim();

/** A description as the author wrote it: blank lines separate paragraphs. */
function Prose({ text }: { text?: string }) {
    const paragraphs = (text ?? '').split(/\n\s*\n/).map(part => part.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);
    return <>{paragraphs.map((part, i) => <p key={i}>{part}</p>)}</>;
}

/** What a use case or workflow says about itself: the statement, then the description, then when it starts and ends. */
function Description({ element, statement }: { element: MemoElement; statement?: boolean }) {
    const { goalStatement, trigger, successOutcome } = element.attributes;
    const said = goalStatement && element.name.trim().toLowerCase() !== goalStatement.replace(/\.$/, '').trim().toLowerCase();
    return (
        <>
            {said && <p className={statement ? 'wr-lead' : 'wr-statement'}>{goalStatement}</p>}
            <Prose text={element.doc} />
            {!element.doc?.trim() && !said && <p className="wr-gap">No description yet.</p>}
            {(trigger || successOutcome) && (
                <dl className="wr-bounds">
                    {trigger && <><dt>Starts when</dt><dd>{trigger}</dd></>}
                    {successOutcome && <><dt>Done when</dt><dd>{successOutcome}</dd></>}
                </dl>
            )}
        </>
    );
}

const HIDDEN = new Set(['label', 'usageType', 'goalStatement', 'trigger', 'successOutcome', 'pathSummary', 'behaviorKind']);
const words = (key: string) => key.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/^./, c => c.toUpperCase());

/** Everything the text above does not say, folded away at the end of the page. */
function Details({ element, onSelect }: { element: MemoElement; onSelect: (id: string) => void }) {
    const rows = [['Id', element.shortId ?? ''], ['Type', words(element.kind)], ...Object.entries(element.attributes)
        .filter(([key]) => !HIDDEN.has(key)).map(([key, value]) => [words(key), String(value ?? '').split('::').at(-1)!])].filter(([, value]) => value.trim());
    return (
        <details className="wr-details">
            <summary>Details</summary>
            <dl>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
            <button type="button" className="wr-link" onClick={() => onSelect(element.id)}>Open in the model</button>
        </details>
    );
}

interface Section { title: string; body: ReactNode }

/** One chapter: a title, the opening text, then the sections, with a list of them beside the text. */
function Chapter({ eyebrow, title, image, opening, sections, footer }: { eyebrow: string; title: string; image?: string; opening: ReactNode; sections: (Section | false | undefined)[]; footer?: ReactNode }) {
    const shown = sections.filter((section): section is Section => !!section);
    return (
        <div className="wr-chapter">
            <article>
                <header>
                    <span className="wr-eyebrow">{eyebrow}</span>
                    <h1>{title}</h1>
                </header>
                <div className="wr-opening">{opening}</div>
                {image && <img className="wr-figure" src={image} alt="" />}
                {shown.map(section => (
                    <section key={section.title} id={anchor(section.title)} aria-label={section.title}>
                        <h2>{section.title}</h2>
                        {section.body}
                    </section>
                ))}
                {footer}
            </article>
            {shown.length > 1 && (
                <nav className="wr-aside" aria-label="On this page">
                    <strong>On this page</strong>
                    {shown.map(section => (
                        <button type="button" key={section.title} className="wr-link"
                            onClick={() => document.getElementById(anchor(section.title))?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
                            {section.title}
                        </button>
                    ))}
                </nav>
            )}
        </div>
    );
}

interface ReadStep { step: MemoElement; title: string; actors: MemoElement[]; functions?: MemoElement[] }

/** The steps as a numbered list: what is done, then who does it. */
function Steps({ steps, ordered, onSelect, noteOf }: { steps: ReadStep[]; ordered: boolean; onSelect: (id: string) => void; noteOf?: (step: ReadStep) => ReactNode }) {
    const List = ordered ? 'ol' : 'ul';
    return (
        <List className="wr-steps">
            {steps.map(item => (
                <li key={item.step.id}>
                    <button type="button" className="wr-step" onClick={() => onSelect(item.step.id)}>{item.title}</button>
                    {(item.step.attributes.taskGoal || item.step.doc) && <p>{item.step.attributes.taskGoal || item.step.doc}</p>}
                    {noteOf ? noteOf(item) : item.actors.length > 0 && <small>{item.actors.map(actor => actor.name).join(', ')}</small>}
                </li>
            ))}
        </List>
    );
}

function Crumbs({ items }: { items: { label: string; onOpen?: () => void }[] }) {
    return (
        <nav className="wr-crumb" aria-label="Where you are">
            {items.map((item, i) => (
                <span key={i}>
                    {i > 0 && <i aria-hidden="true">/</i>}
                    {item.onOpen ? <button type="button" className="wr-link" onClick={item.onOpen}>{item.label}</button> : <b>{item.label}</b>}
                </span>
            ))}
        </nav>
    );
}

interface Entry { element: MemoElement; text?: string; note?: string; onOpen: () => void }

/** The list of chapters: a picture, a name and the sentence that opens the chapter. */
function Contents({ entries, picture }: { entries: Entry[]; picture: (el: MemoElement) => string | undefined }) {
    return (
        <div className="wr-contents">
            {entries.map(({ element, text, note, onOpen }, index) => (
                <button type="button" key={element.id} className="wr-entry" onClick={onOpen}>
                    <span className={`wr-cover ui-tone-${toneOf(index)}`}>
                        {picture(element) ? <img src={picture(element)} alt="" loading="lazy" /> : <UseCaseArtwork variant={index} people={2} />}
                    </span>
                    <strong>{element.name}</strong>
                    {text && <span className="wr-entry-text">{text}</span>}
                    {note && <small>{note}</small>}
                </button>
            ))}
        </div>
    );
}

export interface ReaderProps {
    model: MemoModelDTO;
    /** A project picture for an element, when it has one. */
    picture: (el: MemoElement) => string | undefined;
}

function useReaderNav() {
    const [params, setParams] = useSearchParams();
    const select = useModelStore(s => s.selectElement);
    /** Goes to a page of this level; a name left out is not part of its address. */
    const go = (address: { group?: string; workflow?: string; scenario?: string }) => {
        setParams(new URLSearchParams(Object.entries(address).filter((entry): entry is [string, string] => !!entry[1])), { replace: false });
        if (typeof window.scrollTo === 'function') document.querySelector('.wr-chapter, .wr-contents')?.closest('main')?.scrollTo?.({ top: 0 });
    };
    return { go, select, group: params.get('group') ?? undefined, workflow: params.get('workflow') ?? undefined, scenario: params.get('scenario') ?? undefined };
}

// ─── Clinical and operational: use case, workflow, scenario, steps ───────────

export function WorkflowReader({ model, picture, level }: ReaderProps & { level: 'clinical' | 'operational' }) {
    const catalog = useMemo(() => workCatalog(model, level), [model, level]);
    const { go, select, ...at } = useReaderNav();
    const home = { label: LEVELS[level].title, onOpen: () => go({}) };
    const group = catalog.useCases.find(item => item.id === at.group);
    const workflow = catalog.workflows.find(item => item.id === at.workflow);
    const scenario = workflow && catalog.scenarios(workflow.id).find(item => item.id === at.scenario);
    const link = (item: MemoElement, onOpen: () => void) => <button type="button" key={item.id} className="wr-link" onClick={onOpen}>{item.name}</button>;
    const workflowLink = (item: MemoElement) => link(item, () => go({ group: group?.id, workflow: item.id }));
    const crumbs = [home, ...(group ? [{ label: group.name, onOpen: () => go({ group: group.id }) }] : [])];

    if (workflow && scenario) {
        const path = catalog.path(scenario.id);
        return (
            <section className="wr-home" aria-label={scenario.name}>
                <Crumbs items={[...crumbs, { label: workflow.name, onOpen: () => go({ group: group?.id, workflow: workflow.id }) }, { label: scenario.name }]} />
                <header><span className="wr-eyebrow">Scenario</span><h1>{scenario.name}</h1></header>
                <FlowExplorer key={scenario.id} model={model} flowId={scenario.id} diagramType="ofd" title={scenario.name}
                    summary={scenario.attributes.pathSummary || scenario.doc}
                    steps={path.steps.map(item => ({ element: item.step, actors: item.actors, children: item.children, image: picture(item.step) }))}
                    ordered={path.ordered} branching={path.branching} diagrams={path.diagrams}
                    traceabilityNote="A step is performed by people or by the system. The steps the system performs are answered by its functions."
                    onSelectElement={select} />
            </section>
        );
    }
    if (workflow) return (
        <section className="wr-home" aria-label={workflow.name}>
            <Crumbs items={[...crumbs, { label: workflow.name }]} />
            <WorkflowChapter {...{ model, catalog, workflow, picture, select }} workflowLink={workflowLink}
                caseLink={item => link(item, () => go({ group: item.id }))}
                openScenario={item => go({ group: group?.id, workflow: workflow.id, scenario: item.id })} />
        </section>
    );
    if (group) return (
        <section className="wr-home" aria-label={group.name}>
            <Crumbs items={[home, { label: group.name }]} />
            <UseCaseChapter {...{ catalog, group, picture, select, workflowLink }} caseLink={item => link(item, () => go({ group: item.id }))} />
        </section>
    );

    // The first page: one part per family of use cases, then the use cases outside one, then the shared workflows.
    const entry = (element: MemoElement): Entry => {
        const included = catalog.children(element.id).length;
        return { element, text: element.attributes.goalStatement || opening(element.doc), note: included ? count(included, 'use case') : undefined, onOpen: () => go({ group: element.id }) };
    };
    const loose = catalog.roots.filter(item => !catalog.families.includes(item));
    return (
        <section className="wr-home" aria-label={LEVELS[level].title}>
            {catalog.families.map(family => (
                <section key={family.id} className="wr-part" aria-label={family.name}>
                    <h2>{family.name}</h2>
                    <div className="wr-prose"><Prose text={family.doc || family.attributes.goalStatement} /></div>
                    <Contents entries={catalog.children(family.id).map(entry)} picture={picture} />
                </section>
            ))}
            {loose.length > 0 && (
                <section className="wr-part" aria-label="Use cases">
                    <h2>{catalog.families.length ? 'Other use cases' : 'Use cases'}</h2>
                    <Contents entries={loose.map(entry)} picture={picture} />
                </section>
            )}
            {catalog.shared.length > 0 && (
                <section className="wr-part" aria-label="Shared workflows">
                    <h2>Shared workflows</h2>
                    <div className="wr-prose"><p>These steps are described once and performed by several {level === 'clinical' ? 'procedures' : 'workflows'}.</p></div>
                    <Contents entries={catalog.shared.map(item => ({ element: item, text: opening(item.doc), note: `Used by ${catalog.composes(item.id).length}`, onOpen: () => go({ workflow: item.id }) }))} picture={picture} />
                </section>
            )}
            {catalog.unlinked.length > 0 && (
                <section className="wr-part" aria-label="Workflows without a use case">
                    <h2>Workflows without a use case</h2>
                    <Contents entries={catalog.unlinked.map(item => ({ element: item, text: opening(item.doc), onOpen: () => go({ workflow: item.id }) }))} picture={picture} />
                </section>
            )}
        </section>
    );
}

function UseCaseChapter({ catalog, group, picture, select, workflowLink, caseLink }: {
    catalog: WorkCatalog; group: MemoElement; picture: ReaderProps['picture']; select: (id: string) => void;
    workflowLink: (item: MemoElement) => ReactNode; caseLink: (item: MemoElement) => ReactNode;
}) {
    const clinical = catalog.level === 'clinical';
    const included = catalog.children(group.id);
    const all = [group, ...included];
    const workflows = [...new Map(all.flatMap(item => catalog.realizedBy(item.id)).map(item => [item.id, item])).values()];
    const capabilities = [...new Map([...all, ...catalog.roots.filter(root => catalog.children(root.id).includes(group))]
        .flatMap(item => catalog.capabilitiesFor(item.id)).map(item => [item.id, item])).values()];
    const covered = (id: string) => workflows.length > 1 || included.length > 1 ? catalog.uses(id).filter(item => all.includes(item)) : [];
    return (
        <Chapter eyebrow={clinical ? 'Clinical use case' : 'Operational use case'} title={group.name} image={picture(group)}
            opening={<Description element={group} statement />}
            sections={[
                included.length > 0 && { title: 'Use cases', body: included.map(item => {
                    const by = catalog.realizedBy(item.id); const inside = catalog.children(item.id);
                    return (
                        <section key={item.id} className="wr-sub" aria-label={item.name}>
                            <h3>{item.name}</h3>
                            <Description element={item} />
                            {inside.length > 0 ? <p className="wr-refs">Includes {listed(inside.map(caseLink))}.</p>
                                : by.length ? <p className="wr-refs">Carried out by {listed(by.map(workflowLink))}.</p>
                                    : <p className="wr-gap">No workflow carries out this use case yet.</p>}
                        </section>
                    );
                }) },
                { title: clinical ? 'Procedures' : 'Workflows', body: workflows.length ? workflows.map(item => (
                    <section key={item.id} className="wr-sub" aria-label={item.name}>
                        <h3>{workflowLink(item)}</h3>
                        <Prose text={item.doc} />
                        {covered(item.id).length > 0 && <p className="wr-refs">{covered(item.id).length === 1 ? 'Use case' : 'Use cases'}: {listed(covered(item.id).map(useCase => useCase.name))}.</p>}
                        <Composition catalog={catalog} workflow={item} workflowLink={workflowLink} select={select} />
                    </section>
                )) : <p className="wr-gap">No workflow carries out this use case yet.</p> },
                capabilities.length > 0 && { title: 'Capabilities', body: (
                    <dl className="wr-terms">{capabilities.map(item => <div key={item.id}><dt><button type="button" className="wr-link" onClick={() => select(item.id)}>{item.name}</button></dt><dd>{item.doc}</dd></div>)}</dl>
                ) },
            ]}
            footer={<Details element={group} onSelect={select} />} />
    );
}

/** What a workflow is composed of: the shared steps it performs, and what it chooses. */
function Composition({ catalog, workflow, workflowLink, select }: { catalog: WorkCatalog; workflow: MemoElement; workflowLink: (item: MemoElement) => ReactNode; select: (id: string) => void }) {
    const bases = catalog.composedFrom(workflow.id);
    const choices = catalog.choices(workflow.id);
    return (
        <>
            {bases.length > 0 && <p className="wr-refs">Performs the shared steps of {listed(bases.map(workflowLink))}.</p>}
            {choices.map(group => (
                <p key={group.label} className="wr-refs">{group.label}: {listed(group.items.map(item => <button type="button" key={item.id} className="wr-link" title={item.doc} onClick={() => select(item.id)}>{item.name}</button>))}.</p>
            ))}
            {catalog.conflicts(workflow.id).map(([a, b]) => <p role="alert" className="wr-conflict" key={a.id + b.id}>{a.name} and {b.name} cannot be used together.</p>)}
        </>
    );
}

function WorkflowChapter({ model, catalog, workflow, picture, select, workflowLink, caseLink, openScenario }: {
    model: MemoModelDTO; catalog: WorkCatalog; workflow: MemoElement; picture: ReaderProps['picture']; select: (id: string) => void;
    workflowLink: (item: MemoElement) => ReactNode; caseLink: (item: MemoElement) => ReactNode; openScenario: (item: MemoElement) => void;
}) {
    const clinical = catalog.level === 'clinical';
    const scenarios = catalog.scenarios(workflow.id);
    const uses = catalog.uses(workflow.id);
    const composes = catalog.composes(workflow.id);
    const realized = [...new Map([workflow, ...scenarios.flatMap(item => [item, ...catalog.path(item.id).steps.map(step => step.step)])]
        .flatMap(item => clinical ? catalog.realization(item.id) : catalog.realizes(item.id)).map(item => [item.id, item])).values()];
    // The link is on a step; what a reader wants to open is the workflow that holds it.
    const other = useMemo(() => workCatalog(model, clinical ? 'operational' : 'clinical'), [model, clinical]);
    const partners = other.workflows.filter(item => realized.some(found => found.id === item.id || found.id.startsWith(item.id + '::')));
    const kind = catalog.composedFrom(workflow.id).length || catalog.choices(workflow.id).length ? 'Clinical procedure' : 'Clinical workflow';
    return (
        <Chapter eyebrow={clinical ? kind : 'Operational workflow'} title={workflow.name} image={picture(workflow)}
            opening={<>
                <Description element={workflow} />
                {uses.length > 0 && <p className="wr-refs">Carries out {listed(uses.map(caseLink))}.</p>}
                <Composition catalog={catalog} workflow={workflow} workflowLink={workflowLink} select={select} />
                {composes.length > 0 && <p className="wr-refs">Its steps are performed by {listed(composes.map(workflowLink))}.</p>}
            </>}
            sections={[
                ...scenarios.map(item => {
                    const path = catalog.path(item.id);
                    return { title: item.name, body: (
                        <>
                            <Prose text={item.doc || item.attributes.pathSummary} />
                            {path.steps.length ? <Steps steps={path.steps} ordered={!path.branching} onSelect={select} /> : <p className="wr-gap">No steps yet.</p>}
                            {path.steps.length > 0 && <button type="button" className="wr-open" onClick={() => openScenario(item)}>See it as a diagram or a table of performers</button>}
                        </>
                    ) };
                }),
                !scenarios.length && { title: 'Steps', body: <p className="wr-gap">No scenario describes this workflow yet.</p> },
                { title: clinical ? 'With the system' : 'Clinical work it serves', body: partners.length
                    ? <p>{listed(partners.map(item => <LevelLink key={item.id} level={other.level} address={{ group: other.uses(item.id)[0]?.id, workflow: item.id }}>{item.name}</LevelLink>))}</p>
                    : <p className="wr-gap">{clinical ? 'No operational workflow says yet how this is done with the system.' : 'This workflow is not linked to clinical work yet.'}</p> },
                !clinical && { title: 'What the system does', body: <SystemDuties model={model} workflow={workflow} catalog={catalog} select={select} /> },
            ]}
            footer={<Details element={workflow} onSelect={select} />} />
    );
}

function LevelLink({ level, address, children }: { level: WorkLevel; address: Record<string, string | undefined>; children: ReactNode }) {
    const open = useOpenLevel();
    return <button type="button" className="wr-link" onClick={() => open(level, address)}>{children}</button>;
}

/** The steps of an operational workflow the system performs: where functional analysis starts. */
function SystemDuties({ model, workflow, catalog, select }: { model: MemoModelDTO; workflow: MemoElement; catalog: WorkCatalog; select: (id: string) => void }) {
    const work = useMemo(() => systemWork(model), [model]);
    const useCase = catalog.uses(workflow.id)[0];
    const steps = work.useCases.find(item => item.useCase.id === useCase?.id)?.steps.filter(item => catalog.scenarios(workflow.id).some(scenario => scenario.id === item.scenario.id)) ?? [];
    if (!steps.length) return <p className="wr-gap">The system performs none of these steps yet.</p>;
    const names = [...new Set(steps.flatMap(item => item.systems.map(system => system.name)))];
    return (
        <>
            <p>{names.length ? names.join(' and ') : 'The system'} performs {steps.length} of these steps. Each one needs a function.</p>
            <Duties steps={steps} select={select} />
            <p><LevelLink level="functional" address={{ group: useCase?.id }}>See the functions behind these steps</LevelLink></p>
        </>
    );
}

function Duties({ steps, select }: { steps: ReturnType<typeof systemWork>['useCases'][number]['steps']; select: (id: string) => void }) {
    return <Steps ordered steps={steps.map(item => ({ ...item, actors: item.systems }))} onSelect={select}
        noteOf={item => item.functions?.length
            ? <small>{item.functions.length === 1 ? 'Function' : 'Functions'}: {listed(item.functions.map(fn => <button type="button" key={fn.id} className="wr-link" onClick={() => select(fn.id)}>{fn.name}</button>))}</small>
            : <small className="wr-gap">No function answers this step yet.</small>} />;
}

// ─── Functional: the steps the system performs, their functions, the parts ───

export function FunctionReader({ model, picture }: ReaderProps) {
    const work = useMemo(() => systemWork(model), [model]);
    const tree = useMemo(() => functionParts(model), [model]);
    const { go, select, ...at } = useReaderNav();
    const home = { label: LEVELS.functional.title, onOpen: () => go({}) };
    const chapter = work.useCases.find(item => item.useCase.id === at.group);
    const flow = work.flows.find(item => item.id === at.scenario);
    const flowEntries = (flows: MemoElement[], group?: string) => <Contents picture={picture} entries={flows.map(item => ({
        element: item, text: opening(item.doc), note: count(work.path(item.id).steps.length, 'step'), onOpen: () => go({ group, scenario: item.id }),
    }))} />;

    if (flow) {
        const path = work.path(flow.id);
        return (
            <section className="wr-home" aria-label={flow.name}>
                <Crumbs items={[home, ...(chapter ? [{ label: chapter.useCase.name, onOpen: () => go({ group: chapter.useCase.id }) }] : []), { label: flow.name }]} />
                <header><span className="wr-eyebrow">Functional flow</span><h1>{flow.name}</h1></header>
                <FlowExplorer key={flow.id} model={model} flowId={flow.id} diagramType="ffd" title={flow.name} summary={flow.doc}
                    steps={path.steps.map(item => ({ element: item.step, actors: item.actors, children: item.children, image: picture(item.step) }))}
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
        const system = systems.map(item => item.name).join(' and ') || 'The system';
        const missing = steps.filter(item => !item.functions.length).length;
        // A function that is already a part of another one listed is drawn there.
        const inside = (fn: MemoElement) => { const seen = new Set<string>(); for (let up = tree.parent(fn.id); up && !seen.has(up.id); up = tree.parent(up.id)) { if (functions.some(item => item.id === up!.id)) return true; seen.add(up.id); } return false; };
        return (
            <section className="wr-home" aria-label={useCase.name}>
                <Crumbs items={[home, { label: useCase.name }]} />
                <Chapter eyebrow="Functional analysis" title={useCase.name} image={picture(useCase)}
                    opening={<>
                        <p className="wr-lead">{system} performs {count(steps.length, 'step')} of this use case. {missing ? `${count(missing, 'step')} ${missing === 1 ? 'has' : 'have'} no function yet.` : 'Each step has a function.'}</p>
                        <Prose text={useCase.doc} />
                        <p className="wr-refs">From the operational use case <LevelLink level="operational" address={{ group: useCase.id }}>{useCase.name}</LevelLink>.</p>
                    </>}
                    sections={[
                        { title: 'Steps the system performs', body: steps.length ? <><p>These steps are the first level of functions: what the system must do, before anyone decides how.</p><Duties steps={steps} select={select} /></> : <p className="wr-gap">The system performs no step of this use case yet.</p> },
                        flows.length > 0 && { title: 'How the functions work together', body: flowEntries(flows, useCase.id) },
                        functions.length > 0 && { title: 'The functions broken down', body: <DecompositionTree rootLabel={system} onSelect={select} branches={functions.filter(fn => !inside(fn)).map(fn => branch(fn))} /> },
                    ]}
                    footer={<Details element={useCase} onSelect={select} />} />
            </section>
        );
    }
    return (
        <section className="wr-home" aria-label={LEVELS.functional.title}>
            {work.useCases.length > 0 && (
                <section className="wr-part" aria-label="Steps the system performs">
                    <h2>From what the system is asked to do</h2>
                    <Contents picture={picture} entries={work.useCases.map(({ useCase, steps, functions }) => ({
                        element: useCase, text: useCase.attributes.goalStatement, note: steps.length ? `${count(steps.length, 'step')} by the system, ${count(functions.length, 'function')}` : 'No step by the system yet', onOpen: () => go({ group: useCase.id }),
                    }))} />
                </section>
            )}
            {work.uncalled.length > 0 && (
                <section className="wr-part" aria-label="Flows no step calls">
                    <h2>Flows no operational step calls yet</h2>
                    <div className="wr-prose"><p>These flows describe the system from the inside. No operational use case says which work needs them.</p></div>
                    {flowEntries(work.uncalled)}
                </section>
            )}
        </section>
    );
}

// ─── The page ────────────────────────────────────────────────────────────────

function useOpenLevel() {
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
    const top = !['group', 'workflow', 'scenario'].some(name => params.get(name));

    return (
        <>
            <WorkbenchToolbar />
            <main className="el-page" data-testid={`${level}-reader-page`}>
                <div className="el-content wr-page">
                    <nav className="wr-topnav" aria-label="Level">
                        <div className="wr-levels">
                            {ORDER.map(item => (
                                <button type="button" key={item} aria-current={item === level ? 'page' : undefined} onClick={() => openLevel(item)}>{LEVELS[item].title}</button>
                            ))}
                        </div>
                        <div className="wr-actions">
                            {system && <button type="button" className="wr-link" onClick={() => goSystem(system.targetId)}>System</button>}
                            {tool && <button type="button" className="wr-edit" onClick={edit}>{LEVELS[level].edit}</button>}
                        </div>
                    </nav>
                    {top && <header className="wr-title"><h1>{LEVELS[level].title}</h1><p className="wr-lead">{LEVELS[level].about}</p></header>}
                    {!model || !has?.[level] ? <p className="wr-gap">{LEVELS[level].empty}</p>
                        : level === 'functional' ? <FunctionReader model={model} picture={picture} />
                            : <WorkflowReader key={level} model={model} picture={picture} level={level} />}
                </div>
            </main>
        </>
    );
}
