// ─── memo-architect export behavior-tree ─────────────────────────────────────
//
// Exports a MEMO behavior tree (and any subtrees it references) as BehaviorTree.CPP 4.11 XML (`BTCPP_format="4"`).
// Never overwrites an existing output file.
// ─────────────────────────────────────────────────────────────────────────────

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, relative, resolve } from 'node:path';
import {
    behaviorTrees, behaviorTreeFileName, behaviorTreeSysml, behaviorTreeXml, BTCPP_SCHEMA, defaultRegistry,
    documentModelView, findProjectRoot, loadProjectModel, loadProjectSettings, ownProjectFiles, withToolchainOverrides,
    type MemoModelDTO,
} from '../../engine/index.js';

export interface BehaviorTreeExportOptions {
    dir?: string;
    tree?: string;
    output?: string;
}

export interface BehaviorTreeImportOptions {
    dir?: string;
    output?: string;
    package?: string;
    dryRun?: boolean;
}

async function load(options: { dir?: string } & Record<string, unknown>) {
    const projectRoot = findProjectRoot(resolve(options.dir ?? process.cwd()));
    if (!projectRoot) throw new Error('No MEMO project found. A project is located by the `entrypoint` in its `memo.package.yaml`.');
    const config = withToolchainOverrides(loadProjectSettings(projectRoot), options, defaultRegistry);
    const { model, registries } = await loadProjectModel({ projectRoot, config });
    return { projectRoot, config, dto: documentModelView(model, registries) };
}

function resolveTree(dto: MemoModelDTO, asked: string | undefined): string {
    const { trees } = behaviorTrees(dto);
    const listed = (ids: readonly string[]) => ids.map(id => `  ${id}`).join('\n');
    if (asked) {
        const found = dto.elements[asked] && trees.some(t => t.id === asked)
            ? [asked]
            : trees
                .filter(t => t.attributes.treeId === asked || t.shortName === asked || t.name === asked || t.shortId === asked)
                .map(t => t.id);
        if (!found.length) throw new Error(`No behavior tree named "${asked}".`);
        if (found.length > 1) throw new Error(`"${asked}" names more than one behavior tree. Give one of these with --tree:\n${listed(found)}`);
        return found[0];
    }
    if (!trees.length) throw new Error('The model has no behavior trees to export.');
    if (trees.length > 1) throw new Error(`Say which behavior tree to export with --tree:\n${listed(trees.map(t => t.id))}`);
    return trees[0].id;
}

function target(path: string): string {
    const file = resolve(process.cwd(), path);
    if (existsSync(file)) throw new Error(`${path} is already there. Name another file with --output.`);
    return file;
}

export async function exportBehaviorTreeCommand(options: BehaviorTreeExportOptions = {}): Promise<void> {
    const { dto } = await load(options as Record<string, unknown>);
    const treeId = resolveTree(dto, options.tree);
    const exported = behaviorTreeXml(dto, treeId);
    const file = target(options.output ?? behaviorTreeFileName(exported.mainTreeId));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, exported.xml, { flag: 'wx' });
    console.log(`Exported ${exported.mainTreeId} (${exported.trees.length} ${exported.trees.length === 1 ? 'tree' : 'trees'}, ${exported.nodes} nodes) to ${relative(process.cwd(), file)} (${BTCPP_SCHEMA}).`);
    if (exported.notes.length) {
        console.log(`\nNotes:\n${exported.notes.map(note => `  ${note}`).join('\n')}`);
    }
}

export async function importBehaviorTreeCommand(path: string, options: BehaviorTreeImportOptions = {}): Promise<void> {
    const sourcePath = resolve(process.cwd(), path);
    if (!existsSync(sourcePath)) throw new Error(`Cannot read ${path}.`);
    const xml = readFileSync(sourcePath, 'utf8');
    const slug = basename(path, extname(path)).replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').toLowerCase() || 'import';
    const packageName = options.package ?? `bt_${slug}`;
    const imported = behaviorTreeSysml(xml, {
        packageName,
        comments: [`Imported from ${basename(path)} (${BTCPP_SCHEMA}). Check it before you use it.`],
    });

    if (options.dryRun) {
        console.log(imported.sysml);
        if (imported.notes.length) console.log(`\nNotes:\n${imported.notes.map(note => `  ${note}`).join('\n')}`);
        return;
    }

    const projectRoot = findProjectRoot(resolve(options.dir ?? process.cwd()));
    if (!projectRoot) throw new Error('No MEMO project found. A project is located by the `entrypoint` in its `memo.package.yaml`.');
    const config = withToolchainOverrides(loadProjectSettings(projectRoot), options as Record<string, unknown>, defaultRegistry);
    const file = target(options.output ?? `${packageName}.sysml`);

    // Compiled with the project first, from memory: a file that does not compile is not written.
    try {
        await loadProjectModel({ projectRoot, config, files: [...ownProjectFiles(projectRoot), file], sources: new Map([[file, imported.sysml]]), cache: false });
    } catch (error) {
        throw new Error(`Nothing was written: the imported behavior tree does not compile with this project. Use --dry-run to read it.\n${error instanceof Error ? error.message : error}`);
    }

    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, imported.sysml, { flag: 'wx' });
    console.log(`Imported ${imported.trees.join(', ')} (${imported.trees.length} ${imported.trees.length === 1 ? 'tree' : 'trees'}, ${imported.nodes} nodes) into ${relative(process.cwd(), file)}. It compiles with this project. Your own files are unchanged.`);
    if (imported.notes.length) {
        console.log(`\nNotes:\n${imported.notes.map(note => `  ${note}`).join('\n')}`);
    }
}
