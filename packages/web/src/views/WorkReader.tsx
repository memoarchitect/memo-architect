import { Fragment, useMemo, type ReactNode } from 'react';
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
import { functionParts, kindLabel, stepOpenings, systemWork, workCatalog, type Feature, type Opening, type WorkCatalog, type WorkLevel } from '../lib/work-levels';
import { StepFacts, missingStepFacts } from '../components/StepFacts';
import { attributeLabel, inSentence, ontologyLabel } from '../lib/ontology-labels';
import { stepLinks } from '../lib/operational-steps';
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
const linkedFunctions = (functions: MemoElement[], flows: MemoElement[], open: (id: string) => void) => (functions.length ? functions : flows).map(item => <button type="button" key={item.id} className="wr-link" onClick={() => open(item.id)}>{item.name}</button>);
const answeredBy = (functions: MemoElement[], flows: MemoElement[]) => functions.length ? (functions.length === 1 ? 'Function' : 'Functions') : flows.length === 1 ? 'Functional flow' : 'Functional flows';
const listed = (items: ReactNode[], last = 'and') => items.flatMap((item, i) => i === 0 ? [item] : [i === items.length - 1 ? ` ${last} ` : ', ', item]);
const anchor = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-');

/** The sentence that opens a description. */
const opening = (text?: string) => text?.split(/\n\s*\n/)[0].replace(/\s*\n\s*/g, ' ').trim().match(/^.*?[.!?](?=\s|$)/)?.[0] ?? text?.trim();

/** A description as the author wrote it: blank lines separate paragraphs. */
function Prose({ text }: { text?: string }) {
    const paragraphs = (text ?? '').split(/\n\s*\n/).map(part => part.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);
    return <>{paragraphs.map((part, i) => <p key={i}>{part}</p>)}</>;
}

const BOUNDS = [['trigger', 'Starts when'], ['preCondition', 'Before it starts'], ['successOutcome', 'Done when'], ['expectedResult', 'Result'], ['postCondition', 'When it ends']] as const;

/** Where the work begins and ends, as far as the element says it. */
function Bounds({ element }: { element: MemoElement }) {
    const stated = BOUNDS.filter(([key]) => element.attributes[key]);
    return stated.length > 0 && <dl className="wr-bounds">{stated.map(([key, label]) => <Fragment key={key}><dt>{label}</dt><dd>{element.attributes[key]}</dd></Fragment>)}</dl>;
}

/** What a use case or workflow says about itself: the statement, then the description, then when it starts and ends. */
function Description({ element, statement }: { element: MemoElement; statement?: boolean }) {
    const { goalStatement } = element.attributes;
    const said = goalStatement && element.name.trim().toLowerCase() !== goalStatement.replace(/\.$/, '').trim().toLowerCase();
    return (
        <>
            {said && <p className={statement ? 'wr-lead' : 'wr-statement'}>{goalStatement}</p>}
            <Prose text={element.doc} />
            {!element.doc?.trim() && !said && <p className="wr-gap">No description yet.</p>}
            <Bounds element={element} />
        </>
    );
}

const HIDDEN = new Set<string>(['label', 'usageType', 'goalStatement', 'pathSummary', 'behaviorKind', ...BOUNDS.map(([key]) => key)]);

/** Everything the text above does not say, folded away at the end of the page. */
function Details({ element, onSelect }: { element: MemoElement; onSelect: (id: string) => void }) {
    const rows = [['Id', element.shortId ?? ''], ['Type', attributeLabel(element.kind)], ...Object.entries(element.attributes)
        .filter(([key]) => !HIDDEN.has(key)).map(([key, value]) => [attributeLabel(key), String(value ?? '').split('::').at(-1)!])].filter(([, value]) => value.trim());
    return (
        <details className="wr-details">
            <summary>Details</summary>
            <dl>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
            <button type="button" className="wr-link" onClick={() => onSelect(element.id)}>Open in the model</button>
        </details>
    );
}

interface Section { title: string; eyebrow?: string; body: ReactNode }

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
                        {section.eyebrow && <span className="wr-eyebrow">{section.eyebrow}</span>}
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

interface ReadStep {
    step: MemoElement; title: string; actors: MemoElement[]; functions?: MemoElement[]; flows?: MemoElement[];
    children?: MemoElement[]; chosen?: MemoElement[]; back?: { to: MemoElement; when?: string }[];
}

