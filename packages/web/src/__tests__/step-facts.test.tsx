// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { MemoModelDTO } from '@engine/browser';
import { StepFacts, StepFields, missingStepFacts } from '../components/StepFacts';
import { stepLinks } from '../lib/operational-steps';
import { assignLanes } from '../views/templates/actionflow-view';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const kind = (name: string, superType?: string, attributes: object[] = [], additionalSuperTypes?: string[]) => ({ name, label: name, superType, additionalSuperTypes, attributes, layer: 'operational' });
const element = (id: string, kindName: string, name: string, construct = 'part', attributes = {}) => ({ id, kind: kindName, name, construct, attributes, file: 'm.sysml' });
const model = () => ({
    elements: {
        shared: element('shared', 'OperativeAction', 'Map the chamber', 'action', { expectedDuration: '30 [min]', expectedDifficulty: 'DemandLevelKind::high' }),
        reuse: element('reuse', 'OperativeAction', 'reuse', 'action'),
        other: element('other', 'OperativeAction', 'Close', 'action', { expectedDuration: '<DurationValue>' }),
        catheter: element('catheter', 'WorkflowResource', 'Mapping catheter'), sheath: element('sheath', 'WorkflowResource', 'Sheath'),
        nurse: element('nurse', 'User', 'Nurse'), system: element('system', 'System', 'Mapping system'),
    },
    relationships: [
        { id: 'r1', type: 'performs', sourceId: 'reuse', targetId: 'shared' }, { id: 'r2', type: 'uses', sourceId: 'shared', targetId: 'catheter' },
        { id: 'r3', type: 'allocatedTo', sourceId: 'shared', targetId: 'nurse' }, { id: 'r4', type: 'performs', sourceId: 'system', targetId: 'shared' },
    ],
    enumerations: [{ name: 'DemandLevelKind', literals: ['low', 'high'] }],
    registries: { unitTable: { symbols: { units: { min: 'min', s: 's' }, prefixes: {} }, units: {}, prefixes: {} }, relationships: [], kinds: [kind('OperativeAction', 'ScenarioStep'), kind('ScenarioStep', undefined, [
        { name: 'expectedDuration', type: 'DurationValue', valueKind: 'quantity', multiplicity: { lower: 0, upper: 1 }, quantity: { unit: 's', powers: { s: 1 } } }, { name: 'expectedDifficulty', type: 'DemandLevelKind', valueKind: 'enum', multiplicity: { lower: 0, upper: 1 } },
    ]), kind('WorkflowResource'), kind('Tube', 'WorkflowResource'), kind('SteerableTube', 'Tube'), kind('TubeSystem', 'System', [], ['Tube']), kind('User'), kind('System')] },
}) as unknown as MemoModelDTO;
const draw = (node: React.ReactNode) => { const host = document.createElement('div'); const root = createRoot(host); document.body.append(host); act(() => root.render(node)); return host; };

