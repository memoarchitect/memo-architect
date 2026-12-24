// The one way a page is about a system: which systems it offers, which one it shows, and what it lists of it. The rules
// are `lib/system-scope.ts`; this joins them to the store and keeps the system chosen.

import { useMemo, useState } from 'react';
import type { MemoElement } from '@engine/browser';
import { scopeElements, type ScopedElements, type ScopeRequest } from '../lib/system-scope';
import { useModelStore } from '../store/model-store';

export type { ElementScope, ScopedElements, ScopeRequest } from '../lib/system-scope';

export interface SystemScopeOptions extends ScopeRequest {
    /** The system chosen, when the page keeps it (in the address, say). */
    systemId?: string;
    onSystem?: (systemId: string) => void;
}

export interface SystemScope extends ScopedElements { setSystem: (systemId: string) => void }

const NOTHING: ScopedElements = { choices: [], elements: [] as MemoElement[], unplaced: [] };

export function useSystemScopedElements({ systemId, onSystem, scope, kinds, includeSharedSoup, includeShared, defaultToMostPopulated }: SystemScopeOptions = {}): SystemScope {
    const model = useModelStore(state => state.model);
    const workspace = useModelStore(state => state.workspace);
    const [own, setOwn] = useState<string>();
    const chosen = systemId ?? own;
    // A page may list its kinds inline: they are compared by what they say.
    const wanted = kinds?.join('\n');
    const scoped = useMemo(() => model
        ? scopeElements(model, { scope, kinds: wanted?.split('\n'), includeSharedSoup, includeShared, defaultToMostPopulated }, chosen, workspace)
        : NOTHING, [model, workspace, chosen, scope, wanted, includeSharedSoup, includeShared, defaultToMostPopulated]);
    return { ...scoped, setSystem: id => { setOwn(id); onSystem?.(id); } };
}
