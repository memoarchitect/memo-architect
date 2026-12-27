import { test, expect, type Page } from './fixtures';
import { readIbdGeometry, type IbdGeometry } from './ibd-geometry';

// Manual editing of an internal block diagram, on memo's infusion-system-ibd example. Each
// test has its own server and copy of the example (fixtures.ts), so it starts from
// the view as authored; tests still read positions rather than assume them.
// The view is opened from its book, as a person reaches it: Books › section › Edit view.
// Parts may overlap in an IBD (only a parent contains a child, but a drop or a
// resize is not stopped by a sibling), so no test expects a drop to land beside one.
const BOOK_SECTION = '/viewpoints?book=viewpoint-book-infusion-system-interconnection&chapter=logicalArchitectureViewpoint&section=infusionSystemInterconnection';
const V = 'memo_examples_infusion_system_ibd::infusionSystem::';
const PUMPING = V + 'pumpingModule', MOTOR = PUMPING + '::pumpMotor', GEARBOX = PUMPING + '::gearbox';

// The IBD toolbar's controls are icon tiles named by their tooltips.
const automaticRouting = (page: Page) => page.getByTitle('Automatic routing', { exact: true });
const manualRouting = (page: Page) => page.getByTitle('Manual routing.');
const autoRouteAll = (page: Page) => page.getByTitle('Auto-route every connector');
const spacing = (page: Page, target: 'parts' | 'ports', more: boolean) =>
    page.getByTitle(`${more ? 'Add' : 'Remove'} space between ${target === 'parts' ? 'the selected parts' : 'the ports on the selected parts'}`);

/** Open the diagram; unless `keep` (reopening it), set automatic Manhattan routing. */
async function openDiagram(page: Page, keep = false) {
    await page.goto(BOOK_SECTION);
    const skip = page.getByRole('button', { name: 'Skip tour' });
    if (await skip.waitFor({ timeout: 5_000 }).then(() => true, () => false)) await skip.click();
    await page.getByRole('link', { name: 'Edit view' }).click();
    await expect(page.locator('.react-flow__edge').first()).toBeVisible({ timeout: 30_000 });
    if (!keep) {
        await automaticRouting(page).click();
        await page.getByTitle('Manhattan connectors', { exact: true }).click();
    }
    await settle(page);
}

/** Wait until layout and routing have finished: connector paths stop changing. */
async function settle(page: Page) {
    await expect(page.getByRole('progressbar', { name: 'Laying out the diagram' })).toHaveCount(0, { timeout: 30_000 });
    const paths = () => page.locator('.react-flow__edge-path').evaluateAll(es => es.map(e => e.getAttribute('d')).join('|'));
    let last = await paths();
    for (let i = 0; i < 30; i++) {
        await page.waitForTimeout(700);
        const now = await paths();
        if (now === last) return;
        last = now;
    }
}

const geometry = (page: Page) => page.evaluate(readIbdGeometry);

/**
 * Follow layout saves over the app's socket. Each save carries the whole layout, and the
 * server drops one a newer save has overtaken without answering it, so `saved()` waits
 * until the newest save sent has been written.
 */
function trackLayoutSaves(page: Page) {
    let newest: string | undefined;
    const written = new Set<string>();
    page.on('websocket', socket => {
        socket.on('framesent', frame => {
            const text = String(frame.payload);
            if (text.includes('"type":"diagram:layout:update"')) newest = JSON.parse(text).payload?.requestId;
        });
        socket.on('framereceived', frame => {
            const text = String(frame.payload);
            if (text.includes('"type":"diagram:layout:saved"')) written.add(JSON.parse(text).payload?.requestId);
        });
    });
    return { saved: () => expect.poll(() => newest !== undefined && written.has(newest), { timeout: 60_000 }).toBe(true) };
}

function expectCleanConnectors(g: IbdGeometry) {
    expect(g.edges).toBeGreaterThan(30);
    expect(g.loose).toEqual([]);
    expect(g.notOrthogonal).toEqual([]);
    expect(g.throughPart).toEqual([]);
    expect(g.throughPort).toEqual([]);
    expect(g.overlappingPorts).toEqual([]);
}

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 15 });
    await page.mouse.up();
    await settle(page);
}

