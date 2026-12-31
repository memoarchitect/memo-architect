import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeOperationalWork } from '../server/operational-writer.js';
import { removeRelationship } from '../server/relationship-writer.js';
import {
    modelToDTO, operationalLevels, computeWorkspaceMembership, workspaceMembershipToDTO, loadProjectModel,
    operationalWorkLevel, type OperationalWriteContext, functionalFlowSteps,
} from '../index.js';
import { selectedOutlineSource } from '../authoring/outline-source.js';
import { layoutBlindRevision } from '../model/view-layout-block.js';
import { compilerConfigured, examplesPresent, EXAMPLES, withExample } from '@memoarchitect/tools/testing';
const file = 'model/catalog/operational_authoring.sysml';
const source = `package operational_authoring {
    private import memo::*;
    part def ControllerSystem specializes System;
    part controller : ControllerSystem;
    part def DisplaySystem specializes System;
    part display : DisplaySystem;
    part careTeam : OperationalEntity;
    action rootFunction : SystemFunction { action monitor : SystemFunction; action monitorFlow : FunctionalFlow { action monitorHere :> rootFunction.monitor; } }
    #memo_architecture_functional_functions::FunctionalRoot dependency from ControllerSystem to rootFunction;
}`;
const config = () => ({ toolchain: { compiler: process.env.MEMO_TOOLCHAIN_COMPILER } }) as any;
function dto(project: Awaited<ReturnType<typeof loadProjectModel>>) {
    return modelToDTO(project.model, { registries: { kinds: project.registries!.kindRegistry!.toDefinitionDTOs(), relationships: [] }, operationalLevels: operationalLevels(project.model, project.registries!.kindRegistry!),
        workspaceMembership: workspaceMembershipToDTO(computeWorkspaceMembership(project.model, project.registries!), project.model) });
}
describe.runIf(compilerConfigured && examplesPresent)('guided operational authoring', () => {
    it('creates both hierarchies, includes use cases, and connects system activities to clinical work and functional behavior', async () => {
        await withExample({ [file]: source }, async (project, root) => {
            let current = dto(project);
            const workspace = 'operational_authoring::ControllerSystem';
            const outlines = selectedOutlineSource(root, config());
            const write = async (context: Omit<OperationalWriteContext, 'workspace'>, name = '') => {
                const result = await writeOperationalWork(root, current, { workspace, ...context }, name, outlines, file);
                expect(result.success, result.error).toBe(true);
                current = dto(await loadProjectModel({ projectRoot: root, config: config(), cache: false }));
                return result.elementId!;
            };
            const clinical = await write({ operation: 'use-case', level: 'clinical', subjectId: 'operational_authoring::careTeam' }, 'Assess condition');
            const clinicalWorkflow = await write({ operation: 'workflow', level: 'clinical', useCaseId: clinical }, 'Assessment work');
            const clinicalScenario = await write({ operation: 'scenario', level: 'clinical', workflowId: clinicalWorkflow }, 'Normal assessment');
            const clinicalStep = await write({ operation: 'step', level: 'clinical', scenarioId: clinicalScenario }, 'Observe condition');
            // Each scenario and step is written at the level of the work it is in.
            expect([clinicalScenario, clinicalStep].map(id => current.elements[id].kind)).toEqual(['ClinicalScenario', 'ClinicalStep']);
            const secondGoal = await write({ operation: 'use-case', level: 'clinical', subjectId: 'operational_authoring::careTeam' }, 'Review assessment');
            await write({ operation: 'link-workflow', level: 'clinical', workflowId: clinicalWorkflow, useCaseId: secondGoal });
            expect(current.relationships.filter(e => e.type === 'realizesUseCase' && e.sourceId === clinicalWorkflow)
                .map(e => e.targetId).sort()).toEqual([clinical, secondGoal].sort());
            expect(Object.values(current.elements).filter(e => e.kind === 'ClinicalWorkflow').map(e => e.id)).toEqual([clinicalWorkflow]);
            expect(functionalFlowSteps(current, clinicalScenario).steps.map(s => s.step.id)).toEqual([clinicalStep]);
            const systemCase = await write({ operation: 'use-case', level: 'operational', subjectId: workspace }, 'Monitor condition');
            const workflow = await write({ operation: 'workflow', level: 'operational', useCaseId: systemCase, fields: { preCondition: 'Ready to monitor', postCondition: 'Condition recorded' } }, 'Monitoring work');
            const scenario = await write({ operation: 'scenario', level: 'operational', workflowId: workflow }, 'Normal monitoring');
            const step = await write({ operation: 'step', level: 'operational', scenarioId: scenario }, 'Read signal');
            const second = await write({ operation: 'step', level: 'operational', scenarioId: scenario }, 'Report signal');
            expect(functionalFlowSteps(current, scenario).steps.map(item => item.step.id)).toEqual([step, second]);
            // What the writer wrote reads like a hand-written model: names from the labels in lowerCamelCase, the
            // ontology's types by their short names (the file imports memo::*), each body one indent deeper.
            const written = readFileSync(join(root, file), 'utf8');
            expect(written).toMatch(/\n {4}use case monitorCondition : OperationalUseCase \{\n {8}@MemoIdentity \{ :>> label = "Monitor condition"; \}\n/);
            expect(written).toMatch(/\n( +)action readSignal : OperativeAction \{\n\1 {4}@MemoIdentity \{ :>> label = "Read signal"; \}\n\1\}/);
            expect(written).not.toMatch(/: memo_architecture_|@memo_core_elements::/);
            expect(written).not.toMatch(/\n[ \t]+\n/);
            expect(written).not.toMatch(/\b(use case|action|part) [A-Za-z0-9]*_/);
            // What one step passes to the next is an output, an input and the flow that joins them.
            const passes = () => current.relationships.filter(edge => edge.type === 'flow').map(edge => [edge.sourceId, edge.sourceEnd, edge.targetId, edge.targetEnd]);
            await write({ operation: 'flow', level: 'operational', sourceId: step, targetId: second }, 'Signal reading');
            await write({ operation: 'flow', level: 'operational', sourceId: step, targetId: second }, 'Signal quality');
            expect(passes()).toEqual([[step, 'signalReading', second, 'signalReading'], [step, 'signalQuality', second, 'signalQuality']]);
            expect(readFileSync(join(root, file), 'utf8')).toContain('flow readSignalToReportSignal from readSignal.signalReading to reportSignal.signalReading;');
            for (const [context, passed, why] of [
                [{ sourceId: step, targetId: second }, 'Signal reading', 'already passes this'],
                [{ sourceId: second, targetId: step }, 'Signal reading', 'as its input'],
                [{ sourceId: step, targetId: step }, 'Anything', 'two different steps'],
                [{ sourceId: step, targetId: second }, ' ', 'Say what passes'],
            ] as const) {
                const refused = await writeOperationalWork(root, current, { workspace, operation: 'flow', level: 'operational', ...context }, passed, outlines, file);
                expect(refused).toMatchObject({ success: false, error: expect.stringContaining(why) });
            }
            await write({ operation: 'sequence', level: 'operational', scenarioId: scenario, stepIds: [second, step] });
            expect(functionalFlowSteps(current, scenario).steps.map(item => item.step.id)).toEqual([second, step]);
            expect(current.elements[workflow].attributes.preCondition).toBe('Ready to monitor');
            await write({ operation: 'fields', level: 'operational', sourceId: workflow, fields: { preCondition: 'Patient ready', trigger: 'A reading is due' } });
            await write({ operation: 'fields', level: 'operational', sourceId: scenario, fields: { doc: 'The usual monitoring path.' } });
            expect(current.elements[workflow].attributes).toMatchObject({ preCondition: 'Patient ready', trigger: 'A reading is due', postCondition: 'Condition recorded' });
            expect(current.elements[scenario].doc).toContain('The usual monitoring path.');
            expect(functionalFlowSteps(current, scenario).steps.map(item => item.step.id)).toEqual([second, step]);
            await write({ operation: 'fields', level: 'operational', sourceId: workflow, fields: { trigger: '' } });
            expect(current.elements[workflow].attributes.trigger).toBeUndefined();
            await write({ operation: 'fields', level: 'operational', sourceId: step, fields: { doc: 'Read the sensor.' } });
            expect(current.elements[step].doc).toContain('Read the sensor.');
            const refused = await writeOperationalWork(root, current, { workspace, operation: 'fields', level: 'operational', sourceId: scenario, fields: { entryCondition: 'x' } }, '', outlines, file);
            expect(refused.success).toBe(false);
            await write({ operation: 'refine', level: 'operational', sourceId: step, targetId: clinicalStep });
            // The levels join at the step: a workflow refines a clinical step, never the workflow the step is in.
            await write({ operation: 'refine', level: 'operational', sourceId: workflow, targetId: clinicalStep });
            const skipped = await writeOperationalWork(root, current, { workspace, operation: 'refine', level: 'operational', sourceId: workflow, targetId: clinicalWorkflow }, '', outlines, file);
            expect(skipped.success).toBe(false);
            await write({ operation: 'perform-function', level: 'operational', sourceId: step, targetId: 'operational_authoring::rootFunction::monitor' });
            await write({ operation: 'realize-flow', level: 'operational', sourceId: step, targetId: 'operational_authoring::rootFunction::monitorFlow' });
            await write({ operation: 'performer', level: 'operational', sourceId: step, performerId: 'operational_authoring::controller', relatedSourceHashes: { [file]: layoutBlindRevision(readFileSync(join(root, file), 'utf8')) } });
            // Two performers in one file perform the step in the same words; taking one away leaves the other.
            await write({ operation: 'performer', level: 'operational', sourceId: step, performerId: 'operational_authoring::careTeam', relatedSourceHashes: { [file]: layoutBlindRevision(readFileSync(join(root, file), 'utf8')) } });
            const performedBy = () => current.relationships.filter(edge => edge.type === 'performs' && edge.targetId === step);
            expect(performedBy()).toHaveLength(2);
            const removed = await removeRelationship(performedBy().find(edge => edge.sourceId === 'operational_authoring::careTeam')! as never, { projectRoot: root, outlines, irIndex: undefined as never });
            expect(removed.success, removed.error).toBe(true);
            current = dto(await loadProjectModel({ projectRoot: root, config: config(), cache: false }));
            expect(performedBy().map(edge => edge.sourceId)).toEqual(['operational_authoring::controller']);
            const childCase = await write({ operation: 'use-case', level: 'operational', useCaseId: systemCase, subjectId: 'operational_authoring::DisplaySystem' }, 'Review status');
            // Every element these writes name is in the file's own package, so each is named without it: the subject,
            // the include, the perform, the performer, the refinements and the workflow link (the edges below show each
            // short name bound the element it means).
            const linked = readFileSync(join(root, file), 'utf8');
            expect(linked).not.toContain('operational_authoring::');
            expect(linked).toMatch(/\n {8}subject :>> supportingSystem : ControllerSystem;\n/);
            expect(linked).toContain('connection : RealizesUseCase connect monitoringWork to monitorCondition;');
            expect(linked).toContain('perform rootFunction.monitor;');
            expect(linked).toContain('include reviewStatus;');
            expect(current.relationships.some(edge => edge.type === 'includesStep' && edge.sourceId === systemCase && edge.targetId === childCase)).toBe(true);
            expect(current.relationships.some(edge => edge.type === 'realizesUseCase' && edge.sourceId === workflow && edge.targetId === systemCase)).toBe(true);
            expect(current.relationships.some(edge => edge.type === 'realizes' && edge.sourceId === 'operational_authoring::rootFunction::monitorFlow' && edge.targetId === step)).toBe(true);
            expect(current.relationships.some(edge => edge.type === 'performs' && edge.sourceId === step && edge.targetId === 'operational_authoring::rootFunction::monitor')).toBe(true);
            expect(operationalWorkLevel(current, clinicalStep)).toBe('clinical'); expect(operationalWorkLevel(current, step)).toBe('operational');
            expect(current.workspaceMembership!.membership[scenario]).toContain(workspace);
            expect(current.workspaceMembership!.membership[clinicalScenario] ?? []).not.toContain(workspace);
            const before = readFileSync(join(root, file), 'utf8');
            const cycle = await writeOperationalWork(root, current, { operation: 'include', level: 'operational', workspace: 'operational_authoring::DisplaySystem', sourceId: childCase, targetId: systemCase }, '', outlines, file);
            expect(cycle.success).toBe(false); expect(cycle.error).toContain('cycle');
            expect(current.workspaceMembership!.membership[childCase]).not.toContain(workspace);
            const recursive = await writeOperationalWork(root, current, { operation: 'reuse-step', level: 'operational', workspace, parentStepId: step, targetId: step }, '', outlines, file);
            expect(recursive.success).toBe(false);
            const invalid = await writeOperationalWork(root, current, { operation: 'perform-function', level: 'clinical', workspace, sourceId: clinicalStep, targetId: 'operational_authoring::rootFunction::monitor' }, '', outlines, file);
            expect(invalid.success).toBe(false);
            const crossLevel = await writeOperationalWork(root, current, { operation: 'link-workflow', level: 'operational', workspace, workflowId: workflow, useCaseId: clinical }, '', outlines, file);
            expect(crossLevel.success).toBe(false); expect(readFileSync(join(root, file), 'utf8')).toBe(before);
        });
    }, 240_000);
    it('edits a use case profile: its fields, its actors and the use cases it includes', async () => {
        await withExample({ [file]: source.replace('part careTeam : OperationalEntity;', 'part careTeam : OperationalEntity;\n    part nurse : User;') }, async (project, root) => {
            let current = dto(project); const workspace = 'operational_authoring::ControllerSystem'; const outlines = selectedOutlineSource(root, config());
            const write = async (context: Omit<OperationalWriteContext, 'workspace'>, name = '') => {
                const result = await writeOperationalWork(root, current, { workspace, ...context }, name, outlines, file);
                expect(result.success, result.error).toBe(true); current = dto(await loadProjectModel({ projectRoot: root, config: config(), cache: false })); return result.elementId!;
            };
            const nurse = 'operational_authoring::nurse';
            const goal = await write({ operation: 'use-case', level: 'operational', subjectId: workspace }, 'Monitor condition');
            const child = await write({ operation: 'use-case', level: 'operational', useCaseId: goal, subjectId: workspace }, 'Review status');
            await write({ operation: 'fields', level: 'operational', sourceId: goal, fields: { useCaseStatement: 'Keep the condition in view', doc: 'The monitoring goal.' } });
            expect(current.elements[goal].attributes.useCaseStatement).toBe('Keep the condition in view');
            expect(current.elements[goal].doc).toContain('The monitoring goal.');
            const notAField = await writeOperationalWork(root, current, { workspace, operation: 'fields', level: 'operational', sourceId: goal, fields: { expectedResult: 'x' } }, '', outlines, file);
            expect(notAField.success).toBe(false);
            await write({ operation: 'actor', level: 'operational', sourceId: goal, targetId: nurse });
            const actorEdge = () => current.relationships.some(edge => edge.type === 'participatesIn' && edge.sourceId === nurse && edge.targetId === goal);
            expect(actorEdge()).toBe(true);
            const system = await writeOperationalWork(root, current, { workspace, operation: 'actor', level: 'operational', sourceId: goal, targetId: 'operational_authoring::display' }, '', outlines, file);
            expect(system.success).toBe(false);
            await write({ operation: 'unlink', level: 'operational', sourceId: goal, targetId: nurse, relation: 'participatesIn' });
            expect(actorEdge()).toBe(false);
            await write({ operation: 'unlink', level: 'operational', sourceId: goal, targetId: child, relation: 'includesStep' });
            expect(current.relationships.some(edge => edge.type === 'includesStep' && edge.sourceId === goal && edge.targetId === child)).toBe(false);
            expect(current.elements[goal].attributes.useCaseStatement).toBe('Keep the condition in view');
        });
    }, 240_000);
    it('lists what a step uses, keeps everything else listed there, and removes one again', async () => {
        // Imported from the entrypoint, so its own types are kinds of the project.
        const entrypoint = 'model/methodology/project.sysml';
        const imported = readFileSync(join(EXAMPLES, 'temperature-alarm', entrypoint), 'utf8').replace('    private import memo::*;', '    private import memo::*;\n    private import operational_authoring::*;');
        await withExample({ [entrypoint]: imported, [file]: source.replace('    action rootFunction', '    part nurse : User;\n    part def LongSheath specializes WorkflowResource;\n    action rootFunction') }, async (project, root) => {
            let current = dto(project); const outlines = selectedOutlineSource(root, config());
            const write = async (context: Omit<OperationalWriteContext, 'level'>, name = '') => {
                const result = await writeOperationalWork(root, current, { level: 'clinical', ...context }, name, outlines, file, kind => `operational_authoring::${kind}`);
                expect(result.success, result.error).toBe(true);
                current = dto(await loadProjectModel({ projectRoot: root, config: config(), cache: false }));
                return result.elementId!;
            };
            const useCase = await write({ operation: 'use-case', subjectId: 'operational_authoring::careTeam' }, 'Map the chamber');
            const workflow = await write({ operation: 'workflow', useCaseId: useCase }, 'Mapping work');
            const scenario = await write({ operation: 'scenario', workflowId: workflow }, 'Normal path');
            const step = await write({ operation: 'step', scenarioId: scenario }, 'Place the catheter');
            const catheter = await write({ operation: 'resource', homeId: step }, 'Mapping catheter');
            const sheath = await write({ operation: 'resource', homeId: step, resourceType: 'LongSheath' }, 'Sheath');
            expect(current.elements[catheter].kind).toBe('WorkflowResource');
            expect(current.elements[sheath].kind).toBe('LongSheath');
            expect(readFileSync(join(root, file), 'utf8')).toMatch(/part sheath : LongSheath \{/);
            const notUsable = await writeOperationalWork(root, current, { level: 'clinical', operation: 'resource', homeId: step, resourceType: 'User' }, 'Someone', outlines, file, kind => kind);
            expect(notUsable).toMatchObject({ success: false, error: expect.stringContaining('Choose a type') });
            const uses = () => current.relationships.filter(edge => edge.type === 'uses' && edge.sourceId === step).map(edge => edge.targetId).sort();
            await write({ operation: 'uses', sourceId: step, targetId: catheter });
            expect(uses()).toEqual([catheter]);
            await write({ operation: 'uses', sourceId: step, targetId: sheath });
            expect(uses()).toEqual([catheter, sheath]);
            expect(readFileSync(join(root, file), 'utf8')).toContain('ref :>> instruments = (mappingCatheter, sheath);');
            await write({ operation: 'unlink', relation: 'uses', sourceId: step, targetId: catheter });
            expect(uses()).toEqual([sheath]);
            await write({ operation: 'unlink', relation: 'uses', sourceId: step, targetId: sheath });
            expect(readFileSync(join(root, file), 'utf8')).not.toContain('instruments');
            const refused = await writeOperationalWork(root, current, { level: 'clinical', operation: 'uses', sourceId: step, targetId: 'operational_authoring::nurse' }, '', outlines, file);
            expect(refused).toMatchObject({ success: false, error: expect.stringContaining('People and systems perform') });
        });
    }, 240_000);
    it('creates clinical context, preserves reused step identities and checks a cross-file performer edit', async () => {
        const other = 'model/catalog/operational_devices.sysml';
        const split = source.replace('part def ControllerSystem specializes System;', '').replace('part controller : ControllerSystem;', 'part controller : operational_devices::ControllerSystem;').replace('dependency from ControllerSystem to', 'dependency from operational_devices::ControllerSystem to');
        await withExample({ [file]: split, [other]: 'package operational_devices { private import memo::*; part def ControllerSystem specializes System; }' }, async (project, root) => {
            let current = dto(project); const workspace = 'operational_devices::ControllerSystem'; const outlines = selectedOutlineSource(root, config());
            const write = async (context: Omit<OperationalWriteContext, 'workspace'>, name = '') => {
                const result = await writeOperationalWork(root, current, { workspace, ...context }, name, outlines, file);
                expect(result.success, result.error).toBe(true); current = dto(await loadProjectModel({ projectRoot: root, config: config(), cache: false })); return result.elementId!;
            };
            const team = await write({ operation: 'context', level: 'clinical', homeId: 'operational_authoring::careTeam' }, 'Assessment team');
            const goal = await write({ operation: 'use-case', level: 'clinical', subjectId: team }, 'Assess readiness');
            const work = await write({ operation: 'workflow', level: 'clinical', useCaseId: goal }, 'Readiness analysis');
            const nominal = await write({ operation: 'scenario', level: 'clinical', workflowId: work }, 'Ready path');
            const step = await write({ operation: 'step', level: 'clinical', scenarioId: nominal }, 'Confirm readiness');
            const alternate = await write({ operation: 'scenario', level: 'clinical', workflowId: work, scenarioKind: 'alternate' }, 'Retry path');
            const reused = await write({ operation: 'reuse-step', level: 'clinical', scenarioId: alternate, targetId: step });
            expect(current.relationships.some(edge => edge.type === 'subsets' && edge.sourceId === reused && edge.targetId === step)).toBe(true);
            const systemCase = await write({ operation: 'use-case', level: 'operational', subjectId: 'operational_authoring::controller' }, 'Check readiness');
            const systemWork = await write({ operation: 'workflow', level: 'operational', useCaseId: systemCase }, 'Readiness check');
            const path = await write({ operation: 'scenario', level: 'operational', workflowId: systemWork }, 'Check path');
            const activity = await write({ operation: 'step', level: 'operational', scenarioId: path }, 'Read readiness');
            const before = readFileSync(join(root, file), 'utf8'); const otherBefore = readFileSync(join(root, other), 'utf8');
            const stale = await writeOperationalWork(root, current, { operation: 'performer', level: 'operational', workspace, sourceId: activity, performerId: workspace, relatedSourceHashes: { [other]: 'stale' } }, '', outlines, file);
            expect(stale.success).toBe(false); expect(readFileSync(join(root, other), 'utf8')).toBe(otherBefore); expect(readFileSync(join(root, file), 'utf8')).toBe(before);
            await write({ operation: 'performer', level: 'operational', sourceId: activity, performerId: workspace, relatedSourceHashes: { [other]: layoutBlindRevision(otherBefore) } });
            expect(current.relationships.some(edge => edge.type === 'performs' && edge.sourceId === workspace && edge.targetId === activity)).toBe(true);
        });
    }, 240_000);

    it('writes a shared performer beside the step, never into the package the systems share', async () => {
        const common = 'model/catalog/common_people.sysml';
        const people = 'package common_people {\n    private import memo::*;\n    part cellOperator : OperationalEntity;\n    part def Pendant specializes System;\n}\n';
        await withExample({ [file]: source, [common]: people }, async (project, root) => {
            const workspace = 'operational_authoring::ControllerSystem'; const outlines = selectedOutlineSource(root, config());
            const shared = (built: typeof project, sharedPackages: string[]) => {
                const model = dto(built);
                return { ...model, workspaceMembership: { ...model.workspaceMembership!, sharedPackages } };
            };
            let current = shared(project, ['common_people']);
            const write = async (context: Omit<OperationalWriteContext, 'workspace' | 'level'>, name = '') => {
                const result = await writeOperationalWork(root, current, { workspace, level: 'operational', ...context }, name, outlines, file);
                expect(result.success, result.error).toBe(true);
                current = shared(await loadProjectModel({ projectRoot: root, config: config(), cache: false }), ['common_people']);
                return result.elementId!;
            };
            const useCaseId = await write({ operation: 'use-case', subjectId: workspace }, 'Teach the cell');
            const workflowId = await write({ operation: 'workflow', useCaseId }, 'Teaching');
            const scenarioId = await write({ operation: 'scenario', workflowId }, 'Normal teaching');
            const first = await write({ operation: 'step', scenarioId }, 'Teach a point');
            const second = await write({ operation: 'step', scenarioId }, 'Store the point');
            const performerId = 'common_people::cellOperator';
            // Choosing the same performer again adds nothing, and a second step uses the same stand-in.
            for (const sourceId of [first, first, second]) await write({ operation: 'performer', sourceId, performerId });
            for (const sourceId of [first, second]) await write({ operation: 'performer', sourceId, performerId: 'common_people::Pendant' });

            expect(readFileSync(join(root, common), 'utf8')).toBe(people);
            const performing = current.relationships.filter(edge => edge.type === 'performs' && [first, second].includes(edge.targetId));
            const performed = performing.filter(edge => current.elements[edge.sourceId].kind === 'OperationalEntity');
            expect(performed.map(edge => edge.targetId)).toEqual([first, second]);
            expect(new Set(performed.map(edge => edge.sourceId)).size).toBe(1);
            const standIn = current.elements[performed[0].sourceId];
            expect(standIn).toMatchObject({ file, kind: 'OperationalEntity' });
            expect(readFileSync(join(root, file), 'utf8').match(/:> common_people::cellOperator/g)).toHaveLength(1);
            // A shared definition is stood for by one part it types.
            const pendants = performing.filter(edge => !performed.includes(edge));
            expect(pendants.map(edge => edge.targetId)).toEqual([first, second]);
            expect(new Set(pendants.map(edge => current.elements[edge.sourceId].typedBy))).toEqual(new Set(['common_people::Pendant']));
            expect(readFileSync(join(root, file), 'utf8').match(/: common_people::Pendant/g)).toHaveLength(1);

            // Only the model's own list makes a package shared.
            current = shared(await loadProjectModel({ projectRoot: root, config: config(), cache: false }), []);
            const third = await writeOperationalWork(root, current, { workspace, level: 'operational', operation: 'performer', sourceId: first, performerId, relatedSourceHashes: { [common]: layoutBlindRevision(people) } }, '', outlines, file);
            expect(third.success, third.error).toBe(true);
            expect(readFileSync(join(root, common), 'utf8')).toContain('perform ');
        });
    }, 240_000);


    it('names the workflow of a clinical procedure on the procedure itself', async () => {
        const entrypoint = 'model/methodology/project.sysml';
        const imported = readFileSync(join(EXAMPLES, 'gastric-bypass-variants', entrypoint), 'utf8')
            .replace('    private import memo::*;', '    private import memo::*;\n    private import operational_authoring::*;');
        const procedure = `package operational_authoring {\n    private import memo::*;\n    private import memo_extension_clinical::*;\n    use case leakRepair : ClinicalProcedure;\n}\n`;
        await withExample({ [file]: procedure, [entrypoint]: imported }, async (project, root) => {
            const useCaseId = 'operational_authoring::leakRepair';
            const result = await writeOperationalWork(root, dto(project), { workspace: null, operation: 'workflow', level: 'clinical', useCaseId }, 'Repair the leak', selectedOutlineSource(root, config()), file);
            expect(result.success, result.error).toBe(true);
            const written = readFileSync(join(root, file), 'utf8');
            expect(written).toContain('ref :>> workflow = repairTheLeak;');
            expect(written).not.toContain('RealizesUseCase');
            const current = dto(await loadProjectModel({ projectRoot: root, config: config(), cache: false }));
            expect(current.relationships.some(edge => edge.type === 'clinicalHasWorkflow' && edge.sourceId === useCaseId && edge.targetId === result.elementId)).toBe(true);
        }, 'gastric-bypass-variants');
    }, 240_000);
});
