// ─── Composition Tree ────────────────────────────────────────────────────────
//
// Pure structure derivation shared by the view-kind templates (Epic KK).
// Builds a parent→children hierarchy from the composition relationships
// among a given element set — unlike the legacy builders in layout.ts this
// is not hardcoded to structural/functional kinds, so any General or
// Interconnection view derives its hierarchy from its own selection.
// ─────────────────────────────────────────────────────────────────────────────

import type { KindDefinitionDTO, MemoElement, MemoModelDTO, MemoRelationship } from '@engine/browser';

/**
 * Relationship types that express whole→part composition.
 * For all of them the builder normalizes source=whole/parent,
 * target=part/child (`connect parent ::> X to child ::> Y`).
 */
export const COMPOSITION_REL_TYPES: ReadonlySet<string> = new Set([
    'composedOf', 'composes', 'decomposedBy', 'aggregation',
]);

/** An element's display name: its `@MemoIdentity` label when it states one, else its declared name. */
export function displayNameOf(element: MemoElement): string {
    return element.name;
}

/**
 * The definition an element stands for: a definition is itself, a usage is the
 * definition that types it.
 *
 * `usageType` is a qualified name (`pkg::sub::Board`), so it is matched on its
 * last segment and then by id or short name.
 */
export function resolveDefinition(
    el: MemoElement,
    definitions: ReadonlyMap<string, MemoElement>,
): MemoElement | undefined {
    if (el.isDefinition) return el;
    // One field, because SysML has one mechanism: `part p : Board` and
    // `action a : CoordinateWorkflows` are both a usage typed by a definition.
    // The builder used to record the action case under `actionType` alone,
    // which is why the function hierarchy resolved nothing; it now writes
    // `usageType` for every usage. `actionType` is still read as a fallback so
    // a model lowered by an older toolchain keeps working.
    const declared = el.attributes.usageType ?? el.attributes.actionType ?? '';
    const name = declared.split('::').pop()?.trim();
    return name ? definitions.get(name) : undefined;
}

/** Definitions indexed by every name a usage may refer to them by. */
export function definitionIndex(
    allElements: Readonly<Record<string, MemoElement>>,
): Map<string, MemoElement> {
    const definitions = new Map<string, MemoElement>();
    for (const el of Object.values(allElements)) {
        if (!el.isDefinition) continue;
        definitions.set(el.id, el);
        if (el.shortName && !definitions.has(el.shortName)) definitions.set(el.shortName, el);
    }
    // A usage names its definition as declared, so a label answers only where no declared name does.
    for (const el of Object.values(allElements)) {
        if (el.isDefinition && !definitions.has(el.name)) definitions.set(el.name, el);
    }
    return definitions;
}

/**
 * A block definition diagram shows DEFINITIONS.
 *
 * That is what separates a BDD from an IBD: a BDD states that a Processor
 * Board is made of an FPGA and a memory board — a fact about the
 * types — while an IBD shows the particular instances inside one assembly and
 * how they are wired. Drawing usages on a BDD produces one box per instance of
 * the same type and no statement about the type at all.
 *
 * So the view's selection, which is overwhelmingly usages, is mapped to the
 * definitions those usages are typed by, and deduplicated.
 *
 * A usage that resolves to no definition is DROPPED, not kept as itself. It is
 * typed by an ontology kind — `action sysMappingFunctions : ComponentFunction`
 * — which classifies it without defining a block, so there is no block to draw.
 * Keeping such usages put `Map cardiac anatomy` on the canvas twice: once as
 * the definition `MapCardiacAnatomy` that a usage folded into, and once as a
 * different usage that happened to carry the same name. Two boxes, one name,
 * no relationship between them.
 *
 * A view whose selection yields no definitions at all is not a block diagram of
 * anything, and the canvas says so rather than drawing usages as if they were
 * blocks.
 */
