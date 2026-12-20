// ─── Next step: one concrete question at a time ──────────────────────────────
//
// Guided Pathways shows the whole method; Next step shows the one question a modeler should answer now,
// about one element, with the action that answers it. It reads only the model and its rule findings: what is
// there decides what is asked, and answering a question changes the model so the next one appears.
//
// Two sources of questions:
//
//   The use case chain of one system, in SYSMOD's analysis order (checks declared here, until they are
//   ontology rules):
//     use case   the system has none                       → state the first goal
//     use case   it has no actor                           → pick who takes part     (participatesIn)
//     use case   no workflow realizes it                   → add the workflow         (realizesUseCase)
//     workflow   it holds no scenario at all               → add the nominal path
//     scenario   it has no steps                           → add the first step
//     scenario   leaf steps nobody performs                → pick each performer      (performs)
//   A workflow that holds only alternate paths (an alarm or exception workflow) is complete: its paths name
//   their base elsewhere, which the ontology's own rule checks. A step decomposed into sub-steps is performed
//   through them, so only leaf steps are asked about.
//
//   The ontology's rule findings for the system: every closure, cross-layer and ontology rule the project's
//   rule set evaluates (the hazard chain of ISO 14971, requirement and verification traceability, allocation,
//   realization, data flow, software classification). A finding is phrased as a question about its element
//   and answered with the fix the rule names, or with the link the rule navigates.
//
// Questions are grouped into threads of work. A use case and what realizes it is one thread; a hazard and
// everything that analyses, controls and verifies it is one thread, so the risk file is worked hazard by
// hazard in the order ISO 14971 takes it (severity, situation and harm, estimate, control, requirement,
// verification, residual risk). Threads run in the method's order (context, operational, risk,
// requirements, functional, logical, implementation, realization, security, human factors, verification);
// the thread a person is working on (`focusId`) comes first, and a thread is finished before the next one.
// ─────────────────────────────────────────────────────────────────────────────

import {
    functionalFlowSteps, operationalCatalog, operationalChildren, operationalConforms, operationalWorkLevel, workflowCases,
    type MemoModelDTO, type OperationalWorkLevel, type Violation,
} from '@engine/browser';

/** The use case checks, in the method's order. */
export const NEXT_STEP_CHECKS = ['use-case', 'actor', 'workflow', 'scenario', 'step', 'performer'] as const;
export type NextStepCheck = typeof NEXT_STEP_CHECKS[number] | 'finding';

/** The method's stages, in the order Next step works them: SYSMOD's analysis, then its architecture, with assurance alongside. */
export const STAGE_ORDER = ['context', 'operational', 'risk', 'requirements', 'functional', 'logical', 'implementation', 'realization', 'security', 'humanFactors', 'verificationStage'] as const;

/** What answering a prompt writes: a use case check as the operational writer takes it (`OperationalWriteContext`), or a finding's fix. */
export type NextStepAction =
    | { operation: 'use-case'; subjectId: string }
    | { operation: 'actor'; sourceId: string }
    | { operation: 'workflow'; useCaseId: string }
    | { operation: 'scenario'; workflowId: string; scenarioKind: 'nominal' }
    | { operation: 'step'; scenarioId: string }
    | { operation: 'performers'; scenarioId: string; stepIds: string[] }
    | { operation: 'fix'; finding: Violation };

export interface NextStepPrompt {
    /** `<check>:<subject id>`, or `<rule id>:<subject id>` for a finding: stable, so a skip survives a reload. */
    id: string;
    check: NextStepCheck;
    /** The default methodology's step a use case check belongs to, by its provided id and its usage name. */
    methodStep?: string;
    methodStepName?: string;
    /** The rule a finding comes from. */
    ruleId?: string;
    /** The method stage the prompt's thread is in. */
    stage: string;
    /** The element the question is about; for a first use case, the system. */
    subjectId: string;
    /** The element whose thread this prompt is on: a use case, a hazard, or the subject itself. */
    threadId: string;
    /** Position within the thread: the order the method or the standard takes the questions in. */
    order: number;
    severity?: Violation['severity'];
    question: string;
    /** One line: the exit criterion or the rule's rationale. */
    why: string;
    /**
     * create: a name is asked; choose: an existing element is picked; assign: a performer is picked for each of several
     * steps; fix: the rule's fix or link answers it.
     */
    answer: 'create' | 'choose' | 'assign' | 'fix';
    action: NextStepAction;
}

