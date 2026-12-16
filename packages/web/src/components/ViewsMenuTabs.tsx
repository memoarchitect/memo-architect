// ─── The views of one menu entry, as tabs ────────────────────────────────────
//
// An entry the project added to the Views menu opens a viewpoint, and a viewpoint has several views. They are tabs above
// the open view, so everything the entry is about is on one page (lib/views-menu.ts).
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo } from 'react';
import { useModelStore } from '../store/model-store';
import { useNavigation } from '../navigation/use-navigation';
import { openViewOf, viewsMenuEntries } from '../lib/views-menu';

export function ViewsMenuTabs() {
    const model = useModelStore(s => s.model);
    const viewsMenu = useModelStore(s => s.viewsMenu);
    const activeView = useModelStore(s => s.activeView);
    const entries = useMemo(() => viewsMenuEntries(viewsMenu, model), [viewsMenu, model]);
    const { openViewPage } = useNavigation();
    const entry = entries.find(candidate => openViewOf(candidate.views, activeView));
    if (!entry || entry.views.length < 2) return null;
    const open = openViewOf(entry.views, activeView)!;
    return <div role="tablist" aria-label={`${entry.heading}: ${entry.label}`}
        style={{ display: 'flex', flexWrap: 'wrap', gap: 2, padding: '0 16px', borderBottom: '1px solid #E5E5E0', background: '#FFFFFF', flex: 'none' }}>
        {entry.views.map(view => {
            const selected = view.id === open.id;
            return <button key={view.id} type="button" role="tab" aria-selected={selected} title={view.description}
                onClick={() => openViewPage(view)}
                style={{
                    border: 0, borderBottom: `2px solid ${selected ? '#0F766E' : 'transparent'}`, background: 'transparent', cursor: 'pointer',
                    padding: '9px 10px 7px', fontSize: 13, fontWeight: selected ? 600 : 400, color: selected ? '#134E4A' : '#4B5563',
                }}>{view.name}</button>;
        })}
    </div>;
}
