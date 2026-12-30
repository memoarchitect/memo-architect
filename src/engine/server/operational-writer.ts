import { readFileSync, realpathSync } from 'node:fs';
import { ontologyNamesShortened, projectDefinitionNames } from './package-source.js';
import {
    usageNameFor, indexKinds, kindConformsTo,
} from '@memoarchitect/tools';
import {
    operationalConforms as conforms, operationalWorkLevel, usableByStep, usableKinds, workflowCaseLinks, wouldIncludeCycle,
    functionalCatalog, functionalFlowsInScope, functionalFlowSteps,
} from '@memoarchitect/tools/browser';
import type { OperationalWriteContext } from '@memoarchitect/tools';
import { resolve, relative, sep } from 'node:path';
import type { MemoModelDTO } from '@memoarchitect/tools';
import { isShared, type WorkspaceMembershipDTO } from '../model/system-home.js';
import { layoutBlindRevision } from '../model/view-layout-block.js';
import { bodyMembers, outlineNodes, type OutlineNode, type SourceOutline } from '../authoring/source-outline.js';
import type { OutlineSource } from '../authoring/outline-source.js';
import { referenceName, type ReferenceMode } from './reference-names.js';
import { linkPlacement } from './relationship-writer.js';
import { appendMembers } from './source-members.js';
import { rewriteActionSequence } from './action-sequence.js';
import { applyEdits, memberEdits, memberFor } from './declaration-edit.js';
import { commitSource, draftStatusValue, isDraftStatus } from './persistor.js';
import { renderAttributeValue } from '../serializer/sysml-generator.js';
type Result = { success: boolean; elementId?: string; filePath: string; sourceFiles?: string[]; error?: string };
const fieldsFor: Record<string, readonly string[]> = {
    'use-case': ['useCaseStatement', 'trigger', 'preCondition', 'successOutcome', 'failureOutcome', 'postCondition'],
    workflow: ['trigger', 'preCondition', 'expectedResult', 'postCondition'], scenario: ['trigger', 'preCondition', 'postCondition', 'expectedResult', 'pathSummary'], step: ['taskGoal', 'trigger', 'preCondition', 'postCondition'], context: ['responsibility', 'operationalDomain'],
};