/** A row of the method map, as much of it as Next step reads: which stages it holds and which kinds it works in. */
export interface StageLayer {
    stages: readonly string[];
    elementKinds?: readonly string[];
}

export interface NextStepOptions {
    /** The system worked on. Without one there is nothing to ask. */
    workspace: string | null;
    level?: OperationalWorkLevel;
    /** The element the person is working on: its thread comes first. */
    focusId?: string | null;
    /** Prompt ids the person skipped. */
    skipped?: ReadonlySet<string>;
    /** The rule findings for the model (`ValidationResult.violations`). Info findings are not asked about. */
    findings?: readonly Violation[];
    /** The method's rows, to place an element's kind in a stage. Absent: a built-in table of the default method's kinds. */
    layers?: readonly StageLayer[];
}

interface CheckText {
    methodStep: string;
    methodStepName: string;
    why: string;
    answer: 'create' | 'choose' | 'assign';
    question: (name: string) => string;
}

const TEXT: Record<typeof NEXT_STEP_CHECKS[number], CheckText> = {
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
        methodStep: 'STEP-SYS-05', methodStepName: 'stepSysScenarios', answer: 'assign', why: 'A scenario says who performs each step.',
        question: name => `Who performs the steps of “${name}”? Pick the user or the system for each.`,
    },
};

/**
 * How a rule's finding is asked, and where it falls in its thread. The order follows ISO 14971 for the risk
 * chain (5.4 situations, 5.5 estimation, 6 evaluation, 7.1 controls, 7.2 verification, 7.3 residual risk,
 * 7.4 benefit-risk) and IEC 62304 for software (4.3 classification, 5.4 units, 5.7 verification). A rule
 * this table does not name is still asked, in its own words, after the ones it does.
 */
