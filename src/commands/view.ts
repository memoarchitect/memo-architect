// `memo-architect view`: the companion viewer, a reader's book of the model.
//
// It is not `build`. `build` ships the Architect workbench itself with the model
// embedded; the viewer is a separate, plain page (viewer/ in this package) that
// writes the model out as chapters, pages and figures for someone who reads it
// rather than edits it. With --output the export is written to a folder and the
// command ends; without, it is exported to a temporary folder and served.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { refuseForeign } from '../engine/server/request-origin.js';

export interface ArchitectViewOptions {
    /** Project folders to export; the current one when empty. */
    projects?: string[];
    /** Write the viewer here and stop, instead of serving it. */
    output?: string;
    port?: number;
    open?: boolean;
}

interface ExportedModel { name: string; file: string; elements: number; relationships: number; views: number }

function viewerRoot(): string {
    return resolve(dirname(fileURLToPath(import.meta.url)), '../../viewer');
}

async function exportViewer(out: string, projects: string[]): Promise<ExportedModel[]> {
    const entry = resolve(viewerRoot(), 'export.mjs');
    if (!existsSync(entry)) throw new Error(`The viewer is missing from this install (${entry}). Reinstall @memoarchitect/architect.`);
    const viewer = await import(pathToFileURL(entry).href) as {
        exportViewer(options: { out: string; projects: string[] }): Promise<ExportedModel[]>;
    };
    return viewer.exportViewer({ out, projects });
}

const MIME: Record<string, string> = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
    '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
};

/** The browser the person uses, by the platform's own opener. */
function openInBrowser(url: string): void {
    const [command, args] = process.platform === 'darwin' ? ['open', [url]]
        : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
            : ['xdg-open', [url]];
    spawn(command, args, { stdio: 'ignore', detached: true }).on('error', () => {
        console.log(`Open ${url} in a browser.`);
    }).unref();
}

export async function architectViewCommand(options: ArchitectViewOptions): Promise<void> {
    const projects = (options.projects?.length ? options.projects : [process.cwd()]).map(dir => resolve(dir));
    const report = (models: ExportedModel[]) => {
        for (const m of models) console.log(`${m.name}: ${m.elements} elements, ${m.relationships} relationships, ${m.views} views`);
    };

    if (options.output) {
        const out = resolve(options.output);
        report(await exportViewer(out, projects));
        console.log(`Viewer written to ${out}; open index.html from a web server (it loads models/*.js).`);
        return;
    }

    const out = mkdtempSync(join(tmpdir(), 'memo-viewer-'));
    const cleanUp = () => rmSync(out, { recursive: true, force: true });
    process.once('exit', cleanUp);
    report(await exportViewer(out, projects));

    const server = createServer((request, response) => {
        if (refuseForeign(request, response)) return;
        const path = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
        const file = resolve(out, `.${path.endsWith('/') ? `${path}index.html` : path}`);
        if (file !== out && !file.startsWith(out + sep)) { response.writeHead(403).end(); return; }
        if (!existsSync(file) || !statSync(file).isFile()) { response.writeHead(404).end('Not found'); return; }
        response.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
        response.end(readFileSync(file));
    });
    const port = options.port ?? 3000;
    await new Promise<void>((resolvePromise, reject) => {
        server.once('error', reject);
        server.listen(port, '127.0.0.1', () => resolvePromise());
    });
    const url = `http://127.0.0.1:${port}`;
    console.log(`MEMO viewer on ${url}. It shows the model as exported now: run it again after editing. Ctrl-C to stop.`);
    if (options.open !== false) openInBrowser(url);

    for (const signal of ['SIGINT', 'SIGTERM'] as const) {
        process.once(signal, () => { server.close(); process.exit(0); });
    }
}
