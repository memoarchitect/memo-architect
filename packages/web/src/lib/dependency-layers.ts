/** Group producers before their consumers, retaining declaration order
 * for independent steps. Break a cycle deterministically for display. */
export function dependencyLayers(ids: string[], edges: { source: string; target: string }[]): string[][] {
    const present = new Set(ids);
    const outgoing = new Map<string, string[]>(ids.map(id => [id, []]));
    const indegree = new Map<string, number>(ids.map(id => [id, 0]));
    for (const edge of edges) {
        if (!present.has(edge.source) || !present.has(edge.target) || edge.source === edge.target) continue;
        outgoing.get(edge.source)!.push(edge.target);
        indegree.set(edge.target, (indegree.get(edge.target) ?? 0) + 1);
    }
    const layers: string[][] = [];
    const remaining = new Set(ids);
    while (remaining.size) {
        const ready = [...remaining].filter(id => (indegree.get(id) ?? 0) === 0);
        // A cycle leaves nothing at indegree zero. Take one node and continue
        // so a feedback loop cannot stall the traversal.
        const take = ready.length ? ready : [[...remaining][0]];
        layers.push(take);
        for (const id of take) remaining.delete(id);
        for (const id of take) {
            for (const t of outgoing.get(id) ?? []) {
                if (remaining.has(t)) indegree.set(t, (indegree.get(t) ?? 1) - 1);
            }
        }
    }
    return layers;
}