/** `not endpointMet` as "unless endpoint met". */
const conditionText = (when: string) => { const [, not, name] = /^(not\s+)?(.*)$/.exec(when.trim())!; return `${not ? 'Unless' : 'If'} ${/^\w+$/.test(name) ? attributeLabel(name).toLowerCase() : name}`; };

/** What a step is made of: the parts and alternatives a scenario picked, or all it offers when nothing is picked. */
function StepParts({ item, links, own, onSelect }: { item: ReadStep; links: ReturnType<typeof stepLinks>; own?: boolean; onSelect: (id: string) => void }) {
    const button = (el: MemoElement) => <button type="button" key={el.id} className="wr-link" onClick={() => onSelect(el.id)}>{el.name}</button>;
    const chosen = item.chosen ?? [], children = item.children ?? [];
    const varied = children.filter(child => links.alternatives(child.id).length), plain = children.filter(child => !varied.includes(child));
    const included = own ? plain : plain.filter(child => chosen.includes(child));
    if (!included.length && !varied.length) return null;
    return <>
        {included.length > 0 && <small>Includes {listed(included.map(button))}</small>}
        {varied.map(child => {
            const picked = links.alternatives(child.id).filter(option => chosen.includes(option));
            if (own) return <small key={child.id}>{child.name}, one of: {listed(links.alternatives(child.id).map(button), 'or')}</small>;
            return picked.length ? <small key={child.id}>{child.name}: {listed(picked.map(button))}</small> : <small key={child.id} className="wr-gap">{child.name} not chosen yet</small>;
        })}
    </>;
}

/** A step opened into the steps of the next level that refine it, each with who performs it and the function behind it. */
function StepOpening({ model, opening: { workflow, scenario, steps }, named, links, onSelect }: { model: MemoModelDTO; opening: Opening; /** Says which scenario the steps are in, where a step opens into several. */ named: boolean; links: ReturnType<typeof stepLinks>; onSelect: (id: string) => void }) {
    // A step inside another is done by whoever does that one, unless it says otherwise.
    const performersOf = (step: MemoElement): MemoElement[] => {
        const own = links.performers(step.id), above = model.elements[step.parentAction ?? ''];
        return own.length || !above || above.id === scenario.id ? own : performersOf(above);
    };
    return (
        <details className="wr-opens">
            <summary>{count(steps.length, 'operational step')}{named && <> in “{workflow.name}”, {scenario.name}</>}</summary>
            <ol>{steps.map(step => {
                const functions = links.functions(step.id), flows = links.flows(step.id), actors = performersOf(step);
                return <li key={step.id}>
                    <button type="button" className="wr-step" onClick={() => onSelect(step.id)}>{links.title(step)}</button>
                    {actors.length > 0 && <small>{actors.map(actor => actor.name).join(', ')}</small>}
                    {functions.length + flows.length > 0 && <small>{answeredBy(functions, flows)}: {listed(linkedFunctions(functions, flows, onSelect))}</small>}
                </li>;
            })}</ol>
            <LevelLink level="operational" address={{ workflow: workflow.id, scenario: scenario.id }}>See the whole scenario</LevelLink>
        </details>
    );
}

interface StepsProps {
    model: MemoModelDTO; steps: ReadStep[]; ordered: boolean; onSelect: (id: string) => void; noteOf?: (step: ReadStep) => ReactNode;
    /** The steps of the next level each step opens into. */
    opensInto?: (step: ReadStep) => Opening[];
    /** Whether the steps are this workflow's own rather than shared ones it performs. */
    isOwn?: (step: MemoElement) => boolean;
    /** Leaves out what belongs to another subject that shares the step. */
    hides?: (item: MemoElement) => boolean;
}

