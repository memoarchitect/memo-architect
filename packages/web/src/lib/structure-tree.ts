// ─── What a system is made of, all the way down ──────────────────────────────
//
// One tree through everything the model says of structure, so a reader can go from the system of systems into a system,
// its logical parts, the hardware and software that realize them, and the parts of those:
//
//   parts written inside a part    `composes`, `containsPart`, or simply owned by it
//   what realizes it               `realizedBy`: hardware and software are never inside a logical part
//   its definition                 a usage is made of its own parts and of its definition's; a system is read in its
//                                  definition and in every usage of it, because it is one thing
//   a system of systems            the systems the workspace membership puts in it
//   a hardware or software system  at home in a system, and in nothing else of it, is that system's
//
// Which kinds are structure is the ontology's: the Logical layer's, and the two families Implementation nests apart.
// ─────────────────────────────────────────────────────────────────────────────

import type { MemoElement, MemoModelDTO } from '@engine/browser';
import type { IbdTree } from '../diagram/adapters/ibd';
import { readModel } from '../diagram/adapters/reading';
import { BRANCH_KIND, type BreakdownBranch } from './breakdown';
import { drillTarget } from './system-navigator';
import { isGroup, namedByGroup } from './workspace-scope';

/** The kinds that stand at the top of their family, and are a system's even where no link says so. */
const TOP_KINDS = ['HardwareSystem', 'SoftwareSystem'];
const HOLDS = new Set(['composes', 'containspart', 'realizedby']);

/** What `list` holds of the family, with what stands under its other parts instead of those parts. */
function ownFamily(list: string[], family: ReadonlySet<string>, childrenOf: ReadonlyMap<string, string[]>): string[] {
    const own = list.filter(id => family.has(id));
    const inside = new Set(own);
    for (const id of inside) for (const child of childrenOf.get(id) ?? []) inside.add(child);
    const passed = new Set(list.filter(id => !family.has(id))), beside: string[] = [];
    for (const id of passed) for (const child of childrenOf.get(id) ?? []) {
        if (!family.has(child)) passed.add(child);
        else if (!inside.has(child)) { inside.add(child); beside.push(child); }
    }
    return [...own, ...beside];
}

export interface StructureTree extends IbdTree {
    childrenOf: (id: string) => MemoElement[];
    definitionOf: (id: string) => string | undefined;
    /** Where reading `id` starts: itself, or the hardware or software that realizes it when the tree keeps that family. */
    topsOf: (id: string) => string[];
}

/**
 * `branch` keeps one family. Hardware and software realize a logical part and are never inside it, so their trees hold
 * no logical part: `topsOf` a system gives what realizes it, and what realizes a part of it and is nowhere in that.
 */
export function structureTree(model: MemoModelDTO, branch?: BreakdownBranch): StructureTree {
    const read = readModel(model);
    const kinds = Object.values(BRANCH_KIND);
    const { home = {}, workspaces = [], definitionOf: typed = {} } = model.workspaceMembership ?? {};
    const roots = new Set(workspaces.map(({ root }) => root));
    const elements = new Map(read.elements.filter(element => roots.has(element.id)
        || (element.construct === 'part' && kinds.some(kind => read.is(element, kind)))).map(element => [element.id, element]));

    const written = new Map<string, Set<string>>(), held = new Set<string>();
    const put = (parent: string, child: string) => {
        if (parent === child || !elements.has(child) || !model.elements[parent]) return;
        (written.get(parent) ?? written.set(parent, new Set()).get(parent)!).add(child);
        held.add(child);
    };
    for (const { id, owner } of elements.values()) if (owner) put(owner, id);
    for (const { type, sourceId, targetId } of model.relationships) if (HOLDS.has(type.toLowerCase())) put(sourceId, targetId);

    const definitionOf = (id: string) => {
        const typedBy = model.elements[id]?.typedBy;
        return drillTarget(model, id) ?? (typedBy && model.elements[typedBy] ? typedBy : undefined);
    };
    const usages = new Map<string, string[]>();
    for (const id of new Set([...elements.keys(), ...Object.keys(typed)])) {
        const definition = definitionOf(id);
        if (definition && definition !== id) (usages.get(definition) ?? usages.set(definition, []).get(definition)!).push(id);
    }
    for (const element of elements.values()) {
        const at = home[element.id];
        if (!element.isDefinition && !held.has(element.id) && at && roots.has(at) && TOP_KINDS.some(kind => read.is(element, kind))) put(at, element.id);
    }

    /** Every declaration that says what this is made of. */
    const declarations = (id: string): string[] => {
        const definition = definitionOf(id) ?? id;
        return definition === id || roots.has(definition) ? [...new Set([id, definition, ...usages.get(definition) ?? []])] : [id, definition];
    };
    const children = (id: string): string[] => {
        const own = new Set(declarations(id)), found = new Set([...own].flatMap(at => [...written.get(at) ?? []]));
        const definitions = new Set([...found].map(definitionOf));
        // A system the system of systems holds without a part of its own there stands as its definition.
        for (const { root, parents = [] } of workspaces) if (parents.some(parent => own.has(parent)) && elements.has(root) && !definitions.has(root)) found.add(root);
        // A group stands for the systems it names: they are read in it, and not beside it.
        const grouped = new Set([...found].filter(child => isGroup(model, child)).flatMap(group => namedByGroup(model, group, [...found])));
        return [...found].filter(child => !own.has(child) && !grouped.has(child)).sort((a, b) => elements.get(a)!.name.localeCompare(elements.get(b)!.name, undefined, { numeric: true }));
    };
    let topsOf = (id: string) => [id];
    let shown = new Map([...elements.keys()].map(id => [id, children(id)]));

    if (branch) {
        // Up from each of the family's parts, so a loop in the model ends where it was first reached.
        const above = new Map<string, string[]>();
        for (const [parent, list] of shown) for (const child of list) (above.get(child) ?? above.set(child, []).get(child)!).push(parent);
        const family = new Set([...elements.values()].filter(element => read.is(element, BRANCH_KIND[branch])).map(({ id }) => id));
        const reached = new Set(family);
        for (const id of reached) for (const parent of above.get(id) ?? []) reached.add(parent);
        const kept = new Map([...shown].map(([id, list]) => [id, list.filter(child => reached.has(child))]));
        if (branch !== 'logical') topsOf = id => family.has(id) ? [id] : childrenMap.get(id) ?? [];
        shown = branch === 'logical' ? kept : new Map([...kept].map(([id, list]) => [id, ownFamily(list, family, kept)]));
    }
    const childrenMap = shown;
    return { elements, childrenMap, definitionOf, topsOf, childrenOf: id => (childrenMap.get(id) ?? []).map(child => elements.get(child)!) };
}
