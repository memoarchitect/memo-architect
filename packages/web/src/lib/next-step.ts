// ─── Next step: one concrete question at a time ──────────────────────────────
//
// Guided Pathways shows the whole method; Next step shows the one question a modeler should answer now,
// about one element, with the one action that answers it. It reads only the model: what is there decides
// what is asked, and answering a question changes the model so the next one appears.
//
// This first slice covers the operational thread of one system, in SYSMOD's analysis order:
//
//   use case        the system has none                    → state the first goal
//   use case        it has no actor                        → pick who takes part     (participatesIn)
//   use case        no workflow realizes it                → add the workflow         (realizesUseCase)
//   workflow        it holds no nominal scenario           → add the nominal path
//   scenario        the nominal path has no steps          → add the first step
//   step            nobody performs it                     → pick the performer       (performs)
//
// Each check is a per-element form of a method step's exit criterion (STEP-SYS-03, 04 and 05 of the default
// methodology), which today is prose. The spec moves these checks into the ontology as rules with a
// predicate, a fix and a prompt template; until then they are declared once, here, as data.
//
// Ranking keeps a person on one thread of work: the use case they are on (`focusId`, or the thread holding
// it) comes first, then the use cases in model order, and within a thread the method order above. A prompt a
// person skipped for an element is left out until they reopen it.
// ─────────────────────────────────────────────────────────────────────────────

import {
    functionalFlowSteps, operationalCatalog, operationalChildren, operationalConforms, operationalWorkLevel, workflowCases,
    type MemoModelDTO, type OperationalWorkLevel,
} from '@engine/browser';

/** The checks of this slice, in the method's order. */
export const NEXT_STEP_CHECKS = ['use-case', 'actor', 'workflow', 'scenario', 'step', 'performer'] as const;
export type NextStepCheck = typeof NEXT_STEP_CHECKS[number];

/** What answering a prompt writes, as the operational writer takes it (`OperationalWriteContext`). */
export type NextStepAction =
    | { operation: 'use-case'; subjectId: string }
    | { operation: 'actor'; sourceId: string }
    | { operation: 'workflow'; useCaseId: string }
    | { operation: 'scenario'; workflowId: string; scenarioKind: 'nominal' }
    | { operation: 'step'; scenarioId: string }
    | { operation: 'performer'; sourceId: string };

export interface NextStepPrompt {
    /** `<check>:<subject id>`: stable, so a skip survives a reload. */
    id: string;
    check: NextStepCheck;
    /** The default methodology's step this check belongs to, by its provided id and by its usage name. */
    methodStep: string;
    methodStepName: string;
    /** The element the question is about; for a first use case, the system. */
    subjectId: string;
    /** The use case whose thread this prompt is on; absent for the first use case. */
    threadId?: string;
    question: string;
    /** One line: the exit criterion the check stands for. */
    why: string;
    /** Whether the answer creates an element (a name is asked) or links an existing one (a choice is offered). */
    answer: 'create' | 'choose';
    action: NextStepAction;
}

export interface NextStepOptions {
    /** The system worked on. Without one there is nothing to ask in this slice. */
    workspace: string | null;
    level?: OperationalWorkLevel;
    /** The element the person is working on: its thread comes first. */
    focusId?: string | null;
    /** Prompt ids the person skipped. */
    skipped?: ReadonlySet<string>;
}

interface CheckText {
    methodStep: string;
    methodStepName: string;
    why: string;
    answer: NextStepPrompt['answer'];
    question: (name: string) => string;
}

