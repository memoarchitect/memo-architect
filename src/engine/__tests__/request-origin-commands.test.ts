import { mkdtempSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { startDashboardServer } from '../../commands/dashboard.js';
import { startReplServer } from '../../commands/repl.js';
import type { QueryContext } from '../index.js';

// The launcher and the query page ask for a token to change anything, and hand that token out in their
// page. A website that points its own name at this machine must not be able to read the page.

const context = { modelName: 'm', totalElements: () => 0, totalRelationships: () => 0, errorCount: () => 0, warningCount: () => 0 } as unknown as QueryContext;
const SERVERS = {
    launcher: () => startDashboardServer({ port: 0, projectRoot: mkdtempSync(join(tmpdir(), 'memo-launcher-')), cliEntry: 'unused' }),
    'query page': () => startReplServer({ port: 0, loadContext: async () => context }),
};

let close: (() => Promise<void>) | undefined;
afterEach(async () => { await close?.(); close = undefined; });

function ask(port: number, path: string, headers: Record<string, string>, method = 'GET'): Promise<{ status: number; body: string }> {
    return new Promise((done, fail) => {
        request({ host: '127.0.0.1', port, path, method, headers, agent: false }, response => {
            let body = '';
            response.on('data', chunk => { body += chunk; });
            response.on('end', () => done({ status: response.statusCode ?? 0, body }));
        }).once('error', fail).end();
    });
}

describe.each(Object.entries(SERVERS))('the %s', (_name, start) => {
    it('keeps its page and its token from other websites, and serves its own', async () => {
        const server = await start();
        close = () => server.close();
        const { port, token } = server;
        const foreign: Record<string, string>[] = [{ host: `other-site.example:${port}` }, { origin: 'https://other-site.example' }];
        for (const headers of foreign) {
            const page = await ask(port, '/', headers);
            expect(page.status).toBe(403);
            expect(page.body).not.toContain(token);
            // Refused before the token is looked at: with it, an unknown address would answer 404.
            expect((await ask(port, '/none', { ...headers, 'x-dashboard-token': token, 'x-repl-token': token }, 'POST')).status).toBe(403);
        }
        for (const name of ['localhost', '127.0.0.1']) {
            const own = { host: `${name}:${port}`, origin: `http://${name}:${port}` };
            expect((await ask(port, '/', own)).body).toContain(token);
        }
    });
});
