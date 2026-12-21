// ─── The design history of one release of one system ────────────────────────
//
// A release record is one release of one system, so its documents describe that system as it was released:
//
//   the model at the release's commit (or the SoS version assembled from its pins);
//   minus the variants the release does not select, and what they own;
//   with the versions of each SOUP item this release contains, and no other version;
//   scoped to the system the record is a release of, as validation scopes it.
//
// A record with no commit yet is a planned release. Its documents are built from the working model and are a
// draft: `draft` says so, and so does the index.
//
// Which documents: the caller's choice. A regulated device passes what its jurisdiction requires
// (device-dhf.ts); a release on its own takes the documents on its system's list (design-history.ts) that name a
// template. A document with no template is held elsewhere and stays on the list. A model with no list yet takes the
// documents the project's manifest names and the ones written for its system in the workbench.
// ─────────────────────────────────────────────────────────────────────────────

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { loadDhfConfigV2, resolveManifestDocuments, type DhfConfigV2 } from './dhf-config-v2.js';
import { compileMarkdownContent, compileMarkdownDocument } from './document-compiler.js';
import { createQueryContext } from './query-engine.js';
import { DiagramPictures, type DiagramRenderer } from './diagram-images.js';
import { listBuiltinTemplates, loadTemplate } from './template-resolver.js';
import { designHistory, documentInRelease, type ReleaseScope, type DesignHistoryEntry } from './design-history.js';
import { loadDhfDocs } from '../server/dhf-doc-store.js';
import { documentModelView, viewerModel } from '../operations/project-snapshot.js';
import { projectStandardsReport } from './document-clauses.js';
import type { BuilderRegistries, MEMOConfig, MemoModelDTO, MemoModel, ProjectModel } from '@memoarchitect/tools';
import {
    narrowModel, indexKinds, kindConformsTo, withContentPackageRoot, buildForRecord, ontologyRootAt, excludedFor, computeWorkspaceMembership,
    selectWorkspace, type WorkspaceScope, computeCompleteness, validateModel,
} from '@memoarchitect/tools';

/** A document to write: a template of MEMO's or the project's, or a document written in the workbench. */
export interface DocumentToWrite {
    template: string;
    id?: string;
    title?: string;
    group?: string;
    /** The document definition it is built for. */
    definition?: string;
    /** The document's own text; absent, the template's. */
    content?: string;
    /** Document metadata (`{{doc.*}}`) from DocumentDefinition and DocumentRevision. */
    docMeta?: Record<string, string>;
}

export interface ReleaseDocument {
    id: string;
    title: string;
    /** The template's standard folder (`21cfr820`, `iso-14971`, `system`), or the project's group. */
    group: string;
    /** Relative to the output directory. */
    path: string;
    /** The document definition it was built for, when the system's design history lists it. */
    definition?: string;
    warnings: number;
}

export interface ReleaseDhfOptions {
    projectRoot: string;
    working: Pick<ProjectModel, 'model' | 'registries'>;
    recordId: string;
    /** Absolute. The release's documents go in a folder of its name. */
    outputDir: string;
    config?: Partial<MEMOConfig>;
    /** The documents, chosen from the release's own ontology; by default the project's (`projectDocuments`). */
    documents?: (contentRoot: string | undefined) => DocumentToWrite[];
    /** What its standards sections are held to; by default every standard the project names. */
    jurisdiction?: string;
    meta?: Record<string, unknown>;
    customTemplateDir?: string;
    diagramRenderer?: DiagramRenderer;
}

export interface ReleaseDhfResult {
    record: string;
    /** Empty for a draft. */
    commit: string;
    /** Built from the working model, because the record names no commit yet. */
    draft: boolean;
    /** The system the documents are scoped to, when the record's item is one. */
    workspace?: string;
    /** Variants this release does not build, left out of its documents. */
    excludedVariants: string[];
    documents: ReleaseDocument[];
    /** Documents that could not be written, with why. None is left half written. */
    failed: { id: string; reason: string }[];
    outputDir: string;
    notes: string[];
    compiler?: string;
    compilerVersion?: string;
}

/** The list of documents of a release, from the model that holds its record. */
export function historyOf(working: Pick<ProjectModel, 'model' | 'registries'>, systemId: string | undefined, recordId: string): DesignHistoryEntry[] {
    return designHistory({
        element: id => working.model.elements.get(id), relationships: working.model.relationships,
        kinds: working.registries?.kindRegistry?.toDefinitionDTOs() ?? [],
    }, systemId, recordId);
}

const SOUP_KIND = 'SOUPSoftwareModule';

