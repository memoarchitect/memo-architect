import {
    accessSync, constants, cpSync, existsSync, mkdtempSync,
    readdirSync, readFileSync, realpathSync, rmSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, relative, resolve, sep } from 'node:path';
import { architectDevCommand } from './dev.js';
import type { FeatureGrants } from '../feature-grants.js';

const require = createRequire(import.meta.url);

/** Locate the installed `@memoarchitect/ontology` package that bundles the examples. */
function resolveOntologyRoot(): string {
    return dirname(require.resolve('@memoarchitect/ontology/package.json'));
}

/** Return whether a resolved path is contained by the bundled examples directory. */
function isBundledExample(examplesRoot: string, candidate: string): boolean {
    const pathFromExamples = relative(examplesRoot, candidate);
    return pathFromExamples !== '' &&
        pathFromExamples !== '..' &&
        !pathFromExamples.startsWith(`..${sep}`) &&
        !pathFromExamples.startsWith('/') &&
        !pathFromExamples.startsWith('\\');
}

/**
 * End-to-end examples that moved out of `@memoarchitect/ontology` into
 * repositories of their own. Older ontology releases still bundle some of them,
 * so the bundled copy is tried first; otherwise a local checkout is used.
 */
const EXTERNAL_EXAMPLES: Record<string, string> = {
    gpca: 'memo-gpca-example',
    'gpca-pump': 'memo-gpca-example',
    'surgical-robotics': 'memo-surgical-robotics-example/surgical-robotic-system',
    'surgical-robotic-system': 'memo-surgical-robotics-example/surgical-robotic-system',
    'robot-cell-family': 'memo-surgical-robotics-example/robot-cell-family',
};

/**
 * Find a local checkout of an external example repository: under
 * MEMO_EXAMPLES_ROOT, beside the ontology checkout (the memo-meta layout), or
 * in or beside the current directory.
 */
export function resolveExternalExample(ontologyRoot: string, name: string): string | undefined {
    if (!Object.hasOwn(EXTERNAL_EXAMPLES, name)) return undefined;
    const [repo, folder = ''] = EXTERNAL_EXAMPLES[name].split('/');
    const roots = [
        process.env.MEMO_EXAMPLES_ROOT,
        dirname(realpathSync(ontologyRoot)),
        process.cwd(),
        dirname(process.cwd()),
    ].filter((root): root is string => Boolean(root));
    const candidates = [
        ...(process.cwd().split(sep).pop() === repo ? [resolve(process.cwd(), folder)] : []),
        ...roots.map(root => resolve(root, repo, folder)),
    ];
    return candidates.find(dir => existsSync(resolve(dir, 'memo.package.yaml')));
}

/**
 * Resolve an example by name. Accepts a manifest example key
 * (`gpca`, `standard-sysml-diagrams`) or a direct examples/<dir> name
 * (`gpca-pump`). Returns the source directory to copy from.
 */
function resolveExampleDir(ontologyRoot: string, name: string): string {
    const examplesRoot = resolve(ontologyRoot, 'examples');
    const manifestPath = resolve(ontologyRoot, 'memo.manifest.yaml');
    if (existsSync(manifestPath)) {
        const manifest = readFileSync(manifestPath, 'utf-8');
        const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        // Match `  <name>: ./examples/<dir>` under the `examples:` mapping.
        const match = manifest.match(new RegExp(`^\\s+${escaped}:\\s*(\\S+)`, 'm'));
        if (match) {
            const mapped = resolve(ontologyRoot, match[1]);
            if (isBundledExample(examplesRoot, mapped) && existsSync(mapped)) return mapped;
        }
    }
    if (!/^[A-Za-z0-9._-]+$/.test(name)) {
        throw new Error(`Example '${name}' is not a valid bundled example name.`);
    }
    const direct = resolve(examplesRoot, name);
    if (existsSync(direct)) return direct;
    const external = resolveExternalExample(ontologyRoot, name);
    if (external) return external;
    if (Object.hasOwn(EXTERNAL_EXAMPLES, name)) {
        const [repo] = EXTERNAL_EXAMPLES[name].split('/');
        throw new Error(
            `Example '${name}' lives in its own repository. Clone ` +
            `https://github.com/memoarchitect/${repo} beside this directory, or set ` +
            `MEMO_EXAMPLES_ROOT to the folder that holds it, then run this again.`,
        );
    }
    throw new Error(
        `Example '${name}' not found. Expected a manifest example key or an examples/<dir> ` +
        `under @memoarchitect/ontology (looked in ${ontologyRoot}).`,
    );
}

function listManifestKeys(ontologyRoot: string, section: 'examples'): string[] {
    const manifestPath = resolve(ontologyRoot, 'memo.manifest.yaml');
    if (!existsSync(manifestPath)) return [];
    const lines = readFileSync(manifestPath, 'utf-8').split(/\r?\n/);
    const keys: string[] = [];
    let inSection = false;
    for (const line of lines) {
        if (line === `${section}:`) { inSection = true; continue; }
        if (!inSection) continue;
        if (/^\S/.test(line)) break; // dedent ends the mapping
        const m = line.match(/^\s+([A-Za-z0-9._-]+):/);
        if (m) keys.push(m[1]);
    }
    return keys;
}

/** An example `memo-architect --example <id>` opens, as the launcher and `--list` show it. */
export interface ArchitectExample {
    id: string;
    title: string;
    summary: string;
    /** `memo` for one MEMO ships in its examples/ folder; `external` for one in its own repository. */
    source: 'memo' | 'external';
}

