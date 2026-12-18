import { splitDirectiveOptions, diagramDescription, type DiagramDTO, type MemoModelDTO, type RoleViewDTO } from '@engine/browser';
import { packageDashboardId, viewpointElement } from '../dashboard/viewpoint-dashboard';
import { featureViewpoints, featureViewpointsAmong } from './feature-viewpoints';
import { viewpointsVisibleToRole } from './role-viewpoints';
import { listsBySystem, sectionRank, type SystemSection } from './system-sections';
import { sortViewpointsByOntologyLayer } from './viewpoint-order';

export function viewWriteup(model: MemoModelDTO, diagram?: DiagramDTO | null, ref = diagram?.id ?? '') {
    const viewEl = (diagram?.elementId && model.elements[diagram.elementId]) || model.elements[ref];
    const attrs = viewEl?.attributes;
    const shortDesc = attrs?.shortDescription?.trim() || (diagram && diagramDescription(model, diagram)) || attrs?.description?.trim() || '';
    const prose = attrs?.longDescription?.trim() || attrs?.viewWriteup?.trim() || attrs?.writeup?.trim() || viewEl?.doc?.trim() || '';
    const longDesc = prose.replace(/\s+/g, ' ') === shortDesc.replace(/\s+/g, ' ') ? '' : prose;
    return { viewEl, shortDesc, longDesc };
}

export interface BookChapter {
    id: string;
    title: string;
    intro?: string;
    featureId?: string;
    group?: string;
    sections: DiagramDTO[];
}

/** A section may belong to several chapters. Never move a role-hidden view into the appendix. */
export function viewpointChapters(model: MemoModelDTO, diagrams: DiagramDTO[], role: string | null,
    roleViews?: readonly RoleViewDTO[], wholeModel = model): BookChapter[] {
    const declared = model.viewpoints ?? [];
    const visible = viewpointsVisibleToRole(declared, role, roleViews);
    const ids = new Set(declared.filter(v => !v.id.startsWith('__')).map(v => v.id));
    const { features, featureSpecific } = featureViewpointsAmong(featureViewpoints(wholeModel), diagrams, () => false);
    const groups = new Map<string, DiagramDTO[]>();
    const other: DiagramDTO[] = [];
    for (const d of diagrams) {
        if (featureSpecific.has(d.id)) continue;
        const memberships = new Set([d.viewpointId, ...(d.viewpointIds ?? [])].filter(id => ids.has(id)));
        if (!memberships.size) other.push(d);
        for (const id of memberships) {
            const group = groups.get(id) ?? [];
            group.push(d);
            groups.set(id, group);
        }
    }
    const chapters: BookChapter[] = [];
    const byId = new Map(declared.map(v => [v.id, v]));
    // A specialist viewpoint inherits its nearest authored layer. The layer
    // can frame a chapter even when it has no views of its own.
    const layerOf = (vp: typeof declared[number]) => {
        const visited = new Set<string>();
        while (!vp.explorerLane && vp.parentId && !visited.has(vp.id)) {
            visited.add(vp.id);
            const parent = byId.get(vp.parentId);
            if (!parent) break;
            vp = parent;
        }
        return vp;
    };
    const layers = sortViewpointsByOntologyLayer([...new Set(visible.map(layerOf))]);
    const ordered = sortViewpointsByOntologyLayer(visible).sort((a, b) =>
        layers.indexOf(layerOf(a)) - layers.indexOf(layerOf(b)));
    for (const vp of ordered) {
        const sections = groups.get(vp.id);
        if (!sections?.length) continue;
        const el = viewpointElement(model, vp);
        const intro = el?.attributes?.shortDescription || el?.attributes?.description || el?.doc;
        const layer = layerOf(vp);
        const lane = layer.explorerLane === 'architecture' ? 'Architecture'
            : layer.explorerLane === 'assurance' ? 'Assurance' : vp.category?.label ?? 'Other viewpoints';
        const group = layer === vp ? lane : layer.label.replace(/ Viewpoint$/i, '') || lane;
        chapters.push({ id: vp.id, title: vp.label, intro, sections, group });
    }
    for (const feature of features) {
        const el = model.elements[feature.featureId];
        chapters.push({ group: 'Features', id: 'feature:' + feature.featureId, featureId: feature.featureId, title: feature.label,
            intro: el?.attributes?.shortDescription || el?.doc, sections: feature.diagrams });
    }
    if (other.length) chapters.push({ group: 'Other', id: '__other', title: 'Other views', sections: other });
    const byGroup = new Map<string, BookChapter[]>();
    for (const chapter of chapters) {
        const group = chapter.group ?? 'Other';
        if (!byGroup.has(group)) byGroup.set(group, []);
        byGroup.get(group)!.push(chapter);
    }
    return [...byGroup.values()].flat();
}

