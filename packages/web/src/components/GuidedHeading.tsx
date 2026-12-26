// The heading of every Guided Pathways page, in one place: the feature's name on a small line, the page's title
// (the layer's label as the method declares it), one line on what the layer is for, and on the right the system
// the work is for with the page's own buttons. The Guided Pathways map and each layer draw it the same way, so a
// reader always knows where they are. See docs/design/ui-guidelines.md, "Guided Pathways".
//
// A view only: what the buttons do is the caller's.

import type { ReactNode } from 'react';
import './guided-heading.css';

export const GUIDED_PATHWAYS = 'Guided Pathways';

export function GuidedHeading({ title, lead, trail = [], onPathways, side }: {
    /** The layer's label, or the map's own title. */
    title: ReactNode;
    /** What the layer is for, as the method declares it. */
    lead?: ReactNode;
    /** Words after Guided Pathways on the small line: the layer's axis. */
    trail?: readonly string[];
    /** Back to the Guided Pathways map; left out on the map itself. */
    onPathways?: () => void;
    /** The system picker and the page's buttons. */
    side?: ReactNode;
}) {
    return <header className="gh-heading" data-testid="guided-heading">
        <div className="gh-text">
            <p className="gh-eyebrow">
                {onPathways ? <button type="button" onClick={onPathways}>{GUIDED_PATHWAYS}</button> : <span>{GUIDED_PATHWAYS}</span>}
                {trail.map(word => <span key={word}><span aria-hidden="true"> · </span>{word}</span>)}
            </p>
            <h1>{title}</h1>
            {lead && <p className="gh-lead">{lead}</p>}
        </div>
        {side && <div className="gh-side">{side}</div>}
    </header>;
}
