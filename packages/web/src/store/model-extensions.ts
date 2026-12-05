// The technology filter's controller: the extensions of the chosen workspace, and what choosing one does.
// The interpretation is in lib/extensions.ts; this joins it to the store (docs/design/frontend-architecture.md).

import { useMemo } from 'react';
import { includesExtension, modelExtensions, toggleExtension, type ModelExtension } from '../lib/extensions';
import { useModelStore } from './model-store';
import { useWorkspaceModel } from './scoped-model';

export type { ModelExtension } from '../lib/extensions';

/** The extensions the chosen workspace has elements of, counted in that workspace. */
export function useModelExtensions(): ModelExtension[] {
    const model = useWorkspaceModel();
    return useMemo(() => modelExtensions(model), [model]);
}

export interface TechnologyFilter {
    extensions: ModelExtension[];
    /** How many technologies are chosen. */
    chosen: number;
    isChosen: (extension: ModelExtension) => boolean;
    /** Show this technology's kinds too, or stop showing them. */
    toggle: (extension: ModelExtension) => void;
    /** Show every kind again. */
    showAll: () => void;
}

/** Narrow the Model Explorer to technologies: their kinds, wherever the tree places them. */
export function useTechnologyFilter(): TechnologyFilter {
    const extensions = useModelExtensions();
    const kinds = useModelStore(s => s.explorerKinds);
    const setKinds = useModelStore(s => s.setExplorerKinds);
    return useMemo(() => {
        const filter = new Set(kinds);
        const isChosen = (extension: ModelExtension) => includesExtension(extension.kinds, filter);
        return {
            extensions,
            chosen: extensions.filter(isChosen).length,
            isChosen,
            toggle: extension => setKinds(toggleExtension(extension.kinds, filter)),
            showAll: () => setKinds([]),
        };
    }, [extensions, kinds, setKinds]);
}