/** The README's heading and first paragraph, as plain text. */
function readExampleSummary(dir: string, id: string): { title: string; summary: string } {
    const readme = resolve(dir, 'README.md');
    if (!existsSync(readme)) return { title: id, summary: '' };
    const lines = readFileSync(readme, 'utf-8').split(/\r?\n/);
    const heading = lines.findIndex(line => line.startsWith('# '));
    const title = heading >= 0 ? lines[heading].slice(2).trim() : id;
    const paragraph: string[] = [];
    for (const line of lines.slice(heading + 1)) {
        if (!line.trim()) { if (paragraph.length) break; continue; }
        if (/^(#|```|[-*] |\|)/.test(line)) { if (paragraph.length) break; continue; }
        paragraph.push(line.trim());
    }
    const plain = paragraph.join(' ')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/[*_`]/g, '');
    return { title, summary: plain.length > 220 ? `${plain.slice(0, 217).trimEnd()}…` : plain };
}

/**
 * Every example `--example` opens, once each: MEMO's own (a manifest key where
 * the manifest names the folder, else the folder name), then any external
 * example checked out beside it.
 */
export function listExamples(): ArchitectExample[] {
    const root = resolveOntologyRoot();
    const examplesRoot = resolve(root, 'examples');
    const seen = new Set<string>();
    const entries: ArchitectExample[] = [];
    const add = (id: string, dir: string, source: ArchitectExample['source']) => {
        const key = realpathSync(dir);
        if (seen.has(key)) return;
        seen.add(key);
        entries.push({ id, ...readExampleSummary(dir, id), source });
    };
    for (const id of listManifestKeys(root, 'examples')) {
        try { add(id, resolveExampleDir(root, id), 'memo'); } catch { /* a stale manifest key opens nothing */ }
    }
    if (existsSync(examplesRoot)) {
        for (const entry of readdirSync(examplesRoot, { withFileTypes: true })) {
            const dir = resolve(examplesRoot, entry.name);
            if (entry.isDirectory() && existsSync(resolve(dir, 'memo.package.yaml'))) add(entry.name, dir, 'memo');
        }
    }
    for (const id of Object.keys(EXTERNAL_EXAMPLES)) {
        const dir = resolveExternalExample(root, id);
        if (dir) add(id, dir, 'external');
    }
    return entries;
}

/** IDs accepted by `memo-architect --example`. */
export function listArchitectExamples(): string[] {
    return listExamples().map(example => example.id);
}

/**
 * Whether an example lives in an installed package rather than a working
 * checkout. Installed content is somebody else's artifact — editing it would
 * mutate a dependency — so those examples are served from a disposable copy.
 * A sibling checkout is the user's own source and is served in place.
 *
 * Node resolves symlinked dependencies to their real path, so a workspace link
 * such as node_modules/@memoarchitect/ontology -> ../../memo already reports
 * the checkout, not the link.
 */
function isInstalledPackage(exampleDir: string): boolean {
    const real = existsSync(exampleDir) ? realpathSync(exampleDir) : resolve(exampleDir);
    return real.split(sep).includes('node_modules');
}

/** Whether the process can actually write to a directory. */
function isWritable(dir: string): boolean {
    try {
        accessSync(dir, constants.W_OK);
        return true;
    } catch {
        return false;
    }
}

/**
 * Open a bundled example.
 *
 * A checkout you own is served in place, so edits are real and can be
 * committed. An example inside an installed package is copied to a disposable
 * directory first and the copy is discarded on exit, so a dependency is never
 * modified.
 */
export async function architectExampleCommand(options: {
    name: string;
    port?: number;
    open?: boolean;
    /** Force the disposable copy even for a local checkout. */
    readOnly?: boolean;
    featureGrants?: FeatureGrants;
    keepAlive?: boolean;
}): Promise<void> {
    const ontologyRoot = resolveOntologyRoot();

    let exampleDir: string;
    try {
        exampleDir = resolveExampleDir(ontologyRoot, options.name);
    } catch (error) {
        const keys = listManifestKeys(ontologyRoot, 'examples');
        const hint = keys.length ? `\nAvailable examples: ${keys.join(', ')}` : '';
        throw new Error(`${(error as Error).message}${hint}`);
    }

    const editInPlace = !options.readOnly
        && !isInstalledPackage(exampleDir)
        && isWritable(exampleDir);

    if (editInPlace) {
        const target = realpathSync(exampleDir);
        console.log(`Opening example '${options.name}' from ${target}`);
        console.log('Edits are saved to that directory.');
        process.chdir(target);
        await architectDevCommand({
            port: options.port, open: options.open, featureGrants: options.featureGrants,
            keepAlive: options.keepAlive,
        });
        return;
    }

    const slug = options.name.replace(/[^A-Za-z0-9]+/g, '-');
    const tempRoot = mkdtempSync(resolve(tmpdir(), `memo-example-${slug}-`));
    cpSync(exampleDir, tempRoot, { recursive: true });

    const cleanup = () => {
        try { rmSync(tempRoot, { recursive: true, force: true }); } catch { /* best effort */ }
    };
    process.on('exit', cleanup);
    for (const signal of ['SIGINT', 'SIGTERM'] as const) {
        process.on(signal, () => { cleanup(); process.exit(0); });
    }

    const why = options.readOnly ? '--read-only' : 'installed package';
    console.log(`Opening example '${options.name}' read-only (${why}: disposable copy; edits are discarded on exit).`);
    process.chdir(tempRoot);
    await architectDevCommand({
        port: options.port, open: options.open, featureGrants: options.featureGrants,
        keepAlive: options.keepAlive,
    });
}
