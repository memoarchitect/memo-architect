import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import WebSocket from 'ws';
import { OwnWrites } from '../server/own-writes.js';
import { createDevServer, type DevServer } from '../server/dev-server.js';
import { loadProjectModel, modelToDTO, type MemoModelDTO } from '../index.js';
import { outlineIdentityTable } from '../authoring/outline-identity.js';
import { outlinesFromHandoff } from '../authoring/outline-source.js';
import { layoutBlindRevision } from '../model/view-layout-block.js';
import { compilerConfigured, examplesPresent, withExample } from '@memoarchitect/tools/testing';

// What a page may write before the rebuild after its last write reaches it. The rebuild is run by the test, so
// each write lands at a known moment.

const file = 'model/catalog/quick_edits.sysml';
const source = `package quick_edits {
    private import memo::*;
    requirement alpha : Requirement { attribute :>> subjectDescription = "a"; doc /* Alpha. */ }
    requirement beta : Requirement { attribute :>> subjectDescription = "b"; doc /* Beta. */ }
}
`;
const config = () => ({ toolchain: { compiler: process.env.MEMO_TOOLCHAIN_COMPILER } }) as never;

let server: DevServer | undefined;
const sockets: WebSocket[] = [];
afterEach(() => { for (const socket of sockets.splice(0)) socket.close(); server?.close(); server = undefined; });

/** One browser tab: the model it was sent, and its element edits. */
async function openPage(port: number) {
    const socket = new WebSocket(`ws://127.0.0.1:${port}`);
    sockets.push(socket);
    const answers = new Map<string, (payload: any) => void>();
    let model!: MemoModelDTO, session = '', revision = 0;
    const loaded = new Promise<void>(done => socket.on('message', raw => {
        const message = JSON.parse(raw.toString());
        if (message.type === 'model:update') {
            model = message.payload; session = message.revision.workspaceSessionId; revision = message.revision.revision; done();
        }
        if (message.type === 'element:mutation:result') answers.get(message.payload.requestId)?.(message.payload);
    }));
    await loaded;
    let count = 0;
    return {
        /** Edit an element as the page holds it now. */
        edit(name: string, change: { doc?: string; subjectDescription?: string }) {
            const element = model.elements[`quick_edits::${name}`];
            const requestId = `edit-${++count}`;
            const answer = new Promise<any>(done => answers.set(requestId, done));
            socket.send(JSON.stringify({ type: 'element:update', payload: {
                ...element, ...(change.doc ? { doc: change.doc } : {}),
                attributes: { ...element.attributes, ...(change.subjectDescription ? { subjectDescription: change.subjectDescription } : {}) },
                requestId, irIdentity: model.irIdentities?.[element.id],
                precondition: { workspaceSessionId: session, baseRevision: revision, sourceFile: file, expectedSourceHash: model.sourceHashes![file], targetElementIds: [element.id] },
            } }));
            return answer;
        },
    };
}

async function withServer(use: (at: {
    port: number; text(): string; overwrite(text: string): void;
    /** The rebuild after a save, up to the compile and then its publication. */
    startRebuild(): Promise<() => Promise<void>>;
}) => Promise<void>) {
    await withExample({ [file]: source }, async (_project, root) => {
        const path = join(root, file);
        const build = async () => {
            const project = await loadProjectModel({ projectRoot: root, config: config(), cache: false });
            const model = modelToDTO(project.model, { registries: { kinds: project.registries!.kindRegistry!.toDefinitionDTOs(), relationships: [] } });
            return {
                ...model, sourceHashes: { [file]: layoutBlindRevision(readFileSync(path, 'utf8')) },
                irIdentities: outlineIdentityTable(outlinesFromHandoff(root, project.api!), project.model.elements.values(), root),
            };
        };
        server = await createDevServer({ port: 0, projectRoot: root, webPackagePath: join(root, 'no-client'), initialMessages: [{ type: 'model:update', payload: await build() } as never] });
        await use({
            port: server.port, text: () => readFileSync(path, 'utf8'), overwrite: text => writeFileSync(path, text, 'utf8'),
            startRebuild: async () => {
                server!.consumeWriteTransactions([file]);
                const model = await build();
                return async () => { server!.broadcast([{ type: 'model:update', payload: model } as never], [file]); await new Promise(done => setTimeout(done, 100)); };
            },
        });
    });
}

describe.runIf(compilerConfigured && examplesPresent)('writes made before the rebuild after the last one', () => {
    it('takes several edits of one file sent together', async () => {
        await withServer(async ({ port, text }) => {
            const page = await openPage(port);
            const answers = await Promise.all([page.edit('alpha', { doc: 'Alpha changed.' }), page.edit('beta', { doc: 'Beta changed.' })]);
            expect(answers.map(answer => answer.error)).toEqual([undefined, undefined]);
            expect(text()).toContain('Alpha changed.');
            expect(text()).toContain('Beta changed.');
        });
    }, 120_000);

    it('takes an edit made while the model is rebuilt, and keeps the first one', async () => {
        await withServer(async ({ port, text, startRebuild }) => {
            const page = await openPage(port);
            expect((await page.edit('alpha', { subjectDescription: 'first' })).success).toBe(true);
            const publish = await startRebuild();
            // The page still holds the old description, which is no edit of the new one.
            const during = await page.edit('alpha', { doc: 'Alpha changed.' });
            expect(during.error).toBeUndefined();
            expect(text()).toContain('subjectDescription = "first"');
            // The publication is of the first write only, and the page edits from there.
            await publish();
            const after = await page.edit('alpha', { subjectDescription: 'second' });
            expect(after.error).toBeUndefined();
            expect(text()).toContain('subjectDescription = "second"');
            expect(text()).toContain('Alpha changed.');
        });
    }, 120_000);

    it('refuses an edit from another tab that has not seen the first tab\'s write', async () => {
        await withServer(async ({ port, text }) => {
            const [one, two] = [await openPage(port), await openPage(port)];
            expect((await one.edit('alpha', { doc: 'Alpha changed.' })).success).toBe(true);
            const written = text();
            expect(await two.edit('alpha', { doc: 'Another alpha.' })).toMatchObject({ success: false, conflict: true });
            expect(text()).toBe(written);
        });
    }, 120_000);

    it('refuses an edit made before a change from outside, also after a later write', async () => {
        await withServer(async ({ port, text, overwrite, startRebuild }) => {
            const page = await openPage(port);
            expect((await page.edit('alpha', { doc: 'Alpha changed.' })).success).toBe(true);
            overwrite(text().replace('Beta.', 'Beta from an editor.'));
            expect(await page.edit('beta', { doc: 'Beta changed.' })).toMatchObject({ success: false, conflict: true });
            await (await startRebuild())();
            expect((await page.edit('beta', { subjectDescription: 'seen' })).success).toBe(true);
            expect(text()).toContain('Beta from an editor.');
        });
    }, 120_000);
});

describe('the chain of one page\'s writes', () => {
    it('starts again after a change from outside', () => {
        const writes = new OwnWrites<string>();
        writes.record('f', 'a', 'b', 'page');
        expect(writes.follows('f', 'a', 'b', 'page')).toBe(true);
        expect(writes.follows('f', 'a', 'b', 'other')).toBe(false);
        // `b` became `x` outside; the page then wrote `x` to `c`.
        expect(writes.follows('f', 'a', 'x', 'page')).toBe(false);
        writes.record('f', 'x', 'c', 'page');
        expect(writes.follows('f', 'x', 'c', 'page')).toBe(true);
        expect(writes.follows('f', 'a', 'c', 'page')).toBe(false);
    });
});
