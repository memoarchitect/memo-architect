// An element's icon in a list, in its kind's colour (lib/element-colors.ts, from the ontology): the Model Explorer's
// row icon, shared so every explorer row and tag draws a kind the same way.

import { COLOR } from '../styles/tokens';
import { inkColor } from '../lib/element-colors';

export function ElementKindIcon({ color = COLOR.muted }: { color?: string }) {
    return (
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0 }} aria-hidden="true">
            <rect x="2" y="1.5" width="12" height="13" rx="1.5" fill={color} opacity="0.1" stroke={color} strokeWidth="1" />
            <line x1="5" y1="5.5" x2="11" y2="5.5" stroke={color} strokeWidth="0.8" opacity="0.5" />
            <line x1="5" y1="8" x2="11" y2="8" stroke={color} strokeWidth="0.8" opacity="0.5" />
            <line x1="5" y1="10.5" x2="9" y2="10.5" stroke={color} strokeWidth="0.8" opacity="0.5" />
        </svg>
    );
}

/** A short tag naming an element (an allocation target, say), tinted in its kind's colour. */
export function ElementKindTag({ color, title, children }: { color: string; title?: string; children: React.ReactNode }) {
    return (
        <span title={title} style={{
            display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0, padding: '1px 7px', borderRadius: 999,
            fontSize: 11, fontWeight: 600, whiteSpace: 'nowrap', background: `${color}1A`, color: inkColor(color), border: `1px solid ${color}40`,
        }}>{children}</span>
    );
}
