import { diagramNotations } from '@memoarchitect/tools';
import { resolve } from 'node:path';
import {
    computeCompleteness, deriveModelViews, findConfigFile, persistIdentities, validateModel, dtoToModel, modelToDTO,
    loadAndResolveConfig, defaultRegistry, resolveToolchain, mergeDiagnostics, runLowering, runValidator,
    apiProjectSourcePackages, loadProjectModel, validateProject, computeWorkspaceMembership, workspaceMembershipToDTO,
} from '@memoarchitect/tools';
import type {
    BuilderRegistries, MEMOConfig, MemoModel, MemoModelDTO, KindRegistry, CompletenessReport, ValidationResult,
    Diagnostic, ProviderRegistry,
} from '@memoarchitect/tools';
import { computeSystemHomes, homesToDTO, systemHomeSettings, type HomePackage, type SystemHomeSettings } from '../model/system-home.js';
import { findProjectRoot, loadProjectSettings, readPackageManifest } from '../index.js';


export interface ProjectSnapshot {
    projectRoot: string;
    /** Absolute path of the settings file, when the project has one. */
    configPath?: string;
    config: MEMOConfig;
    model: MemoModelDTO;
    validation: ValidationResult;
    completeness: CompletenessReport;
    /** Provider that answered "is this valid SysML?". */
    validator: string;
    /** Provider that answered "what can MEMO ingest?". */
    lowering: string;
    /**
     * @deprecated Reads as the validator. Kept so callers written against the
     * single-provider shape keep working while they move to `validator`.
     */
    compiler: string;
    /** Normalized diagnostics from both roles, each in its own domain. */
    diagnostics: Diagnostic[];
    /**
     * True when the model shown is the last one that built, not this revision.
     *
     * §1.1: while the current revision is broken the diagram keeps the last
     * good scene rather than blanking. A caller that draws needs to know which
     * it is holding.
     */
    stale: boolean;
}

/**
 * Last model that built, per project root.
 *
 * The point of keeping it is the §1.1 rule: a broken revision leaves the last
 * good picture on screen plus current diagnostics. It never blanks and never
 * shows a half-built model. Process-scoped, which is the scope of the server
 * that draws from it.
 */
const lastGoodModel = new Map<string, MemoModelDTO>();

/** Drop the retained model for a project — a fresh start really is fresh. */
export function forgetLastGoodModel(projectRoot?: string): void {
    if (projectRoot) lastGoodModel.delete(resolve(projectRoot));
    else lastGoodModel.clear();
}

/**
 * The model as the viewer takes it. Viewpoints and layers are derived from the model: the `viewpoints:` and
 * `architectureLayers:` settings blocks that used to supply them are gone, because a portable view's content
 * cannot depend on a file the model does not carry. Diagrams are authored model views; no generic BDD is made
 * per layer, since those carry no diagram intent and obscure the useful views.
 */
export function viewerModel(semanticModel: MemoModel, kindRegistry?: KindRegistry): MemoModelDTO {
    const derived = deriveModelViews(semanticModel, kindRegistry);
    return modelToDTO(semanticModel, { viewpoints: [...derived.viewpoints], architectureLayers: undefined, diagrams: [...derived.diagrams] });
}

/**
 * The model as an exported document reads it: the viewer's model, with the ontology's kinds and relationships and
 * the workspaces, so a document compiled on the command line says what the Architect's preview says. A
 * `select: diagram` block, a `{{diagram:…}}` directive and an interfaces section all read it; without the derived
 * views every diagram reference is reported missing.
 */
export function documentModelView(semanticModel: MemoModel, registries?: BuilderRegistries,
    settings: SystemHomeSettings & { packages?: readonly HomePackage[] } = {}): MemoModelDTO {
    const membership = registries?.kindRegistry && registries.relationshipRegistry
        ? computeWorkspaceMembership(semanticModel, registries) : undefined;
    const derived = deriveModelViews(semanticModel, registries?.kindRegistry);
    return modelToDTO(semanticModel, {
        viewpoints: [...derived.viewpoints],
        diagrams: [...derived.diagrams],
        registries: registries ? {
            relationships: registries.relationshipRegistry?.toDefinitionDTOs() ?? [],
            diagramNotations: diagramNotations(registries.kindRegistry),
            kinds: registries.kindRegistry?.toDefinitionDTOs() ?? [],
        } : undefined,
        workspaceMembership: membership ? {
            ...workspaceMembershipToDTO(membership, semanticModel),
            ...homesToDTO(computeSystemHomes(semanticModel, membership, { ...settings, kinds: registries?.kindRegistry })),
        } : undefined,
    });
}

/**
 * The findings of the project's effective rule set, the set `memo validate` and the dev server run.
 * The lowering run carries no handoff, and the rule definitions are read from the handoff, so the
 * project is loaded once more through the stage 1 cache for them; the rules run on the lowered model,
 * so the findings name the elements the viewer shows. A project that cannot be loaded that way still
 * gets the structural checks rather than no validation.
 */
