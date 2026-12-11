import { describe, expect, it } from 'vitest';
import type { MemoElement, MemoModelDTO, MemoRelationship, OntologyRegistriesDTO } from '@memoarchitect/tools/browser';
import { addCandidates, filterLinkCards, itemIds, linkCards, linkTypes } from '../relationship-board';

const kinds = [
    { name: 'MemoPart', label: 'Part', layer: 'core', construct: 'part def', isAbstract: true },
    { name: 'Risk', label: 'Risk', layer: 'risk', construct: 'part def', superType: 'MemoPart' },
    { name: 'RiskControlMeasure', label: 'Risk control measure', layer: 'risk', construct: 'part def', superType: 'MemoPart' },
    { name: 'Hazard', label: 'Hazard', layer: 'risk', construct: 'part def', superType: 'MemoPart' },
];
const relationshipDefs = [
    { name: 'reducedBy', sysmlName: 'ReducedBy', label: 'Reduced by', layer: 'risk', sourceEnd: { name: 'risk', type: 'Risk' }, targetEnd: { name: 'control', type: 'RiskControlMeasure' } },
    { name: 'estimatedFor', sysmlName: 'EstimatedFor', label: 'Estimated for', layer: 'risk', sourceEnd: { name: 'risk', type: 'Risk' }, targetEnd: { name: 'hazard', type: 'Hazard' } },
    { name: 'memoLink', sysmlName: 'MemoLink', label: 'Link', layer: 'core', sourceEnd: { name: 'a' }, targetEnd: { name: 'b' } },
];
const registries = { kinds, relationships: relationshipDefs } as unknown as OntologyRegistriesDTO;

const el = (id: string, kind: string, name: string, ids: { shortId?: string; displayId?: string; providedId?: string } = {}) => ({
    id, name, kind, construct: 'part', layer: 'risk', file: 'model/p.sysml',
    shortId: ids.shortId, displayId: ids.displayId,
    attributes: ids.providedId ? { providedId: ids.providedId } : {},
}) as unknown as MemoElement;

const risk = el('p::risk', 'Risk', 'Collision risk', { shortId: 'RSK-1' });
const hazardA = el('p::hazA', 'Hazard', 'Strike', { shortId: 'HAZ-2', displayId: 'HZ-STRIKE', providedId: 'HZ-STRIKE' });
const hazardB = el('p::hazB', 'Hazard', 'Burn', { shortId: 'HAZ-1' });
const stop = el('p::stop', 'RiskControlMeasure', 'Safe stop', { shortId: 'RCM-7', displayId: 'RCM-SAFE-STOP', providedId: 'RCM-SAFE-STOP' });
const brake = el('p::brake', 'RiskControlMeasure', 'Brake', { shortId: 'RCM-8' });
const links = [
    { id: 'r1', type: 'estimatedFor', sourceId: 'p::risk', targetId: 'p::hazA' },
    { id: 'r2', type: 'estimatedFor', sourceId: 'p::risk', targetId: 'p::hazB' },
    { id: 'r3', type: 'reducedBy', sourceId: 'p::risk', targetId: 'p::stop' },
] as unknown as MemoRelationship[];
const model = {
    elements: Object.fromEntries([risk, hazardA, hazardB, stop, brake].map(e => [e.id, e])),
    relationships: links,
} as unknown as MemoModelDTO;

