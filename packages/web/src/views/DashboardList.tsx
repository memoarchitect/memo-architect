// ─── DashboardList ───────────────────────────────────────────────────────────
//
// Dashboards gallery with a collapsible left selection menu and Apple TV+
// style grouped shelves (Custom Dashboards + Viewpoint Dashboards grouped by
// ontology category), matching the main dashboard card language.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { homeOfView, type DashboardScope } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { useWorkspaceModel } from '../store/scoped-model';
import { workspaceOptions } from '../lib/workspace-scope';
import { useCreateDashboard } from '../store/create-dashboard';
import {
    SCOPE_HINT,
    dashboardChoices,
    dashboardFirstLine,
    listedViewpoints,
    viewpointDashboardId,
    viewpointGroups,
    viewpointsInCategory,
    viewpointsWithoutCategory,
} from '../dashboard/dashboards';
import { viewFor } from './DashboardPage';
import { DashboardSidebar } from './DashboardSidebar';
import { Rail } from '../components/ui/Rail';
import { ArtCard, GLYPHS, PreviewCard, toneOf } from '../components/ui/Cards';
import { AddTile, PageTileForm } from '../components/ui/PageTiles';
import { Segmented } from '../components/ui/Controls';
import './dashboard-workspace.css';

const SCOPE_CHOICES = [
    { value: 'user' as const, label: 'Only me', title: SCOPE_HINT.user },
    { value: 'shared' as const, label: 'Shared', title: SCOPE_HINT.shared },
];

function NewDashboardTile() {
    const { create, busy, error } = useCreateDashboard();
    const [open, setOpen] = useState(false);
    const [title, setTitle] = useState('');
    const [scope, setScope] = useState<DashboardScope>('user');

    if (!open) return <AddTile label="New dashboard" onAdd={() => setOpen(true)} />;
    const close = () => { setOpen(false); setTitle(''); };

    return (
        <PageTileForm>
            <form
                onSubmit={event => {
                    event.preventDefault();
                    void create(title, scope).then(made => { if (made) close(); });
                }}
                onKeyDown={event => { if (event.key === 'Escape') close(); }}
                style={{ display: 'contents' }}
            >
                <input
                    className="pt-input"
                    aria-label="New dashboard title"
                    placeholder="Dashboard title"
                    autoFocus
                    value={title}
                    onChange={event => setTitle(event.target.value)}
                />
                <div className="pt-actions">
                    <Segmented label="Who sees it" options={SCOPE_CHOICES} value={scope} onChange={setScope} />
                    <span className="pt-spacer" />
                    <button type="button" className="pt-button" onClick={close}>Cancel</button>
                    <button
                        type="submit"
                        className="pt-button pt-button--primary"
                        disabled={busy || !title.trim()}
                    >
                        {busy ? 'Creating…' : 'Create'}
                    </button>
                </div>
                {error && <div role="alert" className="pt-error">{error}</div>}
            </form>
        </PageTileForm>
    );
}

/** A viewpoint dashboard's caption: its views, and who wrote its page. With no page it shows its views as they are. */
export function viewpointCaption(views: number, scope?: 'shared' | 'user' | string): string {
    const count = `${views} view${views === 1 ? '' : 's'}`;
    if (!scope) return count;
    return `${count} · ${scope === 'shared' ? 'written by the team' : 'your notes'}`;
}

