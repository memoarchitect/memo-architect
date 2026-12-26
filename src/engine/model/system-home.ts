// ─── System home ─────────────────────────────────────────────────────────────
//
// The ONE system an element or a view is listed under. MEMO Tools' workspace membership answers "what does this system need?" and is
// many-valued: a shared element is in every system that uses it. A tree needs a
// single place for each thing, and this module finds it
// (plans/memo-one-home-per-system.md). The first that answers wins:
//
//   shared       the project named the package as one its systems share (`sharedPackages`), or that one publicly
//                imports it: the system of systems'. A catalog stays there however few of the systems use it yet.
//   layer        the project said this layer spans its systems (`systemLayers: { operational: sos }`): the system of
//                systems'.
//   ownership   owned inside a constituent system's definition, or inside a part
//               typed by one: that system's. The part itself belongs to its owner.
//   declared    the project named the package that holds a system's content
//               (`systemPackages` in its settings): what that package holds, or
//               publicly imports to any depth, is at home there. Two systems
//               claiming one package make it the system of systems', and what
//               is the system of systems' this way decides last, after every
//               link: one tree of functions holds each system's own.
//   allocation  allocated to one constituent, itself or the nearest thing that
//               composes it: that one. To two or more: the system of systems.
//   membership  held by one constituent: that one, even when the system of
//               systems holds it too. By two or more: the system of systems.
//
// A layer the project says is each system's (`systemLayers: { assurance: system }`) is never the system of systems'.
// What several systems hold of it goes with the rest of its package when that is all one system's, else has no home.
//
// What none places has no home. That is a finding about the model, reported as
// one and never guessed at.
//
// A virtual system is never a home: it names systems and owns nothing. An
// external system is one only for what it alone holds, or what is declared its.
//
// A home arranges what Architect lists and nothing else. No rule, workspace or
// document reads it, so it is Architect's and not MEMO Tools', and a setting may take part in it.
// ─────────────────────────────────────────────────────────────────────────────

import type {
    computeWorkspaceMembership, DiagramDTO, KindRegistry, MemoElement, MemoModel, MemoModelDTO as ToolsModelDTO,
} from '@memoarchitect/tools';
import type { WorkspaceMembershipDTO as ToolsMembershipDTO } from '@memoarchitect/tools/browser';

type WorkspaceMembership = ReturnType<typeof computeWorkspaceMembership>;
type Workspace = WorkspaceMembership['workspaces'][number];

/** The workspaces MEMO Tools found, with the homes Architect's server adds. */
export interface WorkspaceMembershipDTO extends ToolsMembershipDTO {
    /** Element id to the root of the one system it is listed under; absent without a home. */
    home?: Record<string, string>;
    /** Declared package to the root it is at home in, for `homeOfView`. */
    packageHome?: Record<string, string>;
    /** The packages the project says its systems share: at home in the system of systems, whatever uses them. */
    sharedPackages?: string[];
}

/** The model as Architect's server sends it. */
export interface MemoModelDTO extends ToolsModelDTO {
    workspaceMembership?: WorkspaceMembershipDTO;
}

/** A package and the packages it publicly imports, by qualified name. */
export interface HomePackage {
    qualifiedName: string;
    publicImports?: Iterable<string>;
}

export interface SystemHomes {
    /** Element id to the root of its home. An element with no home is absent. */
    elements: ReadonlyMap<string, string>;
    /** Declared package to the root it is at home in. */
    packages: ReadonlyMap<string, string>;
    /** The packages the systems share, the publicly imported ones included. */
    shared: ReadonlySet<string>;
    /** Settings entries that name nothing in the model. */
    warnings: readonly string[];
}

/** The systems that are part of a system of systems; every system when the model has none. */
function constituentsOf(workspaces: readonly Pick<Workspace, 'root' | 'scope' | 'parents'>[]): Set<string> {
    const sos = new Set(workspaces.filter(workspace => workspace.scope === 'sos').map(workspace => workspace.root));
    const systems = workspaces.filter(workspace => workspace.scope === 'system');
    const held = systems.filter(workspace => (workspace.parents ?? []).some(parent => sos.has(parent)));
    return new Set((held.length > 0 ? held : systems).map(workspace => workspace.root));
}

