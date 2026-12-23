// ─── Next step: build the model top down, one question at a time ─────────────
//
// Most models are thin: a context, a few use cases, little else. A guide that starts from rule findings has
// little to say about them, and what it says is about the parts built last. Next step instead builds the model
// in the order an architecture is built (Arcadia's operational, system, logical and physical perspectives, as
// MEMO's method rows lay them out), and asks one question at a time about the layer being built:
//
//   1 Context              who uses the system, where, and what it is intended for
//   2 Clinical Procedures  the care team or setting, its clinical use cases, their workflows, paths, steps, performers
//   3 Operational flows    the same with the system, each use case realizing a clinical one
//   4 Functional           the parent function, the function each system step calls, the functional flows
//   5 Logical              the components, and every function allocated to one
//   6 Software, hardware   what realizes each component, requirements, satisfaction, software class
//   7 Realization          deployment onto processing nodes
//   8 Risk, verification   the risk file hazard by hazard (ISO 14971 order), cybersecurity, verification
//
// A layer's questions are its build questions (is the thing there, is it linked to the layer above) and then
// the rule findings of its own kinds. The layer being built is the first one with an open question; the
// panel shows only its questions, so a person finishes context before clinical flows, and so on. Skipping
// every question of a layer moves on to the next: the order guides, it does not lock.
//
// Within a layer, questions come in threads: a use case and what realizes it, a hazard and what analyses,
// controls and verifies it. The thread a person is working on (`focusId`) comes first.
// ─────────────────────────────────────────────────────────────────────────────

import {
    functionalFlowSteps, functionalStructure, operationalCatalog, operationalChildren, operationalConforms, operationalWorkLevel, workflowCases,
    type MemoModelDTO, type OperationalWorkLevel, type Violation,
} from '@engine/browser';
import { stepLinks } from './operational-steps';
import { scenarioSteps } from './scenario-steps';

/** The layers in the order they are built. */
export const NEXT_STEP_LAYERS = [
    { key: 'context', label: 'Context', row: 'layerContext' },
    { key: 'clinical', label: 'Clinical Procedures', row: 'layerOperational' },
    { key: 'operational', label: 'Operational flows', row: 'layerOperational' },
    { key: 'functional', label: 'Functional flows and tree', row: 'layerFunctional' },
    { key: 'logical', label: 'Logical architecture', row: 'layerLogical' },
    { key: 'implementation', label: 'Software and hardware', row: 'layerImplementation' },
    { key: 'realization', label: 'Realization', row: 'layerRealization' },
    { key: 'assurance', label: 'Risk and verification', row: 'disciplineSafetyRisk' },
] as const;
export type NextStepLayer = typeof NEXT_STEP_LAYERS[number]['key'];

/** Which layer a method stage's findings belong to. */
const LAYER_OF_STAGE: Record<string, NextStepLayer> = {
    context: 'context', operational: 'operational', functional: 'functional', logical: 'logical',
    implementation: 'implementation', requirements: 'implementation', realization: 'realization',
    risk: 'assurance', security: 'assurance', humanFactors: 'assurance', verificationStage: 'assurance',
};

/** What answering a prompt does. Chain operations are the operational writer's (`OperationalWriteContext`). */
export type NextStepAction =
    | { operation: 'create-kind'; kinds: string[] }
    | { operation: 'context'; level: 'clinical' }
    | { operation: 'use-case'; level: OperationalWorkLevel; subjectId: string }
    | { operation: 'actor'; level: OperationalWorkLevel; sourceId: string }
    | { operation: 'workflow'; level: OperationalWorkLevel; useCaseId: string }
    | { operation: 'scenario'; level: OperationalWorkLevel; workflowId: string; scenarioKind: 'nominal' }
    | { operation: 'step'; level: OperationalWorkLevel; scenarioId: string }
    | { operation: 'performers'; level: OperationalWorkLevel; scenarioId: string; stepIds: string[] }
    | { operation: 'refine'; level: 'operational'; sourceId: string }
    | { operation: 'function-root' }
    | { operation: 'functions'; level: 'operational'; scenarioId: string; stepIds: string[] }
    | { operation: 'open-layer'; row: string }
    | { operation: 'fix'; finding: Violation };

export type NextStepCheck =
    | 'users' | 'use-context' | 'intended-use' | 'clinical-subject' | 'use-case' | 'actor' | 'workflow' | 'scenario' | 'step' | 'performer'
    | 'realizes-clinical' | 'function-root' | 'step-function' | 'functional-flow' | 'components' | 'implementation' | 'requirements'
    | 'deployment' | 'finding';