/** The steps as a numbered list: what is done, who does it, what it uses and what it takes. */
function Steps({ model, steps, ordered, onSelect, noteOf, opensInto, isOwn = () => true, hides }: StepsProps) {
    const List = ordered ? 'ol' : 'ul';
    const links = useMemo(() => stepLinks(model), [model]);
    const missing = missingStepFacts(steps.map(item => item.step), links);
    return (
        <><List className="wr-steps">
            {steps.map(item => (
                <li key={item.step.id}>
                    <button type="button" className="wr-step" onClick={() => onSelect(item.step.id)}>{item.title}</button>
                    {(item.step.attributes.taskGoal || item.step.doc) && <p>{item.step.attributes.taskGoal || item.step.doc}</p>}
                    {noteOf ? noteOf(item) : item.actors.length > 0 && <small>{item.actors.map(actor => actor.name).join(', ')}</small>}
                    <StepParts item={item} links={links} own={isOwn(item.step)} onSelect={onSelect} />
                    <StepFacts model={model} stepId={item.step.id} links={links} onSelect={onSelect} hides={hides} />
                    {item.back?.map(({ to, when }) => <small key={to.id} className="wr-back">{when ? `${conditionText(when)}, go back to` : 'Goes back to'} “{links.title(to)}”</small>)}
                    {opensInto?.(item).map((opening, _, all) => <StepOpening key={opening.scenario.id} model={model} opening={opening} named={all.length > 1} links={links} onSelect={onSelect} />)}
                </li>
            ))}
        </List>
        {missing && <p className="wr-gap">{missing}</p>}</>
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
    const go = (address: { subject?: string; group?: string; workflow?: string; scenario?: string }) => {
        setParams(new URLSearchParams(Object.entries(address).filter((entry): entry is [string, string] => !!entry[1])), { replace: false });
        if (typeof window.scrollTo === 'function') document.querySelector('.wr-chapter, .wr-contents')?.closest('main')?.scrollTo?.({ top: 0 });
    };
    return { go, select, subject: params.get('subject') ?? undefined, group: params.get('group') ?? undefined, workflow: params.get('workflow') ?? undefined, scenario: params.get('scenario') ?? undefined };
}

// ─── Clinical and operational: subject, use case, workflow, scenario, steps ───────────

export function WorkflowReader({ model, picture, level }: ReaderProps & { level: 'clinical' | 'operational' }) {
    const catalog = useMemo(() => workCatalog(model, level), [model, level]);
    const links = useMemo(() => stepLinks(model), [model]);
    const { go, select, ...at } = useReaderNav();
    const home = { label: LEVELS[level].title, onOpen: () => go({}) };
    const group = catalog.useCases.find(item => item.id === at.group);
    const workflow = catalog.workflows.find(item => item.id === at.workflow);
    const scenario = workflow && catalog.scenarios(workflow.id).find(item => item.id === at.scenario);
    const subject = catalog.subjects.subjects.find(item => item.id === at.subject) ?? (workflow && !group ? catalog.subjects.subjectsOf(workflow.id)[0] : undefined);
    const link = (item: MemoElement, onOpen: () => void) => <button type="button" key={item.id} className="wr-link" onClick={onOpen}>{item.name}</button>;
    const workflowLink = (item: MemoElement) => link(item, () => go({ group: group?.id, workflow: item.id }));
    const subjectLink = (item: MemoElement) => link(item, () => go({ subject: item.id }));
    // Without a picture of its own, a subject has that of the use case it carries out. A wider use case may picture something else.
    const pictureOf = (item: MemoElement): string | undefined =>
        [item, ...catalog.subjects.workflowsOf(item).flatMap(found => catalog.uses(found.id))].map(picture).find(Boolean);
    const crumbs = [home, ...(subject ? [{ label: subject.name, onOpen: () => go({ subject: subject.id }) }] : []), ...(group ? [{ label: group.name, onOpen: () => go({ group: group.id }) }] : [])];

    // A workflow often has the name of the subject that has it: the trail then says which of the two it is.
    const trailName = workflow?.name === subject?.name ? 'Workflow' : workflow?.name ?? '';

    if (workflow && scenario) {
        const path = catalog.path(scenario.id);
        return (
            <section className="wr-home" aria-label={scenario.name}>
                <Crumbs items={[...crumbs, { label: trailName, onOpen: () => go({ subject: subject?.id, group: group?.id, workflow: workflow.id }) }, { label: scenario.name }]} />
                <header><span className="wr-eyebrow">Scenario</span><h1>{scenario.name}</h1></header>
                <FlowExplorer key={scenario.id} model={model} flowId={scenario.id} diagramType="ofd" title={scenario.name}
                    summary={scenario.attributes.pathSummary || scenario.doc}
                    steps={path.steps.map(item => ({ element: item.step, actors: item.actors, children: item.children, image: picture(item.step), facts: <StepFacts model={model} stepId={item.step.id} links={links} hides={hiddenFor(catalog, workflow.id)} /> }))}
                    controls={path.controls} ordered={path.ordered} branching={path.branching} diagrams={path.diagrams}
                    traceabilityNote="A step is performed by people or by the system. The steps the system performs are answered by its functions."
                    onSelectElement={select} />
            </section>
        );
    }
    if (workflow) return (
        <section className="wr-home" aria-label={workflow.name}>
            <Crumbs items={[...crumbs, { label: trailName }]} />
            <WorkflowChapter {...{ model, catalog, workflow, picture, select }} workflowLink={workflowLink} subjectLink={subjectLink}
                caseLink={item => link(item, () => go({ group: item.id }))}
                openScenario={item => go({ subject: subject?.id, group: group?.id, workflow: workflow.id, scenario: item.id })} />
        </section>
    );
    if (subject) return (
        <section className="wr-home" aria-label={subject.name}>
            <Crumbs items={[home, { label: subject.name }]} />
            <SubjectChapter {...{ model, catalog, subject, select, workflowLink }} picture={pictureOf} caseLink={item => link(item, () => go({ group: item.id }))}
                openScenario={(owner, item) => go({ subject: subject.id, workflow: owner.id, scenario: item.id })} />
        </section>
    );
    if (group) return (
        <section className="wr-home" aria-label={group.name}>
            <Crumbs items={[home, { label: group.name }]} />
            <UseCaseChapter {...{ model, catalog, group, picture, select, workflowLink, subjectLink }} caseLink={item => link(item, () => go({ group: item.id }))} />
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
            {[...new Set(catalog.subjects.subjects.map(item => item.kind))].map(kind => (
                <section key={kind} className="wr-part" aria-label={plural(kindLabel(model, kind))}>
                    <h2>{plural(kindLabel(model, kind))}</h2>
                    <Contents entries={catalog.subjects.subjects.filter(item => item.kind === kind).map(item => ({ element: item, text: opening(item.doc), onOpen: () => go({ subject: item.id }) }))} picture={pictureOf} />
                </section>
            ))}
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
                    <div className="wr-prose"><p>These workflows are described once. The scenarios of others reuse their steps.</p></div>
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

function UseCaseChapter({ model, catalog, group, picture, select, workflowLink, subjectLink, caseLink }: {
    model: MemoModelDTO; catalog: WorkCatalog; group: MemoElement; picture: ReaderProps['picture']; select: (id: string) => void;
    workflowLink: (item: MemoElement) => ReactNode; subjectLink: (item: MemoElement) => ReactNode; caseLink: (item: MemoElement) => ReactNode;
}) {
    const clinical = catalog.level === 'clinical';
    const included = catalog.children(group.id);
    const all = [group, ...included];
    const workflows = [...new Map(all.flatMap(item => catalog.realizedBy(item.id)).map(item => [item.id, item])).values()];
    const capabilities = [...new Map([...all, ...catalog.roots.filter(root => catalog.children(root.id).includes(group))]
        .flatMap(item => catalog.capabilitiesFor(item.id)).map(item => [item.id, item])).values()];
    // What has the workflow, such as a procedure, is named in its place.
    const subjectOf = (item: MemoElement) => catalog.subjects.subjectsOf(item.id)[0];
    const carrier = (item: MemoElement) => { const subject = subjectOf(item); return subject ? subjectLink(subject) : workflowLink(item); };
    const subjectKinds = [...new Set(workflows.map(item => subjectOf(item)?.kind))];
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
                                : by.length ? <p className="wr-refs">Carried out by {listed(by.map(carrier))}.</p>
                                    : <p className="wr-gap">No workflow carries out this use case yet.</p>}
                        </section>
                    );
                }) },
                { title: subjectKinds.length === 1 && subjectKinds[0] ? plural(kindLabel(model, subjectKinds[0])) : 'Workflows', body: workflows.length ? workflows.map(item => (
                    <section key={item.id} className="wr-sub" aria-label={item.name}>
                        <h3>{carrier(item)}</h3>
                        <Prose text={(subjectOf(item) ?? item).doc} />
                        {covered(item.id).length > 0 && <p className="wr-refs">{covered(item.id).length === 1 ? 'Use case' : 'Use cases'}: {listed(covered(item.id).map(useCase => useCase.name))}.</p>}
                        <Composition catalog={catalog} workflow={item} workflowLink={workflowLink} />
                    </section>
                )) : <p className="wr-gap">No workflow carries out this use case yet.</p> },
                capabilities.length > 0 && { title: 'Capabilities', body: (
                    <dl className="wr-terms">{capabilities.map(item => <div key={item.id}><dt><button type="button" className="wr-link" onClick={() => select(item.id)}>{item.name}</button></dt><dd>{item.doc}</dd></div>)}</dl>
                ) },
            ]}
            footer={<Details element={group} onSelect={select} />} />
    );
}

