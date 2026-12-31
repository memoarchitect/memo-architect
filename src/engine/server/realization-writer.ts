import { indexKinds, kindConformsTo, usageNameFor, type MemoModelDTO } from '@memoarchitect/tools';
import { readFileSync, realpathSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';
import type { OutlineSource } from '../authoring/outline-source.js';
import type { RealizationWriteContext } from '../protocol/messages.js';
import { ontologyNamesShortened, projectDefinitionNames } from './package-source.js';
import { commitSource } from './persistor.js';
import { referenceName } from './reference-names.js';
import { linkPlacement } from './relationship-writer.js';
import { appendMembers } from './source-members.js';

type Result = { success: boolean; elementId?: string; filePath: string; sourceFiles?: string[]; error?: string };

/**
 * The top hardware or software part of a system, with what it realizes, in one checked edit: a part declared beside
 * `homeId`, and `allocation : RealizedBy allocate <usage of the system> to <part>;` in the same place. An allocation
 * joins usages, so a definition is refused as its end.
 */
export async function createRealizingPart(
    projectRoot: string, model: MemoModelDTO, context: RealizationWriteContext, name: string,
    outlines: OutlineSource, expectedFile: string, kindDefinition?: (kind: string) => string | undefined,
): Promise<Result> {
    const fail = (error: string): Result => ({ success: false, filePath: expectedFile, error });
    try {
        const registry = indexKinds(model.registries?.kinds ?? []);
        const realized = model.elements[context.realizesId], home = model.elements[context.homeId];
        if (!realized || realized.isDefinition || !kindConformsTo(realized.kind, 'LogicalComponent', registry)) return fail('Choose where a system or one of its logical parts is used.');
        const kind = model.registries?.kinds.find(candidate => candidate.name === context.kind);
        if (!kind || kind.isAbstract || !['PhysicalElement', 'SoftwareElement'].some(family => kindConformsTo(kind.name, family, registry))) return fail('Choose a kind of hardware or software.');
        if (!name.trim()) return fail('Name the part.');
        if (!home?.package || home.file !== expectedFile) return fail('The system changed; reload before adding to it.');
        if (home.provenance?.declaration.writable === false) return fail('The source of the system is read-only.');
        const absolute = realpathSync(resolve(projectRoot, home.file));
        const rel = relative(realpathSync(projectRoot), absolute);
        if (rel === '..' || rel.startsWith(`..${sep}`)) return fail('The source of the system is outside this project.');
        const declared = usageNameFor(name.trim(), candidate => Boolean(model.elements[`${home.package}::${candidate}`]));
        if (!declared) return fail(`"${name}" has no letters or digits to name the part from.`);
        const elementId = `${home.package}::${declared}`;
        const withPart: Pick<MemoModelDTO, 'elements'> = { elements: { ...model.elements, [elementId]: {
            id: elementId, name: name.trim(), shortName: declared, kind: kind.name, construct: 'part', layer: '', file: home.file, package: home.package, attributes: {} } } };
        // Inside a definition only that definition can hold the link; otherwise it stands beside the part.
        const placed = linkPlacement({ sourceId: realized.id, targetId: elementId }, 'typedAllocation', withPart);
        if (placed.error) return fail(placed.error);
        if (placed.owner && placed.owner.id !== home.id) return fail('The system changed; reload before adding to it.');
        const container = placed.owner?.id ?? home.package;
        const source = readFileSync(absolute, 'utf8');
        const definition = kindDefinition?.(kind.name) ?? kind.name;
        const type = model.elements[definition] ? referenceName(model, definition, { at: home.package, source }, 'qualified') : definition;
        const site = { at: container, source };
        const part = `part ${declared} : ${type} {\n    @memo_core_elements::MemoIdentity { :>> label = ${JSON.stringify(name.trim())}; }\n}`;
        const link = `allocation : memo_architecture_realization_deployment::RealizedBy allocate ${referenceName(withPart, realized.id, site)} to ${referenceName(withPart, elementId, site)};`;
        const names = projectDefinitionNames(model);
        const members = new Map<string, string>([[home.package, ontologyNamesShortened(source, part, names)]]);
        members.set(container, [members.get(container), ontologyNamesShortened(source, link, names)].filter(Boolean).join('\n'));
        const updated = appendMembers(source, await outlines.outline(home.file, source), members);
        if (updated === undefined) return fail(`A source container could not be located in ${home.file}.`);
        const committed = await commitSource(absolute, home.file, updated, outlines, new Map(), projectRoot, new Map([[absolute, source]]));
        return committed.success ? { success: true, elementId, filePath: home.file, sourceFiles: [home.file] } : fail(committed.error ?? 'The compiler refused the part.');
    } catch (error) { return fail(error instanceof Error ? error.message : String(error)); }
}
