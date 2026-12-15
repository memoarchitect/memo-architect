// How the Model explorer is grouped: what the person picked, else what suits the model (lib/explorer-modes.ts).

import { defaultExplorerMode, type ExplorerMode } from '../lib/explorer-modes';
import { useModelStore } from './model-store';

export function useExplorerMode(): ExplorerMode {
    const picked = useModelStore(s => s.explorerMode);
    const membership = useModelStore(s => s.model?.workspaceMembership);
    return picked ?? defaultExplorerMode(membership);
}
