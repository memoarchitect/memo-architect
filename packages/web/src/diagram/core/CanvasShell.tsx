// A canvas for any `CoreGraph`: it places the nodes, routes the lines and gives the reader zoom, fit, an overview map
// on a large drawing, the path back up, the legend and an image to keep. It is read and navigated, not edited.

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
    Background, ControlButton, Controls, Handle, MiniMap, Panel, Position, ReactFlow, ReactFlowProvider, useReactFlow,
    type Edge, type Node, type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { COLOR } from '../../styles/tokens';
import { exportDiagram } from '../export-diagram';
import { BlockNode, type CoreNodeProps } from './BlockNode';
import { Crumbs, type Crumb } from './Crumbs';
import { labelPoints, RoutedEdge, routeEdges, type RouteOptions } from './EdgeRouter';
import { FlowNode } from './FlowNode';
import { childrenByParent, isBlockShape, type CoreGraph, type CoreLayout, type CoreNode } from './graph';
import { layoutGraph, type LayoutOptions } from './LayoutEngine';
import { LegendOverlay } from './LegendOverlay';
import './diagram-core.css';

export interface CanvasShellProps {
    graph: CoreGraph;
    /** What the drawing is of: its accessible name, and the name of an exported file. */
    label: string;
    selectedId?: string;
    onSelect?: (id: string) => void;
    onSelectEdge?: (id: string) => void;
    onSelectPort?: (portId: string, nodeId: string) => void;
    /** Open what is inside a node that is `drillable`. */
    onOpen?: (id: string) => void;
    /** The levels down to this drawing, outermost first. */
    path?: readonly Crumb[];
    onCrumb?: (id: string) => void;
    layout?: Pick<LayoutOptions, 'mode' | 'providerId'>;
    route?: RouteOptions;
    pickedLegend?: string;
    onPickLegend?: (value: string) => void;
    /** What to say when there is nothing to draw. */
    empty?: ReactNode;
    /** The page's own buttons, in the corner. */
    tools?: ReactNode;
}

/** From how many nodes on the overview map is shown. */
const MAP_FROM = 21;

type Drawn = Omit<CoreNodeProps, 'box'> & { width: number; height: number };

/** A line needs somewhere to hold on to; where it really ends is the router's answer, so these are not seen. */
const Grips = () => <>
    <Handle type="target" position={Position.Left} className="dc-grip" isConnectable={false} />
    <Handle type="source" position={Position.Right} className="dc-grip" isConnectable={false} />
</>;
function DrawnNode({ data }: NodeProps) {
    const { width, height, ...props } = data as unknown as Drawn;
    const Shape = isBlockShape(props.node.shape) || props.holds ? BlockNode : FlowNode;
    return <><Grips /><Shape {...props} box={{ width, height }} /></>;
}
const NODE_TYPES = { core: DrawnNode };
const EDGE_TYPES = { core: RoutedEdge };

/** The nodes in the order React Flow needs: whatever holds a node comes before it. */
function outerFirst(nodes: readonly CoreNode[]): CoreNode[] {
    const children = childrenByParent(nodes), ordered: CoreNode[] = [];
    const add = (node: CoreNode) => { ordered.push(node); children.get(node.id)?.forEach(add); };
    children.get(undefined)?.forEach(add);
    return ordered;
}

interface Placed { graph: CoreGraph; layout: CoreLayout }

/** The graph with its places, once they are known. A graph that is replaced meanwhile is never shown. */
function usePlaced(graph: CoreGraph, mode: LayoutOptions['mode'], providerId: string | undefined): { placed?: Placed; failed?: string } {
    const [state, setState] = useState<{ placed?: Placed; failed?: string }>({});
    useEffect(() => {
        const abort = new AbortController();
        layoutGraph(graph, { mode, providerId, signal: abort.signal }).then(
            layout => { if (!abort.signal.aborted) setState({ placed: { graph, layout } }); },
            (error: unknown) => { if (!abort.signal.aborted) setState({ failed: error instanceof Error ? error.message : String(error) }); },
        );
        return () => abort.abort();
    }, [graph, mode, providerId]);
    return state;
}

export function CanvasShell(props: CanvasShellProps) {
    return <ReactFlowProvider><Canvas {...props} /></ReactFlowProvider>;
}