/** The shared workflows whose steps this one's scenarios perform. */
function Composition({ catalog, workflow, workflowLink }: { catalog: WorkCatalog; workflow: MemoElement; workflowLink: (item: MemoElement) => ReactNode }) {
    const bases = catalog.composedFrom(workflow.id);
    return bases.length > 0 && <p className="wr-refs">Builds on {listed(bases.map(workflowLink))}.</p>;
}

const plural = (label: string) => label.endsWith('s') ? label : `${label}s`;

/** On a page of one subject, what belongs to another that shares the step is left out. */
const hiddenFor = (catalog: WorkCatalog, workflowId: string) => {
    const own = catalog.subjects.subjectsOf(workflowId);
    return (item: MemoElement) => own.length > 0 && catalog.subjects.subjects.some(subject => subject.id === item.owner && !own.includes(subject));
};

/** A scenario's steps, each one opening into the steps of the next level. */
function ScenarioSteps({ model, catalog, workflow, scenario, select, openScenario }: {
    model: MemoModelDTO; catalog: WorkCatalog; workflow: MemoElement; scenario: MemoElement; select: (id: string) => void; openScenario: () => void;
}) {
    const path = catalog.path(scenario.id);
    const openings = useOpenings(model, catalog);
    if (!path.steps.length) return <p className="wr-gap">No steps yet.</p>;
    return <>
        <Steps model={model} steps={path.steps} ordered={path.ordered} onSelect={select} isOwn={step => step.id.startsWith(workflow.id + '::')} hides={hiddenFor(catalog, workflow.id)}
            opensInto={openings && (item => openings(item.step.id, workflow.id))} />
        <button type="button" className="wr-open" onClick={openScenario}>See it as a diagram or a table of performers</button>
    </>;
}

