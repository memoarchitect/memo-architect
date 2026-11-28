// @vitest-environment jsdom
//
// ─── The Relations tab: every relation the ontology allows, filled or empty (P3.4) ─

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import type { MemoElement, MemoModelDTO } from '@memoarchitect/tools/browser';

vi.mock('../../../store/ws-client', () => ({ requestRelationshipCreate: vi.fn(), sendElementUpdate: vi.fn() }));

import { RelationGroups, relationGroups } from '../RelationGroups';

const kinds = [
    { name: 'MemoPart', label: 'Part', layer: 'core', construct: 'part def', isAbstract: true },
    { name: 'Risk', label: 'Risk', layer: 'risk', construct: 'part def', superType: 'MemoPart' },
    { name: 'RiskControlMeasure', label: 'Risk control measure', layer: 'risk', construct: 'part def', superType: 'MemoPart' },
    { name: 'Hazard', label: 'Hazard', layer: 'risk', construct: 'item def' },
];
const relationships = [
    { name: 'reducedBy', sysmlName: 'ReducedBy', label: 'Reduced by', layer: 'risk', sourceEnd: { name: 'risk', type: 'Risk' }, targetEnd: { name: 'control', type: 'RiskControlMeasure' } },
    { name: 'estimatedFor', sysmlName: 'EstimatedFor', label: 'Estimated for', layer: 'risk', sourceEnd: { name: 'risk', type: 'Risk' }, targetEnd: { name: 'hazard', type: 'Hazard' } },
    { name: 'memoLink', sysmlName: 'MemoLink', label: 'Link', layer: 'core', sourceEnd: { name: 'a' }, targetEnd: { name: 'b' } },
];
const element = (id: string, kind: string, name: string) => ({ id, name, kind, construct: 'part', layer: 'risk', file: 'model/p.sysml', attributes: {} }) as unknown as MemoElement;
const risk = element('p::risk', 'Risk', 'Collision risk');
const model = {
    elements: { [risk.id]: risk, 'p::stop': element('p::stop', 'RiskControlMeasure', 'Safe stop'), 'p::hazard': element('p::hazard', 'Hazard', 'Strike') },
    relationships: [{ id: 'r1', type: 'estimatedFor', sourceId: 'p::risk', targetId: 'p::hazard' }],
    registries: { kinds, relationships },
} as unknown as MemoModelDTO;

describe('the relation groups of an element', () => {
    it('are every relationship its kind may take part in, each way, filled or empty', () => {
        const groups = relationGroups(risk, model);
        const reduced = groups.find(group => group.key === 'reducedBy|outgoing')!;
        expect(reduced.links).toEqual([]);
        expect(groups.find(group => group.key === 'estimatedFor|outgoing')!.links.map(link => link.id)).toEqual(['r1']);
        // A relation that types neither end fits every kind: it is there, marked general.
        expect(groups.filter(group => group.type === 'memoLink').map(group => [group.direction, group.universal])).toEqual([['outgoing', true], ['incoming', true]]);
        // Nothing of the risk's kind sits at a control's end, so no incoming Reduced by.
        expect(groups.some(group => group.key === 'reducedBy|incoming')).toBe(false);
    });
});

let root: Root;
let container: HTMLElement;
beforeEach(() => { container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); });

describe('the Relations tab', () => {
    it('shows empty groups, folds the general ones, and offers only elements of an accepted kind', () => {
        act(() => root.render(<RelationGroups element={risk} model={model} writable />));
        const reduced = container.querySelector('[data-relation="reducedBy|outgoing"]')!;
        expect(reduced.textContent).toContain('none');
        expect(container.querySelector('details summary')!.textContent).toContain('general relation');
        act(() => (reduced.querySelector('button') as HTMLButtonElement).click());
        const offered = [...reduced.querySelectorAll('li button')].map(button => button.textContent);
        expect(offered).toEqual(['Safe stop · RiskControlMeasure']);
    });
});
