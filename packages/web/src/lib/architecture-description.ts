// ─── ISO/IEC/IEEE 42010 Architecture Description helpers (P4.2–P4.4) ─────────
//
// Pure projections over MemoModelDTO: stakeholder → concern → framing viewpoint
// → views of the chosen system; ontology-proposed viewpoints for a new view;
// cross-view correspondences; and elements of a view's kinds not yet exposed.
// Zero hardcoded kind/stage names, and no standard clause numbers.
// ─────────────────────────────────────────────────────────────────────────────

import {
    homeOfView, indexKinds, kindConformsTo,
    type DiagramDTO, type MemoElement, type MemoModelDTO, type ViewpointDTO,
} from '@engine/browser';

export interface StakeholderConcernRow {
    stakeholderId: string;
    stakeholderLabel: string;
    concernId: string;
    concernLabel: string;
    viewpoints: ViewpointDTO[];
    views: DiagramDTO[];
    covered: boolean;
}

export interface ViewCorrespondence {
    viewA: DiagramDTO;
    viewB: DiagramDTO;
    relationType: string;
    linkCount: number;
    samplePairs: { sourceName: string; targetName: string }[];
}

export interface ViewPreviewSpec {
    name: string;
    shortName: string;
    viewpointName: string;
    subjectId?: string;
    exposedIds: string[];
    rationale?: string;
}

export function humanize42010Name(raw: string): string {
    const leaf = raw.split(/::|\./).pop() ?? raw;
    return leaf
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .replace(/[_-]+/g, ' ')
        .replace(/^\w/, c => c.toUpperCase())
        .trim();
}

function viewsInScope(model: MemoModelDTO, workspace: string | null): DiagramDTO[] {
    const diagrams = model.diagrams ?? [];
    if (!workspace) return diagrams;
    return diagrams.filter(d => homeOfView(d, model.workspaceMembership) === workspace);
}

function viewpointsMatchDiagram(vp: ViewpointDTO, diagram: DiagramDTO): boolean {
    if (!diagram.viewpointId) return false;
    return diagram.viewpointId === vp.id || diagram.viewpointId === vp.name;
}

/**
 * P4.2: Per stakeholder, every concern framed by ontology viewpoints, the
 * framing viewpoints, and the chosen system's views that conform to them.
 */
export function stakeholderConcernRows(model: MemoModelDTO, workspace: string | null): StakeholderConcernRow[] {
    const viewpoints = model.viewpoints ?? [];
    const scopedViews = viewsInScope(model, workspace);
    const map = new Map<string, { stakeholderId: string; concernId: string; viewpoints: ViewpointDTO[] }>();

    for (const vp of viewpoints) {
        const stakeholders = vp.stakeholders ?? [];
        const concerns = vp.framedConcerns ?? [];
        if (stakeholders.length === 0 || concerns.length === 0) continue;
        for (const stakeholderId of stakeholders) {
            for (const concernId of concerns) {
                const key = `${stakeholderId}::${concernId}`;
                const entry = map.get(key) ?? { stakeholderId, concernId, viewpoints: [] };
                if (!entry.viewpoints.some(v => v.id === vp.id)) entry.viewpoints.push(vp);
                map.set(key, entry);
            }
        }
    }

    const rows: StakeholderConcernRow[] = [];
    for (const { stakeholderId, concernId, viewpoints: framing } of map.values()) {
        const views = scopedViews.filter(d => framing.some(vp => viewpointsMatchDiagram(vp, d)));
        rows.push({
            stakeholderId,
            stakeholderLabel: humanize42010Name(stakeholderId),
            concernId,
            concernLabel: humanize42010Name(concernId),
            viewpoints: framing,
            views,
            covered: views.length > 0,
        });
    }

    return rows.sort((a, b) =>
        a.stakeholderLabel.localeCompare(b.stakeholderLabel) || a.concernLabel.localeCompare(b.concernLabel),
    );
}

/** P4.3 step 2: Propose the ontology viewpoints that frame a stakeholder and concern. */
export function proposeViewpointsFor(model: MemoModelDTO, stakeholderId: string, concernId: string): ViewpointDTO[] {
    return (model.viewpoints ?? []).filter(vp =>
        (!stakeholderId || (vp.stakeholders ?? []).includes(stakeholderId))
        && (!concernId || (vp.framedConcerns ?? []).includes(concernId)),
    );
}

