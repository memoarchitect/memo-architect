// The system picker's controller: the model's workspaces as a tree of picker lines (lib/workspace-scope.ts),
// joined to the store. Every system picker reads its lines here (docs/design/frontend-architecture.md).

import { useMemo } from 'react';
import { systemChoices, workspaceOptions, workspaceTree, type SystemChoice } from '../lib/workspace-scope';
import { useModelStore } from './model-store';

/** The workspaces, nested as the model holds them. `withIds` puts each system's short id before its name. */
export function useSystemChoices({ withIds = false }: { withIds?: boolean } = {}): SystemChoice[] {
    const membership = useModelStore(s => s.model?.workspaceMembership);
    const elements = useModelStore(s => s.model?.elements);
    return useMemo(() => {
        const tree = workspaceTree(workspaceOptions(membership), root => elements?.[root]?.attributes?.origin);
        return systemChoices(tree, node => {
            const id = withIds ? elements?.[node.root]?.displayId : undefined;
            return id ? `${id} · ${node.name}` : node.name;
        });
    }, [membership, elements, withIds]);
}