function useOpenings(model: MemoModelDTO, catalog: WorkCatalog) {
    return useMemo(() => catalog.level === 'clinical' ? stepOpenings(model, catalog, workCatalog(model, 'operational')) : undefined, [model, catalog]);
}

/** What an element's kind has a place for, one section each, in the order the ontology declares them. */
function SubjectChapter({ model, catalog, subject, picture, select, workflowLink, caseLink, openScenario }: {
    model: MemoModelDTO; catalog: WorkCatalog; subject: MemoElement; picture: ReaderProps['picture']; select: (id: string) => void;
    workflowLink: (item: MemoElement) => ReactNode; caseLink: (item: MemoElement) => ReactNode; openScenario: (workflow: MemoElement, scenario: MemoElement) => void;
}) {
    const { features, isWorkflowFeature, workflowsOf } = catalog.subjects;
    const useCases = workflowsOf(subject).flatMap(item => catalog.uses(item.id));
    // The steps belong to the scenarios, and those are read on the workflow's own page.
    const workflowBody = (feature: Feature) => feature.values.map(workflow => {
        const scenarios = catalog.scenarios(workflow.id);
        return (
            <section key={workflow.id} className="wr-sub" aria-label={workflow.name}>
                <h3>{workflowLink(workflow)}</h3>
                <Prose text={workflow.doc} />
                <Bounds element={workflow} />
                <Composition catalog={catalog} workflow={workflow} workflowLink={workflowLink} />
                {scenarios.length > 0 ? <p className="wr-refs">{scenarios.length === 1 ? 'Scenario' : 'Scenarios'}: {listed(scenarios.map(item => <button type="button" key={item.id} className="wr-link" onClick={() => openScenario(workflow, item)}>{item.name}</button>))}.</p>
                    : <p className="wr-gap">No scenario describes this workflow yet.</p>}
            </section>
        );
    });
    const all = features(subject);
    return (
        <Chapter eyebrow={kindLabel(model, subject.kind)} title={subject.name} image={picture(subject)}
            opening={<>
                <Description element={subject} />
                {useCases.length > 0 && <p className="wr-refs">Carries out {listed(useCases.map(caseLink))}.</p>}
            </>}
            sections={[...all.filter(item => !isWorkflowFeature(item)), ...all.filter(isWorkflowFeature)].map(feature => ({
                title: feature.title,
                body: !feature.values.length ? <p className="wr-gap">None recorded yet.</p>
                    : isWorkflowFeature(feature) ? workflowBody(feature) : <Values model={model} items={feature.values} select={select} />,
            }))}
            footer={<Details element={subject} onSelect={select} />} />
    );
}

