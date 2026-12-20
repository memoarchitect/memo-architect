// ─── One-file HTML builds ─────────────────────────────────────────────────────
//
// Shared by the workbench's standalone build and the viewer build: both ship one
// HTML file that opens from disk. A `file://` page has a null origin, so every
// module it would fetch is a cross-origin request the browser refuses. Folding
// the bundle into the page leaves nothing to fetch.
// ─────────────────────────────────────────────────────────────────────────────

import type { Plugin } from 'vite';

export interface SingleFileHtmlOptions {
    /**
     * Literals in the script, such as `"/logo.png"`, each replaced by one
     * constant holding its data: URI. One `const` per asset keeps one copy
     * however many times the literal occurs.
     */
    assets?: Record<string, string>;
    /** Last rewrite of the page, after the bundle is in it, such as for its favicon or fonts. */
    html?: (html: string) => string;
}

/**
 * Fold the bundle into `index.html`.
 *
 * Runs in `generateBundle` rather than `transformIndexHtml` because it needs
 * the emitted chunk *contents*, and it deletes what it inlines so the output
 * directory holds a single file. Script and stylesheet tags that are not part
 * of the bundle, such as a page's own data script, stay where they are.
 */
export function singleFileHtml(options: SingleFileHtmlOptions = {}): Plugin {
    return {
        name: 'memo-single-file-html',
        enforce: 'post',
        generateBundle(_options, bundle) {
            const assetConsts: string[] = [];
            const substitutions: Array<[RegExp, string]> = [];
            Object.entries(options.assets ?? {}).forEach(([literal, uri], index) => {
                const identifier = `__memoAsset${index}`;
                assetConsts.push(`const ${identifier}=${JSON.stringify(uri)};`);
                substitutions.push([new RegExp(literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), identifier]);
            });

            let js = '';
            let css = '';
            let html = '';
            const inlined: string[] = [];
            for (const [fileName, output] of Object.entries(bundle)) {
                if (output.type === 'chunk' && output.isEntry) js = output.code;
                else if (fileName.endsWith('.css') && output.type === 'asset') css = String(output.source);
                else if (fileName === 'index.html' && output.type === 'asset') html = String(output.source);
                if (fileName !== 'index.html') { inlined.push(fileName); delete bundle[fileName]; }
            }
            if (!js) this.error('Single-file build produced no entry chunk to inline.');

            for (const [pattern, identifier] of substitutions) js = js.replace(pattern, identifier);

            // `__VITE_PRELOAD__` is the dependency list Vite substitutes into
            // each `__vitePreload` call, and it does that in a `generateBundle`
            // hook that runs after this one — so the token is still a bare
            // identifier here and the module throws a ReferenceError on load.
            // With dynamic imports inlined there is no chunk to preload, and
            // `__vitePreload` treats an undefined dependency list as "none".
            js = js.replace(/__VITE_PRELOAD__/g, 'void 0');

            // Emitted references to the files just inlined.
            const emitted = (url: string) => inlined.some(fileName => url.endsWith(fileName));
            html = html
                .replace(/<script[^>]+src="([^"]+)"[^>]*><\/script>/g, (tag, url: string) => emitted(url) ? '' : tag)
                .replace(/<link[^>]+href="([^"]+)"[^>]*>/g, (tag, url: string) => /rel="(stylesheet|modulepreload)"/.test(tag) && emitted(url) ? '' : tag);
            // Replacer functions, not replacement strings: `$&` and `` $` ``
            // occur in minified JS and in CSS, and as a replacement string
            // those are substitution patterns that would splice the
            // surrounding document into the code and break it.
            html = html.replace('</head>', () => `<style>${css}</style>\n</head>`);
            html = html.replace('</body>', () => `<script type="module">${assetConsts.join('')}${js}</script>\n</body>`);
            if (options.html) html = options.html(html);

            (bundle['index.html'] as { source: string }).source = html;
        },
    };
}
