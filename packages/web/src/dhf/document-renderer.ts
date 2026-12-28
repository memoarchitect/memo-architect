// ─── DHF Document Renderer ────────────────────────────────────────────────────
//
// Renders a DHF document's markdown to HTML for the workbench preview and for
// export. Handles the memo directive set before markdown:
//
//   - {{project.*}}                → value from settings, or a red error badge
//   - {{ref:ID.attr}}              → element lookup in the live model
//   - {{include:...approval-block}} → rendered from per-doc authors/approvers
//   - other {{include}}/{{toc}}/{{glossary}} → grey placeholder ({{toc}} is
//     resolved to a real list when `resolveToc` is set, used on export)
//   - ```memo-query```             → live query against the model
//   - ```memo-script```            → placeholder (executed by the CLI on export)
//   - {{interfaces:A | B}}         → the interfaces between two parts (qualified ids), read from the model;
//     {{interfaces:A}} those across one part's boundary; a `| ports=Family` segment keeps one port family.
//     The shorthand of a ```memo-query``` block with `select: interfaces`; both are memo-tools'
//     `interfacesDocument`, the section `memo export dhf` writes too
//   - {{diagram:ref [height=px]}}   → live, read-only diagram embed (preview)
//   - {{widget:name}}              → live dashboard widget (preview)
//   - {{model.name|elements|relationships|views|viewpoints}} → live value, inline
//
// Embeds are emitted as one renderer-neutral marker; the React side splits the
// HTML on EMBED_MARKER_RE and mounts live content in each gap. Dashboards
// (plans/memo-custom-dashboards.md) and DHF documents share this one dialect.
//
// The markdown pass is a small block parser (headings, tables, lists, quotes,
// code fences, paragraphs). Raw HTML lines pass through untouched so directive
// output survives. Styling lives in document-theme.ts, not here.
// ─────────────────────────────────────────────────────────────────────────────

import { columnCell, columnLabel } from './query-columns';
import { documentRows } from './query-context';
import { enumInWords, exchangesDocument, executeQuery, groupRows, selectsExchanges, validateExchangesSpec, interfacesDocument, interfacesLayout, parseColumn, parseInterfacesDirective, parseMemoQuery, renderGraphQuery, selectsGraph, resolveColumns, rowField, type QueryRow, type InterfacesLayout, type InterfacesQuery, type MemoModelDTO } from '@engine/browser';
import type { DhfSettings, DhfDoc } from '../store/model-store';
import { effectiveVersion, effectiveProductName, resolveDocumentSystem } from './document-chrome';
import { extractFrontmatterScalar } from './template-utils';
import {
    diagramDrawsPicture, diagramEmbedFromDirective, diagramTextMarkdown, parseDiagramQuery, resolveDiagramRef, splitDirectiveOptions,
    type DiagramEmbed, type DiagramEmbedReading,
} from '@engine/browser';

export interface RenderOptions {
    /** Replace {{toc}} with a generated table of contents (export) instead of a placeholder (preview) */
    resolveToc?: boolean;
    /**
     * How {{diagram:…}} and {{widget:…}} render: 'marker' (default) emits an
     * empty `.memo-doc-embed` div the preview replaces with live content;
     * 'note' emits a static reference note (export).
     */
    diagrams?: 'marker' | 'note';
    /**
     * On screen only: an interfaces section describes at most this many interfaces, and says how many more an export
     * writes. A part high in a model crosses thousands, which a preview has no use for and a browser draws slowly.
     * Absent (every export), the section is whole.
     */
    previewLimit?: number;
}

/** The rows of a query table shown on screen; the export writes them all. */
const PREVIEW_ROWS = 10;

/** The on-screen cap on an interfaces section (`RenderOptions.previewLimit`), for the Interfaces page and the workbench. */
export const INTERFACES_PREVIEW_LIMIT = 150;

/**
 * Marker element the preview splits on to mount live embeds. The single
 * capture group holds the escaped embed spec, e.g. `diagram:PumpIbd height=520`.
 */
export const EMBED_MARKER_RE = /<div class="memo-doc-embed" data-embed="([^"]*)"><\/div>/;

export interface EmbedSpec {
    kind: 'diagram' | 'widget';
    /** Diagram reference (id, short id or name) or widget name */
    ref: string;
    /** Trailing `key=value` tokens */
    options: Record<string, string>;
}

