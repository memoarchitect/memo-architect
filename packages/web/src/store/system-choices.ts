// The system picker's controller: the model's workspaces as a tree of picker lines (lib/workspace-scope.ts),
// joined to the store. Every system picker reads its lines here (docs/design/frontend-architecture.md).

import { useMemo } from 'react';
import { systemChoices, workspaceOptions, workspaceTree, type SystemChoice, type WorkspaceNode } from '../lib/workspace-scope';
import { useModelStore } from './model-store';

/** The workspaces, nested as the model holds them. `withIds` puts each system's short id before its name. `groups: false` leaves
 *  virtual systems out, for a choice only something built can answer (a release): a group owns nothing, and each system it names is listed once. */
export function useSystemChoices({ withIds = false, groups = true }: { withIds?: boolean; groups?: boolean } = {}): SystemChoice[] {
    const membership = useModelStore(s => s.model?.workspaceMembership);
    const elements = useModelStore(s => s.model?.elements);
    return useMemo(() => {
        const options = workspaceOptions(membership).filter(option => groups || option.scope !== 'virtual');
        const tree = workspaceTree(options, root => elements?.[root]?.attributes?.origin);
        return systemChoices(tree, node => {
            const id = withIds ? elements?.[node.root]?.displayId : undefined;
            return id ? `${id} · ${node.name}` : node.name;
        });
    }, [membership, elements, withIds, groups]);
}

/** The workspaces as a tree (systems of systems holding their systems), for a picker that nests more under them. */
export function useWorkspaceTree(): WorkspaceNode[] {
    const membership = useModelStore(s => s.model?.workspaceMembership);
    const elements = useModelStore(s => s.model?.elements);
    return useMemo(() => workspaceTree(workspaceOptions(membership), root => elements?.[root]?.attributes?.origin), [membership, elements]);
}
