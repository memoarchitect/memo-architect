// ─── DHF HTML Exporter ───────────────────────────────────────────────────────
//
// Renders Document IR to standalone HTML with embedded CSS.
// Supports redline markup for change tracking.
// ─────────────────────────────────────────────────────────────────────────────

import type { DhfExportPlugin, DhfExportResult } from '../export-plugin.js';
import type {
    DhfDocument, DhfDocumentSection, DhfBlock, DhfInline,
    DhfText, DhfXref, DhfTable, DhfList, DhfParagraph,
    DhfHeading, DhfBadge, DhfMetric, DhfMetricGroup, DhfProgress, DhfDivider,
} from '../document-ir.js';
import { DEFAULT_DOCUMENT_STYLE, formatHeaderBanner } from './docx-document.js';

function esc(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export class HtmlExportPlugin implements DhfExportPlugin {
    format = 'html' as const;
    extension = '.html';
    mimeType = 'text/html';

    async render(doc: DhfDocument): Promise<DhfExportResult> {
        const html = renderDocument(doc);
        return { format: 'html', content: html, extension: '.html', mimeType: 'text/html' };
    }
}

function renderDocument(doc: DhfDocument): string {
    const { frontmatter, sections } = doc;
    const date = new Date(frontmatter.generatedAt).toLocaleDateString('en-US', {
        year: 'numeric', month: 'long', day: 'numeric',
    });

    const banner = formatHeaderBanner(frontmatter);
    const fontFamily = frontmatter.style?.fontFamily?.trim() || DEFAULT_DOCUMENT_STYLE.fontFamily;
    const headingColor = `#${(frontmatter.style?.headingColor ?? DEFAULT_DOCUMENT_STYLE.headingColor).replace(/^#/, '')}`;
    const tableHeaderFill = `#${(frontmatter.style?.tableHeaderFill ?? DEFAULT_DOCUMENT_STYLE.tableHeaderFill).replace(/^#/, '')}`;
    const tableBorderColor = `#${(frontmatter.style?.tableBorderColor ?? DEFAULT_DOCUMENT_STYLE.tableBorderColor).replace(/^#/, '')}`;
    const chromeBorderColor = `#${(frontmatter.style?.chromeBorderColor ?? DEFAULT_DOCUMENT_STYLE.chromeBorderColor).replace(/^#/, '')}`;
    const headerLogo = frontmatter.compactLogo ?? frontmatter.logo;
    const logoHtml = headerLogo
        ? `<img class="chrome-logo" src="data:${esc(headerLogo.mime)};base64,${headerLogo.base64}" alt="Organization logo" />`
        : `<span class="chrome-org">${esc(frontmatter.organization?.trim() || 'MEMO')}</span>`;
    const org = frontmatter.organization || 'the organization';
    const confidentiality = frontmatter.confidentialityNotice?.trim()
        || `This document and all information contained herein is the sole property of ${org}. Any reproduction in whole or in part without written permission is prohibited.`;
    const uncontrolled = frontmatter.uncontrolledNotice?.trim()
        || 'This document is UNCONTROLLED in printed form.';

    let html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(frontmatter.title)} — ${esc(frontmatter.project || '')}</title>
${CSS}
<style>
  :root {
    --doc-font: '${esc(fontFamily)}', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    --doc-heading: ${esc(headingColor)};
    --doc-th-fill: ${esc(tableHeaderFill)};
    --doc-table-border: ${esc(tableBorderColor)};
    --doc-chrome-border: ${esc(chromeBorderColor)};
  }
</style>
</head>
<body>
<div class="container">
  <header class="doc-header">
    <div class="chrome-header">
      <div class="chrome-header-logo">${logoHtml}</div>
      <div class="chrome-header-title">${esc(banner)}</div>
    </div>
    <div class="meta">
      ${frontmatter.documentNumber ? `<span><strong>ID:</strong> ${esc(frontmatter.documentNumber)}</span>` : ''}
      ${frontmatter.revision || frontmatter.version ? `<span><strong>Rev:</strong> ${esc(frontmatter.revision || frontmatter.version || '')}</span>` : ''}
      ${frontmatter.authors && frontmatter.authors.length > 0 ? `<span><strong>Author:</strong> ${esc(frontmatter.authors.join(', '))}</span>` : ''}
      <span><strong>Date:</strong> ${esc(frontmatter.releaseDate || date)}</span>
    </div>
    ${frontmatter.standards && frontmatter.standards.length > 0 ? `
    <div class="standards">Standards: ${frontmatter.standards.map(s => esc(s)).join(', ')}</div>` : ''}
  </header>

  <nav class="toc">
    <h2>Table of Contents</h2>
    <ol>
      ${sections.map(s => `<li><a href="#${esc(s.id)}">${esc(s.title)}</a> ${renderStatusBadgeInline(s.status)}</li>`).join('\n      ')}
    </ol>
  </nav>
`;

    for (const section of sections) {
        html += `
  <section id="${esc(section.id)}" class="doc-section">
    <h2>${esc(section.title)} ${renderStatusBadgeInline(section.status)}</h2>
    ${section.blocks.map(renderBlock).join('\n    ')}
  </section>`;
    }

    // Footer with approvers
    html += `
  <footer class="doc-footer">`;

    if (frontmatter.approvers && frontmatter.approvers.length > 0) {
        html += `
    <h3>Approvals</h3>
    <table>
      <thead><tr><th>Name</th><th>Role</th><th>Date</th><th>Signature</th></tr></thead>
      <tbody>
        ${frontmatter.approvers.map(a => `<tr><td>${esc(a.name)}</td><td>${esc(a.role)}</td><td>${esc(a.date || '________')}</td><td>________________</td></tr>`).join('\n        ')}
      </tbody>
    </table>`;
    }

    html += `
    <div class="chrome-footer">
      <div class="chrome-footer-left">
        <div class="chrome-conf-head">SENSITIVE AND CONFIDENTIAL</div>
        <div>${esc(confidentiality)}</div>
      </div>
      <div class="chrome-footer-center">${esc(frontmatter.footerText?.trim() || '')}</div>
      <div class="chrome-footer-right">${esc(uncontrolled)}</div>
    </div>
    <div class="gen-info">Generated by MEMO Architect &middot; ${esc(frontmatter.generatedAt)}</div>
  </footer>
</div>
</body>
</html>`;

    return html;
}

function renderStatusBadgeInline(status?: string): string {
    if (!status) return '';
    const cls = status === 'complete' ? 'badge-ok' : status === 'partial' ? 'badge-warning' : 'badge-error';
    return `<span class="badge ${cls}">${esc(status)}</span>`;
}

function renderBlock(block: DhfBlock): string {
    switch (block.type) {
        case 'heading': return renderHeading(block);
        case 'paragraph': return renderParagraph(block);
        case 'table': return renderTable(block);
        case 'list': return renderList(block);
        case 'badge': return renderBadge(block);
        case 'metric': return renderMetric(block);
        case 'metric-group': return renderMetricGroup(block);
        case 'progress': return renderProgress(block);
        case 'image': return `<figure class="diagram"><img src="${esc(block.src)}" alt="${esc(block.alt)}"><figcaption>${esc(block.alt)}</figcaption></figure>`;
        case 'divider': return '<hr class="divider">';
        default: return '';
    }
}

function renderHeading(h: DhfHeading): string {
    const tag = `h${h.level}`;
    return `<${tag}${h.id ? ` id="${esc(h.id)}"` : ''}>${esc(h.text)}</${tag}>`;
}

function renderParagraph(p: DhfParagraph): string {
    const changeCls = p.change ? ` class="change-${p.change}"` : '';
    return `<p${changeCls}>${p.content.map(renderInline).join('')}</p>`;
}

function renderInline(inline: DhfInline): string {
    if (inline.type === 'text') return renderText(inline);
    if (inline.type === 'xref') return renderXref(inline);
    if (inline.type === 'badge') return `<span class="badge badge-${inline.variant}">${esc(inline.label)}</span>`;
    return '';
}

function renderText(t: DhfText): string {
    let s = esc(t.value);
    if (t.code) s = `<code>${s}</code>`;
    if (t.bold) s = `<strong>${s}</strong>`;
    if (t.italic) s = `<em>${s}</em>`;
    if (t.change === 'added') s = `<ins class="redline-add">${s}</ins>`;
    if (t.change === 'removed') s = `<del class="redline-del">${s}</del>`;
    return s;
}

function renderXref(x: DhfXref): string {
    return `<span class="xref" data-element-id="${esc(x.elementId)}" title="${esc(x.kind || '')}">${esc(x.label)}</span>`;
}

function renderTable(t: DhfTable): string {
    let html = '<table>';
    if (t.caption) html += `<caption>${esc(t.caption)}</caption>`;
    html += '<thead><tr>';
    for (const h of t.headers) {
        html += `<th>${h.content.map(renderInline).join('')}</th>`;
    }
    html += '</tr></thead><tbody>';
    for (const row of t.rows) {
        const changeCls = row.change ? ` class="change-${row.change}"` : '';
        html += `<tr${changeCls}>`;
        for (const cell of row.cells) {
            const tag = cell.header ? 'th' : 'td';
            const span = (cell.colSpan ? ` colspan="${cell.colSpan}"` : '')
                + (cell.rowSpan ? ` rowspan="${cell.rowSpan}"` : '');
            html += `<${tag}${span}>${cell.content.map(renderInline).join('')}</${tag}>`;
        }
        html += '</tr>';
    }
    html += '</tbody></table>';
    return html;
}

function renderList(l: DhfList): string {
    const tag = l.ordered ? 'ol' : 'ul';
    const items = l.items.map(item => `<li>${item.map(renderInline).join('')}</li>`).join('\n');
    return `<${tag}>${items}</${tag}>`;
}

function renderBadge(b: DhfBadge): string {
    return `<span class="badge badge-${b.variant}">${esc(b.label)}</span>`;
}

function renderMetric(m: DhfMetric): string {
    const variantCls = m.variant ? ` metric-${m.variant}` : '';
    return `<div class="metric${variantCls}">
    <div class="metric-value">${esc(String(m.value))}${m.unit ? `<span class="metric-unit">${esc(m.unit)}</span>` : ''}</div>
    <div class="metric-label">${esc(m.label)}</div>
  </div>`;
}

function renderMetricGroup(mg: DhfMetricGroup): string {
    return `<div class="metric-group">${mg.metrics.map(renderMetric).join('\n')}</div>`;
}

function renderProgress(p: DhfProgress): string {
    const rawPct = p.max > 0 ? Math.round(p.value / p.max * 100) : 0;
    const pct = Math.max(0, Math.min(100, rawPct));
    const color = p.color || (pct >= 80 ? '#10b981' : pct >= 50 ? '#d97706' : '#dc2626');
    return `<div class="progress-bar">
    <div class="progress-label">${esc(p.label)}: ${p.value}/${p.max} (${pct}%)</div>
    <div class="progress-track"><div class="progress-fill" style="width:${pct}%;background:${esc(color)}"></div></div>
  </div>`;
}

const CSS = `<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: var(--doc-font, Arial, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif); color: #111827; background: #fff; line-height: 1.5; font-size: 13.5px; }
  .container { max-width: 860px; margin: 0 auto; padding: 36px 40px; }
  .doc-header { margin-bottom: 24px; }
  .chrome-header { display: grid; grid-template-columns: 28% 72%; border: 1px solid var(--doc-chrome-border, #D1D5DB); margin-bottom: 12px; }
  .chrome-header-logo { display: flex; align-items: center; justify-content: center; padding: 12px 14px; border-right: 1px solid var(--doc-chrome-border, #D1D5DB); }
  .chrome-logo { max-height: 48px; max-width: 150px; object-fit: contain; }
  .chrome-org { font-size: 15px; font-weight: 700; color: var(--doc-heading, #2E5B88); }
  .chrome-header-title { display: flex; align-items: center; justify-content: center; padding: 12px 18px; font-size: 14px; font-weight: 500; text-align: center; color: #111827; }
  .meta { display: flex; flex-wrap: wrap; gap: 6px 16px; color: #4B5563; font-size: 12px; margin-top: 6px; }
  .standards { color: #6B7280; font-size: 12px; margin-top: 4px; font-style: italic; }
  .toc { background: #f8f9fa; border: 1px solid #e5e7eb; border-radius: 6px; padding: 14px 20px; margin-bottom: 24px; }
  .toc h2 { font-size: 13px; font-weight: 600; color: var(--doc-heading, #2E5B88); margin-bottom: 8px; }
  .toc ol { padding-left: 20px; font-size: 13px; }
  .toc li { margin: 3px 0; }
  .toc a { color: var(--doc-heading, #2E5B88); text-decoration: none; }
  .toc a:hover { text-decoration: underline; }
  .doc-section { margin-bottom: 26px; }
  .doc-section h2 { font-size: 17px; font-weight: 700; color: var(--doc-heading, #2E5B88); margin-bottom: 8px; }
  h3 { font-size: 14.5px; font-weight: 700; color: var(--doc-heading, #2E5B88); margin: 16px 0 6px; }
  h4 { font-size: 13.5px; font-weight: 700; color: var(--doc-heading, #2E5B88); margin: 12px 0 4px; }
  p { margin: 8px 0; }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; margin: 12px 0 16px; }
  th, td { padding: 6px 10px; border: 1px solid var(--doc-table-border, #4B5563); text-align: left; vertical-align: top; }
  th { background: var(--doc-th-fill, #C8C8C8); font-weight: 700; color: #111827; text-align: center; }
  caption { font-size: 12px; color: #6B7280; margin-bottom: 4px; text-align: left; font-style: italic; }
  .badge { display: inline-block; padding: 2px 8px; border-radius: 4px; font-size: 11px; font-weight: 600; }
  .badge-success, .badge-ok { background: #ecfdf5; color: #059669; }
  .badge-warning { background: #fffbeb; color: #d97706; }
  .badge-error { background: #fef2f2; color: #dc2626; }
  .badge-info { background: #eff6ff; color: #2563eb; }
  .badge-neutral { background: #f3f4f6; color: #6B7280; }
  .badge-partial { background: #fffbeb; color: #d97706; }
  .badge-empty { background: #fef2f2; color: #dc2626; }
  .badge-complete { background: #ecfdf5; color: #059669; }
  .xref { color: var(--doc-heading, #2E5B88); font-weight: 500; cursor: help; border-bottom: 1px dotted var(--doc-heading, #2E5B88); }
  .metric-group { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 12px; margin: 12px 0; }
  .metric { background: #f8f9fa; border: 1px solid #e5e7eb; border-radius: 8px; padding: 12px 16px; text-align: center; }
  .metric-value { font-size: 22px; font-weight: 700; color: var(--doc-heading, #2E5B88); }
  .metric-unit { font-size: 12px; color: #6B7280; margin-left: 2px; }
  .metric-label { font-size: 11px; color: #6B7280; margin-top: 2px; }
  .metric-success .metric-value { color: #059669; }
  .metric-warning .metric-value { color: #d97706; }
  .metric-error .metric-value { color: #dc2626; }
  .progress-bar { margin: 8px 0; }
  .progress-label { font-size: 12px; color: #374151; margin-bottom: 4px; }
  .progress-track { background: #e5e7eb; border-radius: 4px; height: 8px; overflow: hidden; }
  .progress-fill { height: 100%; border-radius: 4px; transition: width 0.3s; }
  .diagram { margin: 16px 0; text-align: center; }
  .diagram img { max-width: 100%; height: auto; }
  .diagram figcaption { color: #6b7280; font-size: 12px; margin-top: 4px; }
  .divider { border: none; border-top: 1px solid var(--doc-chrome-border, #D1D5DB); margin: 20px 0; }
  .redline-add { background: #dcfce7; color: #166534; text-decoration: none; }
  .redline-del { background: #fef2f2; color: #991b1b; text-decoration: line-through; }
  .change-added { background: #f0fdf4; }
  .change-removed { background: #fef2f2; text-decoration: line-through; }
  .doc-footer { margin-top: 36px; padding-top: 16px; border-top: 1px solid var(--doc-chrome-border, #D1D5DB); }
  .doc-footer h3 { font-size: 14px; margin-bottom: 10px; }
  .chrome-footer { display: grid; grid-template-columns: 38% 24% 38%; gap: 12px; margin-top: 18px; align-items: start; font-size: 11px; color: #4B5563; }
  .chrome-conf-head { font-weight: 700; color: #111827; font-size: 10px; margin-bottom: 2px; }
  .chrome-footer-left { font-size: 9.5px; line-height: 1.35; }
  .chrome-footer-center { text-align: center; font-size: 12px; color: #111827; }
  .chrome-footer-right { text-align: center; font-size: 11.5px; color: #111827; }
  .gen-info { color: #9ca3af; font-size: 10.5px; margin-top: 14px; }
  ul, ol { padding-left: 20px; margin: 8px 0; }
  li { margin: 4px 0; }
  code { background: #f3f4f6; padding: 1px 4px; border-radius: 3px; font-size: 12px; font-family: 'Courier New', monospace; }
  @media print {
    .container { max-width: 100%; padding: 20px; }
    .toc { break-after: page; }
    .doc-section { break-inside: avoid-page; }
    table { font-size: 10.5px; }
    th, td { padding: 4px 6px; }
    td { overflow-wrap: break-word; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; }
  }
</style>`;
