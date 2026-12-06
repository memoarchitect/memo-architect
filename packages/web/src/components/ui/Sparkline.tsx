// ─── How a number moved, as a small line ─────────────────────────────────────
//
// The one trend line the app draws (docs/design/ui-guidelines.md, "A number's history is a sparkline"):
// the values oldest first, scaled to their own range, a line with a faint area under it. Fewer than two
// values draw nothing: one point is not a trend.
// ─────────────────────────────────────────────────────────────────────────────

import './sparkline.css';

export function Sparkline({ values, color, label, width = 120, height = 32 }: {
    values: readonly number[];
    color: string;
    /** What a screen reader hears, e.g. "Elements at each merge to the main line, then now". */
    label: string;
    width?: number;
    height?: number;
}) {
    if (values.length < 2) return null;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    const step = width / (values.length - 1);
    // A flat series sits in the middle rather than on the floor.
    const y = (value: number) => (max === min ? height / 2 : 2 + (1 - (value - min) / span) * (height - 4));
    const line = values.map((value, index) => `${index ? 'L' : 'M'}${(index * step).toFixed(1)} ${y(value).toFixed(1)}`).join(' ');
    return (
        <svg className="ui-sparkline" role="img" aria-label={label} width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
            <path d={`${line} L${width} ${height} L0 ${height} Z`} fill={color} fillOpacity={0.12} stroke="none" />
            <path d={line} fill="none" stroke={color} strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
    );
}