export function DashboardList() {
    const navigate = useNavigate();
    const dashboards = useModelStore(s => s.dashboards);
    const dashboardsLoaded = useModelStore(s => s.dashboardsLoaded);
    const model = useWorkspaceModel();
    const workspace = useModelStore(s => s.workspace);
    const setActiveView = useModelStore(s => s.setActiveView);

    const { others: rows } = useMemo(() => dashboardChoices(dashboards, model), [dashboards, model]);
    const shadowed = useMemo(
        () => new Set(dashboards.filter(d => d.scope === 'user').map(d => d.id)),
        [dashboards],
    );

    const vpShelves = useMemo(() => {
        const systems = workspaceOptions(model?.workspaceMembership);
        // When viewing the whole model across multiple systems, group viewpoint cards by system.
        if (!workspace && model && systems.length > 1) {
            const all = listedViewpoints(model);
            const bySystem = new Map<string, typeof all>();
            const shared: typeof all = [];
            for (const vp of all) {
                const diagrams = (model.diagrams ?? []).filter(d => d.viewpointId === vp.id);
                const homes = new Set(diagrams.map(d => homeOfView(d, model.workspaceMembership)).filter((h): h is string => Boolean(h)));
                if (homes.size === 0) {
                    shared.push(vp);
                } else {
                    for (const home of homes) {
                        const list = bySystem.get(home);
                        const count = diagrams.filter(d => homeOfView(d, model.workspaceMembership) === home).length;
                        const entry = { ...vp, viewCount: count };
                        if (list) list.push(entry); else bySystem.set(home, [entry]);
                    }
                }
            }
            const shelves: { title: string; viewpoints: typeof all }[] = [];
            for (const sys of systems) {
                const vps = bySystem.get(sys.root);
                if (vps?.length) shelves.push({ title: sys.name, viewpoints: vps });
            }
            if (shared.length) shelves.push({ title: 'Shared & model viewpoints', viewpoints: shared });
            if (shelves.length) return shelves;
        }
        const groups = viewpointGroups(model);
        if (groups.length === 0) {
            const all = listedViewpoints(model);
            return all.length ? [{ title: 'Viewpoint dashboards', viewpoints: all }] : [];
        }
        return groups.map(g => {
            if (g.option === 'loose=yes') {
                return { title: g.title, viewpoints: viewpointsWithoutCategory(model) };
            }
            const catId = g.option.replace(/^category=/, '');
            return { title: g.title, viewpoints: viewpointsInCategory(model, catId) };
        }).filter(s => s.viewpoints.length > 0);
    }, [model, workspace]);

    return (
        <div className="ds-shell">
            <DashboardSidebar />

            <div className="ds-gallery">
                <div className="ds-gallery-inner">
                    <header className="ds-hero">
                        <h1 className="ds-hero-title">Dashboards</h1>
                        <p className="ds-hero-sub">
                            Markdown pages with live diagrams. <strong>Shared</strong> dashboards live in <code>dashboards/</code>;{' '}
                            <strong>Only me</strong> dashboards live in <code>dashboards/user/</code>.
                        </p>
                    </header>

                    {/* Custom Dashboards Apple TV+ Rail */}
                    <section className="ds-shelf">
                        <div className="ds-shelf-head">
                            <h2 className="ds-shelf-title">Custom dashboards</h2>
                            <span className="ds-shelf-count">
                                {!dashboardsLoaded ? 'Loading…' : `${rows.length} dashboard${rows.length === 1 ? '' : 's'}`}
                            </span>
                        </div>
                        <Rail label="Custom dashboards" per={3.2}>
                            {rows.map(d => {
                                const hidden = d.scope === 'shared' && shadowed.has(d.id);
                                return (
                                    <PreviewCard
                                        key={`${d.scope}:${d.id}`}
                                        title={d.title}
                                        excerpt={dashboardFirstLine(d.content, d.title)}
                                        badge={d.scope === 'user' ? 'Only me' : 'Shared'}
                                        badgeTone={d.scope === 'user' ? 2 : 1}
                                        caption={hidden ? 'your copy hides it' : undefined}
                                        onOpen={() => {
                                            setActiveView(viewFor(d.id, hidden ? 'shared' : undefined));
                                            navigate(`/dashboards/${encodeURIComponent(d.id)}`);
                                        }}
                                    />
                                );
                            })}
                            <NewDashboardTile />
                        </Rail>
                    </section>

                    {/* Category-Grouped Viewpoint Dashboard Shelves (Apple TV+ style) */}
                    {vpShelves.map(shelf => (
                        <section key={shelf.title} className="ds-shelf">
                            <div className="ds-shelf-head">
                                <h2 className="ds-shelf-title">{shelf.title}</h2>
                                <span className="ds-shelf-count">
                                    {shelf.viewpoints.length} viewpoint{shelf.viewpoints.length === 1 ? '' : 's'}
                                </span>
                            </div>
                            <Rail label={shelf.title} per={4.25}>
                                {shelf.viewpoints.map((vp, index) => {
                                    const id = viewpointDashboardId(vp.id);
                                    const file = dashboards.find(d => d.id === id);
                                    const views = vp.viewCount;
                                    return (
                                        <ArtCard
                                            key={vp.id}
                                            icon={GLYPHS.viewpoint}
                                            tone={toneOf(index)}
                                            kicker="Viewpoint"
                                            title={vp.label}
                                            onOpen={() => {
                                                setActiveView({ type: 'custom-dashboard', dashboardId: id });
                                                navigate(`/dashboards/${encodeURIComponent(id)}`);
                                            }}
                                            caption={viewpointCaption(views, file?.scope)}
                                        />
                                    );
                                })}
                            </Rail>
                        </section>
                    ))}
                </div>
            </div>
        </div>
    );
}
