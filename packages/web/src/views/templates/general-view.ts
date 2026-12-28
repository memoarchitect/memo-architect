// ─── General View Template (KK-2) ────────────────────────────────────────────
//
// Standard renderer template for the SysML v2 `general` view kind —
// definition/membership structure. Subsumes the legacy bdd/pkg/req/ucd
// renderings with three presentation modes:
//
//   graph        ELK layered graph of the view's elements + relationships,
//                with attribute compartments and kind badges (default)
//   tree         decomposition tree with expand/collapse and per-node
//                V/H direction (memo-sysmlv4 decomposition mode)
//   containment  nested blocks with expand/collapse (memo-sysmlv4
//                containment mode)
//   table        the same hierarchy as collapsible outline rows (HTML, not
//                a canvas; see bdd-table.ts and BddTableView.tsx)
//
// Tree and containment derive their hierarchy from the composition
// relationships among the view's own selection, so any General view —
// not just structural ones — gets the interactive modes.
// ─────────────────────────────────────────────────────────────────────────────

import type { MemoElement, MemoModelDTO } from '@engine/browser';
import {
    computeLayout, computeDecompositionLayout, computeContainmentLayout,
    type LayoutResult,
} from '../layout';
import {
    buildCompositionTree, isPortUsage, definitionIndex, definitionLevelElements, buildOwnershipTest,
    definitionLevelComposition, declaredSubject, subtreeOf, dominantRoot, warnIfMixedKindFamilies,
    COMPOSITION_REL_TYPES, type CompositionTree,
} from './composition-tree';
import { toModelTypeSet } from '@engine/browser';
import { resolveLegend } from './legend';

export type GeneralViewMode = 'graph' | 'tree' | 'containment' | 'table';

export const GENERAL_VIEW_MODES: readonly GeneralViewMode[] = ['graph', 'tree', 'containment', 'table'];

/**
 * Initial mode for a view: honors a declared `layoutHint` presentation
 * hint ("tree" | "containment" | "graph"), defaults to graph.
 *
 * A hint asking for a tree is only honoured when there is a hierarchy to draw.
 * An L1 function allocation declares `layoutHint: "tree"` and holds
 * seven functions that compose nothing, so tree mode drew seven orphan boxes
 * with no line between them — a list pretending to be a decomposition. It opens
 * as a graph instead, and the mode toggle is still there for anyone who wants
 * the other view.
 */
export function resolveGeneralMode(
    properties?: Record<string, string>,
    hasHierarchy = true,
): GeneralViewMode {
    const hint = properties?.layoutHint;
    const declared = hint === 'tree' || hint === 'containment' || hint === 'table' || hint === 'graph' ? hint : 'graph';
    return declared !== 'graph' && !hasHierarchy ? 'graph' : declared;
}

/**
 * The view's own filter, with port usages taken out.
 *
 * A general view is a DEFINITION-structure diagram, and a port is a feature of
 * the block that declares it, not a peer of it. Ports arrive here because a
 * view's membership is the UNION of `selectionQuery.includeElementKinds` and
 * its `expose` members (see `resolveViewElementIds`) — so `expose <pkg>::*`
 * admits the whole package and the kind list, which can only add, never
 * narrows it back. The result was ports drawn as boxes among the assemblies
 * that own them: 378 of GEN-21's 418 elements, 79 of the IMS physical view's
 * 372.
 *
 * They are not dropped — `portCompartmentEntries` puts them in their owner's
 * compartment, which is where a BDD shows them.
 *
 * Interconnection views are unaffected: ports are the subject there, and that
 * template does not come through here.
 */
export function generalViewFilter(
    viewpointFilter?: (el: MemoElement) => boolean,
): (el: MemoElement) => boolean {
    return el => !isPortUsage(el) && (!viewpointFilter || viewpointFilter(el));
}

/** The elements a view presents, after its selection/viewpoint filter. */
export function visibleViewElements(
    model: MemoModelDTO,
    viewpointFilter?: (el: MemoElement) => boolean,
): MemoElement[] {
    return Object.values(model.elements).filter(generalViewFilter(viewpointFilter));
}

/**
 * Which of a view's declared relationship types may define parent and child.
 *
 * A view declares one list of relationship types and it serves two purposes:
 * which edges to DRAW, and which express containment. Passing that list
 * straight through as the hierarchy conflated them, so a view declaring
 * `("composes", "memoLink")` — as the IMS physical decomposition does — built
 * its tree from `memoLink` as well, and a generic link became a claim that one
 * block is part of another. Nothing in the model said so.
 *
 * Only composition makes a whole out of a part, so a view may NARROW the
 * composition types it uses and may not add a non-composition one. A view that
 * declares no composition type at all keeps the full set rather than
 * collapsing to a tree of nothing but roots: it has said what to draw, not
 * that it has no hierarchy.
 */
