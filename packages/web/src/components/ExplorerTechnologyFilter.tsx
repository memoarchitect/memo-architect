// Filter the Model Explorer by technology: the extensions the model uses (ROS 2, Containers, Messaging),
// as a list of checkboxes with counts, the way "Filter systems" and "Filter element types" are.
//
// An extension is not a place in the tree: its kinds are placed by the base kind each specializes, so ROS
// topics sit under Logical and ROS nodes under Implementation. Choosing a technology narrows the tree to
// its kinds and keeps that structure, so the stack reads across the layers it spans. Choosing none shows
// everything. The counts are the chosen workspace's.

import { useModelStore } from '../store/model-store';
import { useModelExtensions } from '../store/model-extensions';
import { FilterRow, FilterSection } from './ui/FilterSection';

export function ExplorerTechnologyFilter() {
    const extensions = useModelExtensions();
    const kinds = useModelStore(s => s.explorerKinds);
    const setKinds = useModelStore(s => s.setExplorerKinds);
    if (extensions.length === 0) return null;

    const filter = new Set(kinds);
    // A technology is chosen when the kinds filter holds all of its kinds.
    const isChosen = (kindsOf: string[]) => filter.size > 0 && kindsOf.every(kind => filter.has(kind));
    const chosen = extensions.filter(extension => isChosen(extension.kinds));
    const toggle = (kindsOf: string[]) => {
        const next = new Set(filter);
        if (isChosen(kindsOf)) for (const kind of kindsOf) next.delete(kind);
        else for (const kind of kindsOf) next.add(kind);
        setKinds([...next]);
    };

    return (
        <FilterSection things="technologies" chosen={chosen.length} onShowAll={() => setKinds([])}>
            {extensions.map(extension => (
                <FilterRow key={extension.name} label={extension.label} count={extension.count}
                    checked={isChosen(extension.kinds)} onToggle={() => toggle(extension.kinds)} />
            ))}
        </FilterSection>
    );
}
