// The one chevron for anything that folds: right when folded, down when open (docs/design/ui-guidelines.md).

import { COLOR } from '../../styles/tokens';

export function ChevronIcon({ expanded, size = 14, color = COLOR.muted, className }: {
    expanded: boolean; size?: number; color?: string; className?: string;
}) {
    return (
        <svg
            width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}
            style={{ transition: 'transform 150ms ease', transform: expanded ? 'rotate(90deg)' : 'rotate(0deg)', flexShrink: 0 }}
        >
            <path d="M6 4L10 8L6 12" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
}
