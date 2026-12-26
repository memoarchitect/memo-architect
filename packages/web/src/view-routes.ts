// ─── View ↔ URL mapping ───────────────────────────────────────────────────────
//
// Every destination in the app is addressable by URL, so any view a user
// reaches by clicking can also be bookmarked, shared, or reloaded into.
//
// One table drives both directions: `viewToPath` for store → URL, and
// `pathToView` for URL → store. Keeping them adjacent is what stops the two
// from drifting apart — a view added to ActiveView without a path here fails
// the round-trip test rather than silently becoming unaddressable.
//
// Element and diagram permalinks are resolved against the loaded model (short
// ID → element, slug → diagram), so they live in App.tsx where the model is in
// scope; this module owns their path *shape*.
// ─────────────────────────────────────────────────────────────────────────────

import type { ActiveView } from './store/model-store';

/**
 * Views that carry no parameters — a fixed path each way.
 *
 * The dashboard is the app's default landing page, so it owns '/'. 'welcome'
 * is the pre-model splash shown before a model has loaded and shares that path;
 * it is listed in ALIAS_PATHS rather than here so the reverse lookup for '/'
 * resolves to the dashboard.
 */
const STATIC_VIEW_PATHS: Record<string, string> = {
    dashboard: '/',
    systems: '/systems',
    logical: '/logical',
    software: '/software',
    hardware: '/hardware',
    sbom: '/sbom',
    bom: '/bom',
    context: '/context',
    clinical: '/clinical',
    operational: '/operational',
    functional: '/functional',
    explore: '/explore',
    dsm: '/dsm',
    ontology: '/ontology',
    traceability: '/traceability',
    interfaces: '/interfaces',
    'suspect-links': '/suspect-links',
    variability: '/variability',
    capabilities: '/capabilities',
    features: '/features',
    'capabilities-features': '/capabilities-features',
    'scenario-editor': '/use-cases',
    'model-diff': '/diff',
    statistics: '/statistics',
    'dhf-dashboard': '/documents',
    glossary: '/glossary',
    ai: '/ai',
    ask: '/ask',
    'sysml-generator': '/generate',
    'ai-pending': '/ai/pending',
    'review-dashboard': '/review',
    guide: '/method',
    import: '/import',
    analysis: '/analysis',
    'ui-screens': '/ui-screens',
    rules: '/rules',
    dashboards: '/dashboards',
    'apps-directory': '/apps',
    'nested-system-explorer': '/nested-system-explorer',
    change: '/projects',
    releases: '/releases',
    soup: '/soup',
    requirements: '/requirements',
    risk: '/risk',
    'human-factors': '/human-factors',
    cybersecurity: '/cybersecurity',
    verification: '/verification',
    functions: '/functions',
    settings: '/settings',
};

/**
 * Extra paths that resolve to a view but are not what it serialises back to.
 * '/dashboard' is spelled out for anyone who types or bookmarks it; it renders
 * the dashboard and then normalises to '/'.
 */
const ALIAS_PATHS: Record<string, string> = {
    '/dashboard': 'dashboard',
    '/scenarios': 'scenario-editor',
    // The Workflow Wizard, then the Guide page, that the method map replaced.
    '/workflow': 'guide',
    '/guide': 'guide',
};

/** Reverse of STATIC_VIEW_PATHS, plus the aliases. Built once. */
const PATH_TO_STATIC_VIEW: Record<string, string> = {
    ...Object.fromEntries(
        Object.entries(STATIC_VIEW_PATHS).map(([view, path]) => [path, view]),
    ),
    ...ALIAS_PATHS,
};

/** What each level is called, in the menus, on Home and on its own page. */
export const LEVEL_NAMES = { clinical: 'Clinical Procedures', operational: 'Operational', functional: 'Functional' } as const;

/** The pages that read the work at one level: clinical, operational or functional. */
export function isWorkLevel(view: string | undefined): view is 'clinical' | 'operational' | 'functional' {
    return view === 'clinical' || view === 'operational' || view === 'functional';
}

/** Pages that show the whole model whatever system is chosen, such as Home, Systems and the levels. */
const WHOLE_MODEL_VIEWS: ReadonlySet<string> = new Set(['dashboard', 'apps-directory', 'nested-system-explorer', 'glossary', 'systems', 'logical', 'context', 'requirements', 'risk', 'human-factors', 'cybersecurity', 'verification', 'functions', 'clinical', 'operational', 'functional', 'capabilities', 'features', 'capabilities-features', 'software', 'hardware', 'sbom', 'bom', 'dhf-dashboard', 'ui-screens',
    'ontology', 'rules', 'model-diff', 'import', 'settings']);

