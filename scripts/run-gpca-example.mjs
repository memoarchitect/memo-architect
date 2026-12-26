import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const require = createRequire(import.meta.url);
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ontologyRoot = dirname(require.resolve('@memoarchitect/ontology/package.json'));

// GPCA moved out of @memoarchitect/ontology into memoarchitect/memo-gpca-example.
// Use a local checkout of that repository (MEMO_EXAMPLES_ROOT, or beside this
// checkout beside this repo); ontology releases up to 0.26.2 still bundle it.
const candidates = [
    process.env.MEMO_EXAMPLES_ROOT && resolve(process.env.MEMO_EXAMPLES_ROOT, 'memo-gpca-example'),
    resolve(repoRoot, '..', 'memo-gpca-example'),
    resolve(ontologyRoot, 'examples/gpca-pump'),
].filter(Boolean);
const source = candidates.find(dir => existsSync(resolve(dir, 'model/methodology/project.sysml')));
if (!source) {
    console.error('GPCA example not found. Clone https://github.com/memoarchitect/memo-gpca-example');
    console.error(`beside this checkout (${resolve(repoRoot, '..')}) or set MEMO_EXAMPLES_ROOT to its parent folder.`);
    process.exit(1);
}

const exampleRoot = mkdtempSync(resolve(tmpdir(), 'memo-gpca-'));
cpSync(source, exampleRoot, { recursive: true, filter: path => !path.includes('/.memo') && !path.includes('/.git') });
// The sample runs from a disposable directory so it cannot modify the source.
// Give that copy an explicit identity; otherwise config loading falls back to
// mkdtemp's random directory suffix and leaks it into the UI title. The
// standalone repository carries its methodology beside the model.
const include = existsSync(resolve(source, 'methodology')) && !source.includes('node_modules') ? '[model, methodology]' : '[model]';
writeFileSync(resolve(exampleRoot, 'memo.package.yaml'), [
    'name: GPCA Sample',
    'version: 1.0.0',
    'entrypoint: model/methodology/project.sysml',
    `include: ${include}`,
    'toolchain:',
    '  validator: syside',
].join('\n') + '\n');
console.log(`Opening the GPCA example from ${source}`);
const architectCli = resolve(repoRoot, 'lib/bin/memo-architect.js');

const child = spawn(process.execPath, [architectCli, 'dev', '--port', '3000'], {
    cwd: exampleRoot,
    stdio: 'inherit',
});

child.on('exit', code => {
    rmSync(exampleRoot, { recursive: true, force: true });
    process.exit(code ?? 1);
});
