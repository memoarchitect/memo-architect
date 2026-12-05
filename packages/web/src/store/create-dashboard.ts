// Starting a new custom dashboard: the controller the Dashboard page's "New dashboard" tile and the list of all
// dashboards share (docs/design/frontend-architecture.md). It writes the file and opens the new page.

import { useState } from 'react';
import type { DashboardScope } from '@memoarchitect/tools/browser';
import { dashboardIdFromTitle, newDashboardMarkdown, uniqueDashboardId, viewFor } from '../dashboard/dashboards';
import { useModelStore } from './model-store';
import { saveDashboard } from './ws-client';

export function useCreateDashboard() {
    const dashboards = useModelStore(s => s.dashboards);
    const setActiveView = useModelStore(s => s.setActiveView);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    /** Write a dashboard titled `title` into `scope` and open it. False when nothing was written. */
    const create = async (title: string, scope: DashboardScope): Promise<boolean> => {
        const clean = title.trim();
        if (!clean) return false;
        const id = uniqueDashboardId(dashboards, dashboardIdFromTitle(clean), scope);
        setBusy(true);
        setError(null);
        try {
            await saveDashboard(id, scope, newDashboardMarkdown(clean));
            // Pin the scope only when the id also exists in the other one; otherwise the plain address is the one to share.
            setActiveView(viewFor(id, dashboards.some(d => d.id === id) ? scope : undefined));
            return true;
        } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
            return false;
        } finally {
            setBusy(false);
        }
    };

    return { create, busy, error };
}