export interface NextStepPrompt {
    /** `<check>:<subject id>`, or `<rule id>:<subject id>` for a finding: stable, so a skip survives a reload. */
    id: string;
    check: NextStepCheck;
    layer: NextStepLayer;
    /** The rule a finding comes from. */
    ruleId?: string;
    /** The element the question is about; for a question about the whole system, the system. */
    subjectId: string;
    /** The element whose thread this prompt is on: a use case, a hazard, or the subject itself. */
    threadId: string;
    /** Position within the layer's thread: the order the method or the standard takes the questions in. */
    order: number;
    severity?: Violation['severity'];
    question: string;
    /** One line: what the method or the rule asks for. */
    why: string;
    /**
     * name: a name is typed and the element is made; create: the New element form for the given kinds; choose:
     * one existing element is picked; assign: one is picked for each of several steps; do: one button does it;
     * open: the layer's workbench is where it is done; fix: the rule's fix or link answers it.
     */
    answer: 'name' | 'create' | 'choose' | 'assign' | 'do' | 'open' | 'fix';
    action: NextStepAction;
}

export interface NextStepOptions {
    /** The system worked on. Without one there is nothing to ask. */
    workspace: string | null;
    /** The element the person is working on: its thread comes first within its layer. */
    focusId?: string | null;
    /** Prompt ids the person skipped. */
    skipped?: ReadonlySet<string>;
    /** The rule findings for the model (`ValidationResult.violations`). Info findings are not asked about. */
    findings?: readonly Violation[];
    /** The method's rows, to place a finding's kind in a stage. Absent: the default method's kinds. */
    layers?: readonly StageLayer[];
}

/** A row of the method map, as much of it as Next step reads. */
export interface StageLayer {
    stages: readonly string[];
    elementKinds?: readonly string[];
}

/**
 * How a rule's finding is asked, and where it falls in its thread. The risk chain follows ISO 14971 (5.4
 * situations, 5.5 estimation, 6 evaluation, 7.1 controls, 7.2 verification, 7.3 residual risk, 7.4
 * benefit-risk); software follows IEC 62304 (4.3 classification, 5.4 units, 5.7 verification). A rule this
 * table does not name is asked in its own first sentence, after the ones it does.
 */
