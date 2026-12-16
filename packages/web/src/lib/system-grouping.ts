// ─── Which kinds are systems ─────────────────────────────────────────────────
//
// What is listed under which system is lib/system-sections.ts.
//
// The kind names are read from the ontology's specialization chain, not
// matched by string: any kind deriving from `System` (a project's own
// `InfusionSystem`, say) is a system root here without this file being
// touched. `SYSTEM_ROOT_KINDS` names only the ontology's two structural roots,
// which is the one thing that cannot be derived from the chain itself.
// ─────────────────────────────────────────────────────────────────────────────

import type { KindParents } from '../analysis/kind-hierarchy';

/**
 * The ontology's structural roots for "a system". Everything deriving from
 * either is one too, resolved through `derivesFrom`.
 */
export const SYSTEM_ROOT_KINDS = ['System', 'SystemOfSystems'] as const;

/** Whether `kind` is, or specializes, one of the system roots. */
export function isSystemKind(kind: string, parents: KindParents, roots: readonly string[] = SYSTEM_ROOT_KINDS): boolean {
    if (roots.includes(kind)) return true;
    for (let up = parents.get(kind); up; up = parents.get(up)) {
        if (roots.includes(up)) return true;
    }
    return false;
}
