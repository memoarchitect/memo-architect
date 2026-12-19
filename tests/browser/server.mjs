// Serve memo's infusion-system-ibd example from a disposable copy, so a test
// run never changes the example: `--example <name> --read-only` copies it.
import { RECOMMENDED_COMPILER } from '@memoarchitect/tools';
import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const compiler = process.env.MEMO_TEST_COMPILER ?? process.env.MEMO_TOOLCHAIN_COMPILER ?? RECOMMENDED_COMPILER;
const child = spawn(process.execPath, [resolve(repoRoot, 'lib/bin/memo-architect.js'),
    '--example', 'infusion-system-ibd', '--read-only',
    '--port', process.argv[2] ?? '32117', '--no-open', '--keep-alive'],
{ stdio: 'inherit', env: { ...process.env, MEMO_TOOLCHAIN_COMPILER: compiler } });
child.on('exit', code => process.exit(code ?? 1));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
