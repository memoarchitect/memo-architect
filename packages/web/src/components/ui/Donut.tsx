// ─── A share of a whole, as a ring ───────────────────────────────────────────
//
// The one way the app draws a percentage on its own (docs/design/ui-guidelines.md, "A percentage is a
// donut"): a ring filled to the share, with the number in its middle. The colour is the caller's tone.
// ─────────────────────────────────────────────────────────────────────────────

import { COLOR } from '../../styles/tokens';
import './donut.css';

export function Donut({ percent, color, size = 64, label }: {
    /** 0 to 100; drawn clamped. */
    percent: number;
    color: string;
    size?: number;
    /** What a screen reader hears, e.g. "Completeness". */
    label: string;
}) {
    const share = Math.max(0, Math.min(100, percent));
    const stroke = Math.max(6, Math.round(size / 9));
    const radius = (size - stroke) / 2;
    const length = 2 * Math.PI * radius;
    return (
        <span className="ui-donut" role="img" aria-label={`${label}: ${Math.round(share)}%`} style={{ width: size, height: size }}>
            <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
                <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={COLOR.borderLight} strokeWidth={stroke} />
                <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
                    strokeDasharray={`${(share / 100) * length} ${length}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
            </svg>
            <span className="ui-donut-value" style={{ color, fontSize: Math.round(size * 0.27) }}>{Math.round(share)}%</span>
        </span>
    );
}
