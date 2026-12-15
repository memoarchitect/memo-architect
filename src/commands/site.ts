// `memo-architect site`: build a 100% static MEMO dashboard site for GitHub Pages
// (or any static host such as AWS S3 + CloudFront).
//
// For a single project:
//   <out>/index.html       MEMO-styled static dashboard (Architect, Viewer, REPL)
//   <out>/architect/       Standalone read-only MEMO Architect
//   <out>/viewer/          Dedicated book viewer
//   <out>/repl/            Static browser-side SysML Query REPL
//
// For multiple projects (e.g., Robotics or `--examples` for all built-in ontology examples):
//   <out>/index.html       MEMO-styled multi-model catalog dashboard with search
//   <out>/models/<slug>/architect/
//   <out>/models/<slug>/repl/
//   <out>/viewer/          Unified multi-model book viewer

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, resolve } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { architectBuildCommand } from './build.js';
import { exportStaticRepl, type ExportStaticReplResult } from './repl.js';
import { architectViewCommand } from './view.js';
import type { FeatureGrants } from '../feature-grants.js';

const require = createRequire(import.meta.url);

export interface SiteModelEntry {
    slug: string;
    name: string;
    description: string;
    elements: number;
    relationships: number;
    errors: number;
    warnings: number;
    overallCompleteness: number;
    architectHref: string;
    viewerHref: string;
    replHref: string;
}

export interface SiteRenderOptions {
    title: string;
    subtitle: string;
    repoUrl?: string;
    version: string;
    models: SiteModelEntry[];
}

function escapeHtml(text: string): string {
    return text.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] ?? c));
}

function readModelMeta(projectRoot: string): { name: string; description: string } {
    for (const file of ['memo.package.yaml', 'memo.config.yaml']) {
        const full = resolve(projectRoot, file);
        if (!existsSync(full)) continue;
        try {
            const parsed = parseYaml(readFileSync(full, 'utf-8')) as Record<string, unknown> | null;
            const name = (typeof parsed?.modelName === 'string' && parsed.modelName.trim())
                || (typeof parsed?.name === 'string' && parsed.name.trim())
                || basename(projectRoot);
            const description = typeof parsed?.description === 'string' ? parsed.description.trim() : '';
            return { name, description };
        } catch {
            // fall through
        }
    }
    return { name: basename(projectRoot), description: '' };
}

function toSlug(raw: string): string {
    return raw.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'model';
}

/** Discover all bundled example project directories inside `@memoarchitect/ontology/examples/`. */
export function discoverBundledExampleDirs(): string[] {
    const ontologyRoot = dirname(require.resolve('@memoarchitect/ontology/package.json'));
    const examplesRoot = resolve(ontologyRoot, 'examples');
    if (!existsSync(examplesRoot)) return [];
    return readdirSync(examplesRoot, { withFileTypes: true })
        .filter(d => d.isDirectory())
        .map(d => resolve(examplesRoot, d.name))
        .filter(dir => existsSync(resolve(dir, 'memo.package.yaml')) || existsSync(resolve(dir, 'memo.config.yaml')))
        .sort((a, b) => basename(a).localeCompare(basename(b)));
}