interface FindingText { order: number; question: (name: string) => string }
const FINDINGS: Record<string, FindingText> = {
    'CR-MED-002': { order: 110, question: name => `How severe is the harm “${name}” can lead to? Set its severity.` },
    'CR-MED-005': { order: 120, question: name => `How does “${name}” lead to harm? Add the hazardous situation it can cause.` },
    'CR-MED-006': { order: 122, question: name => `What harm can “${name}” cause? Link the harm.` },
    'CR-MED-027': { order: 124, question: name => `Which hazardous situation can the misuse “${name}” cause? Link it.` },
    'CR-MED-028': { order: 126, question: name => `Which hazard does the characteristic “${name}” affect? Link it.` },
    'CR-MED-007': { order: 130, question: name => `How likely and how severe is “${name}”? Estimate its probability and severity.` },
    'CR-MED-004': { order: 132, question: name => `Which risk matrix is “${name}” judged against? Link the matrix.` },
    'CR-MED-008': { order: 134, question: name => `Is “${name}” acceptable before any control? Set its acceptability.` },
    'CR-MED-001': { order: 140, question: name => `How is “${name}” controlled? Add or link a risk control that mitigates it.` },
    'XL-001': { order: 150, question: name => `Which requirement answers “${name}”? Link a requirement derived from it.` },
    'CR-MED-003': { order: 160, question: name => `How will you show the control “${name}” works? Link the verification case.` },
    'CR-MED-009': { order: 170, question: name => `Which control reduced “${name}”, and is what remains acceptable?` },
    'CR-MED-014': { order: 172, question: name => `Where is the residual risk “${name}” evaluated? Link the overall residual risk evaluation.` },
    'CR-MED-029': { order: 174, question: name => `“${name}” needs a benefit-risk analysis. Link the benefit it is weighed against.` },
    'CR-ONT-120': { order: 180, question: name => `Which function or part of the system does “${name}” concern? Trace it to the design.` },
    'CR-MED-041': { order: 110, question: name => `What threatens the asset “${name}”? Link the threat.` },
    'CR-MED-040': { order: 140, question: name => `Which security requirement answers the threat “${name}”? Derive one.` },
    'CR-MED-030': { order: 200, question: name => `How is “${name}” carried out: test, analysis, inspection or demonstration? Set its method.` },
    'CR-MED-031': { order: 210, question: name => `What does “${name}” verify? Link the requirement, function or control.` },
    'CR-MED-032': { order: 220, question: name => `What evidence does “${name}” produce? Link the test record.` },
    'CR-MED-024': { order: 30, question: name => `Whose need is “${name}”? Link the user who holds it.` },
    'CR-MED-023': { order: 40, question: name => `What triggers “${name}”, and what uses its result? Put it in a flow.` },
    'CR-ONT-132': { order: 42, question: name => `Which function feeds “${name}”? Connect a flow, or an output that gives it its input.` },
    'CR-ONT-133': { order: 44, question: name => `More than one function could give “${name}” its input. Connect the one that does.` },
    'CR-ONT-131': { order: 46, question: name => `Move the latency budget of “${name}” onto an end-to-end flow that names the data it bounds.` },
    'CR-MED-022': { order: 20, question: name => `Which component performs the function “${name}”? Allocate it.` },
    'CR-ONT-109': { order: 22, question: name => `Which system or component holds “${name}”? Place it.` },
    'AR-IBD-001': { order: 30, question: name => `“${name}” sits inside a part but connects to nothing there. Connect its ports.` },
    'CR-ONT-112': { order: 20, question: name => `What builds “${name}”: software, hardware or both? Realize it.` },
    'CR-ONT-117': { order: 22, question: name => `Which logical component does the software “${name}” realize? Link it.` },
    'CR-ONT-118': { order: 22, question: name => `Which logical component does the hardware “${name}” realize? Link it.` },
    'CR-MED-010': { order: 30, question: name => `Which need or hazard does the requirement “${name}” come from? Link it.` },
    'CR-MED-011': { order: 32, question: name => `Which system requirement does the software requirement “${name}” come from? Link it.` },
    'XL-002': { order: 34, question: name => `What in the design satisfies “${name}”? Link the function or component.` },
    'CR-MED-020': { order: 40, question: name => `What is the software safety class of “${name}”? Set A, B or C.` },
    'CR-MED-021': { order: 42, question: name => `Which software requirement does “${name}” satisfy? Link it.` },
    'CR-MED-018': { order: 44, question: name => `“${name}” is class B or C: break it down into software units.` },
    'CR-MED-101': { order: 46, question: name => `“${name}” is class C: link the verification that covers it.` },
    'CR-ONT-116': { order: 50, question: name => `Does “${name}” touch the patient? Answer yes or no.` },
    'CR-MED-016': { order: 60, question: name => `Who supplies the SOUP “${name}”, and which version is used?` },
    'CR-MED-017': { order: 62, question: name => `Which requirement does the SOUP “${name}” meet? Link it.` },
    'CR-MED-015': { order: 64, question: name => `What are the known anomalies of “${name}”? Record them or their review.` },
};

const DEFAULT_STAGE_KINDS: Record<string, readonly string[]> = {
    context: ['User', 'UseContext', 'UseEnvironment', 'IntendedUse', 'OperationalEntity', 'MemoActor'],
    operational: ['UseCase', 'Workflow', 'Scenario', 'ScenarioStep'],
    risk: ['RiskItem', 'Risk', 'ResidualRisk', 'RiskControlMeasure', 'RiskMatrix', 'FailureMode', 'FaultTreeNode', 'ReasonablyForeseeableMisuse', 'SafetyRelatedCharacteristic', 'Benefit', 'OverallResidualRiskEvaluation'],
    requirements: ['MemoRequirementElement', 'Need'],
    functional: ['MemoFunction', 'FunctionalFlow', 'FunctionalScenario', 'FunctionalStep', 'FunctionalExchange'],
    logical: ['LogicalComponent', 'LogicalPort', 'LogicalInterface'],
    implementation: ['SoftwareElement', 'PhysicalElement', 'UserInterface', 'UIElement'],
    realization: ['SoftwareDeploymentUnit', 'ProcessingNode', 'RuntimeEnvironment', 'MemoryDevice'],
    security: ['CybersecurityAsset', 'Threat', 'Vulnerability', 'CyberRisk', 'TrustBoundary'],
    humanFactors: ['UseError'],
    verificationStage: ['MemoVerificationCase', 'TestRun', 'ValidationCase'],
};

