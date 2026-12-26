// What an element's page is made of, on the System pages and in the books of the work: a section under a plain heading,
// a row of numbers, and the element's relations as one table for each kind of thing it is related to.
// See docs/design/ui-guidelines.md.

import { useState, type ReactNode } from 'react';
import '../../views/symmetric-explore.css';

export function PageSection({ title, count, actions, children }: { title: string; count?: number; actions?: ReactNode; children: ReactNode }) {
    return (
        <section className="se-group" aria-label={title}>
            <div className="se-group-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <h2 className="se-group-title">{title}</h2>
                    {count !== undefined && <span className="se-tab-count">{count}</span>}
                </div>
                {actions && <div className="se-group-actions">{actions}</div>}
            </div>
            {children}
        </section>
    );
}

export interface PageStat { label: string; value: ReactNode; onOpen?: () => void }

/** One line of numbers, each opening the list it counts. What is not recorded is said in words, not as an empty number. */
export function PageStats({ stats }: { stats: readonly PageStat[] }) {
    return (
        <div className="se-kpi-row">{stats.map(({ label, value, onOpen }) => {
            const body = <><strong>{value}</strong><span>{label}</span></>;
            return onOpen ? <button type="button" key={label} className="se-kpi" onClick={onOpen}>{body}</button> : <div key={label} className="se-kpi">{body}</div>;
        })}</div>
    );
}

export interface RelationRow { id: string; relLabel: string; direction: 'outgoing' | 'incoming'; peerId: string; peerName: string; peerKind: string; peerShortId?: string;
    /** The steps that make the relation, when it is not the element's own. */
    steps?: string }
export interface RelationGroup { type: string; label: string; rows: RelationRow[] }

/** The filters over the tables and one table for each group. `children` stands between them, such as a form that adds one. */
export function RelationTables({ title, shown = 'all', groups, onOpen, actions, empty, children }: {
    /** Left out when the page is headed Relations already. */
    title?: string;
    /** The group shown first, by its type. */
    shown?: string;
    groups: readonly RelationGroup[]; onOpen: (peerId: string) => void; actions?: ReactNode; empty: string; children?: ReactNode;
}) {
    const [type, setType] = useState(groups.some(group => group.type === shown) ? shown : 'all');
    const [search, setSearch] = useState('');
    const q = search.trim().toLowerCase();
    const total = groups.reduce((sum, group) => sum + group.rows.length, 0);
    const stepped = (group: RelationGroup) => group.rows.some(row => row.steps);
    const visible = groups.filter(group => type === 'all' || group.type === type).map(group => ({
        ...group,
        rows: !q ? group.rows : group.rows.filter(row => [row.peerName, row.peerKind, row.peerShortId, row.steps, group.label].some(text => text?.toLowerCase().includes(q))),
    })).filter(group => group.rows.length > 0);
    const tools = <>
        {groups.length > 1 && (
            <select className="se-select" aria-label="Filter by relation type" value={type} onChange={event => setType(event.target.value)}>
                <option value="all">All element types</option>
                {groups.map(group => <option key={group.type} value={group.type}>{group.label} ({group.rows.length})</option>)}
            </select>
        )}
        <input type="search" className="se-inline-search" placeholder="Search relations…" value={search} onChange={event => setSearch(event.target.value)} />
        {actions}
    </>;
    const body = <>
        {children}
        {visible.length > 0 ? (
            <div className="se-rel-groups">{visible.map(group => (
                <div key={group.type} className="se-rel-group">
                    <div className="se-rel-group-head">
                        <span className="se-vp-title">{group.label}</span>
                        <span className="se-tab-count">{group.rows.length}</span>
                    </div>
                    <div className="se-table-wrap">
                        <table className="se-table">
                            <thead><tr>
                                <th>Related element</th>
                                {stepped(group) && <th style={{ width: '32%' }}>In steps</th>}
                                <th style={{ width: 180 }}>Relation</th>
                                <th style={{ width: 130 }}>Direction</th>
                                <th style={{ width: 130 }}>ID</th>
                            </tr></thead>
                            <tbody>{group.rows.map(row => (
                                <tr key={`${row.id}-${row.peerId}`}>
                                    <td className="se-td-strong"><button type="button" className="se-inline-link" onClick={() => onOpen(row.peerId)}>{row.peerName}</button></td>
                                    {stepped(group) && <td>{row.steps ?? '—'}</td>}
                                    <td><span className="se-pill">{row.relLabel}</span></td>
                                    <td className="se-muted">{row.direction === 'outgoing' ? 'Outgoing →' : '← Incoming'}</td>
                                    <td className="se-muted">{row.peerShortId ? <code>{row.peerShortId}</code> : '—'}</td>
                                </tr>
                            ))}</tbody>
                        </table>
                    </div>
                </div>
            ))}</div>
        ) : <div className="se-empty">{total === 0 ? empty : 'No relations match your current filter.'}</div>}
    </>;
    return title ? <PageSection title={title} count={total} actions={tools}>{body}</PageSection>
        : <><div className="se-group-head se-group-head--tools"><div className="se-group-actions">{tools}</div></div>{body}</>;
}
