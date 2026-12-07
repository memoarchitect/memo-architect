// ─── The part picker's tree ───────────────────────────────────────────────────
//
// How the Interfaces page's part picker lays out what memo-tools found (`interfaceParts`): the systems first, as
// the model holds them (`workspaceTree`), and under each system the parts it holds in the chosen layer, nested as
// the model nests them (system, subsystem, component). A part no system holds is listed under "Uncategorized", not
// guessed into one: that it is unlinked is a finding about the model.
//
// The parts a system (or Uncategorized) lists at its top are filed by their type first, a folder per kind in the
// ontology's order, as the Model Explorer files elements; what a part decomposes into is listed under it as is.
//
// A part sits under the narrowest workspace that holds it: a system of systems lists the parts no constituent
// system holds (its own top-level usage), and each system lists its own. Under a part, every child is shown
// unless a narrower workspace holds it, so a part nested in a linked part but not itself linked is not lost.
//
// A list too long to read (a type with hundreds of parts in one system, or a part with hundreds of children) is
// grouped by the package each part is declared in: where the model's author wrote it, which is how they would look
// for it. A search goes past the tree altogether: it ranks names that start with the words first, and shows the
// first SEARCH_LIMIT with how many more there are.
//
// Arrangement only: which parts can have an interface, their parents, families and systems are memo-tools'.

import type { InterfaceParts } from '@memoarchitect/tools/browser';
import type { WorkspaceNode } from './workspace-scope';

export type PickerNode =
    | { type: 'system'; key: string; root: string; label: string; tag?: string; children: PickerNode[]; count: number }
    | { type: 'unlinked'; key: string; children: PickerNode[]; count: number }
    | { type: 'part'; key: string; id: string; children: PickerNode[]; count: number }
    | { type: 'package'; key: string; label: string; qualified: string; children: PickerNode[]; count: number }
    | { type: 'kind'; key: string; kind: string; children: PickerNode[]; count: number };

/** Past this many parts at one level, the level is grouped by package. */
export const GROUP_OVER = 40;
/** At most this many search results are listed. */
export const SEARCH_LIMIT = 200;
const NO_PACKAGE = '';

export interface PickerFilter {
    layer: string;
    /** Keep only parts holding a port of one of these types (or of a type that specializes one). */
    types?: readonly string[];
}

/** Whether a part holds a port of a type the filter asks for; any part when it asks for none. */
const holdsType = (part: InterfaceParts['parts'][string], filter: PickerFilter) =>
    !filter.types?.length || part.portTypes.some(type => filter.types!.includes(type));

const countOf = (nodes: readonly PickerNode[]) => nodes.reduce((sum, node) => sum + (node.type === 'part' ? 1 : 0) + node.count, 0);

/**
 * A level of parts as it is listed: as is when short, else one folder per package (a package's parts as is). A level
 * whose parts all sit in one package stays as it is: a single folder would only add a click.
 */
function byPackage(index: InterfaceParts, nodes: PickerNode[], key: string): PickerNode[] {
    if (nodes.length <= GROUP_OVER) return nodes;
    const groups = new Map<string, PickerNode[]>();
    for (const node of nodes) {
        const pkg = node.type === 'part' ? index.parts[node.id].package ?? NO_PACKAGE : NO_PACKAGE;
        const group = groups.get(pkg);
        if (group) group.push(node); else groups.set(pkg, [node]);
    }
    if (groups.size < 2) return nodes;
    return [...groups].sort(([x], [y]) => (x === NO_PACKAGE ? 1 : y === NO_PACKAGE ? -1 : shortName(x).localeCompare(shortName(y)) || x.localeCompare(y)))
        .map(([pkg, children]) => ({
            type: 'package' as const, key: `${key}/pkg:${pkg}`, label: pkg === NO_PACKAGE ? 'In no package' : shortName(pkg), qualified: pkg,
            children, count: countOf(children),
        }));
}
/**
 * A system's (or Uncategorized's) top-level parts, one folder per kind: in `kindOrder`'s order (the ontology's), kinds
 * it does not name after, by name. Each folder's parts are grouped by package when there are too many to read.
 */
function byKind(index: InterfaceParts, nodes: PickerNode[], key: string, kindOrder: readonly string[]): PickerNode[] {
    const groups = new Map<string, PickerNode[]>();
    for (const node of nodes) {
        const kind = node.type === 'part' ? index.parts[node.id].kind : '';
        const group = groups.get(kind);
        if (group) group.push(node); else groups.set(kind, [node]);
    }
    const rank = new Map(kindOrder.map((kind, at) => [kind, at]));
    const order = (kind: string) => rank.get(kind) ?? Number.MAX_SAFE_INTEGER;
    return [...groups].sort(([x], [y]) => order(x) - order(y) || x.localeCompare(y))
        .map(([kind, members]) => {
            const children = byPackage(index, members, `${key}/kind:${kind}`);
            return { type: 'kind' as const, key: `${key}/kind:${kind}`, kind, children, count: countOf(children) };
        });
}
const shortName = (qualified: string) => qualified.split('::').pop() || qualified;

/**
 * The picker's tree for a layer and, optionally, some port types. `kindOrder` is the ontology's order of kinds (the
 * registry's), which the type folders follow.
 */