/**
 * `model` with the SOUP versions `recordId` contains and no other. What a release contains is the working
 * model's to say: a record is written after the commit it names, so the model at that commit does not hold it.
 */
export function withContainedSoup(model: MemoModel, working: MemoModel, recordId: string, registries: BuilderRegistries | undefined): MemoModel {
    const kinds = indexKinds(registries?.kindRegistry?.toDefinitionDTOs() ?? []);
    const isSoup = (id: string) => {
        const kind = working.elements.get(id)?.kind ?? model.elements.get(id)?.kind;
        return kind !== undefined && kindConformsTo(kind, SOUP_KIND, kinds);
    };
    const versionsIn = (m: MemoModel) => m.relationships.filter(r => r.type === 'releaseOf' && isSoup(r.targetId));
    const contained = new Set(working.relationships.filter(r => r.type === 'contains' && r.sourceId === recordId).map(r => r.targetId));
    const shipped = versionsIn(working).filter(r => contained.has(r.sourceId));
    const shippedIds = new Set(shipped.map(r => r.sourceId));
    const versions = versionsIn(model);
    if (versions.length === 0 && shipped.length === 0) return model;

    const elements = new Map([...model.elements].filter(([id]) => !versions.some(r => r.sourceId === id) || shippedIds.has(id)));
    const known = new Set(versions.map(r => r.sourceId));
    const added = shipped.filter(r => !known.has(r.sourceId));
    for (const link of added) {
        elements.set(link.sourceId, working.elements.get(link.sourceId)!);
        // The list of SOUP can be written after the commit: an item that model lacks comes with its version.
        if (!elements.has(link.targetId)) elements.set(link.targetId, working.elements.get(link.targetId)!);
    }
    return narrowModel({ ...model, relationships: [...model.relationships, ...added] }, elements);
}

/**
 * The system's scope with what the release contains and the items those are releases of. A SOUP version is linked
 * to its item and to the release only, so a system's own membership does not reach it.
 *
 * An item is on one list that serves every product, so software outside this system uses it too. That use is not
 * this release's and is left out; software that no system holds is left out too, and named in a note.
 */
function scopeWithContained(scope: WorkspaceScope, model: MemoModel, working: MemoModel, recordId: string): { scope: WorkspaceScope; /** Users of its SOUP that no system holds. */ unplaced: string[] } {
    const contained = new Set(working.relationships.filter(r => r.type === 'contains' && r.sourceId === recordId && model.elements.get(r.targetId)).map(r => r.targetId));
    const items = new Set(model.relationships.filter(r => r.type === 'releaseOf' && contained.has(r.sourceId)).map(r => r.targetId));
    const added = new Set([...contained, ...items]);
    const otherUsers = new Set(model.relationships.filter(r => r.type !== 'releaseOf' && items.has(r.targetId) && !scope.subjects.has(r.sourceId)).map(r => r.sourceId));
    return {
        scope: { ...scope, subjects: new Set([...scope.subjects, ...added]), foreign: new Set([...[...scope.foreign].filter(id => !added.has(id)), ...otherUsers]) },
        unplaced: [...otherUsers].filter(id => !scope.foreign.has(id)).map(id => model.elements.get(id)?.name ?? id).sort(),
    };
}

/**
 * The documents a project's design history holds: those its manifest names and those written for `systemId` (or
 * for no one system) in the workbench. A project that chose none gets every template MEMO ships, to pick from.
 */
export function projectDocuments(projectDir: string, dhfConfig: DhfConfigV2 | undefined, scope: ReleaseScope): DocumentToWrite[] {
    const chosen: DocumentToWrite[] = [
        ...(dhfConfig ? resolveManifestDocuments(dhfConfig) : []),
        ...loadDhfDocs(projectDir).filter(doc => documentInRelease(doc, scope))
            .map(doc => ({ template: doc.templateId, id: doc.id, title: doc.title, group: doc.group || undefined, content: doc.content })),
    ];
    return chosen.length > 0 ? chosen : listBuiltinTemplates().map(t => ({ template: t.id }));
}

