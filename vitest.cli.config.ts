import { mkdtempSync } from 'node:fs';
import { availableParallelism, tmpdir, totalmem } from 'node:os';
import { join } from 'node:path';
import { RECOMMENDED_COMPILER } from '@memoarchitect/tools';
import { defineConfig } from 'vitest/config';

// The web app has its own config rooted at packages/web. This one covers the
// CLI in src/ — the commands, and the feature grants they inject.
const compiler = process.env.MEMO_TEST_COMPILER ?? process.env.MEMO_TOOLCHAIN_COMPILER ?? RECOMMENDED_COMPILER;

export default defineConfig({
    test: {
        // Each worker is given 3 GB for a test and the compiler it starts: more workers than memory holds make tests time out.
        // `--maxWorkers` or VITEST_MAX_WORKERS chooses another number.
        maxWorkers: Math.max(1, Math.min(availableParallelism() - 1, Math.floor(totalmem() / 2 ** 30 / 3))),
        globalSetup: ['./vitest.cli.global-setup.ts'],
        include: ['src/**/*.{test,spec}.ts'],
        exclude: [
            'dist/**', 'lib/**', 'node_modules/**',
            // Shared tests can use OpenSysML, but its dedicated suites stay disabled.
            '**/opensysml-*.test.ts',
        ],
        // A project command test compiles its model with the selected compiler.
        testTimeout: 60_000,
        hookTimeout: 60_000,
        // The examples and templates name no compiler; the suite says which one it runs
        // under, as a user's own settings would, and the commands it spawns inherit it.
        // It never reads or writes the developer's own settings file: it gets a folder of
        // its own. A pinned build does not reach the npm registry.
        env: {
            MEMO_TEST_COMPILER: compiler,
            MEMO_TOOLCHAIN_COMPILER: compiler,
            MEMO_CONFIG_DIR: mkdtempSync(join(tmpdir(), 'memo-test-config-')),
            MEMO_PINNED_INSTALL: 'off',
        },
    },
});