interface FindingText { order: number; question: (name: string) => string }
const FINDINGS: Record<string, FindingText> = {
    // The hazard chain (ISO 14971).
    'CR-MED-002': { order: 10, question: name => `How severe is the harm “${name}” can lead to? Set its severity.` },
    'CR-MED-005': { order: 20, question: name => `How does “${name}” lead to harm? Add the hazardous situation it can cause.` },
    'CR-MED-006': { order: 22, question: name => `What harm can “${name}” cause? Link the harm.` },
    'CR-MED-027': { order: 24, question: name => `Which hazardous situation can the misuse “${name}” cause? Link it.` },
    'CR-MED-028': { order: 26, question: name => `Which hazard does the characteristic “${name}” affect? Link it.` },
    'CR-MED-007': { order: 30, question: name => `How likely and how severe is “${name}”? Estimate its probability and severity.` },
    'CR-MED-004': { order: 32, question: name => `Which risk matrix is “${name}” judged against? Link the matrix.` },
    'CR-MED-008': { order: 34, question: name => `Is “${name}” acceptable before any control? Set its acceptability.` },
    'CR-MED-001': { order: 40, question: name => `How is “${name}” controlled? Add or link a risk control that mitigates it.` },
    'XL-001': { order: 50, question: name => `Which requirement answers “${name}”? Link a requirement derived from it.` },
    'CR-MED-003': { order: 60, question: name => `How will you show the control “${name}” works? Link the verification case.` },
    'CR-MED-009': { order: 70, question: name => `Which control reduced “${name}”, and is what remains acceptable?` },
    'CR-MED-014': { order: 72, question: name => `Where is the residual risk “${name}” evaluated? Link the overall residual risk evaluation.` },
    'CR-MED-029': { order: 74, question: name => `“${name}” needs a benefit-risk analysis. Link the benefit it is weighed against.` },
    'CR-ONT-120': { order: 80, question: name => `Which function or part of the system does “${name}” concern? Trace it to the design.` },
    // Cybersecurity, worked like a hazard.
    'CR-MED-041': { order: 10, question: name => `What threatens the asset “${name}”? Link the threat.` },
    'CR-MED-040': { order: 40, question: name => `Which security requirement answers the threat “${name}”? Derive one.` },
    // Requirements and design input.
    'CR-MED-024': { order: 10, question: name => `Whose need is “${name}”? Link the user who holds it.` },
    'CR-MED-010': { order: 20, question: name => `Which need or hazard does the system requirement “${name}” come from? Link it.` },
    'CR-MED-011': { order: 20, question: name => `Which system requirement does the software requirement “${name}” come from? Link it.` },
    'XL-002': { order: 30, question: name => `What in the design satisfies “${name}”? Link the function or component.` },
    // Functions and the data they pass.
    'CR-ONT-132': { order: 30, question: name => `Which function feeds “${name}”? Connect a flow, or an output that gives it its input.` },
    'CR-ONT-133': { order: 32, question: name => `More than one function could give “${name}” its input. Connect the one that does.` },
    'CR-ONT-131': { order: 40, question: name => `Move the latency budget of “${name}” onto an end-to-end flow that names the data it bounds.` },
    'CR-MED-022': { order: 10, question: name => `Which component performs the function “${name}”? Allocate it.` },
    'CR-MED-023': { order: 20, question: name => `What triggers “${name}”, and what uses its result? Put it in a flow.` },
    // Logical and implementation.
    'CR-ONT-109': { order: 10, question: name => `Which system or component holds “${name}”? Place it.` },
    'CR-ONT-112': { order: 20, question: name => `What builds “${name}”: software, hardware or both? Realize it.` },
    'CR-ONT-117': { order: 20, question: name => `Which logical component does the software “${name}” realize? Link it.` },
    'CR-ONT-118': { order: 20, question: name => `Which logical component does the hardware “${name}” realize? Link it.` },
    'AR-IBD-001': { order: 30, question: name => `“${name}” sits inside a part but connects to nothing there. Connect its ports.` },
    'CR-ONT-116': { order: 40, question: name => `Does “${name}” touch the patient? Answer yes or no.` },
    // Software (IEC 62304).
    'CR-MED-020': { order: 10, question: name => `What is the software safety class of “${name}”? Set A, B or C.` },
    'CR-MED-021': { order: 20, question: name => `Which software requirement does “${name}” satisfy? Link it.` },
    'CR-MED-018': { order: 30, question: name => `“${name}” is class B or C: break it down into software units.` },
    'CR-MED-101': { order: 40, question: name => `“${name}” is class C: link the verification that covers it.` },
    'CR-MED-016': { order: 50, question: name => `Who supplies the SOUP “${name}”, and which version is used?` },
    'CR-MED-017': { order: 52, question: name => `Which requirement does the SOUP “${name}” meet? Link it.` },
    'CR-MED-015': { order: 54, question: name => `What are the known anomalies of “${name}”? Record them or their review.` },
    // Verification.
    'CR-MED-030': { order: 10, question: name => `How is “${name}” carried out: test, analysis, inspection or demonstration? Set its method.` },
    'CR-MED-031': { order: 20, question: name => `What does “${name}” verify? Link the requirement, function or control.` },
    'CR-MED-032': { order: 30, question: name => `What evidence does “${name}” produce? Link the test record.` },
};

