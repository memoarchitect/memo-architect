import type { ViewpointDTO } from '@engine/browser';

/**
 * Order viewpoints by their authored MEMO V-model placement. Architecture is
 * read top-to-bottom, followed by the left-to-right assurance disciplines.
 * Viewpoints outside those lanes remain alphabetic rather than receiving a
 * UI-invented place in the ontology.
 */
export function sortViewpointsByOntologyLayer(viewpoints: ViewpointDTO[]): ViewpointDTO[] {
    const laneRank = (viewpoint: ViewpointDTO) =>
        viewpoint.explorerLane === 'architecture' ? 0
            : viewpoint.explorerLane === 'assurance' ? 1
                : 2;
    return viewpoints.slice().sort((a, b) => {
        const laneDifference = laneRank(a) - laneRank(b);
        if (laneDifference !== 0) return laneDifference;
        if (laneRank(a) < 2) {
            const orderDifference = (a.explorerOrder ?? Number.MAX_SAFE_INTEGER)
                - (b.explorerOrder ?? Number.MAX_SAFE_INTEGER);
            if (orderDifference !== 0) return orderDifference;
        }
        return a.label.localeCompare(b.label);
    });
}