/** The chosen system, on a page that narrows to it. On one that shows the whole model it is kept for the next
 * scoped page, and an old link to such a page must not overwrite it. */
export function workspaceForRoute(pathname: string, workspace: string | null): string | null {
    const path = pathname.replace(/\/+$/, '') || '/';
    const view = PATH_TO_STATIC_VIEW[path] ?? pathToView(path)?.type;
    return view && WHOLE_MODEL_VIEWS.has(view) ? null : workspace;
}

/** The system a page shows, for the name in the top bar; null for the whole model. Books names its system in its address. */
export function systemOnPage(pathname: string, search: string, workspace: string | null): string | null {
    const params = new URLSearchParams(search);
    if (pathname.replace(/\/+$/, '') !== '/viewpoints') return workspaceForRoute(pathname, workspace);
    const named = params.get('bookSystem');
    if (named) return named.replace(/^ws:/, '');
    return ['subsystem', 'library', 'book'].some(name => params.has(name)) ? workspace : null;
}

/** Lower-case and hyphenate a segment so it survives a round trip through a URL. */
export function slug(value: string): string {
    return value.toLowerCase().replace(/\s+/g, '-');
}

/**
 * The canonical path for a view, or null when the view needs model context the
 * caller must supply (element and diagram permalinks resolve through App.tsx).
 */
export function viewToPath(view: ActiveView): string | null {
    switch (view.type) {
        // The pre-model splash lives at the same address as the dashboard it
        // gives way to, so loading '/' never changes the URL under the user.
        case 'welcome':
            return '/';
        case 'explore': {
            const params = new URLSearchParams();
            if (view.nodeId) params.set('node', view.nodeId);
            if (view.tab && view.tab !== 'overview') params.set('tab', view.tab);
            if (view.mode && view.mode !== 'architecture') params.set('mode', view.mode);
            if (view.domain) params.set('domain', view.domain);
            const query = params.toString();
            return query ? `/explore?${query}` : '/explore';
        }
        // The selected definition rides in the query, as on /table: the bare
        // path stays valid and means "nothing selected".
        case 'dsm':
        case 'traceability':
            return view.definitionId
                ? `${STATIC_VIEW_PATHS[view.type]}?definition=${encodeURIComponent(view.definitionId)}`
                : STATIC_VIEW_PATHS[view.type];
        // The parts and the port family ride in the query, so a question can be linked to.
        case 'interfaces': {
            const params = new URLSearchParams();
            if (view.a) params.set('a', view.a);
            if (view.b) params.set('b', view.b);
            if (view.ports) params.set('ports', view.ports);
            if (view.doc) params.set('doc', view.doc);
            const query = params.toString();
            return query ? `/interfaces?${query}` : '/interfaces';
        }
        // A row and an optional authored view can be bookmarked together.
        case 'pathway': {
            const params = new URLSearchParams();
            if (view.diagramId) params.set('view', view.diagramId);
            if (view.work) params.set('work', view.work);
            if (view.artifactId) params.set('artifact', view.artifactId);
            if (view.page) params.set('page', view.page);
            if (view.createCase) params.set('createCase', 'true');
            const query = params.toString();
            return `/method/${encodeURIComponent(view.layer)}${query ? `?${query}` : ''}`;
        }
        // The tab rides in the path, so each settings page can be linked to.
        case 'settings':
            return view.section ? `/settings/${encodeURIComponent(view.section)}` : '/settings';
        // Each reading of the page can be linked to.
        case 'risk':
            return view.view ? `/risk/${encodeURIComponent(view.view)}` : '/risk';
        case 'cybersecurity':
            return view.view ? `/cybersecurity/${encodeURIComponent(view.view)}` : '/cybersecurity';
        case 'verification':
            return view.view ? `/verification/${encodeURIComponent(view.view)}` : '/verification';
        case 'soup':
            return view.tab === 'system' ? '/soup/system' : '/soup';
        case 'ontology-detail':
            return view.layerId
                ? `/ontology/${encodeURIComponent(view.packageName)}/${encodeURIComponent(view.layerId)}`
                : `/ontology/${encodeURIComponent(view.packageName)}`;
        case 'feature':
            return `/features/${encodeURIComponent(view.featureId)}`;
        case 'dhf-document':
            return `/documents/${encodeURIComponent(view.docId)}${view.initialMode ? `?mode=${view.initialMode}` : ''}`;
        // The scope is only spelled out when it pins a shadowed copy; a bare
        // /dashboards/:id resolves user-then-shared like the list does.
        case 'custom-dashboard':
            return `/dashboards/${encodeURIComponent(view.dashboardId)}${view.scope ? `?scope=${view.scope}` : ''}`;
        case 'tabular': {
            // Both parameters are optional; keep them as query params so the
            // bare /table path stays valid on its own.
            const params = new URLSearchParams();
            if (view.viewpointId) params.set('viewpoint', view.viewpointId);
            if (view.diagramId) params.set('diagram', view.diagramId);
            const query = params.toString();
            return query ? `/table?${query}` : '/table';
        }
        // Resolved against the model by the caller — see App.tsx.
        case 'element-detail':
        case 'diagram':
            return null;
        default:
            return STATIC_VIEW_PATHS[view.type] ?? null;
    }
}