async function snapshotValidation(
    projectRoot: string,
    config: MEMOConfig,
    model: MemoModel,
    registries: BuilderRegistries | undefined,
    registry: ProviderRegistry,
): Promise<{ validation: ValidationResult; packages?: HomePackage[] }> {
    try {
        const project = await loadProjectModel({ projectRoot, config, registry });
        const validation = (await validateProject(projectRoot, { ...project, model, registries: registries ?? project.registries })).validation;
        const packages = apiProjectSourcePackages(project.api, projectRoot).packages.map(({ qualifiedName }) =>
            ({ qualifiedName, publicImports: project.resolution?.publicImports.get(qualifiedName) }));
        return { validation, packages };
    } catch {
        return { validation: validateModel(model, [], registries?.kindRegistry, undefined, undefined, undefined, undefined, registries?.relationshipRegistry) };
    }
}

/** Build the immutable data payload consumed by exports and Architect. */
export async function buildProjectSnapshot(
    projectRoot = process.cwd(),
    options: { registry?: ProviderRegistry } = {},
): Promise<ProjectSnapshot> {
    const cwd = resolve(projectRoot);
    const registry = options.registry ?? defaultRegistry;
    // A project is identified by its native entrypoint. Settings are optional:
    // a project with none is complete, because settings carry no meaning.
    if (!findProjectRoot(cwd)) {
        throw new Error(
            'No MEMO project found. A project is located by the `entrypoint` in its '
            + '`memo.package.yaml`, which names the SysML file declaring its identity '
            + 'and method binding — the `init` command scaffolds one.',
        );
    }
    const configPath = findConfigFile(cwd);
    const config = configPath ? loadAndResolveConfig(configPath) : loadProjectSettings(cwd);
    const effective = resolveToolchain(config, registry);

    // The compiler resolves the ontology from its own handoff and returns it
    // with the model, so nothing is parsed here.
    let ontologyRegistries: BuilderRegistries | undefined;

    // The validator answers "is this valid SysML?" and nothing else. Its
    // failures are `sysml` errors; a failure to *run* it is still an exception,
    // because a selected tool that is not there must never downgrade in silence.
    const validatorRun = await runValidator({ config, projectDir: cwd, registry });

    // Lowering answers "what can MEMO ingest from this revision?". Its failures
    // are `memo-ingest` by construction — MEMO reporting the limits of its own
    // reading, not a verdict on the source. The rule this implements verbatim:
    //
    //   an internal-parser failure on source the validator accepted is a
    //   `memo-ingest` diagnostic, never a SysML error.
    //
    // `mergeDiagnostics` then collapses the duplicate when one provider filled
    // both roles, so a defect is reported once, in the domain with the most
    // authority.
    //
    // What comes back is IR, not an AST. That is what makes the lowering role
    // implementable by a separate process at all — and it means this function
    // no longer builds the model itself, it receives one. Rehydrating the DTO
    // restores the indexes the validator and view deriver read; nothing else
    // about it depends on which transport produced it.
    const loweringRun = await runLowering({
        config, projectDir: cwd, registry, registries: ontologyRegistries,
    });
    const diagnostics = mergeDiagnostics(validatorRun.diagnostics, loweringRun.diagnostics);
    ontologyRegistries = loweringRun.registries ?? ontologyRegistries;

    const semanticModel = dtoToModel(loweringRun.ir.model);
    const { validation, packages } = await snapshotValidation(cwd, config, semanticModel, ontologyRegistries, registry);
    const completeness = computeCompleteness(semanticModel, validation);

    const model = documentModelView(semanticModel, ontologyRegistries, {
        ...systemHomeSettings(readPackageManifest(cwd).manifest.raw), packages,
    });

    // "Built" means lowering produced a model without ingest failures. A
    // revision that lowered cleanly becomes the new last good picture; one that
    // did not keeps the previous picture on screen next to its diagnostics.
    const lowered = loweringRun.accepted;
    if (lowered) lastGoodModel.set(cwd, model);

    // Persist the identities this build assigned, but only from a build that
    // actually produced a model. Writing from a failed build would record
    // identities for a half-parsed model and retire numbers against elements
    // that do not exist. Prior entries are merged, not replaced, so a deleted
    // element keeps its number reserved.
    if (lowered) config.priorIdentities = persistIdentities(cwd, semanticModel.elements.values(), config.priorIdentities ?? {});
    const retained = lowered ? undefined : lastGoodModel.get(cwd);

    return {
        projectRoot: cwd,
        configPath,
        config,
        model: retained ?? model,
        validation,
        completeness,
        validator: effective.validator,
        lowering: effective.lowering,
        compiler: effective.validator,
        diagnostics,
        stale: retained !== undefined,
    };
}

/** Serialize data for an inline script without permitting script termination. */
export function serializeForInlineScript(value: unknown): string {
    return JSON.stringify(value)
        .replace(/&/g, '\\u0026')
        .replace(/</g, '\\u003c')
        .replace(/>/g, '\\u003e')
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029');
}