const TEXT: Record<NextStepCheck, CheckText> = {
    'use-case': {
        methodStep: 'STEP-SYS-03', methodStepName: 'stepSysOperational', answer: 'create', why: 'Each use of the system is a use case.',
        question: name => `What is ${name} used for? State the first goal.`,
    },
    actor: {
        methodStep: 'STEP-SYS-03', methodStepName: 'stepSysOperational', answer: 'choose', why: 'A use case names who takes part in it.',
        question: name => `Who takes part in “${name}”? Pick a user or an external system.`,
    },
    workflow: {
        methodStep: 'STEP-SYS-04', methodStepName: 'stepSysWorkflows', answer: 'create', why: 'Each use case is realized by a workflow.',
        question: name => `How is “${name}” carried out? Add the workflow that realizes it.`,
    },
    scenario: {
        methodStep: 'STEP-SYS-05', methodStepName: 'stepSysScenarios', answer: 'create', why: 'Each workflow has its nominal scenario.',
        question: name => `Walk through “${name}” step by step: name its nominal scenario.`,
    },
    step: {
        methodStep: 'STEP-SYS-05', methodStepName: 'stepSysScenarios', answer: 'create', why: 'A scenario is the steps of one path through the work.',
        question: name => `What happens first in “${name}”? Add the first step.`,
    },
    performer: {
        methodStep: 'STEP-SYS-05', methodStepName: 'stepSysScenarios', answer: 'choose', why: 'A scenario says who performs each step.',
        question: name => `Who performs “${name}”? Pick the user or the system.`,
    },
};

const nameOf = (model: MemoModelDTO, id: string) => model.elements[id]?.name || id;
const hasEdge = (model: MemoModelDTO, type: string, test: (edge: MemoModelDTO['relationships'][number]) => boolean) =>
    model.relationships.some(edge => edge.type === type && test(edge));

/** Whether a scenario is its workflow's nominal path; a scenario that says nothing is nominal, as the hierarchy reads it. */
export function isNominal(model: MemoModelDTO, id: string): boolean {
    return (model.elements[id]?.attributes?.scenarioKind ?? 'nominal').split('::').at(-1) === 'nominal';
}

/** The use cases of the system at the level, in model order. */
export function threadRoots(model: MemoModelDTO, workspace: string, level: OperationalWorkLevel): string[] {
    const kind = level === 'clinical' ? 'ClinicalUseCase' : 'OperationalUseCase';
    return operationalCatalog(model, kind, level === 'clinical' ? null : workspace)
        .filter(element => operationalWorkLevel(model, element.id) === level)
        .map(element => element.id);
}

/** The workflows that realize a use case. */
function workflowsOf(model: MemoModelDTO, useCaseId: string): string[] {
    return operationalCatalog(model, 'Workflow').filter(workflow => workflowCases(model, workflow.id).includes(useCaseId)).map(workflow => workflow.id);
}

function scenariosOf(model: MemoModelDTO, workflowId: string): string[] {
    return operationalChildren(model, workflowId).filter(child => operationalConforms(model, child.id, 'OperativeScenario')).map(child => child.id);
}

function stepsOf(model: MemoModelDTO, scenarioId: string): string[] {
    return functionalFlowSteps(model, scenarioId).steps.map(item => item.step.id);
}

/** Every element on a use case's thread: the use case, its workflows, their scenarios and their steps. */
export function threadMembers(model: MemoModelDTO, useCaseId: string): Set<string> {
    const members = new Set([useCaseId]);
    for (const workflow of workflowsOf(model, useCaseId)) {
        members.add(workflow);
        for (const scenario of scenariosOf(model, workflow)) {
            members.add(scenario);
            for (const step of stepsOf(model, scenario)) members.add(step);
        }
    }
    return members;
}

function prompt(model: MemoModelDTO, check: NextStepCheck, subjectId: string, action: NextStepAction, threadId?: string): NextStepPrompt {
    const text = TEXT[check];
    return {
        id: `${check}:${subjectId}`, check, methodStep: text.methodStep, methodStepName: text.methodStepName, subjectId, threadId,
        question: text.question(nameOf(model, subjectId)), why: text.why, answer: text.answer, action,
    };
}

