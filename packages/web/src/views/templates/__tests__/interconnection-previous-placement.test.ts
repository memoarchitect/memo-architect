// ─── An automatic view keeps its boxes where they were across a model update ──
//
// A read view has no saved geometry, so every rebuild arranged it afresh, and deleting one connector could swap
// two boxes under the pointer. The canvas hands the previous pass's positions back as `previous`.

import { describe, it, expect } from 'vitest';
import type { MemoElement, MemoModelDTO } from '@memoarchitect/tools/browser';
import { computeInterconnectionLayout, placeFromPrevious, type PreviousPlacement } from '../interconnection-view';
import { forgetLayoutAnswers } from '../../../diagram/layout-answers';

const part = (id: string, owner?: string): MemoElement => ({
    id, name: id, kind: 'HardwareComponent', construct: 'part',
    layer: 'physical', file: 'test.sysml', attributes: {}, ...(owner ? { owner } : {}),
} as MemoElement);

const port = (id: string, owner: string, direction: 'in' | 'out'): MemoElement => ({
    id, name: id, kind: 'DataPort', construct: 'port',
    layer: 'physical', file: 'test.sysml', attributes: {},
    owner, portSpec: { type: 'DataPort', direction, isConjugated: false } as never,
} as MemoElement);

/** A frame with three boards in a chain; `links` picks which of the two connectors exist. */
function chain(links: readonly string[]): MemoModelDTO {
    const elements = [
        part('frame'), part('a', 'frame'), part('b', 'frame'), part('c', 'frame'),
        port('aOut', 'a', 'out'), port('bIn', 'b', 'in'), port('bOut', 'b', 'out'), port('cIn', 'c', 'in'),
    ];
    const all = [
        { id: 'ab', type: 'ExchangesWith', sourceId: 'aOut', targetId: 'bIn', sourceEnd: '', targetEnd: '', file: 'test.sysml' },
        { id: 'bc', type: 'ExchangesWith', sourceId: 'bOut', targetId: 'cIn', sourceEnd: '', targetEnd: '', file: 'test.sysml' },
    ];
    return {
        elements: Object.fromEntries(elements.map(el => [el.id, el])),
        relationships: all.filter(rel => links.includes(rel.id)),
        errors: [],
    } as unknown as MemoModelDTO;
}

const placementOf = (nodes: Array<{ id: string; position: { x: number; y: number }; parentId?: string }>) =>
    new Map<string, PreviousPlacement>(nodes.map(node => [node.id, { ...node.position, parentId: node.parentId }]));
const positions = (nodes: Array<{ id: string; position: { x: number; y: number } }>) =>
    Object.fromEntries(nodes.map(node => [node.id, node.position]));

describe('an automatic interconnection view after a model update', () => {
    it('keeps every box where it was when a connector is deleted', async () => {
        forgetLayoutAnswers();
        const before = await computeInterconnectionLayout(chain(['ab', 'bc']), { routes: 'direct' });
        const after = await computeInterconnectionLayout(chain(['ab']), { routes: 'direct', previous: placementOf(before.nodes) });
        expect(positions(after.nodes)).toEqual(positions(before.nodes));
    });

    it('arranges afresh with nothing from before', async () => {
        forgetLayoutAnswers();
        const fresh = await computeInterconnectionLayout(chain(['ab']), { routes: 'direct' });
        expect(fresh.nodes.map(node => node.id).sort()).toEqual(['a', 'b', 'c', 'frame']);
    });
});

describe('placeFromPrevious', () => {
    const size = () => ({ width: 100, height: 50 });
    const origin = { left: 10, top: 40 };

    it('puts a new box in a row below the ones placed before', () => {
        const previous = new Map([['a', { x: 10, y: 40, parentId: 'f' }], ['b', { x: 200, y: 40, parentId: 'f' }]]);
        const placed = placeFromPrevious(['a', 'new', 'b'], 'f', size, previous, origin, 14);
        expect(Object.fromEntries(placed!)).toEqual({ a: { x: 10, y: 40 }, b: { x: 200, y: 40 }, new: { x: 10, y: 104 } });
    });

    it('declines a frame nothing was placed in, or a box placed in another frame', () => {
        expect(placeFromPrevious(['a'], 'f', size, new Map(), origin)).toBeUndefined();
        expect(placeFromPrevious(['a'], 'f', size, new Map([['a', { x: 0, y: 0, parentId: 'g' }]]), origin)).toBeUndefined();
    });

    it('declines when a box grew into its neighbour', () => {
        const previous = new Map([['a', { x: 10, y: 40, parentId: 'f' }], ['b', { x: 120, y: 40, parentId: 'f' }]]);
        const grown = (id: string) => ({ width: id === 'a' ? 200 : 100, height: 50 });
        expect(placeFromPrevious(['a', 'b'], 'f', grown, previous, origin)).toBeUndefined();
    });
});