/**
 * The view a path denotes, or null when the path is a permalink the caller must
 * resolve against the model (or is not a known route at all).
 */
export function pathToView(pathname: string, search = ''): ActiveView | null {
    // Tolerate a trailing slash so /dsm/ and /dsm are the same destination.
    const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;

    const staticView = PATH_TO_STATIC_VIEW[path];
    if (staticView === 'explore') {
        const params = new URLSearchParams(search);
        const nodeId = params.get('node') ?? undefined;
        const tab = params.get('tab') as 'overview' | 'functions' | 'interfaces' | 'views' | 'assurance' | null;
        const mode = params.get('mode') as 'architecture' | 'operational' | 'assurance' | 'documents' | null;
        const domain = params.get('domain') as 'hardware' | 'software' | 'deployment' | null;
        return {
            type: 'explore',
            ...(nodeId ? { nodeId } : {}),
            ...(tab ? { tab } : {}),
            ...(mode ? { mode } : {}),
            ...(domain ? { domain } : {}),
        };
    }
    if (staticView === 'dsm' || staticView === 'traceability') {
        const definitionId = new URLSearchParams(search).get('definition') ?? undefined;
        return { type: staticView, ...(definitionId ? { definitionId } : {}) } as ActiveView;
    }
    if (staticView === 'interfaces') {
        const params = new URLSearchParams(search);
        const a = params.get('a') ?? undefined;
        const b = params.get('b') ?? undefined;
        const ports = params.get('ports') ?? undefined;
        const doc = params.get('doc') ?? undefined;
        return { type: 'interfaces', ...(a ? { a } : {}), ...(b ? { b } : {}), ...(ports ? { ports } : {}), ...(doc ? { doc } : {}) };
    }
    if (staticView) return { type: staticView } as ActiveView;

    if (path === '/table') {
        const params = new URLSearchParams(search);
        return {
            type: 'tabular',
            viewpointId: params.get('viewpoint') ?? undefined,
            diagramId: params.get('diagram') ?? undefined,
        };
    }

    const segments = path.split('/').filter(Boolean);

    if (segments[0] === 'method' && segments.length === 2) {
        const params = new URLSearchParams(search);
        const diagramId = params.get('view');
        const work = params.get('work');
        const artifactId = params.get('artifact');
        const page = params.get('page');
        return { type: 'pathway', layer: decodeURIComponent(segments[1]),
            ...(page ? { page } : {}),
            ...(diagramId ? { diagramId } : {}),
            // `work=system` is the operational level's earlier name; a saved address still opens it.
            ...(work === 'clinical' || work === 'operational' ? { work } : work === 'system' ? { work: 'operational' as const } : {}),
            ...(artifactId ? { artifactId } : {}),
            ...(params.get('createCase') === 'true' ? { createCase: true } : {}) };
    }

    // /documents/:docId — but /documents is static and matched above. A saved /documents/legacy address opens it too.
    if (path === '/documents/legacy') return { type: 'dhf-dashboard' };
    if (segments[0] === 'documents' && segments.length === 2) {
        const mode = new URLSearchParams(search).get('mode');
        const initialMode = mode === 'preview' || mode === 'edit' || mode === 'split' ? mode : undefined;
        return {
            type: 'dhf-document',
            docId: decodeURIComponent(segments[1]),
            ...(initialMode ? { initialMode } : {}),
        };
    }

    // /settings/:section
    if (segments[0] === 'settings' && segments.length === 2) {
        return { type: 'settings', section: decodeURIComponent(segments[1]) };
    }

    // /risk/:view
    if (segments[0] === 'risk' && segments.length === 2) {
        return { type: 'risk', view: decodeURIComponent(segments[1]) };
    }
    // /cybersecurity/:view
    if (segments[0] === 'cybersecurity' && segments.length === 2) {
        return { type: 'cybersecurity', view: decodeURIComponent(segments[1]) };
    }
    // /verification/:view
    if (segments[0] === 'verification' && segments.length === 2) {
        return { type: 'verification', view: decodeURIComponent(segments[1]) };
    }

    // /soup/:tab
    if (segments[0] === 'soup' && segments.length === 2) {
        const seg = segments[1];
        if (seg === 'system' || seg === 'systems') return { type: 'soup', tab: 'system' };
        if (seg === 'requirements') return { type: 'soup', tab: 'system', section: 'by-soup' };
        if (seg === 'by-requirement') return { type: 'soup', tab: 'system', section: 'by-requirement' };
        if (seg === 'defects') return { type: 'soup', tab: 'system', section: 'defects' };
        if (seg === 'traceability') return { type: 'soup', tab: 'system', section: 'traceability' };
        if (seg === 'risk') return { type: 'soup', tab: 'system', section: 'risk' };
        return { type: 'soup' };
    }

    // /features/:featureId
    if (segments[0] === 'features' && segments.length === 2) {
        return { type: 'feature', featureId: decodeURIComponent(segments[1]) };
    }

    // /dashboards/:dashboardId[?scope=shared|user]
    if (segments[0] === 'dashboards' && segments.length === 2) {
        const scope = new URLSearchParams(search).get('scope');
        return {
            type: 'custom-dashboard',
            dashboardId: decodeURIComponent(segments[1]),
            scope: scope === 'shared' || scope === 'user' ? scope : undefined,
        };
    }

    // /ontology/:packageName[/:layerId]
    if (segments[0] === 'ontology' && segments.length >= 2) {
        return {
            type: 'ontology-detail',
            packageName: decodeURIComponent(segments[1]),
            layerId: segments[2] ? decodeURIComponent(segments[2]) : undefined,
        };
    }

    return null;
}