/** The system of systems that holds all of these systems, else the only one there is. */
function commonSos(workspaces: readonly Pick<Workspace, 'root' | 'scope' | 'parents'>[], systems: readonly string[]): string | undefined {
    const sos = workspaces.filter(workspace => workspace.scope === 'sos').map(workspace => workspace.root).sort();
    const parentsOf = new Map(workspaces.map(workspace => [workspace.root, workspace.parents ?? []]));
    return sos.find(root => systems.every(system => system === root || parentsOf.get(system)?.includes(root)))
        ?? (sos.length === 1 ? sos[0] : undefined);
}

/** The project settings a home reads, from `memo.package.yaml`. */
export interface SystemHomeSettings {
    /** Each system's packages, by its definition's qualified name. What they publicly import counts as theirs. */
    systemPackages?: Record<string, string[]>;
    /** A layer, or a whole domain of the ontology: `sos` when it spans the systems, `system` when it is always one system's. */
    systemLayers?: Record<string, string>;
    /** Packages the systems share, such as a catalog and its views. What they publicly import counts too. */
    sharedPackages?: string[];
}

/** Those settings as written. A layer's value that is no word is kept as text, so the build can say it is wrong. */
export function systemHomeSettings(raw: unknown): SystemHomeSettings {
    const entries = (value: unknown) =>
        (value && typeof value === 'object' && !Array.isArray(value) ? Object.entries(value as Record<string, unknown>) : undefined);
    const settings = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
    const packages = entries(settings.systemPackages);
    const layers = entries(settings.systemLayers);
    const names = (value: unknown) => (Array.isArray(value) ? value : [value]).filter((name): name is string => typeof name === 'string' && name !== '');
    const shared = names(settings.sharedPackages);
    return {
        ...(shared.length > 0 ? { sharedPackages: shared } : {}),
        ...(packages ? { systemPackages: Object.fromEntries(packages.map(([system, value]) =>
            [system, names(value)])) } : {}),
        ...(layers ? { systemLayers: Object.fromEntries(layers.map(([layer, value]) => [layer, String(value)])) } : {}),
    };
}

/** The homes as the client reads them, beside the membership. */
export const homesToDTO = (homes: SystemHomes): Pick<WorkspaceMembershipDTO, 'home' | 'packageHome' | 'sharedPackages'> =>
    ({ home: Object.fromEntries(homes.elements), packageHome: Object.fromEntries(homes.packages), sharedPackages: [...homes.shared] });

