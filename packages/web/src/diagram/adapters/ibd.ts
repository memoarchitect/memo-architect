// Internal block diagram: the parts inside a part, the ports on their walls and what runs between them.

import type { MemoElement, MemoModelDTO, MemoRelationship } from '@engine/browser';
import { displayNameOf, buildCompositionTree, COMPOSITION_REL_TYPES } from '../../views/templates/composition-tree';
import {
    buildPortOwnership, classifyIbdFlow, connectorLabelText, declaredPortRole, IBD_FLOW_COLORS, isPortElement, PORT_DIR_COLORS, type IbdFlowKind,
} from '../../views/templates/interconnection-view';
import { COLOR } from '../../styles/tokens';
import type { CoreEdge, CoreGraph, CoreLegendEntry, CorePort } from '../core/graph';
import { memberOf, readModel, type AdapterOptions } from './reading';

export interface IbdOptions extends AdapterOptions {
    /** Draw this part and what is inside it, and nothing around it. */
    focus?: string;
    /** How many levels of parts to draw inside the outermost; a part that holds more can be opened. */
    depth?: number;
    /** What holds what, when it is more than the parts written inside one another (`lib/structure-tree.ts`). */
    tree?: IbdTree;
    /** The connector types to draw; every relation that ends at a port, and every connector, when left out. */
    connectors?: readonly string[];
}

export interface IbdTree {
    elements: ReadonlyMap<string, MemoElement>;
    childrenMap: ReadonlyMap<string, readonly string[]>;
    /** The definition a part is drawn with the insides of: what is written on the definition is drawn on the part. */
    definitionOf?: (id: string) => string | undefined;
}

/** Lines between the same two ends, where a part is closed and hides which port each is on, as one line that says how many. */
function together(edges: readonly CoreEdge[]): CoreEdge[] {
    const groups = new Map<string, CoreEdge[]>();
    for (const edge of edges) {
        const key = edge.sourcePort && edge.targetPort ? edge.id : [edge.source, edge.sourcePort, edge.target, edge.targetPort, edge.color, edge.line].join('|');
        (groups.get(key) ?? groups.set(key, []).get(key)!).push(edge);
    }
    return [...groups.values()].map(([first, ...more]) => more.length === 0 ? first
        : { ...first, label: `${more.length + 1} connections`, title: [first, ...more].map(edge => edge.title ?? edge.label).filter(Boolean).join('\n') || undefined });
}

const FLOW_WORDS: Record<IbdFlowKind, string> = { data: 'Data', energy: 'Energy', material: 'Material', control: 'Control' };