/** Elements by name, with what each says and what it leads to. */
function Values({ model, items, select }: { model: MemoModelDTO; items: MemoElement[]; select: (id: string) => void }) {
    const traces = new Set((model.registries?.relationships ?? []).filter(item => item.isTrace).map(item => item.name));
    const button = (item: MemoElement) => <button type="button" key={item.id} className="wr-link" onClick={() => select(item.id)}>{item.name}</button>;
    const said = (item: MemoElement) => Object.entries(item.attributes).filter(([key, value]) => value && !SELF.has(key) && !HIDDEN.has(key));
    const leads = (item: MemoElement) => model.relationships.filter(edge => edge.sourceId === item.id && traces.has(edge.type) && model.elements[edge.targetId]);
    if (items.every(item => !item.doc && !said(item).length && !leads(item).length)) return <p>{listed(items.map(button))}</p>;
    return <dl className="wr-terms">{items.map(item => (
        <div key={item.id}><dt>{button(item)}</dt><dd>
            {item.doc}
            {said(item).map(([key, value]) => <p key={key}>{attributeLabel(key)}: {value}</p>)}
            {leads(item).map(edge => <p key={edge.id} className="wr-refs">{ontologyLabel(model.registries, edge.type)}: {button(model.elements[edge.targetId])}</p>)}
        </dd></div>
    ))}</dl>;
}
const SELF = new Set(['providedId', 'actionType']);