export function computeSystemHomes(
    model: MemoModel,
    membership: WorkspaceMembership,
    declared: {
        packages?: readonly HomePackage[]; kinds?: KindRegistry;
    } & SystemHomeSettings = {},
): SystemHomes {
    const { workspaces } = membership;
    const constituents = constituentsOf(workspaces);
    const roots = new Map(workspaces.map(workspace => [workspace.root, workspace]));
    const warnings: string[] = [];

    // ── Declared packages ──
    const imports = new Map<string, string[]>();
    for (const entry of declared.packages ?? []) {
        imports.set(entry.qualifiedName, [...(imports.get(entry.qualifiedName) ?? []), ...(entry.publicImports ?? [])]);
    }
    /** A package of the project and every one it publicly imports, to any depth. */
    const reach = (name: string): Set<string> => {
        const seen = new Set<string>();
        const queue = [name];
        for (let at = queue.pop(); at !== undefined; at = queue.pop()) {
            // A library package is not the project's, so it is nobody's home.
            if (seen.has(at) || !imports.has(at)) continue;
            seen.add(at);
            queue.push(...imports.get(at)!);
        }
        return seen;
    };
    const claims = new Map<string, Set<string>>();
    for (const [system, names] of Object.entries(declared.systemPackages ?? {})) {
        const workspace = roots.get(system);
        if (!workspace || workspace.scope === 'virtual') {
            warnings.push(workspace
                ? `systemPackages: \`${system}\` is a virtual system, which groups systems and holds no content of its own.`
                : `systemPackages: \`${system}\` is not a System or SystemOfSystems definition of this model.`);
            continue;
        }
        for (const name of names) {
            if (!imports.has(name)) {
                warnings.push(`systemPackages: \`${system}\` names the package \`${name}\`, which this model does not declare.`);
                continue;
            }
            for (const at of reach(name)) claims.set(at, (claims.get(at) ?? new Set()).add(system));
        }
    }
    const packages = new Map<string, string>();
    for (const [name, by] of claims) {
        const systems = [...by];
        const home = systems.length === 1 ? systems[0] : commonSos(workspaces, systems);
        if (home) packages.set(name, home);
    }

    // ── Shared packages ──
    const everySos = commonSos(workspaces, [...constituents]);
    const shared = new Set<string>();
    for (const name of declared.sharedPackages ?? []) {
        if (!imports.has(name)) warnings.push(`sharedPackages: this model does not declare the package \`${name}\`.`);
        else if (everySos) for (const at of reach(name)) { shared.add(at); packages.set(at, everySos); }
    }

    // ── Layers ──
    // A layer (`requirements`) or a whole domain of the ontology (`assurance`); the layer says it when both do.
    const layers = new Map<string, 'sos' | 'system'>();
    for (const [name, value] of Object.entries(declared.systemLayers ?? {})) {
        if (value === 'sos' || value === 'system') layers.set(name, value);
        else warnings.push(`systemLayers: \`${name}\` is \`${value}\`; it can be \`sos\` or \`system\`.`);
    }
    const known = new Set([...model.elements.values()].flatMap(element => layersOf(element, declared.kinds)));
    for (const name of layers.keys()) if (!known.has(name)) warnings.push(`systemLayers: nothing in this model is in a layer \`${name}\`.`);
    const layerRule = (element: MemoElement) => layersOf(element, declared.kinds).map(name => layers.get(name)).find(Boolean);

    // ── Elements ──
    const rootOf = (id: string): string | undefined => {
        if (roots.has(id)) return id;
        const definition = membership.definitionOf.get(id);
        return definition && roots.has(definition) ? definition : undefined;
    };
    const ownerHome = (id: string): string | undefined => {
        const element = model.elements.get(id);
        // A constituent's definition, or a usage of it nothing owns, is that system; a slot is its owner's.
        const own = rootOf(id);
        if (own && constituents.has(own) && !element?.owner) return own;
        const seen = new Set([id]);
        for (let at = element?.owner; at && !seen.has(at); at = model.elements.get(at)?.owner) {
            seen.add(at);
            const root = rootOf(at);
            if (!root) continue;
            if (constituents.has(root)) return root;
            if (own && roots.get(root)!.scope === 'sos') return root;
        }
        return undefined;
    };
    const heldBy = (id: string) => (membership.systems.get(id) ?? []).filter(system => constituents.has(system));
    /** The package's home when one system claims it; the system of systems' packages decide last. */
    const claimed = (element: MemoElement) => packageHome(element.package ?? '', name => {
        const home = packages.get(name);
        return home && roots.get(home)?.scope !== 'sos' ? home : undefined;
    });

    // The constituents a thing is allocated to: its own allocation, else that of the nearest thing composing it.
    const composers = new Map<string, string[]>();
    const targets = new Map<string, string[]>();
    for (const edge of model.relationships ?? []) {
        if (edge.type === 'composes') composers.set(edge.targetId, [...(composers.get(edge.targetId) ?? []), edge.sourceId]);
        if (edge.type === 'allocatedTo') targets.set(edge.sourceId, [...(targets.get(edge.sourceId) ?? []), edge.targetId]);
    }
    const systemOf = (id: string): string[] => {
        const root = rootOf(id);
        if (root) return constituents.has(root) ? [root] : [];
        const element = model.elements.get(id);
        const home = element && (ownerHome(id) ?? claimed(element));
        return home ? [home].filter(system => constituents.has(system)) : heldBy(id);
    };
    const allocatedTo = (id: string): string[] => {
        const seen = new Set<string>();
        for (let level = [id]; level.length > 0;) {
            const systems = new Set(level.flatMap(at => (targets.get(at) ?? []).flatMap(systemOf)));
            if (systems.size > 0) return [...systems];
            level.forEach(at => seen.add(at));
            const owners = (at: string) => [...(composers.get(at) ?? []), model.elements.get(at)?.owner];
            level = [...new Set(level.flatMap(owners))].filter((at): at is string => Boolean(at) && !seen.has(at!));
        }
        return [];
    };

    const elements = new Map<string, string>();
    /** What is its system's alone, held by several: placed with its package once the rest is. */
    const undecided: MemoElement[] = [];
    for (const element of model.elements.values()) {
        if (everySos && isShared(element.package, shared)) { elements.set(element.id, everySos); continue; }
        const rule = layerRule(element);
        if (rule === 'sos' && everySos) { elements.set(element.id, everySos); continue; }
        const single = (home: string | undefined) => (rule === 'system' && home && !constituents.has(home) ? undefined : home);
        const several = (systems: readonly string[]) => (systems.length === 1 ? systems[0] : systems.length > 1 ? commonSos(workspaces, systems) : undefined);
        const placed = single(ownerHome(element.id)) ?? single(claimed(element))
            ?? single(several(allocatedTo(element.id))) ?? single(several(heldBy(element.id)));
        if (placed) { elements.set(element.id, placed); continue; }
        if (rule === 'system') { undecided.push(element); continue; }
        const systems = membership.systems.get(element.id) ?? [];
        const home = packageHome(element.package ?? '', name => packages.get(name))
            ?? membership.sos.get(element.id)?.[0] ?? (systems.length === 1 ? systems[0] : undefined);
        if (home) elements.set(element.id, home);
    }
    if (undecided.length > 0) {
        const ofPackage = new Map<string, Set<string>>();
        for (const element of model.elements.values()) {
            const home = elements.get(element.id);
            if (home && element.package && layerRule(element) === 'system') {
                ofPackage.set(element.package, (ofPackage.get(element.package) ?? new Set()).add(home));
            }
        }
        for (const element of undecided) {
            const homes = ofPackage.get(element.package ?? '');
            if (homes?.size === 1) elements.set(element.id, [...homes][0]);
        }
    }
    return { elements, packages, shared, warnings };
}

