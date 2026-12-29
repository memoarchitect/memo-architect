// ─── Systems-Centered Hierarchical Exploration Engine ────────────────────────
//
// Strictly follows MEMO's ontology layers (CR-ONT-078), single canonical home
// (`workspaceMembership.home` + `homeOfView`), and same-layer containment:
//   - Level 1 (SoS): Systems · Operational · Diagrams (by viewpoint) · Traces
//   - Level 2 (System): Architecture (Logical | Functional | Hardware | Software
//     [Modules vs Runtime] | Realization) · Operational · Diagrams · Traces ·
//     Assurance · DHF & Releases
//   - Level 3+ (Subsystem / Component / HW / SW / Realization):
//     Same-layer Children · Traces (Functions, Interfaces, Req/Risk/V&V) · Diagrams
//
// Never mixes abstraction layers in one list, never lists a node or its own
// usage as a child of itself, and uses WeakMap caches for O(1) repeated lookups
// on large (6,000+ element) models.
// ─────────────────────────────────────────────────────────────────────────────

import {
    functionalFlowsInScope,
    homeOfView,
    indexKinds,
    kindConformsTo,
    operationalChildren,
    type DiagramDTO,
    type MemoElement,
    type MemoModelDTO,
    type MemoRelationship,
    type ValidationResult,
} from '@engine/browser';
import { DiagramKind } from '@engine/browser';
import { actionMembers } from './operational-presentation';
import { allocationIndex } from './functional-allocation';
import { ontologyLabel } from './ontology-labels';
import { securityItems } from '@engine/browser';
import { actionDrillSource, childrenOf, definitionSubtree, drillTarget } from './system-navigator';
import { workspaceOptions, workspaceTree, type WorkspaceNode } from './workspace-scope';
import type { DhfDoc } from '../store/model-store';

export type ExploreTier =
    | 'sos'
    | 'system'
    | 'subsystem'
    | 'component'
    | 'hardware'
    | 'software'
    | 'deployment'
    | 'function'
    | 'operational'
    | 'other';

export type OntologyBucket =
    | 'sos'
    | 'system'
    | 'logical'
    | 'functional'
    | 'hardware'
    | 'software-module'
    | 'software-runtime'
    | 'ui'
    | 'realization'
    | 'operational'
    | 'other';

export type ExploreSubDomain = 'hardware' | 'software' | 'deployment';

export interface ExploreCardItem {
    id: string;
    name: string;
    shortId?: string;
    kind: string;
    kindLabel: string;
    tier: ExploreTier;
    bucket: OntologyBucket;
    subtitle?: string;
    doc?: string;
    childCount: number;
    hasChildren: boolean;
    targetId: string;
    external?: boolean;
    badge?: string;
    badgeTone?: 'teal' | 'amber' | 'blue' | 'slate';
    /** Primary category label (e.g. from root VirtualSystem). */
    categoryLabel?: string;
    /** Transitive sub-category labels (e.g. nested VirtualSystem memberships). */
    categories?: string[];
}

export interface ExploreCrossLink {
    label: string;
    targetId: string;
    relation: string;
}

export interface ExploreNodeInfo {
    id: string;
    definitionId: string | undefined;
    element: MemoElement;
    name: string;
    shortId?: string;
    eyebrow: string;
    summary: string;
    tier: ExploreTier;
    bucket: OntologyBucket;
    /** Exact exploration tier: 'sos' (Level 1), 'system' (Level 2), or 'node' (Level 3+). */
    level: 'sos' | 'system' | 'node';
    crossLinks: ExploreCrossLink[];
    workspaceRoot?: string;
}

export interface ExploreBreadcrumbItem {
    id: string;
    name: string;
    tier: ExploreTier;
}

export interface ExploreFunctionTreeNode {
    id: string;
    name: string;
    shortId?: string;
    kindLabel: string;
    allocatedTo?: string;
    children: ExploreFunctionTreeNode[];
}

export interface ExploreInterfaceItem {
    id: string;
    name: string;
    direction?: string;
    portType?: string;
    peerId?: string;
    peerName?: string;
    flowItem?: string;
    relationType: string;
    requirementIds: string[];
}

export interface ExploreViewItem {
    id: string;
    name: string;
    viewpointId: string;
    viewpointLabel: string;
    diagramType: string;
    kindLabel: 'Diagram' | 'Sequence' | 'Table' | 'Document' | 'Matrix';
    elementCount: number;
}

export interface ExploreViewpointGroup {
    viewpointId: string;
    viewpointLabel: string;
    views: ExploreViewItem[];
}

export interface ExploreTraceRow {
    id: string;
    needOrHazard?: { id: string; label: string; kind: string };
    requirement?: { id: string; label: string; kind: string };
    verification?: { id: string; label: string; kind: string; status?: string };
}

export interface ExploreAssuranceSummary {
    traceRows: ExploreTraceRow[];
    userNeeds: MemoElement[];
    systemRequirements: MemoElement[];
    softwareRequirements: MemoElement[];
    hardwareRequirements: MemoElement[];
    riskItems: MemoElement[];
    hazards: MemoElement[];
    riskControls: MemoElement[];
    requirements: MemoElement[];
    verifications: MemoElement[];
    soupItems: MemoElement[];
    documents: DhfDoc[];
    violationCount: number;
    errorCount: number;
    warningCount: number;
}

export interface ExploreSystemArchitecture {
    logical: ExploreCardItem[];
    functions: ExploreFunctionTreeNode[];
    functionCount: number;
    hardware: ExploreCardItem[];
    softwareModules: ExploreCardItem[];
    softwareRuntime: ExploreCardItem[];
    uiElements: ExploreCardItem[];
    realization: ExploreCardItem[];
}

export interface ExploreOperationalStep {
    id: string;
    index: number;
    code: string;
    name: string;
    doc?: string;
    kind: string;
    scenarioCount: number;
}

export interface ExploreOperationalScenario {
    id: string;
    name: string;
    shortId?: string;
    doc?: string;
    tone: 'routine' | 'exception';
    steps: { id: string; index: number; name: string }[];
}

export interface ExploreOperationalData {
    workflows: MemoElement[];
    useCases: MemoElement[];
    activities: ExploreOperationalStep[];
    scenariosByActivity: Record<string, ExploreOperationalScenario[]>;
    allScenarios: ExploreOperationalScenario[];
}

export interface ExploreHierarchyTreeNode {
    id: string;
    name: string;
    kindLabel: string;
    tier: ExploreTier;
    children: ExploreHierarchyTreeNode[];
}

// ─── WeakMap Caches (O(1) per element on 6,000+ element models) ──────────────

const kindIndexCache = new WeakMap<object, ReturnType<typeof indexKinds>>();
const bucketCache = new WeakMap<MemoModelDTO, Map<string, OntologyBucket>>();

function cachedKindIndex(model: MemoModelDTO): ReturnType<typeof indexKinds> {
    const kinds = model.registries?.kinds;
    if (!kinds || kinds.length === 0) return new Map();
    let cached = kindIndexCache.get(kinds);
    if (!cached) {
        cached = indexKinds(kinds);
        kindIndexCache.set(kinds, cached);
    }
    return cached;
}

function conformsAny(kind: string, targets: readonly string[], model: MemoModelDTO): boolean {
    const registry = cachedKindIndex(model);
    const lower = kind.toLowerCase();
    for (const target of targets) {
        if (lower === target.toLowerCase()) return true;
        if (registry.size > 0 && kindConformsTo(kind, target, registry)) return true;
    }
    return false;
}

function isNonArchRecordKind(kind: string): boolean {
    const kl = kind.toLowerCase();
    return (
        kl.includes('binding')
        || kl.includes('methodology')
        || kl.includes('risk')
        || kl.includes('hazard')
        || kl.includes('harm')
        || kl.includes('soup')
        || kl.includes('test')
        || kl.includes('verification')
        || kl.includes('validation')
        || kl.includes('requirement')
        || kl.includes('document')
        || kl.includes('release')
        || kl.includes('anomaly')
        || kl.includes('review')
        || kl.includes('virtualsystem')
    );
}

/** Strict ontology bucket for an element (never conflates Logical, Hardware, Software Modules, Software Runtime, and Realization). */
export function classifyBucket(model: MemoModelDTO, element: MemoElement): OntologyBucket {
    let map = bucketCache.get(model);
    if (!map) {
        map = new Map();
        bucketCache.set(model, map);
    }
    const hit = map.get(element.id);
    if (hit !== undefined) return hit;

    const result = computeBucket(model, element);
    map.set(element.id, result);
    return result;
}

function computeBucket(model: MemoModelDTO, element: MemoElement): OntologyBucket {
    const ws = model.workspaceMembership?.workspaces.find(w => w.root === element.id);
    if (ws?.scope === 'sos') return 'sos';
    if (ws?.scope === 'system') return 'system';
    if (ws?.scope === 'virtual') return 'other';

    const defId = drillTarget(model, element.id);
    const defWs = defId ? model.workspaceMembership?.workspaces.find(w => w.root === defId) : undefined;
    if (defWs?.scope === 'sos') return 'sos';
    if (defWs?.scope === 'system') return 'system';
    if (defWs?.scope === 'virtual') return 'other';

    const kind = element.kind;
    const lower = kind.toLowerCase();

    if (isNonArchRecordKind(kind)) return 'other';
    if (element.construct === 'port' || lower.includes('port')) return 'other';

    if (conformsAny(kind, ['SystemOfSystems'], model)) return 'sos';
    if (conformsAny(kind, ['System'], model) && !lower.includes('subsystem') && !lower.includes('software')) return 'system';

    // Operational
    if (conformsAny(kind, ['Workflow', 'ClinicalWorkflow', 'OperationalWorkflow', 'UseCase', 'Scenario', 'ScenarioStep', 'UserActivity', 'IntendedUse'], model)) {
        return 'operational';
    }

    // Functional
    if (
        conformsAny(kind, ['MemoFunction', 'SystemFunction', 'ComponentFunction', 'FunctionalFlow', 'Function'], model)
        || element.construct === 'action'
    ) {
        return 'functional';
    }

    // Realization / Deployment (check BEFORE PhysicalElement because ProcessingNode & MemoryDevice specialize PhysicalElement)
    if (
        conformsAny(kind, ['ProcessingNode', 'MemoryDevice', 'RuntimeEnvironment', 'OperatingSystem', 'OperatingSystemKernel', 'RTOSPartition', 'Hypervisor', 'Container', 'ContainerRuntime', 'SoftwareDeploymentUnit', 'ContainerImage'], model)
        || lower.includes('processingnode') || lower.includes('deployment') || lower.includes('executiontarget')
    ) {
        return 'realization';
    }

    // UI
    if (conformsAny(kind, ['UIElement', 'UIScreen', 'Screen'], model) || lower.includes('screen') || lower.includes('uielement')) {
        return 'ui';
    }

    // Software Runtime (C&C: processes, threads, firmware, ROS nodes, cloud services)
    if (
        conformsAny(kind, ['SoftwareComponent', 'SoftwareProcess', 'SoftwareThread', 'FirmwareComponent', 'CloudService', 'CloudDataStore', 'ROSNode'], model)
        || lower.includes('rosnode') || lower.includes('firmware') || lower.includes('process') || lower.includes('thread')
    ) {
        return 'software-runtime';
    }

    // Software Module / Code structure
    if (
        conformsAny(kind, ['SoftwareSystem', 'SoftwareModule', 'SoftwareSubprogram', 'SoftwareElement', 'SoftwareItem', 'SoftwareUnit'], model)
        || lower.includes('software')
    ) {
        return 'software-module';
    }

    // Software Runtime / ROS / Messaging (check before Hardware so e.g. sensor_msgs/Image is not misclassified as a hardware sensor)
    if (
        lower.includes('ros') || lower.includes('_msgs') || lower.includes('topic') || lower.includes('message')
    ) {
        return 'software-runtime';
    }

    // Hardware / Physical
    if (
        conformsAny(kind, ['PhysicalElement', 'PhysicalAssembly', 'PhysicalSubassembly', 'HardwareAssembly', 'PhysicalComponent', 'HardwareComponent', 'ElectronicComponent', 'MechanicalPart', 'Actuator', 'Sensor', 'OperatorInterfaceElement', 'PowerSupply', 'Battery', 'Cable', 'NetworkMedium'], model)
        || lower.includes('hardware') || lower.includes('physical') || lower.includes('board') || lower.includes('circuit')
        || lower.includes('actuator') || lower.includes('sensor') || lower.includes('mechanical')
    ) {
        return 'hardware';
    }

    // Logical Structure
    if (conformsAny(kind, ['Subsystem', 'LogicalComponent'], model) || lower.includes('subsystem') || lower.includes('logical')) {
        return 'logical';
    }

    return 'other';
}

