import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Command } from 'commander';
import { compilerConfigured, examplesPresent, withExample } from '@memoarchitect/tools/testing';
import { resolveOption } from '../../resolve-option.js';
import { dhfPreviewCommand } from '../dhf-preview.js';

// The preview shows design history documents, so only the person at this machine may open it.

let server: Server | undefined;
afterEach(() => { server?.closeAllConnections(); server?.close(); server = undefined; vi.restoreAllMocks(); });

function get(port: number, headers: Record<string, string> = {}, path = '/'): Promise<{ status: number; body: string }> {
    return new Promise((done, fail) => {
        request({ host: '127.0.0.1', port, headers, path }, response => {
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

    it.runIf(compilerConfigured && examplesPresent)('shows a document with its queries answered, as the export writes it', async () => {
        const doc = `---\nid: DOC-1\ntitle: Requirement list\n---\n# List\n\n\`\`\`memo-query\nquery: MATCH (r:Requirement) RETURN COUNT(r) AS Total\n\`\`\`\n`;
        await withExample({ 'dhf/documents/DOC-1.md': doc, 'dhf/templates/own.md': '# Own template' }, async (_project, root) => {
            vi.spyOn(process, 'cwd').mockReturnValue(root);
            vi.spyOn(console, 'log').mockImplementation(() => {});
            server = await dhfPreviewCommand({ port: 0 });
            const { port } = server.address() as AddressInfo;
            const index = await get(port);
            expect(index.body).toContain('<a href="/doc/documents%2FDOC-1">Requirement list</a>');
            expect(index.body).not.toContain('templates/own');
            const shown = await get(port, {}, '/doc/documents%2FDOC-1');
            expect(shown.status).toBe(200);
            expect(shown.body).toMatch(/<table[\s\S]*Total[\s\S]*<td[^>]*>\d+/);
            server.closeAllConnections(); server.close(); server = undefined;
        });
    }, 120_000);

    it('uses the port the person gives, which the program declares too', () => {
        const program = new Command().option('-p, --port <port>', '', '3000');
        let port: string | undefined;
        program.command('dhf').command('preview').option('-p, --port <port>', '', '3001')
            .action(function (this: Command, options: { port: string }) { port = resolveOption(this, 'port', options.port); });
        program.parse(['dhf', 'preview', '--port', '4567'], { from: 'user' });
        expect(port).toBe('4567');
    });
});