export function hierarchyTypesFor(
    declared: readonly string[] | undefined,
): ReadonlySet<string> | undefined {
    if (!declared?.length) return undefined;
    const composition = [...toModelTypeSet(declared)].filter(t => COMPOSITION_REL_TYPES.has(t));
    return composition.length ? new Set(composition) : undefined;
}

/** Composition hierarchy over the view's visible elements. */
/**
 * The subject's tree, with the definitions the view names one by one beside it. Nothing composes such a definition,
 * but the view asks for it, for what it specializes or for its ports. A definition stands before the one it specializes.
 */
function withSelectedDefinitions(subject: CompositionTree, full: CompositionTree, viewElement?: MemoElement): CompositionTree {
    const named = new Set((viewElement?.attributes['selectionQuery.includeElementIds'] ?? '').split(',').map(id => id.trim()));
    const beside = full.roots.filter(id => named.has(id) && !subject.elements.has(id) && full.elements.get(id)?.isDefinition);
    if (beside.length === 0) return subject;
    const roots = [...subject.roots];
    const elements = new Map(subject.elements), childrenMap = new Map(subject.childrenMap);
    const add = (id: string) => {
        if (roots.includes(id)) return;
        for (const special of beside) if (full.elements.get(special)!.specializes?.includes(id)) add(special);
        const own = subtreeOf(full, id);
        roots.push(id);
        for (const [key, el] of own.elements) elements.set(key, el);
        for (const [key, children] of own.childrenMap) childrenMap.set(key, children);
    };
    for (const id of beside) if (!full.elements.get(id)!.specializes?.some(general => beside.includes(general))) add(id);
    return { roots, childrenMap, elements };
}

/** Whether a diagram shows which package owns what. */
export const isPackageDiagram = (diagram?: { diagramType?: string } | null): boolean => diagram?.diagramType === 'pkg';

/** The packages a tree from `inPackages` holds. */
export const packageIds = (tree: CompositionTree): string[] =>
    [...tree.elements.values()].filter(el => el.construct === 'package').map(el => el.id);

/**
 * The tree with each root inside the package that declares it, and a package inside the nearest package around it that
 * is drawn. The model lists no packages, so a package here has only its name.
 */
function inPackages(tree: CompositionTree): CompositionTree {
    const packages = new Map<string, MemoElement>();
    const childrenMap = new Map(tree.childrenMap);
    const roots: string[] = [];
    const put = (parent: string | undefined, id: string) => {
        if (parent === undefined) roots.push(id);
        else childrenMap.set(parent, [...(childrenMap.get(parent) ?? []), id]);
    };
    for (const id of tree.roots) {
        const owner = tree.elements.get(id)!;
        const name = owner.package;
        if (name && !packages.has(name)) {
            packages.set(name, {
                id: name, name: name.split('::').pop()!, kind: 'Package', construct: 'package',
                layer: owner.layer, file: owner.file, attributes: {},
            });
        }
        put(name || undefined, id);
    }
    for (const id of packages.keys()) {
        const around = [...packages.keys()].filter(other => id.startsWith(`${other}::`)).sort((a, b) => b.length - a.length);
        put(around[0], id);
    }
    return { roots, childrenMap, elements: new Map([...packages, ...tree.elements]) };
}

/**
 * The tree with the systems of a group inside the group. A virtual system owns nothing, it names systems: when a
 * view draws a group beside the systems it names, each is drawn once, in the group, as the Systems tree lists it.
 */
function inGroups(tree: CompositionTree, model: MemoModelDTO): CompositionTree {
    const workspaces = new Map((model.workspaceMembership?.workspaces ?? []).map(workspace => [workspace.root, workspace]));
    if (![...workspaces.values()].some(workspace => workspace.scope === 'virtual')) return tree;
    const workspaceOf = (id: string) => workspaces.get(model.workspaceMembership!.definitionOf[id] ?? id);
    const groups = [...tree.elements.keys()].filter(id => workspaceOf(id)?.scope === 'virtual');
    if (groups.length === 0) return tree;
    const childrenMap = new Map(tree.childrenMap);
    const placed = new Set<string>();
    for (const group of groups) {
        const owner = tree.elements.get(group)!.owner;
        if (!owner || !tree.elements.has(owner)) continue;
        const root = workspaceOf(group)!.root;
        const beside = childrenMap.get(owner) ?? [];
        const named = beside.filter(id => id !== group && workspaceOf(id)?.parents?.includes(root));
        const at = beside.findIndex(id => named.includes(id));
        const others = beside.map((id, index) => index === at ? group : id).filter(id => !named.includes(id));
        childrenMap.set(owner, at < 0 ? [...others.filter(id => id !== group), group] : others);
        if (named.length > 0) childrenMap.set(group, [...(childrenMap.get(group) ?? []), ...named]);
        placed.add(group);
    }
    return { roots: tree.roots.filter(id => !placed.has(id)), childrenMap, elements: tree.elements };
}