function unescapeHtml(s: string): string {
    return s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

/** Parse a captured marker spec back into its parts. */
export function parseEmbedSpec(raw: string): EmbedSpec | null {
    const spec = unescapeHtml(raw);
    const colon = spec.indexOf(':');
    if (colon < 0) return null;
    const kind = spec.slice(0, colon);
    if (kind !== 'diagram' && kind !== 'widget') return null;
    const { ref, options } = splitDirectiveOptions(spec.slice(colon + 1));
    return ref ? { kind, ref, options } : null;
}

function embedMarker(kind: EmbedSpec['kind'], body: string): string {
    return `<div class="memo-doc-embed" data-embed="${escapeHtml(`${kind}:${body.trim()}`)}"></div>`;
}

/** The live embed's marker body: the ref and what the canvas reads (caption, height). */
function diagramMarkerBody(embed: DiagramEmbed): string {
    return [embed.ref, embed.caption ? '' : 'caption=false', embed.height ? `height=${Math.round(embed.height)}` : '']
        .filter(Boolean).join(' ');
}

export function escapeHtml(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ─── Directive resolution ────────────────────────────────────────────────────

/** Render authors/approvers list as HTML table rows */
function renderPersonRows(raw: string, role: 'Author' | 'Approver'): string {
    const entries = raw.split('\n').map(l => l.trim()).filter(Boolean);
    if (entries.length === 0) {
        return `<tr><td colspan="4" style="color:#9CA3AF;font-style:italic">No ${role.toLowerCase()}s defined</td></tr>`;
    }
    return entries.map(entry => {
        const [name = '', roleStr = ''] = entry.split('|').map(s => s.trim());
        return `<tr><td>${escapeHtml(name)}</td><td>${escapeHtml(roleStr || role)}</td><td style="color:#9CA3AF">—</td><td style="color:#9CA3AF">—</td></tr>`;
    }).join('');
}

function renderApprovalBlock(doc: DhfDoc): string {
    const hasAuthors = doc.authors.trim().length > 0;
    const hasApprovers = doc.approvers.trim().length > 0;
    const head = '<thead><tr><th>Name</th><th>Role</th><th>Signature</th><th>Date</th></tr></thead>';
    return `
<h2>Authors</h2>
<table>${head}<tbody>${renderPersonRows(doc.authors, 'Author')}</tbody></table>
${!hasAuthors ? '<p style="font-size:11px;color:#dc2626">⚠ No authors set — open Document Properties to add authors.</p>' : ''}
<h2>Approvers</h2>
<table>${head}<tbody>${renderPersonRows(doc.approvers, 'Approver')}</tbody></table>
${!hasApprovers ? '<p style="font-size:11px;color:#dc2626">⚠ No approvers set — open Document Properties to add approvers.</p>' : ''}`;
}

/**
 * The interfaces a directive asks for, as the Markdown the interfaces document writes (memo-tools,
 * `interfacesDocument`): the same section a `select: interfaces` block and `memo export dhf` produce.
 */
/**
 * The interfaces section, written once per model and question. A document re-renders on every keystroke, and the
 * section of a part high in a model walks hundreds of interfaces; the model object is replaced when it is rebuilt.
 */
const interfacesCache = new WeakMap<MemoModelDTO, Map<string, ReturnType<typeof interfacesDocument>>>();
function cachedInterfacesDocument(model: MemoModelDTO, query: InterfacesQuery, layout: InterfacesLayout, limit?: number): ReturnType<typeof interfacesDocument> {
    let byQuery = interfacesCache.get(model);
    if (!byQuery) interfacesCache.set(model, byQuery = new Map());
    const key = JSON.stringify([query.of, query.with ?? '', query.ports ?? '', layout.sections ?? '', layout.group ?? '', limit ?? '']);
    let result = byQuery.get(key);
    if (!result) byQuery.set(key, result = interfacesDocument(model, query, { ...layout, ...(limit !== undefined ? { limit } : {}) }));
    return result;
}

/**
 * An interfaces section as a document holds it, cut to `previewLimit` on screen. A `limit:` the author wrote that is
 * lower still wins; where the preview cut more than the author asked, it says the export holds the rest.
 */
function interfacesSection(model: MemoModelDTO, query: InterfacesQuery, layout: InterfacesLayout, limit: number | undefined, previewLimit: number | undefined) {
    const cut = previewLimit !== undefined && (limit === undefined || previewLimit < limit) ? previewLimit : limit;
    const result = cachedInterfacesDocument(model, query, layout, cut);
    const whole = limit === undefined ? result.count : Math.min(limit, result.count);
    const note = cut !== limit && result.count > (cut ?? Infinity)
        ? `\n\n_The preview describes the first ${cut} of these ${whole} ports; Export writes ${whole === result.count ? 'them all' : `all ${whole}`}._`
        : '';
    return { ...result, markdown: `${result.markdown}${note}` };
}

function renderInterfacesSection(body: string, model: MemoModelDTO | null, previewLimit?: number): string {
    const query = parseInterfacesDirective(body);
    if (!query) return '<span class="directive-error">⚠ {{interfaces:…}} — write one part id, or two separated by |</span>';
    if (!model) return '<span class="directive-placeholder">…</span>';
    return `\n\n${interfacesSection(model, query, {}, undefined, previewLimit).markdown}\n\n`;
}

function generateToc(md: string): string {
    const items: string[] = [];
    const headingRe = /^(#{2,4})\s+(.+)$/gm;
    let m: RegExpExecArray | null;
    while ((m = headingRe.exec(md)) !== null) {
        const indent = (m[1].length - 2) * 18;
        items.push(`<div style="margin-left:${indent}px">${escapeHtml(m[2].trim())}</div>`);
    }
    if (items.length === 0) return '';
    return `<h2>Table of Contents</h2><div class="memo-doc-toc">${items.join('')}</div>`;
}

function resolveDirectives(
    content: string,
    rawSource: string,
    model: MemoModelDTO | null,
    settings: DhfSettings,
    doc: DhfDoc,
    opts: RenderOptions,
): string {
    // {{include:...approval-block.md}} — rendered from per-doc authors/approvers
    content = content.replace(
        /\{\{include:shared\/snippets\/approval-block\.md\}\}/g,
        () => renderApprovalBlock(doc)
    );

    // {{include:shared/snippets/document-control-header.md}} — standard controlled-doc metadata table
    content = content.replace(
        /\{\{include:shared\/snippets\/document-control-header\.md\}\}/g,
        () => [
            '| Field | Value |',
            '| --- | --- |',
            '| **Product** | {{project.product}} |',
            '| **Company** | {{project.company}} |',
            '| **Device Type** | {{project.device_type}} |',
            '| **Document Version** | {{project.version}} |',
            '| **Development Phase** | {{project.phase}} |',
            '| **Date** | — |',
            '| **Confidentiality** | Confidential — {{project.company}} |',
        ].join('\n'),
    );

    // {{include:shared/snippets/revision-history-table.md}}
    content = content.replace(
        /\{\{include:shared\/snippets\/revision-history-table\.md\}\}/g,
        () => [
            '## Revision History',
            '',
            '| Version | Date | Author | Description of Change |',
            '| --- | --- | --- | --- |',
            '| 1.0 | {{project.version}} | {{project.authors}} | Initial release |',
        ].join('\n'),
    );

    // {{include:shared/snippets/references-section.md}}
    content = content.replace(
        /\{\{include:shared\/snippets\/references-section\.md\}\}/g,
        () => [
            '## References',
            '',
            '| Standard | Scope |',
            '| --- | --- |',
            '| ISO 14971:2019 | Risk management for medical devices |',
            '| IEC 62304:2006+AMD1:2015 | Medical device software life cycle |',
            '| IEC 62366-1:2015+AMD1:2020 | Usability engineering for medical devices |',
            '| ISO 13485:2016 | Quality management systems for medical devices |',
            '| 21 CFR Part 820 | Quality Management System Regulation |',
            '| IEC 81001-5-1:2021 | Health software and health IT systems security |',
        ].join('\n'),
    );

    // Other {{include:...}} — placeholder
    content = content.replace(/\{\{include:([^}]+)\}\}/g, (_m, path: string) =>
        `<span class="directive-placeholder">[Snippet: ${escapeHtml(path)} — rendered on export]</span>`
    );

    // {{logo}} / {{compactLogo}} — inline branding logo image
    const fmLogo = extractFrontmatterScalar(rawSource, 'logo');
    const fmCompact = extractFrontmatterScalar(rawSource, 'compact_logo') ?? extractFrontmatterScalar(rawSource, 'compactLogo');
    const resolvedLogo = fmLogo && fmLogo.toLowerCase() !== 'false' && fmLogo.toLowerCase() !== 'none'
        ? fmLogo
        : (fmLogo ? '' : settings.logoUrl);
    const resolvedCompact = fmCompact && fmCompact.toLowerCase() !== 'false' && fmCompact.toLowerCase() !== 'none'
        ? fmCompact
        : (fmCompact ? '' : settings.compactLogoUrl || resolvedLogo);
    content = content.replace(/\{\{(logo|compactLogo)\}\}/g, (_m, which: string) => {
        const src = which === 'compactLogo' ? (resolvedCompact || resolvedLogo) : (resolvedLogo || resolvedCompact);
        if (!src || !src.trim()) return '<span class="directive-placeholder">[No logo configured]</span>';
        return `<img class="memo-doc-inline-logo" src="${escapeHtml(src.trim())}" alt="Logo">`;
    });

    // {{project.*}} — frontmatter overrides → system-aware product → global settings
    const fmCompany = extractFrontmatterScalar(rawSource, 'company');
    const fmDeviceType = extractFrontmatterScalar(rawSource, 'device_type') ?? extractFrontmatterScalar(rawSource, 'deviceType');
    const fmPhase = extractFrontmatterScalar(rawSource, 'phase');
    const projectMap: Record<string, string> = {
        company: fmCompany || settings.company,
        product: effectiveProductName(doc, model, settings, rawSource),
        device_type: fmDeviceType || settings.deviceType,
        version: effectiveVersion(doc, model, settings, rawSource),
        phase: fmPhase || settings.phase,
        authors: doc.authors?.split('\n').map(l => l.split('|')[0]?.trim()).filter(Boolean).join(', ') || '—',
    };
    content = content.replace(/\{\{project\.([^}]+)\}\}/g, (_m, key: string) => {
        const val = projectMap[key];
        if (val && val.trim()) return escapeHtml(val);
        return `<span class="directive-error">⚠ {{project.${escapeHtml(key)}}} — not set</span>`;
    });

    // {{system.*}} — resolved from doc.systemId in the live model
    const sys = resolveDocumentSystem(doc, model, settings);
    content = content.replace(/\{\{system\.([^}]+)\}\}/g, (_m, key: string) => {
        const cleanKey = key.trim();
        let val: string | undefined;
        if (cleanKey === 'name') val = sys?.name || projectMap.product;
        else if (cleanKey === 'id') val = sys?.id;
        else if (cleanKey === 'shortId' || cleanKey === 'short_id') val = sys?.shortId;
        else if (cleanKey === 'doc') val = sys?.doc;
        else val = sys?.attributes?.[cleanKey];
        if (val && val.trim()) return escapeHtml(val);
        return `<span class="directive-error">⚠ {{system.${escapeHtml(cleanKey)}}} — ${sys ? 'not set' : 'no system selected'}</span>`;
    });

    // {{model.*}} — live model facts, inline in prose. They re-render with the
    // model like everything else here, so text can carry a number, not only a card.
    content = content.replace(/\{\{model\.(\w+)\}\}/g, (m, key: string) => {
        if (!model) return '<span class="directive-placeholder">…</span>';
        const values: Record<string, string | number> = {
            name: model.metadata?.modelName || 'this model',
            elements: Object.keys(model.elements).length,
            relationships: model.relationships.length,
            views: model.diagrams?.length ?? 0,
            viewpoints: model.viewpoints?.length ?? 0,
        };
        return key in values
            ? escapeHtml(String(values[key]))
            : `<span class="directive-error">⚠ ${escapeHtml(m)} — unknown; use name, elements, relationships, views or viewpoints</span>`;
    });

    // {{ref:ID.attr}} — element lookup
    content = content.replace(/\{\{ref:([^.}]+)(?:\.(\w+))?\}\}/g, (_m, id, attr) => {
        if (!model) return `<code>${escapeHtml(id)}</code>`;
        const el = model.elements[id];
        if (!el) return `<em>[${escapeHtml(id)} not found]</em>`;
        if (!attr || attr === 'name') return escapeHtml(el.name);
        return escapeHtml(String((el as unknown as Record<string, unknown>)[attr] ?? el.name));
    });

    // {{interfaces:A | B}} — every interface between two parts, read from the model each time it renders
    content = content.replace(/\{\{interfaces:([^}]+)\}\}/g, (_m, body: string) => renderInterfacesSection(body, model, opts.previewLimit));

    // {{diagram:ref [include=diagram|both|description|full] [caption=false] [height=px]}} and the
    // `select: diagram` memo-query block read through the same checks and write the same words
    // (memo-tools' diagram-embed); only the picture is this renderer's: a live canvas or a note.
    const renderDiagramEmbed = (reading: DiagramEmbedReading, syntax: string): string => {
        const embed = reading.embed;
        if (!embed) return `<span class="directive-error">⚠ ${syntax} — ${escapeHtml(reading.problems.join('; '))}</span>`;
        const diagram = resolveDiagramRef(model, embed.ref);
        const picture = !diagramDrawsPicture(embed) ? ''
            : opts.diagrams === 'note'
                ? `<p><strong>[Diagram: ${escapeHtml(diagram?.name || embed.ref)}]</strong> <em>— view in MEMO Architect</em></p>`
                : embedMarker('diagram', diagramMarkerBody(embed));
        // Until the model loads, the picture stands (it loads itself) and the words wait.
        if (!model) {
            if (embed.include === 'diagram') return `\n\n${picture}\n\n`;
            return `\n\n${[picture, '<span class="directive-placeholder">…</span>'].filter(Boolean).join('\n\n')}\n\n`;
        }
        if (!diagram) return `<span class="directive-error">⚠ ${syntax} — diagram "${escapeHtml(embed.ref)}" not found</span>`;
        if (embed.include === 'diagram') return `\n\n${picture}\n\n`;
        return `\n\n${[picture, diagramTextMarkdown(model, diagram, embed)].filter(Boolean).join('\n\n')}\n\n`;
    };

    content = content.replace(/\{\{diagram:([^}]+)\}\}/g, (_m, body: string) => {
        const spec = parseEmbedSpec(`diagram:${body}`);
        return renderDiagramEmbed(
            spec ? diagramEmbedFromDirective(spec.ref, spec.options) : { problems: ['a diagram needs the id, short id, or name of a view'] },
            '{{diagram:…}}',
        );
    });

    // {{widget:name}} — live dashboard widget in preview, placeholder on export
    content = content.replace(/\{\{widget:([^}]+)\}\}/g, (_m, name: string) =>
        opts.diagrams === 'note'
            ? `<span class="directive-placeholder">[Widget: ${escapeHtml(name.trim())} — live in MEMO Architect]</span>`
            : embedMarker('widget', name));

    // {{toc}} / {{glossary}} / any other directive
    // The TOC is written last, as the command line does, so headings that queries write are in it.
    const TOC_HELD = '\u0000memo-toc\u0000';
    content = content.replace(/\{\{toc\}\}/g, TOC_HELD);
    content = content.replace(/\{\{glossary\}\}/g, '<span class="directive-placeholder">[Glossary — generated on export]</span>');
    content = content.replace(/\{\{[^}]+\}\}/g, m => `<span class="directive-placeholder">${escapeHtml(m)}</span>`);

    // ```memo-query``` — live query against the model.
    // A block parked inside an HTML comment is documentation of a query the
    // engine cannot run yet, not a query to run. The CLI executor skips those
    // too; preview and export have to agree on what a document contains.
    const commentRanges: Array<[number, number]> = [];
    for (const c of content.matchAll(/<!--[\s\S]*?-->/g)) {
        commentRanges.push([c.index!, c.index! + c[0].length]);
    }
    content = content.replace(/```memo-query\r?\n([\s\S]*?)```/g, (_m, block, offset: number) => {
        if (commentRanges.some(([s, e]) => offset >= s && offset < e)) return _m;
        const lines = block.split('\n').filter(Boolean);
        const get = (prefix: string) => (lines.find((l: string) => l.startsWith(prefix)) ?? '').replace(prefix, '').trim();
        const kindStr = get('kind:') || '?';
        const displayStr = get('display:') || 'table';
        const emptyMsg = get('empty:').replace(/^['"]|['"]$/g, '') || 'No results found.';
        const labelStr = get('label:') || kindStr;

        const stripQuotes = (s: string) => s.replace(/^['"]|['"]$/g, '').trim();
        const selectKind = stripQuotes(get('select:'));

        if (!model) {
            const label = selectKind === 'diagram' ? `diagram ${stripQuotes(get('ref:')) || '?'}` : kindStr;
            return `<div class="query-preview">⟳ <em>memo-query: ${escapeHtml(label)} (${escapeHtml(displayStr)})</em></div>`;
        }

        // `select: diagram` — the same embed as {{diagram:…}}, read with the executor's own checks.
        if (selectKind === 'diagram') return renderDiagramEmbed(parseDiagramQuery(block), 'memo-query select: diagram');

        // `select: interfaces` — the interfaces document, whole (not a ten-row preview): it is what the export writes.
        if (selectKind === 'interfaces') {
            const of = get('of:');
            if (!of) return '<span class="directive-error">⚠ memo-query select: interfaces — write `of:` with the id of a part</span>';
            const { problems, ...layout } = interfacesLayout(key => get(`${key}:`).replace(/[\[\]]/g, '') || undefined);
            if (problems.length) return `<span class="directive-error">⚠ memo-query select: interfaces — ${escapeHtml(problems.join('; '))}</span>`;
            // `limit:` as the command line reads it, so the two write the same document.
            const limit = /^\d+$/.test(get('limit:')) ? Number(get('limit:')) : undefined;
            const result = interfacesSection(model, { of, ...(get('with:') ? { with: get('with:') } : {}), ...(get('ports:') ? { ports: get('ports:') } : {}) }, layout, limit, opts.previewLimit);
            if (result.error) return `<span class="directive-error">⚠ memo-query select: interfaces — ${escapeHtml(result.error)}</span>`;
            return `\n\n${result.count === 0 && get('empty:') ? `_${emptyMsg}_` : result.markdown}\n\n`;
        }

        // The rows are the export's own (query-rows.ts), so the two cannot disagree on what a document contains.
        const spec = parseMemoQuery(block);
        if (!spec) return '<span class="directive-error">⚠ memo-query — this block is not a list of `key: value` lines</span>';
        // `select: exchanges`: the table the export writes, cut to the preview's length.
        if (selectsExchanges(spec)) {
            const problems = validateExchangesSpec(spec);
            const result = problems.length ? { error: problems.join('; '), count: 0, markdown: '' } : exchangesDocument(model, { of: spec.of?.trim(), limit: spec.limit === undefined ? opts.previewLimit : Math.min(spec.limit, opts.previewLimit ?? spec.limit) });
            if (result.error) return `<span class="directive-error">⚠ memo-query select: exchanges — ${escapeHtml(result.error)}</span>`;
            return `\n\n${result.count === 0 ? `_${emptyMsg}_` : result.markdown}\n\n`;
        }
        const ctx = documentRows(model);
        let rows: QueryRow[];
        try {
            if (selectsGraph(spec)) return `\n\n${renderGraphQuery(spec, model)}\n\n`;
            rows = executeQuery(spec, ctx);
        } catch (e) {
            return `<span class="directive-error">⚠ memo-query — ${escapeHtml(e instanceof Error ? e.message : String(e))}</span>`;
        }
        if (rows.length === 0 && (get('empty:') || displayStr !== 'count')) return `<div class="query-preview empty"><em>${escapeHtml(emptyMsg)}</em></div>`;
        if (displayStr === 'count') {
            return `<div class="query-preview count"><strong>${rows.length}</strong><span>${escapeHtml(labelStr)}</span></div>`;
        }
        const cols = resolveColumns(spec).map(parseColumn);
        const header = cols.map(c => `<th>${escapeHtml(columnLabel(c))}</th>`).join('');
        const line = (row: QueryRow) => {
            const cells = cols.map(c => `<td>${escapeHtml(columnCell(rowField(row, c.field, ctx), c, model.registries?.unitTable))}</td>`).join('');
            return `<tr>${cells}</tr>`;
        };
        let left = PREVIEW_ROWS;
        const body = displayStr === 'grouped'
            ? groupRows(spec, rows, ctx).map(group => {
                if (left <= 0) return '';
                const shown = group.rows.slice(0, left);
                left -= shown.length;
                return `<tr><th colspan="${cols.length}">${escapeHtml(enumInWords(group.label))} (${group.rows.length})</th></tr>${shown.map(line).join('')}`;
            }).join('')
            : rows.slice(0, PREVIEW_ROWS).map(line).join('');
        const more = rows.length > PREVIEW_ROWS
            ? `<tr><td colspan="${cols.length}" style="color:#9CA3AF;font-size:11px">…and ${rows.length - PREVIEW_ROWS} more</td></tr>` : '';
        return `<div class="query-preview"><table><thead><tr>${header}</tr></thead><tbody>${body}${more}</tbody></table></div>`;
    });

    // ```memo-script``` — live execution against the model (matching the CLI script runner)
    content = content.replace(/```memo-script\r?\n([\s\S]*?)```/g, (_m, scriptSource: string, offset: number) => {
        if (commentRanges.some(([s, e]) => offset >= s && offset < e)) return _m;
        if (!model) return '<div class="query-preview script">⟳ <em>Loading model…</em></div>';
        const ctx = documentRows(model);
        const query = (spec: Record<string, unknown>) => executeQuery(spec as any, ctx);
        const table = (rows: QueryRow[], columns: string[] = ['name', 'kind', 'layer', 'doc']) => {
            if (!rows || rows.length === 0) return '_No results found._';
            const cols = columns.map(parseColumn);
            const header = `| ${cols.map(columnLabel).join(' | ')} |`;
            const sep = `| ${cols.map(() => '---').join(' | ')} |`;
            const body = rows.map(row =>
                `| ${cols.map(c => columnCell(rowField(row, c.field, ctx), c, model.registries?.unitTable).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')).join(' | ')} |`
            );
            return [header, sep, ...body].join('\n');
        };
        const list = (rows: QueryRow[]) => {
            if (!rows || rows.length === 0) return '_No results found._';
            return rows.map(row => {
                const name = String(rowField(row, 'name', ctx) ?? rowField(row, 'id', ctx) ?? '');
                const docText = rowField(row, 'doc', ctx);
                return `- **${name}**${docText ? ` — ${String(docText)}` : ''}`;
            }).join('\n');
        };
        const count = (rows: QueryRow[], label = 'Count') => `\n**${label}:** ${rows?.length ?? 0}\n`;
        const md = (strings: TemplateStringsArray, ...values: unknown[]) =>
            strings.reduce((acc, str, i) => acc + str + (i < values.length ? String(values[i]) : ''), '');
        try {
            const fn = new Function(
                'query', 'table', 'list', 'count', 'md', 'project', 'ctx',
                `"use strict";\n${scriptSource}`,
            );
            const result = fn(query, table, list, count, md, projectMap, ctx);
            if (result === null || result === undefined) return '';
            return `\n\n${typeof result === 'string' ? result : String(result)}\n\n`;
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            return `<div class="directive-error">⚠ memo-script error: ${escapeHtml(msg)}</div>`;
        }
    });

    return content.split(TOC_HELD).join(opts.resolveToc
        ? generateToc(content)
        : '<span class="directive-placeholder">[TOC — generated on export]</span>');
}

// ─── Markdown block parser ────────────────────────────────────────────────────

/**
 * A line's inline Markdown. Code spans are set aside first, so nothing inside one is read as emphasis (an id such as
 * `local_ui` stays as written), and `_` within a word is a letter, not emphasis, as CommonMark has it
 * (`/store/notification_state` is a name).
 */
export function inline(text: string, allowHtml = true): string {
    const codes: string[] = [];
    const held = text.replace(/`([^`]+)`/g, (_m, code: string) => `\u0000${codes.push(`<code>${escapeHtml(code)}</code>`) - 1}\u0000`);
    return (allowHtml ? held : held.replaceAll('<', '&lt;'))
        .replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>')
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*([^*]+)\*/g, '<em>$1</em>')
        .replace(/(^|[^\p{L}\p{N}_])_([^_]+)_(?![\p{L}\p{N}_])/gu, '$1<em>$2</em>')
        .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label: string, href: string) => safeHref(href)
            ? `<a href="${escapeHtml(href.trim())}">${label}</a>`
            : label)
        .replace(/\u0000(\d+)\u0000/g, (_m, n: string) => codes[Number(n)]);
}

/**
 * Whether a markdown link target may become an href. Dashboards arrive through
 * git from other people, so a `javascript:` or `data:` link must never render
 * as something clickable — it renders as its plain label instead.
 */
function safeHref(href: string): boolean {
    const target = href.trim();
    if (/^(https?:|mailto:)/i.test(target)) return true;
    return !/^[a-z][a-z0-9+.-]*:/i.test(target) && !/^\/\//.test(target);
}

const TABLE_SEPARATOR_RE = /^\|\s*:?-{2,}.*\|$/;

/** Convert markdown (with embedded raw HTML lines) to HTML block by block */
export function renderMarkdownBody(md: string, { allowHtml = true } = {}): string {
    const prose = (text: string) => inline(text, allowHtml);
    const out: string[] = [];
    const lines = md.split(/\r?\n/);
    let i = 0;

    let paragraph: string[] = [];
    const flushParagraph = () => {
        if (paragraph.length > 0) {
            out.push(`<p>${prose(paragraph.join(' '))}</p>`);
            paragraph = [];
        }
    };

    while (i < lines.length) {
        const line = lines[i];
        const trimmed = line.trim();

        // Blank line — paragraph boundary
        if (trimmed === '') { flushParagraph(); i++; continue; }

        // Raw HTML passthrough (directive output, hand-written HTML)
        if (allowHtml && trimmed.startsWith('<')) { flushParagraph(); out.push(line); i++; continue; }

        // Fenced code block
        const fence = trimmed.match(/^```(\w[\w-]*)?/);
        if (fence) {
            flushParagraph();
            const code: string[] = [];
            i++;
            while (i < lines.length && !lines[i].trim().startsWith('```')) { code.push(lines[i]); i++; }
            i++; // closing fence
            out.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`);
            continue;
        }

        // Heading
        const heading = trimmed.match(/^(#{1,6})\s+(.+)$/);
        if (heading) {
            flushParagraph();
            const level = heading[1].length;
            out.push(`<h${level}>${prose(heading[2])}</h${level}>`);
            i++; continue;
        }

        // Horizontal rule
        if (/^(-{3,}|\*{3,})$/.test(trimmed)) { flushParagraph(); out.push('<hr>'); i++; continue; }

        // Blockquote (merge consecutive lines)
        if (trimmed.startsWith('> ') || trimmed === '>') {
            flushParagraph();
            const quote: string[] = [];
            while (i < lines.length && (lines[i].trim().startsWith('> ') || lines[i].trim() === '>')) {
                quote.push(lines[i].trim().replace(/^>\s?/, ''));
                i++;
            }
            out.push(`<blockquote>${prose(quote.join(' '))}</blockquote>`);
            continue;
        }

        // Table: consecutive lines starting and ending with '|'
        if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
            flushParagraph();
            const rows: string[] = [];
            while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
                rows.push(lines[i].trim());
                i++;
            }
            // A cell may hold an escaped pipe (`\|`), which is text, not a column break.
            const cellsOf = (row: string) => row.slice(1, -1).split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'));
            const hasHeader = rows.length > 1 && TABLE_SEPARATOR_RE.test(rows[1]);
            const bodyRows = hasHeader ? rows.slice(2) : rows;
            let html = '<table>';
            if (hasHeader) {
                html += `<thead><tr>${cellsOf(rows[0]).map(c => `<th>${prose(c)}</th>`).join('')}</tr></thead>`;
            }
            html += `<tbody>${bodyRows
                .filter(r => !TABLE_SEPARATOR_RE.test(r))
                .map(r => `<tr>${cellsOf(r).map(c => `<td>${prose(c)}</td>`).join('')}</tr>`)
                .join('')}</tbody></table>`;
            out.push(html);
            continue;
        }

        // Lists (unordered/ordered, consecutive items; indented lines continue an item)
        const isUl = /^[-*]\s+/.test(trimmed);
        const isOl = /^\d+\.\s+/.test(trimmed);
        if (isUl || isOl) {
            flushParagraph();
            const tag = isUl ? 'ul' : 'ol';
            const itemRe = isUl ? /^[-*]\s+/ : /^\d+\.\s+/;
            const items: string[] = [];
            while (i < lines.length) {
                const t = lines[i].trim();
                if (itemRe.test(t)) { items.push(t.replace(itemRe, '')); i++; }
                else if (t !== '' && /^\s{2,}/.test(lines[i]) && items.length > 0) {
                    items[items.length - 1] += ` ${t}`; i++;
                }
                else break;
            }
            out.push(`<${tag}>${items.map(it => `<li>${prose(it)}</li>`).join('')}</${tag}>`);
            continue;
        }

        // Paragraph text
        paragraph.push(trimmed);
        i++;
    }
    flushParagraph();
    return out.join('\n');
}

// ─── Entry points ────────────────────────────────────────────────────────────

const NO_PEOPLE_DOC = { authors: '', approvers: '' } as DhfDoc;

/**
 * Render a dashboard page. Same dialect as a DHF document; a dashboard simply
 * has no authors or approvers of its own.
 */
export function renderDashboardHtml(
    content: string,
    model: MemoModelDTO | null,
    settings: DhfSettings,
): string {
    return renderDhfDocumentHtml(content, model, settings, NO_PEOPLE_DOC);
}

/**
 * Render a DHF document's markdown to themed-classes HTML (no styles inlined —
 * pair with documentThemeCss() from document-theme.ts).
 */
export function renderDhfDocumentHtml(
    content: string,
    model: MemoModelDTO | null,
    settings: DhfSettings,
    doc: DhfDoc,
    opts: RenderOptions = {},
): string {
    // Strip YAML frontmatter
    const body = content.replace(/^---[\s\S]*?---\r?\n/, '');
    const resolved = resolveDirectives(body, content, model, settings, doc, opts);
    return renderMarkdownBody(resolved);
}
