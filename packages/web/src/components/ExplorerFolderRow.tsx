// A folder in an explorer tree: chevron, folder, name and count. The Model Explorer and the Use Cases explorer both
// draw their folders with it, so a folder looks and folds the same everywhere. A view only: what it holds is the caller's.

import type { MouseEvent, ReactNode } from 'react';
import { COLOR, FONT } from '../styles/tokens';
import { ChevronIcon } from './ui/ChevronIcon';
import { ExplorerCountBadge } from './ExplorerCountBadge';

export function FolderIcon({ open, color = COLOR.muted, pkg = false }: { open: boolean; color?: string; pkg?: boolean }) {
    // A SysML package is a yellow folder, the one colour a reader learns to look for.
    if (pkg) {
        return (
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0 }}>
                <path d="M1.5 3.5h4.8l1.2 1.5H14.5v8H1.5z" fill={COLOR.packageFolder} stroke={COLOR.packageFolderEdge} strokeWidth="1" strokeLinejoin="round" />
                {open && <path d="M1.5 6.5h13v6.5H1.5z" fill="#FFFFFF" opacity="0.35" />}
            </svg>
        );
    }
    if (open) {
        return (
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0 }}>
                <path d="M1.5 3.5h4.8l1.2 1.5H14.5v8H1.5z" fill={color} opacity="0.15" stroke={color} strokeWidth="1" strokeLinejoin="round" />
                <path d="M1.5 5h13v8H1.5z" fill={color} opacity="0.08" />
            </svg>
        );
    }
    return (
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0 }}>
            <path d="M1.5 3.5h4.8l1.2 1.5H14.5v8H1.5z" fill={color} opacity="0.15" stroke={color} strokeWidth="1" strokeLinejoin="round" />
        </svg>
    );
}

export function ExplorerFolderRow({ label, count, expanded, onToggle, onContextMenu, color = COLOR.muted, tint, pkg = false, tag }: {
    label: string; count: number; expanded: boolean; onToggle: () => void; onContextMenu?: (event: MouseEvent) => void;
    /** The folder's colour. */
    color?: string;
    /** Set for a folder drawn apart (usages): its name takes this colour, in italics. */
    tint?: string;
    /** A SysML package: the yellow folder. */
    pkg?: boolean;
    tag?: ReactNode;
}) {
    return (
        <div
            className="flex items-center gap-1.5 px-2 py-1 cursor-pointer select-none"
            style={{ borderRadius: '4px', margin: '0 4px' }}
            role="button"
            aria-expanded={expanded}
            onMouseEnter={e => e.currentTarget.style.background = '#F0F0ED'}
            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
            onClick={onToggle}
            onContextMenu={onContextMenu}
        >
            <ChevronIcon expanded={expanded} size={12} color={COLOR.muted} />
            <FolderIcon open={expanded} color={color} pkg={pkg} />
            <span className="font-medium flex-1 truncate"
                style={{ color: tint ?? COLOR.secondary, fontSize: FONT.explorer.kind, fontStyle: tint ? 'italic' : 'normal' }}>
                {label}
                {tag}
            </span>
            <ExplorerCountBadge count={count} color={COLOR.muted} />
        </div>
    );
}