export function buildGeneralViewTree(
    model: MemoModelDTO,
    viewpointFilter?: (el: MemoElement) => boolean,
    hierarchyRelationshipTypes?: readonly string[],
    /** The view element, whose `expose` names what the diagram is OF. */
    viewElement?: MemoElement,
    /**
     * Build the tree from usages (part instances) instead of collapsing to
     * definitions. A standard BDD graph shows TYPE facts — `HardwareAssembly`
     * composes `FPGA` — so definition-level is correct. But a tree/containment
     * decomposition shows the INSTANCE hierarchy — `rootA` contains `branchA1`
     * — and collapsing all usages of the same definition into one node destroys
     * that structure. Pass `true` when the view's `layoutHint` asks for tree or
     * containment.
     */
    usageLevel?: boolean,
    /** Put what the view shows inside the packages that declare it. */
    byPackage?: boolean,
): CompositionTree {
    const types = hierarchyTypesFor(hierarchyRelationshipTypes);
    const definitions = definitionIndex(model.elements);

    const visible = visibleViewElements(model, viewpointFilter);
    const elements = usageLevel
        ? visible
        : definitionLevelElements(visible, definitions);
    const compositions = usageLevel
        ? model.relationships.filter(r => (types ?? COMPOSITION_REL_TYPES).has(r.type))
        : definitionLevelComposition(model.relationships, model.elements, definitions, types);
    const composed = buildCompositionTree(
        elements,
        compositions,
        types,
        buildOwnershipTest(model.registries?.kinds),
    );
    const full = usageLevel ? inGroups(composed, model) : composed;
    warnIfMixedKindFamilies(full, model.registries?.kinds, viewElement?.name);

    if (byPackage) return inPackages(full);

    // A BDD is a BDD OF something: one root, and everything on it part of that
    // root. Whatever the subject does not reach was pulled in by a broad
    // selection query and is not on this diagram.
    // Nothing to root: the view's elements compose nothing. A function
    // allocation is a list of L1 functions, not a decomposition of one — the
    // L1 view holds seven actions and no composition at all — and
    // picking a "root" there would prune six of them away to leave an
    // arbitrary single box. `hasHierarchy` is the whole test: rooting is a
    // statement about a tree, and there is no tree here.
    if (full.childrenMap.size === 0) return full;

    const subject = declaredSubject(viewElement?.attributes, model.elements);
    const subjectNode = subject
        ? (subject.isDefinition ? subject : definitions.get(
            (subject.attributes.usageType ?? '').split('::').pop()?.trim() ?? '') ?? subject)
        : undefined;
    const rootId = subjectNode && full.elements.has(subjectNode.id)
        ? subjectNode.id
        : dominantRoot(full);
    return rootId ? withSelectedDefinitions(subtreeOf(full, rootId), full, viewElement) : full;
}

export interface GeneralViewOptions {
    mode: GeneralViewMode;
    viewpointFilter?: (el: MemoElement) => boolean;
    /** Relationship types declared by the view (graph mode) */
    relationshipTypes?: string[];
    /** Relationship types that define hierarchy in tree/containment mode. */
    hierarchyRelationshipTypes?: string[];
    expandedNodes: Set<string>;
    nodeDirections: Map<string, 'vertical' | 'horizontal'>;
    callbacks: {
        onToggleExpand: (id: string) => void;
        onToggleDirection: (id: string) => void;
    };
    /** The view element, whose `expose` names the diagram's subject. */
    viewElement?: MemoElement;
    /** Put what the view shows inside the packages that declare it. */
    byPackage?: boolean;
    /** Sticky tree positions across re-layouts (canvas-owned) */
    positionCache?: Map<string, { x: number; y: number }>;
    layoutProviderId?: string;
}

/** One standard layout entry point for the General view kind. */
export async function computeGeneralViewLayout(
    model: MemoModelDTO,
    options: GeneralViewOptions,
): Promise<LayoutResult> {
    // A table is rows in HTML, not a canvas layout; nothing here positions it.
    if (options.mode === 'table') return { nodes: [], edges: [] } as unknown as LayoutResult;
    if (options.mode === 'graph') {
        return computeLayout(model, {
            viewpointFilter: generalViewFilter(options.viewpointFilter),
            relationshipTypes: options.relationshipTypes,
            compartments: true,
            layoutProviderId: options.layoutProviderId,
        });
    }

    const tree = buildGeneralViewTree(
        model, options.viewpointFilter, options.hierarchyRelationshipTypes, options.viewElement, true, options.byPackage);
    const legend = resolveLegend(options.viewElement, model);
    if (options.mode === 'tree') {
        return computeDecompositionLayout(model, {
            expandedNodes: options.expandedNodes,
            nodeDirections: options.nodeDirections,
            callbacks: options.callbacks,
            tree,
            positionCache: options.positionCache,
            legend,
        });
    }
    return computeContainmentLayout(model, {
        expandedNodes: options.expandedNodes,
        callbacks: { onToggleExpand: options.callbacks.onToggleExpand },
        tree,
        legend,
    });
}