export function definitionLevelElements(
    elements: Iterable<MemoElement>,
    definitions: ReadonlyMap<string, MemoElement>,
): MemoElement[] {
    const out = new Map<string, MemoElement>();
    for (const el of elements) {
        const def = resolveDefinition(el, definitions);
        if (def && !out.has(def.id)) out.set(def.id, def);
    }
    return [...out.values()];
}

/**
 * Composition edges projected onto the definitions at both ends.
 *
 * A real model declares composition in both places — of 2221 `composes` edges,
 * 2134 sit on a usage (`controlUnit` composes its four blocks) and
 * 86 on a definition (`ProcessorBoard` composes its six). Reading either
 * convention alone gives a broken tree: walking usages stopped at the
 * processor board, and walking definitions stopped at the control unit. Projecting
 * both ends onto definitions reads the two as the one fact they express, and
 * collapses those 2221 edges to 69 distinct def-to-def relationships.
 *
 * Duplicates are dropped: four usages of the same board state one fact about
 * the type. How MANY is multiplicity, which belongs on an edge label rather
 * than in a repeated edge.
 */
export function definitionLevelComposition(
    relationships: readonly MemoRelationship[],
    allElements: Readonly<Record<string, MemoElement>>,
    definitions: ReadonlyMap<string, MemoElement>,
    hierarchyRelationshipTypes: ReadonlySet<string> = COMPOSITION_REL_TYPES,
): MemoRelationship[] {
    const seen = new Set<string>();
    const out: MemoRelationship[] = [];
    for (const rel of relationships) {
        if (!hierarchyRelationshipTypes.has(rel.type)) continue;
        const source = allElements[rel.sourceId];
        const target = allElements[rel.targetId];
        if (!source || !target) continue;
        const s = resolveDefinition(source, definitions) ?? source;
        const t = resolveDefinition(target, definitions) ?? target;
        if (s.id === t.id) continue;
        const key = `${s.id}>${t.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ ...rel, id: `def-${key}`, sourceId: s.id, targetId: t.id });
    }
    return out;
}

/**
 * The element a view is the diagram OF.
 *
 * A block definition diagram is always a BDD of something, so it has one root
 * and everything on it is part of that root. The subject is declared: a unit's
 * physical decomposition exposes
 * `..._hardware::controlUnit` specifically before widening to
 * `..._physical_architecture::*`, and names `HW-UNIT-01` in
 * `includeElementIds`. A wildcard is scope, not subject — it says what may be
 * drawn, not what the diagram is about.
 */
export function declaredSubject(
    viewAttributes: Readonly<Record<string, string>> | undefined,
    allElements: Readonly<Record<string, MemoElement>>,
): MemoElement | undefined {
    if (!viewAttributes) return undefined;
    const byName = new Map<string, MemoElement>();
    for (const el of Object.values(allElements)) if (!byName.has(el.name)) byName.set(el.name, el);
    const find = (reference: string): MemoElement | undefined => {
        const direct = allElements[reference];
        if (direct) return direct;
        const short = reference.split('::').pop()!.trim();
        return allElements[short] ?? byName.get(short)
            ?? Object.values(allElements).find(el =>
                el.attributes.providedId === short || el.shortId === short);
    };
    for (const entry of (viewAttributes.expose ?? '').split(',')) {
        const reference = entry.trim();
        if (!reference || reference.endsWith('::*')) continue;
        const found = find(reference);
        if (found) return found;
    }
    for (const entry of (viewAttributes['selectionQuery.includeElementIds'] ?? '').split(',')) {
        const reference = entry.trim();
        if (!reference) continue;
        const found = find(reference);
        if (found) return found;
    }
    return undefined;
}

/**
 * The subtree under one root, as a tree in its own right.
 *
 * What a BDD of a unit may show is the unit and what it is made of.
 * Anything the root does not reach is not part of the subject and is dropped —
 * which is what removes the traceability duplicates and the RFG parts that a
 * model-wide `includeElementKinds` query drags into a system's view. They are not
 * laid out more tidily; they are not on this diagram.
 */
export function subtreeOf(tree: CompositionTree, rootId: string): CompositionTree {
    if (!tree.elements.has(rootId)) return tree;
    const kept = new Map<string, MemoElement>();
    const childrenMap = new Map<string, string[]>();
    const visit = (id: string) => {
        if (kept.has(id)) return;
        const el = tree.elements.get(id);
        if (!el) return;
        kept.set(id, el);
        const children = (tree.childrenMap.get(id) ?? []).filter(cid => tree.elements.has(cid));
        if (children.length) childrenMap.set(id, children);
        for (const cid of children) visit(cid);
    };
    visit(rootId);
    return { roots: [rootId], childrenMap, elements: kept };
}

/**
 * The root a view is about when it never said.
 *
 * Falls back to the root that reaches the most of the diagram, because a BDD
 * with many parentless blocks is one subject plus a scattering of elements a
 * broad selection query pulled in, and the subject is the one the rest hangs
 * off. Ties keep the first, so the result does not depend on map order.
 */
export function dominantRoot(tree: CompositionTree): string | undefined {
    let best: string | undefined;
    let bestReach = -1;
    for (const rootId of tree.roots) {
        const seen = new Set<string>();
        const visit = (id: string) => {
            if (seen.has(id)) return;
            seen.add(id);
            for (const cid of tree.childrenMap.get(id) ?? []) visit(cid);
        };
        visit(rootId);
        if (seen.size > bestReach) { bestReach = seen.size; best = rootId; }
    }
    return best;
}

// A system boundary may own implementation parts from either discipline.
// The rule applies through project specializations, without treating every
// MemoPart (for example, a risk) as an architectural block.
const systemKinds = new Set(['SystemOfSystems', 'System', 'Subsystem']);
const hardwareKinds = new Set(['PhysicalElement', 'PhysicalAssembly', 'PhysicalComponent', 'HardwareAssembly', 'HardwareComponent']);
const softwareKinds = new Set(['SoftwareElement', 'SoftwareSystem', 'SoftwareComponent', 'SoftwareModule']);
function blockFamily(lineage: ReadonlySet<string>) {
    for (const kind of lineage) {
        if (systemKinds.has(kind)) return 'system';
        if (hardwareKinds.has(kind)) return 'hardware';
        if (softwareKinds.has(kind)) return 'software';
        if (kind === 'LogicalComponent') return 'logical';
    }
    return undefined;
}

/**
 * Whether one kind OWNS another, or merely relates to it.
 *
 * `composes` is used for both, and a tree can only draw the first. A function
 * decomposes into functions — that is ownership. A function is also `composes`-d
 * to the ActionUsage that performs it, to the hardware it is allocated to, and a
 * Risk to the Hazard it concerns; none of those is containment, and nesting them
 * put a traceability action inside the function hierarchy and a Hazard inside a
 * Risk. An operative action is DONE BY a system or an actor; it is not part of
 * one.
 *
 * The test is the ontology's own: two kinds own each other's instances when they
 * share a supertype BELOW the universal roots. `SystemFunction` and
 * `ComponentFunction` meet at `MemoFunction`; `SoftwareSystem` and
 * `SoftwareComponent` at `SoftwareElement`. `ComponentFunction` and
 * `ActionUsage` meet nowhere, and `Risk` and `Hazard` root in different trees
 * entirely (`MemoPart` vs `MemoItem`). Excluding the roots is what stops
 * everything matching everything: `Risk` and `SoftwareSystem` both reach
 * `MemoPart`, and neither owns the other.
 *
 * Systems can also own hardware and software components directly.
 */
export function buildOwnershipTest(
    kinds: readonly { name: string; superType?: string }[] | undefined,
): (source: MemoElement, target: MemoElement) => boolean {
    if (!kinds?.length) return () => true;
    const superOf = new Map(kinds.map(kind => [kind.name, kind.superType]));
    const roots = new Set(kinds.filter(kind => !kind.superType).map(kind => kind.name));
    const familyCache = new Map<string, Set<string>>();
    const familyOf = (kind: string): Set<string> => {
        const cached = familyCache.get(kind);
        if (cached) return cached;
        const family = new Set<string>();
        let current: string | undefined = kind;
        for (let guard = 0; current && guard < 16; guard++) {
            if (!roots.has(current)) family.add(current);
            current = superOf.get(current);
        }
        familyCache.set(kind, family);
        return family;
    };
    return (source, target) => {
        if (source.kind === target.kind) return true;
        const family = familyOf(source.kind);
        const child = familyOf(target.kind);
        for (const ancestor of child) if (family.has(ancestor)) return true;
        if (blockFamily(family) === 'system') {
            const implementation = blockFamily(child);
            return implementation === 'hardware' || implementation === 'software';
        }
        return false;
    };
}

export interface CompositionTree {
    /** Elements with no parent inside the set, in insertion order */
    roots: string[];
    /** parent id → child ids (only ids present in `elements`) */
    childrenMap: Map<string, string[]>;
    /** All elements participating in the tree (the input set) */
    elements: Map<string, MemoElement>;
}

/**
 * Build a composition hierarchy over `elements` from the composition
 * relationships connecting them. Elements without composition edges
 * remain as isolated roots.
 */
export function buildCompositionTree(
    elements: Iterable<MemoElement>,
    relationships: MemoRelationship[],
    hierarchyRelationshipTypes: ReadonlySet<string> = COMPOSITION_REL_TYPES,
    /** Only an edge whose ends own each other nests — see buildOwnershipTest. */
    owns?: (source: MemoElement, target: MemoElement) => boolean,
): CompositionTree {
    const elementMap = new Map<string, MemoElement>();
    for (const el of elements) elementMap.set(el.id, el);

    const childrenMap = new Map<string, string[]>();
    const hasParent = new Set<string>();

    for (const rel of relationships) {
        if (!hierarchyRelationshipTypes.has(rel.type)) continue;
        if (!elementMap.has(rel.sourceId) || !elementMap.has(rel.targetId)) continue;
        if (rel.sourceId === rel.targetId) continue;
        if (owns && !owns(elementMap.get(rel.sourceId)!, elementMap.get(rel.targetId)!)) continue;
        // First composition edge wins — an element keeps a single parent
        if (hasParent.has(rel.targetId)) continue;
        if (!childrenMap.has(rel.sourceId)) childrenMap.set(rel.sourceId, []);
        childrenMap.get(rel.sourceId)!.push(rel.targetId);
        hasParent.add(rel.targetId);
    }

    const roots = [...elementMap.keys()].filter(id => !hasParent.has(id));
    return { roots, childrenMap, elements: elementMap };
}

/**
 * The same hierarchy from a nesting a page states (child → the box it is drawn inside), for a view that nests by
 * something other than containment: Realization draws what is deployed or built into a target inside it.
 */
export function nestedTree(elements: Iterable<MemoElement>, parentOf: ReadonlyMap<string, string>): CompositionTree {
    const elementMap = new Map<string, MemoElement>();
    for (const el of elements) elementMap.set(el.id, el);
    const childrenMap = new Map<string, string[]>();
    for (const [child, parent] of parentOf) {
        if (!elementMap.has(child) || !elementMap.has(parent) || child === parent) continue;
        childrenMap.set(parent, [...(childrenMap.get(parent) ?? []), child]);
    }
    const roots = [...elementMap.keys()].filter(id => !parentOf.has(id) || !elementMap.has(parentOf.get(id)!));
    return { roots, childrenMap, elements: elementMap };
}

/** Collect every id reachable from the tree roots (roots included). */
export function collectTreeIds(tree: CompositionTree): Set<string> {
    const ids = new Set<string>();
    const visit = (id: string) => {
        if (ids.has(id) || !tree.elements.has(id)) return;
        ids.add(id);
        for (const cid of tree.childrenMap.get(id) ?? []) visit(cid);
    };
    for (const rootId of tree.roots) visit(rootId);
    return ids;
}

/**
 * Containers sitting at or below `minDepth`, where a root is depth 0.
 *
 * The IBD default-fold set. The frame stays open, while its immediate child
 * containers start folded so the opening diagram is a readable system overview.
 * The reader expands or drills into the one branch they need, instead of opening
 * directly into every nested module and connector. Only containers are returned;
 * folding a leaf means nothing.
 */
export function containersBelowDepth(tree: CompositionTree, minDepth: number): string[] {
    const deep: string[] = [];
    const visit = (id: string, depth: number, seen: Set<string>) => {
        const kids = tree.childrenMap.get(id) ?? [];
        if (kids.length > 0 && depth >= minDepth) deep.push(id);
        for (const kid of kids) {
            if (seen.has(kid)) continue;
            seen.add(kid);
            visit(kid, depth + 1, seen);
        }
    };
    for (const rootId of tree.roots) visit(rootId, 0, new Set([rootId]));
    return deep;
}

export interface SingleTreeIssue {
    rootIds: string[];
    disconnectedIds: string[];
}

/** BDD integrity: the selected elements must form one connected hierarchy. */
export function validateSingleTree(tree: CompositionTree): SingleTreeIssue | null {
    if (tree.elements.size === 0) return null;
    // A definition beside the tree is a type its blocks are drawn with, not a second hierarchy.
    const roots = tree.roots.filter((id, index) => index === 0 || !tree.elements.get(id)?.isDefinition);
    const reached = new Set<string>();
    const visit = (id: string) => {
        if (reached.has(id)) return;
        reached.add(id);
        for (const childId of tree.childrenMap.get(id) ?? []) visit(childId);
    };
    for (const id of tree.roots) if (id === roots[0] || !roots.includes(id)) visit(id);
    const disconnectedIds = [...tree.elements.keys()].filter(id => !reached.has(id));
    return roots.length === 1 && disconnectedIds.length === 0
        ? null
        : { rootIds: roots, disconnectedIds };
}

export interface MixedKindsIssue {
    /** Each kind present, most common first. */
    kinds: Array<{ kind: string; count: number }>;
}

/** The layouts that draw a view as a decomposition. */
export type DecompositionLayout = 'tree' | 'containment' | 'table';

/**
 * The decomposition a view's `layoutHint` draws, or undefined when it draws none.
 *
 * A general view may hold any definitions, linked however the model links them:
 * an interface contract shows its interface, port and item side by side, joined
 * by typing. Only a view drawn as a decomposition (a tree, nested containment,
 * or its table) states a hierarchy, so only that one is held to a single tree
 * of a single kind.
 */
export function decompositionLayout(layoutHint: string | undefined): DecompositionLayout | undefined {
    return layoutHint === 'tree' || layoutHint === 'containment' || layoutHint === 'table' ? layoutHint : undefined;
}

/** What `mixedKindsIssue` reads from a kind registry entry. */
type KindHierarchyEntry = Pick<KindDefinitionDTO, 'name' | 'superType' | 'additionalSuperTypes' | 'isAbstract' | 'origin'>;

/** A system hierarchy can include logical, hardware and software blocks.
 * A discipline-specific hierarchy can also mix its assemblies and parts.
 * Other kinds must still share a concrete ancestor below the ontology roots. */
export function mixedKindsIssue(
    tree: CompositionTree,
    registry?: readonly KindHierarchyEntry[],
): MixedKindsIssue | null {
    const byName = new Map(registry?.map(entry => [entry.name, entry]));
    const parentsOf = (kind: string): string[] => {
        const entry = byName.get(kind);
        return [entry?.superType, ...(entry?.additionalSuperTypes ?? [])].filter((name): name is string => !!name);
    };
    const ontologyKindOf = (kind: string): string => {
        const seen = new Set<string>();
        let current = kind;
        while (byName.get(current)?.origin === 'project' && !seen.has(current)) {
            seen.add(current);
            const parent: string | undefined = parentsOf(current)[0];
            if (!parent) break;
            current = parent;
        }
        return current;
    };
    const ancestors = (kind: string): Set<string> => {
        const seen = new Set<string>();
        const pending = [kind];
        while (pending.length > 0) {
            const current = pending.pop()!;
            if (seen.has(current)) continue;
            seen.add(current);
            const parents = parentsOf(current);
            pending.push(...parents);
        }
        return seen;
    };

    const counts = new Map<string, number>();
    for (const el of tree.elements.values()) {
        const kind = ontologyKindOf(el.kind);
        counts.set(kind, (counts.get(kind) ?? 0) + 1);
    }
    if (counts.size < 2) return null;
    const lineages = [...counts.keys()].map(ancestors);
    const families = new Set(lineages.map(blockFamily));
    if (!families.has(undefined) && (families.has('system') || families.size === 1)) return null;
    const [first, ...rest] = lineages;
    if ([...first].some(kind => parentsOf(kind).length && !byName.get(kind)?.isAbstract
        && rest.every(lineage => lineage.has(kind)))) return null;
    return { kinds: [...counts].map(([kind, count]) => ({ kind, count })).sort((a, b) => b.count - a.count) };
}

/**
 * Coarse content family for a kind, used only by `warnIfMixedKindFamilies`
 * below. Not a modeling concept — SysML does not distinguish "structural"
 * from "functional" composition — just a cheap way to flag the case a reader
 * actually complains about: a decomposition tree with both parts and
 * functions in it, which reads as one decomposition when it is really two
 * unrelated ones sharing a canvas.
 */
type KindFamily = 'structural' | 'functional' | 'other';

const STRUCTURAL_NAMESPACES = new Set(['logical', 'implementation', 'realization']);

function kindFamily(kind: string, kinds: readonly { name: string; namespace?: string[] }[]): KindFamily {
    const namespace = kinds.find(k => k.name === kind)?.namespace;
    if (!namespace) return 'other';
    if (namespace.includes('functional')) return 'functional';
    if (namespace.some(segment => STRUCTURAL_NAMESPACES.has(segment))) return 'structural';
    return 'other';
}

/**
 * Dev-time advisory only — never thrown, never blocks rendering. The
 * tree/containment renderers (computeDecompositionLayout,
 * computeContainmentLayout) are deliberately content-agnostic: they draw
 * whatever composition a view's own selectionQuery scopes it to, so any
 * General view gets the interactive modes, not just structural ones (see
 * general-view.ts's module doc). That is the right design — the renderer
 * should not hardcode which kinds "belong" in a decomposition — but it means
 * nothing stops a view's selectionQuery from pulling in both a Part and a
 * Function and composing them into one tree, which is not a decomposition of
 * either. This warns when that happens instead of silently drawing it.
 */
export function warnIfMixedKindFamilies(
    tree: CompositionTree,
    kinds: readonly { name: string; namespace?: string[] }[] | undefined,
    viewName?: string,
): void {
    if (!kinds?.length || typeof console === 'undefined') return;
    const families = new Set<KindFamily>();
    for (const el of tree.elements.values()) {
        const family = kindFamily(el.kind, kinds);
        if (family !== 'other') families.add(family);
    }
    if (families.size > 1) {
        console.warn(
            `[general-view]${viewName ? ` "${viewName}"` : ''} decomposes both ${[...families].sort().join(' and ')} ` +
            'elements in one tree. Scope this view\'s selectionQuery to one kind family — mixing structural parts ' +
            'and functional actions in the same decomposition or containment tree reads as one hierarchy when it is two.',
        );
    }
}

// ─── Compartments ────────────────────────────────────────────────────────────

/** Attribute keys that never belong in a node compartment. */
const COMPARTMENT_SKIP = new Set([
    'name', 'title', 'description', 'shortDescription', 'longDescription',
    'sourceReference', 'rationaleText', 'semantics', 'protocolSemantics',
    'queryDescription', 'dataSourceDescription', 'documentUsage', 'doc',
]);

export interface CompartmentEntry {
    key: string;
    value: string;
}

/**
 * Pick up to `max` short, meaningful attributes for a node's attribute
 * compartment (General view template). Long prose attributes are skipped;
 * enum references are shown unqualified.
 */
/**
 * A port usage — `port p : SomePort`, not `port def SomePort`.
 *
 * Asked of the element's own two fields rather than of its kind, because a
 * kind name is an ontology string resolved at runtime and comparing one to a
 * literal is what `semantic.ts` tells this codebase not to do. Every kind whose
 * registry entry declares `port def` produces elements with `construct: 'port'`
 * — 68 such kinds in the MEMO ontology, and on one physical view the two
 * tests agree on all 79 elements, with no third case either way.
 */
export const isPortUsage = (el: MemoElement): boolean =>
    el.construct === 'port' && !el.isDefinition;

/**
 * A block's ports, as compartment rows.
 *
 * A BDD draws a port as a feature of the block that declares it, never as a
 * box beside it — a port is not a part, and giving it its own node states a
 * peer relationship the model does not contain. The rows come from the owner's
 * own `ownedPorts`, which the builder already populates (145 elements carry
 * one), so this reads structure rather than reconstructing it from edges —
 * which would not work anyway: on one physical view all 79 ports resolve an
 * owner and only 9 of them have an edge of any kind.
 */
export function portCompartmentEntries(
    el: MemoElement,
    model: MemoModelDTO,
    max = 6,
): CompartmentEntry[] {
    const owned = el.ownedPorts ?? [];
    if (owned.length === 0) return [];
    const rows: CompartmentEntry[] = [];
    for (const id of owned) {
        if (rows.length >= max) break;
        const port = model.elements[id];
        if (!port) continue;
        const type = (port.portSpec?.type ?? port.kind).split('::').pop()!.trim();
        rows.push({ key: port.name, value: type });
    }
    // Say how many were not listed rather than silently showing the first six.
    if (owned.length > rows.length) {
        rows.push({ key: '', value: `+${owned.length - rows.length} more ports` });
    }
    return rows;
}

/** The ports of a definition: its own, then those of the definitions it specializes, marked `^` as SysML marks what is inherited. */
export function definitionPortEntries(def: MemoElement, model: MemoModelDTO): CompartmentEntry[] {
    const rows = new Map(portCompartmentEntries(def, model).map(row => [row.key, row]));
    const seen = new Set([def.id]);
    const visit = (el: MemoElement) => {
        for (const id of el.specializes ?? []) {
            const general = model.elements[id];
            if (!general || seen.has(id)) continue;
            seen.add(id);
            for (const row of portCompartmentEntries(general, model)) {
                if (!rows.has(row.key)) rows.set(row.key, { key: `^${row.key}`, value: row.value });
            }
            visit(general);
        }
    };
    visit(def);
    return [...rows.values()];
}

export function pickCompartmentEntries(el: MemoElement, max = 4): CompartmentEntry[] {
    const entries: CompartmentEntry[] = [];
    if (el.shortId) entries.push({ key: 'id', value: el.shortId });
    for (const [key, raw] of Object.entries(el.attributes)) {
        if (entries.length >= max) break;
        if (COMPARTMENT_SKIP.has(key) || key.includes('.')) continue;
        if (key === 'id' && entries.some(e => e.key === 'id')) continue;
        const value = raw.split('::').pop()!.trim();
        if (!value || value.length > 28) continue;
        entries.push({ key, value });
    }
    return entries.slice(0, max);
}
