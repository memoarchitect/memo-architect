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
import type { MemoModelDTO } from '@memoarchitect/tools/browser';
import { EMBED_MARKER_RE, parseEmbedSpec } from '../../dhf/document-renderer';
import { LiveDiagramEmbed } from './LiveDiagramEmbed';
import { Shelf } from '../ui/Shelf';
import { pageSections, type Piece } from './sections';

/** Which sections are open, by key (sections.ts), and how one is folded or opened. */
export interface SectionFolds {
    isOpen: (key: string) => boolean;
    toggle: (key: string) => void;
}

/** A widget by name; `options` are the `key=value` words after its name (`{{widget:viewpoint-dashboards category=featureCategory}}`). */
export type WidgetRegistry = Record<string, (options: Record<string, string>) => ReactNode>;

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
    const segments = useMemo(() => html.split(new RegExp(EMBED_MARKER_RE, 'g')), [html]);

    const grouped = useMemo(() => sections ? pageSections(segments) : null, [segments, !!sections]); // eslint-disable-line react-hooks/exhaustive-deps

    const piece = (item: Piece, key: string | number): ReactNode => {
        if ('html' in item) {
            return item.html.trim()
                // biome-ignore lint/security/noDangerouslySetInnerHtml: renderer output, escaped at the directive layer
                ? <div key={key} dangerouslySetInnerHTML={{ __html: item.html }} />
                : <Fragment key={key} />;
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
