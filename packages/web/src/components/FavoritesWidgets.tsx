// ─── Home widgets: favorites, and what was opened last ──────────────────────
//
//   {{widget:favorites}}        what this person marked as favorites
//   {{widget:recent-views}}     the views they opened last
//   {{widget:recent-elements}}  the elements they opened last
//   {{widget:jump-back-in}}     what they opened last, or starred, as rows of three
//
// All three are this person's own (memo.user.yaml), so they belong on a dashboard, never in a DHF document.
// ─────────────────────────────────────────────────────────────────────────────

import { useState } from 'react';
import type { FavoriteDTO, MemoModelDTO } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { describeFavorite, favoriteMembers, type FavoriteEntry } from '../lib/favorites';
import { elementIdTitle } from '../lib/trace-labels';
import { viewpointDashboardId } from '../dashboard/dashboards';
import { ontologyLabel } from '../lib/ontology-labels';
import { FavoriteToggle } from './FavoriteToggle';
import '../views/home-dashboard.css';
import { Rail, RailCard } from './ui/Rail';
import { GLYPHS, ListColumn, ListRow } from './ui/Cards';
import { ItemColors } from './ItemColors';
import { Segmented } from './ui/Controls';
import { useShelfNote } from './ui/Shelf';

const kindLabelIn = (model: MemoModelDTO) => (kind: string) => ontologyLabel(model.registries, kind);


/** Open what a favorite, or a recent entry, points at, the way the command palette does. */
function useOpen() {
    const selectElement = useModelStore(s => s.selectElement);
    const setActiveView = useModelStore(s => s.setActiveView);
    const selectViewpoint = useModelStore(s => s.selectViewpoint);
    const setExplorerTab = useModelStore(s => s.setExplorerTab);
    return {
        element: (id: string) => { selectElement(id); setExplorerTab('model'); },
        view: (model: MemoModelDTO, id: string) => {
            const view = (model.diagrams ?? []).find(diagram => diagram.id === id);
            setActiveView({ type: 'diagram', diagramId: id });
            selectViewpoint(view && view.viewpointId !== '__model' ? view.viewpointId : null);
            setExplorerTab('views');
        },
        viewpoint: (id: string) => {
            selectViewpoint(id);
            setActiveView({ type: 'custom-dashboard', dashboardId: viewpointDashboardId(id) });
        },
    };
}

/** A card's small line: what it is, then the id it is read by. */
function kicker(what: string, id?: string, missing?: boolean): string {
    if (missing) return 'No longer in the model';
    return id ? `${what} · ${id}` : what;
}

/** The members of a favorite folder or package, as a rail of their own under the favorites. */
function MembersRail({ model, entry, onClose }: { model: MemoModelDTO; entry: FavoriteEntry; onClose: () => void }) {
    const open = useOpen();
    const members = favoriteMembers(model, entry.favorite);
    return (
        <div className="memo-widget hd-members">
            <div className="hd-members-head">
                <span><strong>{entry.title}</strong> · {members.length} {members.length === 1 ? 'element' : 'elements'}</span>
                <button type="button" onClick={onClose}>Close</button>
            </div>
            <Rail label={`In ${entry.title}`}>
                {members.map(element => {
                    const { id, title } = elementIdTitle(element, element.id);
                    return <RailCard key={element.id} kicker={kicker(kindLabelIn(model)(element.kind), id)} title={title} onOpen={() => open.element(element.id)} />;
                })}
            </Rail>
        </div>
    );
}