/** The documents on a system's list that MEMO builds: each from a template, or a document written in the project. */
export function listedDocuments(projectDir: string, entries: readonly DesignHistoryEntry[], scope: ReleaseScope): DocumentToWrite[] {
    const written = new Map(loadDhfDocs(projectDir).map(doc => [doc.id, doc]));
    return entries.filter(entry => {
        if (!entry.templateId) return false;
        const doc = written.get(entry.templateId);
        return !doc || documentInRelease(doc, scope);
    }).map(entry => {
        const rev = entry.revisions[0];
        return {
            template: entry.templateId!, id: entry.number ?? entry.name, title: entry.title, group: entry.kind, definition: entry.id,
            content: written.get(entry.templateId!)?.content,
            docMeta: {
                id: entry.number ?? entry.name,
                number: entry.number ?? '',
                title: entry.title,
                revision: rev?.revision ?? '',
                author: rev?.author ?? entry.author ?? '',
                releaseDate: rev?.releaseDate ?? '',
                status: rev?.status ?? '',
                confidentiality: rev?.confidentiality ?? '',
            },
        };
    });
}

/** A folder name for a group the project named in words. */
const folder = (group: string) => group.trim().replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'documents';

export async function compileReleaseDhf(options: ReleaseDhfOptions): Promise<ReleaseDhfResult> {
    const { recordId } = options;
    const { model } = options.working;
    const recordModel = model.elements.get(recordId);
    if (!recordModel) throw new Error(`no release record ${recordId}`);
    const recordName = recordModel.shortName ?? recordId;
    const draft = !recordModel.attributes?.modelCommit;
    const built = draft ? undefined : await buildForRecord(options.projectRoot, options.working, recordId, { config: options.config });
    const pinned = built ? built.build.project : options.working;
    const projectDir = built ? built.build.projectDir : options.projectRoot;
    const notes: string[] = [];

    // The variants this release does not select leave the model before anything is judged. The features
    // are the working record's: the pinned model holds no record.
    const features = model.relationships.filter(r => r.type === 'selectsFeature' && r.sourceId === recordId).map(r => r.targetId);
    const excluded = excludedFor({ elements: pinned.model.elements, relationships: pinned.model.relationships }, features);
    const variants = excluded.size === 0 ? pinned.model : narrowModel(pinned.model, new Map([...pinned.model.elements].filter(([id]) => !excluded.has(id))));
    const kept = withContainedSoup(variants, model, recordId, options.working.registries);

    // The system the release is for: subjects only, as validation scopes it.
    let workspace: WorkspaceScope | undefined;
    const item = model.relationships.find(r => r.type === 'releaseOf' && r.sourceId === recordId)?.targetId;
    if (item && pinned.registries) {
        const selection = selectWorkspace(kept, computeWorkspaceMembership(kept, pinned.registries), item);
        if (selection.ok) {
            const { scope, unplaced } = scopeWithContained(selection.scope, kept, model, recordId);
            workspace = scope;
            if (unplaced.length > 0) {
                const named = `${unplaced.slice(0, 5).join(', ')}${unplaced.length > 5 ? ` and ${unplaced.length - 5} more` : ''}`;
                notes.push(`SOUP of this release is also used by software that no system holds, which the documents leave out: ${named}.`);
            }
        }
    }
    const validation = validateModel(kept, undefined, undefined, undefined, undefined, workspace, undefined, pinned.registries?.relationshipRegistry);
    const completeness = computeCompleteness(
        workspace ? narrowModel(kept, new Map([...kept.elements].filter(([id]) => workspace!.subjects.has(id)))) : kept, validation);
    const config = { modelName: options.config?.modelName ?? 'model', ...options.config } as MEMOConfig;
    // Templates and standards packs are the commit's own, not today's, as the model is. A draft's are today's.
    const contentRoot = draft ? undefined : ontologyRootAt(projectDir);
    const dhfConfig = loadDhfConfigV2(projectDir) ?? undefined;
    // The list is kept with the release records, so it is the working model's, as what the release contains is.
    const list = historyOf(options.working, item, recordId);
    const releaseScope = { systemId: item, recordId, draft };
    const documents = options.documents
        ? options.documents(contentRoot)
        : list.length > 0 ? listedDocuments(projectDir, list, releaseScope)
        : withContentPackageRoot(contentRoot, () => projectDocuments(projectDir, dhfConfig, releaseScope));
    const standards = withContentPackageRoot(contentRoot, () => projectStandardsReport({
        model: kept, registries: pinned.registries, projectRoot: projectDir, ...(options.jurisdiction ? { regimeOverride: [options.jurisdiction] } : {}),
    }));
    const ctx = createQueryContext(kept, validation, completeness, config, standards, workspace, pinned.registries?.kindRegistry);
    // The release's model as the Architect reads it, from the commit's own ontology: what a diagram reference and an
    // interfaces section render from. Built on first use, once per release.
    let view: MemoModelDTO | undefined;
    ctx.modelView = () => view ??= documentModelView(kept, pinned.registries);

    const releaseDir = join(options.outputDir, recordName);
    // One set of pictures per release: the cache is by view name, and a view differs between commits.
    const pictures = options.diagramRenderer
        ? new DiagramPictures(options.diagramRenderer, join(releaseDir, 'diagrams'), {
            projectRoot: projectDir, model: viewerModel(kept, pinned.registries?.kindRegistry), validation, completeness,
        })
        : undefined;
    // The project's templates are found from the project, wherever the command runs.
    const templateDir = options.customTemplateDir ?? resolve(projectDir, dhfConfig?.template_dir ?? join('dhf', 'templates'));
    const extraMeta = {
        product: model.elements.get(item ?? '')?.name ?? recordName,
        version: recordModel.attributes?.revision,
        release: recordName, commit: built?.commit ?? '', ...options.meta,
    };
    const written: ReleaseDocument[] = [];
    const failed: ReleaseDhfResult['failed'] = [];
    for (const document of documents) {
        const docExtraMeta = {
            ...extraMeta,
            ...(document.docMeta ? { doc: document.docMeta } : {}),
        };
        const common = { ctx, config: dhfConfig ?? ({} as never), customTemplateDir: templateDir, extraMeta: docExtraMeta };
        let result: { title: string; markdown: string; warnings: string[] };
        try {
            // The compiler writes a page that says so for a template it cannot find; here that is a document not written.
            if (document.content === undefined && !withContentPackageRoot(contentRoot, () => loadTemplate(document.template, templateDir))) {
                throw new Error(`there is no document template or project document "${document.template}"`);
            }
            result = await withContentPackageRoot(contentRoot, async () => document.content !== undefined
                ? { title: document.title ?? document.id ?? document.template, ...await compileMarkdownContent({ content: document.content, baseDir: join(projectDir, 'dhf', 'documents'), ...common }) }
                : compileMarkdownDocument({ templateId: document.template, ...common }));
        } catch (error) {
            failed.push({ id: document.id ?? document.template, reason: error instanceof Error ? error.message : String(error) });
            continue;
        }
        const group = document.group ? folder(document.group)
            : document.template.includes('/') ? document.template.slice(0, document.template.indexOf('/')) : 'documents';
        const file = (document.id ?? document.template.slice(document.template.lastIndexOf('/') + 1)).replace(/[^\w.-]+/g, '-');
        const path = `${recordName}/${group}/${file}.md`;
        const sameFile = written.find(d => d.path.toLowerCase() === path.toLowerCase());
        if (sameFile) {
            failed.push({ id: document.id ?? document.template, reason: `it would be written over "${sameFile.title}", which has the same number or id` });
            continue;
        }
        mkdirSync(join(releaseDir, group), { recursive: true });
        const markdown = pictures ? await pictures.embed(result.markdown, join(releaseDir, group)) : result.markdown;
        writeFileSync(join(releaseDir, group, `${file}.md`), markdown, 'utf8');
        written.push({
            id: document.id ?? document.template, title: document.title ?? result.title, group,
            path, warnings: result.warnings.length, definition: document.definition,
        });
    }
    for (const warning of new Set(pictures?.warnings ?? [])) notes.push(`${recordName}: ${warning}`);
    if (draft) notes.unshift(`${recordName} names no commit yet: these documents are a draft built from the working model.`);
    return {
        record: recordName, commit: built?.commit ?? '', draft, workspace: workspace?.name,
        excludedVariants: [...excluded].map(id => pinned.model.elements.get(id)?.shortName ?? id).sort(),
        documents: written, failed, outputDir: releaseDir, notes,
        compiler: built?.build.compiler, compilerVersion: built?.build.compilerVersion,
    };
}

