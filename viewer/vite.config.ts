// ─── Viewer build ─────────────────────────────────────────────────────────────
//
// The viewer is written as small modules under `src/` and shipped as one file,
// `dist-viewer/index.html`, which `view` copies beside the exported models. It
// must open from disk, so the modules and the stylesheet are folded into the
// page. `models/index.js` stays a separate classic script: `view` writes it per
// export, and it loads the models before the viewer's module runs.
//
// Nothing is minified, so the shipped page reads like its source.
// ─────────────────────────────────────────────────────────────────────────────

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createLogger, defineConfig } from 'vite';
import { singleFileHtml } from '../packages/web/single-file-html';

// Architect's canvas, built first by packages/web/vite.viewer-canvas.config.ts. A classic script, so it has set
// `window.MemoViewerCanvas` before the viewer's module runs. Escaped so nothing in it ends the script element.
const CANVAS = fileURLToPath(new URL('../dist-viewer-canvas/viewer-canvas.js', import.meta.url));
function canvasScript(): string {
    if (!existsSync(CANVAS)) throw new Error('The viewer canvas is not built. Run pnpm run build:viewer.');
    return readFileSync(CANVAS, 'utf8').replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
}

// Vite warns that it cannot bundle `models/index.js`; leaving it out of the bundle is the point.
const logger = createLogger();
const warn = logger.warn.bind(logger);
logger.warn = (message, options) => { if (!message.includes('models/index.js')) warn(message, options); };

export default defineConfig({
    root: fileURLToPath(new URL('.', import.meta.url)),
    base: './',
    publicDir: false,
    logLevel: 'warn',
    customLogger: logger,
    // No PostCSS: the stylesheet is plain CSS and is shipped as written.
    css: { postcss: {} },
    plugins: [singleFileHtml({
        html: html => html.replace('<script type="module">', () => `<script>${canvasScript()}</script>\n<script type="module">`),
    })],
    build: {
        outDir: '../dist-viewer',
        emptyOutDir: true,
        minify: false,
        cssMinify: false,
        cssCodeSplit: false,
        modulePreload: { polyfill: false },
        target: 'es2022',
        rollupOptions: { output: { inlineDynamicImports: true } },
    },
});
