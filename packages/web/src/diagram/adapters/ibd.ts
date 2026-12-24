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
    /** The connector types to draw; every relation that ends at a port when left out. */
    connectors?: readonly string[];
}

const FLOW_WORDS: Record<IbdFlowKind, string> = { data: 'Data', energy: 'Energy', material: 'Material', control: 'Control' };

export function ibdGraph(model: MemoModelDTO, { focus, depth = Infinity, connectors, ...options }: IbdOptions = {}): CoreGraph {
    const read = readModel(model, options);
    const everyPort = new Map(read.elements.filter(isPortElement).map(port => [port.id, port]));
    const parts = read.elements.filter(element => element.construct === 'part' && !element.isDefinition && !isPortElement(element));
    const tree = buildCompositionTree(parts, model.relationships);

    // The parts drawn, and for each part folded away the drawn one it is inside.
    const drawn = new Map<string, { element: MemoElement; parent?: string; more: boolean }>(), foldedInto = new Map<string, string>();
    const fold = (id: string, into: string) => { foldedInto.set(id, into); tree.childrenMap.get(id)?.forEach(child => fold(child, into)); };
    const walk = (id: string, level: number, parent?: string) => {
        const element = tree.elements.get(id), children = tree.childrenMap.get(id) ?? [];
        if (!element || drawn.has(id)) return;
        const opens = level < depth;
        drawn.set(id, { element, parent, more: children.length > 0 && !opens });
        children.forEach(child => opens ? walk(child, level + 1, id) : fold(child, id));
    };
    (focus !== undefined ? [focus] : tree.roots).forEach(id => walk(id, 0));

    const { ownerPart, parentPort } = buildPortOwnership(everyPort, id => tree.elements.has(id), model.relationships);
    const portsOf = new Map<string, CorePort[]>();
    for (const [id, port] of everyPort) {
        const owner = ownerPart.get(id);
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
        const folded = foldedInto.get(part);
        return folded === undefined ? undefined : { node: folded };
    };
    const wanted = connectors && new Set(connectors.map(type => type.split('::').pop()!.toLowerCase()));
    const connects = (rel: MemoRelationship) => !COMPOSITION_REL_TYPES.has(rel.type)
        && (wanted ? wanted.has(rel.type.toLowerCase()) : everyPort.has(rel.sourceId) || everyPort.has(rel.targetId));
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
        return [{ ...ends, color: IBD_FLOW_COLORS[flow], label: connectorLabelText(rel, model) }];
    });

    const elements = [...drawn.values()];
    const entries: CoreLegendEntry[] = [
        ...read.legend(elements.map(({ element }) => element)).entries,
        ...[...flows].map(flow => ({ value: `flow:${flow}`, label: FLOW_WORDS[flow], color: IBD_FLOW_COLORS[flow], mark: 'line' as const })),
        ...(bound ? [{ value: 'bind', label: 'Binding', color: COLOR.muted, mark: 'line' as const, line: 'dashed' as const }] : []),
    ];
    return {
        nodes: elements.map(({ element, parent, more }) => read.node(element, { parentId: parent, ports: portsOf.get(element.id), drillable: more })),
        edges, legend: { entries }, direction: 'right',
    };
}