export function ibdGraph(model: MemoModelDTO, { focus, depth = Infinity, tree: given, connectors, ...options }: IbdOptions = {}): CoreGraph {
    const read = readModel(model, options);
    const everyPort = new Map(read.elements.filter(isPortElement).map(port => [port.id, port]));
    const nested = given ? undefined : buildCompositionTree(
        read.elements.filter(element => element.construct === 'part' && !element.isDefinition && !isPortElement(element)), model.relationships);
    const tree: IbdTree = given ?? nested!;

    // The parts drawn, and for each part folded away the drawn one it is inside.
    const drawn = new Map<string, { element: MemoElement; parent?: string; more: boolean }>(), foldedInto = new Map<string, string>();
    const fold = (id: string, into: string) => {
        // A part can be reached twice, or hold a use of itself: the first way in counts.
        if (foldedInto.has(id) || drawn.has(id)) return;
        foldedInto.set(id, into);
        tree.childrenMap.get(id)?.forEach(child => fold(child, into));
    };
    const walk = (id: string, level: number, parent?: string) => {
        const element = tree.elements.get(id), children = tree.childrenMap.get(id) ?? [];
        if (!element || drawn.has(id)) return;
        const opens = level < depth;
        drawn.set(id, { element, parent, more: children.length > 0 && !opens });
        children.forEach(child => opens ? walk(child, level + 1, id) : fold(child, id));
    };
    (focus !== undefined ? [focus] : nested?.roots ?? []).forEach(id => walk(id, 0));

    // What a definition declares is drawn on the one part here that is made to it. With two such parts nothing says which.
    const standsFor = new Map<string, string | undefined>();
    for (const [part, at] of [...[...drawn.keys()].map(id => [id, id] as const), ...foldedInto]) {
        const definition = tree.definitionOf?.(part);
        if (definition === undefined || definition === part || drawn.has(definition)) continue;
        standsFor.set(definition, standsFor.has(definition) && standsFor.get(definition) !== at ? undefined : at);
    }

    const { ownerPart, parentPort } = buildPortOwnership(everyPort, id => tree.elements.has(id) || standsFor.has(id), model.relationships);
    const portsOf = new Map<string, CorePort[]>();
    for (const [id, port] of everyPort) {
        const declaredOn = ownerPart.get(id);
        const owner = declaredOn === undefined || drawn.has(declaredOn) ? declaredOn : standsFor.get(declaredOn);
        if (owner === undefined || !drawn.has(owner)) continue;
        const stated = port.portSpec?.direction ?? memberOf(port.attributes.direction);
        const direction = stated === 'in' || stated === 'out' || stated === 'inout' ? stated : declaredPortRole(port);
        portsOf.set(owner, [...(portsOf.get(owner) ?? []), {
            id, label: displayNameOf(port), direction, parentId: parentPort.get(id), color: direction ? PORT_DIR_COLORS[direction] : undefined,
        }]);
    }

    /** Where a connector is seen to end: on its port or part, or on the drawn part that hides it. */
    const seenAt = (id: string): { node: string; port?: string } | undefined => {
        const part = everyPort.has(id) ? ownerPart.get(id) : id;
        if (part === undefined) return undefined;
        if (drawn.has(part)) return { node: part, port: everyPort.has(id) ? id : undefined };
        const stands = standsFor.get(part);
        if (stands !== undefined && !foldedInto.has(part)) return { node: stands, port: portsOf.get(stands)?.some(port => port.id === id) ? id : undefined };
        const folded = foldedInto.get(part);
        return folded === undefined ? undefined : { node: folded };
    };
    const wanted = connectors && new Set(connectors.map(type => type.split('::').pop()!.toLowerCase()));
    // A connector may join two parts that have no ports, as logical parts do; the ontology says which types are one.
    const joins = new Set((model.registries?.relationships ?? []).filter(({ isConnector }) => isConnector).map(({ name }) => name));
    const connects = (rel: MemoRelationship) => !COMPOSITION_REL_TYPES.has(rel.type)
        && (wanted ? wanted.has(rel.type.toLowerCase()) : everyPort.has(rel.sourceId) || everyPort.has(rel.targetId) || joins.has(rel.type));
    const bindings = new Set((model.registries?.relationships ?? []).filter(({ nativeKeyword }) => nativeKeyword === 'bind').map(({ name }) => name));
    const flows = new Set<IbdFlowKind>();
    let bound = false;
    const edges = model.relationships.filter(connects).flatMap((rel): CoreEdge[] => {
        const source = seenAt(rel.sourceId), target = seenAt(rel.targetId);
        // Both ends inside one folded part: nothing of it is seen.
        if (!source || !target || (source.node === target.node && !(source.port && target.port))) return [];
        const ends = { id: rel.id, source: source.node, target: target.node, sourcePort: source.port, targetPort: target.port };
        // A binding says two ports are one: nothing moves along it.
        if (bindings.has(rel.type)) { bound = true; return [{ ...ends, line: 'dashed', sourceMark: 'none', targetMark: 'none' }]; }
        const flow = classifyIbdFlow(rel.flowItem, rel.type);
        flows.add(flow);
        // The name is on the line; what it is, too long for one, is in its title.
        const title = connectorLabelText(rel, model);
        return [{ ...ends, color: IBD_FLOW_COLORS[flow], label: title?.split(' : ')[0], title }];
    });

    const elements = [...drawn.values()];
    const entries: CoreLegendEntry[] = [
        ...read.legend(elements.map(({ element }) => element)).entries,
        ...[...flows].map(flow => ({ value: `flow:${flow}`, label: FLOW_WORDS[flow], color: IBD_FLOW_COLORS[flow], mark: 'line' as const })),
        ...(bound ? [{ value: 'bind', label: 'Binding', color: COLOR.muted, mark: 'line' as const, line: 'dashed' as const }] : []),
    ];
    return {
        nodes: elements.map(({ element, parent, more }) => read.node(element, { parentId: parent, ports: portsOf.get(element.id), drillable: more })),
        edges: together(edges), legend: { entries }, direction: 'right',
    };
}