export function FavoritesWidget() {
    const model = useModelStore(s => s.model);
    const favorites = useModelStore(s => s.favorites);
    const toggleFavorite = useModelStore(s => s.toggleFavorite);
    const open = useOpen();
    const [shown, setShown] = useState<string | null>(null);
    if (!model) return null;
    if (favorites.length === 0) {
        return <p className="memo-widget hd-empty"><em>No favorites yet. Use the star on a view, a viewpoint or an element, or <strong>Add to favorites</strong> on a folder or package in the Model Explorer.</em></p>;
    }
    const keyOf = (favorite: FavoriteDTO) => `${favorite.type}|${favorite.ref}|${favorite.packageName ?? ''}`;
    const entries = favorites.map(favorite => describeFavorite(model, favorite, kindLabelIn(model)));
    const opened = entries.find(entry => keyOf(entry.favorite) === shown);
    return (
        <>
            <Rail label="Favorites">
                {entries.map(entry => {
                    const { favorite } = entry;
                    const isGroup = favorite.type === 'package' || favorite.type === 'folder';
                    const onOpen = entry.missing ? undefined
                        : favorite.type === 'element' ? () => open.element(favorite.ref)
                            : favorite.type === 'view' ? () => open.view(model, favorite.ref)
                                : favorite.type === 'viewpoint' ? () => open.viewpoint(favorite.ref)
                                    : () => setShown(current => current === keyOf(favorite) ? null : keyOf(favorite));
                    const corner = entry.missing
                        ? <button type="button" className="hd-remove" onClick={() => toggleFavorite(favorite)}>Remove</button>
                        : <FavoriteToggle favorite={favorite} />;
                    return <RailCard key={keyOf(favorite)} kicker={kicker(entry.what, entry.id, entry.missing)} title={entry.title} faded={entry.missing}
                        caption={isGroup ? `${favoriteMembers(model, favorite).length} elements` : undefined} onOpen={onOpen} corner={corner} />;
                })}
            </Rail>
            {opened && <MembersRail model={model} entry={opened} onClose={() => setShown(null)} />}
        </>
    );
}

export function RecentViewsWidget() {
    const model = useModelStore(s => s.model);
    const recentViews = useModelStore(s => s.recentViews);
    const open = useOpen();
    if (!model) return null;
    if (recentViews.length === 0) return <p className="memo-widget hd-empty"><em>No views opened yet.</em></p>;
    return (
        <Rail label="Recent views">
            {recentViews.map(ref => {
                const entry = describeFavorite(model, { type: 'view', ref }, kindLabelIn(model));
                return <RailCard key={ref} kicker={kicker(entry.what, entry.id, entry.missing)} title={entry.title} faded={entry.missing}
                    onOpen={entry.missing ? undefined : () => open.view(model, ref)} corner={entry.missing ? undefined : <FavoriteToggle favorite={{ type: 'view', ref }} />} />;
            })}
        </Rail>
    );
}

export function RecentElementsWidget() {
    const model = useModelStore(s => s.model);
    const recentElements = useModelStore(s => s.recentlyVisited);
    const open = useOpen();
    if (!model) return null;
    if (recentElements.length === 0) return <p className="memo-widget hd-empty"><em>No elements opened yet.</em></p>;
    return (
        <Rail label="Recent elements">
            {recentElements.map(ref => {
                const entry = describeFavorite(model, { type: 'element', ref }, kindLabelIn(model));
                return <RailCard key={ref} kicker={kicker(entry.what, entry.id, entry.missing)} title={entry.title} faded={entry.missing}
                    onOpen={entry.missing ? undefined : () => open.element(ref)} corner={entry.missing ? undefined : <FavoriteToggle favorite={{ type: 'element', ref }} />} />;
            })}
        </Rail>
    );
}

/** How a row looks by what it is: its icon, and the menu item whose colour it has (lib/item-colors.ts). */
const LOOK: Record<FavoriteDTO['type'], { icon: string; item: string }> = {
    view: { icon: GLYPHS.view, item: 'view-explorer' },
    element: { icon: GLYPHS.element, item: 'model-tree' },
    viewpoint: { icon: GLYPHS.viewpoint, item: 'viewpoints' },
    folder: { icon: GLYPHS.folder, item: 'model-tree' },
    package: { icon: GLYPHS.folder, item: 'model-tree' },
};

