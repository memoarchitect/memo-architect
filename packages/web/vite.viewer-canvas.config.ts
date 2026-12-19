// ─── The canvas for the companion viewer ─────────────────────────────────────
//
// Builds `src/viewer-canvas/main.tsx` into one classic script,
// `dist-viewer-canvas/viewer-canvas.js`, which the viewer build folds into its
// page. It is the standalone build (one chunk, workers inlined) with the
// workbench's stylesheet moved into the script: the canvas adopts it in its
// shadow root, so none of it styles the viewer's page.
// ─────────────────────────────────────────────────────────────────────────────

import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import standalone from './vite.standalone.config';

/** Put the emitted CSS into the script as `__MEMO_CANVAS_CSS__`, scoped to the shadow host, and drop the file. */
function cssIntoScript(): Plugin {
    return {
        name: 'memo-canvas-css-into-script',
        enforce: 'post',
        generateBundle(_options, bundle) {
            let css = '';
            for (const [fileName, output] of Object.entries(bundle)) {
                if (fileName.endsWith('.css') && output.type === 'asset') { css += String(output.source); delete bundle[fileName]; }
            }
            // The workbench's document-level rules, read inside the canvas's own root.
            css = css.replace(/:root\b/g, ':host');
            for (const output of Object.values(bundle)) {
                if (output.type === 'chunk') output.code = output.code.replace(/__MEMO_CANVAS_CSS__/g, () => JSON.stringify(css));
            }
        },
    };
}

export default defineConfig({
    ...standalone,
    // A library build leaves `process.env.NODE_ENV` for a bundler that is not coming: React reads it.
    define: { ...standalone.define, 'process.env.NODE_ENV': JSON.stringify('production') },
    plugins: [...(standalone.plugins ?? []).filter(p => !(p && typeof p === 'object' && 'name' in p && p.name === 'memo-single-file-html')), cssIntoScript()],
    build: {
        ...standalone.build,
        outDir: '../../dist-viewer-canvas',
        emptyOutDir: true,
        lib: {
            entry: fileURLToPath(new URL('./src/viewer-canvas/main.tsx', import.meta.url)),
            formats: ['iife'],
            name: 'MemoViewerCanvasBundle',
            fileName: () => 'viewer-canvas.js',
        },
    },
});
