// ─── Who may talk to a server Architect starts ───────────────────────────────
//
// Every server listens on 127.0.0.1, which keeps other machines out but not other websites: a page open
// in the same browser can reach it, and the browser's own cross-site rules do not cover WebSockets.
// So every request is checked twice. The host it names must be this machine, or a website could point
// its own name at 127.0.0.1 and count as the same site. And when a browser says which page is asking,
// that page must be the one served here. A command-line client sends no origin and is let through:
// a program already running on this machine can read the files itself.
// ─────────────────────────────────────────────────────────────────────────────

import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http';

const LOOPBACK_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

/** Whether a request comes from this machine and, when a browser sent it, from the page served here. */
export function isAllowedRequest(headers: Pick<IncomingHttpHeaders, 'host' | 'origin'>): boolean {
    const host = headers.host?.toLowerCase();
    if (!host || !LOOPBACK_HOST.test(host)) return false;
    return headers.origin === undefined || headers.origin.toLowerCase() === `http://${host}`;
}

/** Answers a request another website sent with 403, and says that it did. */
export function refuseForeign(req: IncomingMessage, res: ServerResponse): boolean {
    if (isAllowedRequest(req.headers)) return false;
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('Open this page at the address that was printed when it started.');
    return true;
}