// ─── On disk: <output>/<system>/<release>/ ───────────────────────────────────

/** What `dhf.json` in a release's folder records, so the folder can be listed without building it again. */
export interface ReleaseDhfManifest {
    release: string;
    system?: string;
    commit: string;
    draft: boolean;
    /** When the documents were written, ISO 8601. */
    generated: string;
    documents: ReleaseDocument[];
    failed: ReleaseDhfResult['failed'];
    notes: string[];
}

const MANIFEST = 'dhf.json';

/** The record `nameOrId` names, and the folder its design history is kept in. */
function locate(model: MemoModel, outputDir: string, nameOrId: string): { recordId: string; itemId?: string; systemDir: string; dir: string; system?: string } {
    const record = model.elements.get(nameOrId) ?? [...model.elements.values()].find(e => e.shortName === nameOrId);
    if (!record) throw new Error(`no release record "${nameOrId}" in this model`);
    const itemId = model.relationships.find(r => r.type === 'releaseOf' && r.sourceId === record.id)?.targetId;
    const item = itemId ? model.elements.get(itemId) : undefined;
    const systemDir = join(outputDir, item?.shortName ?? 'no-system');
    return { recordId: record.id, itemId, systemDir, dir: join(systemDir, record.shortName ?? record.id), system: item?.name };
}

