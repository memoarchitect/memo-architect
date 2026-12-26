import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dhfPreviewCommand } from '../dhf-preview.js';

// The preview shows design history documents, so only the person at this machine may open it.

let server: Server | undefined;
afterEach(() => { server?.closeAllConnections(); server?.close(); server = undefined; vi.restoreAllMocks(); });

function get(port: number, headers: Record<string, string> = {}): Promise<{ status: number; body: string }> {
    return new Promise((done, fail) => {
        request({ host: '127.0.0.1', port, headers }, response => {
            let body = '';
            response.on('data', chunk => { body += chunk; });
            response.on('end', () => done({ status: response.statusCode ?? 0, body }));
        }).once('error', fail).end();
    });
}

describe('dhf preview', () => {
    it('listens on this machine only, and lists the documents to nobody else', async () => {
        const project = mkdtempSync(join(tmpdir(), 'memo-dhf-preview-'));
        writeFileSync(join(project, 'memo.package.yaml'), 'name: preview\n');
        mkdirSync(join(project, 'dhf'));
        writeFileSync(join(project, 'dhf', 'risk-plan.md'), '# Risk plan\n');
        vi.spyOn(process, 'cwd').mockReturnValue(project);
        vi.spyOn(console, 'log').mockImplementation(() => {});
        // No ontology here: the model does not load, which the preview reports and survives.
        vi.spyOn(console, 'error').mockImplementation(() => {});

        server = await dhfPreviewCommand({ port: 0 });
        const { address, port } = server.address() as AddressInfo;

        expect(address).toBe('127.0.0.1');
        const own = await get(port, { host: `localhost:${port}` });
        expect(own.status).toBe(200);
        expect(own.body).toContain('Risk Plan');
        const foreign: Record<string, string>[] = [{ host: 'other-site.example' }, { origin: 'https://other-site.example' }];
        for (const headers of foreign) {
            const other = await get(port, headers);
            expect(other.status).toBe(403);
            expect(other.body).not.toContain('Risk Plan');
        }
    });
});
