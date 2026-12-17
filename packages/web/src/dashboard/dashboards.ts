// ─── Custom dashboards: resolution and built-ins ─────────────────────────────
//
// A dashboard is one markdown file in one of two scopes (the server owns the
// files; see memo-tools server/dashboard-store.ts):
//
//   shared    dashboards/<id>.md          committed
//   user      dashboards/user/<id>.md     ignored by git (project .gitignore)
//
// The same id in both scopes: the user copy shadows the shared one. The home dashboard adds
// a third, bottom layer — the built-in page below — so the landing view works
// in a project with no dashboard files at all and can be customized, then
// reset, without losing the default.
//
// Design: plans/memo-custom-dashboards.md.
// ─────────────────────────────────────────────────────────────────────────────

import type { DashboardDTO, DashboardScope, MemoModelDTO } from '@engine/browser';
import { viewpointDashboardId, viewpointDashboardMarkdown } from './viewpoint-dashboard';
import { sectionKey } from '../components/memo-markdown/sections';

export { viewpointDashboardId } from './viewpoint-dashboard';

export const HOME_DASHBOARD_ID = 'home';

const VIEWPOINTS_NOTE = 'Each viewpoint has its own page: its stakeholders and concerns, its views drawn live, and room for commentary.';

/** One section of the built-in Home: its `##` heading and what is under it. */
export interface HomeSection {
    /** The section's key: its heading as sections.ts reads it, so a fold, a hide and an order name the same thing. */
    key: string;
    title: string;
    body: string;
}

/**
 * The built-in Home's sections, in their shipped order. Each is a `##` heading, so the page shows it as a shelf that
 * folds; a person can hide them and put them in another order (Arrange), which writes this page again.
 *
 * Written text-first: headings, sentences and links are markdown a user can read and change, and widgets are kept to
 * what prose cannot draw.
 */
export const HOME_SECTIONS: readonly HomeSection[] = [
    {
        key: 'project-notes', title: 'Project notes',
        body: '_Use this space for what the numbers above cannot say: the current phase, the next milestone, and who to ask. Select **Customize** to write it._',
    },
    { key: 'model-health', title: 'Model health', body: '{{widget:health}}' },
    { key: 'jump-back-in', title: 'Jump back in', body: '{{widget:jump-back-in}}' },
    {
        key: 'viewpoints', title: 'Viewpoints',
        body: `${VIEWPOINTS_NOTE}\n\n{{widget:viewpoint-dashboards}}`,
    },
    {
        key: 'feature-dashboards', title: 'Feature dashboards',
        body: 'The pages Architect builds from the model as it is: traceability, review, statistics and more.\n\n{{widget:feature-dashboards}}',
    },
    { key: 'custom-dashboards', title: 'Custom dashboards', body: 'Pages you or the team wrote, with live diagrams.\n\n{{widget:dashboards}}' },
];

/** How one person arranged the built-in Home: sections hidden, and an order, each as `home/<section key>`. */
export interface HomeLayout {
    hidden?: readonly string[];
    order?: readonly string[];
}

/** A Home section's key as a preference names it. */
export function homeSectionRef(key: string): string {
    return `${HOME_DASHBOARD_ID}/${key}`;
}

/** The Home's sections in this person's order: the ones they placed first, in their order, then the rest as shipped. */
export function arrangedHomeSections(layout: HomeLayout = {}, model: MemoModelDTO | null = null): HomeSection[] {
    const all = homeSections(model);
    const order = (layout.order ?? []).filter(ref => all.some(section => homeSectionRef(section.key) === ref));
    const placed = order.map(ref => all.find(section => homeSectionRef(section.key) === ref)!);
    return [...placed, ...all.filter(section => !placed.includes(section))];
}

/** Count each diagram once per viewpoint, even when its primary ID is repeated. */
export function listedViewpoints(model: MemoModelDTO | null) {
    const counts = new Map<string, number>();
    for (const diagram of model?.diagrams ?? []) {
        for (const id of new Set([diagram.viewpointId, ...(diagram.viewpointIds ?? [])])) {
            if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
        }
    }
    return (model?.viewpoints ?? [])
        .filter(vp => !vp.id.startsWith('__') && counts.has(vp.id))
        .map(vp => ({ ...vp, viewCount: counts.get(vp.id)! }))
        .sort((a, b) => (a.explorerOrder ?? 999) - (b.explorerOrder ?? 999) || a.label.localeCompare(b.label));
}

/** The viewpoints in one category (`category` on each viewpoint, from the ontology), in the explorer's order. */
export function viewpointsInCategory(model: MemoModelDTO | null, categoryId: string) {
    return listedViewpoints(model).filter(vp => vp.category?.id === categoryId);
}