/** The open prompts of one use case's thread, in the method's order. */
function threadPrompts(model: MemoModelDTO, useCaseId: string): NextStepPrompt[] {
    const prompts: NextStepPrompt[] = [];
    if (!hasEdge(model, 'participatesIn', edge => edge.targetId === useCaseId))
        prompts.push(prompt(model, 'actor', useCaseId, { operation: 'actor', sourceId: useCaseId }, useCaseId));
    const workflows = workflowsOf(model, useCaseId);
    if (!workflows.length)
        prompts.push(prompt(model, 'workflow', useCaseId, { operation: 'workflow', useCaseId }, useCaseId));
    for (const workflow of workflows) {
        const nominal = scenariosOf(model, workflow).filter(id => isNominal(model, id));
        if (!nominal.length) {
            prompts.push(prompt(model, 'scenario', workflow, { operation: 'scenario', workflowId: workflow, scenarioKind: 'nominal' }, useCaseId));
            continue;
        }
        for (const scenario of nominal) {
            const steps = stepsOf(model, scenario);
            if (!steps.length) {
                prompts.push(prompt(model, 'step', scenario, { operation: 'step', scenarioId: scenario }, useCaseId));
                continue;
            }
            for (const step of steps) {
                if (!operationalConforms(model, step, 'OperativeAction')) continue;
                if (!hasEdge(model, 'performs', edge => edge.targetId === step))
                    prompts.push(prompt(model, 'performer', step, { operation: 'performer', sourceId: step }, useCaseId));
            }
        }
    }
    const order = (check: NextStepCheck) => NEXT_STEP_CHECKS.indexOf(check);
    // Stable: equal checks keep the order they were found in, which is the model's.
    return prompts.map((item, index) => ({ item, index }))
        .sort((a, b) => order(a.item.check) - order(b.item.check) || a.index - b.index)
        .map(({ item }) => item);
}

/** The thread an element is on: itself when it is a use case, else the first use case whose thread holds it. */
export function threadOf(model: MemoModelDTO, roots: readonly string[], focusId: string | null | undefined): string | undefined {
    if (!focusId) return undefined;
    if (roots.includes(focusId)) return focusId;
    return roots.find(root => threadMembers(model, root).has(focusId));
}

/**
 * Every open prompt for the system, ranked: the focused thread first, then threads in model order, each in
 * the method's order. The first one is the question to ask now.
 */
export function nextStepPrompts(model: MemoModelDTO, options: NextStepOptions): NextStepPrompt[] {
    const { workspace, level = 'operational', focusId, skipped } = options;
    if (!workspace || !model.elements[workspace]) return [];
    const roots = threadRoots(model, workspace, level);
    if (!roots.length) {
        const first = prompt(model, 'use-case', workspace, { operation: 'use-case', subjectId: workspace });
        return skipped?.has(first.id) ? [] : [first];
    }
    const focus = threadOf(model, roots, focusId);
    const ordered = focus ? [focus, ...roots.filter(root => root !== focus)] : roots;
    return ordered.flatMap(root => threadPrompts(model, root)).filter(item => !skipped?.has(item.id));
}

/** The chain the thread strip shows: the use case, then its first workflow, nominal scenario and step count. */
export interface ThreadSummary {
    useCaseId: string;
    workflowId?: string;
    scenarioId?: string;
    steps: number;
    /** Checks still open on this thread. */
    open: number;
}

export function threadSummary(model: MemoModelDTO, useCaseId: string): ThreadSummary {
    const workflowId = workflowsOf(model, useCaseId)[0];
    const scenarioId = workflowId ? scenariosOf(model, workflowId).find(id => isNominal(model, id)) : undefined;
    return { useCaseId, workflowId, scenarioId, steps: scenarioId ? stepsOf(model, scenarioId).length : 0, open: threadPrompts(model, useCaseId).length };
}

/**
 * Who can answer a `choose` prompt: actors for a use case, performers for a step, as the operational workbench offers
 * them. Definitions and read-only elements are left out, except the system itself, which may perform a step.
 */
export function choicesFor(model: MemoModelDTO, item: NextStepPrompt, workspace: string | null, level: OperationalWorkLevel = 'operational'): MemoModelDTO['elements'][string][] {
    const writable = (element: MemoModelDTO['elements'][string]) => !element.isDefinition && element.provenance?.declaration.writable !== false;
    if (item.check === 'actor')
        return Object.values(model.elements).filter(element => operationalConforms(model, element.id, 'OperationalParticipant') && writable(element));
    if (item.check === 'performer') {
        const kinds = ['User', 'OperationalEntity', ...(level === 'operational' ? ['System', 'SystemOfSystems'] : [])];
        return Object.values(model.elements).filter(element => kinds.some(kind => operationalConforms(model, element.id, kind))
            && (!element.isDefinition || element.id === workspace) && element.provenance?.declaration.writable !== false);
    }
    return [];
}
