import type { ReactNode } from 'react';
import { Rail } from './Rail';
import { Glyph, toneOf } from './Cards';
import './explore-section.css';

export interface ExploreSectionProps {
    title: string;
    subtitle?: string;
    actionLabel?: string;
    onAction?: () => void;
    per?: number;
    children: ReactNode;
}

/**
 * Shared Home/Explorer rail section: keeps the title + subtitle on the left
 * and the "Explore … →" link pinned cleanly on the right without wrapping.
 */
export function ExploreSection({ title, subtitle, actionLabel, onAction, per = 4.25, children }: ExploreSectionProps) {
    return (
        <section className="es-section" aria-label={title}>
            <div className="es-head">
                <div className="es-head-copy">
                    <h2>{title}</h2>
                    {subtitle && <p className="es-sub">{subtitle}</p>}
                </div>
                {actionLabel && onAction && (
                    <button type="button" className="es-action" onClick={onAction}>
                        {actionLabel} <span aria-hidden="true">→</span>
                    </button>
                )}
            </div>
            <Rail label={title} per={per}>{children}</Rail>
        </section>
    );
}

export interface ExploreTileProps {
    title: string;
    meta?: string;
    image?: string;
    index: number;
    glyph?: string;
    fallback?: ReactNode;
    onOpen: () => void;
}

/**
 * Shared cover tile used identically across Clinical, Systems, and Books rows.
 */
export function ExploreTile({ title, meta, image, index, glyph, fallback, onOpen }: ExploreTileProps) {
    return (
        <button type="button" className="es-tile" onClick={onOpen}>
            <span className={`es-cover ui-tone-${toneOf(index)}`}>
                {image ? (
                    <img src={image} alt="" loading="lazy" />
                ) : glyph ? (
                    <span className="es-glyph-wrap" aria-hidden="true">
                        <Glyph path={glyph} size={42} />
                    </span>
                ) : (
                    fallback
                )}
            </span>
            <strong className="es-title">{title}</strong>
            {meta && <span className="es-meta">{meta}</span>}
        </button>
    );
}