describe('what a step uses and what it takes', () => {
    it('reads them through a reused step, and says once what no step states', () => {
        const m = model(); const links = stepLinks(m);
        expect(draw(<StepFacts model={m} stepId="reuse" links={links} />).textContent).toBe('Uses Mapping catheterExpected duration 30 minExpected difficulty high');
        expect(draw(<StepFacts model={m} stepId="other" links={links} />).textContent).toBe('');
        expect(missingStepFacts([m.elements.other], links)).toBe('Not specified for these steps: instruments, expected duration, expected difficulty.');
        expect(missingStepFacts([m.elements.reuse, m.elements.other], links)).toBeUndefined();
    });

    it('offers a product that is an instrument to an operational step and not to a clinical one', () => {
        const m = model(); const calls = { onEffort: vi.fn(), onUse: vi.fn(), onNewResource: vi.fn(), onStopUsing: vi.fn() };
        m.elements.product = element('product', 'TubeSystem', 'Our tube') as never;
        m.elements.mention = element('mention', 'TubeSystem', 'Our tube, referred to', 'part', { isReference: 'true' }) as never;
        const offered = (level: string) => {
            const at = { ...m, operationalLevels: { shared: level } } as unknown as MemoModelDTO;
            const host = draw(<StepFields model={at} step={at.elements.shared} links={stepLinks(at)} disabled={false} {...calls} />);
            return [...host.querySelector<HTMLSelectElement>('[aria-label="Add something the step uses"]')!.options].map(option => option.text);
        };
        expect(offered('clinical')).toEqual(['+ Instrument…', 'Sheath', 'New instrument…']);
        expect(offered('operational')).toEqual(['+ Instrument…', 'Our tube', 'Sheath', 'New instrument…']);
    });

    it('names the type of what a step uses only when its name does not say it', () => {
        const m = model(); m.elements.catheter.kind = 'Tube';
        expect(draw(<StepFacts model={m} stepId="shared" links={stepLinks(m)} />).textContent).toContain('Uses Mapping catheter (Tube)');
        m.elements.catheter.name = 'Mapping tube';
        expect(draw(<StepFacts model={m} stepId="shared" links={stepLinks(m)} />).textContent).toContain('Uses Mapping tubeExpected duration');
    });

    it('edits time once the field is left, difficulty at once, and offers only resources as instruments', () => {
        const m = model(); const calls = { onEffort: vi.fn(), onUse: vi.fn(), onNewResource: vi.fn(), onStopUsing: vi.fn() };
        const host = draw(<StepFields model={m} step={m.elements.shared} links={stepLinks(m)} disabled={false} {...calls} />);
        const set = (field: HTMLInputElement | HTMLSelectElement, value: string) => act(() => {
            Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, value);
            field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
        });
        const time = host.querySelector<HTMLInputElement>('[aria-label="Expected duration"]')!;
        set(time, '45'); expect(calls.onEffort).not.toHaveBeenCalled();
        act(() => { time.focus(); time.blur(); });
        expect(calls.onEffort).toHaveBeenLastCalledWith(m.elements.shared, 'expectedDuration', '45 [min]');
        set(host.querySelector('[aria-label="Expected difficulty"]')!, 'DemandLevelKind::low');
        expect(calls.onEffort).toHaveBeenLastCalledWith(m.elements.shared, 'expectedDifficulty', 'DemandLevelKind::low');
        const add = host.querySelector<HTMLSelectElement>('[aria-label="Add something the step uses"]')!;
        expect([...add.options].map(option => option.text)).toEqual(['+ Instrument…', 'Sheath', 'New instrument…']);
        set(add, 'sheath'); expect(calls.onUse).toHaveBeenCalledWith(m.elements.shared, 'sheath');
        set(host.querySelector('[aria-label="Add something the step uses"]')!, '__new');
        // Every type below the resource, the project's own included, but no product that is also a system.
        const type = host.querySelector<HTMLSelectElement>('[aria-label="Type of the instrument"]')!;
        expect([...type.options].map(option => option.text)).toEqual(['Type…', 'WorkflowResource', '\u2003Tube', '\u2003\u2003SteerableTube']);
        set(host.querySelector('[aria-label="Name of the instrument"]')!, 'Long one');
        expect(host.querySelector<HTMLButtonElement>('form button')!.disabled).toBe(true);
        set(type, 'SteerableTube');
        act(() => host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
        expect(calls.onNewResource).toHaveBeenCalledWith(m.elements.shared, 'Long one', 'SteerableTube');
        act(() => host.querySelector<HTMLButtonElement>('[aria-label="Stop using Mapping catheter"]')!.click());
        expect(calls.onStopUsing).toHaveBeenCalledWith(m.elements.shared, 'catheter');
    });

    it('puts a step a person is allocated and the system performs in one lane that names both', () => {
        const m = model();
        expect(assignLanes([m.elements.shared], m).lanes.map(lane => lane.label)).toEqual(['Nurse, Mapping system']);
    });
});
