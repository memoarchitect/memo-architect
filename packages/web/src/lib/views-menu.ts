// ─── The project's own entries in the Views menu ─────────────────────────────
//
// A project names a heading and, under it, the viewpoints a team opens often (`preferences.viewsMenu` in
// memo.package.yaml). An entry opens the views of its viewpoint as one page: the first view, with the others as tabs
// beside it. Architect names no subject here; which entries there are is the project's.
// ─────────────────────────────────────────────────────────────────────────────

import { homeOfView, type DiagramDTO, type MemoModelDTO } from '@engine/browser';
import type { ActiveView } from '../store/model-store';
import { matrixViewOf } from './matrix-views';

export interface ViewsMenuEntry { id: string; heading: string; label: string; views: DiagramDTO[] }

const ofOneSystem = (model: MemoModelDTO | null, view: DiagramDTO): boolean => {
    const home = homeOfView(view, model?.workspaceMembership);
    return model?.workspaceMembership?.workspaces.find(workspace => workspace.root === home)?.scope === 'system';
};

const conforms = (view: DiagramDTO, viewpoint: string): boolean =>
    [view.viewpointId, ...(view.viewpointIds ?? [])].some(id => id === viewpoint);

/** What the systems share before what one system has, and tables before matrices, each in the order of their ids. */
const inOrder = (model: MemoModelDTO | null) => (a: DiagramDTO, b: DiagramDTO): number =>
    Number(ofOneSystem(model, a)) - Number(ofOneSystem(model, b)) || Number(!!matrixViewOf(a)) - Number(!!matrixViewOf(b)) || (a.shortId ?? a.id).localeCompare(b.shortId ?? b.id, undefined, { numeric: true });

/** The entries whose viewpoint the model has, with its views. A viewpoint is named by its id or by its name in the model. */
export function viewsMenuEntries(menu: Record<string, Record<string, string>>, model: MemoModelDTO | null): ViewsMenuEntry[] {
    return Object.entries(menu).flatMap(([heading, entries]) => Object.entries(entries).flatMap(([label, named]) => {
        const viewpoint = model?.viewpoints?.find(candidate => candidate.id === named || candidate.name === named);
        const views = viewpoint ? (model?.diagrams ?? []).filter(view => conforms(view, viewpoint.id)).sort(inOrder(model)) : [];
        return views.length > 0 ? [{ id: `${heading}/${label}`, heading, label, views }] : [];
    }));
}

/** The page that shows a view: a matrix on its own screen, any other view on the canvas. */
export const pageOfView = (view: DiagramDTO): ActiveView => matrixViewOf(view) ?? { type: 'diagram', diagramId: view.id };

/** The view the open page shows, among these. */
export function openViewOf(views: readonly DiagramDTO[], page: ActiveView): DiagramDTO | undefined {
    return views.find(view => {
        const at = pageOfView(view);
        if (at.type !== page.type) return false;
        return at.type === 'diagram' ? at.diagramId === (page as typeof at).diagramId
            : 'definitionId' in at && at.definitionId === (page as { definitionId?: string }).definitionId;
    });
}