/** Native operational ownership and traces, in one compiler-checked source transaction. */
export async function writeOperationalWork(projectRoot: string, model: MemoModelDTO, context: OperationalWriteContext, name: string, outlines: OutlineSource, expectedFile: string, kindDefinition?: (kind: string) => string | undefined): Promise<Result> {
    const fail = (error: string): Result => ({ success: false, filePath: expectedFile, error });
    try {
        if (!['clinical', 'operational'].includes(context.level)) return fail('Choose clinical or operational work.');
        const op = context.operation; const prefix = context.level === 'clinical' ? 'Clinical' : 'Operational';
        const [scenarioType, stepType] = context.level === 'clinical' ? ['ClinicalScenario', 'ClinicalStep'] : ['OperativeScenario', 'OperativeAction'];
        const useCase = context.useCaseId ? model.elements[context.useCaseId] : undefined;
        const workflow = context.workflowId ? model.elements[context.workflowId] : undefined;
        const scenario = context.scenarioId ? model.elements[context.scenarioId] : undefined;
        const sourceElement = context.sourceId ? model.elements[context.sourceId] : undefined;
        const target = context.targetId ? model.elements[context.targetId] : undefined;
        const parentStep = context.parentStepId ? model.elements[context.parentStepId] : undefined;
        const subject = context.subjectId ? model.elements[context.subjectId] : undefined;
        const system = context.workspace ? model.elements[context.workspace] : undefined;
        const inScope = (id: string) => !context.workspace || model.workspaceMembership?.membership[id]?.includes(context.workspace) || id === context.workspace;
        const atLevel = (id: string, kind: string) => conforms(model, id, kind) && !model.elements[id].isDefinition && operationalWorkLevel(model, id) === context.level;
        if (context.level === 'operational' && !model.workspaceMembership?.workspaces.some(root => root.root === context.workspace)) return fail('Choose one system or system of systems first.');
        if (useCase && (!atLevel(useCase.id, `${prefix}UseCase`) || context.level === 'operational' && !inScope(useCase.id))) return fail('Choose a use case at this level and in the current system.');
        if (workflow && (!atLevel(workflow.id, `${prefix}Workflow`) || context.level === 'operational' && !inScope(workflow.id))) return fail('Choose a workflow at this level and in the current system.');
        if (scenario && (!atLevel(scenario.id, 'Scenario') || context.level === 'operational' && !inScope(scenario.id))) return fail('Choose a scenario owned by a workflow at this level.');
        if (parentStep && (!atLevel(parentStep.id, 'ScenarioStep') || context.level === 'operational' && !inScope(parentStep.id))) return fail('Choose an activity in this workflow.');
        const home = sourceElement ?? parentStep ?? scenario ?? workflow ?? useCase ?? (subject?.file === expectedFile ? subject : undefined) ?? model.elements[context.homeId ?? ''] ?? system;
        if (!home?.package || home.file !== expectedFile || home.provenance?.declaration.writable === false) return fail('Choose a writable source in this project.');
        if (['context', 'use-case', 'workflow', 'scenario', 'step', 'resource'].includes(op) && !name.trim()) return fail('Give the new work a name.');
        const edits = new Map<string, { source: string; outline: SourceOutline; members: Map<string, string>; replacement?: string }>();
        const fileEdit = async (file: string) => {
            if (edits.has(file)) return edits.get(file)!;
            const absolute = realpathSync(resolve(projectRoot, file)); const rel = relative(realpathSync(projectRoot), absolute);
            if (rel === '..' || rel.startsWith(`..${sep}`)) throw new Error('The source is outside this project.');
            const source = readFileSync(absolute, 'utf8');
            if (file !== expectedFile && (!context.relatedSourceHashes?.[file] || layoutBlindRevision(source) !== context.relatedSourceHashes[file])) throw new Error('A related source changed; reload before linking it.');
            const edit: { source: string; outline: SourceOutline; members: Map<string, string>; replacement?: string } = { source, outline: await outlines.outline(file, source), members: new Map<string, string>() }; edits.set(file, edit); return edit;
        };
        const edit = await fileEdit(home.file);
        const projectNames = projectDefinitionNames(model);
        const add = async (file: string, container: string, text: string) => { const entry = await fileEdit(file); entry.members.set(container, [entry.members.get(container), ontologyNamesShortened(entry.source, text, projectNames)].filter(Boolean).join('\n')); };
        const unique = (container: string, requested: string) => usageNameFor(requested, candidate => Boolean(model.elements[`${container}::${candidate}`])) ?? 'work';
        const attributes = op === 'fields' ? '' : Object.entries(context.fields ?? {}).map(([key, value]) => { if (!fieldsFor[op]?.includes(key)) throw new Error(`This task cannot write ${key}.`); return `attribute :>> ${key} = ${JSON.stringify(value)};`; }).join('\n');
        const identity = `@memo_core_elements::MemoIdentity { :>> label = ${JSON.stringify(name.trim())}; }`;
        // An element named in what is written is named as it resolves from where it is written (`reference-names.ts`).
        // One written by this same edit is not in the model yet; it is declared in `home.package`.
        const ref = async (file: string, at: string, id: string, mode: ReferenceMode = 'feature', declaring?: string) => model.elements[id]
            ? referenceName(model, id, { at, source: (await fileEdit(file)).source, declaring }, mode)
            : at === home.package && id.startsWith(`${home.package}::`) ? id.slice(home.package.length + 2) : id;
        const refinement = async (from: string, to: string) =>
            `#ModelingMetadata::Refinement dependency from ${await ref(home.file, home.package!, from, 'qualified')} to ${await ref(home.file, home.package!, to, 'qualified')};`;
        const linkWorkflow = async (from: string, to: string) => {
            if (workflowCaseLinks(model).some(link => link.workflowId === from && link.useCaseId === to)) return;
            // A use case whose kind has a place for its workflow, as a clinical procedure does, names it there while the place is free.
            const place = workflowPlace(model, to), target = model.elements[to];
            if (place && target.file === home.file && !workflowCaseLinks(model).some(link => link.useCaseId === to)) {
                if (target.provenance?.declaration.writable === false) throw new Error('The use case is read-only.');
                await add(target.file, to, `ref :>> ${place} = ${await ref(target.file, model.elements[from] ? to : home.package!, from, 'feature', place)};`);
                return;
            }
            // Placed like every other link (`linkPlacement`): in the definition that features an end, else beside the work.
            const placed = linkPlacement({ sourceId: from, targetId: to }, 'connection', model);
            if (placed.error) throw new Error(placed.error);
            const owner = placed.owner ? model.elements[placed.owner.id] : undefined;
            if (owner?.provenance?.declaration.writable === false) throw new Error('The owning definition is read-only.');
            const file = owner?.file ?? home.file; const at = owner?.id ?? home.package!;
            await add(file, at, `connection : memo_architecture_operational_workflows::RealizesUseCase connect ${await ref(file, at, from)} to ${await ref(file, at, to)};`);
        };
        let resultId = home.id;
        if (op === 'context') {
            const declared = unique(home.package, name.trim()); resultId = `${home.package}::${declared}`;
            await add(home.file, home.package, block(`part ${declared} : memo_architecture_operational_structure::OperationalEntity`, identity, attributes));
        } else if (op === 'resource') {
            const type = context.resourceType ?? 'WorkflowResource';
            if (!usableKinds(model).some(({ kind }) => kind.name === type)) return fail('Choose a type of instrument or another resource a step can use.');
            const definition = type === 'WorkflowResource' ? `memo_architecture_operational_workflows::${type}` : kindDefinition?.(type);
            if (!definition) return fail('The definition of this type could not be located.');
            const declared = unique(home.package, name.trim()); resultId = `${home.package}::${declared}`;
            await add(home.file, home.package, block(`part ${declared} : ${await ref(home.file, home.package, definition, 'qualified')}`, identity));
        } else if (op === 'uses' || op === 'unlink' && context.relation === 'uses') {
            // A step lists what it uses in `instruments`. Everything else listed there stays as it is written.
            if (!sourceElement || !atLevel(sourceElement.id, 'ScenarioStep') || context.level === 'operational' && !inScope(sourceElement.id)) return fail('Choose a step at this level.');
            if (!target || op === 'uses' && !usableByStep(model, sourceElement.id, target.id)) return fail('Choose an instrument or another resource. People and systems perform a step, and a clinical step names no product.');
            const node = [...outlineNodes(edit.outline)].find(candidate => candidate.key === sourceElement.id);
            if (!node) return fail('The source of this step could not be located.');
            const stated = memberFor(node, 'instruments');
            const value = stated ? /=\s*([\s\S]*?)\s*;?\s*$/.exec(edit.source.slice(stated.start, stated.end))?.[1] ?? '' : '';
            const listed = value.replace(/^\(([\s\S]*)\)$/, '$1').split(',').map(item => item.trim()).filter(Boolean);
            const reference = await ref(home.file, sourceElement.id, target.id, 'feature', 'instruments');
            const names = new Set([reference, target.id, target.id.split('::').at(-1)!]);
            const others = listed.filter(item => !names.has(item));
            if (op === 'unlink' && others.length === listed.length) return fail('That link is not written in this step. Remove it where it is declared.');
            const next = op === 'uses' ? [...others, reference] : others;
            edit.replacement = applyEdits(edit.source, memberEdits(edit.source, node, [{ key: 'instruments',
                text: !next.length ? '' : `ref :>> instruments = ${next.length === 1 ? next[0] : `(${next.join(', ')})`};` }]));
        } else if (op === 'use-case') {
            if (!subject || !conforms(model, subject.id, context.level === 'clinical' ? 'OperationalEntity' : 'System') && !conforms(model, subject.id, context.level === 'clinical' ? 'OperationalEntity' : 'SystemOfSystems')) return fail('Choose a subject appropriate for this level.');
            if (context.level === 'operational' && !useCase && subject.id !== context.workspace && model.workspaceMembership?.definitionOf[subject.id] !== context.workspace) return fail('Create system use cases in their own workspace, or explicitly include a child-system use case.');
            const declared = unique(home.package, name.trim()); resultId = `${home.package}::${declared}`;
            await add(home.file, home.package, block(`use case ${declared} : memo_architecture_operational_use_cases::${prefix}UseCase`, identity, attributes, 'attribute :>> useCaseKind = memo_architecture_operational_use_cases::UseCaseKind::care;', `subject :>> supportingSystem ${subject.isDefinition ? ':' : '='} ${await ref(home.file, home.package, subject.id, subject.isDefinition ? 'qualified' : 'feature', 'supportingSystem')};`));
            if (useCase) await add(home.file, useCase.id, `include ${useCase.package === home.package ? declared : resultId};`);
        } else if (op === 'workflow') {
            if (!useCase) return fail('Choose the use case this workflow realizes.');
            const declared = unique(home.package, name.trim()); resultId = `${home.package}::${declared}`;
            await add(home.file, home.package, block(`part ${declared} : memo_architecture_operational_workflows::${prefix}Workflow`, identity, attributes));
            await linkWorkflow(resultId, useCase.id);
        } else if (op === 'scenario') {
            if (!workflow || !['nominal', 'alternate'].includes(context.scenarioKind ?? 'nominal')) return fail('Choose a workflow and a nominal or alternate path.');
            const declared = unique(workflow.id, name.trim()); resultId = `${workflow.id}::${declared}`;
            await add(home.file, workflow.id, block(`action ${declared} : memo_architecture_operational_scenarios::${scenarioType}`, identity, attributes, `attribute :>> scenarioKind = memo_architecture_operational_scenarios::ScenarioKind::${context.scenarioKind ?? 'nominal'};`));
        } else if (op === 'step' || op === 'reuse-step') {
            const parent = parentStep ?? scenario; if (!parent) return fail('Choose a scenario or one of its activities.');
            if (op === 'reuse-step' && (!target || !conforms(model, target.id, 'ScenarioStep') || operationalWorkLevel(model, target.id) !== context.level)) return fail('Choose an existing step at this level.');
            if (op === 'reuse-step') {
                const seen = new Set<string>(); const queue = [target!.id];
                while (queue.length) { const id = queue.pop()!; if (id === parent.id) return fail('This reuse would make the step perform itself recursively.'); if (seen.has(id)) continue; seen.add(id);
                    queue.push(...Object.values(model.elements).filter(element => (element.owner ?? element.parentAction) === id).map(element => element.id), ...model.relationships.filter(edge => edge.sourceId === id && ['performs', 'subsets'].includes(edge.type) && conforms(model, edge.targetId, 'ScenarioStep')).map(edge => edge.targetId)); }
            }
            const declared = unique(parent.id, op === 'reuse-step' ? target!.name : name.trim()); resultId = `${parent.id}::${declared}`;
            const declaration = op === 'reuse-step' ? `perform action ${declared} : memo_architecture_operational_activities::${stepType} :> ${await ref(home.file, parent.id, target!.id)} { ${identity.replace(JSON.stringify(name.trim()), JSON.stringify(target!.name))} }`
                : block(`action ${declared} : memo_architecture_operational_activities::${stepType}`, identity, attributes);
            edit.replacement = rewriteActionSequence(edit.source, edit.outline, model, parent.id, [...functionalFlowSteps(model, parent.id).steps.map(item => item.step.id), resultId], { id: resultId, name: declared, declaration: ontologyNamesShortened(edit.source, declaration, projectNames) });
        } else if (op === 'sequence') {
            if (!scenario && !parentStep) return fail('Choose a scenario to edit its sequence.');
            edit.replacement = rewriteActionSequence(edit.source, edit.outline, model, (parentStep ?? scenario)!.id, context.stepIds ?? []);
        } else if (op === 'include') {
            if (!sourceElement || !target || !atLevel(sourceElement.id, `${prefix}UseCase`) || !atLevel(target.id, `${prefix}UseCase`) || context.level === 'operational' && !inScope(sourceElement.id)) return fail('Choose two use cases at the same level.');
            if (wouldIncludeCycle(model, sourceElement.id, target.id)) return fail('This inclusion would create a cycle.');
            if (!model.relationships.some(edge => edge.type === 'includesStep' && edge.sourceId === sourceElement.id && edge.targetId === target.id)) await add(home.file, sourceElement.id, `include ${await ref(home.file, sourceElement.id, target.id)};`);
        } else if (op === 'link-workflow') {
            if (!useCase || !workflow) return fail('Choose a workflow and a matching use case.');
            await linkWorkflow(workflow.id, useCase.id); resultId = workflow.id;
        } else if (op === 'refine') {
            // A clinical step is the one bridge to the operational level: a workflow or an operative step refines it, and a use case refines a use case.
            const bridges = [['UseCase', 'UseCase'], ['Workflow', 'ScenarioStep'], ['ScenarioStep', 'ScenarioStep']].some(([from, to]) => sourceElement && target && conforms(model, sourceElement.id, from) && conforms(model, target.id, to));
            if (context.level !== 'operational' || !bridges || !sourceElement || !target || operationalWorkLevel(model, sourceElement.id) !== 'operational' || operationalWorkLevel(model, target.id) !== 'clinical' || !inScope(sourceElement.id)) return fail('An operational workflow or an operative step refines a clinical step, and an operational use case refines a clinical use case.');
            if (!model.relationships.some(edge => edge.type === 'realizes' && edge.sourceId === sourceElement.id && edge.targetId === target.id)) await add(home.file, home.package, await refinement(sourceElement.id, target.id));
        } else if (op === 'realize-flow') {
            if (context.level !== 'operational' || !sourceElement || !target || !atLevel(sourceElement.id, 'ScenarioStep') && !atLevel(sourceElement.id, 'Scenario') || !inScope(sourceElement.id) || !functionalFlowsInScope(model, context.workspace ?? null).some(flow => flow.id === target.id)) return fail('Choose a functional flow and a system activity, or explicitly a whole system scenario.');
            if (!model.relationships.some(edge => edge.type === 'realizes' && edge.sourceId === target.id && edge.targetId === sourceElement.id)) await add(home.file, home.package, await refinement(target.id, sourceElement.id));
        } else if (op === 'perform-function') {
            if (context.level !== 'operational' || !sourceElement || !atLevel(sourceElement.id, 'ScenarioStep') || !inScope(sourceElement.id) || !target || !functionalCatalog(model, context.workspace ?? null).some(fn => fn.id === target.id)) return fail('Choose a system activity and a canonical system function.');
            if (!model.relationships.some(edge => edge.type === 'performs' && edge.sourceId === sourceElement.id && edge.targetId === target.id)) await add(home.file, sourceElement.id, `perform ${await ref(home.file, sourceElement.id, target.id)};`);
        } else if (op === 'performer') {
            const performer = model.elements[context.performerId ?? ''];
            if (!sourceElement || !atLevel(sourceElement.id, 'ScenarioStep') || context.level === 'operational' && !inScope(sourceElement.id) || !performer || !['User', 'OperationalEntity', 'System', 'SystemOfSystems'].some(kind => conforms(model, performer.id, kind)) || context.level === 'clinical' && (conforms(model, performer.id, 'System') || conforms(model, performer.id, 'SystemOfSystems'))) return fail('Choose an appropriate performer for this step.');
            if (performer.provenance?.declaration.writable === false) return fail('The performer source is read-only.');
            const sharedPackages = new Set((model.workspaceMembership as WorkspaceMembershipDTO | undefined)?.sharedPackages);
            // A package the systems share names none of them: a part of the step's own package stands for its performer.
            const standsIn = isShared(performer.package, sharedPackages) && !isShared(home.package, sharedPackages);
            const named = await ref(home.file, home.package, performer.id);
            // It states its type as well, as an untyped part has no kind; one that stands for a definition is typed by it.
            const type = performer.isDefinition ? undefined : performer.typedBy ?? kindDefinition?.(performer.kind);
            const typing = type ? ` : ${await ref(home.file, home.package, type, 'qualified')}` : '';
            const stands = performer.isDefinition ? ` : ${named}` : `${typing} :> ${named}`;
            const marker = performer.isDefinition ? ':' : ':>';
            const standIn = standsIn ? [...outlineNodes(edit.outline)].find(node => model.elements[node.key]?.package === home.package
                && new RegExp(`^\\s*part\\s+\\w+\\s*${performer.isDefinition ? '' : '(?::[^>{;]+)?'}${marker}\\s*${named.replaceAll('.', '\\.')}\\s*[{;]`).test(edit.source.slice(node.start, node.end))) : undefined;
            const by = standsIn ? standIn && model.elements[standIn.key] : performer;
            if (!by) {
                await add(home.file, home.package, block(
                    `part ${unique(home.package, `${performer.shortName ?? performer.name}_performer`)}${stands}`,
                    `perform ${await ref(home.file, home.package, sourceElement.id)};`,
                ));
            } else if (!model.relationships.some(edge => edge.type === 'performs' && edge.sourceId === by.id && edge.targetId === sourceElement.id)) {
                await add(by.file, by.id, `perform ${await ref(by.file, by.id, sourceElement.id)};`);
            }
        } else if (op === 'flow') {
            // What one step passes to another is an output of the first and an input of the second, and the flow joins
            // the two: a flow end names the item, not the step alone. An item a step already has is passed on.
            if (!sourceElement || !target || !atLevel(sourceElement.id, 'ScenarioStep') || !atLevel(target.id, 'ScenarioStep') || context.level === 'operational' && !inScope(sourceElement.id)) return fail('Choose two steps at this level.');
            if (sourceElement.id === target.id) return fail('Choose two different steps.');
            const ownerId = sourceElement.owner ?? sourceElement.parentAction;
            if (!ownerId || ownerId !== (target.owner ?? target.parentAction)) return fail('Both steps must belong to the same scenario or parent step.');
            const item = usageNameFor(name.trim(), () => false);
            if (!name.trim() || !item) return fail('Say what passes from one step to the other.');
            const type = context.itemId ? model.elements[context.itemId] : undefined;
            if (context.itemId && !type) return fail('Choose what kind of item passes, or leave it open.');
            if (model.relationships.some(edge => edge.type === 'flow' && edge.sourceId === sourceElement.id && edge.targetId === target.id && edge.sourceEnd === item && edge.targetEnd === item)) return fail(`${sourceElement.name} already passes this to ${target.name}.`);
            for (const [step, direction] of [[sourceElement, 'out'], [target, 'in']] as const) {
                const has = step.parameters?.find(parameter => parameter.name === item);
                if (has && has.direction !== direction && has.direction !== 'inout') return fail(`${step.name} already has “${item}” as its ${has.direction === 'in' ? 'input' : 'output'}. Give this another name.`);
                if (!has) await add(step.file, step.id, `${direction} item ${item}${type ? ` : ${await ref(step.file, step.id, type.id, 'qualified')}` : ''};`);
            }
            const flowNames = new Set(model.relationships.filter(edge => edge.type === 'flow').map(edge => edge.id));
            const end = (step: typeof target) => step.shortName ?? step.id.split('::').at(-1)!;
            const declared = usageNameFor(`${end(sourceElement)} to ${end(target)}`, candidate => Boolean(model.elements[`${ownerId}::${candidate}`]) || flowNames.has(`${ownerId}::${candidate}`)) ?? 'flow';
            await add(home.file, ownerId, `flow ${declared} from ${await ref(home.file, ownerId, sourceElement.id)}.${item} to ${await ref(home.file, ownerId, target.id)}.${item};`);
            resultId = sourceElement.id;
        } else if (op === 'actor') {
            if (!sourceElement || !atLevel(sourceElement.id, `${prefix}UseCase`) || context.level === 'operational' && !inScope(sourceElement.id)) return fail('Choose a use case at this level.');
            if (!target || target.isDefinition || !conforms(model, target.id, 'OperationalParticipant')) return fail('Choose an actor: a user or an actor in the model.');
            if (!model.relationships.some(edge => edge.type === 'participatesIn' && edge.sourceId === target.id && edge.targetId === sourceElement.id)) {
                const actor = unique(sourceElement.id, target.id.split('::').at(-1)!);
                await add(home.file, sourceElement.id, `actor ${actor} = ${await ref(home.file, sourceElement.id, target.id, 'feature', actor)};`);
            }
        } else if (op === 'unlink') {
            // Remove one actor or include line from the use case's own body. A link declared elsewhere is not guessed at.
            if (!sourceElement || !target || !atLevel(sourceElement.id, `${prefix}UseCase`) || context.level === 'operational' && !inScope(sourceElement.id)) return fail('Choose a use case at this level.');
            const keyword = context.relation === 'participatesIn' ? 'actor' : context.relation === 'includesStep' ? 'include' : undefined;
            if (!keyword) return fail('Choose an actor or an included use case to remove.');
            const node = [...outlineNodes(edit.outline)].find(candidate => candidate.key === sourceElement.id);
            const names = new Set([referenceName(model, target.id, { at: sourceElement.id, source: edit.source }), target.id, target.id.split('::').at(-1)!]);
            const pattern = keyword === 'actor' ? /^actor\b[^=;{]*=\s*([^;\s{]+)/ : /^include\s+(?:use\s+case\s+)?([^;\s{]+)/;
            const line = node ? bodyMembers(node).find(member => {
                // The member's span starts after a membership keyword such as `actor`, so its whole line is matched.
                const reference = pattern.exec(edit.source.slice(edit.source.lastIndexOf('\n', member.start - 1) + 1, member.end).trim())?.[1];
                return !!reference && (names.has(reference) || names.has(reference.split(/::|\./).at(-1)!));
            }) : undefined;
            if (!line) return fail('That link is not written in this use case. Remove it where it is declared.');
            const start = edit.source.lastIndexOf('\n', line.start - 1) + 1; const end = edit.source.indexOf('\n', line.end);
            edit.replacement = edit.source.slice(0, start) + edit.source.slice(end < 0 ? line.end : end + 1);
        } else if (op === 'fields') {
            // Edit a use case's, a workflow's, a scenario's or a step's own fields in place: each named attribute line and the doc
            // comment is replaced, added or removed, and nothing else in the declaration is touched.
            const element = sourceElement;
            const kind = element && atLevel(element.id, `${prefix}UseCase`) ? 'use-case' : element && atLevel(element.id, 'Workflow') ? 'workflow' : element && atLevel(element.id, 'Scenario') ? 'scenario' : element && atLevel(element.id, 'ScenarioStep') ? 'step' : undefined;
            if (!element || !kind || context.level === 'operational' && !inScope(element.id)) return fail('Choose a use case, a workflow, a scenario or a step at this level.');
            const requested = Object.entries(context.fields ?? {});
            if (!requested.length) return fail('Nothing to save.');
            const unknown = requested.find(([key]) => key !== 'doc' && !fieldsFor[kind].includes(key)); if (unknown) return fail(`A ${kind.replace('-', ' ')} has no field ${unknown[0]}.`);
            const node = [...outlineNodes(edit.outline)].find(candidate => candidate.key === element.id);
            if (!node?.body) return fail('The source of this work could not be located.');
            const fieldsToWrite: [string, string][] = [...requested];
            const currentStatus = element.attributes?.status;
            if (currentStatus && !isDraftStatus(currentStatus) && !requested.some(([key]) => key === 'status')) {
                fieldsToWrite.push(['status', draftStatusValue(currentStatus)]);
            }
            edit.replacement = replaceFields(edit.source, node, fieldsToWrite);
        } else return fail('This operational action is not supported.');
        const proposed = new Map<string, string>();
        for (const [file, entry] of edits) { const text = entry.replacement ?? appendMembers(entry.source, entry.outline, entry.members); if (text === undefined) return fail('A source container could not be located.'); proposed.set(file, text); }
        const absolute = resolve(projectRoot, home.file);
        const committed = await commitSource(absolute, home.file, proposed.get(home.file)!, outlines, new Map([...proposed].filter(([file]) => file !== home.file).map(([file, text]) => [resolve(projectRoot, file), text])), projectRoot, new Map([...edits].map(([file, entry]) => [resolve(projectRoot, file), entry.source])));
        return committed.success ? { success: true, elementId: resultId, filePath: home.file, sourceFiles: [...proposed.keys()] } : fail(committed.error ?? 'The compiler refused the operational edit.');
    } catch (error) { return fail(error instanceof Error ? error.message : String(error)); }
}

/** A declaration with a body, each member one indent deeper than the header; empty members are left out. */
/** The reference in which a use case of this kind names its workflow, when the ontology declares one. */
function workflowPlace(model: MemoModelDTO, useCaseId: string): string | undefined {
    const kinds = indexKinds(model.registries?.kinds ?? []), seen = new Set<string>();
    for (let kind = kinds.get(model.elements[useCaseId]?.kind ?? ''); kind && !seen.has(kind.name); kind = kinds.get(kind.superType ?? '')) {
        seen.add(kind.name);
        const place = kind.items?.find(item => item.isReference && item.type && kindConformsTo(item.type, 'Workflow', kinds));
        if (place) return place.name;
    }
    return undefined;
}

function block(header: string, ...members: string[]): string {
    const lines = members.flatMap(member => member.split('\n')).filter(line => line.trim());
    return `${header} {\n${lines.map(line => `    ${line}`).join('\n')}\n}`;
}

/** A use case's, workflow's, scenario's or step's fields rewritten in its own body (`declaration-edit.ts`): each line that states one replaced or removed, new ones after its identity. */
function replaceFields(source: string, node: OutlineNode, fields: readonly [string, string][]): string {
    return applyEdits(source, memberEdits(source, node, fields.map(([key, value]) => ({
        key, text: !value.trim() ? '' : key === 'doc' ? `doc /* ${value.replace(/\*\//g, '* /')} */` : `attribute :>> ${key} = ${key === 'status' ? renderAttributeValue(value) : JSON.stringify(value)};`,
    }))));
}
