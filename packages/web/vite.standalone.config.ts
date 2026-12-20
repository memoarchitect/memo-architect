// ─── Standalone (single-file) client build ───────────────────────────────────
//
// Produces `dist-standalone/index.html` and nothing else: one HTML file that a
// user can double-click, mail, or drop on a share, with no server involved.
//
// The ordinary build cannot be opened that way, and two independent things stop
// it. Its asset URLs are absolute (`/assets/…`), which under `file://` means the
// root of the disk. And even with the paths fixed, a `file://` page has a null
// origin, so every `import` in a module graph is a cross-origin fetch that
// Chrome refuses. Only a build with nothing left to fetch survives, which is
// what the overrides below are for:
//
//   inlineDynamicImports  collapses the 47 route chunks into one, so the lazy
//                         `import()` calls resolve inside the bundle
//   manualChunks: none    required — vendor splitting contradicts the above
//   cssCodeSplit: false   one stylesheet instead of per-chunk ones
//   assetsInlineLimit     every font and image becomes a data: URI
//
// Then `singleFileHtml` folds the emitted JS and CSS into the HTML and drops
// everything else from the bundle.
//
// The cost is honest and worth stating: nothing is lazy any more, so the whole
// application parses at open. Prefer the ordinary build when a server exists.
// ─────────────────────────────────────────────────────────────────────────────

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { singleFileHtml } from './single-file-html';
import base from './vite.config';

/** Files in `public/`, which Vite copies verbatim and never inlines. */
const PUBLIC_ASSETS = ['favicon.svg', 'logo.png', 'memo-top.png'] as const;

const MIME: Record<string, string> = {
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
};

function dataUri(name: string): string {
    const path = fileURLToPath(new URL(`./public/${name}`, import.meta.url));
    const mime = MIME[name.slice(name.lastIndexOf('.'))] ?? 'application/octet-stream';
    return `data:${mime};base64,${readFileSync(path).toString('base64')}`;
}

export default defineConfig({
    ...base,
    // `public/` is inlined by hand above; copying it as well would leave files
    // beside a distribution whose whole point is that there are none.
    publicDir: false,
    plugins: [...(Array.isArray(base.plugins) ? base.plugins : []), singleFileHtml({
        // `/logo.png` is written as an absolute URL in a dozen components, and
        // rewriting each occurrence would paste the same 700 KB image a dozen times.
        assets: Object.fromEntries(PUBLIC_ASSETS.map(name => [`"/${name}"`, dataUri(name)])),
        html: html => html
            // The favicon and the web font are the last two network reads in
            // the document: one becomes a data: URI, the other cannot (a
            // font must be fetched), and a standalone file must not depend
            // on being online. Nunito is a brand nicety; the CSS already
            // names fallbacks.
            .replace(/<link[^>]+rel="icon"[^>]*>/, () => `<link rel="icon" type="image/svg+xml" href="${dataUri('favicon.svg')}">`)
            .replace(/<link[^>]+fonts\.(googleapis|gstatic)\.com[^>]*>/g, ''),
    })],
    resolve: {
        ...base.resolve,
        alias: {
            ...(base.resolve?.alias as Record<string, string>),
            // Removes the one asset a single file cannot carry: an ELK layout
            // worker, emitted from a `new URL(…, import.meta.url)` that survives
            // dead-code elimination.
            './elk-worker-factory': fileURLToPath(
                new URL('./src/diagram/providers/elk-worker-factory.standalone.ts', import.meta.url),
            ),
            // The routing worker is a second asset for the same reason.
            './route-worker-factory': fileURLToPath(
                new URL('./src/diagram/route-worker-factory.standalone.ts', import.meta.url),
            ),
        },
    },
    build: {
        ...base.build,
        outDir: '../../dist-standalone',
        emptyOutDir: true,
        cssCodeSplit: false,
        assetsInlineLimit: Number.MAX_SAFE_INTEGER,
        modulePreload: { polyfill: false },
        rollupOptions: {
            output: {
                inlineDynamicImports: true,
                manualChunks: undefined,
            },
        },
    },
});