describe('an element\'s relationships, by item type', () => {
    it('reads an item by the id the model shows, with the short id beside it when it differs', () => {
        expect(itemIds(hazardA)).toEqual({ primary: 'HZ-STRIKE', secondary: 'HAZ-2' });
        expect(itemIds(hazardB)).toEqual({ primary: 'HAZ-1', secondary: undefined });
    });

    it('files links by the kind at the other end, biggest first, rows by id, each naming its relationship', () => {
        const cards = linkCards(risk, links, model, registries);
        expect(cards.map(card => [card.kind, card.rows.map(row => row.ids.primary)])).toEqual([
            ['Hazard', ['HAZ-1', 'HZ-STRIKE']],
            ['RiskControlMeasure', ['RCM-SAFE-STOP']],
        ]);
        expect(cards[1].rows[0]).toMatchObject({ relationshipLabel: 'Reduced by', direction: 'outgoing', name: 'Safe stop' });
    });

    it('files items typed by the project\'s own definitions under the ontology kind those specialize (one «Hazard» card)', () => {
        const typed = { ...registries, kinds: [...kinds, { name: 'BurnHazard', label: 'Burn hazard', layer: 'risk', construct: 'part def', superType: 'Hazard' }] } as unknown as OntologyRegistriesDTO;
        const burnType = { ...el('p::BurnHazard', 'Hazard', 'BurnHazard'), shortName: 'BurnHazard', isDefinition: true } as MemoElement;
        const burn = el('p::hazB', 'BurnHazard', 'Burn', { shortId: 'HAZ-1' });
        const withType = { ...model, elements: { ...model.elements, [burn.id]: burn, [burnType.id]: burnType } } as MemoModelDTO;
        expect(linkCards(risk, links, withType, typed).map(card => [card.kind, card.rows.length])).toEqual([['Hazard', 2], ['RiskControlMeasure', 1]]);
    });

    it('narrows links by name, provided id, short id or relationship', () => {
        const cards = linkCards(risk, links, model, registries);
        const find = (query: string) => filterLinkCards(cards, model, query).flatMap(card => card.rows.map(row => row.otherId));
        expect(find('hz-strike')).toEqual(['p::hazA']);
        expect(find('HAZ-2')).toEqual(['p::hazA']);
        expect(find('safe stop')).toEqual(['p::stop']);
        expect(find('reduced')).toEqual(['p::stop']);
        expect(find('')).toHaveLength(3);
    });

    it('offers elements to add by id, with only the relationships allowed and not already there', () => {
        // Brake is a control measure the risk is not yet reduced by.
        const byShortId = addCandidates(risk, links, model, registries, 'RCM-8');
        expect(byShortId.map(c => [c.element.id, c.options.map(o => o.definition.name)])).toEqual([['p::brake', ['reducedBy']]]);
        // The general link any two elements can take is behind "More", both ways.
        expect(byShortId[0].more.map(o => [o.definition.name, o.direction])).toEqual([['memoLink', 'outgoing'], ['memoLink', 'incoming']]);
        // Safe stop is already reduced-by linked, so only the general link is left, and only behind "More".
        const safeStop = addCandidates(risk, links, model, registries, 'RCM-SAFE-STOP');
        expect(safeStop.map(c => [c.options.length, c.more.length])).toEqual([[0, 2]]);
        // An exact id comes before a partial one.
        expect(addCandidates(risk, [], model, registries, 'RCM').map(c => c.ids.primary)).toEqual(['RCM-8', 'RCM-SAFE-STOP']);
        expect(addCandidates(risk, [], model, registries, 'rcm-safe-stop').map(c => c.element.id)).toEqual(['p::stop']);
    });

    it('makes a general relationship a button, the way round the element already uses it', () => {
        const withLink = [...links, { id: 'r4', type: 'memoLink', sourceId: 'p::risk', targetId: 'p::hazB' }] as unknown as MemoRelationship[];
        const brake = addCandidates(risk, withLink, model, registries, 'RCM-8')[0];
        expect(brake.options.map(o => [o.definition.name, o.direction])).toEqual([['reducedBy', 'outgoing'], ['memoLink', 'outgoing']]);
        expect(brake.more.map(o => [o.definition.name, o.direction])).toEqual([['memoLink', 'incoming']]);
    });

    it('offers a usage only usages, never a definition (a type is not allocated, its usages are)', () => {
        const controlType = { ...el('p::RcmType', 'RiskControlMeasure', 'Brake type', { shortId: 'RCM-9' }), isDefinition: true } as MemoElement;
        const withType = { ...model, elements: { ...model.elements, [controlType.id]: controlType } } as MemoModelDTO;
        expect(addCandidates(risk, [], withType, registries, 'RCM').map(c => c.element.id)).toEqual(['p::brake', 'p::stop']);
    });

    it('offers the stereotypes the element can link to, suggesting those a typed relationship reaches or it already links to', () => {
        expect(linkTypes(risk, [], model, registries)).toEqual([
            { kind: 'Hazard', count: 2, suggested: true }, { kind: 'RiskControlMeasure', count: 2, suggested: true },
        ]);
        // A hazard reaches another hazard and a control only by the general link: offered, not suggested until used.
        const suggested = (rels: MemoRelationship[]) => linkTypes(hazardA, rels, model, registries).filter(t => t.suggested).map(t => t.kind);
        expect(suggested([])).toEqual(['Risk']);
        expect(suggested([{ id: 'g', type: 'memoLink', sourceId: 'p::hazA', targetId: 'p::hazB' } as unknown as MemoRelationship])).toEqual(['Hazard', 'Risk']);
    });

    it('with a type ticked, lists its items before anything is typed, linked ones first and marked', () => {
        const found = addCandidates(risk, links, model, registries, '', { kinds: new Set(['RiskControlMeasure']), includeLinked: true });
        expect(found.map(c => [c.element.id, c.linked.map(r => r.id)])).toEqual([['p::stop', ['r3']], ['p::brake', []]]);
        expect(addCandidates(risk, links, model, registries, 'brake', { kinds: new Set(['Hazard']) })).toEqual([]);
        // Before anything is typed or ticked: the links it has, and nothing else.
        const current = addCandidates(risk, links, model, registries, '', { linkedOnly: true }).map(c => c.element.id);
        expect([...current].sort()).toEqual(['p::hazA', 'p::hazB', 'p::stop']);
    });

    it('does not search the model for one character', () => {
        expect(addCandidates(risk, [], model, registries, 'r')).toEqual([]);
    });
});
