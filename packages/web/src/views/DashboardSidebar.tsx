// ─── Collapsible Dashboards Sidebar ──────────────────────────────────────────
// Lets the user switch between Custom Dashboards and category-grouped
// Viewpoint Dashboards from either the gallery (/dashboards) or any open page.

import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useModelStore } from '../store/model-store';
import {
    dashboardChoices,
    listedViewpoints,
    viewFor,
    viewpointDashboardId,
    viewpointGroups,
    viewpointsInCategory,
    viewpointsWithoutCategory,
} from '../dashboard/dashboards';
import './dashboard-workspace.css';

export function DashboardSidebar({
    activeId,
    defaultCollapsed = true,
}: {
    activeId?: string;
    defaultCollapsed?: boolean;
}) {
    const navigate = useNavigate();
    const dashboards = useModelStore(s => s.dashboards);
    const model = useModelStore(s => s.model);
    const setActiveView = useModelStore(s => s.setActiveView);

    const [collapsed, setCollapsed] = useState(defaultCollapsed);
    const [query, setQuery] = useState('');

    const { others: customRows } = useMemo(
        () => dashboardChoices(dashboards, model),
        [dashboards, model],
    );
    const shadowed = useMemo(
        () => new Set(dashboards.filter(d => d.scope === 'user').map(d => d.id)),
        [dashboards],
    );

    const vpSections = useMemo(() => {
        const groups = viewpointGroups(model);
        if (groups.length === 0) {
            const all = listedViewpoints(model);
            return all.length ? [{ title: 'Viewpoints', items: all }] : [];
        }
        return groups.map(g => {
            if (g.option === 'loose=yes') {
                return { title: g.title, items: viewpointsWithoutCategory(model) };
            }
            const catId = g.option.replace(/^category=/, '');
            return { title: g.title, items: viewpointsInCategory(model, catId) };
        }).filter(s => s.items.length > 0);
    }, [model]);

    const q = query.trim().toLowerCase();
    const filteredCustom = useMemo(
        () => (q ? customRows.filter(d => d.title.toLowerCase().includes(q) || d.id.toLowerCase().includes(q)) : customRows),
        [customRows, q],
    );
    const filteredVpSections = useMemo(
        () => vpSections
            .map(s => ({
                ...s,
                items: q ? s.items.filter(vp => vp.label.toLowerCase().includes(q) || vp.id.toLowerCase().includes(q)) : s.items,
            }))
            .filter(s => s.items.length > 0),
        [vpSections, q],
    );

    const openAll = () => {
        setActiveView({ type: 'dashboards' });
        navigate('/dashboards');
        setCollapsed(true);
    };

    const openCustom = (id: string, sharedShadowed: boolean) => {
        setActiveView(viewFor(id, sharedShadowed ? 'shared' : undefined));
        navigate(`/dashboards/${encodeURIComponent(id)}`);
        setCollapsed(true);
    };

    const openViewpoint = (vpId: string) => {
        const dashId = viewpointDashboardId(vpId);
        setActiveView({ type: 'custom-dashboard', dashboardId: dashId });
        navigate(`/dashboards/${encodeURIComponent(dashId)}`);
        setCollapsed(true);
    };

    if (collapsed) {
        return (
            <button
                type="button"
                className="ds-rail"
                onClick={() => setCollapsed(false)}
                title="Expand dashboards menu"
                aria-label="Expand dashboards menu"
            >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="18" height="18" rx="2" />
                    <path d="M9 3v18" />
                    <path d="m14 9 3 3-3 3" />
                </svg>
                <span className="ds-rail-label">Dashboards</span>
            </button>
        );
    }

    return (
        <aside className="ds-sidebar" aria-label="Dashboards navigation">
            <div className="ds-head">
                <span className="ds-head-title">Dashboards</span>
                <button
                    type="button"
                    className="ds-collapse-btn"
                    onClick={() => setCollapsed(true)}
                    title="Minimize menu"
                    aria-label="Minimize dashboards menu"
                >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="3" y="3" width="18" height="18" rx="2" />
                        <path d="M9 3v18" />
                        <path d="m16 15-3-3 3-3" />
                    </svg>
                </button>
            </div>

            <div className="ds-search-wrap">
                <input
                    type="search"
                    className="ds-search"
                    placeholder="Filter dashboards…"
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                    aria-label="Filter dashboards"
                />
            </div>

            <nav className="ds-nav">
                <button
                    type="button"
                    className={`ds-item${!activeId ? ' is-active' : ''}`}
                    onClick={openAll}
                >
                    <span className="ds-item-label">All Dashboards</span>
                </button>

                {filteredCustom.length > 0 && (
                    <div className="ds-section">
                        <div className="ds-section-title">Custom dashboards</div>
                        {filteredCustom.map(d => {
                            const isShadowed = d.scope === 'shared' && shadowed.has(d.id);
                            return (
                                <button
                                    key={`${d.scope}:${d.id}`}
                                    type="button"
                                    className={`ds-item${activeId === d.id ? ' is-active' : ''}`}
                                    onClick={() => openCustom(d.id, isShadowed)}
                                >
                                    <span className="ds-item-label">{d.title}</span>
                                    <span className={`ds-scope-dot ds-scope-dot--${d.scope}`} title={d.scope === 'user' ? 'Only me' : 'Shared'} />
                                </button>
                            );
                        })}
                    </div>
                )}

                {filteredVpSections.map(sec => (
                    <div key={sec.title} className="ds-section">
                        <div className="ds-section-title">{sec.title}</div>
                        {sec.items.map(vp => {
                            const id = viewpointDashboardId(vp.id);
                            return (
                                <button
                                    key={vp.id}
                                    type="button"
                                    className={`ds-item${activeId === id ? ' is-active' : ''}`}
                                    onClick={() => openViewpoint(vp.id)}
                                >
                                    <span className="ds-item-label">{vp.label}</span>
                                </button>
                            );
                        })}
                    </div>
                ))}
            </nav>
        </aside>
    );
}
