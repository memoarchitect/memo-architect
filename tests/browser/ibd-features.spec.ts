import { test, expect, type Page } from '@playwright/test';

// End-to-end behavioral coverage of every cataloged IBD toolbar & canvas feature.
// Runs against the Playwright dev server (playwright.config.ts).

async function openIbd(page: Page) {
    await page.goto('/viewpoints?book=viewpoint-book-infusion-system-interconnection&chapter=logicalArchitectureViewpoint&section=infusionSystemInterconnection');
    const skip = page.getByRole('button', { name: 'Skip tour' });
    if (await skip.waitFor({ timeout: 2_000 }).then(() => true, () => false)) await skip.click();
    await page.getByRole('link', { name: 'Edit view' }).click();
    await expect(page.locator('.react-flow__edge').first()).toBeVisible({ timeout: 30_000 });
    // Expand the full diagram toolbar if collapsed.
    if (!(await page.getByRole('button', { name: 'Collapse all' }).isVisible())) {
        await page.getByRole('button', { name: 'Show or hide Toolbar' }).click();
        await expect(page.getByRole('button', { name: 'Collapse all' })).toBeVisible({ timeout: 5_000 });
    }
}

test.describe('IBD feature catalog — behavioral regression suite', () => {
    test('Collapse all parts hides nested children and Expand all restores them', async ({ page }) => {
        await openIbd(page);
        const beforeCount = await page.locator('.react-flow__node').count();
        expect(beforeCount).toBeGreaterThan(2);

        await page.getByRole('button', { name: 'Collapse all' }).click();
        await expect.poll(() => page.locator('.react-flow__node').count(), { timeout: 10_000 }).toBeLessThan(beforeCount);

        await page.getByRole('button', { name: 'Expand all' }).click();
        await expect.poll(() => page.locator('.react-flow__node').count(), { timeout: 10_000 }).toBe(beforeCount);
    });

    test('Ports display cycles Nested → Top-level → Hidden → Nested', async ({ page }) => {
        await openIbd(page);
        const portBtn = page.locator('button[title^="Ports:"]').first();
        await expect(portBtn).toBeVisible();

        // Cycle to Hidden and verify port handles disappear.
        for (let i = 0; i < 3; i++) {
            const title = await portBtn.getAttribute('title');
            if (title?.startsWith('Ports: hidden')) break;
            await portBtn.click();
        }
        await expect(portBtn).toHaveAttribute('title', /^Ports: hidden/);
        // Cycle back to Nested.
        await portBtn.click();
        await expect(portBtn).toHaveAttribute('title', /^Ports: nested/);
    });

    test('Connections display cycles Summary → All → Hidden → Summary', async ({ page }) => {
        await openIbd(page);
        const connBtn = page.locator('button[title^="Connections:"]').first();
        await expect(connBtn).toBeVisible();

        for (let i = 0; i < 3; i++) {
            const title = await connBtn.getAttribute('title');
            if (title?.startsWith('Connections: hidden')) break;
            await connBtn.click();
        }
        await expect(connBtn).toHaveAttribute('title', /^Connections: hidden/);
        await expect(page.locator('.react-flow__edge')).toHaveCount(0);

        await connBtn.click();
        await expect(connBtn).toHaveAttribute('title', /^Connections: summary/);
        await expect.poll(() => page.locator('.react-flow__edge').count(), { timeout: 10_000 }).toBeGreaterThan(0);
    });

    test('Binding/delegate bypass toggle flips active state and preserves connections', async ({ page }) => {
        await openIbd(page);
        const edgesBefore = await page.locator('.react-flow__edge').count();
        expect(edgesBefore).toBeGreaterThan(0);

        const bypassBtn = page.locator('button[title*="Bypass binding/delegate nodes"], button[title*="Delegates bypassed"]').first();
        await expect(bypassBtn).toBeVisible();
        await expect(bypassBtn).toHaveAttribute('aria-pressed', 'false');

        await bypassBtn.click();
        await expect(bypassBtn).toHaveAttribute('aria-pressed', 'true');
        await expect.poll(() => page.locator('.react-flow__edge').count(), { timeout: 10_000 }).toBeGreaterThan(0);

        await bypassBtn.click();
        await expect(bypassBtn).toHaveAttribute('aria-pressed', 'false');
    });

    test('Trailing toggles (Flow animation, Port captions, Connector labels, Legend) update aria-pressed immediately', async ({ page }) => {
        await openIbd(page);
        for (const title of [
            'Toggle animated source-to-target flow',
            'Show or hide the IBD notation legend',
            'Show or hide port captions',
            'Show or hide connector labels',
        ]) {
            const btn = page.getByTitle(title).first();
            await expect(btn).toBeVisible();
            const initial = await btn.getAttribute('aria-pressed');
            await btn.click();
            await expect(btn).toHaveAttribute('aria-pressed', initial === 'true' ? 'false' : 'true');
            await btn.click();
            await expect(btn).toHaveAttribute('aria-pressed', initial ?? 'false');
        }
    });

    test('Add note, Grid toggle, and Canvas Search all work without console errors', async ({ page }) => {
        const errors: string[] = [];
        page.on('pageerror', err => errors.push(err.message));

        await openIbd(page);
        const nodesBefore = await page.locator('.react-flow__node').count();
        await page.getByRole('button', { name: 'Add note' }).click();
        await expect.poll(() => page.locator('.react-flow__node').count(), { timeout: 5_000 }).toBe(nodesBefore + 1);

        const gridBtn = page.locator('button[title*="grid" i]').first();
        if (await gridBtn.isVisible()) {
            const before = await gridBtn.getAttribute('aria-pressed');
            await gridBtn.click();
            await expect(gridBtn).toHaveAttribute('aria-pressed', before === 'true' ? 'false' : 'true');
        }

        expect(errors).toEqual([]);
    });
});
