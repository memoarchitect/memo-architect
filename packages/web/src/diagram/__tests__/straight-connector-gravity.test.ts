import { describe, it, expect } from 'vitest';
import { snapPartToStraightConnector, snapPortToStraightConnector } from '../route-snapping';

describe('straight-connector magnetic gravity', () => {
    it('nudges a dragged port on a vertical wall to make its horizontal connector straight', () => {
        // Owner at (100, 100), port size 24 (half = 12). Partner anchor at y = 160.
        // Port along = 43 → center = 100 + 43 + 12 = 155 (5px away from 160 → snaps to 48).
        const res = snapPortToStraightConnector(43, 'right', { x: 100, y: 100 }, 24, [{ x: 350, y: 160 }]);
        expect(res.snapped).toBe(true);
        expect(res.along).toBe(48);
        expect(res.guide).toEqual({ axis: 'y', value: 160 });
    });

    it('nudges a dragged port on a horizontal wall to make its vertical connector straight', () => {
        // Owner at (100, 100), port size 24 (half = 12). Partner anchor at x = 180.
        // Port along = 74 → center = 100 + 74 + 12 = 186 (6px away from 180 → snaps to 68).
        const res = snapPortToStraightConnector(74, 'bottom', { x: 100, y: 100 }, 24, [{ x: 180, y: 400 }]);
        expect(res.snapped).toBe(true);
        expect(res.along).toBe(68);
        expect(res.guide).toEqual({ axis: 'x', value: 180 });
    });

    it('leaves a port untouched when no connected partner is within gravity tolerance', () => {
        const res = snapPortToStraightConnector(40, 'right', { x: 100, y: 100 }, 24, [{ x: 350, y: 200 }]);
        expect(res.snapped).toBe(false);
        expect(res.along).toBe(40);
    });

    it('nudges a dragged part box onto exact horizontal/vertical straight alignment with connected partners', () => {
        // Part at (200, 104) inside parent (0, 0) with a port at localOffset (0, 30) → anchor y = 134.
        // Partner anchor at (50, 140) is 6px away in y → snaps part y to 110.
        const res = snapPartToStraightConnector(
            { x: 200, y: 104 },
            { x: 0, y: 0 },
            [{ localOffset: { x: 0, y: 30 }, partnerAbs: { x: 50, y: 140 } }],
        );
        expect(res.snappedY).toBe(true);
        expect(res.snappedX).toBe(false);
        expect(res.y).toBe(110);
        expect(res.x).toBe(200);
    });
});
