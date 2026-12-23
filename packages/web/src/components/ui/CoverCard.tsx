import type { ReactNode } from 'react';
import { Glyph } from './Cards';
import '../../views/viewpoint-book.css';

/** Geometric cover artwork shared across Books, Home and flow tiles. */
export function CoverArt({ variant }: { variant: number }) {
    return (
        <svg className="cover-art" viewBox="0 0 240 180" fill="none" aria-hidden="true">
            <g transform={'rotate(' + (variant % 3 * 15) + ' 120 90)'}>
                {Array.from({ length: 8 }, (_, i) => (
                    <path
                        key={i}
                        d="M20 54 120 6l100 48-100 48Z"
                        transform={'translate(0 ' + i * 10 + ')'}
                        stroke="currentColor"
                        strokeWidth="1.4"
                        opacity={1 - i * 0.09}
                        fill="currentColor"
                        fillOpacity=".05"
                    />
                ))}
                <circle cx="20" cy="54" r="4" fill="currentColor" />
                <circle cx="220" cy="124" r="4" fill="currentColor" />
            </g>
        </svg>
    );
}

export interface CoverCardProps {
    title: string;
    meta?: string;
    variant: number;
    glyph?: string;
    /** Optional interactive corner icon slot (e.g. Books' image picker button). */
    iconSlot?: ReactNode;
    onOpen: () => void;
    className?: string;
}

/**
 * Single canonical cover card used across Books (`BookLibrary`), Home (`ExploreSection`),
 * and the flow explorer. Editing this component updates every cover card app-wide.
 */
export function CoverCard({ title, meta, variant, glyph, iconSlot, onOpen, className }: CoverCardProps) {
    return (
        <div className={`library-card es-cover-card${className ? ` ${className}` : ''}`}>
            <button
                type="button"
                title={title}
                className="library-cover"
                data-tone={variant % 3}
                data-long={title.length > 28}
                onClick={onOpen}
            >
                <CoverArt variant={variant} />
                <strong>{title}</strong>
                {meta && <span>{meta}</span>}
            </button>
            {iconSlot ?? (glyph && (
                <span className="library-icon" aria-hidden="true">
                    <Glyph path={glyph} />
                </span>
            ))}
        </div>
    );
}