export function pickerTree(index: InterfaceParts, workspaces: readonly WorkspaceNode[], filter: PickerFilter, kindOrder: readonly string[] = []): PickerNode[] {
    const { parts } = index;
    // Each workspace's parts, once: a model has many workspaces and thousands of parts.
    const heldBy = new Map<string, string[]>();
    for (const part of Object.values(parts)) {
        if (part.layer !== filter.layer) continue;
        for (const root of part.systems) {
            const held = heldBy.get(root);
            if (held) held.push(part.id); else heldBy.set(root, [part.id]);
        }
    }
    const keep = (id: string) => {
        const part = parts[id];
        return part !== undefined && part.layer === filter.layer && holdsType(part, filter);
    };
    const partNode = (id: string, key: string, elsewhere: (id: string) => boolean): PickerNode => {
        const children = byPackage(index, parts[id].children.filter(child => keep(child) && !elsewhere(child))
            .map(child => partNode(child, `${key}/${child}`, elsewhere)), key);
        return { type: 'part', key, id, children, count: countOf(children) };
    };

    const systemNode = (node: WorkspaceNode, key: string): PickerNode | null => {
        const narrower = node.children.map(child => child.root);
        const holds = (id: string) => parts[id].systems.includes(node.root);
        const heldNarrower = (id: string) => parts[id].systems.some(root => narrower.includes(root));
        const own = (id: string) => holds(id) && !heldNarrower(id);
        const roots = (heldBy.get(node.root) ?? []).filter(id => keep(id) && own(id) && !(parts[id].parent && keep(parts[id].parent!) && own(parts[id].parent!)));
        const children: PickerNode[] = [
            ...node.children.map(child => systemNode(child, `${key}/${child.root}`)).filter((n): n is PickerNode => n !== null),
            ...byKind(index, roots.sort(byName(index)).map(id => partNode(id, `${key}/${id}`, heldNarrower)), key, kindOrder),
        ];
        if (children.length === 0) return null;
        const tag = node.scope === 'virtual' ? 'virtual' : node.origin === 'external' ? 'external' : undefined;
        return { type: 'system', key, root: node.root, label: node.name, ...(tag ? { tag } : {}), children, count: countOf(children) };
    };

    const linked = (id: string) => parts[id].systems.length > 0;
    const unlinkedRoots = Object.keys(parts).filter(id => keep(id) && !linked(id) && !(parts[id].parent && keep(parts[id].parent!)));
    const unlinked = byKind(index, unlinkedRoots.sort(byName(index)).map(id => partNode(id, `unlinked/${id}`, () => false)), 'unlinked', kindOrder);

    return [
        ...workspaces.map(node => systemNode(node, node.root)).filter((n): n is PickerNode => n !== null),
        ...(unlinked.length > 0 ? [{ type: 'unlinked' as const, key: 'unlinked', children: unlinked, count: countOf(unlinked) }] : []),
    ];
}

const byName = (index: InterfaceParts) => (x: string, y: string) =>
    index.parts[x].name.localeCompare(index.parts[y].name) || x.localeCompare(y);

/**
 * The parts in a layer whose name, kind or short id (`SYS-7`) matches every word of a search, each with the names of
 * the parts above it: names that start with the search first, then names holding it, then the rest; at most `limit`
 * of them, with how many matched in all.
 */
export function searchParts(index: InterfaceParts, filter: PickerFilter, term: string, limit = SEARCH_LIMIT): { hits: { id: string; path: string[] }[]; total: number } {
    const text = term.trim().toLowerCase();
    if (!text) return { hits: [], total: 0 };
    const words = text.split(/\s+/);
    const rank = (part: InterfaceParts['parts'][string]): number => {
        const name = part.name.toLowerCase();
        const haystack = `${name} ${part.kind.toLowerCase()} ${(part.code ?? '').toLowerCase()}`;
        if (!words.every(word => haystack.includes(word))) return -1;
        if (name.startsWith(text) || part.code?.toLowerCase() === text) return 0;
        return name.includes(text) ? 1 : 2;
    };
    const matched = Object.values(index.parts)
        .filter(part => part.layer === filter.layer && holdsType(part, filter))
        .map(part => ({ part, rank: rank(part) }))
        .filter(hit => hit.rank >= 0)
        .sort((x, y) => x.rank - y.rank || x.part.name.localeCompare(y.part.name) || x.part.id.localeCompare(y.part.id));
    return { hits: matched.slice(0, limit).map(({ part }) => ({ id: part.id, path: pathOf(index, part.id) })), total: matched.length };
}

/** The names of the parts above a part, outermost first. */
export function pathOf(index: InterfaceParts, id: string): string[] {
    const names: string[] = [];
    const seen = new Set<string>([id]);
    for (let current = index.parts[id]?.parent; current && !seen.has(current); current = index.parts[current]?.parent) {
        seen.add(current);
        names.unshift(index.parts[current].name);
    }
    return names;
}

/** The layer to open the picker on: the chosen part's, else the layer holding the most parts. */
export function defaultLayer(index: InterfaceParts, chosen?: string): string | undefined {
    const ofChosen = chosen ? index.parts[chosen]?.layer : undefined;
    if (ofChosen) return ofChosen;
    const counts = new Map<string, number>();
    for (const part of Object.values(index.parts)) counts.set(part.layer, (counts.get(part.layer) ?? 0) + 1);
    return [...counts.entries()].sort((x, y) => y[1] - x[1])[0]?.[0];
}

/** The keys to open so a part (or, with none, a workspace) shows: every node on the way to it. */
export function keysToReveal(nodes: readonly PickerNode[], target: { part?: string; system?: string }): Set<string> {
    const open = new Set<string>();
    const walk = (list: readonly PickerNode[], trail: string[]): boolean => {
        for (const node of list) {
            const hit = (node.type === 'part' && node.id === target.part) || (node.type === 'system' && !target.part && node.root === target.system);
            if (hit) { trail.forEach(key => open.add(key)); if (node.type === 'system') open.add(node.key); return true; }
            if (walk(node.children, [...trail, node.key])) return true;
        }
        return false;
    };
    walk(nodes, []);
    return open;
}
