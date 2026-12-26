import { describe, expect, it } from 'vitest';
import { lineOf, withSavedLine } from '../line-style';

const edge = {
    id: 'e', source: 'a', target: 'b', label: 'flow',
    style: { stroke: '#111111', strokeWidth: 2, strokeDasharray: '7 5' },
    markerEnd: { type: 'arrowclosed' as never, color: '#111111' },
};

describe('a connector line the view saved', () => {
    it('is drawn in its colour, width and dashes, arrowhead included', () => {
        const drawn = withSavedLine(edge, { color: '#b06000', strokeWidth: 3, style: 'dotted' });
        expect(drawn.style).toEqual({ stroke: '#b06000', strokeWidth: 3, strokeDasharray: '2 4' });
        expect(drawn.markerEnd).toMatchObject({ color: '#b06000' });
    });

    it('can be solid where the diagram draws dashes', () => {
        expect(withSavedLine(edge, { style: 'solid' }).style?.strokeDasharray).toBeUndefined();
    });

    it('goes back to what the diagram draws when the choice is cleared', () => {
        const styled = withSavedLine(edge, { color: '#b06000' });
        expect(withSavedLine({ ...styled, ...lineOf(edge) }, { color: undefined })).toEqual(edge);
    });

    it('hides the label, except on an interconnection line, which reads the choice itself', () => {
        expect(withSavedLine(edge, { labelVisible: false }).label).toBeUndefined();
        expect(withSavedLine({ ...edge, type: 'interconnectionEdge' }, { labelVisible: false }).label).toBe('flow');
    });
});