const RISK_CHAIN = new Set(['mitigates', 'tracesRisk', 'estimatedFor', 'reducedBy', 'impactsSafety', 'causes', 'evaluatedIn', 'threatenedBy', 'exploits', 'derivesCyberRequirement']);
const THREAD_ROOTS = ['Hazard', 'CybersecurityAsset', 'Threat'];

const nameOf = (model: MemoModelDTO, id: string) => model.elements[id]?.name || id;
const hasEdge = (model: MemoModelDTO, type: string, test: (edge: MemoModelDTO['relationships'][number]) => boolean) =>
    model.relationships.some(edge => edge.type === type && test(edge));
const conforms = (model: MemoModelDTO, id: string, kinds: readonly string[]) => kinds.some(kind => operationalConforms(model, id, kind));
const layerRank = (layer: NextStepLayer) => NEXT_STEP_LAYERS.findIndex(entry => entry.key === layer);

function stable<T>(items: readonly T[], compare: (a: T, b: T) => number): T[] {
    return items.map((item, index) => ({ item, index })).sort((a, b) => compare(a.item, b.item) || a.index - b.index).map(({ item }) => item);
}

/** Whether an element is this system's: in its workspace, or in no workspace at all (context and analysis often are). */
function inScope(model: MemoModelDTO, id: string, workspace: string): boolean {
    const systems = model.workspaceMembership?.membership[id];
    return !systems?.length || systems.includes(workspace);
}

/** Elements of a kind that count for the system: usages only, in scope. */
function present(model: MemoModelDTO, kinds: readonly string[], workspace: string): MemoModelDTO['elements'][string][] {
    return Object.values(model.elements).filter(element => element.id !== workspace && !element.isDefinition
        && conforms(model, element.id, kinds) && inScope(model, element.id, workspace));
}

/** Whether a scenario is its workflow's nominal path; a scenario that says nothing is nominal, as the hierarchy reads it. */
export function isNominal(model: MemoModelDTO, id: string): boolean {
    return (model.elements[id]?.attributes?.scenarioKind ?? 'nominal').split('::').at(-1) === 'nominal';
}

/** The use cases worked at a level: the system's own operational ones, or the clinical ones of the whole model. */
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
    return operationalChildren(model, workflowId).filter(child => operationalConforms(model, child.id, 'Scenario')).map(child => child.id);
}

function stepsOf(model: MemoModelDTO, scenarioId: string): string[] {
    return functionalFlowSteps(model, scenarioId).steps.map(item => item.step.id);
}

/** A step broken down into sub-steps is performed through them. */
function decomposed(model: MemoModelDTO, stepId: string): boolean {
    return operationalChildren(model, stepId).some(child => child.construct === 'action');
}

/** The leaf steps of a scenario that are operative actions. */
function leafSteps(model: MemoModelDTO, scenarioId: string): string[] {
    return stepsOf(model, scenarioId).filter(step => operationalConforms(model, step, 'ScenarioStep') && !decomposed(model, step));
}

/** Every element on a use case's thread: the use case, its workflows, their scenarios and their steps. */
export function threadMembers(model: MemoModelDTO, useCaseId: string): Set<string> {
    const members = new Set([useCaseId]);
    for (const workflow of workflowsOf(model, useCaseId)) {
        members.add(workflow);
        for (const scenario of scenariosOf(model, workflow)) {
            members.add(scenario);
            for (const step of scenarioSteps(model, scenario).steps) members.add(step.id);
        }
    }
    return members;
}

interface Ask {
    check: NextStepCheck; layer: NextStepLayer; subjectId: string; threadId?: string; order: number;
    question: string; why: string; answer: NextStepPrompt['answer']; action: NextStepAction;
}
const ask = (item: Ask): NextStepPrompt => ({ id: `${item.check}:${item.subjectId}`, threadId: item.subjectId, ...item });

// ── 1 Context ────────────────────────────────────────────────────────────────