/** The viewpoints in no category. */
export function viewpointsWithoutCategory(model: MemoModelDTO | null) {
    return listedViewpoints(model).filter(vp => !vp.category);
}

/**
 * The viewpoint sections the Home shows: one per category the model's viewpoints belong to, titled and ordered as
 * the category says, and "Other viewpoints" for any in none. With no categories, none: the Home keeps one Viewpoints
 * section. Never read from a viewpoint's name or nesting.
 */
export function viewpointGroups(model: MemoModelDTO | null): { title: string; option: string }[] {
    const categories = new Map<string, { id: string; label: string; order?: number }>();
    for (const vp of listedViewpoints(model)) if (vp.category && !categories.has(vp.category.id)) categories.set(vp.category.id, vp.category);
    if (categories.size === 0) return [];
    const sorted = [...categories.values()].sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || a.label.localeCompare(b.label));
    return [
        ...sorted.map(category => ({ title: category.label, option: `category=${category.id}` })),
        ...(viewpointsWithoutCategory(model).length > 0 ? [{ title: 'Other viewpoints', option: 'loose=yes' }] : []),
    ];
}

/** The Home's sections for this model: the viewpoints one section, or one per category (viewpointGroups). */
export function homeSections(model: MemoModelDTO | null): HomeSection[] {
    const groups = viewpointGroups(model);
    return HOME_SECTIONS.flatMap(section => section.key !== 'viewpoints' || groups.length === 0 ? [section]
        : groups.map((group, index) => ({
            key: sectionKey(group.title), title: group.title,
            body: `${index === 0 ? `${VIEWPOINTS_NOTE}\n\n` : ''}{{widget:viewpoint-dashboards ${group.option}}}`,
        })));
}

/** The built-in Home as this person arranged it. Customizing copies it into a scope. */
export function homeMarkdown(layout: HomeLayout = {}, model: MemoModelDTO | null = null): string {
    const hidden = new Set(layout.hidden ?? []);
    const sections = arrangedHomeSections(layout, model).filter(section => !hidden.has(homeSectionRef(section.key)));
    return `---
title: Home
---
{{widget:title}}

{{widget:stats}}

${sections.map(section => `## ${section.title}\n\n${section.body}\n`).join('\n')}`;
}

/** The landing page as shipped. */
export const BUILTIN_HOME_MARKDOWN = homeMarkdown();

/** A dashboard that exists without a file, until someone customizes it. */
export interface BuiltinDashboard {
    id: string;
    title: string;
    content: string;
    /** Set for a viewpoint's generated page */
    viewpointId?: string;
}

/** Every built-in page for this model: home, arranged as this person chose, and one per viewpoint. */
export function builtinDashboards(model: MemoModelDTO | null, layout?: HomeLayout): BuiltinDashboard[] {
    const home: BuiltinDashboard = { id: HOME_DASHBOARD_ID, title: 'Home', content: homeMarkdown(layout, model) };
    const viewpoints = (model?.viewpoints ?? []).filter(vp => !vp.id.startsWith('__'));
    return [home, ...viewpoints.map(vp => ({
        id: viewpointDashboardId(vp.id),
        title: vp.label,
        content: viewpointDashboardMarkdown(model!, vp),
        viewpointId: vp.id,
    }))];
}

/**
 * Starter content for a new dashboard.
 *
 * It describes the embed syntax in words rather than showing a placeholder
 * directive: directives resolve everywhere in the source, so an example
 * `{{diagram:…}}` would render as a "not found" error on a brand-new page.
 */
export function newDashboardMarkdown(title: string): string {
    return `---
title: ${title.replace(/\n/g, ' ')}
---
# ${title}

Write the context for this dashboard here.

Click **Edit**, then **Insert diagram** to embed a live, read-only diagram. It is
written as a \`diagram:\` directive on its own line, and takes an optional
\`height=640\` after the diagram id.
`;
}

export type ResolvedScope = DashboardScope | 'builtin';

export interface ResolvedDashboard {
    id: string;
    scope: ResolvedScope;
    title: string;
    content: string;
    path?: string;
    /** The shared file this user copy hides, when there is one */
    shadows?: DashboardDTO;
    /** True when a built-in page backs this id, so deleting its file resets rather than removes */
    builtin?: boolean;
}

/**
 * The dashboard to show for an id.
 *
 * Without a pinned scope: user, then shared, then — for `home` only — the
 * built-in. A pinned scope that has no file resolves to nothing rather than
 * falling through, because a link that says "shared" must not quietly open
 * someone's own copy.
 */
