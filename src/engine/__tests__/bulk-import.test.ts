import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { compilerConfigured, examplesPresent, withExample } from '@memoarchitect/tools/testing';
import { applyColumnMappings, bulkImportFile, bulkPackageName, inferColumnMappings, loadProjectModel, ontologyViewFrom, parseElementsCsv, renderBulkImport, writeImportFile } from '../index.js';
import { createDevServer } from '../server/dev-server.js';

const ontology = { kinds: {}, relationships: {} } as never;
const map = (rows: Record<string, string>[]) => applyColumnMappings(rows, inferColumnMappings(Object.keys(rows[0])), ontology).csv;

describe('ids of a bulk import', () => {
    it('are written as MEMO writes a name, and the id the person gave is kept', () => {
        expect(map([{ ID: 'REQ-001', Title: 'Flow', Kind: 'Requirement' }]).split('\n').slice(0, 2))
            .toEqual(['id,name,kind,providedId', 'req001,Flow,Requirement,REQ-001']);
    });

    it('stay as they are when they already are names', () => {
        expect(map([{ id: 'reqFlowAccuracy', name: 'Flow', kind: 'Requirement' }])).toBe('id,name,kind\nreqFlowAccuracy,Flow,Requirement\n');
    });
});

describe('the package of a bulk import', () => {
    it.each([['in', 'imported_in'], ['2026 needs', 'imported_2026_needs'], ['Hazards-v2', 'Hazards_v2'], ['', 'imported']])('%s is %s', (name, spelled) => {
        expect(bulkPackageName(name)).toBe(spelled);
    });
});

describe('an import over WebSocket', () => {
    let server: { port: number; close(): void } | undefined;
    afterEach(() => { server?.close(); server = undefined; });

    async function client() {
        const root = mkdtempSync(join(tmpdir(), 'memo-import-'));
        server = await createDevServer({ port: 0, projectRoot: root, webPackagePath: root, initialMessages: [] });
        const socket = new WebSocket(`ws://127.0.0.1:${server.port}`);
        await new Promise(done => socket.once('open', done));
        const ask = (type: string, payload: object) => new Promise<{ path?: string; exists?: string; error?: string }>(done => {
            const requestId = `${Math.random()}`;
            socket.on('message', raw => { const m = JSON.parse(raw.toString()); if (m.payload?.requestId === requestId && m.type === `${type}:result`) done(m.payload); });
            socket.send(JSON.stringify({ type, payload: { requestId, ...payload } }));
        });
        return { root, ask };
    }

    it.each(['sbom', 'bom'])('keeps the %s of an earlier import until the person replaces it', async folder => {
        const { root, ask } = await client();
        const file = `model/${folder}/parts.sysml`;
        expect(await ask(`${folder}:import`, { fileName: 'parts.sysml', sysml: 'package first;' })).toMatchObject({ path: file });
        expect(await ask(`${folder}:import`, { fileName: 'parts.sysml', sysml: 'package second;' })).toMatchObject({ exists: file });
        expect(readFileSync(join(root, file), 'utf8')).toBe('package first;');
        expect(await ask(`${folder}:import`, { fileName: 'parts.sysml', sysml: 'package second;', replace: true })).toMatchObject({ path: file });
        expect(readFileSync(join(root, file), 'utf8')).toBe('package second;');
        expect((await ask(`${folder}:import`, { fileName: '../../x.sysml', sysml: '' })).error).toMatch(/Invalid/);
    });
});

describe.runIf(compilerConfigured && examplesPresent)('a spreadsheet imported into a project', () => {
    it('compiles, leaves out what the kind does not declare, and never writes over a file', async () => {
        await withExample({}, async ({ registries }, root) => {
            const config = { modelName: 'test', toolchain: { compiler: process.env.MEMO_TOOLCHAIN_COMPILER } } as never;
            const kinds = registries!.kindRegistry!;
            const csv = map([{ ID: 'REQ-901', Title: 'Imported', Description: 'a, b */ c', Kind: 'Requirement', safetyClass: 'SafetyClassKind::C', Colour: 'red' }]);
            const { items, errors } = parseElementsCsv(csv, ontologyViewFrom(kinds, registries!.relationshipRegistry!));
            expect(errors).toEqual([]);
            const { text, dropped } = renderBulkImport(items, [], 'sheet', kinds);
            expect(dropped).toEqual(['Requirement.colour']);
            writeImportFile(root, bulkImportFile('sheet'), text);
            const { model } = await loadProjectModel({ projectRoot: root, config, cache: false });
            expect(model.elements.get('sheet::req901')).toMatchObject({ kind: 'Requirement', name: 'Imported', attributes: { safetyClass: 'SafetyClassKind::C' } });
            expect(() => writeImportFile(root, bulkImportFile('sheet'), '')).toThrow(/already exists/);
            expect(existsSync(join(root, 'sheet.sysml'))).toBe(false);
        });
    });
});