function Canvas({
    graph, label, selectedId, onSelect, onSelectEdge, onSelectPort, onOpen, path, onCrumb, layout, route, pickedLegend, onPickLegend, empty, tools,
}: CanvasShellProps) {
    const { placed, failed } = usePlaced(graph, layout?.mode, layout?.providerId);
    const [exportFailed, setExportFailed] = useState(false);
    const frame = useRef<HTMLDivElement>(null);
    const { fitView } = useReactFlow();
    const tidy = route?.tidy;

    const nodes = useMemo((): Node[] => {
        if (!placed) return [];
        const held = childrenByParent(placed.graph.nodes);
        return outerFirst(placed.graph.nodes).flatMap(node => {
            const box = placed.layout.get(node.id);
            if (!box) return [];
            const data: Drawn = {
                node, width: box.width, height: box.height, holds: held.has(node.id), selected: node.id === selectedId, onSelect, onOpen, onSelectPort,
            };
            const inside = node.parentId !== undefined && placed.layout.has(node.parentId) && node.parentId !== node.id;
            return [{
                id: node.id, type: 'core', position: { x: box.x, y: box.y }, width: box.width, height: box.height,
                ...(inside ? { parentId: node.parentId } : {}), data: data as unknown as Record<string, unknown>,
                // React Flow lets the pointer through a node it neither moves nor selects.
                style: { pointerEvents: 'all' as const },
            }];
        });
    }, [placed, selectedId, onSelect, onOpen, onSelectPort]);

    const edges = useMemo((): Edge[] => {
        if (!placed) return [];
        const routes = routeEdges(placed.graph, placed.layout, { tidy }), names = labelPoints(placed.graph, placed.layout, routes);
        return placed.graph.edges.filter(edge => routes.has(edge.id)).map(edge => ({
            id: edge.id, type: 'core', source: edge.source, target: edge.target, data: { edge, points: routes.get(edge.id), labelAt: names.get(edge.id) }, zIndex: 1000,
        }));
    }, [placed, tidy]);

    useEffect(() => { if (placed) void fitView({ padding: 0.12 }); }, [placed, fitView]);

    const save = () => {
        if (!frame.current) return;
        const legend = placed?.graph.legend;
        setExportFailed(false);
        exportDiagram(frame.current, 'svg', label, legend && { title: legend.title, entries: legend.entries.map(entry => ({ label: entry.label, color: entry.color })), notes: [] })
            .catch(() => setExportFailed(true));
    };

    return <div ref={frame} className="dc-canvas" role="region" aria-label={label} aria-busy={!placed && !failed}>
        <ReactFlow nodes={nodes} edges={edges} nodeTypes={NODE_TYPES} edgeTypes={EDGE_TYPES} minZoom={0.1} maxZoom={2.5}
            nodesDraggable={false} nodesConnectable={false} nodesFocusable={false} edgesFocusable={!!onSelectEdge} elementsSelectable={!!onSelectEdge}
            onEdgeClick={onSelectEdge && ((_, edge) => onSelectEdge(edge.id))} proOptions={{ hideAttribution: true }}>
            <Background color={COLOR.border} gap={20} />
            {path && path.length > 0 && onCrumb && <Panel position="top-left"><Crumbs path={path} onCrumb={onCrumb} /></Panel>}
            {tools && <Panel position="top-right">{tools}</Panel>}
            {placed?.graph.legend && <Panel position="bottom-left"><LegendOverlay legend={placed.graph.legend} picked={pickedLegend} onPick={onPickLegend} /></Panel>}
            <Controls position="bottom-right" showInteractive={false}>
                <ControlButton title="Save as an image" aria-label="Save as an image" onClick={save}>
                    <svg viewBox="0 0 16 16" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="1.6" d="M8 2v8M4.5 7 8 10.5 11.5 7M3 13.5h10" /></svg>
                </ControlButton>
            </Controls>
            {nodes.length >= MAP_FROM && <MiniMap position="top-right" pannable zoomable nodeColor={node => (node.data as unknown as Drawn).node.color ?? COLOR.faint} />}
        </ReactFlow>
        {placed && nodes.length === 0 && <div className="dc-note">{empty ?? 'Nothing to draw.'}</div>}
        {failed && <div className="dc-note" role="alert">The drawing could not be laid out: {failed}</div>}
        {exportFailed && <div className="dc-toast" role="alert">The image could not be saved.</div>}
    </div>;
}
