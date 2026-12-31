import { RECOMMENDED_COMPILER } from '@memoarchitect/tools';
import { availableParallelism, totalmem } from 'node:os';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { dhfTemplates } from './dhf-templates.plugin';

// Tests that hold the router to a wall-clock budget. They run after the rest of the
// suite, on an otherwise idle machine, because another file's load slows them past it.
const TIMED = ['src/views/__tests__/connector-routing.test.ts'];

export default defineConfig({
    plugins: [dhfTemplates()],
    resolve: {
        alias: {
            '@': fileURLToPath(new URL('./src', import.meta.url)),
            '@engine': fileURLToPath(new URL('../../src/engine', import.meta.url)),
        },
    },
    test: {
        // Each worker is given 2 GB: more workers than memory holds make tests time out.
        // `--maxWorkers` or VITEST_MAX_WORKERS chooses another number.
        maxWorkers: Math.max(1, Math.min(availableParallelism() - 1, Math.floor(totalmem() / 2 ** 30 / 2))),
        exclude: ['dist/**', 'node_modules/**'],
        env: {
            MEMO_TOOLCHAIN_COMPILER: process.env.MEMO_TEST_COMPILER ?? process.env.MEMO_TOOLCHAIN_COMPILER ?? RECOMMENDED_COMPILER,
        },
        projects: [
            {
                extends: true,
                test: {
                    name: 'web',
                    include: ['src/**/*.{test,spec}.{ts,tsx}'],
                    exclude: ['dist/**', 'node_modules/**', ...TIMED],
                    sequence: { groupOrder: 0 },
                },
            },
            {
                extends: true,
                test: {
                    name: 'timed',
                    include: TIMED,
                    sequence: { groupOrder: 1 },
                },
            },
        ],
    },
});
