import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
    addressableViewTypes,
    isPermalinkPath,
    isRouteOwnedPath,
    pathToView,
    slug,
    staticViewPaths,
    viewToPath,
    systemOnPage,
    workspaceForRoute,
} from '../view-routes';
import type { ActiveView } from '../store/model-store';

// ─── Coverage ───────────────────────────────────────────────────────────────
//
// The guard that matters: every destination in the app must be reachable by
// URL. A view added to ActiveView without a path fails here rather than
// quietly becoming unbookmarkable.

describe('URL coverage', () => {
    /** Parse the ActiveView union straight from the store's source. */
    function declaredViewTypes(): string[] {
        const source = readFileSync(
            resolve(__dirname, '../store/model-store.ts'), 'utf8');
        const union = source.match(/export type ActiveView =([\s\S]*?);\n/)?.[1] ?? '';
        return [...union.matchAll(/type:\s*'([a-z-]+)'/g)].map(m => m[1]);
    }

    it('addresses every view type the store declares', () => {
        const declared = declaredViewTypes();
        expect(declared.length).toBeGreaterThan(15);   // sanity: the parse worked

        const addressable = new Set(addressableViewTypes());
        const unreachable = declared.filter(type => !addressable.has(type));
        expect(unreachable).toEqual([]);
    });

    it('gives every static view a distinct path', () => {
        const paths = staticViewPaths();
        expect(new Set(paths).size).toBe(paths.length);
    });

    it('roots every path at /', () => {
        for (const path of staticViewPaths()) expect(path.startsWith('/')).toBe(true);
    });
});

// ─── Round trip ─────────────────────────────────────────────────────────────

