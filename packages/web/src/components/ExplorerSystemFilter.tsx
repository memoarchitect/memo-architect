// Filter the Model Explorer by system: a list of checkboxes, searchable, grouped by who builds each system,
// the way "Filter element types" is. Choosing none shows everything. The systems are the workspaces the
// model has (`workspaceMembership`), with Unassigned for what no system holds.

import { useMemo, useState } from 'react';
import { useModelStore } from '../store/model-store';
import { groupWorkspaces, workspaceOptions } from '../lib/workspace-scope';
import { FilterGroupLabel, FilterRow, FilterSection } from './ui/FilterSection';

export const UNASSIGNED_SYSTEM = 'unassigned';

export function ExplorerSystemFilter() {
    const model = useModelStore(s => s.model);
    const selected = useModelStore(s => s.explorerSystems);
    const setSelected = useModelStore(s => s.setExplorerSystems);
    const [search, setSearch] = useState('');
    const membership = model?.workspaceMembership;
    const options = useMemo(() => workspaceOptions(membership), [membership]);
    const counts = useMemo(() => {
        const byRoot = new Map<string, number>();
        for (const roots of Object.values(membership?.membership ?? {})) for (const root of roots) byRoot.set(root, (byRoot.get(root) ?? 0) + 1);
        byRoot.set(UNASSIGNED_SYSTEM, membership?.unassigned.length ?? 0);
        return byRoot;
    }, [membership]);
    const groups = useMemo(() => {
        const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
        const matching = options.filter(option => words.every(word => option.name.toLowerCase().includes(word)));
        return groupWorkspaces(matching, root => model?.elements[root]?.attributes?.origin);
    }, [options, search, model?.elements]);
    if (options.length === 0) return null;

    const all = [...options.map(option => option.root), UNASSIGNED_SYSTEM];
    const chosen = new Set(selected);
    // With nothing chosen everything shows, so the first system clicked is the one to look at, not one to leave out.
    const toggle = (root: string) => {
        if (chosen.size === 0) { setSelected([root]); return; }
        const next = new Set(chosen);
        if (next.has(root)) next.delete(root); else next.add(root);
        setSelected(next.size === all.length ? [] : [...next]);
    };
    const row = (root: string, name: string) => (
        <FilterRow key={root} label={name} checked={chosen.has(root)} onToggle={() => toggle(root)} count={counts.get(root) ?? 0} />
    );
    const showUnassigned = !search.trim() || 'unassigned'.includes(search.trim().toLowerCase());

    return (
        <FilterSection things="systems" chosen={chosen.size} onShowAll={() => setSelected([])} scroll
            search={{ value: search, onChange: setSearch, placeholder: 'Find a system…', label: 'Find a system' }}>
            {groups.map(group => (
                <div key={group.label}>
                    <FilterGroupLabel>{group.label}</FilterGroupLabel>
                    {group.options.map(option => row(option.root, option.name))}
                </div>
            ))}
            {showUnassigned && (
                <div>
                    <FilterGroupLabel>Held by no system</FilterGroupLabel>
                    {row(UNASSIGNED_SYSTEM, 'Unassigned')}
                </div>
            )}
        </FilterSection>
    );
}
