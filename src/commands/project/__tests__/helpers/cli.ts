// ─── The two built command lines, for tests that run them ────────────────────
//
// `memo-architect` from this package's build (lib/), and `memo` from the MEMO
// Tools package it depends on. Build both first: `pnpm build` in memo-tools,
// `pnpm run build:cli` here.
// ─────────────────────────────────────────────────────────────────────────────

import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';

/** This package's root. */
export const ARCHITECT_ROOT = resolve(__dirname, '../../../../..');

/** The built `memo-architect` program. */
export const ARCHITECT_BIN = join(ARCHITECT_ROOT, 'lib/bin/memo-architect.js');

/** The MEMO Tools package this one depends on: a workspace in which the ontology package resolves. */
export const TOOLS_ROOT = dirname(createRequire(join(ARCHITECT_ROOT, 'package.json')).resolve('@memoarchitect/tools/package.json'));

/** The built `memo` program of that MEMO Tools (read from its package.json `bin.memo`). */
const toolsPkg = JSON.parse(readFileSync(join(TOOLS_ROOT, 'package.json'), 'utf8')) as { bin?: { memo?: string } };
export const MEMO_BIN = join(TOOLS_ROOT, toolsPkg.bin?.memo ?? 'lib/bin/memo.js');

/** Both programs are built. */
export const clisBuilt = existsSync(ARCHITECT_BIN) && existsSync(MEMO_BIN);