/**
 * Whether a path is an element or diagram permalink — a route whose target is
 * an identifier that must be resolved against the loaded model.
 *
 * These resolve asynchronously in their own route components, so until the
 * model arrives the store still holds whatever view it booted with. The URL
 * sync uses this to leave such a path alone rather than overwriting an
 * incoming bookmark with the default view.
 */
export function isPermalinkPath(pathname: string): boolean {
    const segments = pathname.split('/').filter(Boolean);
    if (segments[0] === 'catalog' && segments.length === 3) return true;   // /catalog/:family/:shortId
    if (segments[0] === 'viewpoints' && segments.length === 3) return true;  // /viewpoints/:type/:id
    return false;
}

/**
 * Whether a path is rendered by its own route component and has no `ActiveView`
 * at all — the catalog and diagram index pages.
 *
 * This is NOT the permalink case. A permalink has a view it will eventually
 * adopt once the model resolves its identifier, so the sync waits for it. These
 * pages have nothing to adopt, ever: `pathToView` returns null for them, which
 * leaves `activeView` on whatever it booted with, and the store → URL effect
 * then pushes THAT view's path over the address the user actually asked for.
 * `/catalog` bounced straight to `/` for exactly this reason, which made every
 * catalog link unshareable and made "Browse Model" look like a dead button.
 *
 * The rule is the same one the two-way sync is built on — whoever owns the
 * destination wins — applied to the case where the owner is the router.
 */
export function isRouteOwnedPath(pathname: string): boolean {
    const segments = pathname.split('/').filter(Boolean);
    if (segments[0] === 'catalog' && segments.length <= 2) return true;   // /catalog, /catalog/:family
    if (segments[0] === 'viewpoints' && segments.length === 1) return true; // /viewpoints
    return false;
}

/**
 * Every static path, for route registration and for tests to enumerate.
 * '/' is excluded: it is the index route, registered separately.
 */
export function staticViewPaths(): string[] {
    return [...Object.values(STATIC_VIEW_PATHS), ...Object.keys(ALIAS_PATHS)]
        .filter(path => path !== '/');
}

/** Every view type this module can address, for the round-trip test. */
export function addressableViewTypes(): string[] {
    return [
        ...Object.keys(STATIC_VIEW_PATHS),
        'welcome',
        'ontology-detail', 'dhf-document', 'tabular', 'custom-dashboard', 'feature',
        'element-detail', 'diagram', 'pathway',
    ];
}
