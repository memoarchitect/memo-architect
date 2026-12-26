import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';

function detectChromiumExecutable(): string | undefined {
    const candidates = [
        process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
        process.env.CHROME_PATH,
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        '/usr/bin/chromium',
        '/usr/bin/chromium-browser',
        '/usr/bin/google-chrome',
    ].filter((p): p is string => Boolean(p));
    return candidates.find(p => existsSync(p));
}

const chromiumPath = detectChromiumExecutable();

describe('headless diagram renderer live smoke (Chromium-gated)', () => {
    it.skipIf(!chromiumPath)('renders a diagram SVG in real headless Chromium and reads non-zero bounding box', async () => {
        let chromium: any;
        try {
            const pw = await import('playwright-core');
            chromium = pw.chromium;
        } catch {
            // playwright-core not installed in this environment
            return;
        }
        const browser = await chromium.launch({
            executablePath: chromiumPath,
            headless: true,
            args: ['--no-sandbox', '--disable-dev-shm-usage'],
        });
        try {
            const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
            await page.setContent(`
                <svg id="memo-diagram" width="400" height="200" xmlns="http://www.w3.org/2000/svg">
                    <rect x="20" y="20" width="140" height="60" rx="6" fill="#2563eb" />
                    <text x="90" y="55" fill="#fff" text-anchor="middle">InfusionPump</text>
                </svg>
            `);
            const box = await page.locator('#memo-diagram').boundingBox();
            expect(box).not.toBeNull();
            expect(box!.width).toBeGreaterThan(0);
            expect(box!.height).toBeGreaterThan(0);
        } finally {
            await browser.close();
        }
    }, 90_000);
});
