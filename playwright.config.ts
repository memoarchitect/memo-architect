import { defineConfig } from '@playwright/test';

// Browser tests drive the built Architect (`pnpm build` first) on memo's infusion-system-ibd
// example. Each test starts its own server on a fresh copy (tests/browser/fixtures.ts).
// PLAYWRIGHT_CHROMIUM names a Chromium to use instead of Playwright's own download,
// for machines that ship one.

export default defineConfig({
    testDir: 'tests/browser',
    workers: 1,
    timeout: 120_000,
    use: {
        viewport: { width: 1600, height: 1000 },
        trace: 'retain-on-failure',
        launchOptions: process.env.PLAYWRIGHT_CHROMIUM ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM } : {},
    },
});
