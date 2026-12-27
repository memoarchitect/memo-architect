import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createDevServer } from '../server/dev-server.js';
import { isAllowedRequest } from '../server/request-origin.js';

// Listening on 127.0.0.1 keeps other machines out, not other websites: a page open in the same browser
// reaches the server too. Only the page the server itself serves may read or change the model.

let servers: { close(): void }[] = [];
afterEach(() => { for (const server of servers) server.close(); servers = []; });

async function start() {
    const projectRoot = mkdtempSync(join(tmpdir(), 'memo-origin-'));
    // The prebuilt client an installed Architect serves.
    mkdirSync(join(projectRoot, 'dist'));
    writeFileSync(join(projectRoot, 'dist', 'index.html'), '<!DOCTYPE html><html><head></head><body>the client</body></html>');
    const server = await createDevServer({ port: 0, projectRoot, webPackagePath: projectRoot, initialMessages: [] });
    servers.push(server);
    return { projectRoot, port: server.port };
}

/** Connects, asks for a dashboard to be saved, and says what came back and whether the file was written. */
async function trySave(port: number, projectRoot: string, headers: Record<string, string>) {
    const socket = new WebSocket(`ws://127.0.0.1:${port}`, { headers });
    const received: { type: string; payload?: { requestId?: string } }[] = [];
    socket.on('message', raw => received.push(JSON.parse(raw.toString())));
    const status = await new Promise<number>((done, fail) => {
        socket.once('open', () => done(101));
        socket.once('unexpected-response', (_request, response) => { response.resume(); done(response.statusCode ?? 0); });
        socket.once('error', fail);
    });
    if (status === 101) {
        socket.send(JSON.stringify({ type: 'dashboard:save', payload: { requestId: 'r', dashboard: { id: 'ops', scope: 'shared', content: '# Ops\n' } } }));
        await expect.poll(() => received.some(m => m.type === 'dashboard:result'), { timeout: 5000 }).toBe(true);
        socket.close();
    } else {
        socket.on('error', () => {});
        socket.terminate();
    }
    return { status, received: received.length, written: existsSync(join(projectRoot, 'dashboards', 'ops.md')) };
}

function get(port: number, path: string, headers: Record<string, string>): Promise<{ status: number; body: string }> {
    return new Promise((done, fail) => {
        request({ host: '127.0.0.1', port, path, headers }, response => {
            let body = '';
            response.on('data', chunk => { body += chunk; });
            response.on('end', () => done({ status: response.statusCode ?? 0, body }));
        }).once('error', fail).end();
    });
}

describe('who may talk to the Architect server', () => {
    it.each([
        ['another website', () => ({ origin: 'https://other-site.example' })],
        ['another local server', () => ({ origin: 'http://localhost:1' })],
        ['a page without an origin of its own', () => ({ origin: 'null' })],
        ['a website whose name was pointed at this machine', (port: number) => ({ host: `other-site.example:${port}`, origin: `http://other-site.example:${port}` })],
    ])('refuses %s, for reading and for writing', async (_name, headersFor) => {
        const { port, projectRoot } = await start();
        const headers = headersFor(port) as Record<string, string>;
        expect(await trySave(port, projectRoot, headers)).toEqual({ status: 403, received: 0, written: false });
        for (const path of ['/', '/api/health', '/api/project-assets', '/model/x.png']) {
            const answer = await get(port, path, headers);
            expect(answer.status, path).toBe(403);
            expect(answer.body, path).not.toContain(projectRoot);
        }
    });

    it.each([
        ['the page at localhost', (port: number) => ({ host: `localhost:${port}`, origin: `http://localhost:${port}` })],
        ['the page at 127.0.0.1', (port: number) => ({ host: `127.0.0.1:${port}`, origin: `http://127.0.0.1:${port}` })],
        ['the page through a forwarded port', () => ({ host: 'localhost:8080', origin: 'http://localhost:8080' })],
        ['a command-line client, which sends no origin', () => ({})],
    ])('answers %s', async (_name, headersFor) => {
        const { port, projectRoot } = await start();
        const headers = headersFor(port) as Record<string, string>;
        const saved = await trySave(port, projectRoot, headers);
        expect(saved).toMatchObject({ status: 101, written: true });
        expect((await get(port, '/', headers)).body).toContain('the client');
        expect((await get(port, '/api/health', headers)).status).toBe(200);
    });

    it('reads the host and the origin by their parts, not by a piece of their text', () => {
        const allowed = (host?: string, origin?: string) => isAllowedRequest({ host, origin });
        expect(allowed('[::1]:3000', 'http://[::1]:3000')).toBe(true);
        expect(allowed('LOCALHOST:3000', 'http://localhost:3000')).toBe(true);
        expect(allowed('localhost', 'http://localhost')).toBe(true);
        expect(allowed('localhost.other-site.example:3000')).toBe(false);
        expect(allowed('127.0.0.1.other-site.example')).toBe(false);
        expect(allowed('localhost:3000', 'http://localhost:3000.other-site.example')).toBe(false);
        expect(allowed('localhost:3000', 'https://localhost:3000')).toBe(false);
        expect(allowed('localhost:3000', 'http://127.0.0.1:3000')).toBe(false);
        expect(allowed('user@localhost:3000')).toBe(false);
        expect(allowed(undefined)).toBe(false);
        expect(allowed('')).toBe(false);
    });
});