export function classifyTier(model: MemoModelDTO, element: MemoElement): ExploreTier {
    const bucket = classifyBucket(model, element);
    switch (bucket) {
        case 'sos': return 'sos';
        case 'system': return 'system';
        case 'logical': return element.kind.toLowerCase().includes('subsystem') ? 'subsystem' : 'component';
        case 'hardware': return 'hardware';
        case 'software-module':
        case 'software-runtime':
        case 'ui':
            return 'software';
        case 'realization': return 'deployment';
        case 'functional': return 'function';
        case 'operational': return 'operational';
        default: return 'other';
    }
}

function kindDisplayLabel(model: MemoModelDTO, kind: string): string {
    if (model.registries) {
        const label = ontologyLabel(model.registries, kind);
        if (label) return label;
    }
    return kind;
}

function displayNameOf(element: MemoElement): string {
    const label = element.attributes?.label?.trim();
    return label || element.name;
}

function richDescriptionOf(model: MemoModelDTO, element: MemoElement, definitionId?: string): string | undefined {
    const def = definitionId && definitionId !== element.id ? model.elements[definitionId] : undefined;
    const candidates = [
        element.doc,
        element.attributes?.systemBoundaryDescription,
        element.attributes?.description,
        element.attributes?.purpose,
        element.attributes?.mechanicalFunction,
        element.attributes?.actuationKind,
        element.attributes?.diversityBasis ? `Diversity: ${element.attributes.diversityBasis}` : undefined,
        def?.doc,
        def?.attributes?.systemBoundaryDescription,
        def?.attributes?.description,
    ];
    return candidates.find(v => typeof v === 'string' && v.trim().length > 0);
}

