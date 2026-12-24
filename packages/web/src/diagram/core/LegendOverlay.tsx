// What the colours and lines of a drawing mean, in its corner. With `onPick`, choosing an entry is the caller's to act
// on (highlight it, say); without it the legend is only read.

import { DisclosureButton } from '../../components/ui/DisclosureButton';
import { useState } from 'react';
import { dashOf } from './EdgeRouter';
import type { CoreLegend, CoreLegendEntry } from './graph';
import './diagram-core.css';

export interface LegendOverlayProps {
    legend: CoreLegend;
    /** The entry picked, by its value. */
    picked?: string;
    onPick?: (value: string) => void;
    startOpen?: boolean;
}

export function LegendOverlay({ legend, picked, onPick, startOpen = true }: LegendOverlayProps) {
    const [open, setOpen] = useState(startOpen);
    if (legend.entries.length === 0) return null;
    return <section className="dc-legend nodrag nopan" aria-label="Legend">
        <DisclosureButton className="dc-legend-title" expanded={open} onClick={() => setOpen(!open)}>{legend.title ?? 'Legend'}</DisclosureButton>
        {open && <ul>{legend.entries.map(entry => {
            const body = <><LegendMark entry={entry} /><span>{entry.label}</span></>;
            return <li key={entry.value} title={entry.description}>
                {onPick ? <button type="button" aria-pressed={picked === entry.value} onClick={() => onPick(entry.value)}>{body}</button> : body}
            </li>;
        })}</ul>}
    </section>;
}

function LegendMark({ entry }: { entry: CoreLegendEntry }) {
    return <svg width="22" height="12" viewBox="0 0 22 12" aria-hidden="true">
        {entry.mark === 'line'
            ? <line x1="1" y1="6" x2="21" y2="6" stroke={entry.color} strokeWidth="2" strokeDasharray={dashOf(entry.line)} />
            : <rect x="4" y="1" width="14" height="10" rx="2" fill={entry.color} fillOpacity="0.18" stroke={entry.color} />}
    </svg>;
}
