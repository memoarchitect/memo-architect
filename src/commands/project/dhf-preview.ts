// ─── DHF Preview Command ──────────────────────────────────────────────────────
//
// Starts a local HTTP server that:
//   - Serves the project's documents as the HTML export writes them
//   - Watches dhf/ directory and memo.dhf.yaml for changes (live reload)
//   - Provides a document index at /
// ─────────────────────────────────────────────────────────────────────────────

import { createServer, type Server } from 'node:http';
import { readFileSync, readdirSync, existsSync, watch } from 'node:fs';
import { resolve, join, relative } from 'node:path';
import chalk from 'chalk';
import { compileMarkdownContent, findConfigFile, getPlugin, loadDhfConfigV2, parseFrontmatter } from '../../engine/index.js';
import { documentIr, documentMeta, loadModel } from './dhf.js';
import { refuseForeign } from '../../engine/server/request-origin.js';

const PREVIEW_PORT_DEFAULT = 3001;

const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Reloads the page when the model or a document changes. */
const RELOAD = `<script>
  let last = '';
  setInterval(async () => {
    try {
      const { hash } = await (await fetch('/__memo_reload')).json();
      if (last && hash !== last) window.location.reload();
      last = hash;
    } catch {}
  }, 1500);
</script>`;

/** A page of the preview's own: the index, and what it says when a document cannot be shown. */
function page(title: string, body: string): string {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)} — MEMO DHF Preview</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size: 14px; line-height: 1.6; color: #1B3A4B; margin: 0 auto; padding: 40px 48px; max-width: 900px; }
  h1 { font-size: 26px; border-bottom: 2px solid #2DD4A8; padding-bottom: 12px; }
  table { border-collapse: collapse; width: 100%; font-size: 13px; }
  th, td { border: 1px solid #e5e7eb; padding: 8px 12px; text-align: left; }
  a { color: #2563eb; }
  pre { white-space: pre-wrap; }
</style>
</head>
<body>
${body}
${RELOAD}
</body>
</html>`;
}

// ─── Find DHF markdown files ──────────────────────────────────────────────────

/** The documents under `dhf/`. The templates of the project are not documents. */
function findDhfFiles(dhfDir: string): Array<{ id: string; path: string; title: string }> {
    const results: Array<{ id: string; path: string; title: string }> = [];

    function scan(dir: string): void {
        try {
            for (const entry of readdirSync(dir, { withFileTypes: true })) {
                const full = join(dir, entry.name);
                if (entry.isDirectory()) {
                    if (full !== join(dhfDir, 'templates')) scan(full);
                } else if (entry.name.endsWith('.md')) {
                    const rel = relative(dhfDir, full).replace(/\.md$/, '').replace(/\\/g, '/');
                    const { title } = parseFrontmatter(readFileSync(full, 'utf8')).frontmatter;
                    results.push({
                        id: rel, path: full,
                        title: title ? String(title) : entry.name.replace(/\.md$/, '').replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
                    });
                }
            }
        } catch { /* skip */ }
    }

    scan(dhfDir);
    return results;
}

// ─── Main preview server ──────────────────────────────────────────────────────

/** Serves until the process ends. The server is returned once it listens. */
export async function dhfPreviewCommand(options: { port?: number }): Promise<Server> {
    const cwd = process.cwd();
    const port = options.port ?? PREVIEW_PORT_DEFAULT;

    console.log(chalk.bold('\nMEMO DHF Preview\n'));

    // Load model
    const configPath = findConfigFile(cwd);
    if (!configPath) {
        console.error(chalk.red('No memo config found in current directory.'));
        process.exit(1);
    }

    let loaded: Awaited<ReturnType<typeof loadModel>> | null = null;
    let dhfConfig = loadDhfConfigV2(cwd);
    let reloadHash = Date.now().toString();

    async function refreshModel(): Promise<void> {
        try {
            // The export's own model, checks and standards report, so the two write the same document.
            const { model } = loaded = await loadModel();
            dhfConfig = loadDhfConfigV2(cwd);
            reloadHash = Date.now().toString();
            console.log(chalk.gray(`  Model refreshed: ${model.elements.size} elements`));
        } catch (err) {
            console.error(chalk.red(`  Model refresh failed: ${err instanceof Error ? err.message : err}`));
        }
    }

    await refreshModel();

    const dhfDir = resolve(cwd, 'dhf');

    // Watch for changes
    const watchDirs = [dhfDir, cwd].filter(d => existsSync(d));
    for (const dir of watchDirs) {
        try {
            watch(dir, { recursive: true }, (_evt, filename) => {
                if (!filename) return;
                if (filename.endsWith('.sysml') || filename.endsWith('.yaml') || filename.endsWith('.yml') || filename.endsWith('.md')) {
                    refreshModel();
                }
            });
        } catch { /* watch not available on all platforms */ }
    }

    const server = createServer(async (req, res) => {
        if (refuseForeign(req, res)) return;
        const url = req.url ?? '/';

        // Live reload hash endpoint
        if (url === '/__memo_reload') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ hash: reloadHash }));
            return;
        }

        const files = existsSync(dhfDir) ? findDhfFiles(dhfDir) : [];
        const send = (status: number, html: string) => {
            res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(html);
        };

        // A document, as `export dhf --format html` writes it
        if (url.startsWith('/doc/')) {
            const file = files.find(f => f.id === decodeURIComponent(url.slice(5)));
            if (!file) return send(404, page('Not found', '<h1>Document not found</h1><p><a href="/">All documents</a></p>'));
            try {
                if (!loaded) throw new Error('The model did not load. The terminal says why.');
                const extraMeta = documentMeta(cwd);
                const { markdown } = await compileMarkdownContent({
                    content: readFileSync(file.path, 'utf8'), ctx: loaded.queryCtx, config: dhfConfig ?? {}, extraMeta,
                });
                const { content } = await getPlugin('html')!.render(documentIr(markdown, file.id, file.title, extraMeta));
                send(200, content.toString().replace(/<\/body>/, () => `<p><a href="/">All documents</a></p>${RELOAD}</body>`));
            } catch (err) {
                send(500, page('Error', `<h1>${escapeHtml(file.title)}</h1><pre>${escapeHtml(err instanceof Error ? err.message : String(err))}</pre><p><a href="/">All documents</a></p>`));
            }
            return;
        }

        // Index
        if (url === '/' || url === '/index.html') {
            const settings = documentMeta(cwd);
            const product = String(dhfConfig?.project?.product ?? (settings.product || 'MEMO Project'));
            const rows = files.map(f => `<tr><td><a href="/doc/${encodeURIComponent(f.id)}">${escapeHtml(f.title)}</a></td><td>${escapeHtml(f.id)}</td></tr>`).join('\n');
            send(200, page(product, `
<h1>${escapeHtml(product)} — DHF Preview</h1>
<p>A change to a document or to the model shows here by itself.</p>
<table>
<thead><tr><th>Document</th><th>File</th></tr></thead>
<tbody>${rows || '<tr><td colspan="2">No documents in <code>dhf/</code>. Start one from a template on the Documents page of Architect.</td></tr>'}</tbody>
</table>`));
            return;
        }

        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not found');
    });

    // This machine only: the project's documents are nobody else's to see.
    await new Promise<void>((listening, failed) => {
        server.once('error', failed);
        server.listen(port, '127.0.0.1', () => listening());
    });
    const { port: bound } = server.address() as { port: number };
    console.log(chalk.green(`DHF preview running at http://127.0.0.1:${bound}`));
    console.log(chalk.gray('  Watching for model and document changes...\n'));
    console.log(chalk.gray('  Press Ctrl+C to stop\n'));
    return server;
}
