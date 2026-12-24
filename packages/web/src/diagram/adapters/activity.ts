// Activity diagram: the steps of one action, in what order they run, and what passes between them. Where the steps are
// allocated, each responsible part has a lane.

import { activityNodeType, isControlNode, relationshipsOfType, type MemoElement, type MemoModelDTO } from '@engine/browser';
import { COLOR } from '../../styles/tokens';
import { assignLanes, classifyFlow, UNALLOCATED_LANE } from '../../views/templates/actionflow-view';
import { connectorLabelText, IBD_FLOW_COLORS } from '../../views/templates/interconnection-view';
import type { CoreEdge, CoreGraph, CoreNode, CoreShape } from '../core/graph';
import { readModel, type AdapterOptions } from './reading';

export interface ActivityOptions extends AdapterOptions {
    /** The action whose steps are drawn. */
    action: string;
    /** Group the steps by what they are allocated to; done where any is, unless this is false. */
    lanes?: boolean;
}

const SHAPES: Partial<Record<NonNullable<ReturnType<typeof activityNodeType>>, CoreShape>> = {
    decision: 'diamond', merge: 'diamond', fork: 'bar', join: 'bar', accept: 'signalIn', send: 'signalOut', activityFinal: 'end', flowFinal: 'stop',
};
const FLOW_WORDS = { data: 'Data', energy: 'Energy', material: 'Material' } as const;

export function activityGraph(model: MemoModelDTO, { action, lanes: wantLanes = true, ...options }: ActivityOptions): CoreGraph {
    const read = readModel(model, options);
    const steps = read.elements.filter(element => element.parentAction === action);
    const holds = new Set(Object.values(model.elements).map(element => element.parentAction));
    const start = `${action}__start`, done = `${action}__done`;
    const ids = new Set([...steps.map(step => step.id), start, done]);
    const between = (type: string) => relationshipsOfType(model, type).filter(rel => ids.has(rel.sourceId) && ids.has(rel.targetId));
    const successions = between('succession'), flows = between('flow');
    const markers = new Set(successions.flatMap(rel => [rel.sourceId, rel.targetId]).filter(id => id === start || id === done));

    const { laneOf, lanes } = assignLanes(steps, model);
    const laned = wantLanes && lanes.some(lane => lane.id !== UNALLOCATED_LANE);
    if (laned) {
        // A fork or a choice belongs to nobody: it is drawn with the step before it, or after it at the start.
        for (let moved = true; moved;) {
            moved = false;
            for (const { sourceId, targetId } of successions) for (const [from, to] of [[sourceId, targetId], [targetId, sourceId]]) {
                const lane = laneOf.get(from);
                if (lane !== undefined && !laneOf.has(to)) { laneOf.set(to, lane); moved = true; }
            }
        }
    }
    const laneNode = (id: string) => laned && laneOf.has(id) ? `lane:${laneOf.get(id)}` : undefined;

    const stepNode = (step: MemoElement): CoreNode => {
        const shape = SHAPES[activityNodeType(step, model.registries) ?? 'action'] ?? 'step', control = isControlNode(step, model.registries);
        return read.node(step, { shape, parentId: laneNode(step.id), drillable: holds.has(step.id), caption: undefined, ...(control ? { color: COLOR.muted } : {}) });
    };
    const used = new Set(steps.map(step => laneOf.get(step.id)));
    const nodes: CoreNode[] = [
        ...(laned ? lanes.filter(lane => used.has(lane.id)).map(lane => ({ id: `lane:${lane.id}`, label: lane.label, color: lane.color })) : []),
        ...(markers.has(start) ? [{ id: start, label: 'Start', shape: 'start' as const, parentId: laneNode(start) }] : []),
        ...steps.map(stepNode),
        ...(markers.has(done) ? [{ id: done, label: 'Done', shape: 'end' as const, parentId: laneNode(done) }] : []),
    ];
    const moved = new Set<keyof typeof FLOW_WORDS>();
    const edges: CoreEdge[] = [
        // The guard of a branch is written at the end it leaves from.
        ...successions.map(rel => ({ id: rel.id, source: rel.sourceId, target: rel.targetId, label: rel.sourceEnd || undefined })),
        ...flows.map(rel => {
            const kind = classifyFlow(rel);
            moved.add(kind);
            return { id: rel.id, source: rel.sourceId, target: rel.targetId, color: IBD_FLOW_COLORS[kind], line: 'dashed' as const, label: connectorLabelText(rel, model) };
        }),
    ];
    return {
        nodes, edges, direction: 'right',
        legend: { entries: [
            ...(successions.length ? [{ value: 'succession', label: 'Then', color: COLOR.muted, mark: 'line' as const }] : []),
            ...[...moved].map(kind => ({ value: `flow:${kind}`, label: FLOW_WORDS[kind], color: IBD_FLOW_COLORS[kind], mark: 'line' as const, line: 'dashed' as const })),
        ] },
    };
}
