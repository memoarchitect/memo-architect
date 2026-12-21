import { describe, expect, it } from 'vitest';
import type { MemoModelDTO } from '@engine/browser';
import { functionMap, functionTraces, traceCandidates } from '../lib/function-map';

type Element = MemoModelDTO['elements'][string];
const element = (id: string, kind = 'SystemFunction', construct = 'action') => ({ id, name: id, kind, construct, attributes: {} }) as unknown as Element;
const link = (type: string, sourceId: string, targetId: string) => ({ id: `${type}:${sourceId}:${targetId}`, type, sourceId, targetId });
const relation = (name: string, sourceEnd: object, targetEnd: object) => ({ name, label: name, layer: '', isTrace: true, sourceEnd, targetEnd });
const model = (elements: Element[], relationships: unknown[]) => ({
    elements: Object.fromEntries(elements.map(item => [item.id, item])), relationships,
    registries: { kinds: ['SystemFunction', 'MemoRequirementElement', 'RiskItem', 'RiskControlMeasure', 'MemoVerificationCase'].map(name => ({ name })), relationships: [
        relation('derivesFrom', { name: 'driver' }, { name: 'requirement', type: 'MemoRequirementElement' }),
        relation('satisfiedBy', { name: 'requirement', type: 'MemoRequirementElement' }, { name: 'element' }),
        relation('testedByUsability', { name: 'task' }, { name: 'test', type: 'MemoVerificationCase' }),
        relation('verifiedBy', { name: 'element' }, { name: 'test', type: 'MemoVerificationCase' }),
    ] },
}) as unknown as MemoModelDTO;

describe('the function map', () => {
    const tree = (parts: number) => {
        const functions = [element('top'), ...Array.from({ length: parts }, (_, index) => element(`part${index}`)), element('leaf')];
        const parents = new Map<string, string | undefined>([...functions.slice(1).map(fn => [fn.id, 'top'] as const), ['leaf', 'part1']]);
        return functionMap(functions, parents);
    };

    it('draws a small tree whole and keeps its main functions as the parts of the top one', () => {
        const map = tree(3);
        expect(map.whole?.id).toBe('top');
        expect(map.areas.map(area => area.id)).toEqual(['part0', 'part1', 'part2']);
        expect(map.within('top').map(row => [row.element.id, row.depth])).toEqual([['top', 0], ['part0', 1], ['part1', 1], ['leaf', 2], ['part2', 1]]);
        expect(map.areaOf('leaf')).toBe('part1');
        expect(map.trail('leaf')).toBe('part1');
    });

    it('draws a large tree one main function at a time', () => {
        const map = tree(60);
        expect(map.whole).toBeUndefined();
        expect(map.within('part1').map(row => row.element.id)).toEqual(['part1', 'leaf']);
    });
});

describe('what traces to a function', () => {
    const elements = [element('fn'), element('part', 'Component', 'part'), element('own', 'MemoRequirementElement', 'requirement'), element('other', 'MemoRequirementElement', 'requirement'),
        element('derived', 'MemoRequirementElement', 'requirement'), element('test', 'MemoVerificationCase', 'verification'), element('usability', 'MemoVerificationCase', 'verification')];

    it('counts only links that say so, and keeps those of the component it is allocated to apart', () => {
        const traces = functionTraces(model(elements, [link('satisfiedBy', 'own', 'fn'), link('satisfiedBy', 'other', 'part'), link('derivesFrom', 'fn', 'derived'),
            link('testedByUsability', 'fn', 'usability'), link('verifiedBy', 'own', 'test')]), new Map([['fn', ['part']]]))('fn');
        expect(traces.requirement.map(item => item.element.id)).toEqual(['own']);
        expect(traces.placed.requirement.map(item => item.element.id)).toEqual(['other']);
        expect(traces.test.map(item => [item.element.id, item.via?.id, item.link])).toEqual([['test', 'own', undefined]]);
        expect(traces.untested).toEqual([]);
    });

    it('offers the relation the group means, and no test that already checks something else', () => {
        const subject = model(elements, [link('verifiedBy', 'part', 'test')]);
        expect(traceCandidates(subject, elements[0], 'requirement', undefined).map(item => [item.option.definition.name, item.option.sourceId, item.option.targetId])[0]).toEqual(['satisfiedBy', 'derived', 'fn']);
        expect(traceCandidates(subject, elements[0], 'test', undefined).map(item => [item.element.id, item.option.definition.name])).toEqual([['usability', 'verifiedBy']]);
    });
});
