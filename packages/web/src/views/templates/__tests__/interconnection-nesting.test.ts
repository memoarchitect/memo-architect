// ─── A page that nests by something other than containment ──────────────────
//
// Realization draws what is deployed to a node, or built into an image, inside it. The page states that nesting;
// the drawing nests the boxes by it, and the allocation it stands for is not drawn a second time as a line.

import { describe, it, expect } from 'vitest';
import type { MemoElement, MemoModelDTO } from '@memoarchitect/tools/browser';
import { computeInterconnectionLayout } from '../interconnection-view';
import { forgetLayoutAnswers } from '../../../diagram/layout-answers';

const part = (id: string): MemoElement => ({ id, name: id, kind: 'ProcessingNode', construct: 'part', layer: 'realization', file: 't.sysml', attributes: {} });

const model = {
    elements: Object.fromEntries(['board', 'mcu', 'image', 'module', 'radio'].map(id => [id, part(id)])),
    relationships: [
        { id: 'host', type: 'hostedBy', sourceId: 'mcu', targetId: 'board', file: 't.sysml' },
        { id: 'deploy', type: 'deploysTo', sourceId: 'image', targetId: 'mcu', file: 't.sysml' },
        { id: 'build', type: 'buildsInto', sourceId: 'module', targetId: 'image', file: 't.sysml' },
        { id: 'talk', type: 'connect', sourceId: 'mcu', targetId: 'radio', file: 't.sysml' },
    ],
    errors: [],
} as unknown as MemoModelDTO;

describe('an interconnection view nested by the page', () => {
    it('draws each box inside the one the page names, and the nesting links not as lines', async () => {
        forgetLayoutAnswers();
        const nesting = new Map([['mcu', 'board'], ['image', 'mcu'], ['module', 'image']]);
        const layout = await computeInterconnectionLayout(model, { nesting, routes: 'direct' });
        const parent = Object.fromEntries(layout.nodes.map(node => [node.id, node.parentId ?? null]));
        expect(parent).toMatchObject({ board: null, mcu: 'board', image: 'mcu', module: 'image', radio: null });
        expect(layout.edges.map(edge => edge.id)).toEqual(['talk']);
    });
});
