// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import type { MemoElement, MemoModelDTO } from '@engine/browser';
import { WorkflowReader } from '../views/WorkReader';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const el = (id: string, kind: string, name: string, extra: Partial<MemoElement> = {}) => ({ id, kind, name, construct: 'action', attributes: {}, ...extra }) as MemoElement;
const elements = [
    el('treatment', 'Treatment', 'Repair', { construct: 'part' }),
    el('flow', 'ClinicalWorkflow', 'Repair', { doc: 'How the repair is done.', attributes: { preCondition: 'The patient is ready.', postCondition: 'The site is closed.' } }),
    el('flow::main', 'OperativeScenario', 'Planned repair', { owner: 'flow' }),
    el('flow::main::cut', 'OperativeAction', 'Open the site', { owner: 'flow::main' }),
    el('flow::stop', 'OperativeScenario', 'Stop early', { owner: 'flow', attributes: { scenarioKind: 'ScenarioKind::alternate', trigger: 'The team decides to stop.' } }),
    el('flow::stop::close', 'OperativeAction', 'Close the site', { owner: 'flow::stop' }),
];
const model = {
    elements: Object.fromEntries(elements.map(item => [item.id, item])),
    relationships: [{ id: 'has', type: 'hasWorkflow', sourceId: 'treatment', targetId: 'flow' }],
    registries: {
        kinds: [
            { name: 'ClinicalUseCase', label: 'Clinical use case' }, { name: 'ClinicalWorkflow', label: 'Clinical workflow' },
            { name: 'OperativeScenario', label: 'Scenario' }, { name: 'OperativeAction', label: 'Step' },
            { name: 'Treatment', label: 'Treatment', superType: 'MemoPart', items: [{ name: 'how', isReference: true, type: 'ClinicalWorkflow' }] },
        ],
        relationships: [{ name: 'hasWorkflow', label: 'has workflow', targetEnd: { type: 'ClinicalWorkflow' } }],
    },
} as unknown as MemoModelDTO;

let root: Root, container: HTMLDivElement;
const open = (address: string) => {
    container = document.createElement('div'); document.body.append(container); root = createRoot(container);
    act(() => root.render(<MemoryRouter initialEntries={[address]}><WorkflowReader model={model} level="clinical" picture={() => undefined} /></MemoryRouter>));
};
const click = (name: string) => act(() => [...container.querySelectorAll('button')].find(item => item.textContent === name)!.click());
const h1 = () => container.querySelector('h1')!.textContent;
afterEach(() => { act(() => root.unmount()); container.remove(); });

describe('the pages of a workflow', () => {
    it('names the workflow and its scenarios on the page of its subject, and leaves the steps to the workflow page', () => {
        open('/clinical?subject=treatment');
        const section = container.querySelector('section.wr-sub[aria-label="Repair"]')!;
        expect(section.textContent).toContain('Scenarios: Planned repair and Stop early.');
        expect(container.textContent).not.toContain('Open the site');
        act(() => section.querySelector<HTMLButtonElement>('h3 button')!.click());
        expect(container.querySelector('.wr-eyebrow')!.textContent).toBe('Clinical workflow');
        expect(container.querySelector('[aria-label="Where you are"]')!.textContent).toBe('Clinical/Repair/Workflow');
    });

    it('says where the work begins and ends once, on the workflow, and what differs on an alternate', () => {
        open('/clinical?workflow=flow');
        const bounds = [...container.querySelectorAll('.wr-bounds')].map(item => item.textContent);
        expect(bounds).toEqual(['Before it startsThe patient is ready.When it endsThe site is closed.', 'Starts whenThe team decides to stop.']);
        expect(container.querySelector('.wr-details')!.textContent).not.toContain('The patient is ready.');
    });

    it('puts each step under the scenario that has it', () => {
        open('/clinical?workflow=flow');
        const scenario = (name: string) => container.querySelector(`section[aria-label="${name}"]`)!.textContent;
        expect(scenario('Planned repair')).toContain('Nominal scenario');
        expect(scenario('Planned repair')).toContain('Open the site');
        expect(scenario('Planned repair')).not.toContain('Close the site');
        expect(scenario('Stop early')).toContain('Alternate scenario');
        expect(scenario('Stop early')).toContain('Close the site');
    });

    it('opens a scenario from the page of its subject', () => {
        open('/clinical?subject=treatment');
        click('Stop early');
        expect(h1()).toBe('Stop early');
    });
});