type JumpTab = 'recent' | 'starred';
const JUMP_TABS: readonly { value: JumpTab; label: string }[] = [{ value: 'recent', label: 'Recent' }, { value: 'starred', label: 'Starred' }];

/** In threes, the way the rail shows them: each three is one card of rows. */
function inThrees<T>(items: T[]): T[][] {
    const out: T[][] = [];
    for (let at = 0; at < items.length; at += 3) out.push(items.slice(at, at + 3));
    return out;
}

/**
 * What this person opened last (views, then elements) or starred, as rows of three in cards that scroll sideways.
 * A starred folder or package opens its members in a rail under them.
 */
export function JumpBackInWidget() {
    const model = useModelStore(s => s.model);
    const favorites = useModelStore(s => s.favorites);
    const recentViews = useModelStore(s => s.recentViews);
    const recentElements = useModelStore(s => s.recentlyVisited);
    const toggleFavorite = useModelStore(s => s.toggleFavorite);
    const open = useOpen();
    const [tab, setTab] = useState<JumpTab>('recent');
    const [shown, setShown] = useState<string | null>(null);
    const recent: FavoriteDTO[] = [
        ...recentViews.map(ref => ({ type: 'view' as const, ref })),
        ...recentElements.map(ref => ({ type: 'element' as const, ref })),
    ];
    const list = tab === 'recent' ? recent : favorites;
    useShelfNote(tab === 'recent' ? `${recent.length} recent` : `${favorites.length} starred`);
    if (!model) return null;
    const keyOf = (favorite: FavoriteDTO) => `${favorite.type}|${favorite.ref}|${favorite.packageName ?? ''}`;
    const entries = list.map(favorite => describeFavorite(model, favorite, kindLabelIn(model)));
    const opened = tab === 'starred' ? entries.find(entry => keyOf(entry.favorite) === shown) : undefined;
    const openOf = (entry: FavoriteEntry) => {
        const { favorite } = entry;
        if (entry.missing) return undefined;
        if (favorite.type === 'element') return () => open.element(favorite.ref);
        if (favorite.type === 'view') return () => open.view(model, favorite.ref);
        if (favorite.type === 'viewpoint') return () => open.viewpoint(favorite.ref);
        return () => setShown(current => current === keyOf(favorite) ? null : keyOf(favorite));
    };
    return (
        <div className="memo-widget">
            <div className="hd-jump-tabs"><Segmented label="Show" options={JUMP_TABS} value={tab} onChange={setTab} /></div>
            {entries.length === 0
                ? <p className="hd-empty"><em>{tab === 'recent' ? 'Nothing opened yet.' : 'No favorites yet. Use the star on a view, a viewpoint or an element, or Add to favorites on a folder or package in the Model Explorer.'}</em></p>
                : (
                    <Rail label={tab === 'recent' ? 'Recent' : 'Starred'} per={2.12}>
                        {inThrees(entries).map((three, column) => (
                            <ListColumn key={column}>
                                {three.map(entry => {
                                    const isGroup = entry.favorite.type === 'package' || entry.favorite.type === 'folder';
                                    const what = kicker(entry.what, entry.id, entry.missing);
                                    return <ItemColors key={keyOf(entry.favorite)} of={LOOK[entry.favorite.type].item}><ListRow icon={LOOK[entry.favorite.type].icon} title={entry.title} faded={entry.missing}
                                        caption={isGroup && !entry.missing ? `${what} · ${favoriteMembers(model, entry.favorite).length} elements` : what}
                                        onOpen={openOf(entry)}
                                        corner={entry.missing
                                            ? (tab === 'starred' ? <button type="button" className="hd-remove" onClick={() => toggleFavorite(entry.favorite)}>Remove</button> : undefined)
                                            : <FavoriteToggle favorite={entry.favorite} />} /></ItemColors>;
                                })}
                            </ListColumn>
                        ))}
                    </Rail>
                )}
            {opened && <MembersRail model={model} entry={opened} onClose={() => setShown(null)} />}
        </div>
    );
}