/** Follow explicit chapter references without making the article a second membership list.
 * A passage comparing several diagrams stays in the overview. Only exact IDs can
 * assign prose to a view, since a fuzzy match could credit the wrong section. */
export function chapterReading(chapter: BookChapter, article = '', packageArticle?: (id: string) => string | undefined) {
    const byRef = new Map<string, DiagramDTO>();
    for (const view of chapter.sections) {
        byRef.set(view.id, view);
        if (view.shortId) byRef.set(view.shortId, view);
    }
    const ordered = new Set<DiagramDTO>();
    const passages = new Map<string, string>();
    function collect(source: string, allowed?: Set<string>) {
        const body = source.replace(/^```[^\n]*\n[\s\S]*?^```\s*$/gm, '');
        for (const block of body.split(/^#{1,3}[ \t]+.*$/m).slice(1)) {
            const embeds = [...block.matchAll(/\{\{diagram:([^}\n]+)\}\}/g)];
            for (const embed of embeds) {
                const view = byRef.get(splitDirectiveOptions(embed[1]).ref);
                if (!view || (allowed && !allowed.has(view.id))) continue;
                ordered.add(view);
                if (embeds.length !== 1 || passages.has(view.id)) continue;
                const text = block.replace(embed[0], '').trim();
                if (text && !text.includes('{{')) passages.set(view.id, text);
            }
        }
    }
    collect(article);
    if (packageArticle) {
        const packages = new Map<string, Set<string>>();
        for (const view of chapter.sections) {
            const path = (view as DiagramDTO & { package?: string }).package;
            if (!path) continue;
            const id = packageDashboardId(path);
            const ids = packages.get(id) ?? new Set<string>();
            ids.add(view.id);
            packages.set(id, ids);
        }
        for (const [id, ids] of packages) {
            const text = packageArticle(id);
            if (text) collect(text, ids);
        }
    }
    for (const view of chapter.sections) ordered.add(view);
    return { ...chapter, sections: [...ordered], article, passages };
}


/** Only a saved chapter-to-view link contributes sections to a book. */
export function linkedChapters(book: { chapters: string[]; sections?: Record<string, string[]> }, catalog: BookChapter[]) {
    const byId = new Map(catalog.map(c => [c.id, c]));
    return [...new Set(book.chapters)].flatMap(id => {
        const c = byId.get(id);
        if (!c) return [];
        const views = new Map(c.sections.map(d => [d.id, d]));
        const sections = [...new Set(book.sections?.[id])].flatMap(ref => views.get(ref) ?? []);
        return sections.length ? [{ ...c, sections }] : [];
    });
}

export function bookVolumes(model: MemoModelDTO, books: readonly { systemId?: string }[] = []): SystemSection<DiagramDTO>[] {
    const membership = model.workspaceMembership;
    if (!listsBySystem(membership)) return [];
    const linked = new Set(books.map(b => b.systemId));
    return membership.workspaces.filter(w => {
        const origin = model.elements[w.root]?.attributes?.origin?.split('::').pop();
        return w.scope !== 'virtual' && origin !== 'external'
            && (w.scope === 'sos' || origin === 'internal' || linked.has(w.root));
    })
        .map(w => ({ key: 'ws:' + w.root, root: w.root, label: w.name, scope: w.scope, items: [] }))
        .sort((a, b) => sectionRank(a.root, membership) - sectionRank(b.root, membership)
            || a.label.localeCompare(b.label));
}

export function selectedVolume(volumes: SystemSection<DiagramDTO>[], params: URLSearchParams, workspace: string | null) {
    return volumes.find(v => v.key === params.get('bookSystem'))
        ?? volumes.find(v => v.root === workspace)
        ?? volumes[0];
}

/** Keep general chapter prose, but omit passages illustrating a different system.
 * Resolve against the full model first so a partial name cannot match another view. */
export function volumeArticle(article: string, model: MemoModelDTO, owned: Set<string>) {
    return article.split(/(?=^#{1,6}[ \t]+)/m).filter(block => {
        for (const match of block.matchAll(/\{\{diagram:([^}\n]+)\}\}/g)) {
            const ref = splitDirectiveOptions(match[1]).ref;
            const hits = model.diagrams?.filter(d => d.id === ref || d.shortId === ref);
            if (hits?.length !== 1 || !owned.has(hits[0].id)) return false;
        }
        return true;
    }).join('').trim();
}