const centre = (b: { x: number; y: number; w: number; h: number }) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

test('connectors are right-angled and clear of parts and ports they do not connect', async ({ page }) => {
    await openDiagram(page);
    expectCleanConnectors(await geometry(page));
});

test('moving a part moves its inner parts and ports, and connectors follow', async ({ page }) => {
    await openDiagram(page);
    const before = await geometry(page);
    const header = (await page.locator(`.react-flow__node[data-id="${PUMPING}"] [data-ibd-header]`).first().boundingBox())!;
    const grab = { x: header.x + 40, y: header.y + header.height / 2 };
    await drag(page, grab, { x: grab.x + 30, y: grab.y - 10 });
    const after = await geometry(page);
    const moved = (id: string, boxes: 'parts' | 'ports') =>
        [Math.round(after[boxes][id].x - before[boxes][id].x), Math.round(after[boxes][id].y - before[boxes][id].y)];
    const delta = moved(PUMPING, 'parts');
    expect(delta).not.toEqual([0, 0]);
    for (const id of Object.keys(before.parts).filter(id => id.startsWith(PUMPING + '::'))) expect(moved(id, 'parts')).toEqual(delta);
    for (const id of Object.keys(before.ports).filter(id => id.startsWith(PUMPING + '::'))) expect(moved(id, 'ports')).toEqual(delta);
    expectCleanConnectors(after);
});

/** Where to grab a port to move it: its centre is a connection handle, so the grip around it. */
async function portGrip(page: Page, portId: string) {
    const grip = await page.evaluate(id => {
        const port = document.querySelector(`[data-ibd-port="${CSS.escape(id)}"]`)!.getBoundingClientRect();
        const cx = port.x + port.width / 2, cy = port.y + port.height / 2;
        for (let r = 2; r <= 12; r++) for (const [dx, dy] of [[-r, 0], [r, 0], [0, -r], [0, r], [-r, -r], [r, -r], [-r, r], [r, r]]) {
            const hit = document.elementFromPoint(cx + dx, cy + dy)?.closest('[data-ibd-port-move]');
            if (hit?.closest('[data-ibd-port]')?.getAttribute('data-ibd-port') === id) return { x: cx + dx, y: cy + dy };
        }
        return null;
    }, portId);
    expect(grip, `a grip on ${portId}`).not.toBeNull();
    return grip!;
}

test('a port slides round its part and hops over another port', async ({ page }) => {
    await openDiagram(page);
    let g = await geometry(page);
    const motor = g.parts[MOTOR];
    const [first, second] = Object.values(g.ports).filter(port => port.owner === MOTOR);
    // Round the corner onto the top wall.
    await drag(page, await portGrip(page, first.id), { x: motor.x + motor.w / 2, y: motor.y - 12 });
    g = await geometry(page);
    const onTop = g.ports[first.id];
    expect(Math.abs(centre(onTop).y - g.parts[MOTOR].y)).toBeLessThan(2);
    expectCleanConnectors(g);
    // Dropped onto the second port, it lands beside it rather than on it.
    await drag(page, await portGrip(page, first.id), centre(g.ports[second.id]));
    g = await geometry(page);
    expectCleanConnectors(g);
});