/** Render the MEMO-styled static dashboard HTML (single-model or multi-model catalog). */
export function renderStaticSiteHtml(opts: SiteRenderOptions): string {
    const totalElements = opts.models.reduce((sum, m) => sum + m.elements, 0);
    const totalRelationships = opts.models.reduce((sum, m) => sum + m.relationships, 0);
    const isSingle = opts.models.length === 1;
    const single = isSingle ? opts.models[0] : undefined;

    const singleCardsHtml = single ? `
  <section>
    <div class="section-head">
      <h2>Explore this model</h2>
      <span class="section-note">100% static &amp; read-only — runs directly in your browser</span>
    </div>
    <div class="art-grid">
      <div class="ui-art-card">
        <div class="ui-art-top ui-tone-0">
          <span class="ui-art-badge ui-tone-0" style="background:#fff;">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>
          </span>
          <span class="status-pill status-pill--mint">Read-only</span>
        </div>
        <div class="ui-art-body">
          <span class="ui-art-kicker">MEMO Architect</span>
          <h3 class="ui-art-title">Open in Architect</h3>
          <p class="ui-art-desc">Full interactive workbench: BDD/IBD/action/sequence/state diagrams, traceability matrices, DSM, and DHF documents.</p>
          <div class="ui-art-actions">
            <a class="btn btn--primary" href="${escapeHtml(single.architectHref)}">Open Architect</a>
          </div>
        </div>
      </div>

      <div class="ui-art-card">
        <div class="ui-art-top ui-tone-2">
          <span class="ui-art-badge ui-tone-2" style="background:#fff;">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>
          </span>
          <span class="status-pill">Book view</span>
        </div>
        <div class="ui-art-body">
          <span class="ui-art-kicker">Dedicated Viewer</span>
          <h3 class="ui-art-title">Read in the Viewer</h3>
          <p class="ui-art-desc">The model written out as a book: chapters from viewpoints, a page per view with its diagram, search, and plain-text explanations.</p>
          <div class="ui-art-actions">
            <a class="btn btn--primary" href="${escapeHtml(single.viewerHref)}">Open Viewer</a>
          </div>
        </div>
      </div>

      <div class="ui-art-card">
        <div class="ui-art-top ui-tone-4">
          <span class="ui-art-badge ui-tone-4" style="background:#fff;">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>
          </span>
          <span class="status-pill">Interactive</span>
        </div>
        <div class="ui-art-body">
          <span class="ui-art-kicker">SysML Query REPL</span>
          <h3 class="ui-art-title">Query the Model</h3>
          <p class="ui-art-desc">Run <code>/summary</code>, <code>/trace</code>, <code>/find</code>, MEMO Query DSL (<code>kind: Hazard</code>), and JavaScript expressions right in the browser.</p>
          <div class="ui-art-actions">
            <a class="btn btn--primary" href="${escapeHtml(single.replHref)}">Open Query REPL</a>
          </div>
        </div>
      </div>
    </div>
  </section>` : `
  <section>
    <div class="section-head">
      <h2>Models (${opts.models.length})</h2>
      ${opts.models.length > 3 ? '<input id="model-filter" class="filter-input" type="search" placeholder="Filter models…" aria-label="Filter models">' : '<span class="section-note">Open any model in Architect, the Book Viewer, or the Query REPL</span>'}
    </div>
    <div class="catalog-grid" id="catalog-grid">
      ${opts.models.map((m, idx) => {
        const tone = `ui-tone-${idx % 5}`;
        return `<article class="model-card" data-search="${escapeHtml((m.name + ' ' + m.slug + ' ' + m.description).toLowerCase())}">
        <div class="model-card-top ${tone}">
          <span class="model-slug">${escapeHtml(m.slug)}</span>
          <span class="status-pill status-pill--mint">${m.overallCompleteness}% complete</span>
        </div>
        <div class="model-card-body">
          <h3>${escapeHtml(m.name)}</h3>
          <p class="model-desc">${escapeHtml(m.description || 'MEMO SysML v2 reference model.')}</p>
          <div class="model-metrics">
            <span><strong>${m.elements}</strong> elements</span>
            <span><strong>${m.relationships}</strong> relations</span>
            <span><strong>${m.errors}</strong>E / <strong>${m.warnings}</strong>W</span>
          </div>
          <div class="ui-art-actions">
            <a class="btn btn--primary btn--sm" href="${escapeHtml(m.architectHref)}">Architect</a>
            <a class="btn btn--sm" href="${escapeHtml(m.viewerHref)}">Viewer</a>
            <a class="btn btn--sm" href="${escapeHtml(m.replHref)}">REPL</a>
          </div>
        </div>
      </article>`;
      }).join('\n')}
    </div>
  </section>`;

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(opts.title)} — MEMO Architect</title>
<style>
  :root {
    --ink: #0b1e2d; --ink-2: #12324a; --mint: #2dd4a8; --mint-deep: #0b9e78; --mint-soft: #e6f8f2;
    --bg: #f5f7fa; --card: #ffffff; --border: #ebeef2; --muted: #5c7188; --faint: #8ca0b1;
    --shadow: 0 1px 2px rgba(11,30,45,.05), 0 4px 14px rgba(11,30,45,.04);
    --shadow-hover: 0 14px 30px -12px rgba(11,30,45,.24);
    --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  }
  * { box-sizing: border-box; }
  body { margin: 0; font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif; color: var(--ink); background: var(--bg); -webkit-font-smoothing: antialiased; }
  .topbar { background: var(--ink); color: #fff; border-bottom: 1px solid rgba(255,255,255,.08); }
  .topbar-inner { max-width: 1120px; margin: 0 auto; height: 56px; padding: 0 24px; display: flex; align-items: center; justify-content: space-between; gap: 16px; }
  .brand-lockup { display: flex; align-items: center; gap: 11px; text-decoration: none; color: #fff; }
  .brand-lockup strong { font-size: 15px; font-weight: 700; }
  .brand-lockup span { font-size: 11.5px; font-weight: 700; letter-spacing: .07em; text-transform: uppercase; color: var(--mint); }
  .top-links { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .top-link { color: #c5d1db; text-decoration: none; font-size: 12.5px; font-weight: 500; padding: 5px 10px; border-radius: 999px; }
  .top-link:hover { background: rgba(255,255,255,.08); color: #fff; }
  .nav-pill { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px; font-size: 12px; color: #bff6e6; background: rgba(45,212,168,.14); border: 1px solid rgba(45,212,168,.3); }
  main { max-width: 1120px; margin: 0 auto; padding: 30px 24px 64px; display: flex; flex-direction: column; gap: 30px; }
  .hd-eyebrow { font-size: 11.5px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--mint-deep); margin: 0 0 4px; }
  .hd-title { font-size: 32px; font-weight: 750; letter-spacing: -.025em; line-height: 1.15; margin: 0; color: var(--ink); }
  .hd-subtitle { margin: 8px 0 0; font-size: 14.5px; color: var(--muted); max-width: 72ch; }
  .hd-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin-top: 20px; }
  .hd-stat { display: flex; flex-direction: column; gap: 4px; padding: 16px 18px; border: 1px solid var(--border); border-radius: 16px; background: var(--card); box-shadow: var(--shadow); }
  .hd-stat-label { font-size: 12px; font-weight: 600; color: var(--muted); }
  .hd-stat-value { font-size: 24px; font-weight: 750; letter-spacing: -.02em; color: var(--ink); font-variant-numeric: tabular-nums; }
  .hd-stat-value--mint { color: var(--mint-deep); }
  .hd-stat-note { font-size: 11.5px; color: var(--faint); }
  .section-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
  .section-head h2 { margin: 0; font-size: 17px; font-weight: 700; }
  .section-note { font-size: 12.5px; color: var(--faint); }
  .filter-input { height: 34px; padding: 0 12px; border-radius: 10px; border: 1px solid #dce3eb; background: #fff; color: var(--ink); font: inherit; min-width: 240px; }
  .ui-tone-0 { background: #e6f8f2; color: #0b9e78; }
  .ui-tone-1 { background: #eaf2ff; color: #3b7dd8; }
  .ui-tone-2 { background: #f2eeff; color: #7c5cd6; }
  .ui-tone-3 { background: #fff3e3; color: #c77a12; }
  .ui-tone-4 { background: #e8f5fb; color: #0e7490; }
  .art-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px; }
  .ui-art-card { display: flex; flex-direction: column; border: 1px solid var(--border); border-radius: 18px; background: var(--card); box-shadow: var(--shadow); overflow: hidden; transition: transform .18s ease, box-shadow .18s ease; }
  .ui-art-card:hover { transform: translateY(-3px); box-shadow: var(--shadow-hover); }
  .ui-art-top { height: 86px; display: flex; align-items: flex-end; justify-content: space-between; padding: 12px 14px; background-image: linear-gradient(135deg, transparent 0%, rgba(255,255,255,.82) 92%); }
  .ui-art-badge { width: 44px; height: 44px; border-radius: 12px; display: inline-flex; align-items: center; justify-content: center; box-shadow: 0 3px 10px rgba(11,30,45,.1); }
  .ui-art-body { flex: 1; display: flex; flex-direction: column; gap: 6px; padding: 14px 16px 16px; }
  .ui-art-kicker { font-family: var(--mono); font-size: 11px; color: var(--faint); }
  .ui-art-title { margin: 0; font-size: 17px; font-weight: 700; }
  .ui-art-desc { margin: 0; font-size: 13px; color: var(--muted); flex: 1; }
  .ui-art-desc code { font-family: var(--mono); font-size: 12px; background: #f1f5f9; padding: 1px 5px; border-radius: 4px; }
  .ui-art-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
  .catalog-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 14px; }
  .model-card { display: flex; flex-direction: column; border: 1px solid var(--border); border-radius: 16px; background: var(--card); box-shadow: var(--shadow); overflow: hidden; transition: transform .16s ease, box-shadow .16s ease; }
  .model-card:hover { transform: translateY(-2px); box-shadow: var(--shadow-hover); }
  .model-card-top { padding: 11px 14px; display: flex; align-items: center; justify-content: space-between; gap: 8px; background-image: linear-gradient(135deg, transparent 0%, rgba(255,255,255,.78) 92%); }
  .model-slug { font-family: var(--mono); font-size: 11.5px; font-weight: 700; }
  .model-card-body { flex: 1; padding: 14px 16px 16px; display: flex; flex-direction: column; gap: 8px; }
  .model-card-body h3 { margin: 0; font-size: 16px; font-weight: 700; }
  .model-desc { margin: 0; font-size: 13px; color: var(--muted); flex: 1; }
  .model-metrics { display: flex; flex-wrap: wrap; gap: 12px; font-size: 12px; color: var(--faint); }
  .model-metrics strong { color: var(--ink); font-variant-numeric: tabular-nums; }
  .btn { display: inline-flex; align-items: center; justify-content: center; height: 34px; padding: 0 15px; border-radius: 999px; border: 1px solid var(--border); background: #fff; color: var(--ink); font: inherit; font-size: 13px; font-weight: 600; text-decoration: none; cursor: pointer; }
  .btn:hover { background: #f3f6f9; border-color: #d3dce6; }
  .btn--primary { background: var(--ink); border-color: var(--ink); color: #fff; }
  .btn--primary:hover { background: var(--ink-2); border-color: var(--ink-2); }
  .btn--sm { height: 30px; padding: 0 12px; font-size: 12.5px; }
  .status-pill { display: inline-flex; align-items: center; padding: 3px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 650; background: #eef2f5; color: var(--muted); }
  .status-pill--mint { background: var(--mint-soft); color: var(--mint-deep); }
  footer { margin-top: 12px; padding-top: 18px; border-top: 1px solid var(--border); display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px; font-size: 12.5px; color: var(--faint); }
  footer a { color: var(--mint-deep); text-decoration: none; font-weight: 500; }
  footer a:hover { text-decoration: underline; }
</style>
</head>
<body>
<header class="topbar">
  <div class="topbar-inner">
    <a class="brand-lockup" href="https://memoarchitect.com/">
      <svg width="28" height="26" viewBox="0 0 44 40" fill="none" aria-hidden="true">
        <rect x="3" y="3" width="38" height="26" rx="13" ry="13" fill="#2DD4A8" fill-opacity="0.16" stroke="#2DD4A8" stroke-width="2.8"/>
        <path d="M12 29 Q10 37 8 38 Q14 35 18 29" fill="#2DD4A8" fill-opacity="0.16" stroke="#2DD4A8" stroke-width="2.8" stroke-linejoin="round"/>
        <circle cx="15" cy="16" r="2.4" fill="#2DD4A8"/>
        <circle cx="22" cy="16" r="2.4" fill="#2DD4A8"/>
        <circle cx="29" cy="16" r="2.4" fill="#2DD4A8"/>
      </svg>
      <strong>MEMO Architect</strong>
      <span>Published Model</span>
    </a>
    <nav class="top-links">
      <a class="top-link" href="https://memoarchitect.com/memo-gpca-example/">GPCA</a>
      <a class="top-link" href="https://memoarchitect.com/memo-surgical-robotics-example/">Robotics</a>
      <a class="top-link" href="https://memoarchitect.com/examples/">Examples</a>
      <a class="top-link" href="https://memoarchitect.com/memo-architect/">Docs</a>
      <span class="nav-pill">v${escapeHtml(opts.version)}</span>
    </nav>
  </div>
</header>

<main>
  <section class="hd-hero">
    <p class="hd-eyebrow">MEMO SysML v2 · Static Dashboard</p>
    <h1 class="hd-title">${escapeHtml(opts.title)}</h1>
    ${opts.subtitle ? `<p class="hd-subtitle">${escapeHtml(opts.subtitle)}</p>` : ''}
    <div class="hd-stats">
      <div class="hd-stat"><span class="hd-stat-label">Models</span><span class="hd-stat-value hd-stat-value--mint">${opts.models.length}</span><span class="hd-stat-note">Architect · Viewer · REPL</span></div>
      <div class="hd-stat"><span class="hd-stat-label">Elements</span><span class="hd-stat-value">${totalElements}</span><span class="hd-stat-note">Compiled SysML v2</span></div>
      <div class="hd-stat"><span class="hd-stat-label">Relationships</span><span class="hd-stat-value">${totalRelationships}</span><span class="hd-stat-note">Typed traceability links</span></div>
      ${single ? `<div class="hd-stat"><span class="hd-stat-label">Completeness</span><span class="hd-stat-value">${single.overallCompleteness}%</span><span class="hd-stat-note">${single.errors} errors · ${single.warnings} warnings</span></div>` : `<div class="hd-stat"><span class="hd-stat-label">Architect release</span><span class="hd-stat-value">v${escapeHtml(opts.version)}</span><span class="hd-stat-note">Auto-built on release</span></div>`}
    </div>
  </section>

  ${singleCardsHtml}

  <footer>
    <span>Built with <a href="https://memoarchitect.com/memo-architect/">MEMO Architect v${escapeHtml(opts.version)}</a>${opts.repoUrl ? ` · Source: <a href="${escapeHtml(opts.repoUrl)}">${escapeHtml(opts.repoUrl.replace(/^https?:\/\//, ''))}</a>` : ''}</span>
    <span>Read-only static snapshot — edit SysML source in Git</span>
  </footer>
</main>

<script>
const filterEl = document.getElementById('model-filter');
if (filterEl) {
  filterEl.addEventListener('input', () => {
    const q = filterEl.value.trim().toLowerCase();
    document.querySelectorAll('#catalog-grid .model-card').forEach(card => {
      card.style.display = !q || (card.dataset.search || '').includes(q) ? '' : 'none';
    });
  });
}
</script>
</body>
</html>
`;
}

export interface ArchitectSiteOptions {
    projects?: string[];
    examples?: boolean;
    output?: string;
    title?: string;
    subtitle?: string;
    repoUrl?: string;
    featureGrants?: FeatureGrants;
}

export async function architectSiteCommand(options: ArchitectSiteOptions): Promise<SiteModelEntry[]> {
    const { version } = require('../../package.json') as { version: string };
    const projectDirs = options.examples
        ? discoverBundledExampleDirs()
        : (options.projects?.length ? options.projects : [process.cwd()]).map(dir => resolve(dir));

    if (!projectDirs.length) {
        throw new Error(options.examples
            ? 'No bundled examples found in @memoarchitect/ontology.'
            : 'No project folders specified.');
    }

    const outDir = resolve(options.output || '_site');
    rmSync(outDir, { recursive: true, force: true });
    mkdirSync(outDir, { recursive: true });

    const isSingle = projectDirs.length === 1;
    const models: SiteModelEntry[] = [];
    const originalCwd = process.cwd();

    try {
        for (const dir of projectDirs) {
            const meta = readModelMeta(dir);
            const slug = toSlug(basename(dir));
            const archOut = isSingle ? resolve(outDir, 'architect') : resolve(outDir, 'models', slug, 'architect');
            const replOut = isSingle ? resolve(outDir, 'repl') : resolve(outDir, 'models', slug, 'repl');

            process.chdir(dir);
            await architectBuildCommand({ output: archOut, standalone: true, featureGrants: options.featureGrants });
            const replRes: ExportStaticReplResult = await exportStaticRepl({ outputDir: replOut, projectRoot: dir });

            models.push({
                slug,
                name: meta.name,
                description: meta.description,
                elements: replRes.elements,
                relationships: replRes.relationships,
                errors: replRes.errors,
                warnings: replRes.warnings,
                overallCompleteness: replRes.overallCompleteness,
                architectHref: isSingle ? 'architect/' : `models/${slug}/architect/`,
                viewerHref: 'viewer/',
                replHref: isSingle ? 'repl/' : `models/${slug}/repl/`,
            });
        }
    } finally {
        process.chdir(originalCwd);
    }

    // Export one unified companion book viewer covering all projects.
    await architectViewCommand({ projects: projectDirs, output: resolve(outDir, 'viewer') });

    const defaultTitle = options.examples
        ? 'MEMO Built-in Examples'
        : isSingle
            ? models[0].name
            : basename(originalCwd);
    const defaultSubtitle = options.examples
        ? 'Focused SysML v2 examples shipped inside @memoarchitect/ontology — open any example in read-only Architect, the Book Viewer, or the Query REPL.'
        : isSingle
            ? models[0].description
            : 'Published MEMO SysML v2 reference models.';

    const html = renderStaticSiteHtml({
        title: options.title || defaultTitle,
        subtitle: options.subtitle ?? defaultSubtitle,
        repoUrl: options.repoUrl,
        version,
        models,
    });
    writeFileSync(resolve(outDir, 'index.html'), html, 'utf-8');
    console.log(`Static MEMO site written to ${outDir} (${models.length} model(s): index.html, architect, viewer, repl).`);
    return models;
}