function contextPrompts(model: MemoModelDTO, workspace: string): NextStepPrompt[] {
    const system = nameOf(model, workspace);
    const prompts: NextStepPrompt[] = [];
    if (!present(model, ['User'], workspace).length) prompts.push(ask({
        check: 'users', layer: 'context', subjectId: workspace, order: 1, answer: 'create', action: { operation: 'create-kind', kinds: ['User'] },
        question: `Who uses ${system}? Name the first user group.`, why: 'The users are named before anything is designed for them.',
    }));
    if (!present(model, ['UseContext'], workspace).length) prompts.push(ask({
        check: 'use-context', layer: 'context', subjectId: workspace, order: 2, answer: 'create', action: { operation: 'create-kind', kinds: ['UseContext'] },
        question: `Where is ${system} used? Describe the first place of use.`, why: 'Each place and condition of use is described.',
    }));
    if (!present(model, ['IntendedUse'], workspace).length) prompts.push(ask({
        check: 'intended-use', layer: 'context', subjectId: workspace, order: 3, answer: 'create', action: { operation: 'create-kind', kinds: ['IntendedUse'] },
        question: `What is ${system} intended for? State its intended use.`, why: 'The intended use bounds everything the design has to do.',
    }));
    return prompts;
}

// ── 2 and 3 Clinical and operational flows ───────────────────────────────────

function chainPrompts(model: MemoModelDTO, useCaseId: string, level: OperationalWorkLevel, layer: NextStepLayer): NextStepPrompt[] {
    const prompts: NextStepPrompt[] = [];
    const name = (id: string) => nameOf(model, id);
    const base = { layer, threadId: useCaseId };
    if (!hasEdge(model, 'participatesIn', edge => edge.targetId === useCaseId)) prompts.push(ask({
        ...base, check: 'actor', subjectId: useCaseId, order: 11, answer: 'choose', action: { operation: 'actor', level, sourceId: useCaseId },
        question: `Who takes part in “${name(useCaseId)}”? Pick ${level === 'clinical' ? 'the user or care team' : 'a user or an external system'}.`,
        why: 'A use case names who takes part in it.',
    }));
    const workflows = workflowsOf(model, useCaseId);
    // A use case that others specialize is carried out by them, so it is not asked for a workflow of its own.
    const specialized = model.relationships.some(edge => edge.type === 'specialization' && edge.targetId === useCaseId
        && operationalConforms(model, edge.sourceId, 'UseCase'));
    if (!workflows.length && !specialized) prompts.push(ask({
        ...base, check: 'workflow', subjectId: useCaseId, order: 12, answer: 'name', action: { operation: 'workflow', level, useCaseId },
        question: `How is “${name(useCaseId)}” carried out? Name the workflow that realizes it.`, why: 'Each use case is realized by a workflow.',
    }));
    for (const workflow of workflows) {
        const scenarios = scenariosOf(model, workflow);
        // A workflow of alternate paths only (an alarm or exception workflow) is complete: each path names its base.
        if (!scenarios.length) {
            prompts.push(ask({
                ...base, check: 'scenario', subjectId: workflow, order: 13, answer: 'name', action: { operation: 'scenario', level, workflowId: workflow, scenarioKind: 'nominal' },
                question: `Walk through “${name(workflow)}” step by step: name its nominal path.`, why: 'Each workflow has its nominal scenario.',
            }));
            continue;
        }
        for (const scenario of [...scenarios.filter(id => isNominal(model, id)), ...scenarios.filter(id => !isNominal(model, id))]) {
            if (!scenarioSteps(model, scenario).steps.length) {
                prompts.push(ask({
                    ...base, check: 'step', subjectId: scenario, order: 14, answer: 'name', action: { operation: 'step', level, scenarioId: scenario },
                    question: `What happens first in “${name(scenario)}”? Add the first step.`, why: 'A scenario is the steps of one path through the work.',
                }));
                continue;
            }
            const unperformed = leafSteps(model, scenario).filter(step => !hasEdge(model, 'performs', edge => edge.targetId === step));
            if (unperformed.length) prompts.push(ask({
                ...base, check: 'performer', subjectId: scenario, order: 15, answer: 'assign',
                action: { operation: 'performers', level, scenarioId: scenario, stepIds: unperformed },
                question: `Who performs the steps of “${name(scenario)}”? Pick one for each.`, why: 'A scenario says who performs each step.',
            }));
        }
    }
    return prompts;
}

function clinicalPrompts(model: MemoModelDTO, workspace: string): NextStepPrompt[] {
    const roots = threadRoots(model, workspace, 'clinical');
    if (roots.length) return roots.flatMap(root => chainPrompts(model, root, 'clinical', 'clinical'));
    const subjects = operationalCatalog(model, 'OperationalEntity');
    if (!subjects.length) return [ask({
        check: 'clinical-subject', layer: 'clinical', subjectId: workspace, order: 1, answer: 'name', action: { operation: 'context', level: 'clinical' },
        question: 'Who gives the care? Name the care team or clinical setting.', why: 'Clinical work is described for a care team, independently of any product.',
    })];
    // The care team or setting is picked beside the name (`choicesFor`); the first one is the default.
    return [ask({
        check: 'use-case', layer: 'clinical', subjectId: workspace, order: 2, answer: 'name', action: { operation: 'use-case', level: 'clinical', subjectId: subjects[0].id },
        question: `Which clinical procedure does ${nameOf(model, workspace)} serve? Name the first clinical use case.`,
        why: 'Clinical use cases and their workflows come first, independently of a product.',
    })];
}

