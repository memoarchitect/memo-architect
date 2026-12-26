// ─── The cybersecurity elements of a system or of software ──────────────────
//
// A threat, a vulnerability or a mitigation is usually declared beside what it is about, not inside it. It is found by
// what it says: a reference (`affectedElement`, `holder`) or a relation to something `within`, or to an element found
// that way. Which kinds these are, and which of their features are references, is read from the ontology.
// ─────────────────────────────────────────────────────────────────────────────

import type { MemoElement, MemoModelDTO } from '@memoarchitect/tools';
import { indexKinds, kindConformsTo } from '@memoarchitect/tools/browser';
import type { MemoModelDTO as WorkspaceModel } from '../model/system-home.js';
import { resolveReferences } from './named-element.js';

/** The features of a kind, its supertypes' included, that the ontology declares as references. */
export function referenceFeatures(model: MemoModelDTO, kind: string | undefined, seen: string[] = []): string[] {
    const definition = kind && !seen.includes(kind) ? model.registries?.kinds?.find(({ name }) => name === kind) : undefined;
    return definition ? [...(definition.items ?? []).filter(item => item.isReference).map(item => item.name), ...referenceFeatures(model, definition.superType, [...seen, kind!])] : [];
}

/** `elsewhere` says an element is another system's: it is neither listed nor followed. */
export function securityItems(model: MemoModelDTO, within: ReadonlySet<string>, elsewhere: (id: string) => boolean = () => false): MemoElement[] {
    const kinds = model.registries?.kinds ?? [], registry = indexKinds(kinds);
    const security = kinds.filter(kind => kind.namespace?.includes('cybersecurity')).map(kind => kind.name);
    const candidates = new Map(Object.values(model.elements)
        .filter(element => !element.isDefinition && !elsewhere(element.id) && security.some(kind => kindConformsTo(element.kind, kind, registry)))
        .map(element => [element.id, element]));
    const near = new Map<string, Set<string>>();
    const join = (id: string, other: string | undefined) => { if (other && candidates.has(id)) near.set(id, (near.get(id) ?? new Set()).add(other)); };
    for (const { sourceId, targetId } of model.relationships) { join(sourceId, targetId); join(targetId, sourceId); }
    for (const element of candidates.values()) {
        for (const name of referenceFeatures(model, element.kind)) for (const { element: named } of resolveReferences(model, element.attributes?.[name], element.id)) join(element.id, named?.id);
    }
    const found = new Set([...candidates.keys()].filter(id => within.has(id)));
    for (let before = -1; before !== found.size;) {
        before = found.size;
        for (const [id, others] of near) if (!found.has(id) && [...others].some(other => within.has(other) || found.has(other))) found.add(id);
    }
    return [...found].map(id => candidates.get(id)!);
}

/** Those of one system: about anything it holds, and at home in no other. */
export function securityItemsOfSystem(model: WorkspaceModel, systemId: string): MemoElement[] {
    const { membership = {}, home = {}, workspaces = [] } = model.workspaceMembership ?? {};
    const others = new Set(workspaces.filter(workspace => workspace.scope === 'system' && workspace.root !== systemId).map(workspace => workspace.root));
    return securityItems(model, new Set([systemId, ...Object.keys(membership).filter(id => membership[id].includes(systemId))]), id => others.has(home[id]));
}
