// ─── memo-architect export ─────────────────────────────────────────────────────────────
//
// Export model data in various formats:
//   - json  → full MemoModelDTO as JSON
//   - png   → diagram screenshots (future)
// ─────────────────────────────────────────────────────────────────────────────

import { resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import chalk from 'chalk';
import {
    findProjectRoot, loadModelForExport, modelExportDocument, modelToDTO,
    type ArchLayerDTO, type ModelForExport,
} from '../../engine/index.js';

/** The project the working directory is in, loaded for export; a project that does not load exports nothing. */
async function resolveForExport(cwd: string, options: Record<string, unknown> = {}): Promise<ModelForExport> {
    const projectRoot = findProjectRoot(cwd);
    if (!projectRoot) {
        console.error(chalk.red(
            '❌ No MEMO project found. A project is located by the `entrypoint` in its `memo.package.yaml` — run `memo-architect init` to scaffold one.'));
        process.exit(1);
    }
    try {
        return await loadModelForExport(projectRoot, options);
    } catch (error) {
        console.error(chalk.red(`❌ ${error instanceof Error ? error.message : error}\nNothing exported.`));
        process.exit(1);
    }
}

// ─── memo-architect export json ────────────────────────────────────────────────────────

export async function exportJsonCommand(options: {
    output?: string;
    pretty?: boolean;
} & Record<string, unknown>): Promise<void> {
    const cwd = process.cwd();

    console.log(chalk.bold('\n📤 MEMO Export → JSON\n'));

    const loaded = await resolveForExport(cwd, options);
    const output = modelExportDocument(loaded);

    const outputPath = resolve(cwd, options.output || 'memo-model.json');
    const indent = options.pretty !== false ? 2 : undefined;
    writeFileSync(outputPath, JSON.stringify(output, null, indent));

    console.log(chalk.cyan(
        `  ${loaded.model.elements.size} elements, ${loaded.model.relationships.length} relationships`
    ));
    console.log(chalk.green(`\n✅ Exported to ${outputPath}\n`));
}

// ─── memo-architect export dot ─────────────────────────────────────────────────────────

export async function exportDotCommand(options: {
    output?: string;
    viewpoint?: string;
}): Promise<void> {
    const cwd = process.cwd();

    console.log(chalk.bold('\n📤 MEMO Export → Graphviz DOT\n'));

    const { model, viewpoints, architectureLayers } = await resolveForExport(cwd);
    const dto = modelToDTO(model, { viewpoints, architectureLayers });

    // Filter by viewpoint if specified
    let elements = Object.values(dto.elements);
    let relationships = dto.relationships;

    if (options.viewpoint && viewpoints) {
        const vp = viewpoints.find(v => v.id === options.viewpoint);
        if (vp) {
            const kinds = new Set(vp.visibleKinds);
            const layers = new Set(vp.visibleLayers);
            elements = elements.filter(el => kinds.has(el.kind) || layers.has(el.layer));
            const visibleIds = new Set(elements.map(e => e.id));
            relationships = relationships.filter(
                r => visibleIds.has(r.sourceId) && visibleIds.has(r.targetId)
            );
        }
    }

    // Layer colours for DOT. They come from the ontology's LayerRendering
    // usages when the export carries them; otherwise every node is neutral.
    const layerColors: Record<string, string> = {};
    for (const cl of (architectureLayers ?? []) as ArchLayerDTO[]) {
        layerColors[cl.id] = cl.color;
    }

    // Generate DOT
    const lines: string[] = [
        'digraph MEMO {',
        '    rankdir=LR;',
        '    node [shape=box, style="rounded,filled", fontname="Helvetica", fontsize=10];',
        '    edge [fontname="Helvetica", fontsize=8];',
        '',
    ];

    for (const el of elements) {
        const color = layerColors[el.layer] || '#666666';
        const escapedName = el.name.replace(/"/g, '\\"');
        lines.push(`    "${el.id}" [label="${escapedName}\\n(${el.kind})", fillcolor="${color}22", color="${color}"];`);
    }

    lines.push('');

    for (const rel of relationships) {
        lines.push(`    "${rel.sourceId}" -> "${rel.targetId}" [label="${rel.type}"];`);
    }

    lines.push('}');

    const dot = lines.join('\n');
    const outputPath = resolve(cwd, options.output || 'memo-model.dot');
    writeFileSync(outputPath, dot);

    console.log(chalk.cyan(
        `  ${elements.length} elements, ${relationships.length} relationships`
    ));
    console.log(chalk.green(`\n✅ Exported to ${outputPath}`));
    console.log(chalk.gray(`   Render with: dot -Tpng ${outputPath} -o diagram.png\n`));
}