function operationalPrompts(model: MemoModelDTO, workspace: string): NextStepPrompt[] {
    const roots = threadRoots(model, workspace, 'operational');
    if (!roots.length) return [ask({
        check: 'use-case', layer: 'operational', subjectId: workspace, order: 1, answer: 'name', action: { operation: 'use-case', level: 'operational', subjectId: workspace },
        question: `What is ${nameOf(model, workspace)} used for? Name its first use case.`, why: 'Each use of the system is a use case.',
    })];
    const clinical = threadRoots(model, workspace, 'clinical').length > 0;
    return roots.flatMap(root => [
        // Each operational use case realizes a clinical one, once there is one to realize.
        ...(clinical && !hasEdge(model, 'realizes', edge => edge.sourceId === root && operationalWorkLevel(model, edge.targetId) === 'clinical') ? [ask({
            check: 'realizes-clinical', layer: 'operational', subjectId: root, threadId: root, order: 10, answer: 'choose', action: { operation: 'refine', level: 'operational', sourceId: root },
            question: `Which clinical use case does “${nameOf(model, root)}” serve? Pick it.`, why: 'Operational work realizes clinical work: the system serves a procedure.',
        })] : []),
        ...chainPrompts(model, root, 'operational', 'operational'),
    ]);
}

// ── 4 Functional ─────────────────────────────────────────────────────────────

/** The leaf steps the system itself performs, which call no system function yet. */
function systemStepsWithoutFunction(model: MemoModelDTO, workspace: string, scenarioId: string): string[] {
    const links = stepLinks(model);
    return leafSteps(model, scenarioId).filter(step =>
        (links.systemLinks(step).length || hasEdge(model, 'performs', edge => edge.targetId === step && edge.sourceId === workspace)) && !links.functions(step).length);
}

function functionalPrompts(model: MemoModelDTO, workspace: string): NextStepPrompt[] {
    const system = nameOf(model, workspace);
    const prompts: NextStepPrompt[] = [];
    const existing = present(model, ['SystemFunction'], workspace).length;
    if (!functionalStructure(model, workspace).root) {
        // With functions already there, the tree is arranged in the functional workbench rather than started empty.
        prompts.push(ask(existing ? {
            check: 'function-root', layer: 'functional', subjectId: workspace, order: 1, answer: 'open', action: { operation: 'open-layer', row: 'layerFunctional' },
            question: `Put the ${existing} functions of ${system} under one parent function.`, why: 'A system has one explicit parent function; its responsibilities are decomposed beneath it.',
        } : {
            check: 'function-root', layer: 'functional', subjectId: workspace, order: 1, answer: 'do', action: { operation: 'function-root' },
            question: `Give ${system} its parent function, so its functions have one tree to go under.`, why: 'A system has one explicit parent function; its responsibilities are decomposed beneath it.',
        }));
        // With no function at all, there is nothing to pick for a step yet.
        if (!existing) return prompts;
    }
    for (const root of threadRoots(model, workspace, 'operational')) for (const workflow of workflowsOf(model, root)) for (const scenario of scenariosOf(model, workflow)) {
        const steps = systemStepsWithoutFunction(model, workspace, scenario);
        if (steps.length) prompts.push(ask({
            check: 'step-function', layer: 'functional', subjectId: scenario, threadId: scenario, order: 10, answer: 'assign',
            action: { operation: 'functions', level: 'operational', scenarioId: scenario, stepIds: steps },
            question: `Which system function does each step of “${nameOf(model, scenario)}” that ${system} performs call?`,
            why: 'Each system activity is realized by a function; many steps can call the same one.',
        }));
    }
    if (!present(model, ['FunctionalFlow'], workspace).length) prompts.push(ask({
        check: 'functional-flow', layer: 'functional', subjectId: workspace, order: 30, answer: 'open', action: { operation: 'open-layer', row: 'layerFunctional' },
        question: `Chain the functions of ${system} end to end: draw its first functional flow.`, why: 'A functional flow is the path one use case takes through the functions.',
    }));
    return prompts;
}