/** Where the default method places a kind, for when no method rows are given. */
const DEFAULT_STAGE_KINDS: Record<string, readonly string[]> = {
    context: ['User', 'UseContext', 'UseEnvironment', 'IntendedUse', 'OperationalEntity', 'MemoActor'],
    operational: ['UseCase', 'Workflow', 'OperativeScenario', 'OperativeAction'],
    risk: ['RiskItem', 'Risk', 'ResidualRisk', 'RiskControlMeasure', 'RiskMatrix', 'FailureMode', 'FaultTreeNode', 'ReasonablyForeseeableMisuse', 'SafetyRelatedCharacteristic', 'Benefit', 'OverallResidualRiskEvaluation'],
    requirements: ['MemoRequirementElement', 'Need'],
    functional: ['MemoFunction', 'FunctionalFlow', 'FunctionalExchange'],
    logical: ['LogicalComponent', 'LogicalPort', 'LogicalInterface'],
    implementation: ['SoftwareElement', 'PhysicalElement', 'UserInterface', 'UIElement'],
    realization: ['SoftwareDeploymentUnit', 'ProcessingNode', 'RuntimeEnvironment', 'MemoryDevice'],
    security: ['CybersecurityAsset', 'Threat', 'Vulnerability', 'CyberRisk', 'TrustBoundary'],
    humanFactors: ['UseError'],
    verificationStage: ['MemoVerificationCase', 'TestRun', 'ValidationCase'],
};

/** The relations a risk-file element reaches its hazard by, either way. */
const RISK_CHAIN = new Set(['mitigates', 'tracesRisk', 'estimatedFor', 'reducedBy', 'impactsSafety', 'causes', 'evaluatedIn', 'threatenedBy', 'exploits', 'derivesCyberRequirement']);
const THREAD_ROOTS = ['Hazard', 'CybersecurityAsset', 'Threat'];

const nameOf = (model: MemoModelDTO, id: string) => model.elements[id]?.name || id;
const hasEdge = (model: MemoModelDTO, type: string, test: (edge: MemoModelDTO['relationships'][number]) => boolean) =>
    model.relationships.some(edge => edge.type === type && test(edge));
const conforms = (model: MemoModelDTO, id: string, kinds: readonly string[]) => kinds.some(kind => operationalConforms(model, id, kind));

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

function workflowsOf(model: MemoModelDTO, useCaseId: string): string[] {
    return operationalCatalog(model, 'Workflow').filter(workflow => workflowCases(model, workflow.id).includes(useCaseId)).map(workflow => workflow.id);
}

function scenariosOf(model: MemoModelDTO, workflowId: string): string[] {
    return operationalChildren(model, workflowId).filter(child => operationalConforms(model, child.id, 'OperativeScenario')).map(child => child.id);
}

function stepsOf(model: MemoModelDTO, scenarioId: string): string[] {
    return functionalFlowSteps(model, scenarioId).steps.map(item => item.step.id);
}