describe('viewToPath / pathToView round trip', () => {
    it('round-trips every static view', () => {
        for (const path of staticViewPaths()) {
            const view = pathToView(path);
            expect(view, `no view for ${path}`).not.toBeNull();
            // '/dashboard' is an alias that normalises to '/', so it is the one
            // path that does not serialise back to itself.
            const expected = path === '/dashboard' ? '/'
                : path === '/scenarios' ? '/use-cases'
                : path === '/workflow' || path === '/guide' ? '/method'
                : path;
            expect(viewToPath(view!)).toBe(expected);
        }
    });

    it('lands the dashboard on / by default', () => {
        expect(viewToPath({ type: 'dashboard' })).toBe('/');
        expect(pathToView('/')).toEqual({ type: 'dashboard' });
    });

    it('accepts /dashboard as an alias for the same view', () => {
        expect(pathToView('/dashboard')).toEqual({ type: 'dashboard' });
    });

    it('keeps the pre-model splash on the same path as the dashboard', () => {
        // Loading '/' before the model arrives must not rewrite the URL.
        expect(viewToPath({ type: 'welcome' })).toBe('/');
    });

    it('round-trips a method row and an optional authored view', () => {
        for (const diagramId of [undefined, 'model::view / 1']) {
            const view: ActiveView = { type: 'pathway', layer: 'layer / logical', ...(diagramId ? { diagramId } : {}) };
            const url = new URL(viewToPath(view)!, 'https://example.test');
            expect(url.pathname).toBe('/method/layer%20%2F%20logical');
            expect(pathToView(url.pathname, url.search)).toEqual(view);
        }
        expect(pathToView('/method')).toEqual({ type: 'guide' });
    });

    it('round-trips a settings tab', () => {
        expect(viewToPath({ type: 'settings' })).toBe('/settings');
        expect(viewToPath({ type: 'settings', section: 'rules' })).toBe('/settings/rules');
        expect(pathToView('/settings/rules')).toEqual({ type: 'settings', section: 'rules' });
        expect(pathToView('/settings')).toEqual({ type: 'settings' });
    });

    it('round-trips a risk view tab', () => {
        expect(viewToPath({ type: 'risk' })).toBe('/risk');
        expect(viewToPath({ type: 'risk', view: 'documents' })).toBe('/risk/documents');
        expect(pathToView('/risk/documents')).toEqual({ type: 'risk', view: 'documents' });
        expect(pathToView('/risk')).toEqual({ type: 'risk' });
    });

    it('round-trips an ontology package', () => {
        const view: ActiveView = { type: 'ontology-detail', packageName: '@memoarchitect/ontology' };
        const path = viewToPath(view)!;
        expect(path).toBe('/ontology/%40memoarchitect%2Fontology');
        expect(pathToView(path)).toEqual({
            type: 'ontology-detail', packageName: '@memoarchitect/ontology', layerId: undefined,
        });
    });

    it('round-trips an ontology package with a layer', () => {
        const view: ActiveView = { type: 'ontology-detail', packageName: 'core', layerId: 'risk' };
        const path = viewToPath(view)!;
        expect(path).toBe('/ontology/core/risk');
        expect(pathToView(path)).toEqual(view);
    });

    it('round-trips a DHF document', () => {
        const view: ActiveView = { type: 'dhf-document', docId: 'doc-42' };
        expect(viewToPath(view)).toBe('/documents/doc-42');
        expect(pathToView('/documents/doc-42')).toEqual(view);
    });

    it('keeps /documents and /documents/legacy distinct from a document', () => {
        expect(pathToView('/documents')).toEqual({ type: 'dhf-dashboard' });
        expect(pathToView('/documents/legacy')).toEqual({ type: 'dhf-dashboard-legacy' });
        expect(pathToView('/documents/legacy')).not.toEqual({ type: 'dhf-document', docId: 'legacy' });
    });

    it('round-trips the tabular view with and without parameters', () => {
        expect(viewToPath({ type: 'tabular' })).toBe('/table');
        expect(pathToView('/table')).toEqual({ type: 'tabular', viewpointId: undefined, diagramId: undefined });

        const withParams: ActiveView = { type: 'tabular', viewpointId: 'vp1', diagramId: 'd1' };
        const path = viewToPath(withParams)!;
        expect(path).toBe('/table?viewpoint=vp1&diagram=d1');
        expect(pathToView('/table', '?viewpoint=vp1&diagram=d1')).toEqual(withParams);
    });

    it('carries the two parts of an interfaces page in the query', () => {
        const view = { type: 'interfaces', a: 'pkg::lidar', b: 'pkg::nav node' } as const;
        const path = viewToPath(view)!;
        expect(path).toBe('/interfaces?a=pkg%3A%3Alidar&b=pkg%3A%3Anav+node');
        expect(pathToView('/interfaces', path.slice(path.indexOf('?')))).toEqual(view);
        expect(pathToView('/interfaces')).toEqual({ type: 'interfaces' });
    });

    it('carries the selected matrix definition in the query', () => {
        const view = { type: 'traceability', definitionId: 'pkg::sub::trace one' } as const;
        const path = viewToPath(view)!;
        expect(path).toBe('/traceability?definition=pkg%3A%3Asub%3A%3Atrace%20one');
        expect(pathToView('/traceability', path.slice(path.indexOf('?')))).toEqual(view);
        expect(pathToView('/dsm', '')).toEqual({ type: 'dsm' });
    });

    it('tolerates a trailing slash', () => {
        expect(pathToView('/dsm/')).toEqual({ type: 'dsm' });
        expect(pathToView('/')).toEqual({ type: 'dashboard' });
    });

    it('returns null for an unknown path', () => {
        expect(pathToView('/nope')).toBeNull();
        expect(pathToView('/catalog/SW/SW-REQ-1')).toBeNull();  // permalink, resolved elsewhere
    });

    it('defers element and diagram permalinks to the model-aware caller', () => {
        expect(viewToPath({ type: 'element-detail', elementId: 'x' })).toBeNull();
        expect(viewToPath({ type: 'diagram', diagramId: 'd' })).toBeNull();
    });
});

// ─── Slugging ───────────────────────────────────────────────────────────────

describe('slug', () => {
    it('lower-cases and hyphenates', () => {
        expect(slug('Sample · Requirements')).toBe('sample-·-requirements');
        expect(slug('BDD')).toBe('bdd');
        expect(slug('Use Case View')).toBe('use-case-view');
    });
});