// ── 5 to 7 Logical, implementation, realization ──────────────────────────────

function architecturePrompts(model: MemoModelDTO, workspace: string): NextStepPrompt[] {
    const system = nameOf(model, workspace);
    const prompts: NextStepPrompt[] = [];
    if (!present(model, ['LogicalComponent'], workspace).filter(element => !conforms(model, element.id, ['System', 'SystemOfSystems', 'VirtualSystem'])).length) prompts.push(ask({
        check: 'components', layer: 'logical', subjectId: workspace, order: 10, answer: 'create', action: { operation: 'create-kind', kinds: ['LogicalComponent'] },
        question: `What is ${system} made of? Name its first logical component.`, why: 'The system is divided into parts, independent of technology, before it is built.',
    }));
    // A project on a MEMO version without hardware systems starts its hardware from an assembly.
    const firstHardware = model.registries?.kinds.some(kind => kind.name === 'HardwareSystem') ? 'HardwareSystem' : 'PhysicalAssembly';
    if (!present(model, ['SoftwareElement', 'PhysicalElement'], workspace).length) prompts.push(ask({
        check: 'implementation', layer: 'implementation', subjectId: workspace, order: 10, answer: 'create', action: { operation: 'create-kind', kinds: ['SoftwareSystem', firstHardware] },
        question: `What builds ${system}? Declare its software system or its hardware.`, why: 'Each logical component is realized by software, hardware or both.',
    }));
    if (!present(model, ['Requirement'], workspace).length) prompts.push(ask({
        check: 'requirements', layer: 'implementation', subjectId: workspace, order: 12, answer: 'create', action: { operation: 'create-kind', kinds: ['Requirement'] },
        question: `What must ${system} do? Write its first requirement.`, why: 'Requirements are derived from needs and hazards and satisfied by the design.',
    }));
    if (present(model, ['SoftwareElement'], workspace).length && !present(model, ['SoftwareDeploymentUnit'], workspace).length) prompts.push(ask({
        check: 'deployment', layer: 'realization', subjectId: workspace, order: 10, answer: 'create', action: { operation: 'create-kind', kinds: ['SoftwareDeploymentUnit'] },
        question: `How is the software of ${system} deployed? Declare its first deployment unit.`, why: 'Each deployment unit is placed on the processing node that runs it.',
    }));
    return prompts;
}

// ── Rule findings, placed in their layer ─────────────────────────────────────

/** The method stage an element's kind is worked in, from the method's rows or the default method's kinds. */
export function stageOf(model: MemoModelDTO, id: string, layers?: readonly StageLayer[]): string {
    for (const layer of layers ?? []) if (layer.elementKinds?.length && conforms(model, id, layer.elementKinds) && layer.stages[0]) return layer.stages[0];
    if (conforms(model, id, DEFAULT_STAGE_KINDS.security)) return 'security';
    for (const [stage, kinds] of Object.entries(DEFAULT_STAGE_KINDS)) if (conforms(model, id, kinds)) return stage;
    const construct = model.elements[id]?.construct;
    return construct === 'action' ? 'functional' : construct === 'requirement' ? 'requirements' : 'logical';
}

/** The hazard (or asset, or threat) a risk-file element belongs to: itself, or the nearest its risk links reach within three. */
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

function fallbackQuestion(name: string, description: string): string {
    const first = description.split(/(?<=\.)\s/)[0] ?? description;
    return first.startsWith(name) ? first : `Fix “${name}”: ${first.charAt(0).toLowerCase()}${first.slice(1)}`;
}

/** The questions the rule findings ask, one per finding, each in its layer and thread. */
export function findingPrompts(model: MemoModelDTO, findings: readonly Violation[], workspace: string, layers?: readonly StageLayer[]): NextStepPrompt[] {
    const seen = new Set<string>();
    const prompts: NextStepPrompt[] = [];
    for (const finding of findings) {
        if (finding.severity === 'info' || !model.elements[finding.elementId] || !inScope(model, finding.elementId, workspace)) continue;
        const id = `${finding.ruleId}:${finding.elementId}`;
        if (seen.has(id)) continue;
        seen.add(id);
        const text = FINDINGS[finding.ruleId];
        const layer = LAYER_OF_STAGE[stageOf(model, finding.elementId, layers)] ?? 'logical';
        const threadId = (layer === 'assurance' ? riskThreadOf(model, finding.elementId) : undefined) ?? finding.elementId;
        const name = nameOf(model, finding.elementId);
        prompts.push({
            id, check: 'finding', layer, ruleId: finding.ruleId, subjectId: finding.elementId, threadId, order: text?.order ?? 500, severity: finding.severity,
            question: text ? text.question(name) : fallbackQuestion(name, finding.description),
            why: finding.description, answer: 'fix', action: { operation: 'fix', finding },
        });
    }
    return prompts;
}