/** Builds the design history of one release and writes it, its `index.md` and its `dhf.json`. */
export async function writeReleaseDhf(options: Omit<ReleaseDhfOptions, 'recordId'> & { release: string }): Promise<ReleaseDhfManifest> {
    const { recordId, itemId, systemDir, dir, system } = locate(options.working.model, options.outputDir, options.release);
    const earlier = readReleaseDhf(options.working.model, options.outputDir, options.release);
    const result = await compileReleaseDhf({ ...options, recordId, outputDir: systemDir });
    // A document this build no longer has is an earlier build's; only files that build listed are removed.
    for (const old of earlier?.documents ?? []) {
        if (!result.documents.some(d => d.path === old.path)) rmSync(inside(systemDir, old.path), { force: true });
    }
    const manifest: ReleaseDhfManifest = {
        release: result.record, system, commit: result.commit, draft: result.draft, generated: new Date().toISOString(),
        documents: result.documents, failed: result.failed, notes: result.notes,
    };
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    writeFileSync(join(dir, 'index.md'), indexOf(manifest, result, historyOf(options.working, itemId, recordId)), 'utf8');
    return manifest;
}

/** The design history last written for a release, or undefined when none was. */
export function readReleaseDhf(model: MemoModel, outputDir: string, release: string): ReleaseDhfManifest | undefined {
    const file = join(locate(model, outputDir, release).dir, MANIFEST);
    return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as ReleaseDhfManifest : undefined;
}

/** The Markdown of one document of a release's design history, by the id its manifest lists. */
export function readReleaseDocument(model: MemoModel, outputDir: string, release: string, id: string): string {
    const document = readReleaseDhf(model, outputDir, release)?.documents.find(d => d.id === id);
    if (!document) throw new Error(`"${id}" is not a document of this release's design history`);
    return readFileSync(inside(locate(model, outputDir, release).systemDir, document.path), 'utf8');
}

/** `path` under `root`, refused when it leads out of it: a manifest is a file anyone can edit. */
function inside(root: string, path: string): string {
    const full = resolve(root, path);
    if (!full.startsWith(resolve(root) + sep)) throw new Error(`${path} is outside the design history`);
    return full;
}

function indexOf(manifest: ReleaseDhfManifest, result: ReleaseDhfResult, list: readonly DesignHistoryEntry[]): string {
    const link = (d: ReleaseDocument) => `[${d.title}](${d.path.slice(d.path.indexOf('/') + 1)})`;
    const cell = (text: string) => text.replace(/\|/g, '\\|') || '—';
    const row = (entry: DesignHistoryEntry) => {
        const built = manifest.documents.find(d => d.definition === entry.id);
        const revision = entry.revisions[0];
        const held = [built && `built by MEMO: ${link(built)}`, revision?.uri && `<${revision.uri}>`].filter(Boolean).join('; ');
        return `| ${[entry.number ?? '', entry.title, entry.revisions.map(r => r.revision).join(', '), revision?.status ?? ''].map(cell).join(' | ')} | ${held || (revision ? 'recorded, with no link' : '**missing**')} |`;
    };
    const unlisted = manifest.documents.filter(d => !list.some(entry => entry.id === d.definition));
    const lines = [
        `# Design history: ${manifest.system ?? 'no system'}, ${manifest.release}`, '',
        manifest.draft ? '- **Draft**, built from the working model: the release names no commit yet' : `- Model commit: \`${manifest.commit}\``,
        ...(result.excludedVariants.length > 0 ? [`- Variants not built: ${result.excludedVariants.join(', ')}`] : []),
        ...(manifest.draft ? manifest.notes.slice(1) : manifest.notes).map(note => `- ${note}`),
        ...(list.length > 0 ? ['', '## Documents', '', '| Number | Title | Revision | Status | Document |', '| --- | --- | --- | --- | --- |', ...list.map(row)] : []),
        ...(unlisted.length > 0 ? ['', list.length > 0 ? '## Also built' : '## Documents', '', ...unlisted.map(d => `- ${link(d)}`)] : []),
        ...(manifest.failed.length > 0 ? ['', '## Not written', '', ...manifest.failed.map(f => `- ${f.id}: ${f.reason}`)] : []),
    ];
    return `${lines.join('\n')}\n`;
}
