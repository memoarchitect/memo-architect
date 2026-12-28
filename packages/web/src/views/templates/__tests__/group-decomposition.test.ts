// A decomposition draws the systems a group names inside the group, once.

import { describe, expect, it } from 'vitest';
import type { MemoElement, MemoModelDTO } from '@engine/browser';
import { buildGeneralViewTree } from '../general-view';

const usage = (name: string, kind: string, owner?: string): MemoElement => ({
    id: name, name, kind, construct: 'part', layer: 'logical', file: 'a.sysml', attributes: {}, ...(owner ? { owner } : {}),
});
const parts = [
    usage('robot', 'SystemOfSystems'), usage('controller', 'System', 'robot'), usage('gripper', 'System', 'robot'),
    usage('welder', 'System', 'robot'), usage('cart', 'System', 'robot'), usage('tools', 'VirtualSystem', 'robot'),
];
const composes = (sourceId: string, targetId: string) => ({ id: `${sourceId}>${targetId}`, type: 'composes', sourceId, targetId, attributes: {} });
const model = {
    elements: Object.fromEntries(parts.map(el => [el.id, el])),
    relationships: ['controller', 'gripper', 'welder', 'cart'].map(name => composes('robot', name)),
    errors: [],
    workspaceMembership: {
        definitionOf: { robot: 'Robot', controller: 'Controller', gripper: 'Gripper', welder: 'Welder', cart: 'Cart', tools: 'Tools' },
        workspaces: [
            { root: 'Robot', name: 'Robot', scope: 'sos' },
            { root: 'Controller', name: 'Controller', scope: 'system', parents: ['Robot'] },
            { root: 'Gripper', name: 'Gripper', scope: 'system', parents: ['Robot', 'Tools'] },
            { root: 'Welder', name: 'Welder', scope: 'system', parents: ['Robot', 'Tools'] },
            { root: 'Cart', name: 'Cart', scope: 'system', parents: ['Robot'] },
            { root: 'Tools', name: 'Tools', scope: 'virtual', parents: ['Robot'] },
        ],
    },
} as unknown as MemoModelDTO;

describe('a group in a decomposition', () => {
    it('holds the systems it names, in their place', () => {
        const drawn = buildGeneralViewTree(model, undefined, ['composes'], undefined, true);
        expect(drawn.roots).toEqual(['robot']);
        expect(drawn.childrenMap.get('robot')).toEqual(['controller', 'tools', 'cart']);
        expect(drawn.childrenMap.get('tools')).toEqual(['gripper', 'welder']);
    });

    it('changes nothing when the view does not draw the group', () => {
        const drawn = buildGeneralViewTree(model, el => el.id !== 'tools', ['composes'], undefined, true);
        expect(drawn.childrenMap.get('robot')).toEqual(['controller', 'gripper', 'welder', 'cart']);
    });
});