function WorkflowChapter({ model, catalog, workflow, picture, select, workflowLink, subjectLink, caseLink, openScenario }: {
    model: MemoModelDTO; catalog: WorkCatalog; workflow: MemoElement; picture: ReaderProps['picture']; select: (id: string) => void;
    workflowLink: (item: MemoElement) => ReactNode; subjectLink: (item: MemoElement) => ReactNode; caseLink: (item: MemoElement) => ReactNode; openScenario: (item: MemoElement) => void;
}) {
    const clinical = catalog.level === 'clinical';
    const scenarios = catalog.scenarios(workflow.id);
    const uses = catalog.uses(workflow.id);
    const composes = catalog.composes(workflow.id);
    const subjects = catalog.subjects.subjectsOf(workflow.id);
    const openings = useOpenings(model, catalog);
    // The link is on a step; what a reader wants to open is the workflow that holds it.
    const other = useMemo(() => workCatalog(model, clinical ? 'operational' : 'clinical'), [model, clinical]);
    const steps = scenarios.flatMap(item => catalog.path(item.id).steps.map(step => step.step));
    const linked = catalog.realizes(workflow.id).filter(item => other.workflows.includes(item));
    const found = clinical ? steps.flatMap(step => openings?.(step.id, workflow.id).map(item => item.workflow) ?? [])
        : linked.length ? linked : steps.flatMap(step => catalog.realizes(step.id)).flatMap(step => other.workflowOf(step.id) ?? []);
    const partners = [...new Map(found.map(item => [item.id, item])).values()];
    return (
        <Chapter eyebrow={clinical ? 'Clinical workflow' : 'Operational workflow'} title={workflow.name} image={picture(workflow)}
            opening={<>
                <Description element={workflow} />
                {!BOUNDS.some(([key]) => workflow.attributes[key]) && <p className="wr-gap">This workflow does not say yet when it starts and ends.</p>}
                {subjects.length > 0 && <p className="wr-refs">{listed(subjects.map(subjectLink))} ({inSentence(kindLabel(model, subjects[0].kind))}) has this workflow.</p>}
                {uses.length > 0 && <p className="wr-refs">Carries out {listed(uses.map(caseLink))}.</p>}
                <Composition catalog={catalog} workflow={workflow} workflowLink={workflowLink} />
                {composes.length > 0 && <p className="wr-refs">Reused by {listed(composes.map(workflowLink))}.</p>}
            </>}
            sections={[
                ...scenarios.map(item => ({ title: item.name, eyebrow: `${attributeLabel(item.attributes.scenarioKind?.split('::').at(-1) || 'nominal')} scenario`, body: (
                    <>
                        <Prose text={item.doc || item.attributes.pathSummary} />
                        <Bounds element={item} />
                        <ScenarioSteps {...{ model, catalog, workflow, select }} scenario={item} openScenario={() => openScenario(item)} />
                    </>
                ) })),
                !scenarios.length && { title: 'Scenarios', body: <p className="wr-gap">No scenario describes this workflow yet.</p> },
                // Shared steps are done with the system in the workflows that perform them.
                (partners.length > 0 || !composes.length) && { title: clinical ? 'With the system' : 'Clinical work it serves', body: partners.length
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
    if (!steps.length) return <p className="wr-gap">The system performs no step of these scenarios yet.</p>;
    const names = [...new Set(steps.flatMap(item => item.systems.map(system => system.name)))];
    return (
        <>
            <p>{names.length ? listed(names) : 'The system'} {names.length > 1 ? 'perform' : 'performs'} {steps.length} of the steps in {catalog.scenarios(workflow.id).length > 1 ? 'these scenarios' : 'this scenario'}. Each one needs a function.</p>
            <Duties model={model} steps={steps} select={select} />
            <p><LevelLink level="functional" address={{ group: useCase?.id }}>See the functions behind these steps</LevelLink></p>
        </>
    );
}

function Duties({ model, steps, select }: { model: MemoModelDTO; steps: ReturnType<typeof systemWork>['useCases'][number]['steps']; select: (id: string) => void }) {
    return <Steps model={model} ordered steps={steps.map(item => ({ ...item, actors: item.systems }))} onSelect={select}
        noteOf={({ functions = [], flows = [] }) => functions.length + flows.length
            ? <small>{answeredBy(functions, flows)}: {listed(linkedFunctions(functions, flows, select))}</small>
            : <small className="wr-gap">No function answers this step yet.</small>} />;
}

// ─── Functional: the steps the system performs, their functions, the parts ───

export function FunctionReader({ model, picture }: ReaderProps) {
    const links = useMemo(() => stepLinks(model), [model]);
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
        const system = listed(systems.map(item => item.name)).join('') || 'The system';
        const missing = steps.filter(item => !item.functions.length && !item.flows.length).length;
        // A function that is already a part of another one listed is drawn there.
        const inside = (fn: MemoElement) => { const seen = new Set<string>(); for (let up = tree.parent(fn.id); up && !seen.has(up.id); up = tree.parent(up.id)) { if (functions.some(item => item.id === up!.id)) return true; seen.add(up.id); } return false; };
        return (
            <section className="wr-home" aria-label={useCase.name}>
                <Crumbs items={[home, { label: useCase.name }]} />
                <Chapter eyebrow="Functional analysis" title={useCase.name} image={picture(useCase)}
                    opening={<>
                        <p className="wr-lead">{system} {systems.length > 1 ? 'perform' : 'performs'} {count(steps.length, 'step')} of this use case. {missing ? `${count(missing, 'step')} ${missing === 1 ? 'has' : 'have'} no function yet.` : 'Each step has a function.'}</p>
                        <Prose text={useCase.doc} />
                        <p className="wr-refs">From the operational use case <LevelLink level="operational" address={{ group: useCase.id }}>{useCase.name}</LevelLink>.</p>
                    </>}
                    sections={[
                        { title: 'Steps the system performs', body: steps.length ? <><p>These steps are the first level of functions: what the system must do, before anyone decides how.</p><Duties model={model} steps={steps} select={select} /></> : <p className="wr-gap">The system performs no step of this use case yet.</p> },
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
    const top = !['subject', 'group', 'workflow', 'scenario'].some(name => params.get(name));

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