function firstSentence(doc: string | undefined, fallback: string, limit = 180): string {
    if (!doc?.trim()) return fallback;
    const clean = doc
        .replace(/^#+\s*/gm, '')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .trim();
    const firstLine = clean.split(/\r?\n\r?\n/)[0]?.replace(/\s+/g, ' ').trim() ?? '';
    if (firstLine.length <= limit) return firstLine;
    const cut = firstLine.slice(0, limit - 3);
    const lastSpace = cut.lastIndexOf(' ');
    return `${lastSpace > 80 ? cut.slice(0, lastSpace) : cut}…`;
}

function isSelfOrSelfUsage(model: MemoModelDTO, candidateId: string, nodeId: string, defId: string): boolean {
    if (candidateId === nodeId || candidateId === defId) return true;
    const defOf = model.workspaceMembership?.definitionOf ?? {};
    const candDef = defOf[candidateId];
    return candDef === defId || candDef === nodeId;
}

/** Whether two buckets belong to the same structural family for same-layer nesting. */
function sameLayerFamily(parent: OntologyBucket, child: OntologyBucket): boolean {
    if (parent === child) return true;
    if ((parent === 'sos' || parent === 'system') && (
        child === 'logical' || child === 'hardware' || child === 'software-module' || child === 'software-runtime'
    )) return true;
    if (parent === 'sos' && child === 'system') return true;
    if (parent === 'logical' && (child === 'hardware' || child === 'software-module' || child === 'software-runtime')) return true;
    return false;
}

// ─── Roots & Tree ────────────────────────────────────────────────────────────

function workspaceTreeRoots(model: MemoModelDTO): WorkspaceNode[] {
    return workspaceTree(
        workspaceOptions(model.workspaceMembership),
        root => model.elements[root]?.attributes?.origin,
    ).filter(node => node.scope !== 'virtual');
}

/** Top-level entry nodes: SoS root(s) if present, else constituent System(s), else top-level part definitions. */
export function exploreRoots(model: MemoModelDTO): ExploreCardItem[] {
    const wsRoots = workspaceTreeRoots(model);
    if (wsRoots.length > 0) {
        const sos = wsRoots.filter(n => n.scope === 'sos');
        const picked = sos.length > 0 ? sos : wsRoots;
        return picked
            .map(node => model.elements[node.root])
            .filter((el): el is MemoElement => !!el)
            .map(el => toCardItem(model, el));
    }

    const all = Object.values(model.elements);
    const partDefs = all
        .filter(el => el.construct === 'part' && el.isDefinition && !el.owner && !isNonArchRecordKind(el.kind))
        .sort((a, b) => displayNameOf(a).localeCompare(displayNameOf(b)));
    return partDefs.slice(0, 12).map(el => toCardItem(model, el));
}

export interface ExploreSystemGroup {
    key: string;
    label: string;
    isExternal: boolean;
    systems: ExploreCardItem[];
}

/** Share the same shelf labels and ordering between Explorer and Books. */
export function systemShelves(groups: readonly { key: string; label: string; systems: ExploreCardItem[] }[], tone: 'internal' | 'external') {
    const singles = groups.filter(g => g.systems.length === 1);
    if (singles.length < 2) return groups.map(g => ({ ...g, packed: false }));
    return [
        { key: 'packed', label: tone === 'internal' ? 'Core systems' : 'External systems',
            systems: singles.flatMap(g => g.systems), packed: true },
        ...groups.filter(g => g.systems.length > 1).map(g => ({ ...g, packed: false })),
    ];
}

/**
 * Group all systems under an SoS cleanly:
 *   1. Internal systems segregated by system type (VirtualSystem group, specialized
 *      System kind, or `systemType` attribute).
 *   2. External systems (`origin === 'external'` or `componentRole === 'externalSystem'`)
 *      segregated into their own dedicated section.
 */
export function exploreGroupedSystems(model: MemoModelDTO, sosId: string): {
    internalGroups: ExploreSystemGroup[];
    externalGroups: ExploreSystemGroup[];
    externalSystems: ExploreCardItem[];
    internalCount: number;
    externalCount: number;
    totalCount: number;
} {
    const defId = drillTarget(model, sosId) ?? sosId;
    const workspaces = model.workspaceMembership?.workspaces ?? [];
    const defOf = model.workspaceMembership?.definitionOf ?? {};

    // Map VirtualSystem roots to their display names and parent VirtualSystems
    const virtualNames = new Map<string, string>();
    const virtualParents = new Map<string, string[]>();
    for (const ws of workspaces) {
        if (ws.scope === 'virtual') {
            const el = model.elements[ws.root];
            virtualNames.set(ws.root, el ? displayNameOf(el) : ws.name);
            virtualParents.set(ws.root, ws.parents ?? []);
        }
    }

    /** Walk transitive VirtualSystem parents for a system workspace. */
    const transitiveVirtuals = (parents: readonly string[] | undefined): string[] => {
        const result: string[] = [];
        const queue = [...(parents ?? [])];
        const visited = new Set<string>();
        while (queue.length > 0) {
            const id = queue.shift()!;
            if (visited.has(id) || !virtualNames.has(id)) continue;
            visited.add(id);
            result.push(id);
            for (const p of virtualParents.get(id) ?? []) {
                if (!visited.has(p) && virtualNames.has(p)) queue.push(p);
            }
        }
        return result;
    };

    // A system of systems inside another shows what it holds; the outermost one shows every system, the boundary's too.
    const parentsOf = new Map(workspaces.map(ws => [ws.root, ws.parents ?? []]));
    const nested = (parentsOf.get(defId) ?? []).some(parent => parentsOf.has(parent));
    const under = (id: string, seen = new Set<string>()): boolean => {
        if (seen.has(id)) return false;
        seen.add(id);
        return (parentsOf.get(id) ?? []).some(parent => parent === defId || under(parent, seen));
    };

    // Collect all constituent system workspaces (both internal & external)
    const rawEntries: { element: MemoElement; ws: (typeof workspaces)[number] }[] = [];
    const seen = new Set<string>();
    for (const ws of workspaces) {
        if (ws.scope !== 'system' || (nested && !under(ws.root))) continue;
        const el = model.elements[ws.root];
        if (!el || seen.has(el.id) || isSelfOrSelfUsage(model, el.id, sosId, defId)) continue;
        seen.add(el.id);
        rawEntries.push({ element: el, ws });
    }

    // Deduplicate: when a system appears both as a canonical System workspace (with
    // origin/parents) AND as a secondary usage workspace typed by that System's name
    // (el.kind / el.type / definitionOf), merge them into one entry so a system is
    // never listed twice or placed into a singleton group named after itself.
    const byRoot = new Map(rawEntries.map(e => [e.element.id, e]));
    const bySimpleName = new Map<string, (typeof rawEntries)[number]>();
    for (const entry of rawEntries) {
        const simple = entry.element.id.split('::').pop() ?? entry.element.name;
        const existing = bySimpleName.get(simple);
        // Prefer the entry that carries explicit parents or origin metadata
        const entryScore = (entry.ws.parents?.length ?? 0) * 2 + (entry.element.attributes?.origin ? 1 : 0);
        const existingScore = existing
            ? (existing.ws.parents?.length ?? 0) * 2 + (existing.element.attributes?.origin ? 1 : 0)
            : -1;
        if (!existing || entryScore > existingScore) {
            bySimpleName.set(simple, entry);
        }
    }

    const mergedAliasTarget = new Map<string, string>(); // canonicalId -> aliasId (if alias has children)
    const droppedIds = new Set<string>();
    for (const entry of rawEntries) {
        const mappedDef = defOf[entry.element.id];
        const kindSimple = entry.element.kind.split('::').pop() ?? '';
        const canonical =
            (mappedDef && mappedDef !== entry.element.id ? byRoot.get(mappedDef) : undefined)
            ?? (kindSimple && kindSimple !== 'System' ? bySimpleName.get(kindSimple) : undefined);

        if (canonical && canonical.element.id !== entry.element.id) {
            droppedIds.add(entry.element.id);
            const aliasChildCount = childrenOf(model, entry.element.id).length;
            const canonChildCount = childrenOf(model, canonical.element.id).length;
            if (aliasChildCount > canonChildCount) {
                mergedAliasTarget.set(canonical.element.id, entry.element.id);
            }
        }
    }

    const systemEntries = rawEntries.filter(e => !droppedIds.has(e.element.id));

    const resolveCategory = (element: MemoElement, ws: (typeof workspaces)[number], isExternal: boolean): string => {
        const allVirtuals = transitiveVirtuals(ws.parents);
        if (allVirtuals.length > 0) {
            // Prefer a root VirtualSystem (one with no virtual parent) as the primary category shelf
            const rootVirtual = allVirtuals.find(id =>
                (virtualParents.get(id) ?? []).every(p => !virtualNames.has(p)),
            );
            return virtualNames.get(rootVirtual ?? allVirtuals[0])!;
        }

        const rawSysType = (
            element.attributes?.systemType
            ?? element.attributes?.systemCategory
            ?? element.attributes?.category
        )?.split('::').pop()?.trim();
        if (rawSysType) {
            return `${rawSysType.charAt(0).toUpperCase()}${rawSysType.slice(1)}`;
        }

        const kindLabel = kindDisplayLabel(model, element.kind) || element.kind;
        const ownSimple = (element.id.split('::').pop() ?? element.name).toLowerCase();
        const ownDisplay = displayNameOf(element).toLowerCase();
        const kindLower = kindLabel.toLowerCase();
        if (
            kindLower !== 'system'
            && kindLower !== ownSimple
            && kindLower !== ownDisplay
            && !kindLower.includes('external')
        ) {
            return kindLabel;
        }

        return isExternal ? 'Other external systems' : 'Core systems';
    };

    const internalByCategory = new Map<string, ExploreCardItem[]>();
    const externalByCategory = new Map<string, ExploreCardItem[]>();
    const externalSystems: ExploreCardItem[] = [];
    let internalCount = 0;

    for (const { element, ws } of systemEntries) {
        const isExternal = externalPart(model, element);

        const aliasId = mergedAliasTarget.get(element.id);
        const card = toCardItem(model, element, {
            badge: isExternal ? 'External' : undefined,
            badgeTone: isExternal ? 'slate' : undefined,
        });
        if (aliasId) {
            card.targetId = aliasId;
            const aliasCount = childrenOf(model, aliasId).length;
            if (aliasCount > card.childCount) {
                card.childCount = aliasCount;
                card.hasChildren = true;
            }
        }

        const category = resolveCategory(element, ws, isExternal);
        const allVirtualLabels = transitiveVirtuals(ws.parents)
            .map(id => virtualNames.get(id)!);
        card.categoryLabel = category;
        if (allVirtualLabels.length > 0) {
            card.categories = allVirtualLabels;
        }

        if (isExternal) {
            externalSystems.push(card);
            const list = externalByCategory.get(category) ?? [];
            list.push(card);
            externalByCategory.set(category, list);
        } else {
            internalCount += 1;
            const list = internalByCategory.get(category) ?? [];
            list.push(card);
            internalByCategory.set(category, list);
        }
    }

    const toSortedGroups = (map: Map<string, ExploreCardItem[]>, isExternal: boolean): ExploreSystemGroup[] =>
        [...map.entries()]
            .map(([label, systems]) => ({
                key: `${isExternal ? 'ext' : 'int'}:${label.toLowerCase()}`,
                label,
                isExternal,
                systems: systems.sort((a, b) => a.name.localeCompare(b.name)),
            }))
            .sort((a, b) => {
                // Keep Core systems first (internal) and Other external systems last (external)
                if (!isExternal) {
                    if (a.label === 'Core systems') return -1;
                    if (b.label === 'Core systems') return 1;
                } else {
                    if (a.label === 'Other external systems') return 1;
                    if (b.label === 'Other external systems') return -1;
                }
                return a.label.localeCompare(b.label);
            });

    const internalGroups = toSortedGroups(internalByCategory, false);
    const externalGroups = toSortedGroups(externalByCategory, true);
    externalSystems.sort((a, b) => a.name.localeCompare(b.name));

    return {
        internalGroups,
        externalGroups,
        externalSystems,
        internalCount,
        externalCount: externalSystems.length,
        totalCount: systemEntries.length,
    };
}

/** Constituent Systems of a System of Systems (excluding VirtualSystems and self-usages). */
export function exploreSoSSystems(model: MemoModelDTO, sosId: string): ExploreCardItem[] {
    const defId = drillTarget(model, sosId) ?? sosId;
    const allNodes: WorkspaceNode[] = [];
    const walk = (nodes: WorkspaceNode[]) => {
        for (const n of nodes) { allNodes.push(n); walk(n.children); }
    };
    walk(workspaceTreeRoots(model));
    const match = allNodes.find(n => n.root === sosId || n.root === defId);

    const systems: MemoElement[] = [];
    const seen = new Set<string>();

    if (match) {
        // A group is no system: what it names is listed in its place.
        const constituents = (nodes: readonly WorkspaceNode[]): WorkspaceNode[] =>
            nodes.flatMap(child => (child.scope === 'virtual' ? constituents(child.children) : [child]));
        for (const child of constituents(match.children)) {
            const el = model.elements[child.root];
            if (el && !seen.has(el.id) && !isSelfOrSelfUsage(model, el.id, sosId, defId)) {
                seen.add(el.id);
                systems.push(el);
            }
        }
    }

    // Fallback: any workspace with scope === 'system' if not nested under SoS parents
    if (systems.length === 0) {
        for (const ws of model.workspaceMembership?.workspaces ?? []) {
            if (ws.scope !== 'system') continue;
            const el = model.elements[ws.root];
            if (el && !seen.has(el.id) && !isSelfOrSelfUsage(model, el.id, sosId, defId)) {
                seen.add(el.id);
                systems.push(el);
            }
        }
    }

    return systems
        .sort((a, b) => displayNameOf(a).localeCompare(displayNameOf(b)))
        .map(el => toCardItem(model, el));
}

// ─── Node Info & Breadcrumb ──────────────────────────────────────────────────

export function exploreNodeInfo(model: MemoModelDTO, nodeId: string, summaryLimit = 180): ExploreNodeInfo | null {
    const element = model.elements[nodeId];
    if (!element) return null;
    const definitionId = drillTarget(model, nodeId);
    const bucket = classifyBucket(model, element);
    const tier = classifyTier(model, element);
    const ws = model.workspaceMembership?.workspaces.find(w => w.root === element.id || w.root === definitionId);

    const level: 'sos' | 'system' | 'node' =
        bucket === 'sos' ? 'sos'
            : bucket === 'system' ? 'system'
                : 'node';

    const docSource = richDescriptionOf(model, element, definitionId);
    const kindLabel = kindDisplayLabel(model, element.kind) || element.kind;
    const summary = firstSentence(docSource, `${kindLabel} in ${model.metadata?.modelName ?? 'this model'}.`, summaryLimit);

    const eyebrow =
        level === 'sos' ? 'SYSTEM OF SYSTEMS'
            : level === 'system' ? 'SYSTEM'
                : tier === 'subsystem' ? 'SUBSYSTEM'
                    : (kindLabel !== element.kind ? kindLabel : element.kind.replace(/([a-z])([A-Z])/g, '$1 $2')).toUpperCase();

    // Cross-layer links shown right below the summary
    const crossLinks: ExploreCrossLink[] = [];
    const seenTargets = new Set<string>();
    const addLink = (label: string, targetId: string, relation: string) => {
        if (!model.elements[targetId] || targetId === element.id || seenTargets.has(`${relation}:${targetId}`)) return;
        seenTargets.add(`${relation}:${targetId}`);
        crossLinks.push({ label, targetId, relation });
    };

    const scopeIds = new Set([element.id, ...(definitionId ? [definitionId] : [])]);
    for (const rel of model.relationships) {
        if (scopeIds.has(rel.sourceId)) {
            const target = model.elements[rel.targetId];
            if (!target) continue;
            if (rel.type === 'allocatedTo') addLink(`Allocated to ${displayNameOf(target)}`, target.id, 'allocatedTo');
            else if (rel.type === 'realizedBy') addLink(`Realized by ${displayNameOf(target)}`, target.id, 'realizedBy');
            else if (rel.type === 'deployedOn') {
                addLink(`Deployed on ${displayNameOf(target)}`, target.id, rel.type);
            } else if (rel.type === 'runsOn') {
                addLink(`Runs on ${displayNameOf(target)}`, target.id, rel.type);
            } else if (rel.type === 'packagedIn') {
                addLink(`Packaged in ${displayNameOf(target)}`, target.id, rel.type);
            }
            else if (rel.type === 'contains' || rel.type === 'containsPart') {
                addLink(`Contains ${displayNameOf(target)}`, target.id, rel.type);
            }
        }
        if (scopeIds.has(rel.targetId) && (bucket === 'realization' || bucket === 'hardware' || bucket === 'software-module' || bucket === 'software-runtime')) {
            const source = model.elements[rel.sourceId];
            if (source && rel.type === 'realizedBy') {
                addLink(`Realizes ${displayNameOf(source)}`, source.id, 'realizes');
            }
        }
    }

    return {
        id: element.id,
        definitionId,
        element,
        name: displayNameOf(element),
        shortId: element.displayId ?? element.shortId,
        eyebrow,
        summary,
        tier,
        bucket,
        level,
        crossLinks: crossLinks.slice(0, 4),
        workspaceRoot: ws?.root,
    };
}

export function exploreBreadcrumb(model: MemoModelDTO, nodeId: string, trail: readonly string[]): ExploreBreadcrumbItem[] {
    const toItem = (id: string): ExploreBreadcrumbItem | null => {
        const el = model.elements[id];
        if (!el) return null;
        return { id: el.id, name: displayNameOf(el), tier: classifyTier(model, el) };
    };

    if (trail.length > 0 && trail[trail.length - 1] === nodeId && trail.every(id => !!model.elements[id])) {
        return trail.map(toItem).filter((item): item is ExploreBreadcrumbItem => item !== null);
    }

    const chain: string[] = [];
    const seen = new Set<string>();
    let current: string | undefined = nodeId;
    while (current && !seen.has(current)) {
        seen.add(current);
        const el: MemoElement | undefined = model.elements[current];
        if (!el) break;
        chain.unshift(el.id);

        if (el.parentAction && model.elements[el.parentAction]) {
            current = el.parentAction;
            continue;
        }
        if (el.owner && model.elements[el.owner] && model.elements[el.owner].construct !== 'package') {
            current = el.owner;
            continue;
        }
        // Walk up to canonical home system if this node is homed under a System or SoS
        const homeRoot: string | undefined = model.workspaceMembership?.home?.[el.id];
        if (homeRoot && homeRoot !== el.id && !seen.has(homeRoot) && model.elements[homeRoot]) {
            current = homeRoot;
            continue;
        }
        const workspaces = model.workspaceMembership?.workspaces ?? [];
        const ws: (typeof workspaces)[number] | undefined = workspaces.find(w => w.root === el.id);
        const wsParent: string | undefined = ws?.parents?.find((p: string) => !!model.elements[p]);
        if (wsParent) {
            current = wsParent;
            continue;
        }
        break;
    }

    return chain.map(toItem).filter((item): item is ExploreBreadcrumbItem => item !== null);
}

// ─── Card Builder ────────────────────────────────────────────────────────────

function externalPart(model: MemoModelDTO, element: MemoElement): boolean {
    const definition = model.elements[model.workspaceMembership?.definitionOf?.[element.id] ?? ''];
    const attribute = (key: string) => (element.attributes?.[key] || definition?.attributes?.[key])?.split('::').pop()?.toLowerCase();
    return attribute('origin') === 'external' || attribute('componentRole') === 'externalsystem'
        || [element, definition].some(part => part?.kind.toLowerCase().includes('external'));
}

function toCardItem(model: MemoModelDTO, element: MemoElement, extra?: Partial<ExploreCardItem>): ExploreCardItem {
    const bucket = classifyBucket(model, element);
    const tier = classifyTier(model, element);
    const kindLabel = kindDisplayLabel(model, element.kind) || element.kind;
    const defId = drillTarget(model, element.id) ?? element.id;

    // Same-layer child count only
    let childCount = 0;
    if (bucket === 'sos') {
        childCount = exploreSoSSystems(model, element.id).length;
    } else if (bucket === 'functional') {
        const src = actionDrillSource(model, element.id);
        childCount = src ? operationalChildren(model, src).length : 0;
    } else {
        childCount = childrenOf(model, element.id).filter(kid => {
            const kEl = model.elements[kid.id];
            return kEl && !isSelfOrSelfUsage(model, kEl.id, element.id, defId) && sameLayerFamily(bucket, classifyBucket(model, kEl));
        }).length;
    }

    const docSource = richDescriptionOf(model, element, defId);
    return {
        id: element.id,
        name: displayNameOf(element),
        shortId: element.displayId ?? element.shortId,
        kind: element.kind,
        kindLabel,
        tier,
        bucket,
        subtitle: extra?.subtitle,
        doc: docSource ? firstSentence(docSource, '') : undefined,
        childCount,
        hasChildren: childCount > 0,
        targetId: element.id,
        external: externalPart(model, element),
        ...extra,
    };
}

// ─── Level 2 (System) Strict Per-Layer Architecture Partition ────────────────

/** Elements whose canonical home (`system-home.ts`) is `systemRoot`, or owned inside `systemRoot`'s definition subtree. */
function elementsHomedInSystem(model: MemoModelDTO, systemRoot: string): MemoElement[] {
    const defId = drillTarget(model, systemRoot) ?? systemRoot;
    const home = model.workspaceMembership?.home;
    const singleWs = (model.workspaceMembership?.workspaces.filter(w => w.scope !== 'virtual').length ?? 0) <= 1;
    const subtree = new Set(definitionSubtree(model, defId));

    const out: MemoElement[] = [];
    for (const el of Object.values(model.elements)) {
        if (isSelfOrSelfUsage(model, el.id, systemRoot, defId)) continue;
        const homedHere = home ? (home[el.id] === systemRoot || home[el.id] === defId) : false;
        if (homedHere || subtree.has(el.id) || (singleWs && !home)) {
            out.push(el);
        }
    }
    return out;
}

/** Keep only top-level elements of a bucket (not owned by another element in the same bucket). */
function topLevelOfBucket(model: MemoModelDTO, elements: readonly MemoElement[], bucket: OntologyBucket): MemoElement[] {
    const inBucket = elements.filter(el => classifyBucket(model, el) === bucket);
    const idSet = new Set(inBucket.map(el => el.id));
    const defOf = model.workspaceMembership?.definitionOf ?? {};

    // Deduplicate: prefer usages over bare definitions if a usage typed by that definition is also in the set
    const representedDefs = new Set<string>();
    for (const el of inBucket) {
        if (!el.isDefinition && defOf[el.id]) representedDefs.add(defOf[el.id]);
    }

    const seen = new Set<string>();
    const roots: MemoElement[] = [];
    for (const el of inBucket) {
        if (el.isDefinition && representedDefs.has(el.id)) continue;
        if (el.owner && idSet.has(el.owner)) continue;
        const key = el.isDefinition ? el.id : (defOf[el.id] ?? el.id);
        if (seen.has(key) || seen.has(el.id)) continue;
        seen.add(key);
        seen.add(el.id);
        roots.push(el);
    }

    return roots.sort((a, b) => displayNameOf(a).localeCompare(displayNameOf(b)));
}

/** Build an expandable hierarchical Function Tree from a set of function elements (scales cleanly to 800+ functions). */
export function buildFunctionTree(model: MemoModelDTO, functions: readonly MemoElement[]): ExploreFunctionTreeNode[] {
    const fnSet = new Set(functions.map(f => f.id));
    const childrenByParent = new Map<string, MemoElement[]>();
    const alloc = allocationIndex(model);

    for (const fn of functions) {
        const parent = fn.parentAction && fnSet.has(fn.parentAction)
            ? fn.parentAction
            : (fn.owner && fnSet.has(fn.owner) ? fn.owner : undefined);
        if (parent) {
            const list = childrenByParent.get(parent) ?? [];
            list.push(fn);
            childrenByParent.set(parent, list);
        }
    }

    const roots = functions
        .filter(fn => {
            const hasParentInSet = (fn.parentAction && fnSet.has(fn.parentAction))
                || (fn.owner && fnSet.has(fn.owner));
            return !hasParentInSet;
        })
        .sort((a, b) => displayNameOf(a).localeCompare(displayNameOf(b)));

    const build = (el: MemoElement, seen: Set<string>): ExploreFunctionTreeNode => {
        const nextSeen = new Set(seen);
        nextSeen.add(el.id);
        const targets = alloc.get(el.id) ?? [];
        const targetEl = targets[0] ? model.elements[targets[0]] : undefined;
        const kids = (childrenByParent.get(el.id) ?? [])
            .filter(k => !nextSeen.has(k.id))
            .sort((a, b) => displayNameOf(a).localeCompare(displayNameOf(b)))
            .map(k => build(k, nextSeen));

        return {
            id: el.id,
            name: displayNameOf(el),
            shortId: el.displayId ?? el.shortId,
            kindLabel: kindDisplayLabel(model, el.kind) || el.kind,
            allocatedTo: targetEl ? displayNameOf(targetEl) : undefined,
            children: kids,
        };
    };

    return roots.map(r => build(r, new Set()));
}

/** Strictly partitioned Architecture buckets for a System (Level 2). */
export function exploreSystemArchitecture(model: MemoModelDTO, systemId: string): ExploreSystemArchitecture {
    const homed = elementsHomedInSystem(model, systemId);
    const fns = homed.filter(el => classifyBucket(model, el) === 'functional');

    return {
        logical: topLevelOfBucket(model, homed, 'logical').map(el => toCardItem(model, el)),
        functions: buildFunctionTree(model, fns),
        functionCount: fns.length,
        hardware: topLevelOfBucket(model, homed, 'hardware').map(el => toCardItem(model, el)),
        softwareModules: topLevelOfBucket(model, homed, 'software-module').map(el => toCardItem(model, el)),
        softwareRuntime: topLevelOfBucket(model, homed, 'software-runtime').map(el => toCardItem(model, el)),
        uiElements: topLevelOfBucket(model, homed, 'ui').map(el => toCardItem(model, el)),
        realization: topLevelOfBucket(model, homed, 'realization').map(el => toCardItem(model, el)),
    };
}

// ─── Level 3+ (Subsystem / Component / HW / SW / Realization) Strict Children ─

export interface ExploreChildrenSection {
    heading: string;
    items: ExploreCardItem[];
}

export function exploreDirectChildren(model: MemoModelDTO, nodeId: string): ExploreChildrenSection {
    const el = model.elements[nodeId];
    if (!el) return { heading: 'Children', items: [] };

    const bucket = classifyBucket(model, el);
    const tier = classifyTier(model, el);
    const defId = drillTarget(model, nodeId) ?? nodeId;

    if (bucket === 'sos') {
        return { heading: 'Systems', items: exploreSoSSystems(model, nodeId) };
    }

    if (bucket === 'functional') {
        const src = actionDrillSource(model, nodeId);
        const kids = src ? operationalChildren(model, src) : [];
        return { heading: 'Subfunctions', items: kids.map(k => toCardItem(model, k)) };
    }

    // Strict same-layer part containment ONLY (never mixes Logical with Software/Hardware/Runtime, never self-references)
    const rawKids = childrenOf(model, nodeId)
        .map(n => model.elements[n.id])
        .filter((item): item is MemoElement =>
            !!item
            && !isSelfOrSelfUsage(model, item.id, nodeId, defId)
            && sameLayerFamily(bucket, classifyBucket(model, item)),
        );

    const hasSubsystemKid = rawKids.some(k => classifyTier(model, k) === 'subsystem');
    const hasComponentKid = rawKids.some(k => classifyTier(model, k) !== 'subsystem');
    const onlySystems = rawKids.length > 0 && rawKids.every(k => classifyBucket(model, k) === 'system');
    const systemHeading = onlySystems ? 'Systems' : hasSubsystemKid
        ? (hasComponentKid ? 'Subsystems & components' : 'Subsystems')
        : 'Components';

    const heading =
        bucket === 'system' ? systemHeading
            : tier === 'subsystem' ? 'Components'
                : bucket === 'hardware' ? 'Hardware assemblies & parts'
                    : bucket === 'software-module' ? 'Software modules & units'
                        : bucket === 'software-runtime' ? 'Runtime components'
                            : bucket === 'realization' ? 'Running tasks & environments'
                                : 'Sub-components';

    return {
        heading,
        items: rawKids.map(item => toCardItem(model, item)),
    };
}

// ─── Functions for a Node (Level 3+ or SoS) ──────────────────────────────────

export function exploreFunctionsTreeForNode(model: MemoModelDTO, nodeId: string): { tree: ExploreFunctionTreeNode[]; totalCount: number } {
    const el = model.elements[nodeId];
    if (!el) return { tree: [], totalCount: 0 };

    const bucket = classifyBucket(model, el);
    if (bucket === 'functional') {
        const found: MemoElement[] = [];
        const seen = new Set<string>([nodeId]);
        const walk = (curId: string) => {
            const src = actionDrillSource(model, curId);
            const kids = src ? operationalChildren(model, src) : [];
            for (const kid of kids) {
                if (seen.has(kid.id)) continue;
                seen.add(kid.id);
                found.push(kid);
                walk(kid.id);
            }
        };
        walk(nodeId);
        return { tree: buildFunctionTree(model, found), totalCount: found.length };
    }
    const defId = drillTarget(model, nodeId) ?? nodeId;
    const defOf = model.workspaceMembership?.definitionOf ?? {};

    // Direct target IDs representing THIS exact node (definition, usage, and any usages typed by its definition)
    const directIds = new Set<string>([nodeId, defId]);
    for (const [usageId, targetDef] of Object.entries(defOf)) {
        if (targetDef === defId) directIds.add(usageId);
    }

    // At SoS level, only include functions directly allocated to or owned by the SoS itself
    // (never roll up child Systems' or SOUP libraries' functions).
    const allowedTargets = new Set<string>(directIds);
    if (bucket !== 'sos') {
        for (const subId of definitionSubtree(model, defId)) {
            const subEl = model.elements[subId];
            if (!subEl) continue;
            const subBucket = classifyBucket(model, subEl);
            // Do not cross into child Systems or SOUP libraries when collecting a node's own functions
            if (subId !== nodeId && subId !== defId && (subBucket === 'system' || subBucket === 'sos')) continue;
            if (subEl.kind.toLowerCase().includes('soup')) continue;
            allowedTargets.add(subId);
        }
    }

    const alloc = allocationIndex(model);
    const found: MemoElement[] = [];
    const seen = new Set<string>();

    // 1. Functions allocated to allowedTargets
    for (const [fnId, targets] of alloc.entries()) {
        if (targets.some(t => allowedTargets.has(t))) {
            const fn = model.elements[fnId];
            if (fn && classifyBucket(model, fn) === 'functional' && !seen.has(fn.id)) {
                seen.add(fn.id);
                found.push(fn);
            }
        }
    }

    // 2. Functions directly owned by this node (e.g. actions declared inside the part/part def)
    for (const candidate of Object.values(model.elements)) {
        if (seen.has(candidate.id)) continue;
        if (classifyBucket(model, candidate) !== 'functional') continue;
        if (candidate.owner && directIds.has(candidate.owner)) {
            seen.add(candidate.id);
            found.push(candidate);
        }
    }

    return { tree: buildFunctionTree(model, found), totalCount: found.length };
}

// ─── Hardware Overview (Breakdown, Immediate IBD, Interfaces, Rolled-up BOM) ─

/** One line of a bill: a part or component, and how many of it the model uses. */
export interface BillRow {
    id: string;
    targetId: string;
    shortId?: string;
    name: string;
    kind: string;
    kindLabel: string;
    qty: number;
    version?: string;
    parentName?: string;
    doc?: string;
    attributes: Record<string, string>;
}

/**
 * The parts among `ids` that `belongs` takes, one row for each definition; `byName` keeps usages with different names
 * apart. The quantity counts the usages; a definition nothing uses is one.
 */
function billRows(model: MemoModelDTO, ids: Iterable<string>, belongs: (element: MemoElement) => boolean, byName: boolean): BillRow[] {
    const defOf = model.workspaceMembership?.definitionOf ?? {};
    const members = [...new Set(ids)].map(id => model.elements[id]).filter(element => element && element.construct !== 'port' && belongs(element));
    const used = new Set(members.map(element => defOf[element.id]));
    const groups = new Map<string, MemoElement[]>();
    for (const element of members) {
        if (used.has(element.id)) continue;
        const definition = model.elements[defOf[element.id]];
        const key = !definition ? element.id : byName ? `${definition.id} ${displayNameOf(element)}` : definition.id;
        (groups.get(key) ?? groups.set(key, []).get(key)!).push(element);
    }
    return [...groups.values()].map(usages => {
        const first = usages[0];
        const target = (!byName && model.elements[defOf[first.id]]) || first;
        const oneName = usages.every(usage => displayNameOf(usage) === displayNameOf(first));
        const parent = first.owner ? model.elements[first.owner] : undefined;
        const attributes = { ...(target.attributes ?? {}), ...(first.attributes ?? {}) };
        return {
            id: first.id,
            targetId: target.id,
            shortId: target.displayId ?? target.shortId ?? first.displayId ?? first.shortId,
            name: displayNameOf(oneName ? first : target),
            kind: first.kind,
            kindLabel: kindDisplayLabel(model, first.kind),
            qty: usages.length,
            version: attributes.version || attributes.softwareVersion || attributes.releaseVersion || undefined,
            parentName: parent ? displayNameOf(parent) : undefined,
            doc: target.doc ? firstSentence(target.doc, '') : (first.doc ? firstSentence(first.doc, '') : undefined),
            attributes,
        };
    }).sort((a, b) => a.name.localeCompare(b.name));
}

/** Whether an element is of these kinds as the ontology says, or by its bucket where the model carries no registry. */
const isFamily = (model: MemoModelDTO, element: MemoElement, kinds: string[], buckets: OntologyBucket[]) =>
    model.registries?.kinds?.length ? conformsAny(element.kind, kinds, model) : buckets.includes(classifyBucket(model, element));

/** The bill of materials of these elements: every physical element, processing nodes and memory devices included. */
export const hardwareBill = (model: MemoModelDTO, ids: Iterable<string>): BillRow[] =>
    billRows(model, ids, element => isFamily(model, element, ['PhysicalElement'], ['hardware']), false);

/** The software bill of materials of these elements: every software element, SOUP included. A screen is part of the software that shows it. */
export const softwareBill = (model: MemoModelDTO, ids: Iterable<string>): BillRow[] =>
    billRows(model, ids, element => isFamily(model, element, ['SoftwareElement'], ['software-module', 'software-runtime']) && !conformsAny(element.kind, ['UIElement'], model), true);

const isSoupKind = (kind: string) => /soup|thirdpartysoftware/i.test(kind) && !/requirement/i.test(kind);

export interface ExploreHardwareOverview {
    directBreakdown: ExploreCardItem[];
    hardwareIbds: DiagramDTO[];
    hardwareInterfaces: ExploreInterfaceItem[];
    bomRows: BillRow[];
}

export function exploreHardwareOverview(model: MemoModelDTO, nodeId: string): ExploreHardwareOverview {
    const el = model.elements[nodeId];
    if (!el) return { directBreakdown: [], hardwareIbds: [], hardwareInterfaces: [], bomRows: [] };

    const bucket = classifyBucket(model, el);
    const defId = drillTarget(model, nodeId) ?? nodeId;
    const defOf = model.workspaceMembership?.definitionOf ?? {};

    // 1. Direct hardware breakdown (1 level only)
    const directRaw = childrenOf(model, nodeId)
        .map(n => model.elements[n.id])
        .filter((c): c is MemoElement =>
            !!c
            && !isSelfOrSelfUsage(model, c.id, nodeId, defId)
            && classifyBucket(model, c) === 'hardware',
        );
    const directBreakdown = directRaw.map(c => toCardItem(model, c));

    // Diagram ownership and hardware content are separate requirements.
    const hardwareIbds = exploreViewReferences(model, nodeId).filter(d =>
        /^(ibd|interconnection)$/i.test(d.diagramType ?? '') && d.elementIds?.some(id => {
            const part = model.elements[id];
            return part?.construct === 'part' && classifyBucket(model, part) === 'hardware';
        }));

    // 3. Hardware interfaces directly on this node
    const allIfaces = exploreInterfaces(model, nodeId);
    const hardwareInterfaces = allIfaces;

    // 4. Rolled-up BOM across the hardware subtree (for SoS, rolls up across all systems' hardware; for System/Part, its own subtree)
    const subtreeIds = bucket === 'sos'
        ? Object.keys(model.elements)
        : Array.from(definitionSubtree(model, defId));
    const bomRows = hardwareBill(model, subtreeIds.filter(id => id !== nodeId && id !== defId));

    return { directBreakdown, hardwareIbds, hardwareInterfaces, bomRows };
}

// ─── Behavior Overview (1-level allocated functions, functional flows, clinical scenarios) ─

export interface ExploreClinicalScenarioItem {
    id: string;
    name: string;
    shortId?: string;
    doc?: string;
    diagramId?: string;
    diagramType?: string;
}

export interface ExploreBehaviorOverview {
    contextDiagram: DiagramDTO | null;
    directFunctions: ExploreFunctionTreeNode[];
    functionalTree: DiagramDTO | null;
    functionalFlows: DiagramDTO[];
    clinicalScenarios: ExploreClinicalScenarioItem[];
}

export function exploreBehaviorOverview(model: MemoModelDTO, nodeId: string): ExploreBehaviorOverview {
    const fnData = exploreFunctionsTreeForNode(model, nodeId);
    const defId = drillTarget(model, nodeId) ?? nodeId;
    const defOf = model.workspaceMembership?.definitionOf ?? {};

    // Strictly 1 level: top-level functions allocated to or owned by this node
    const directFunctions = fnData.tree;
    const fnIds = new Set<string>([nodeId, defId]);
    for (const [u, d] of Object.entries(defOf)) {
        if (d === defId) fnIds.add(u);
    }
    const membership = model.workspaceMembership;
    const diagrams = model.diagrams ?? [];
    const inScope = (d: DiagramDTO, ids: Set<string>) => {
        const subject = d.properties?.subjectElement;
        if (subject && model.elements[subject]) return ids.has(subject);
        const home = homeOfView(d, membership);
        return Boolean(home && ids.has(home)) || d.elementIds?.some(id => ids.has(id));
    };

    const contextDiagram = diagrams.find(d => d.diagramKind === DiagramKind.Context && inScope(d, fnIds)) ?? null;

    const workspace = membership?.workspaces.find(w => fnIds.has(w.root));
    const flows = workspace ? functionalFlowsInScope(model, workspace.root) : [];
    // A functional root links a system to its decomposition independently
    // of the parts to which individual functions are allocated.
    const treeIds = new Set(fnIds);
    for (const rel of model.relationships) {
        if (rel.type === 'functionalRoot' && fnIds.has(rel.sourceId)) treeIds.add(rel.targetId);
    }
    for (const fn of directFunctions) treeIds.add(fn.id);
    const functionalTree = diagrams.find(d => d.diagramType === 'ftd'
        && d.diagramKind === DiagramKind.Tree && inScope(d, treeIds)) ?? null;
    for (const flow of flows) fnIds.add(flow.id);
    for (const fn of directFunctions) fnIds.add(fn.id);
    const functionalFlows = diagrams.filter(d => d.diagramType === 'ffd' && d.diagramKind === DiagramKind.Activity
        && (!d.viewKind || d.viewKind === 'actionflow') && inScope(d, fnIds)
        && !d.elementIds?.some(id => conformsAny(model.elements[id]?.kind ?? '', ['Scenario'], model)));
    for (const flow of flows) {
        const elementIds = actionMembers(model, flow.id);
        if (elementIds.length < 2 || functionalFlows.some(d => d.properties?.subjectElement === flow.id
            || d.elementIds?.includes(flow.id))) continue;
        functionalFlows.push({
            id: 'flow-preview:' + flow.id, name: flow.name, diagramType: 'ffd', diagramKind: DiagramKind.Activity, viewKind: 'actionflow',
            viewpointId: '__model', auto: true, elementIds, properties: { subjectElement: flow.id },
        });
    }

    // Build scope of THIS node + its direct children (+ their definitions/usages) + direct functions
    const scenarioScope = new Set<string>([nodeId, defId]);
    for (const [u, d] of Object.entries(defOf)) {
        if (d === defId) scenarioScope.add(u);
    }
    for (const kid of childrenOf(model, nodeId)) {
        scenarioScope.add(kid.id);
        const kDef = drillTarget(model, kid.id);
        if (kDef) {
            scenarioScope.add(kDef);
            for (const [u, d] of Object.entries(defOf)) {
                if (d === kDef) scenarioScope.add(u);
            }
        }
    }
    for (const fn of directFunctions) scenarioScope.add(fn.id);

    // Find all scenario/sequence diagrams referencing anything in scenarioScope
    const scenarioDiagrams = diagrams.filter(d => d.diagramType === 'ofd' || d.diagramKind === DiagramKind.Sequence);
    const clinicalScenarios: ExploreClinicalScenarioItem[] = [];
    const seenIds = new Set<string>();

    // 1. Scenario diagrams that directly contain this node or any of its direct children / functions
    for (const d of scenarioDiagrams) {
        const home = membership?.home ? homeOfView(d, membership) : undefined;
        const hitsScope = (home && scenarioScope.has(home))
            || (d.elementIds?.some(eid => scenarioScope.has(eid)) ?? false);
        if (!hitsScope) continue;
        seenIds.add(d.id);
        clinicalScenarios.push({
            id: d.id,
            name: d.name || d.id,
            diagramId: d.id,
            diagramType: d.diagramType || 'Scenario',
        });
    }

    // 2. Scenario elements linked via relationships to this node or its direct children / functions
    const scenarioElements = Object.values(model.elements).filter(el =>
        conformsAny(el.kind, ['Scenario'], model)
        || el.kind.toLowerCase().includes('scenario'),
    );
    for (const sc of scenarioElements) {
        if (seenIds.has(sc.id)) continue;
        const touchesScope = model.relationships.some(rel =>
            (rel.sourceId === sc.id && scenarioScope.has(rel.targetId))
            || (rel.targetId === sc.id && scenarioScope.has(rel.sourceId)),
        );
        // Also check if any child step of the scenario references a direct function/child
        const stepIds = new Set(operationalChildren(model, sc.id).map(s => s.id));
        const stepTouchesScope = stepIds.size > 0 && model.relationships.some(rel =>
            (stepIds.has(rel.sourceId) && scenarioScope.has(rel.targetId))
            || (stepIds.has(rel.targetId) && scenarioScope.has(rel.sourceId)),
        );
        if (!touchesScope && !stepTouchesScope) continue;
        const matchingDiagram = scenarioDiagrams.find(d =>
            d.elementIds?.includes(sc.id)
            || (d.name ?? '').toLowerCase().includes(displayNameOf(sc).toLowerCase()),
        );
        if (matchingDiagram && seenIds.has(matchingDiagram.id)) continue;
        seenIds.add(sc.id);
        clinicalScenarios.push({
            id: sc.id,
            name: displayNameOf(sc),
            shortId: sc.displayId ?? sc.shortId,
            doc: sc.doc ? firstSentence(sc.doc, '') : undefined,
            diagramId: matchingDiagram?.id,
            diagramType: matchingDiagram?.diagramType ?? sc.kind,
        });
    }

    clinicalScenarios.sort((a, b) => a.name.localeCompare(b.name));

    return { contextDiagram, directFunctions, functionalTree, functionalFlows, clinicalScenarios };
}

// ─── Logical Overview (SoS / System / Subsystem only) ────────────────────────

export interface ExploreLogicalOverview {
    directBreakdown: ExploreCardItem[];
    blockDiagram: DiagramDTO | null;
    interfaces: ExploreInterfaceItem[];
}

export function exploreLogicalOverview(model: MemoModelDTO, nodeId: string): ExploreLogicalOverview {
    const el = model.elements[nodeId];
    if (!el) return { directBreakdown: [], blockDiagram: null, interfaces: [] };

    const bucket = classifyBucket(model, el);
    const defId = drillTarget(model, nodeId) ?? nodeId;
    const defOf = model.workspaceMembership?.definitionOf ?? {};
    const scopeIds = new Set<string>([nodeId, defId]);
    for (const [u, d] of Object.entries(defOf)) {
        if (d === defId) scopeIds.add(u);
    }

    // 1. Direct logical breakdown (Systems for SoS, Subsystems/LogicalComponents for System/Subsystem)
    const directBreakdown = bucket === 'sos'
        ? exploreSoSSystems(model, nodeId)
        : childrenOf(model, nodeId)
            .map(n => model.elements[n.id])
            .filter((c): c is MemoElement =>
                !!c
                && !isSelfOrSelfUsage(model, c.id, nodeId, defId)
                && (classifyBucket(model, c) === 'logical' || classifyBucket(model, c) === 'system'),
            )
            .map(c => toCardItem(model, c));

    // 2. Logical Block Diagram / Interconnection
    const membership = model.workspaceMembership;
    const ibdCandidates = (model.diagrams ?? []).filter(d => {
        const dt = `${d.diagramType ?? ''} ${d.viewpointId ?? ''} ${d.name ?? ''}`.toLowerCase();
        const isBlock = d.diagramType === 'ibd' || d.diagramType === 'bdd';
        if (!isBlock || dt.includes('hardware') || dt.includes('software') || dt.includes('ros')) return false;
        if (membership?.home) {
            const vh = homeOfView(d, membership);
            if (vh && scopeIds.has(vh)) return true;
        }
        if (d.elementIds?.some(nid => scopeIds.has(nid))) return true;
        return false;
    });
    const blockDiagram = ibdCandidates.find(d => d.diagramType === 'ibd')
        ?? ibdCandidates[0]
        ?? null;

    // 3. Logical interfaces
    const interfaces = exploreInterfaces(model, nodeId);

    return { directBreakdown, blockDiagram, interfaces };
}

// ─── Software Overview (Modules, Breakdown, Block diagram, Interfaces, SBOM, Roll-ups, SOUP) ─

export interface SoftwareDeploymentRow {
    id: string;
    swId: string;
    swName: string;
    swKind: string;
    hwId?: string;
    hwName: string;
    relation: string;
}

export interface ExploreSoftwareOverview {
    modules: ExploreCardItem[];
    directBreakdown: ExploreCardItem[];
    blockDiagram: DiagramDTO | null;
    interfaces: ExploreInterfaceItem[];
    sbomRows: BillRow[];
    soupItems: MemoElement[];
    cybersecurityItems: MemoElement[];
    deploymentRows: SoftwareDeploymentRow[];
    deploymentDiagram: DiagramDTO | null;
    containmentItems: MemoElement[];
    containmentDiagram: DiagramDTO | null;
    uiScreens: MemoElement[];
}

export function exploreSoftwareOverview(model: MemoModelDTO, nodeId: string): ExploreSoftwareOverview {
    const el = model.elements[nodeId];
    if (!el) {
        return {
            modules: [],
            directBreakdown: [],
            blockDiagram: null,
            interfaces: [],
            sbomRows: [],
            soupItems: [],
            cybersecurityItems: [],
            deploymentRows: [],
            deploymentDiagram: null,
            containmentItems: [],
            containmentDiagram: null,
            uiScreens: [],
        };
    }

    const bucket = classifyBucket(model, el);
    const defId = drillTarget(model, nodeId) ?? nodeId;
    const defOf = model.workspaceMembership?.definitionOf ?? {};
    const scopeIds = new Set<string>([nodeId, defId]);
    for (const [u, d] of Object.entries(defOf)) {
        if (d === defId) scopeIds.add(u);
    }

    const isSwBucket = (b: OntologyBucket) => b === 'software-module' || b === 'software-runtime' || b === 'ui';

    // 1. Direct software breakdown (1 level)
    const directBreakdown = childrenOf(model, nodeId)
        .map(n => model.elements[n.id])
        .filter((c): c is MemoElement =>
            !!c
            && !isSelfOrSelfUsage(model, c.id, nodeId, defId)
            && isSwBucket(classifyBucket(model, c)),
        )
        .map(c => toCardItem(model, c));

    // 2. Software modules & top-level software items in scope
    const subtreeIds = bucket === 'sos'
        ? Object.keys(model.elements)
        : Array.from(definitionSubtree(model, defId));
    const swElements: MemoElement[] = [];
    const seenEl = new Set<string>();
    for (const id of subtreeIds) {
        if (id === nodeId || id === defId) continue;
        const c = model.elements[id];
        if (!c || seenEl.has(c.id)) continue;
        if (!isSwBucket(classifyBucket(model, c))) continue;
        seenEl.add(c.id);
        swElements.push(c);
    }

    const modules = swElements
        .filter(c => classifyBucket(model, c) === 'software-module')
        .sort((a, b) => displayNameOf(a).localeCompare(displayNameOf(b)))
        .map(c => toCardItem(model, c));

    // 3. Software block diagram
    const membership = model.workspaceMembership;
    const swDiagrams = (model.diagrams ?? []).filter(d => {
        const meta = `${d.diagramType ?? ''} ${d.viewpointId ?? ''} ${d.name ?? ''}`.toLowerCase();
        const isSw = meta.includes('software') || meta.includes('sw') || meta.includes('ros') || meta.includes('module');
        if (!isSw || !['ibd', 'bdd'].includes(d.diagramType)) return false;
        if (membership?.home) {
            const vh = homeOfView(d, membership);
            if (vh && scopeIds.has(vh)) return true;
        }
        if (d.elementIds?.some(nid => scopeIds.has(nid))) return true;
        return false;
    });
    const blockDiagram = swDiagrams.find(d => d.diagramType === 'ibd')
        ?? swDiagrams[0]
        ?? null;

    // 4. Software interfaces (ports / topics / services / interfaces)
    const interfaces = exploreInterfaces(model, nodeId);

    // 5. Rolled-up SBOM (software items + SOUP libraries)
    const soupItems: MemoElement[] = [];
    const seenSoup = new Set<string>();
    for (const id of subtreeIds) {
        const c = model.elements[id];
        if (!c || seenSoup.has(c.id)) continue;
        if (isSoupKind(c.kind)) {
            seenSoup.add(c.id);
            soupItems.push(c);
        }
    }
    soupItems.sort((a, b) => displayNameOf(a).localeCompare(displayNameOf(b)));

    const sbomRows = softwareBill(model, subtreeIds.filter(id => id !== nodeId && id !== defId));

    // 6. Cybersecurity items: inside this software, or about something of it.
    const cybersecurityItems = securityItems(model, new Set([...scopeIds, ...subtreeIds]))
        .sort((a, b) => displayNameOf(a).localeCompare(displayNameOf(b)));

    // 7. HW deployment (software → hardware allocations, execution environments, running tasks)
    const swIdSet = new Set<string>(swElements.map(c => c.id));
    for (const s of soupItems) swIdSet.add(s.id);
    const deploymentRows: SoftwareDeploymentRow[] = [];
    const seenDeploy = new Set<string>();
    for (const rel of model.relationships) {
        const rt = rel.type.toLowerCase();
        if (!rt.includes('deploy') && !rt.includes('allocat') && !rt.includes('host') && !rt.includes('run')) continue;
        const src = model.elements[rel.sourceId];
        const tgt = model.elements[rel.targetId];
        if (!src || !tgt) continue;
        const srcIsSw = swIdSet.has(src.id) || isSwBucket(classifyBucket(model, src));
        const tgtIsHw = classifyBucket(model, tgt) === 'hardware' || classifyBucket(model, tgt) === 'realization';
        const tgtIsSw = swIdSet.has(tgt.id) || isSwBucket(classifyBucket(model, tgt));
        const srcIsHw = classifyBucket(model, src) === 'hardware' || classifyBucket(model, src) === 'realization';
        if (srcIsSw && tgtIsHw && (bucket === 'sos' || swIdSet.has(src.id))) {
            const dk = `${src.id}->${tgt.id}`;
            if (!seenDeploy.has(dk)) {
                seenDeploy.add(dk);
                deploymentRows.push({
                    id: rel.id,
                    swId: src.id,
                    swName: displayNameOf(src),
                    swKind: kindDisplayLabel(model, src.kind),
                    hwId: tgt.id,
                    hwName: displayNameOf(tgt),
                    relation: rel.type,
                });
            }
        } else if (tgtIsSw && srcIsHw && (bucket === 'sos' || swIdSet.has(tgt.id))) {
            const dk = `${tgt.id}->${src.id}`;
            if (!seenDeploy.has(dk)) {
                seenDeploy.add(dk);
                deploymentRows.push({
                    id: rel.id,
                    swId: tgt.id,
                    swName: displayNameOf(tgt),
                    swKind: kindDisplayLabel(model, tgt.kind),
                    hwId: src.id,
                    hwName: displayNameOf(src),
                    relation: rel.type,
                });
            }
        }
    }
    for (const id of subtreeIds) {
        const c = model.elements[id];
        if (!c || classifyBucket(model, c) !== 'realization') continue;
        const dk = `env:${c.id}`;
        if (seenDeploy.has(dk)) continue;
        seenDeploy.add(dk);
        deploymentRows.push({
            id: c.id,
            swId: c.id,
            swName: displayNameOf(c),
            swKind: kindDisplayLabel(model, c.kind),
            hwName: c.owner && model.elements[c.owner] ? displayNameOf(model.elements[c.owner]) : 'Execution environment',
            relation: 'Runs in',
        });
    }
    deploymentRows.sort((a, b) => a.swName.localeCompare(b.swName));

    const deploymentDiagram = (model.diagrams ?? []).find(d => {
        if (!['ibd', 'bdd', 'general'].includes(d.diagramType)) return false;
        const meta = `${d.diagramType ?? ''} ${d.viewpointId ?? ''} ${d.name ?? ''}`.toLowerCase();
        if (!meta.includes('deploy') && !meta.includes('realization') && !meta.includes('compute')) return false;
        if (membership?.home) {
            const vh = homeOfView(d, membership);
            if (vh && scopeIds.has(vh)) return true;
        }
        return d.elementIds?.some(nid => scopeIds.has(nid)) ?? false;
    }) ?? null;

    // 8. Containment / Segregation (IEC 62304 safety-class boundaries, containment elements, or software items carrying safetyClass)
    const containmentItems: MemoElement[] = [];
    const seenCont = new Set<string>();
    for (const id of subtreeIds) {
        const c = model.elements[id];
        if (!c || seenCont.has(c.id)) continue;
        const k = c.kind.toLowerCase();
        const hasSafetyClass = Boolean(c.attributes?.safetyClass || c.attributes?.softwareSafetyClass || c.attributes?.segregation);
        if (
            k.includes('segregat')
            || k.includes('contain')
            || k.includes('partition')
            || (isSwBucket(classifyBucket(model, c)) && hasSafetyClass)
        ) {
            seenCont.add(c.id);
            containmentItems.push(c);
        }
    }
    containmentItems.sort((a, b) => displayNameOf(a).localeCompare(displayNameOf(b)));

    const containmentDiagram = (model.diagrams ?? []).find(d => {
        if (!['ibd', 'bdd', 'general'].includes(d.diagramType)) return false;
        const meta = `${d.diagramType ?? ''} ${d.viewpointId ?? ''} ${d.name ?? ''}`.toLowerCase();
        if (!meta.includes('contain') && !meta.includes('segregat') && !meta.includes('partition') && !meta.includes('safety')) return false;
        if (membership?.home) {
            const vh = homeOfView(d, membership);
            if (vh && scopeIds.has(vh)) return true;
        }
        return d.elementIds?.some(nid => scopeIds.has(nid)) ?? false;
    }) ?? null;

    // 9. UI screens associated with this software system / subsystem
    const uiScreens: MemoElement[] = [];
    const seenUi = new Set<string>();
    for (const id of subtreeIds) {
        const c = model.elements[id];
        if (!c || seenUi.has(c.id)) continue;
        if (classifyBucket(model, c) === 'ui') {
            seenUi.add(c.id);
            uiScreens.push(c);
        }
    }
    for (const rel of model.relationships) {
        const otherId = scopeIds.has(rel.sourceId) ? rel.targetId : scopeIds.has(rel.targetId) ? rel.sourceId : null;
        if (!otherId || seenUi.has(otherId)) continue;
        const c = model.elements[otherId];
        if (c && classifyBucket(model, c) === 'ui') {
            seenUi.add(c.id);
            uiScreens.push(c);
        }
    }
    uiScreens.sort((a, b) => displayNameOf(a).localeCompare(displayNameOf(b)));

    return {
        modules,
        directBreakdown,
        blockDiagram,
        interfaces,
        sbomRows,
        soupItems,
        cybersecurityItems,
        deploymentRows,
        deploymentDiagram,
        containmentItems,
        containmentDiagram,
        uiScreens,
    };
}

// ─── View References (All diagrams where this element is referenced/used) ────

export function exploreViewReferences(model: MemoModelDTO, nodeId: string): DiagramDTO[] {
    const el = model.elements[nodeId];
    if (!el) return [];
    const defId = drillTarget(model, nodeId) ?? nodeId;
    const membership = model.workspaceMembership;
    const root = membership?.workspaces.find(w => w.scope !== 'virtual' && (w.root === nodeId || w.root === defId))?.root;
    // A system lists diagrams at their canonical home. A part lists direct references.
    if (root && membership?.home) {
        return (model.diagrams ?? []).filter(d => homeOfView(d, membership) === root)
            .sort((a, b) => (a.name || a.id).localeCompare(b.name || b.id));
    }
    const defOf = model.workspaceMembership?.definitionOf ?? {};
    const scopeIds = new Set<string>([nodeId, defId]);
    for (const [u, d] of Object.entries(defOf)) {
        if (d === defId) scopeIds.add(u);
    }
    return (model.diagrams ?? [])
        .filter(d => Boolean(d.elementIds?.some(eid => scopeIds.has(eid))))
        .sort((a, b) => (a.name || a.id).localeCompare(b.name || b.id));
}

// ─── Interfaces for Any Node ─────────────────────────────────────────────────

export function exploreInterfaces(model: MemoModelDTO, nodeId: string): ExploreInterfaceItem[] {
    const el = model.elements[nodeId];
    if (!el) return [];
    const defId = drillTarget(model, nodeId) ?? nodeId;
    const scopeIds = new Set<string>([nodeId, defId]);

    const ports = Object.values(model.elements).filter(
        candidate => (candidate.construct === 'port' || candidate.kind.toLowerCase().includes('port'))
            && (candidate.owner === nodeId || candidate.owner === defId),
    );
    for (const p of ports) scopeIds.add(p.id);

    const results: ExploreInterfaceItem[] = [];
    const seenKeys = new Set<string>();

    const reqsFor = (id: string): string[] => {
        const ids = new Set<string>();
        for (const rel of model.relationships) {
            const other = rel.sourceId === id ? rel.targetId : rel.targetId === id ? rel.sourceId : null;
            if (!other) continue;
            const otherEl = model.elements[other];
            if (otherEl && otherEl.kind.toLowerCase().includes('requirement')) ids.add(other);
        }
        return [...ids];
    };

    const interfaceRelTypes = new Set(['connectsTo', 'flowsTo', 'interface', 'bindsTo', 'connectedTo', 'exchanges', 'flow', 'logicalConnector']);
    for (const rel of model.relationships) {
        const isInterfaceRel = interfaceRelTypes.has(rel.type)
            || rel.type.toLowerCase().includes('connect')
            || rel.type.toLowerCase().includes('flow')
            || rel.type.toLowerCase().includes('interface');
        if (!isInterfaceRel) continue;

        const fromHere = scopeIds.has(rel.sourceId);
        const toHere = scopeIds.has(rel.targetId);
        if (!fromHere && !toHere) continue;
        if (fromHere && toHere) continue;

        const localId = fromHere ? rel.sourceId : rel.targetId;
        const peerId = fromHere ? rel.targetId : rel.sourceId;
        const localEl = model.elements[localId];
        const peerEl = model.elements[peerId];
        if (!peerEl) continue;

        const peerOwner = peerEl.owner && model.elements[peerEl.owner] && model.elements[peerEl.owner].construct === 'part'
            ? model.elements[peerEl.owner]
            : peerEl;

        const key = `${localId}:${peerId}:${rel.type}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);

        const flowLabel = rel.attributes?.itemType ?? rel.attributes?.label;
        results.push({
            id: rel.id || key,
            name: localEl && localEl.id !== nodeId && localEl.id !== defId ? displayNameOf(localEl) : (flowLabel || `${displayNameOf(el)} ↔ ${displayNameOf(peerOwner)}`),
            direction: fromHere ? 'out' : 'in',
            portType: localEl?.attributes?.portType ?? localEl?.kind,
            peerId: peerOwner.id,
            peerName: displayNameOf(peerOwner),
            flowItem: flowLabel || (rel.type !== 'connectsTo' ? rel.type : undefined),
            relationType: rel.type,
            requirementIds: [...new Set([...reqsFor(localId), ...reqsFor(peerId)])],
        });
    }

    for (const port of ports) {
        const portName = displayNameOf(port);
        if (results.some(r => r.name === portName)) continue;
        results.push({
            id: port.id,
            name: portName,
            direction: port.attributes?.direction,
            portType: kindDisplayLabel(model, port.kind) || port.kind,
            relationType: 'port',
            requirementIds: reqsFor(port.id),
        });
    }

    return results.sort((a, b) => a.name.localeCompare(b.name));
}

// ─── Diagrams Grouped by Viewpoint (uses `homeOfView` at SoS/System level) ──

function viewKindLabel(diagram: DiagramDTO): ExploreViewItem['kindLabel'] {
    const t = diagram.diagramType.toLowerCase();
    if (t.includes('seq')) return 'Sequence';
    if (diagram.viewKind === 'grid' && !diagram.matrix && !['alloc', 'fmea', 'trace'].includes(t)) return 'Table';
    if (diagram.matrix || diagram.viewKind === 'grid') return 'Matrix';
    return 'Diagram';
}

export function exploreViews(model: MemoModelDTO, nodeId: string): ExploreViewItem[] {
    const el = model.elements[nodeId];
    if (!el) return [];
    const bucket = classifyBucket(model, el);
    const defId = drillTarget(model, nodeId) ?? nodeId;
    const vpLabels = new Map((model.viewpoints ?? []).map(vp => [vp.id, vp.name || vp.id]));
    const membership = model.workspaceMembership;

    const matched: ExploreViewItem[] = [];

    if ((bucket === 'sos' || bucket === 'system') && membership?.home) {
        // Use canonical single-valued `homeOfView` so each System shows ITS OWN views and SoS shows SoS views
        for (const diagram of model.diagrams ?? []) {
            const viewHome = homeOfView(diagram, membership);
            if (viewHome !== nodeId && viewHome !== defId) continue;
            const vpId = diagram.viewpointId || '__model';
            matched.push({
                id: diagram.id,
                name: diagram.name || diagram.id,
                viewpointId: vpId,
                viewpointLabel: vpLabels.get(vpId) ?? (vpId === '__model' ? 'General' : vpId),
                diagramType: diagram.diagramType,
                kindLabel: viewKindLabel(diagram),
                elementCount: diagram.elementIds?.length ?? 0,
            });
        }
    } else {
        const subtree = new Set(definitionSubtree(model, defId));
        subtree.add(nodeId);
        subtree.add(defId);
        for (const diagram of model.diagrams ?? []) {
            const ids = diagram.elementIds ?? [];
            if (!ids.some(id => subtree.has(id))) continue;
            const vpId = diagram.viewpointId || '__model';
            matched.push({
                id: diagram.id,
                name: diagram.name || diagram.id,
                viewpointId: vpId,
                viewpointLabel: vpLabels.get(vpId) ?? (vpId === '__model' ? 'General' : vpId),
                diagramType: diagram.diagramType,
                kindLabel: viewKindLabel(diagram),
                elementCount: ids.length,
            });
        }
    }

    return matched.sort((a, b) => a.name.localeCompare(b.name));
}

export function groupViewsByViewpoint(views: readonly ExploreViewItem[]): ExploreViewpointGroup[] {
    const groups = new Map<string, ExploreViewpointGroup>();
    for (const v of views) {
        let g = groups.get(v.viewpointId);
        if (!g) {
            g = { viewpointId: v.viewpointId, viewpointLabel: v.viewpointLabel, views: [] };
            groups.set(v.viewpointId, g);
        }
        g.views.push(v);
    }
    return [...groups.values()].sort((a, b) => a.viewpointLabel.localeCompare(b.viewpointLabel));
}

// ─── Assurance & Traces ──────────────────────────────────────────────────────

export function exploreAssurance(
    model: MemoModelDTO,
    nodeId: string,
    validation: ValidationResult | null,
    dhfDocs: readonly DhfDoc[],
): ExploreAssuranceSummary {
    const el = model.elements[nodeId];
    const bucket = el ? classifyBucket(model, el) : 'other';
    const defId = drillTarget(model, nodeId) ?? nodeId;
    const subtree = new Set(definitionSubtree(model, defId));
    subtree.add(nodeId);
    subtree.add(defId);

    // At SoS/System level, scope by canonical home; at Node level, expand 2 hops across relationships
    const scoped = new Set<string>(subtree);
    if ((bucket === 'sos' || bucket === 'system') && model.workspaceMembership?.home) {
        for (const [id, homeRoot] of Object.entries(model.workspaceMembership.home)) {
            if (homeRoot === nodeId || homeRoot === defId) scoped.add(id);
        }
    } else {
        const expand = () => {
            const added: string[] = [];
            for (const rel of model.relationships) {
                if (scoped.has(rel.sourceId) && !scoped.has(rel.targetId)) added.push(rel.targetId);
                if (scoped.has(rel.targetId) && !scoped.has(rel.sourceId)) added.push(rel.sourceId);
            }
            for (const id of added) scoped.add(id);
        };
        expand();
        expand();
    }

    const userNeeds: MemoElement[] = [];
    const systemRequirements: MemoElement[] = [];
    const softwareRequirements: MemoElement[] = [];
    const hardwareRequirements: MemoElement[] = [];
    const riskItems: MemoElement[] = [];
    const hazards: MemoElement[] = [];
    const riskControls: MemoElement[] = [];
    const requirements: MemoElement[] = [];
    const verifications: MemoElement[] = [];
    const soupItems: MemoElement[] = [];

    for (const id of scoped) {
        const candidate = model.elements[id];
        if (!candidate) continue;
        const k = candidate.kind.toLowerCase();
        const pkg = candidate.id.toLowerCase();
        const reqType = (candidate.attributes?.requirementType ?? '').toLowerCase();
        const specDomain = `${candidate.attributes?.specificationDomain ?? ''} ${candidate.attributes?.sourceFolder ?? ''}`.toLowerCase();
        const shortCode = (candidate.displayId ?? candidate.shortId ?? '').toLowerCase();
        const isRequirement = k.includes('requirement') || conformsAny(candidate.kind, ['Requirement', 'MemoRequirement', 'SecurityRequirement'], model);

        if (k.includes('userneed') || k === 'need' || conformsAny(candidate.kind, ['Need', 'MemoNeed'], model)) {
            userNeeds.push(candidate);
            requirements.push(candidate);
        } else if (isRequirement) {
            if (
                reqType.includes('software')
                || reqType.includes('soup')
                || k.includes('softwarerequirement')
                || k.includes('swrequirement')
                || k.includes('soup')
                || specDomain.includes('software')
                || specDomain.includes('soup')
                || pkg.includes('software')
                || pkg.includes('soup')
                || shortCode.startsWith('soup')
                || shortCode.startsWith('sw-')
                || shortCode.startsWith('srs-')
            ) {
                softwareRequirements.push(candidate);
            } else if (
                reqType.includes('hardware')
                || k.includes('hardwarerequirement')
                || k.includes('hwrequirement')
                || specDomain.includes('hardware')
                || pkg.includes('hardware')
                || shortCode.startsWith('hw-')
                || shortCode.startsWith('hrs-')
            ) {
                hardwareRequirements.push(candidate);
            } else {
                systemRequirements.push(candidate);
            }
            requirements.push(candidate);
        } else if (k.includes('soup') || k.includes('thirdpartysoftware')) {
            soupItems.push(candidate);
        } else if (k.includes('hazard') || k.includes('harm') || k.includes('failuremode') || k.includes('sequenceofevents')) {
            hazards.push(candidate);
            riskItems.push(candidate);
        } else if (k.includes('riskcontrol') || k.includes('mitigation')) {
            riskControls.push(candidate);
            riskItems.push(candidate);
        } else if (k.includes('verification') || k.includes('validation') || k.includes('testcase') || k.includes('testrun') || k.includes('test')) {
            verifications.push(candidate);
        }
    }

    const relsByNode = new Map<string, MemoRelationship[]>();
    for (const rel of model.relationships) {
        relsByNode.set(rel.sourceId, [...(relsByNode.get(rel.sourceId) ?? []), rel]);
        relsByNode.set(rel.targetId, [...(relsByNode.get(rel.targetId) ?? []), rel]);
    }

    const labelOf = (item: MemoElement) => item.displayId ? `${item.displayId} ${displayNameOf(item)}` : displayNameOf(item);
    const traceRows: ExploreTraceRow[] = [];

    for (const req of requirements.slice(0, 50)) {
        const edges = relsByNode.get(req.id) ?? [];
        let upstream: MemoElement | undefined;
        let downstream: MemoElement | undefined;
        for (const edge of edges) {
            const otherId = edge.sourceId === req.id ? edge.targetId : edge.sourceId;
            const other = model.elements[otherId];
            if (!other) continue;
            const ok = other.kind.toLowerCase();
            if (!upstream && (ok.includes('need') || ok.includes('hazard') || ok.includes('riskcontrol'))) {
                upstream = other;
            }
            if (!downstream && (ok.includes('verification') || ok.includes('validation') || ok.includes('test'))) {
                downstream = other;
            }
        }
        traceRows.push({
            id: req.id,
            needOrHazard: upstream ? { id: upstream.id, label: labelOf(upstream), kind: upstream.kind } : undefined,
            requirement: { id: req.id, label: labelOf(req), kind: req.kind },
            verification: downstream
                ? { id: downstream.id, label: labelOf(downstream), kind: downstream.kind, status: downstream.attributes?.status }
                : undefined,
        });
    }

    const documents = dhfDocs.filter(doc => {
        if (bucket === 'sos') return !doc.systemId || doc.systemId === nodeId || doc.systemId === defId;
        if (bucket === 'system') return doc.systemId === nodeId || doc.systemId === defId;
        return doc.systemId === nodeId || doc.systemId === defId;
    });

    const diagnostics = (validation?.violations ?? []).filter(v => !v.elementId || scoped.has(v.elementId));
    const errorCount = diagnostics.filter(v => v.severity === 'error').length;
    const warningCount = diagnostics.filter(v => v.severity === 'warning').length;

    const byName = (a: MemoElement, b: MemoElement) => displayNameOf(a).localeCompare(displayNameOf(b));

    return {
        traceRows,
        userNeeds: userNeeds.sort(byName),
        systemRequirements: systemRequirements.sort(byName),
        softwareRequirements: softwareRequirements.sort(byName),
        hardwareRequirements: hardwareRequirements.sort(byName),
        riskItems: riskItems.sort(byName),
        hazards: hazards.sort(byName),
        riskControls: riskControls.sort(byName),
        requirements: requirements.sort(byName),
        verifications: verifications.sort(byName),
        soupItems: soupItems.sort(byName),
        documents,
        violationCount: diagnostics.length,
        errorCount,
        warningCount,
    };
}

// ─── Operational Layer (SoS / System level) ──────────────────────────────────

export function exploreOperational(model: MemoModelDTO, scopeRoot: string | null): ExploreOperationalData {
    const home = model.workspaceMembership?.home;
    const inScope = (el: MemoElement) => {
        if (!scopeRoot || !home) return true;
        return home[el.id] === scopeRoot || !home[el.id];
    };

    const all = Object.values(model.elements).filter(inScope);
    const workflows = all
        .filter(el => conformsAny(el.kind, ['Workflow', 'ClinicalWorkflow', 'OperationalWorkflow'], model) || el.kind.toLowerCase().includes('workflow'))
        .sort((a, b) => displayNameOf(a).localeCompare(displayNameOf(b)));

    const useCases = all
        .filter(el => conformsAny(el.kind, ['UseCase', 'ClinicalUseCase', 'OperationalUseCase'], model) || el.kind.toLowerCase().includes('usecase'))
        .sort((a, b) => displayNameOf(a).localeCompare(displayNameOf(b)));

    const scenarioElements = all
        .filter(el => conformsAny(el.kind, ['Scenario'], model) || el.kind.toLowerCase().includes('scenario'))
        .sort((a, b) => displayNameOf(a).localeCompare(displayNameOf(b)));

    const toScenario = (sc: MemoElement): ExploreOperationalScenario => {
        const lower = `${sc.name} ${sc.kind} ${sc.attributes?.category ?? ''} ${sc.attributes?.scenarioType ?? ''}`.toLowerCase();
        const isException = lower.includes('exception') || lower.includes('loss') || lower.includes('fault')
            || lower.includes('alarm') || lower.includes('error') || lower.includes('fail') || lower.includes('abort');
        const childSteps = operationalChildren(model, sc.id);
        const steps = childSteps.length > 0
            ? childSteps.map((st, idx) => ({ id: st.id, index: idx + 1, name: displayNameOf(st) }))
            : (sc.doc ?? '')
                .split(/\r?\n/)
                .map(l => l.trim())
                .filter(l => /^\d+\./.test(l))
                .map((l, idx) => ({ id: `${sc.id}-step-${idx}`, index: idx + 1, name: l.replace(/^\d+\.\s*/, '') }));

        return {
            id: sc.id,
            name: displayNameOf(sc),
            shortId: sc.displayId ?? sc.shortId,
            doc: sc.doc ? firstSentence(sc.doc, '') : undefined,
            tone: isException ? 'exception' : 'routine',
            steps,
        };
    };

    const allScenarios = scenarioElements.map(toScenario);
    const primaryWorkflow = workflows[0];
    const activityElements = primaryWorkflow
        ? operationalChildren(model, primaryWorkflow.id)
        : all.filter(el => conformsAny(el.kind, ['UserActivity', 'ScenarioStep'], model) || el.kind.toLowerCase().includes('activity'));

    const scenariosByActivity: Record<string, ExploreOperationalScenario[]> = {};
    const activities: ExploreOperationalStep[] = activityElements.map((act, idx) => {
        const childScenarios = operationalChildren(model, act.id)
            .filter(c => scenarioElements.some(s => s.id === c.id))
            .map(toScenario);
        for (const rel of model.relationships) {
            const otherId = rel.sourceId === act.id ? rel.targetId : rel.targetId === act.id ? rel.sourceId : null;
            if (!otherId) continue;
            const sc = allScenarios.find(s => s.id === otherId);
            if (sc && !childScenarios.some(c => c.id === sc.id)) childScenarios.push(sc);
        }
        scenariosByActivity[act.id] = childScenarios;
        return {
            id: act.id,
            index: idx + 1,
            code: act.displayId ?? act.shortId ?? `1.${idx + 1}`,
            name: displayNameOf(act),
            doc: act.doc ? firstSentence(act.doc, '') : undefined,
            kind: act.kind,
            scenarioCount: childScenarios.length,
        };
    });

    return { workflows, useCases, activities, scenariosByActivity, allScenarios };
}

/** Compact SoS → Systems → Logical Subsystems/Components hierarchy tree (strictly Logical, zero mixed layers). */
export function buildFullHierarchyTree(model: MemoModelDTO, maxDepth = 4): ExploreHierarchyTreeNode[] {
    const roots = exploreRoots(model);
    const build = (id: string, depth: number, visited: Set<string>): ExploreHierarchyTreeNode | null => {
        const el = model.elements[id];
        if (!el || visited.has(id)) return null;
        const nextVisited = new Set(visited);
        nextVisited.add(id);
        const defId = drillTarget(model, id);
        if (defId) nextVisited.add(defId);

        const bucket = classifyBucket(model, el);
        const tier = classifyTier(model, el);
        let childIds: string[] = [];
        if (depth < maxDepth) {
            if (bucket === 'sos') childIds = exploreSoSSystems(model, id).map(c => c.targetId);
            else if (bucket === 'system') childIds = exploreSystemArchitecture(model, id).logical.map(c => c.targetId);
            else childIds = exploreDirectChildren(model, id).items.map(c => c.targetId);
        }

        return {
            id: el.id,
            name: displayNameOf(el),
            kindLabel: kindDisplayLabel(model, el.kind) || el.kind,
            tier,
            children: childIds
                .map(cid => build(cid, depth + 1, nextVisited))
                .filter((n): n is ExploreHierarchyTreeNode => n !== null),
        };
    };

    return roots
        .map(r => build(r.targetId, 0, new Set()))
        .filter((n): n is ExploreHierarchyTreeNode => n !== null);
}