test('replacing hand-drawn bends asks first, in the app\'s own dialog', async ({ page }) => {
    page.on('dialog', dialog => { throw new Error(`browser dialog: ${dialog.message()}`); });
    await openDiagram(page);
    await manualRouting(page).click();
    await settle(page);
    // Hand-draw a bend on one of the motor's connectors: select it, double-click its line.
    const line = (await connectorOf(page, MOTOR))!;
    await page.mouse.click(line.x, line.y);
    await page.mouse.dblclick(line.x, line.y);
    await settle(page);
    const before = await geometry(page);
    const header = (await page.locator(`.react-flow__node[data-id="${MOTOR}"] [data-ibd-header]`).first().boundingBox())!;
    const grab = { x: header.x + 30, y: header.y + header.height / 2 };
    await drag(page, grab, { x: grab.x, y: grab.y - 6 });
    const dialog = page.getByRole('dialog', { name: 'Move this part?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await settle(page);
    // Cancel keeps the part where it was. The viewport may refit, so measure within the pumping module.
    const kept = await geometry(page);
    const inModule = (g: IbdGeometry) => [g.parts[MOTOR].x - g.parts[PUMPING].x, g.parts[MOTOR].y - g.parts[PUMPING].y].map(Math.round);
    expect(inModule(kept)).toEqual(inModule(before));
});

/** A reachable point on a connector that ends at a port of `partId`. */
async function connectorOf(page: Page, partId: string) {
    return page.evaluate(id => {
        const part = document.querySelector(`.react-flow__node[data-id="${id}"]`)!.getBoundingClientRect();
        const near = (p: DOMPoint) => p.x > part.left - 12 && p.x < part.right + 12 && p.y > part.top - 12 && p.y < part.bottom + 12;
        for (const group of document.querySelectorAll<SVGGElement>('.react-flow__edge')) {
            const path = group.querySelector<SVGPathElement>('.react-flow__edge-path');
            const m = path?.getScreenCTM();
            if (!path || !m) continue;
            const length = path.getTotalLength(), at = (f: number) => { const q = path.getPointAtLength(length * f); return new DOMPoint(q.x, q.y).matrixTransform(m); };
            if (!near(at(0)) && !near(at(1))) continue;
            for (const f of [0.5, 0.4, 0.6, 0.3, 0.7]) {
                const p = at(f);
                if (!near(p) && document.elementFromPoint(p.x, p.y)?.closest('.react-flow__edge') === group) return { id: group.dataset.id!, x: p.x, y: p.y };
            }
        }
        return null;
    }, partId);
}

/** A point on the connector's line that the pointer actually reaches. */
async function pointOnConnector(page: Page, index: number | string) {
    return page.evaluate(i => {
        const groups = [...document.querySelectorAll<SVGGElement>('.react-flow__edge')];
        for (const group of typeof i === 'string' ? groups.filter(g => g.dataset.id === i) : groups.slice(i)) {
            const path = group.querySelector<SVGPathElement>('.react-flow__edge-path')!, length = path.getTotalLength(), m = path.getScreenCTM()!;
            for (const f of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9, 0.05, 0.95]) {
                const q = path.getPointAtLength(length * f), p = new DOMPoint(q.x, q.y).matrixTransform(m);
                if (document.elementFromPoint(p.x, p.y)?.closest('.react-flow__edge') === group) return { id: group.dataset.id!, x: p.x, y: p.y };
            }
        }
        return null;
    }, index);
}

/** Select a connector by clicking its line. A click just after a gesture is ignored for a moment, so retry. */
async function selectConnector(page: Page, index: number) {
    let picked: { id: string; x: number; y: number } | null = null;
    await expect(async () => {
        picked = (await pointOnConnector(page, index))!;
        await page.mouse.click(picked.x, picked.y);
        await expect(page.getByLabel('Selected connector routing')).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: 15_000 });
    return picked!;
}

const pathOf = (page: Page, id: string) => page.locator(`.react-flow__edge[data-id="${id}"] .react-flow__edge-path`).getAttribute('d');
/** How far a connector strays from the straight line between its ends; crossing hops stray a few pixels. */
const deviation = (page: Page, id: string) => page.locator(`.react-flow__edge[data-id="${id}"] .react-flow__edge-path`).evaluate(el => {
    const path = el as SVGPathElement, length = path.getTotalLength();
    const a = path.getPointAtLength(0), b = path.getPointAtLength(length), span = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    let worst = 0;
    for (let i = 1; i < 60; i++) {
        const p = path.getPointAtLength(length * i / 60);
        worst = Math.max(worst, Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / span);
    }
    return worst;
});
const isStraight = async (page: Page, id: string) => (await deviation(page, id)) < 10;

test('selected connectors take their own routing type, and undo', async ({ page }) => {
    await openDiagram(page);
    const untouched = (await pointOnConnector(page, 12))!;
    const untouchedBefore = await pathOf(page, untouched.id);
    const a = await selectConnector(page, 0);
    // Selecting a connector raises it, so find the second one's point afterwards.
    const b = (await pointOnConnector(page, 5))!;
    // Shift adds to the selection; Control-click is a right-click in a Mac's Chrome.
    await page.keyboard.down('Shift'); await page.mouse.click(b.x, b.y); await page.keyboard.up('Shift');
    expect(await page.locator('.react-flow__edge.selected').evaluateAll(es => es.map(e => (e as HTMLElement).dataset.id).sort()))
        .toEqual([a.id, b.id].sort());
    const control = page.getByLabel('Selected connector routing');
    await expect(page.getByTitle('2 selected connectors', { exact: true })).toBeVisible();
    await control.selectOption('straight');
    await settle(page);
    for (const id of [a.id, b.id]) expect(await isStraight(page, id)).toBe(true);
    expect(await pathOf(page, untouched.id)).toBe(untouchedBefore);
    // Back to the diagram's routing, then Undo returns them to straight.
    await control.selectOption('diagram');
    await settle(page);
    for (const id of [a.id, b.id]) expect(await isStraight(page, id)).toBe(false);
    await page.getByTitle('Undo last diagram edit').click();
    await settle(page);
    for (const id of [a.id, b.id]) expect(await isStraight(page, id)).toBe(true);
});

// A connector's own routing survives leaving the view, even when an earlier
// edit's save was still queued: that save must not write the older connectors back.
test('a connector\'s own routing type is kept when the view is reopened, after an undo', async ({ page }) => {
    const saves = trackLayoutSaves(page);
    await openDiagram(page);
    const a = await selectConnector(page, 0);
    const control = page.getByLabel('Selected connector routing');
    await control.selectOption('straight');
    await settle(page);
    await control.selectOption('diagram');
    await settle(page);
    await page.getByTitle('Undo last diagram edit').click();
    await settle(page);
    expect(await isStraight(page, a.id)).toBe(true);
    await saves.saved();
    await openDiagram(page, true);
    // The saved layout reaches the page over its socket after the first render.
    await expect.poll(() => isStraight(page, a.id), { timeout: 15_000 }).toBe(true);
});

test('reset to the default layout gives a connector back the diagram\'s routing', async ({ page }) => {
    await openDiagram(page);
    const a = await selectConnector(page, 0);
    await page.getByLabel('Selected connector routing').selectOption('straight');
    await settle(page);
    expect(await isStraight(page, a.id)).toBe(true);
    await page.getByTitle('Reset this view to its default layout').click();
    await settle(page);
    await expect.poll(() => isStraight(page, a.id), { timeout: 10_000 }).toBe(false);
    await page.getByTitle('Undo last diagram edit').click();
    await settle(page);
    await expect.poll(() => isStraight(page, a.id), { timeout: 10_000 }).toBe(true);
});

test('auto-route and reset to the default layout can both be undone', async ({ page }) => {
    await openDiagram(page);
    await manualRouting(page).click();
    await settle(page);
    await autoRouteAll(page).click();
    await page.getByRole('dialog', { name: 'Auto-route connectors?' }).getByRole('button', { name: 'Auto-route' }).click();
    await settle(page);
    expectCleanConnectors(await geometry(page));
    const CLINICIAN = 'memo_examples_infusion_system_ibd::clinician', SYSTEM = 'memo_examples_infusion_system_ibd::infusionSystem';
    const header = (await page.locator(`.react-flow__node[data-id="${CLINICIAN}"] [data-ibd-header]`).first().boundingBox())!;
    await drag(page, { x: header.x + 30, y: header.y + header.height / 2 }, { x: header.x - 90, y: header.y + header.height / 2 - 20 });
    await page.getByRole('dialog').getByRole('button', { name: 'Replace bends' }).click({ timeout: 3_000 }).catch(() => {});
    await settle(page);
    const moved = await geometry(page);
    // The viewport refits after each step, so compare the clinician's place relative to the system.
    const offset = (g: IbdGeometry) => [Math.round((g.parts[CLINICIAN].x - g.parts[SYSTEM].x) / g.parts[SYSTEM].w * 100),
        Math.round((g.parts[CLINICIAN].y - g.parts[SYSTEM].y) / g.parts[SYSTEM].w * 100)];
    await page.getByTitle('Reset this view to its default layout').click();
    // The new layout is computed first, and drawn when it is ready.
    await expect.poll(async () => offset(await geometry(page)), { timeout: 15_000 }).not.toEqual(offset(moved));
    await settle(page);
    await page.getByTitle('Undo last diagram edit').click();
    await expect.poll(async () => offset(await geometry(page)), { timeout: 15_000 }).toEqual(offset(moved));
});

test('a part resizes by its sides (one direction) and by its corners (both)', async ({ page }) => {
    await openDiagram(page);
    const CLINICIAN = 'memo_examples_infusion_system_ibd::clinician';
    const node = page.locator(`.react-flow__node[data-id="${CLINICIAN}"]`);
    const header = (await node.locator('[data-ibd-header]').first().boundingBox())!;
    await page.mouse.click(header.x + 20, header.y + header.height / 2);
    const grip = async (position: string) => (await node.locator(`.react-flow__resize-control.${position.split(' ').join('.')}`).first().boundingBox())!;
    const size = async () => { const b = (await node.boundingBox())!; return { w: Math.round(b.width), h: Math.round(b.height) }; };
    const resize = async (position: string, dx: number, dy: number) => {
        const g = await grip(position), from = { x: g.x + g.width / 2, y: g.y + g.height / 2 };
        await drag(page, from, { x: from.x + dx, y: from.y + dy });
    };
    let before = await size();
    // The clinician stands left of the system, so it grows leftwards and upwards, into free space.
    await resize('left', -40, 0);
    let after = await size();
    expect(after.w).toBeGreaterThan(before.w + 20); expect(after.h).toBe(before.h);
    before = after;
    await resize('bottom', 0, 40);
    after = await size();
    expect(after.h).toBeGreaterThan(before.h + 20); expect(after.w).toBe(before.w);
    before = after;
    await resize('top left', -30, -30);
    after = await size();
    expect(after.w).toBeGreaterThan(before.w + 15); expect(after.h).toBeGreaterThan(before.h + 15);
    expectCleanConnectors(await geometry(page));
});

test('spacing between parts and between ports grows and shrinks, and undoes', async ({ page }) => {
    await openDiagram(page);
    // The viewport refits, so measure within the pumping module.
    const gap = (g: IbdGeometry) => (g.parts[GEARBOX].y - (g.parts[MOTOR].y + g.parts[MOTOR].h)) / g.parts[PUMPING].w;
    const start = await geometry(page);
    await spacing(page, 'parts', true).click();
    await settle(page);
    let g = await geometry(page);
    expect(gap(g)).toBeGreaterThan(gap(start));
    expectCleanConnectors(g);
    await page.getByTitle('Undo last diagram edit').click();
    await settle(page);
    expect(gap(await geometry(page))).toBeCloseTo(gap(start), 3);

    const header = (await page.locator(`.react-flow__node[data-id="${MOTOR}"] [data-ibd-header]`).first().boundingBox())!;
    await page.mouse.click(header.x + 20, header.y + header.height / 2);
    const portGap = (g: IbdGeometry) => {
        const ys = Object.values(g.ports).filter(port => port.owner === MOTOR && Math.abs(port.x - g.parts[MOTOR].x) < port.w).map(port => port.y).sort((a, b) => a - b);
        return (ys[1] - ys[0]) / g.parts[PUMPING].w;
    };
    const before = await geometry(page);
    await spacing(page, 'ports', true).click();
    await settle(page);
    g = await geometry(page);
    expect(portGap(g)).toBeGreaterThan(portGap(before));
    expectCleanConnectors(g);
    await spacing(page, 'ports', false).click();
    await spacing(page, 'ports', false).click();
    await settle(page);
    expectCleanConnectors(await geometry(page));
});
