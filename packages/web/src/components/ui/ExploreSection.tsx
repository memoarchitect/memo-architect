import { Children, type ReactNode } from 'react';
import { Rail } from './Rail';
import { toneOf } from './Cards';
import { CoverCard } from './CoverCard';
import './explore-section.css';

export interface ExploreSectionProps {
    title: string;
    subtitle?: string;
    actionLabel?: string;
    onAction?: () => void;
    per?: number;
    /** The section shows a list that is not a row of tiles, such as a table. */
    plain?: boolean;
    children: ReactNode;
}

/**
 * Shared Home/Explorer rail section: keeps the title + subtitle on the left
 * and the "Explore … →" link pinned cleanly on the right without wrapping.
 */
export function ExploreSection({ title, subtitle, actionLabel, onAction, per = 4.25, plain, children }: ExploreSectionProps) {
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
            {/* A section with nothing in it yet is its heading and its action only. */}
            {Children.count(children) > 0 && (plain ? children : <Rail label={title} per={per}>{children}</Rail>)}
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
 * Shared tile used identically across Home (Clinical, Systems, Books) and
 * Clinical Explorer (Workflows, Scenarios, Capabilities).
 * - With `image` or `fallback`: renders the clean cover photo/artwork tile.
 * - With `glyph` (no photo): delegates directly to the canonical `CoverCard`
 *   component shared with Books (`BookLibrary`).
 */
export function ExploreTile({ title, meta, image, index, glyph, fallback, onOpen }: ExploreTileProps) {
    if (!image && glyph) {
        return (
            <CoverCard
                title={title}
                meta={meta}
                variant={index}
                glyph={glyph}
                onOpen={onOpen}
                className="es-library-card"
            />
        );
    }

    return (
        <button type="button" className="es-tile" onClick={onOpen}>
            <span className={`es-cover ui-tone-${toneOf(index)}`}>
                {image ? <img src={image} alt="" loading="lazy" /> : fallback}
            </span>
            <strong className="es-title">{title}</strong>
            {meta && <span className="es-meta">{meta}</span>}
        </button>
    );
}
