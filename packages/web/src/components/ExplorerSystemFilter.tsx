// Filter the Model Explorer by system: a list of checkboxes, searchable, nested as the model holds the systems
// (the lines every system picker uses, `useSystemChoices`). Choosing none shows everything. The systems are the
// workspaces the model has (`workspaceMembership`), with Unassigned for what no system holds.

import { useMemo, useState } from 'react';
import { useModelStore } from '../store/model-store';
import { useSystemChoices } from '../store/system-choices';
import { FilterGroupLabel, FilterRow, FilterSection } from './ui/FilterSection';

export const UNASSIGNED_SYSTEM = 'unassigned';

export function ExplorerSystemFilter() {
    const model = useModelStore(s => s.model);
    const selected = useModelStore(s => s.explorerSystems);
    const setSelected = useModelStore(s => s.setExplorerSystems);
    const [search, setSearch] = useState('');
    const membership = model?.workspaceMembership;
    const choices = useSystemChoices();
    const counts = useMemo(() => {
        const byRoot = new Map<string, number>();
        for (const roots of Object.values(membership?.membership ?? {})) for (const root of roots) byRoot.set(root, (byRoot.get(root) ?? 0) + 1);
        byRoot.set(UNASSIGNED_SYSTEM, membership?.unassigned.length ?? 0);
        return byRoot;
    }, [membership]);
    // A search lists what matches, each still at its depth.
    const shown = useMemo(() => {
        const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
        return choices.filter(choice => words.every(word => choice.label.toLowerCase().includes(word)));
    }, [choices, search]);
    if (choices.length === 0) return null;

    const all = [...new Set(choices.map(choice => choice.value)), UNASSIGNED_SYSTEM];
    const chosen = new Set(selected);
    // With nothing chosen everything shows, so the first system clicked is the one to look at, not one to leave out.
    const toggle = (root: string) => {
        if (chosen.size === 0) { setSelected([root]); return; }
        const next = new Set(chosen);
        if (next.has(root)) next.delete(root); else next.add(root);
        setSelected(next.size === all.length ? [] : [...next]);
    };
    const row = (root: string, name: string, depth = 0, note?: string, key = root) => (
        <FilterRow key={key} label={name} depth={depth} note={note} checked={chosen.has(root)} onToggle={() => toggle(root)} count={counts.get(root) ?? 0} />
    );
    const showUnassigned = !search.trim() || 'unassigned'.includes(search.trim().toLowerCase());

    return (
        <FilterSection things="systems" chosen={chosen.size} onShowAll={() => setSelected([])} scroll
            search={{ value: search, onChange: setSearch, placeholder: 'Find a system…', label: 'Find a system' }}>
            {shown.map(choice => row(choice.value, choice.label, choice.depth, choice.tag, choice.key))}
            {showUnassigned && (
                <div>
                    <FilterGroupLabel>Held by no system</FilterGroupLabel>
                    {row(UNASSIGNED_SYSTEM, 'Unassigned')}
                </div>
            )}
        </FilterSection>
    );
}