// ─── Router-owned paths ─────────────────────────────────────────────────────

describe('isRouteOwnedPath', () => {
    // The catalog and diagram index pages are rendered by their own route
    // components and have no ActiveView. `pathToView` returns null for them, so
    // the store keeps whatever view it booted with — and the store → URL effect
    // used to push THAT view's path over the address the user asked for.
    // `/catalog` bounced to `/`, which made every catalog link unshareable and
    // made the dashboard's "Browse Model" button look dead.
    it('claims the index pages that have no view of their own', () => {
        expect(pathToView('/catalog')).toBeNull();
        expect(pathToView('/catalog/PHY')).toBeNull();
        expect(pathToView('/viewpoints')).toBeNull();

        expect(isRouteOwnedPath('/catalog')).toBe(true);
        expect(isRouteOwnedPath('/catalog/PHY')).toBe(true);
        expect(isRouteOwnedPath('/viewpoints')).toBe(true);
    });

    // A permalink DOES get a view once its identifier resolves, so the sync
    // waits for it rather than declining outright. The two guards must not
    // overlap, or a resolved permalink would never write its address back.
    it('does not claim permalinks, which resolve to a view instead', () => {
        expect(isRouteOwnedPath('/catalog/PHY/PORT-ENC-01')).toBe(false);
        expect(isRouteOwnedPath('/viewpoints/ibd/INT-1')).toBe(false);
        expect(isPermalinkPath('/catalog/PHY/PORT-ENC-01')).toBe(true);
        expect(isPermalinkPath('/viewpoints/ibd/INT-1')).toBe(true);
    });

    it('leaves ordinary view paths to the store', () => {
        for (const path of ['/', '/dsm', '/statistics', '/traceability']) {
            expect(isRouteOwnedPath(path)).toBe(false);
        }
    });
});

describe('custom dashboards', () => {
    it('round-trips a dashboard, with and without a pinned scope', () => {
        const bare: ActiveView = { type: 'custom-dashboard', dashboardId: 'pump-arch' };
        expect(viewToPath(bare)).toBe('/dashboards/pump-arch');
        expect(pathToView('/dashboards/pump-arch')).toEqual(bare);

        const pinned: ActiveView = { type: 'custom-dashboard', dashboardId: 'home', scope: 'shared' };
        expect(viewToPath(pinned)).toBe('/dashboards/home?scope=shared');
        expect(pathToView('/dashboards/home', '?scope=shared')).toEqual(pinned);
        expect(pathToView('/dashboards/home', '?scope=bogus')).toEqual({ type: 'custom-dashboard', dashboardId: 'home' });
    });

    it('keeps the list distinct from a dashboard', () => {
        expect(pathToView('/dashboards')).toEqual({ type: 'dashboards' });
    });
});

describe('workspace in the address', () => {
    it.each(['/', '/dashboard', '/dashboard/'])('keeps %s model-wide', path => {
        expect(workspaceForRoute(path, 'SYS-2')).toBeNull();
    });

    it('keeps the saved workspace on guided and explorer pages', () => {
        expect(workspaceForRoute('/method', 'SYS-2')).toBe('SYS-2');
        expect(workspaceForRoute('/explore', 'SYS-2')).toBe('SYS-2');
        expect(workspaceForRoute('/method', null)).toBeNull();
    });
});

it('names the system a page shows in the top bar, not the one chosen on another page', () => {
    for (const path of ['/', '/systems', '/clinical', '/settings']) expect(systemOnPage(path, '', 'Arm')).toBeNull();
    expect(systemOnPage('/traceability', '', 'Arm')).toBe('Arm');
    expect(systemOnPage('/viewpoints', '', 'Arm')).toBeNull();
    expect(systemOnPage('/viewpoints', '?bookSystem=ws%3ACell&library=system', 'Arm')).toBe('Cell');
    expect(systemOnPage('/viewpoints', '?library=system', 'Arm')).toBe('Arm');
});
