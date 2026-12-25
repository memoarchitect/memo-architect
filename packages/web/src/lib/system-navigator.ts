// ─── Drilling through a system's structure ───────────────────────────────────
//
// SoS -> system -> subsystem -> component. A part USAGE is a place; the definition it is typed by
// is what it is made of, so drilling from a usage goes into that definition's parts. Which
// definition a usage is typed by is memo-tools' answer (`workspaceMembership.definitionOf`, the one
// the workspace closure used), never a match of a type name here. A usage whose type is not in the
// model is a leaf, and a definition with no part usages is a leaf.
// ─────────────────────────────────────────────────────────────────────────────

import type { MemoElement, MemoModelDTO } from '@engine/browser';

export interface NavigatorNode {
    id: string;
    name: string;
    kind: string;
    /** The definition drilling into this node opens, or undefined for a leaf of the model. */
    into: string | undefined;
    hasChildren: boolean;
}

/** The definition a node is made of: itself when it is one, else the definition it is typed by. */
export function drillTarget(model: MemoModelDTO, id: string): string | undefined {
    const element = model.elements[id];
    if (!element) return undefined;
    if (element.isDefinition) return element.id;
    const definition = model.workspaceMembership?.definitionOf?.[id];
    return definition && model.elements[definition] ? definition : undefined;
}

const isPart = (element: MemoElement) => element.construct === 'part' && !element.isDefinition;

/** The part usages a definition owns, in name order. */
function partsOf(model: MemoModelDTO, definitionId: string): MemoElement[] {
    return Object.values(model.elements)
        .filter(element => element.owner === definitionId && isPart(element))
        .sort((a, b) => a.name.localeCompare(b.name));
}

const nodeOf = (model: MemoModelDTO, element: MemoElement): NavigatorNode => {
    const into = drillTarget(model, element.id);
    return { id: element.id, name: element.name, kind: element.kind, into, hasChildren: !!into && partsOf(model, into).length > 0 };
};

/** What drilling into `id` shows. */
export function childrenOf(model: MemoModelDTO, id: string): NavigatorNode[] {
    const into = drillTarget(model, id);
    return into ? partsOf(model, into).map(part => nodeOf(model, part)) : [];
}

/**
 * Where the navigator starts: the chosen workspace's root, else the system of systems, else each
 * system. A model with no System has nothing to start from.
 */
export function navigatorRoots(model: MemoModelDTO, workspace: string | null): NavigatorNode[] {
    const workspaces = model.workspaceMembership?.workspaces ?? [];
    const chosen = workspaces.filter(candidate => candidate.root === workspace);
    const sos = workspaces.filter(candidate => candidate.scope === 'sos');
    const picked = chosen.length > 0 ? chosen : sos.length > 0 ? sos : workspaces;
    return picked
        .map(candidate => model.elements[candidate.root])
        .filter((element): element is MemoElement => !!element)
        .map(element => nodeOf(model, element));
}

/**
 * The element whose child actions drilling into an action shows: the action itself when it owns some, else
 * the definition it is typed by (an action usage is made of its definition's actions, as a part usage is of
 * its definition's parts). Undefined for an action with nothing to open.
 */
export function actionDrillSource(model: MemoModelDTO, id: string): string | undefined {
    const owns = (owner: string) => Object.values(model.elements).some(element => element.parentAction === owner);
    if (owns(id)) return id;
    const definition = model.workspaceMembership?.definitionOf?.[id];
    return definition && owns(definition) ? definition : undefined;
}

/** A state is made of the states it owns, else of its state definition's (the typed-by rule). */
export function stateDrillSource(model: MemoModelDTO, id: string): string | undefined {
    const owns = (owner: string) => Object.values(model.elements).some(
        element => element.owner === owner && (element.kind.endsWith('State') || element.kind.endsWith('Mode') || element.kind.endsWith('Machine')),
    );
    if (owns(id)) return id;
    const definition = model.workspaceMembership?.definitionOf?.[id];
    return definition && owns(definition) ? definition : undefined;
}

/**
 * A definition and everything it owns, at any depth: what drilling into a usage typed by it has to be able to
 * draw. A view exposes the elements somebody put in it, and the parts of a definition a usage is typed by are
 * usually not among them (the system of systems' view does not list each system's insides), so the level
 * drilled into brings its own.
 */
export function definitionSubtree(model: MemoModelDTO, definitionId: string): string[] {
    const owned = new Map<string, string[]>();
    for (const element of Object.values(model.elements)) {
        // An action step is owned by its parent action, not by an owner; a part is the other way round.
        const parent = element.parentAction ?? element.owner;
        if (parent) owned.set(parent, [...(owned.get(parent) ?? []), element.id]);
    }
    const out: string[] = [];
    const seen = new Set<string>();
    const walk = (id: string) => {
        if (seen.has(id)) return;
        seen.add(id);
        out.push(id);
        for (const child of owned.get(id) ?? []) walk(child);
    };
    walk(definitionId);
    return out;
}

/** The way a drill came in when it ended on the focused level; otherwise the ancestry derived from the model. */
export function drillPath(trail: readonly string[], focus: string | null, derived: string[]): string[] {
    return focus && trail[trail.length - 1] === focus ? [...trail] : derived;
}

/** The trail after a level is entered: a level already on it is returned to, a new one is added. */
export function enterLevel(trail: readonly string[], id: string): string[] {
    const at = trail.indexOf(id);
    return at >= 0 ? trail.slice(0, at + 1) : [...trail, id];
}
