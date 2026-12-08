#!/usr/bin/env node
// Mark every `bin` entry of package.json executable. tsc writes no mode bits, so after
// `pnpm clean` a fresh build leaves the CLI at 0644: npm sets the bit when it installs a
// package, but a project that links this checkout runs the built file as it is, and
// `npx memo-architect` then fails with "Permission denied".
import { chmodSync, existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { bin = {} } = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
const entries = typeof bin === 'string' ? [bin] : Object.values(bin);

for (const entry of entries) {
    const path = resolve(root, entry);
    if (!existsSync(path)) {
        console.error(`make-bin-executable: ${entry} was not built`);
        process.exit(1);
    }
    chmodSync(path, statSync(path).mode | 0o111);
}
