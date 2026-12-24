// Where in a nested drawing you are: every level above is a button back to it, and the last is this one.

import { Fragment } from 'react';
import './diagram-core.css';

export interface Crumb { id: string; label: string }
export interface CrumbsProps { path: readonly Crumb[]; onCrumb: (id: string) => void; label?: string }

export function Crumbs({ path, onCrumb, label = 'Drill-down path' }: CrumbsProps) {
    return <nav className="dc-crumbs" aria-label={label}>{path.map((crumb, at) => <Fragment key={crumb.id}>
        {at > 0 && <span aria-hidden="true">›</span>}
        {at === path.length - 1 ? <strong aria-current="location">{crumb.label}</strong>
            : <button type="button" onClick={() => onCrumb(crumb.id)}>{crumb.label}</button>}
    </Fragment>)}</nav>;
}
