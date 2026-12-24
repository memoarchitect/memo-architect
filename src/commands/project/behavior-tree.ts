// ─── memo-architect export behavior-tree ─────────────────────────────────────
//
// Exports a MEMO behavior tree (and any subtrees it references) as BehaviorTree.CPP 4.11 XML (`BTCPP_format="4"`).
// Never overwrites an existing output file.
// ─────────────────────────────────────────────────────────────────────────────

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import {
    behaviorTrees, behaviorTreeFileName, behaviorTreeXml, BTCPP_SCHEMA, defaultRegistry, documentModelView,
    findProjectRoot, loadProjectModel, loadProjectSettings, withToolchainOverrides, type MemoModelDTO,
} from '../../engine/index.js';

export interface BehaviorTreeExportOptions {
    dir?: string;
    tree?: string;
    output?: string;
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
