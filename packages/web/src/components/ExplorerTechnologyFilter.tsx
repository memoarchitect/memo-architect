// Filter the Model Explorer by technology: the extensions the model uses (ROS 2, Containers, Messaging).
// A thin widget: the controller (`useTechnologyFilter`) says what is listed and what choosing does; the
// shared `FilterSection` draws it. Choosing none shows everything. An extension is not a place in the tree,
// so choosing one narrows the tree to its kinds and keeps its structure.

import { useTechnologyFilter } from '../store/model-extensions';
import { FilterRow, FilterSection } from './ui/FilterSection';

export function ExplorerTechnologyFilter() {
    const filter = useTechnologyFilter();
    if (filter.extensions.length === 0) return null;
    return (
        <FilterSection things="technologies" chosen={filter.chosen} onShowAll={filter.showAll}>
            {filter.extensions.map(extension => (
                <FilterRow key={extension.name} label={extension.label} count={extension.count}
                    checked={filter.isChosen(extension)} onToggle={() => filter.toggle(extension)} />
            ))}
        </FilterSection>
    );
}