export function resolveDashboard(
    dashboards: readonly DashboardDTO[],
    id: string,
    scope?: DashboardScope,
    builtins: readonly BuiltinDashboard[] = [],
): ResolvedDashboard | null {
    const user = dashboards.find(d => d.id === id && d.scope === 'user');
    const shared = dashboards.find(d => d.id === id && d.scope === 'shared');
    const pick = scope === 'user' ? user : scope === 'shared' ? shared : user ?? shared;
    if (pick) {
        return {
            id, scope: pick.scope, title: pick.title, content: pick.content, path: pick.path,
            shadows: pick.scope === 'user' ? shared : undefined,
            builtin: id === HOME_DASHBOARD_ID || builtins.some(b => b.id === id),
        };
    }
    const builtin = scope ? undefined : builtins.find(b => b.id === id)
        ?? (id === HOME_DASHBOARD_ID ? { id, title: 'Home', content: BUILTIN_HOME_MARKDOWN } : undefined);
    if (builtin) {
        return { id, scope: 'builtin', title: builtin.title, content: builtin.content, builtin: true };
    }
    return null;
}

/** Turn a title into a file-safe id: `Pump architecture` → `pump-architecture`. */
export function dashboardIdFromTitle(title: string): string {
    const slug = title.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64);
    return slug || 'dashboard';
}

/** An id not yet used in `scope`, suffixing -2, -3, … when needed. */
export function uniqueDashboardId(dashboards: readonly DashboardDTO[], base: string, scope: DashboardScope): string {
    const taken = new Set(dashboards.filter(d => d.scope === scope).map(d => d.id));
    if (!taken.has(base)) return base;
    for (let n = 2; ; n++) {
        const candidate = `${base}-${n}`;
        if (!taken.has(candidate)) return candidate;
    }
}

export const SCOPE_LABEL: Record<ResolvedScope, string> = {
    shared: 'Shared',
    user: 'Only me',
    builtin: 'Built-in',
};

export const SCOPE_HINT: Record<ResolvedScope, string> = {
    shared: 'dashboards/ — committed with the model',
    user: 'dashboards/user/ — only on this machine, ignored by git',
    builtin: 'Generated by MEMO Architect — customize to make it your own',
};

/**
 * The dashboards to offer, besides Home: one page per viewpoint, generated or written, then every other file,
 * each in its scope. Used by the Dashboard page's switcher and the list of all dashboards.
 */
export function dashboardChoices(dashboards: readonly DashboardDTO[], model: MemoModelDTO | null): {
    viewpoints: { id: string; title: string }[]; others: DashboardDTO[];
} {
    // Names only: a viewpoint's page is written out when it is opened, not to be listed.
    const viewpoints = (model?.viewpoints ?? []).filter(vp => !vp.id.startsWith('__'))
        .map(vp => ({ id: viewpointDashboardId(vp.id), title: vp.label }));
    const others = dashboards.filter(d => d.id !== HOME_DASHBOARD_ID && !viewpoints.some(page => page.id === d.id));
    return { viewpoints, others };
}

/** The page that shows a dashboard: Home is the Dashboard page itself; any other is that dashboard's page. */
export function viewFor(dashboardId: string, scope?: DashboardScope) {
    return dashboardId === HOME_DASHBOARD_ID && !scope
        ? { type: 'dashboard' as const }
        : { type: 'custom-dashboard' as const, dashboardId, scope };
}

/**
 * A dashboard's first line of prose, as plain words, for its card: past the front matter, embeds, tables, rules and
 * a heading that only repeats the title. A heading that says something else counts. Null when there is no prose.
 */
export function dashboardFirstLine(content: string, title: string): string | null {
    const body = content.replace(/^---\n[\s\S]*?\n---\n?/, '');
    const same = (text: string) => text.trim().toLowerCase() === title.trim().toLowerCase();
    for (const raw of body.split('\n')) {
        const line = raw.trim();
        if (!line || /^\{\{.*\}\}$/.test(line) || line.startsWith('|') || /^([-*_])\1{2,}$/.test(line) || line.startsWith('<')) continue;
        const text = line
            .replace(/^#{1,6}\s+/, '').replace(/^>\s*/, '').replace(/^([-*+]|\d+\.)\s+/, '')
            .replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
            .replace(/\{\{[^}]*\}\}/g, '').replace(/[*_`~]+/g, '').replace(/\s+/g, ' ').trim();
        if (!text || same(text)) continue;
        return text;
    }
    return null;
}
