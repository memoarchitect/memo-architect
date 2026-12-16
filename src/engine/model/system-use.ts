// ─── Which systems use an element ────────────────────────────────────────────
//
// A catalog the systems share is listed once, under the system of systems, so its tables need to say what one system
// uses of it. An element is used by the systems whose workspace holds it, which MEMO Tools computes, and:
//
//   SOUP          (the target of `dependsOnSoup`)  is used by the systems whose software depends on it, with its parts,
//                                                 its functions, its requirements and their tests
//
// Two kinds of element are decided by the releases alone, because using a thing is not shipping every version of it:
//
//   a version     (the source of `releaseOf`)       used by a system when a release of the system contains it,
//                                                   directly or through the release of a part of the system
//   a defect of   (the source of `affectsRelease`)  concerns the systems that use a version it affects
//   versions
// ─────────────────────────────────────────────────────────────────────────────

import { relationshipsOfType } from '@memoarchitect/tools/browser';
import type { MemoModelDTO } from './system-home.js';

/** Element id to the roots of the systems that use it. An element no system uses is absent. */
export function systemUse(model: MemoModelDTO): Map<string, Set<string>> {
    const membership = model.workspaceMembership;
    const use = new Map<string, Set<string>>();
    if (!membership) return use;
    const systems = new Set(membership.workspaces.filter(workspace => workspace.scope === 'system').map(workspace => workspace.root));
    const add = (id: string, system: string) => use.set(id, (use.get(id) ?? new Set()).add(system));
    for (const [id, roots] of Object.entries(membership.membership)) for (const root of roots) if (systems.has(root)) add(id, root);

    const systemOf = (id: string) => [id, membership.definitionOf[id]].find(candidate => systems.has(candidate));
    // What comes with a SOUP: what it owns and does, what it satisfies, and how that is tested.
    const comes = new Map<string, string[]>();
    const brings = (from: string, to: string) => comes.set(from, [...(comes.get(from) ?? []), to]);
    for (const element of Object.values(model.elements)) if (element.owner) brings(element.owner, element.id);
    for (const { sourceId, targetId } of relationshipsOfType(model, 'allocatedTo', 'satisfiedBy')) brings(targetId, sourceId);
    for (const { sourceId, targetId } of relationshipsOfType(model, 'verifiedBy', 'producesEvidence')) brings(sourceId, targetId);
    const uses = relationshipsOfType(model, 'dependsOnSoup').flatMap(({ sourceId, targetId }) => [...(use.get(sourceId) ?? [])].map(system => [system, targetId] as const));
    for (const [system, soup] of uses) {
        const seen = new Set([soup]);
        for (const at of seen) { add(at, system); for (const next of comes.get(at) ?? []) seen.add(next); }
    }

    const contents = new Map<string, string[]>();
    for (const { sourceId, targetId } of relationshipsOfType(model, 'contains')) contents.set(sourceId, [...(contents.get(sourceId) ?? []), targetId]);
    const releases = relationshipsOfType(model, 'releaseOf');
    for (const { sourceId, targetId } of releases) if (!systemOf(targetId)) use.delete(sourceId);
    for (const { sourceId, targetId } of releases) {
        const system = systemOf(targetId);
        if (!system) continue;
        const seen = new Set([sourceId]);
        for (const at of seen) for (const inside of contents.get(at) ?? []) { seen.add(inside); add(inside, system); }
    }
    const affected = relationshipsOfType(model, 'affectsRelease');
    for (const { sourceId } of affected) use.delete(sourceId);
    for (const { sourceId, targetId } of affected) for (const system of use.get(targetId) ?? []) add(sourceId, system);
    return use;
}
