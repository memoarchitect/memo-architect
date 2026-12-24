// ─── Nested System Explorer (/nested-system-explorer) ────────────────────────
//
// Dedicated infinite-depth drill-down IBD explorer:
//   - System selector (System of Systems or any concrete system)
//   - Discipline filter (All, Logical, Hardware, Software) to drill down HW/SW separately
//   - Left: nested hierarchy tree (ExplorerTreeRow + ExplorerElementIdentity)
//   - Center: interactive ReactFlow IBD for the focused block with breadcrumbs & drill-down
//   - Right: Properties drawer (Description, Properties, Relations) on click/double-click
// ─────────────────────────────────────────────────────────────────────────────

import { useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    ReactFlow,
    ReactFlowProvider,
    Background,
    Controls,
    MiniMap,
    MarkerType,
    Handle,
    Position,
    type Node as RFNode,
    type Edge as RFEdge,
    type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { type MemoElement, type MemoModelDTO } from '@engine/browser';
import { useModelStore, getRegistries } from '../store/model-store';
import { PageEmpty, PageFrame } from '../components/ui/PageFrame';
import { SearchField, Segmented } from '../components/ui/Controls';
import { SystemSelect } from '../components/ui/SystemSelect';
import { ExplorerTreeRow } from '../components/ExplorerTreeRow';
import { ExplorerElementIdentity } from '../components/ExplorerElementIdentity';
import { elementColor } from '../lib/element-colors';
import { ontologyKindOf } from '../lib/element-presentation';
import { ontologyLabel } from '../lib/ontology-labels';
import { elementUrl } from '../router';
import { COLOR, FONT } from '../styles/tokens';

type DisciplineFilter = 'all' | 'logical' | 'hardware' | 'software';
type InspectorTab = 'description' | 'properties' | 'relations';

const NON_STRUCTURAL_KINDS = new Set([
    'Port', 'ItemFlow', 'Flow', 'Requirement', 'Need', 'VerificationCase', 'TestStep',
    'Hazard', 'Harm', 'HazardousSituation', 'Risk', 'RiskControlMeasure', 'FailureMode',
    'Threat', 'Vulnerability', 'UseCase', 'Scenario', 'Workflow', 'Function',
    'SystemFunction', 'LogicalFunction', 'SoftwareFunction', 'HardwareFunction',
    'OperationalActivity', 'ClinicalActivity', 'State', 'StateMachine', 'BehaviorTree',
    'GlossaryTerm', 'Abbreviation', 'Standard', 'StandardClause',
]);

function isStructuralCandidate(el: MemoElement, ontologyKind: string): boolean {
    if (el.construct === 'package' || el.construct === 'port' || el.construct === 'action' || el.construct === 'state' || el.construct === 'requirement') {
        return false;
    }
    if (NON_STRUCTURAL_KINDS.has(ontologyKind) || NON_STRUCTURAL_KINDS.has(el.kind)) return false;
    if (/Port$|Requirement$|Need$|Hazard$|Risk$|Threat$|Function$|State$|Case$|Step$|Activity$|Flow$|Item$/i.test(ontologyKind)) {
        return false;
    }
    return true;
}

function disciplineOf(el: MemoElement, ontologyKind: string): Exclude<DisciplineFilter, 'all'> {
    const layer = (el.layer ?? '').toLowerCase();
    const k = `${ontologyKind} ${el.kind}`.toLowerCase();
    if (layer.includes('hardware') || layer.includes('physical') || /(hardware|physical|board|pcb|assembly|mechanical|electrical|sensor|actuator|node|enclosure|cable|connector|power)/.test(k)) {
        return 'hardware';
    }
    if (layer.includes('software') || /(software|firmware|module|service|process|runtime|ros|daemon|library|soup|driver|app|ui|screen|package)/.test(k)) {
        return 'software';
    }
    return 'logical';
}

interface HierarchyIndex {
    childrenById: Map<string, MemoElement[]>;
    parentById: Map<string, string>;
    descendantIdsById: Map<string, Set<string>>;
    ontologyKindById: Map<string, string>;
}

function buildHierarchyIndex(model: MemoModelDTO, discipline: DisciplineFilter): HierarchyIndex {
    const registries = getRegistries(model);
    const defOf = model.workspaceMembership?.definitionOf ?? {};
    const home = model.workspaceMembership?.home ?? {};
    const ontologyKindById = new Map<string, string>();
    const rawChildren = new Map<string, Set<string>>();

    const addEdge = (parentId: string, childId: string) => {
        if (!parentId || !childId || parentId === childId) return;
        const parent = model.elements[parentId];
        const child = model.elements[childId];
        if (!parent || !child) return;
        const childKind = ontologyKindById.get(childId) ?? ontologyKindOf(model, registries, child.kind) ?? child.kind;
        ontologyKindById.set(childId, childKind);
        if (!isStructuralCandidate(child, childKind)) return;
        let set = rawChildren.get(parentId);
        if (!set) rawChildren.set(parentId, set = new Set());
        set.add(childId);
    };

    for (const el of Object.values(model.elements)) {
        const ok = ontologyKindOf(model, registries, el.kind) || el.kind;
        ontologyKindById.set(el.id, ok);
        if (el.owner && model.elements[el.owner]) {
            addEdge(el.owner, el.id);
        }
    }

    for (const rel of model.relationships) {
        const t = rel.type.toLowerCase();
        if (t === 'composes' || t === 'contains' || t === 'containspart' || t === 'realizedby' || t === 'realizedbyrosnodegroup') {
            addEdge(rel.sourceId, rel.targetId);
        } else if (t === 'deployedon') {
            addEdge(rel.targetId, rel.sourceId);
        } else if (t === 'deploysto') {
            addEdge(rel.sourceId, rel.targetId);
        }
    }

    // Bridge System / SystemOfSystems definitions to their primary structural usage (where constituent parts live)
    // and attach top-level HardwareSystem / SoftwareSystem roots belonging to each workspace.
    const usagesByDef = new Map<string, string[]>();
    for (const el of Object.values(model.elements)) {
        const d = defOf[el.id] ?? el.typedBy;
        if (d && d !== el.id && model.elements[d]) {
            const list = usagesByDef.get(d) ?? [];
            list.push(el.id);
            usagesByDef.set(d, list);
        }
    }
    const wsRoots = new Set((model.workspaceMembership?.workspaces ?? []).map(w => w.root));
    for (const rootId of wsRoots) {
        const usages = usagesByDef.get(rootId) ?? [];
        if (usages.length > 0 && (rawChildren.get(rootId)?.size ?? 0) === 0) {
            // Pull children from the richest usage (most owned/composed sub-parts) onto the workspace root.
            const sorted = [...usages].sort((a, b) => (rawChildren.get(b)?.size ?? 0) - (rawChildren.get(a)?.size ?? 0));
            for (const u of sorted) {
                for (const kid of rawChildren.get(u) ?? []) {
                    addEdge(rootId, kid);
                }
            }
        }
    }

    // Attach top-level HardwareSystem / SoftwareSystem roots to their home workspace so HW/SW drill-down
    // is always reachable directly under each System and System of Systems.
    const hasStructuralParent = new Set<string>();
    for (const kids of rawChildren.values()) {
        for (const k of kids) hasStructuralParent.add(k);
    }
    for (const el of Object.values(model.elements)) {
        const ok = ontologyKindById.get(el.id) ?? el.kind;
        if (ok !== 'HardwareSystem' && ok !== 'SoftwareSystem') continue;
        const h = home[el.id];
        if (!h || !wsRoots.has(h) || h === el.id) continue;
        if (!hasStructuralParent.has(el.id)) {
            addEdge(h, el.id);
        } else {
            // Also attach under its home system if its only parent is in another workspace (e.g. SoS SoftwareSystem).
            const parentInSameHome = [...rawChildren.entries()].some(([p, kids]) => kids.has(el.id) && (p === h || home[p] === h));
            if (!parentInSameHome) addEdge(h, el.id);
        }
    }

    // Resolve effective children (falling through from a usage to its definition, or from a definition to its richest usage).
    const effectiveChildrenIds = (id: string, seen = new Set<string>()): string[] => {
        if (seen.has(id)) return [];
        seen.add(id);
        const direct = [...(rawChildren.get(id) ?? [])];
        if (direct.length > 0) return direct;
        const defId = defOf[id] ?? model.elements[id]?.typedBy;
        if (defId && defId !== id && model.elements[defId]) {
            const defKids = effectiveChildrenIds(defId, seen);
            if (defKids.length > 0) return defKids;
        }
        const usages = usagesByDef.get(id) ?? [];
        if (usages.length > 0) {
            const best = [...usages].sort((a, b) => (rawChildren.get(b)?.size ?? 0) - (rawChildren.get(a)?.size ?? 0))[0];
            if (best && !seen.has(best)) return effectiveChildrenIds(best, seen);
        }
        return [];
    };

    // Memoize whether a node (or any descendant) matches the chosen discipline.
    const matchesCache = new Map<string, boolean>();
    const matchesDiscipline = (id: string, stack = new Set<string>()): boolean => {
        if (discipline === 'all') return true;
        if (matchesCache.has(id)) return matchesCache.get(id)!;
        if (stack.has(id)) return false;
        stack.add(id);
        const el = model.elements[id];
        if (!el) return false;
        const ok = ontologyKindById.get(id) ?? el.kind;
        if (disciplineOf(el, ok) === discipline) {
            matchesCache.set(id, true);
            return true;
        }
        const kids = effectiveChildrenIds(id);
        const anyKid = kids.some(kid => matchesDiscipline(kid, stack));
        matchesCache.set(id, anyKid);
        return anyKid;
    };

    const childrenById = new Map<string, MemoElement[]>();
    const parentById = new Map<string, string>();
    const descendantIdsById = new Map<string, Set<string>>();

    for (const el of Object.values(model.elements)) {
        const kids = effectiveChildrenIds(el.id)
            .filter(kidId => matchesDiscipline(kidId))
            .map(kidId => model.elements[kidId])
            .filter((k): k is MemoElement => Boolean(k))
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        if (kids.length > 0) {
            childrenById.set(el.id, kids);
            for (const kid of kids) {
                if (!parentById.has(kid.id)) parentById.set(kid.id, el.id);
            }
        }
    }

    const collectDescendants = (id: string, stack = new Set<string>()): Set<string> => {
        const cached = descendantIdsById.get(id);
        if (cached) return cached;
        const out = new Set<string>([id]);
        if (stack.has(id)) return out;
        stack.add(id);
        for (const kid of childrenById.get(id) ?? []) {
            for (const d of collectDescendants(kid.id, stack)) out.add(d);
        }
        descendantIdsById.set(id, out);
        return out;
    };

    for (const id of childrenById.keys()) collectDescendants(id);

    return { childrenById, parentById, descendantIdsById, ontologyKindById };
}

interface NestedBlockNodeData extends Record<string, unknown> {
    element: MemoElement;
    kindLabel: string;
    color: string;
    childCount: number;
    viewCount: number;
    selected: boolean;
    onDrillDown: (id: string) => void;
    onOpenViews: (id: string) => void;
}

function NestedBlockNode({ data }: NodeProps<RFNode<NestedBlockNodeData>>) {
    const { element, kindLabel, color, childCount, viewCount, selected, onDrillDown, onOpenViews } = data;
    const displayId = element.shortId ?? String(element.attributes?.providedId ?? '');
    return (
        <div
            style={{
                width: 240,
                borderRadius: 10,
                background: '#FFFFFF',
                border: selected ? `2px solid ${COLOR.accent}` : `1.5px solid ${color}88`,
                boxShadow: selected
                    ? '0 0 0 3px rgba(45, 212, 168, 0.22), 0 4px 14px rgba(15, 23, 42, 0.1)'
                    : '0 2px 8px rgba(15, 23, 42, 0.06)',
                overflow: 'hidden',
                fontFamily: 'inherit',
            }}
        >
            <Handle type="target" position={Position.Left} style={{ background: color, width: 8, height: 8, border: '2px solid #fff' }} />
            <Handle type="source" position={Position.Right} style={{ background: color, width: 8, height: 8, border: '2px solid #fff' }} />
            <Handle type="target" position={Position.Top} id="top" style={{ background: color, width: 8, height: 8, border: '2px solid #fff' }} />
            <Handle type="source" position={Position.Bottom} id="bottom" style={{ background: color, width: 8, height: 8, border: '2px solid #fff' }} />

            <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 6,
                padding: '6px 10px',
                background: `${color}16`,
                borderBottom: `1px solid ${color}30`,
            }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
                    <span style={{ width: 8, height: 8, borderRadius: 999, background: color, flexShrink: 0 }} />
                    <span style={{ fontSize: 10.5, fontWeight: 700, color: COLOR.secondary, textTransform: 'uppercase', letterSpacing: '0.03em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {kindLabel}
                    </span>
                </span>
                {displayId && (
                    <span style={{ fontSize: 10.5, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', color: COLOR.muted, flexShrink: 0 }}>
                        {displayId}
                    </span>
                )}
            </div>

            <div style={{ padding: '10px 10px 8px' }}>
                <div style={{ fontSize: 13.5, fontWeight: 650, color: COLOR.primary, lineHeight: 1.35, overflowWrap: 'anywhere' }}>
                    {element.name}
                </div>
                {element.doc && (
                    <div style={{
                        marginTop: 4, fontSize: 11.5, color: COLOR.muted, lineHeight: 1.4,
                        display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
                    }}>
                        {element.doc}
                    </div>
                )}
            </div>

            <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 6,
                padding: '6px 10px',
                borderTop: `1px solid ${COLOR.borderLight}`,
                background: '#FAFBFD',
            }}>
                {childCount > 0 ? (
                    <button
                        type="button"
                        onClick={e => { e.stopPropagation(); onDrillDown(element.id); }}
                        style={{
                            display: 'inline-flex', alignItems: 'center', gap: 4,
                            border: `1px solid ${color}66`, borderRadius: 999,
                            background: `${color}12`, color: COLOR.primary,
                            fontSize: 11, fontWeight: 600, padding: '2px 9px', cursor: 'pointer',
                        }}
                    >
                        <span>Drill down ({childCount})</span>
                        <span aria-hidden>↘</span>
                    </button>
                ) : (
                    <span style={{ fontSize: 11, color: COLOR.faint }}>Leaf part</span>
                )}
                {viewCount > 0 && (
                    <button
                        type="button"
                        onClick={e => { e.stopPropagation(); onOpenViews(element.id); }}
                        title={`${viewCount} diagram${viewCount === 1 ? '' : 's'} show this element`}
                        style={{
                            border: `1px solid ${COLOR.border}`, borderRadius: 999,
                            background: '#FFFFFF', color: COLOR.secondary,
                            fontSize: 10.5, fontWeight: 600, padding: '2px 7px', cursor: 'pointer',
                        }}
                    >
                        ↗ {viewCount}
                    </button>
                )}
            </div>
        </div>
    );
}

const NODE_TYPES = { nestedBlock: NestedBlockNode };

function NestedSystemExplorerInner() {
    const model = useModelStore(s => s.model);
    const storeWorkspace = useModelStore(s => s.workspace);
    const navigate = useNavigate();

    const [selectedSystemId, setSelectedSystemId] = useState<string>('');
    const [discipline, setDiscipline] = useState<DisciplineFilter>('all');
    const [drillPath, setDrillPath] = useState<string[]>([]);
    const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
    const [inspectorTab, setInspectorTab] = useState<InspectorTab>('description');
    const [treeSearch, setTreeSearch] = useState('');
    const [expandedTree, setExpandedTree] = useState<Set<string>>(() => new Set());
    const [collapsedRelGroups, setCollapsedRelGroups] = useState<Set<string>>(() => new Set());

    const systemChoicesList = useMemo(() => {
        const ws = model?.workspaceMembership?.workspaces ?? [];
        const sos = ws
            .filter(w => w.scope === 'sos' && Boolean(model?.elements[w.root]))
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        const systems = ws
            .filter(w => w.scope === 'system' && Boolean(model?.elements[w.root]))
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        return [...sos, ...systems];
    }, [model]);

    const activeRootId = useMemo(() => {
        if (selectedSystemId && systemChoicesList.some(w => w.root === selectedSystemId)) return selectedSystemId;
        if (storeWorkspace && systemChoicesList.some(w => w.root === storeWorkspace)) return storeWorkspace;
        return systemChoicesList[0]?.root ?? '';
    }, [selectedSystemId, storeWorkspace, systemChoicesList]);

    const hierarchy = useMemo(
        () => (model ? buildHierarchyIndex(model, discipline) : null),
        [model, discipline],
    );

    // Current focus is the last element in drillPath, or activeRootId if at top.
    const validDrillPath = useMemo(() => {
        if (!activeRootId || !model) return [];
        const clean = drillPath.filter(id => Boolean(model.elements[id]));
        return clean.length > 0 && clean[0] === activeRootId ? clean : [activeRootId];
    }, [drillPath, activeRootId, model]);

    const focusId = validDrillPath[validDrillPath.length - 1] ?? activeRootId;
    const focusElement = model && focusId ? model.elements[focusId] : undefined;

    const viewsByElement = useMemo(() => {
        const map = new Map<string, { id: string; name: string }[]>();
        for (const d of model?.diagrams ?? []) {
            for (const eid of d.elementIds ?? []) {
                const list = map.get(eid) ?? [];
                list.push({ id: d.id, name: d.name });
                map.set(eid, list);
            }
        }
        return map;
    }, [model]);

    const drillInto = useCallback((targetId: string) => {
        setDrillPath(prev => {
            const base = prev.length > 0 && prev[0] === activeRootId ? prev : [activeRootId];
            const existingIdx = base.indexOf(targetId);
            if (existingIdx >= 0) return base.slice(0, existingIdx + 1);
            return [...base, targetId];
        });
        setSelectedElementId(targetId);
    }, [activeRootId]);

    const openDiagramFor = useCallback((elId: string) => {
        const list = viewsByElement.get(elId);
        if (!list || list.length === 0) return;
        const first = list[0];
        useModelStore.getState().selectDiagram(first.id);
        useModelStore.getState().setActiveView({ type: 'diagram', diagramId: first.id });
    }, [viewsByElement]);

    const openFullProfile = useCallback((el: MemoElement) => {
        useModelStore.getState().selectElement(el.id);
        useModelStore.getState().setActiveMode('catalog');
        useModelStore.getState().setActiveView({ type: 'element-detail', elementId: el.id });
        navigate(elementUrl(el));
    }, [navigate]);

    // Build ReactFlow nodes and edges for the current focused block's direct children.
    const { rfNodes, rfEdges, directChildren } = useMemo(() => {
        if (!model || !hierarchy || !focusId) {
            return { rfNodes: [] as RFNode<NestedBlockNodeData>[], rfEdges: [] as RFEdge[], directChildren: [] as MemoElement[] };
        }
        const kids = hierarchy.childrenById.get(focusId) ?? [];
        const cols = Math.max(1, Math.min(4, Math.ceil(Math.sqrt(kids.length))));
        const colWidth = 300;
        const rowHeight = 175;

        const nodes: RFNode<NestedBlockNodeData>[] = kids.map((child, idx) => {
            const col = idx % cols;
            const row = Math.floor(idx / cols);
            const ok = hierarchy.ontologyKindById.get(child.id) ?? child.kind;
            const childCount = (hierarchy.childrenById.get(child.id) ?? []).length;
            const viewCount = (viewsByElement.get(child.id) ?? []).length;
            return {
                id: child.id,
                type: 'nestedBlock',
                position: { x: 40 + col * colWidth, y: 40 + row * rowHeight },
                data: {
                    element: child,
                    kindLabel: ontologyLabel(model.registries, ok),
                    color: elementColor(child, model),
                    childCount,
                    viewCount,
                    selected: selectedElementId === child.id,
                    onDrillDown: drillInto,
                    onOpenViews: openDiagramFor,
                },
            };
        });

        // Map each descendant (and port owned by any descendant) back to its visible direct child bucket.
        const bucketOf = new Map<string, string>();
        for (const child of kids) {
            const desc = hierarchy.descendantIdsById.get(child.id) ?? new Set([child.id]);
            for (const d of desc) bucketOf.set(d, child.id);
        }
        for (const el of Object.values(model.elements)) {
            if (el.owner && bucketOf.has(el.owner) && !bucketOf.has(el.id)) {
                bucketOf.set(el.id, bucketOf.get(el.owner)!);
            }
        }

        const seenEdges = new Set<string>();
        const edges: RFEdge[] = [];
        for (const rel of model.relationships) {
            const src = bucketOf.get(rel.sourceId);
            const tgt = bucketOf.get(rel.targetId);
            if (!src || !tgt || src === tgt) continue;
            const key = `${src}|${tgt}|${rel.type}`;
            if (seenEdges.has(key)) continue;
            seenEdges.add(key);
            edges.push({
                id: key,
                source: src,
                target: tgt,
                label: rel.type.replace(/([A-Z])/g, ' $1').trim(),
                type: 'smoothstep',
                animated: rel.type.toLowerCase().includes('flow'),
                style: { stroke: '#64748B', strokeWidth: 1.6 },
                labelStyle: { fontSize: 10.5, fill: '#475569', fontWeight: 600 },
                labelBgStyle: { fill: '#FFFFFF', fillOpacity: 0.9 },
                markerEnd: { type: MarkerType.ArrowClosed, color: '#64748B', width: 14, height: 14 },
            });
        }

        return { rfNodes: nodes, rfEdges: edges, directChildren: kids };
    }, [model, hierarchy, focusId, selectedElementId, viewsByElement, drillInto, openDiagramFor]);

    if (!model) return <p role="status" style={{ padding: 24 }}>Loading nested system explorer…</p>;

    const inspectedEl = (selectedElementId && model.elements[selectedElementId]) || focusElement || null;
    const registries = getRegistries(model);

    const searchTerm = treeSearch.trim().toLowerCase();
    const toggleTreeExpand = (id: string) => {
        setExpandedTree(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id); else next.add(id);
            return next;
        });
    };

    const renderTreeBranch = (elId: string, depth: number, visited = new Set<string>()): React.ReactNode => {
        if (visited.has(elId) || !hierarchy) return null;
        const el = model.elements[elId];
        if (!el) return null;
        const nextVisited = new Set(visited);
        nextVisited.add(elId);
        const kids = hierarchy.childrenById.get(elId) ?? [];
        const matchesSelf = !searchTerm || `${el.shortId ?? ''} ${el.name} ${el.kind}`.toLowerCase().includes(searchTerm);
        const matchingKids = searchTerm
            ? kids.filter(k => {
                const desc = hierarchy.descendantIdsById.get(k.id) ?? new Set([k.id]);
                return [...desc].some(d => {
                    const del = model.elements[d];
                    return del && `${del.shortId ?? ''} ${del.name} ${del.kind}`.toLowerCase().includes(searchTerm);
                });
            })
            : kids;
        if (!matchesSelf && matchingKids.length === 0) return null;

        const isExpanded = depth === 0 || Boolean(searchTerm) || expandedTree.has(elId) || validDrillPath.includes(elId);
        const isFocused = focusId === elId;
        return (
            <div key={elId}>
                <ExplorerTreeRow
                    id={elId}
                    depth={depth}
                    hasChildren={kids.length > 0}
                    expanded={isExpanded}
                    selected={isFocused}
                    color={elementColor(el, model)}
                    count={kids.length > 0 ? kids.length : undefined}
                    label={<ExplorerElementIdentity element={el} selected={isFocused} />}
                    onToggle={kids.length > 0 ? () => toggleTreeExpand(elId) : undefined}
                    onClick={() => {
                        if (kids.length > 0) drillInto(elId);
                        else setSelectedElementId(elId);
                    }}
                />
                {isExpanded && matchingKids.map(kid => renderTreeBranch(kid.id, depth + 1, nextVisited))}
            </div>
        );
    };

    return (
        <div data-testid="nested-system-explorer-page" style={{ display: 'contents' }}>
            <PageFrame
                wide
                title="Nested System Explorer"
                tone={2}
                about="Infinitely drill down from top-level systems into logical, hardware, and software subsystems, boards, and modules with live internal connections and inline properties."
                tools={
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', width: '100%' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                            {systemChoicesList.length > 0 && (
                                <SystemSelect
                                    label="System"
                                    choices={systemChoicesList.map(w => ({
                                        key: w.root,
                                        value: w.root,
                                        label: w.name,
                                        depth: w.scope === 'sos' ? 0 : (systemChoicesList.some(x => x.scope === 'sos') ? 1 : 0),
                                    }))}
                                    value={activeRootId}
                                    onChange={next => {
                                        setSelectedSystemId(next);
                                        setDrillPath([next]);
                                        setSelectedElementId(next);
                                    }}
                                />
                            )}
                            <Segmented
                                label="Discipline"
                                options={[
                                    { value: 'all' as DisciplineFilter, label: 'All layers' },
                                    { value: 'logical' as DisciplineFilter, label: 'Logical' },
                                    { value: 'hardware' as DisciplineFilter, label: 'Hardware' },
                                    { value: 'software' as DisciplineFilter, label: 'Software' },
                                ]}
                                value={discipline}
                                onChange={next => {
                                    setDiscipline(next);
                                    setDrillPath(activeRootId ? [activeRootId] : []);
                                }}
                            />
                        </div>
                        {validDrillPath.length > 1 && (
                            <button
                                type="button"
                                className="ui-pill"
                                onClick={() => setDrillPath(validDrillPath.slice(0, -1))}
                            >
                                ↑ Level up
                            </button>
                        )}
                    </div>
                }
            >
                {!activeRootId ? (
                    <PageEmpty title="No systems found in this model yet." text="Add a System or SystemOfSystems definition to explore nested architecture." />
                ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(240px, 300px) minmax(0, 1fr) minmax(290px, 360px)', gap: 14, alignItems: 'stretch' }}>
                        {/* Left: Nested hierarchy tree */}
                        <aside
                            aria-label="System hierarchy"
                            style={{
                                border: `1px solid ${COLOR.border}`,
                                borderRadius: 12,
                                background: COLOR.surface,
                                height: '72vh',
                                display: 'flex',
                                flexDirection: 'column',
                                overflow: 'hidden',
                            }}
                        >
                            <div style={{ padding: '8px 10px', background: COLOR.surfaceAlt, borderBottom: `1px solid ${COLOR.border}` }}>
                                <SearchField value={treeSearch} onChange={setTreeSearch} placeholder="Filter nested parts…" />
                            </div>
                            <div style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', padding: '6px 6px' }}>
                                {renderTreeBranch(activeRootId, 0)}
                            </div>
                        </aside>

                        {/* Center: Breadcrumb + Interactive Drill-Down IBD Canvas */}
                        <section
                            aria-label="Nested IBD canvas"
                            style={{
                                border: `1px solid ${COLOR.border}`,
                                borderRadius: 12,
                                background: '#F8FAFC',
                                height: '72vh',
                                display: 'flex',
                                flexDirection: 'column',
                                overflow: 'hidden',
                            }}
                        >
                            <nav
                                aria-label="Drill-down breadcrumb"
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 6,
                                    flexWrap: 'wrap',
                                    padding: '8px 12px',
                                    background: COLOR.surface,
                                    borderBottom: `1px solid ${COLOR.border}`,
                                    fontSize: 12.5,
                                }}
                            >
                                {validDrillPath.map((id, idx) => {
                                    const el = model.elements[id];
                                    const isLast = idx === validDrillPath.length - 1;
                                    const color = el ? elementColor(el, model) : COLOR.muted;
                                    return (
                                        <span key={id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                            {idx > 0 && <span style={{ color: COLOR.faint }}>›</span>}
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setDrillPath(validDrillPath.slice(0, idx + 1));
                                                    setSelectedElementId(id);
                                                }}
                                                style={{
                                                    display: 'inline-flex', alignItems: 'center', gap: 5,
                                                    border: 0, background: isLast ? `${color}15` : 'transparent',
                                                    borderRadius: 6, padding: '2px 7px', cursor: 'pointer',
                                                    fontWeight: isLast ? 700 : 500,
                                                    color: isLast ? COLOR.primary : '#0F628B',
                                                }}
                                            >
                                                <span style={{ width: 7, height: 7, borderRadius: 999, background: color }} />
                                                {el?.name ?? id}
                                            </button>
                                        </span>
                                    );
                                })}
                                <span style={{ marginLeft: 'auto', fontSize: 11.5, color: COLOR.muted }}>
                                    {directChildren.length} part{directChildren.length === 1 ? '' : 's'} · {rfEdges.length} link{rfEdges.length === 1 ? '' : 's'}
                                </span>
                            </nav>

                            <div style={{ flex: 1, position: 'relative' }}>
                                {directChildren.length === 0 ? (
                                    <div style={{ padding: 32, textAlign: 'center', color: COLOR.muted }}>
                                        <p style={{ margin: '0 0 8px', fontSize: FONT.md, fontWeight: 600, color: COLOR.primary }}>
                                            {focusElement?.name ?? 'This element'} has no nested {discipline === 'all' ? '' : `${discipline} `}sub-parts.
                                        </p>
                                        <p style={{ margin: 0, fontSize: FONT.sm }}>
                                            Inspect its properties on the right, switch disciplines above, or step back up via the breadcrumb trail.
                                        </p>
                                    </div>
                                ) : (
                                    <ReactFlow
                                        key={`${focusId}:${discipline}`}
                                        nodes={rfNodes}
                                        edges={rfEdges}
                                        nodeTypes={NODE_TYPES}
                                        fitView
                                        fitViewOptions={{ padding: 0.2 }}
                                        onNodeClick={(_, node) => setSelectedElementId(node.id)}
                                        onNodeDoubleClick={(_, node) => {
                                            const kids = hierarchy?.childrenById.get(node.id) ?? [];
                                            if (kids.length > 0) drillInto(node.id);
                                            else setSelectedElementId(node.id);
                                        }}
                                        minZoom={0.2}
                                        maxZoom={2}
                                    >
                                        <Background color="#CBD5E1" gap={20} size={1.2} />
                                        <Controls showInteractive={false} />
                                        <MiniMap pannable zoomable nodeColor={n => String((n.data as NestedBlockNodeData)?.color ?? '#94A3B8')} />
                                    </ReactFlow>
                                )}
                            </div>
                        </section>

                        {/* Right: Inline Properties Inspector */}
                        <aside
                            aria-label="Selected element properties"
                            style={{
                                border: `1px solid ${COLOR.border}`,
                                borderRadius: 12,
                                background: COLOR.surface,
                                height: '72vh',
                                overflowY: 'auto',
                                padding: 16,
                            }}
                        >
                            {inspectedEl ? (() => {
                                const ok = ontologyKindOf(model, registries, inspectedEl.kind) || inspectedEl.kind;
                                const kindLabel = ontologyLabel(model.registries, ok);
                                const color = elementColor(inspectedEl, model);
                                const body = inspectedEl.doc || (inspectedEl.attributes?.description as string | undefined) || '';
                                const rationale = String(inspectedEl.attributes?.rationale ?? inspectedEl.attributes?.rationaleText ?? '').trim();
                                const propRows: { key: string; value: string }[] = [
                                    { key: 'ID', value: inspectedEl.shortId ?? String(inspectedEl.attributes?.providedId ?? '—') },
                                    { key: 'Kind', value: kindLabel },
                                    ...(inspectedEl.layer ? [{ key: 'Layer', value: inspectedEl.layer }] : []),
                                    ...(inspectedEl.package ? [{ key: 'Package', value: inspectedEl.package }] : []),
                                    ...(inspectedEl.file ? [{ key: 'Source file', value: inspectedEl.file }] : []),
                                    ...Object.entries(inspectedEl.attributes ?? {})
                                        .filter(([k, v]) => v !== undefined && v !== null && String(v).trim() !== '' && k !== 'description' && k !== 'providedId')
                                        .map(([k, v]) => ({
                                            key: k.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase()),
                                            value: typeof v === 'string' ? v.replace(/^.*::/, '') : JSON.stringify(v),
                                        })),
                                ];
                                const rels = model.relationships.filter(r => r.sourceId === inspectedEl.id || r.targetId === inspectedEl.id);
                                const byType = new Map<string, { kind: string; label: string; rows: { key: string; item: MemoElement; relationLabel: string }[] }>();
                                for (const rel of rels) {
                                    const otherId = rel.sourceId === inspectedEl.id ? rel.targetId : rel.sourceId;
                                    const other = model.elements[otherId];
                                    if (!other) continue;
                                    const otherKind = ontologyKindOf(model, registries, other.kind) || other.kind;
                                    const label = ontologyLabel(model.registries, otherKind);
                                    const dir = rel.sourceId === inspectedEl.id ? '→' : '←';
                                    const relationLabel = `${rel.type.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase())} ${dir}`;
                                    const entry = byType.get(label) ?? { kind: otherKind, label, rows: [] };
                                    const key = `${other.id}|${relationLabel}`;
                                    if (!entry.rows.some(r => r.key === key)) entry.rows.push({ key, item: other, relationLabel });
                                    byType.set(label, entry);
                                }
                                const relGroups = [...byType.values()].sort((a, b) => a.label.localeCompare(b.label));
                                const relCount = relGroups.reduce((s, g) => s + g.rows.length, 0);

                                return (
                                    <div style={{ display: 'grid', gap: 12 }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                                            <div style={{ minWidth: 0 }}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: COLOR.muted, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                                                    <span style={{ width: 8, height: 8, borderRadius: 999, background: color, flexShrink: 0 }} />
                                                    <span>{kindLabel}</span>
                                                    {inspectedEl.shortId && <span>· {inspectedEl.shortId}</span>}
                                                </div>
                                                <h3 style={{ margin: '4px 0 0', fontSize: 16, color: COLOR.primary, overflowWrap: 'anywhere' }}>{inspectedEl.name}</h3>
                                            </div>
                                            <button type="button" className="ui-pill" onClick={() => openFullProfile(inspectedEl)}>
                                                Profile
                                            </button>
                                        </div>

                                        <Segmented
                                            label="Inspector tabs"
                                            options={[
                                                { value: 'description' as InspectorTab, label: 'Description' },
                                                { value: 'properties' as InspectorTab, label: `Properties (${propRows.length})` },
                                                { value: 'relations' as InspectorTab, label: `Relations (${relCount})` },
                                            ]}
                                            value={inspectorTab}
                                            onChange={setInspectorTab}
                                        />

                                        {inspectorTab === 'description' && (
                                            <div style={{ display: 'grid', gap: 12 }}>
                                                {body ? (
                                                    <p style={{ margin: 0, fontSize: FONT.sm, lineHeight: 1.55, color: COLOR.secondary, whiteSpace: 'pre-line' }}>{body}</p>
                                                ) : (
                                                    <p style={{ margin: 0, fontSize: FONT.sm, color: COLOR.faint, fontStyle: 'italic' }}>No description yet.</p>
                                                )}
                                                {rationale && (
                                                    <div style={{ paddingTop: 10, borderTop: `1px solid ${COLOR.borderLight}` }}>
                                                        <div style={{ fontSize: 11, fontWeight: 600, color: COLOR.muted, textTransform: 'uppercase', marginBottom: 4 }}>Rationale</div>
                                                        <p style={{ margin: 0, fontSize: FONT.sm, lineHeight: 1.55, color: COLOR.secondary }}>{rationale}</p>
                                                    </div>
                                                )}
                                                {(viewsByElement.get(inspectedEl.id)?.length ?? 0) > 0 && (
                                                    <div style={{ paddingTop: 10, borderTop: `1px solid ${COLOR.borderLight}` }}>
                                                        <div style={{ fontSize: 11, fontWeight: 600, color: COLOR.muted, textTransform: 'uppercase', marginBottom: 6 }}>
                                                            Connected diagrams ({viewsByElement.get(inspectedEl.id)!.length})
                                                        </div>
                                                        <div style={{ display: 'grid', gap: 4 }}>
                                                            {viewsByElement.get(inspectedEl.id)!.map(v => (
                                                                <button
                                                                    key={v.id}
                                                                    type="button"
                                                                    onClick={() => {
                                                                        useModelStore.getState().selectDiagram(v.id);
                                                                        useModelStore.getState().setActiveView({ type: 'diagram', diagramId: v.id });
                                                                    }}
                                                                    style={{ border: 0, background: 'none', padding: '2px 0', textAlign: 'left', color: '#0F628B', cursor: 'pointer', fontSize: 12.5, fontWeight: 500 }}
                                                                >
                                                                    ↗ {v.name}
                                                                </button>
                                                            ))}
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        {inspectorTab === 'properties' && (
                                            <div style={{ border: `1px solid ${COLOR.borderLight}`, borderRadius: 8, overflow: 'hidden' }}>
                                                {propRows.map((row, idx) => (
                                                    <div key={row.key} style={{
                                                        display: 'grid', gridTemplateColumns: '110px minmax(0, 1fr)', gap: 8,
                                                        padding: '6px 10px', fontSize: 12,
                                                        background: idx % 2 === 0 ? COLOR.surface : COLOR.surfaceAlt,
                                                        borderTop: idx === 0 ? 0 : `1px solid ${COLOR.borderLight}`,
                                                    }}>
                                                        <span style={{ fontWeight: 600, color: COLOR.muted }}>{row.key}</span>
                                                        <span style={{ color: COLOR.primary, overflowWrap: 'anywhere' }}>{row.value}</span>
                                                    </div>
                                                ))}
                                            </div>
                                        )}

                                        {inspectorTab === 'relations' && (
                                            <div style={{ display: 'grid', gap: 8 }}>
                                                {relGroups.length === 0 ? (
                                                    <p style={{ margin: 0, fontSize: FONT.sm, color: COLOR.faint, fontStyle: 'italic' }}>No relationships yet.</p>
                                                ) : relGroups.map(group => {
                                                    const collapsed = collapsedRelGroups.has(group.label);
                                                    const gColor = elementColor({ kind: group.kind }, model);
                                                    return (
                                                        <div key={group.label} style={{ border: `1px solid ${COLOR.borderLight}`, borderRadius: 8, overflow: 'hidden' }}>
                                                            <button
                                                                type="button"
                                                                onClick={() => setCollapsedRelGroups(prev => {
                                                                    const next = new Set(prev);
                                                                    if (next.has(group.label)) next.delete(group.label); else next.add(group.label);
                                                                    return next;
                                                                })}
                                                                style={{
                                                                    display: 'flex', alignItems: 'center', gap: 6, width: '100%', padding: '6px 9px',
                                                                    border: 0, background: `linear-gradient(90deg, ${gColor}12, ${COLOR.surfaceAlt} 70%)`,
                                                                    cursor: 'pointer', textAlign: 'left', fontSize: 12, fontWeight: 600, color: COLOR.primary,
                                                                }}
                                                            >
                                                                <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
                                                                    style={{ color: COLOR.secondary, flexShrink: 0, transform: collapsed ? 'rotate(-90deg)' : 'rotate(0deg)', transition: 'transform 120ms ease' }}>
                                                                    <path d="M4 6l4 4 4-4" />
                                                                </svg>
                                                                <span style={{ width: 7, height: 7, borderRadius: 999, background: gColor, flexShrink: 0 }} />
                                                                <span style={{ flex: 1 }}>{group.label}</span>
                                                                <span style={{ fontSize: 11, color: COLOR.muted }}>{group.rows.length}</span>
                                                            </button>
                                                            {!collapsed && (
                                                                <div style={{ display: 'grid' }}>
                                                                    {group.rows.map((r, idx) => (
                                                                        <div key={r.key} style={{
                                                                            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6,
                                                                            padding: '5px 9px', fontSize: 12,
                                                                            borderTop: idx === 0 ? `1px solid ${COLOR.borderLight}` : `1px solid ${COLOR.borderLight}`,
                                                                        }}>
                                                                            <button type="button" onClick={() => openFullProfile(r.item)}
                                                                                style={{ border: 0, padding: 0, background: 'none', color: '#0F628B', cursor: 'pointer', textAlign: 'left', fontSize: 12, fontWeight: 500, minWidth: 0, overflowWrap: 'anywhere' }}>
                                                                                {r.item.name}
                                                                            </button>
                                                                            <span style={{ fontSize: 10.5, fontWeight: 600, color: '#1D4ED8', background: '#EFF6FF', borderRadius: 999, padding: '1px 6px', flexShrink: 0 }}>
                                                                                {r.relationLabel}
                                                                            </span>
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>
                                );
                            })() : (
                                <p style={{ margin: 0, fontSize: FONT.sm, color: COLOR.muted }}>Select a block to inspect its properties.</p>
                            )}
                        </aside>
                    </div>
                )}
            </PageFrame>
        </div>
    );
}

export function NestedSystemExplorerPage() {
    return (
        <ReactFlowProvider>
            <NestedSystemExplorerInner />
        </ReactFlowProvider>
    );
}