/** A step broken down into sub-steps: it is performed through them. */
function decomposed(model: MemoModelDTO, stepId: string): boolean {
    return operationalChildren(model, stepId).some(child => child.construct === 'action');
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

function checkPrompt(model: MemoModelDTO, check: typeof NEXT_STEP_CHECKS[number], subjectId: string, action: NextStepAction, threadId: string): NextStepPrompt {
    const text = TEXT[check];
    return {
        id: `${check}:${subjectId}`, check, methodStep: text.methodStep, methodStepName: text.methodStepName, stage: 'operational', subjectId, threadId,
        order: NEXT_STEP_CHECKS.indexOf(check), question: text.question(nameOf(model, subjectId)), why: text.why, answer: text.answer, action,
    };
}

function stable<T>(items: readonly T[], compare: (a: T, b: T) => number): T[] {
    return items.map((item, index) => ({ item, index })).sort((a, b) => compare(a.item, b.item) || a.index - b.index).map(({ item }) => item);
}

/** The open prompts of one use case's thread, in the method's order. */
function threadPrompts(model: MemoModelDTO, useCaseId: string): NextStepPrompt[] {
    const prompts: NextStepPrompt[] = [];
    if (!hasEdge(model, 'participatesIn', edge => edge.targetId === useCaseId))
        prompts.push(checkPrompt(model, 'actor', useCaseId, { operation: 'actor', sourceId: useCaseId }, useCaseId));
    const workflows = workflowsOf(model, useCaseId);
    if (!workflows.length)
        prompts.push(checkPrompt(model, 'workflow', useCaseId, { operation: 'workflow', useCaseId }, useCaseId));
    for (const workflow of workflows) {
        const scenarios = scenariosOf(model, workflow);
        // A workflow of alternate paths only (an alarm or exception workflow) is complete: each path names its base.
        if (!scenarios.length) {
            prompts.push(checkPrompt(model, 'scenario', workflow, { operation: 'scenario', workflowId: workflow, scenarioKind: 'nominal' }, useCaseId));
            continue;
        }
        for (const scenario of [...scenarios.filter(id => isNominal(model, id)), ...scenarios.filter(id => !isNominal(model, id))]) {
            const steps = stepsOf(model, scenario);
            if (!steps.length) {
                prompts.push(checkPrompt(model, 'step', scenario, { operation: 'step', scenarioId: scenario }, useCaseId));
                continue;
            }
            // One question per scenario, not per step: a path of eight unperformed steps is answered in one form.
            const unperformed = steps.filter(step => operationalConforms(model, step, 'OperativeAction') && !decomposed(model, step)
                && !hasEdge(model, 'performs', edge => edge.targetId === step));
            if (unperformed.length)
                prompts.push(checkPrompt(model, 'performer', scenario, { operation: 'performers', scenarioId: scenario, stepIds: unperformed }, useCaseId));
        }
    }
    return stable(prompts, (a, b) => a.order - b.order);
}

/** The method stage an element's kind is worked in, from the method's rows or the default method's kinds. */
export function stageOf(model: MemoModelDTO, id: string, layers?: readonly StageLayer[]): string {
    for (const layer of layers ?? []) if (layer.elementKinds?.length && conforms(model, id, layer.elementKinds) && layer.stages[0]) return layer.stages[0];
    // A cyber risk is a risk too; it is worked with security.
    if (conforms(model, id, DEFAULT_STAGE_KINDS.security)) return 'security';
    for (const [stage, kinds] of Object.entries(DEFAULT_STAGE_KINDS)) if (conforms(model, id, kinds)) return stage;
    // A kind the method does not list is placed by what it is: a step of behaviour is functional work.
    const construct = model.elements[id]?.construct;
    return construct === 'action' ? 'functional' : construct === 'requirement' ? 'requirements' : 'logical';
}

const stageRank = (stage: string) => { const rank = (STAGE_ORDER as readonly string[]).indexOf(stage); return rank < 0 ? STAGE_ORDER.length : rank; };

/**
 * The hazard (or asset, or threat) a risk-file element belongs to: the element itself when it is one, else the
 * nearest one its risk links reach, within three links.
 */
export function riskThreadOf(model: MemoModelDTO, id: string): string | undefined {
    if (conforms(model, id, THREAD_ROOTS)) return id;
    const seen = new Set([id]);
    let frontier = [id];
    for (let depth = 0; depth < 3 && frontier.length; depth++) {
        const next: string[] = [];
        for (const at of frontier) for (const edge of model.relationships) {
            if (!RISK_CHAIN.has(edge.type)) continue;
            const other = edge.sourceId === at ? edge.targetId : edge.targetId === at ? edge.sourceId : undefined;
            if (!other || seen.has(other) || !model.elements[other]) continue;
            if (conforms(model, other, THREAD_ROOTS)) return other;
            seen.add(other); next.push(other);
        }
        frontier = next;
    }
    return undefined;
}

/** Whether a finding is for this system: its element is in the system, or in no system at all. */
function inScope(model: MemoModelDTO, id: string, workspace: string): boolean {
    const systems = model.workspaceMembership?.membership[id];
    return !systems?.length || systems.includes(workspace);
}

/** A rule the table does not name is asked in its own words: the first sentence of its description, about the element. */
function fallbackQuestion(name: string, description: string): string {
    const first = description.split(/(?<=\.)\s/)[0] ?? description;
    return first.startsWith(name) ? first : `Fix “${name}”: ${first.charAt(0).toLowerCase()}${first.slice(1)}`;
}

/** The questions the rule findings ask, one per finding, each placed in a thread. */
export function findingPrompts(model: MemoModelDTO, findings: readonly Violation[], workspace: string, layers?: readonly StageLayer[]): NextStepPrompt[] {
    const seen = new Set<string>();
    const prompts: NextStepPrompt[] = [];
    for (const finding of findings) {
        if (finding.severity === 'info' || !model.elements[finding.elementId] || !inScope(model, finding.elementId, workspace)) continue;
        const id = `${finding.ruleId}:${finding.elementId}`;
        if (seen.has(id)) continue;
        seen.add(id);
        const text = FINDINGS[finding.ruleId];
        const stage = stageOf(model, finding.elementId, layers);
        const riskFile = stage === 'risk' || stage === 'security';
        const threadId = (riskFile ? riskThreadOf(model, finding.elementId) : undefined) ?? finding.elementId;
        const name = nameOf(model, finding.elementId);
        prompts.push({
            id, check: 'finding', ruleId: finding.ruleId, stage: threadId === finding.elementId ? stage : stageOf(model, threadId, layers),
            subjectId: finding.elementId, threadId, order: text?.order ?? 500, severity: finding.severity,
            question: text ? text.question(name) : fallbackQuestion(name, finding.description),
            why: finding.description, answer: 'fix', action: { operation: 'fix', finding },
        });
    }
    return prompts;
}

/** The thread an element is on: a use case thread holding it, or the risk thread it belongs to, or its own. */
export function threadOf(model: MemoModelDTO, roots: readonly string[], focusId: string | null | undefined): string | undefined {
    if (!focusId) return undefined;
    if (roots.includes(focusId)) return focusId;
    return roots.find(root => threadMembers(model, root).has(focusId)) ?? riskThreadOf(model, focusId) ?? focusId;
}

/**
 * Every open prompt for the system, ranked: the focused thread first, then threads by the method's stage and
 * the order they appear in, each thread in its own order. The first one is the question to ask now.
 */
export function nextStepPrompts(model: MemoModelDTO, options: NextStepOptions): NextStepPrompt[] {
    const { workspace, level = 'operational', focusId, skipped, findings = [], layers } = options;
    if (!workspace || !model.elements[workspace]) return [];
    const roots = threadRoots(model, workspace, level);
    const prompts = roots.length
        ? roots.flatMap(root => threadPrompts(model, root))
        : [checkPrompt(model, 'use-case', workspace, { operation: 'use-case', subjectId: workspace }, workspace)];
    prompts.push(...findingPrompts(model, findings, workspace, layers));
    const focus = threadOf(model, roots, focusId);
    const first = new Map<string, number>();
    const stageOfThread = new Map<string, number>();
    for (const [index, item] of prompts.entries()) {
        if (!first.has(item.threadId)) first.set(item.threadId, index);
        stageOfThread.set(item.threadId, Math.min(stageOfThread.get(item.threadId) ?? Infinity, stageRank(item.stage)));
    }
    const severity = (item: NextStepPrompt) => item.severity === 'error' ? 0 : 1;
    return stable(prompts.filter(item => !skipped?.has(item.id)), (a, b) =>
        Number(b.threadId === focus) - Number(a.threadId === focus)
        || stageOfThread.get(a.threadId)! - stageOfThread.get(b.threadId)!
        || first.get(a.threadId)! - first.get(b.threadId)!
        || a.order - b.order
        || severity(a) - severity(b));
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
