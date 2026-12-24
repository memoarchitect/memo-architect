import { describe, expect, it } from 'vitest';
import type { MemoModelDTO } from '@engine/browser';
import { groupUseCases, performersToOffer, stepLinks, summarizeUseCases } from '../lib/operational-steps';

const kinds = ['OperationalCapability', 'OperationalUseCase', 'OperationalWorkflow', 'Scenario', 'OperativeScenario', 'ScenarioStep', 'OperativeAction', 'User', 'System', 'SystemFunction'];
const supers: Record<string, string> = { OperationalUseCase: 'UseCase', OperationalWorkflow: 'Workflow', OperativeScenario: 'Scenario', OperativeAction: 'ScenarioStep' };

function build() {
    const elements: Record<string, unknown> = {}; const relationships: unknown[] = []; const children = new Map<string, string[]>();
    const add = (id: string, kind: string, name = id, more = {}) => { elements[id] = { id, kind, name, attributes: {}, construct: kind.endsWith('Action') || kind.endsWith('Function') || kind.endsWith('Scenario') ? 'action' : 'part', ...more }; return id; };
    const link = (type: string, sourceId: string, targetId: string) => { relationships.push({ id: `${type}:${sourceId}:${targetId}`, type, sourceId, targetId }); };
    const model = { elements, relationships, registries: { kinds: [...kinds.map(name => ({ name, superType: supers[name] })), { name: 'UseCase' }, { name: 'Workflow' }], relationships: [] } } as unknown as MemoModelDTO;
    const useCase = (id: string, steps: number) => {
        add(id, 'OperationalUseCase'); add(`${id}-w`, 'OperationalWorkflow'); add(`${id}-s`, 'OperativeScenario', undefined, { owner: `${id}-w` });
        children.set(id, [`${id}-w`]); children.set(`${id}-w`, [`${id}-s`]);
        for (let at = 0; at < steps; at++) add(`${id}-${at}`, 'OperativeAction', undefined, { owner: `${id}-s` });
    };
    return { model, children, add, link, useCase, cases: () => Object.values(model.elements).filter(element => element.kind === 'OperationalUseCase') };
}

describe('who does an operational step', () => {
    it('reads a reused activity, and keeps the system apart from the people', () => {
        const { model, add, link } = build();
        add('step', 'Other', 'step', { construct: 'action' }); add('activity', 'OperativeAction', 'Load the reservoir'); add('nurse', 'User'); add('pump', 'System'); add('fn', 'SystemFunction');
        link('performs', 'step', 'activity'); link('performs', 'nurse', 'activity'); link('performs', 'pump', 'activity');
        const before = stepLinks(model);
        expect(before.people('step').map(item => item.id)).toEqual(['nurse']);
        expect(before.title(model.elements.step)).toBe('Load the reservoir');
        expect([before.helped('step'), before.functions('step')]).toEqual([true, []]);
        link('performs', 'activity', 'fn');
        expect(stepLinks(model).functions('step').map(item => item.id)).toEqual(['fn']);
    });
});

describe('who a step can be given to', () => {
    it('offers the system being worked on once, beside the people and the other systems it meets', () => {
        const { model, add } = build();
        add('nurse', 'User'); add('Arm', 'System', 'Arm', { isDefinition: true }); add('Cell', 'System', 'Cell', { isDefinition: true });
        add('Cell::arm', 'System'); add('Cell::feeder', 'System');
        model.workspaceMembership = { definitionOf: { 'Cell::arm': 'Arm', 'Cell::feeder': 'Feeder' } } as never;
        const offered = (level: string, workspace: string) => performersToOffer(model, level, workspace).map(item => item.id);
        expect(offered('operational', 'Arm')).toEqual(['nurse', 'Arm', 'Cell::feeder']);
        expect(offered('operational', 'Cell')).toEqual(['nurse', 'Cell', 'Cell::arm', 'Cell::feeder']);
        expect(offered('clinical', 'Arm')).toEqual(['nurse']);
    });
});

describe('the rows of use cases', () => {
    it('puts cases under no capability in one row when the model has none', () => {
        const { model, children, useCase, cases } = build();
        useCase('a', 1); useCase('b', 0);
        const groups = groupUseCases(model, summarizeUseCases(model, children, cases()), has => has ? 'Other' : 'Use cases');
        expect(groups.map(group => [group.title, group.cases.map(item => [item.useCase.id, item.steps])])).toEqual([['Use cases', [['a', 1], ['b', 0]]]]);
    });

    it('lists a hundred use cases by capability, each once, within a second', () => {
        const { model, children, add, link, useCase, cases } = build();
        add('surgeon', 'User');
        for (let row = 0; row < 10; row++) {
            add(`capability${row}`, 'OperationalCapability');
            for (let at = 0; at < 10; at++) {
                const id = `case${row}-${at}`; useCase(id, 7); link('enablesUseCase', `capability${row}`, id);
                for (let step = 0; step < 7; step++) link('performs', 'surgeon', `${id}-${step}`);
            }
        }
        for (let at = 0; at < 500; at++) add(`fn${at}`, 'SystemFunction');
        const started = performance.now();
        const groups = groupUseCases(model, summarizeUseCases(model, children, cases()), () => 'Other');
        expect(performance.now() - started).toBeLessThan(1000);
        expect(groups).toHaveLength(10);
        expect(new Set(groups.flatMap(group => group.cases.map(item => item.useCase.id))).size).toBe(100);
        expect(groups[0].cases[0]).toMatchObject({ steps: 7, waiting: 0 });
    });
});
