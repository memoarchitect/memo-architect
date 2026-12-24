// ─── MemoMarkdownView ────────────────────────────────────────────────────────
//
// Mounts rendered MEMO markdown (dhf/document-renderer.ts) and fills each embed
// marker with live content: a read-only diagram canvas or a dashboard widget.
// Shared by dashboards and the DHF preview so the two can never disagree about
// what a page contains.
//
// An in-app link written in markdown — `[Traceability](/traceability)` — moves
// through the router instead of reloading the page, so a quick-action list can
// be plain editable text rather than a widget.
//
// Given `sections`, a dashboard's page shows each `##` section as a shelf that folds
// (sections.ts); the DHF preview leaves them as headings.
// ─────────────────────────────────────────────────────────────────────────────

import { Fragment, useMemo, type MouseEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MemoModelDTO } from '@engine/browser';
import { EMBED_MARKER_RE, parseEmbedSpec } from '../../dhf/document-renderer';
import { LiveDiagramEmbed } from './LiveDiagramEmbed';
import { Shelf } from '../ui/Shelf';
import { pageSections, type Piece } from './sections';

/** Which sections are open, by key (sections.ts), and how one is folded or opened. */
export interface SectionFolds {
    isOpen: (key: string) => boolean;
    toggle: (key: string) => void;
}

/** A widget by name; `options` are the `key=value` words after its name (`{{widget:viewpoint-dashboards category=featureCategory}}`), or `{ block }` for fenced `memo-widget` code blocks. */
export type WidgetRegistry = Record<string, (options: Record<string, string>) => ReactNode>;

const MEMO_WIDGET_FENCE_RE = /```memo-widget[ \t]*\r?\n([\s\S]*?)```/g;
const MEMO_WIDGET_CODE_HTML_RE = /<pre><code class="language-memo-widget">([\s\S]*?)<\/code><\/pre>/g;

function escapeAttr(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function unescapeHtmlEntities(s: string): string {
    return s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

/**
 * Convert fenced ```` ```memo-widget ... ``` ```` blocks in markdown into
 * `.memo-doc-embed` markers before passing through the markdown renderer,
 * skipping any blocks parked inside HTML comments.
 */
export function preprocessMemoWidgetFences(markdown: string): string {
    if (!markdown.includes('```memo-widget')) return markdown;
    const commentRanges: Array<[number, number]> = [];
    for (const c of markdown.matchAll(/<!--[\s\S]*?-->/g)) {
        commentRanges.push([c.index!, c.index! + c[0].length]);
    }
    return markdown.replace(MEMO_WIDGET_FENCE_RE, (match, body: string, offset: number) => {
        if (commentRanges.some(([s, e]) => offset >= s && offset < e)) return match;
        const encoded = encodeURIComponent(body.trim());
        return `\n\n<div class="memo-doc-embed" data-embed="memo-widget:${escapeAttr(encoded)}"></div>\n\n`;
    });
}

function normalizeMemoWidgetHtml(html: string): string {
    if (!html.includes('language-memo-widget')) return html;
    return html.replace(MEMO_WIDGET_CODE_HTML_RE, (_m, code: string) => {
        const encoded = encodeURIComponent(unescapeHtmlEntities(code).trim());
        return `<div class="memo-doc-embed" data-embed="memo-widget:${escapeAttr(encoded)}"></div>`;
    });
}

export function MemoMarkdownView({ html, model, widgets = {}, className, sections }: {
    html: string;
    model: MemoModelDTO | null;
    widgets?: WidgetRegistry;
    className?: string;
    sections?: SectionFolds;
}) {
    const navigate = useNavigate();
    const followInAppLink = (event: MouseEvent<HTMLDivElement>) => {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const anchor = (event.target as HTMLElement).closest('a');
        const href = anchor?.getAttribute('href');
        // Only root-relative paths: an absolute URL or a #fragment keeps the
        // browser's own behaviour, and `//host` is not a path.
        if (!href || !href.startsWith('/') || href.startsWith('//')) return;
        event.preventDefault();
        navigate(href);
    };

    // split() with one capture group alternates [html, spec, html, spec, …]
    const segments = useMemo(
        () => normalizeMemoWidgetHtml(html).split(new RegExp(EMBED_MARKER_RE, 'g')),
        [html],
    );

    const grouped = useMemo(() => sections ? pageSections(segments) : null, [segments, !!sections]); // eslint-disable-line react-hooks/exhaustive-deps

    const piece = (item: Piece, key: string | number): ReactNode => {
        if ('html' in item) {
            return item.html.trim()
                // biome-ignore lint/security/noDangerouslySetInnerHtml: renderer output, escaped at the directive layer
                ? <div key={key} dangerouslySetInnerHTML={{ __html: item.html }} />
                : <Fragment key={key} />;
        }
        const rawEmbed = unescapeHtmlEntities(item.embed);
        if (rawEmbed.startsWith('memo-widget:')) {
            const encoded = rawEmbed.slice('memo-widget:'.length);
            let block = encoded;
            try { block = decodeURIComponent(encoded); } catch { /* keep raw if not URI-encoded */ }
            const render = widgets['memo-widget'];
            return render
                ? <Fragment key={key}>{render({ block })}</Fragment>
                : <span key={key} className="directive-placeholder">[Unknown widget: memo-widget]</span>;
        }
        const spec = parseEmbedSpec(item.embed);
        if (spec?.kind === 'diagram') {
            return <LiveDiagramEmbed key={key} diagramRef={spec.ref} model={model} options={spec.options} />;
        }
        if (spec?.kind === 'widget') {
            const render = widgets[spec.ref];
            return render
                ? <Fragment key={key}>{render(spec.options ?? {})}</Fragment>
                : <span key={key} className="directive-placeholder">[Unknown widget: {spec.ref}{Object.keys(widgets).length ? ` — available: ${Object.keys(widgets).join(', ')}` : ''}]</span>;
        }
        return <Fragment key={key} />;
    };

    if (grouped && sections) {
        return (
            <div className={className} onClick={followInAppLink}>
                {grouped.lead.map((item, i) => piece(item, `lead-${i}`))}
                {grouped.sections.map(section => (
                    <Shelf key={section.key} title={section.title} open={sections.isOpen(section.key)} onToggle={() => sections.toggle(section.key)}>
                        {section.pieces.map((item, i) => piece(item, i))}
                    </Shelf>
                ))}
            </div>
        );
    }

    return (
        <div className={className} onClick={followInAppLink}>
            {segments.map((segment, i) => piece(i % 2 === 0 ? { html: segment } : { embed: segment }, i))}
        </div>
    );
}
