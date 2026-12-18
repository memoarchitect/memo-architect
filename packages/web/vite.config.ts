import { fileURLToPath } from 'node:url';
import { defineConfig, searchForWorkspaceRoot } from 'vite';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { readFileSync, readdirSync, realpathSync } from 'node:fs';
import { createHash } from 'node:crypto';
const require = createRequire(import.meta.url);
import react from '@vitejs/plugin-react';

/**
 * A hash of every source file that can change how a diagram is arranged or routed. It changes when that code does
 * and not otherwise, so restarting the dev server or rebuilding unchanged code keeps the stored answers.
 */
function layoutCodeStamp(): string {
    const hash = createHash('sha256');
    const visit = (directory: string) => {
        for (const entry of readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
            const path = join(directory, entry.name);
            if (entry.isDirectory()) { if (entry.name !== '__tests__') visit(path); }
            else if (/\.tsx?$/.test(entry.name)) hash.update(entry.name).update(readFileSync(path));
        }
    };
    for (const folder of ['src/views', 'src/diagram']) visit(fileURLToPath(new URL(folder, import.meta.url)));
    hash.update(readFileSync(fileURLToPath(new URL('../../package.json', import.meta.url))));
    return hash.digest('hex').slice(0, 16);
}

export default defineConfig({
    // Exported sites can be mounted under a project subdirectory.
    base: './',
    root: fileURLToPath(new URL('.', import.meta.url)),
    plugins: [react()],
    // Identifies the layout code to the layout answers kept in the browser (`diagram/layout-answers.ts`): code that
    // arranges or routes differently must not read back answers another version stored.
    // The version of Architect itself, from its package.json, shown beside the logo in the top bar.
    define: {
        __LAYOUT_BUILD__: JSON.stringify(layoutCodeStamp()),
        __ARCHITECT_VERSION__: JSON.stringify(JSON.parse(readFileSync(fileURLToPath(new URL('../../package.json', import.meta.url)), 'utf8')).version),
    },
    // The local memo-meta workspace links Architect beside the ontology and
    // tools packages. Force peer dependencies such as ReactFlow to share the
    // app's React instance even when Vite itself resolves from the workspace
    // root; two React copies make diagram routes fail with an invalid hook call.
    resolve: {
        dedupe: ['react', 'react-dom'],
        alias: {
            '@': fileURLToPath(new URL('./src', import.meta.url)),
            // Architect's engine, beside the web app in this package: what the pages read of MEMO Tools and the workbench.
            '@engine': fileURLToPath(new URL('../../src/engine', import.meta.url)),
        },
    },
    server: {
        port: 3000,
        // pnpm can hoist the worker above Architect's own workspace boundary.
        // Permit that dependency explicitly so ELK workers load in worktrees.
        // The ontology's `?raw` templates need the same when it is linked to a checkout.
        fs: {
            allow: [
                searchForWorkspaceRoot(fileURLToPath(new URL('.', import.meta.url))),
                dirname(require.resolve('elkjs/package.json')),
                realpathSync(fileURLToPath(new URL('../../node_modules/@memoarchitect/ontology', import.meta.url))),
            ],
        },
        watch: {
            // Model source is NOT application source (design section 13.2).
            //
            // A model save must never trigger HMR, a route replacement, or a
            // React remount: the WebSocket revision updates the affected stores
            // in place, and a Vite reload on top of it would throw away the
            // user's route, selection, drawing mode, and unsaved form state for
            // a change the app already handled.
            //
            // Vite's root is `packages/web`, so a project outside it is not
            // watched anyway. These patterns matter for the memo-meta
            // workspace, where the ontology and a project can sit inside the
            // watched tree, and they state the rule explicitly rather than
            // leaving it to a directory layout that could change.
            ignored: [
                '**/model/catalog/**',
                '**/*.sysml',
                '**/.memo/**',
                '**/memo.lock.yaml',
                // Files the server itself writes while the app is open: ids on
                // first open and preferences. A diagram's layout is written into
                // its view's `.sysml`, which is ignored above.
                '**/memo.identity.yaml',
                '**/memo.user.yaml',
            ],
        },
    },
    build: {
        outDir: '../../dist',
        emptyOutDir: true,
        rollupOptions: {
            output: {
                manualChunks: {
                    // Split heavy dependencies into separate chunks
                    'react-vendor': ['react', 'react-dom'],
                    'reactflow': ['@xyflow/react'],
                    // The exact module the app imports, not the package name.
                    // Bare 'elkjs' resolves to lib/main (elk-api), which nothing
                    // imports and which requires 'web-worker' — a Node-only
                    // optional dependency that is not installed. Rollup left it
                    // as a bare `import "web-worker"` in the chunk, and since the
                    // diagram bundles depend on it statically, the browser threw
                    // on an unresolvable specifier and every diagram route
                    // rendered blank.
                    'elk': ['elkjs/lib/elk.bundled.js'],
                    'zustand': ['zustand'],
                },
            },
        },
    },
});
