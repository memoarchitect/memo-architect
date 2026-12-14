// ─── The memo checkout's examples, for the project command tests ─────────────
//
// A test that needs a real model copies one of the examples the ontology
// checkout carries and compiles it with the suite's compiler. Both are
// optional: the tests that use them run only where a compiler is configured
// and the checkout sits beside this repository.
// ─────────────────────────────────────────────────────────────────────────────

import { cpSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { loadProjectModel, type MEMOConfig, type ProjectModel } from '@memoarchitect/tools';

/** The memo checkout's examples folder. */
export const EXAMPLES = resolve(__dirname, '../../../../../../memo/examples');

/** Whether the memo checkout's examples sit beside this repository. */
export const examplesPresent = existsSync(join(EXAMPLES, 'temperature-alarm'));

/** The flags that select OpenSysML at this binary (`MEMO_OPENSYSML_CLIENT` overrides the pinned client). */
export function openSysMLFlags(binary: string): string[] {
    return [
        '--toolchain.compiler=opensysml',
        `--toolchain.opensysml.binary=${binary}`,
        ...(process.env.MEMO_OPENSYSML_CLIENT ? [`--toolchain.opensysml.client=${process.env.MEMO_OPENSYSML_CLIENT}`] : []),
    ];
}

/** Whether a stage 1 compiler is configured for this run of the suite. */
export const compilerConfigured = process.env.MEMO_TOOLCHAIN_COMPILER === 'syside'
    ? Boolean(process.env.MEMO_SYSIDE_PYTHON)
    : Boolean(process.env.OPENSYSML_BINARY);

/**
 * Compile documents as part of a copy of one of the examples, so they see the
 * real ontology. `files` are written under the copy at the project-relative
 * paths given; `use` runs while the copy exists.
 */
export async function withExample<T>(
    files: Record<string, string>,
    use: (project: ProjectModel, root: string) => T | Promise<T>,
    example = 'temperature-alarm',
): Promise<T> {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'memo-example-')));
    try {
        cpSync(join(EXAMPLES, example), root, { recursive: true, filter: path => !path.includes('/.memo') });
        for (const [path, text] of Object.entries(files)) {
            mkdirSync(dirname(join(root, path)), { recursive: true });
            writeFileSync(join(root, path), text, 'utf8');
        }
        const config = { modelName: 'test', toolchain: { compiler: process.env.MEMO_TOOLCHAIN_COMPILER } } as MEMOConfig;
        const project = await loadProjectModel({ projectRoot: root, config, cache: false });
        return await use(project, root);
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
}