/** P4.3 step 4: Model elements in the chosen scope whose kind the viewpoint allows. */
export function componentsAllowedByViewpoint(
    model: MemoModelDTO,
    viewpoint: ViewpointDTO | undefined,
    workspace: string | null,
): MemoElement[] {
    const visibleKinds = viewpoint?.visibleKinds ?? [];
    const registry = indexKinds(model.registries?.kinds ?? []);
    const membership = model.workspaceMembership?.membership;
    return Object.values(model.elements)
        .filter(el => {
            if (el.provenance?.declaration.origin === 'dependency') return false;
            if (workspace && membership && !membership[el.id]?.includes(workspace)) return false;
            if (visibleKinds.length === 0) return true;
            return visibleKinds.some(k => kindConformsTo(el.kind, k, registry));
        })
        .sort((a, b) => a.name.localeCompare(b.name));
}

/** P4.3 preview: Render the native SysML `view` declaration before saving. */
export function buildViewPreviewSysml(spec: ViewPreviewSpec): string {
    const lines: string[] = [];
    lines.push(`view ${spec.shortName} : MemoView {`);
    lines.push(`    @MemoIdentity { :>> label = ${JSON.stringify(spec.name)}; }`);
    if (spec.rationale?.trim()) {
        lines.push(`    doc /* ${spec.rationale.trim().replace(/\*\//g, '* /')} */`);
    }
    lines.push(`    ref :>> viewpointDefinition = ${spec.viewpointName};`);
    if (spec.subjectId) {
        lines.push(`    attribute :>> subjectElement = ${JSON.stringify(spec.subjectId)};`);
    }
    for (const id of spec.exposedIds) {
        lines.push(`    expose ${id};`);
    }
    lines.push('}');
    return lines.join('\n');
}

/**
 * P4.4: Correspondences between pairs of views in the chosen system — every
 * pair of distinct views joined by model relationships whose ends live in
 * each view.
 */
export function viewCorrespondences(model: MemoModelDTO, workspace: string | null): ViewCorrespondence[] {
    const views = viewsInScope(model, workspace).filter(v => (v.elementIds?.length ?? 0) > 0);
    if (views.length < 2) return [];

    const viewSets = views.map(v => ({ view: v, ids: new Set(v.elementIds ?? []) }));
    const buckets = new Map<string, ViewCorrespondence>();

    const structuralTypes = new Set(['composes', 'specialization']);
    for (const rel of model.relationships) {
        if (structuralTypes.has(rel.type)) continue;
        const sourceViews = viewSets.filter(vs => vs.ids.has(rel.sourceId));
        const targetViews = viewSets.filter(vs => vs.ids.has(rel.targetId));
        for (const sv of sourceViews) {
            for (const tv of targetViews) {
                if (sv.view.id === tv.view.id) continue;
                const [first, second] = sv.view.id < tv.view.id ? [sv.view, tv.view] : [tv.view, sv.view];
                const key = `${first.id}|${second.id}|${rel.type}`;
                const entry = buckets.get(key) ?? {
                    viewA: first,
                    viewB: second,
                    relationType: rel.type,
                    linkCount: 0,
                    samplePairs: [],
                };
                entry.linkCount += 1;
                if (entry.samplePairs.length < 3) {
                    entry.samplePairs.push({
                        sourceName: model.elements[rel.sourceId]?.name ?? rel.sourceId,
                        targetName: model.elements[rel.targetId]?.name ?? rel.targetId,
                    });
                }
                buckets.set(key, entry);
            }
        }
    }

    return [...buckets.values()].sort((a, b) =>
        b.linkCount - a.linkCount || a.viewA.name.localeCompare(b.viewA.name) || a.viewB.name.localeCompare(b.viewB.name),
    );
}

/**
 * P4.4: Elements of a view's viewpoint kinds that exist in the model (within
 * the chosen system) and are not yet exposed in the view. Never auto-added.
 */
export function newElementsNotInView(
    model: MemoModelDTO,
    view: DiagramDTO,
    workspace: string | null,
): MemoElement[] {
    const vp = (model.viewpoints ?? []).find(candidate => viewpointsMatchDiagram(candidate, view));
    if (!vp || (vp.visibleKinds?.length ?? 0) === 0) return [];
    const exposed = new Set(view.elementIds ?? []);
    return componentsAllowedByViewpoint(model, vp, workspace).filter(el => !exposed.has(el.id));
}