// ── Ranking ──────────────────────────────────────────────────────────────────

/** The thread an element is on: a use case thread holding it, the risk thread it belongs to, or its own. */
export function threadOf(model: MemoModelDTO, workspace: string, focusId: string | null | undefined): string | undefined {
    if (!focusId) return undefined;
    const roots = [...threadRoots(model, workspace, 'clinical'), ...threadRoots(model, workspace, 'operational')];
    if (roots.includes(focusId)) return focusId;
    return roots.find(root => threadMembers(model, root).has(focusId)) ?? riskThreadOf(model, focusId) ?? focusId;
}

/**
 * Every open question for the system, in build order: by layer, then the focused thread first, then threads in
 * the order they appear, each in its own order. The first question is the one to ask now; its layer is the
 * layer being built.
 */
export function nextStepPrompts(model: MemoModelDTO, options: NextStepOptions): NextStepPrompt[] {
    const { workspace, focusId, skipped, findings = [], layers } = options;
    if (!workspace || !model.elements[workspace]) return [];
    const prompts = [
        ...contextPrompts(model, workspace),
        ...clinicalPrompts(model, workspace),
        ...operationalPrompts(model, workspace),
        ...functionalPrompts(model, workspace),
        ...architecturePrompts(model, workspace),
        ...findingPrompts(model, findings, workspace, layers),
    ];
    const focus = threadOf(model, workspace, focusId);
    // Threads within a layer run by the part of the layer they start in (hundreds of `order`: a hazard before a test), then
    // by where they first appear.
    const first = new Map<string, number>();
    const start = new Map<string, number>();
    for (const [index, item] of prompts.entries()) {
        if (!first.has(item.threadId)) first.set(item.threadId, index);
        start.set(item.threadId, Math.min(start.get(item.threadId) ?? Infinity, Math.floor(item.order / 100)));
    }
    const severity = (item: NextStepPrompt) => item.severity === 'error' ? 0 : 1;
    return stable(prompts.filter(item => !skipped?.has(item.id)), (a, b) =>
        layerRank(a.layer) - layerRank(b.layer)
        || Number(b.threadId === focus) - Number(a.threadId === focus)
        || start.get(a.threadId)! - start.get(b.threadId)!
        || first.get(a.threadId)! - first.get(b.threadId)!
        || a.order - b.order
        || severity(a) - severity(b));
}

/** Where the build stands: the layer being built, its place in the order, and how many questions it still has. */
export function buildProgress(prompts: readonly NextStepPrompt[]): { layer?: typeof NEXT_STEP_LAYERS[number]; index: number; open: number } {
    const current = prompts[0];
    if (!current) return { index: NEXT_STEP_LAYERS.length, open: 0 };
    const index = layerRank(current.layer);
    return { layer: NEXT_STEP_LAYERS[index], index, open: prompts.filter(item => item.layer === current.layer).length };
}

/** Who or what can answer a `choose` or `assign` question, as the operational workbench offers them. */
export function choicesFor(model: MemoModelDTO, item: NextStepPrompt, workspace: string | null): MemoModelDTO['elements'][string][] {
    const usable = (element: MemoModelDTO['elements'][string]) => element.provenance?.declaration.writable !== false;
    const all = Object.values(model.elements);
    switch (item.action.operation) {
        case 'actor': return all.filter(element => operationalConforms(model, element.id, 'OperationalParticipant') && !element.isDefinition && usable(element));
        case 'performers': {
            const kinds = ['User', 'OperationalEntity', ...(item.action.level === 'operational' ? ['System', 'SystemOfSystems'] : [])];
            return all.filter(element => conforms(model, element.id, kinds) && (!element.isDefinition || element.id === workspace) && usable(element));
        }
        case 'refine': return threadRoots(model, workspace ?? '', 'clinical').map(id => model.elements[id]);
        case 'functions': return workspace ? operationalCatalog(model, 'SystemFunction', workspace).filter(usable) : [];
        case 'use-case': return item.action.level === 'clinical' ? operationalCatalog(model, 'OperationalEntity') : [];
        default: return [];
    }
}