/** The layers an element is in, nearest first: the one its kind was declared in, then that layer's domain. */
function layersOf(element: MemoElement, kinds: KindRegistry | undefined): string[] {
    const namespace = kinds?.getKind(element.kind)?.namespace ?? [];
    return [...new Set([element.layer, ...namespace.slice(0, 2).reverse()])].filter((name): name is string => Boolean(name));
}

/** Whether a package, or one around it, is one the systems share. */
export const isShared = (name: string | undefined, shared: ReadonlySet<string>): boolean =>
    packageHome(name ?? '', at => (shared.has(at) ? at : undefined)) !== undefined;

/** The home declared for a package, or for the nearest package around it. */
function packageHome(name: string, homeOf: (name: string) => string | undefined): string | undefined {
    for (let at = name; at; at = at.includes('::') ? at.slice(0, at.lastIndexOf('::')) : '') {
        const home = homeOf(at);
        if (home) return home;
    }
    return undefined;
}

/**
 * The home of a view: the system a matrix says it traces, the system of systems for a view in a shared package, the one that claims its package, else that of what it
 * shows. A view of one
 * constituent is that system's, whatever of the system of systems it shows beside it; a view of two
 * or more is the system of systems'. Read from the DTO, so a view just made has a home at once.
 */
export function homeOfView(
    view: Pick<DiagramDTO, 'package' | 'elementIds' | 'matrix'> & { properties?: DiagramDTO['properties'] }, membership: WorkspaceMembershipDTO | undefined,
): string | undefined {
    if (!membership?.home) return undefined;
    const traced = view.matrix?.system;
    if (traced && membership.workspaces.some(workspace => workspace.root === traced && workspace.scope !== 'virtual')) return traced;
    const declared = packageHome(view.package ?? '', name => membership.packageHome?.[name]);
    const workspaces = membership.workspaces.map(workspace => ({ ...workspace, parents: workspace.parents ?? [] }));
    const constituents = constituentsOf(workspaces);
    if (declared && (constituents.has(declared) || isShared(view.package, new Set(membership.sharedPackages)))) return declared;
    const shown = new Set((view.elementIds ?? []).map(id => membership.home![id]).filter((home): home is string => Boolean(home)));
    const systems = [...shown].filter(home => constituents.has(home));
    if (systems.length === 1) return systems[0];
    if (systems.length > 1) return commonSos(workspaces, systems);
    if (declared) return declared;
    // An emptied manual view keeps its system scope via its persisted semantic subject (`properties.subjectElement`).
    const subject = view.properties?.subjectElement;
    if (subject) {
        const subjectHome = workspaces.some(workspace => workspace.root === subject && workspace.scope !== 'virtual')
            ? subject
            : membership.home[subject];
        if (subjectHome) return subjectHome;
    }
    const sos = [...shown].filter(home => workspaces.some(workspace => workspace.root === home && workspace.scope === 'sos')).sort();
    return sos[0] ?? (shown.size === 1 ? [...shown][0] : undefined);
}
