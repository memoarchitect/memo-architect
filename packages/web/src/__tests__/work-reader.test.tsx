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
const press = (selector: string, text: string) => act(() => [...container.querySelectorAll<HTMLButtonElement>(selector)].find(item => item.textContent!.startsWith(text))!.click());
const tiles = () => [...container.querySelectorAll('.wr-tiles .library-cover strong')].map(item => item.textContent);
const conditions = () => [...container.querySelectorAll('.wr-profile-card')].map(item => item.textContent);
const trail = () => container.querySelector('[aria-label="Where you are"]')!.textContent;
const h1 = () => container.querySelector('h1')!.textContent;
afterEach(() => { act(() => root.unmount()); container.remove(); });

describe('the pages of a workflow', () => {
    it('goes from the subject to its workflow to a scenario, each on its own page', () => {
        open('/clinical?subject=treatment');
        expect(tiles()).toEqual([]);
        press('.wr-tab', 'Workflows');
        expect(tiles()).toEqual(['Repair']);
        press('.library-cover', 'Repair');
        expect(container.querySelector('.wr-eyebrow')!.textContent).toBe('Clinical workflow');
        expect(trail()).toBe('Clinical/Repair/Workflow');
        expect(tiles()).toEqual(['Planned repair', 'Stop early']);
        press('.library-cover', 'Stop early');
        expect(h1()).toBe('Stop early');
        expect(trail()).toBe('Clinical/Repair/Workflow/Stop early');
    });

    it('leaves the steps to the page of the scenario that has them', () => {
        open('/clinical?workflow=flow');
        expect(container.textContent).toContain('Nominal · 1 step');
        expect(container.textContent).not.toContain('Open the site');
        press('.library-cover', 'Planned repair');
        press('.fe-segmented button', 'Tiles');
        expect(container.querySelector('.fe-tiles')!.textContent).toContain('Open the site');
        expect(container.textContent).not.toContain('Close the site');
    });

    it('says where the work begins and ends on the workflow, and what differs on an alternate', () => {
        open('/clinical?workflow=flow');
        expect(conditions()).toEqual(['Before it startsThe patient is ready.', 'When it endsThe site is closed.']);
        press('.library-cover', 'Planned repair');
        expect(conditions()).toEqual([]);
        press('.wr-case', 'Stop early');
        expect(conditions()).toEqual(['Starts whenThe team decides to stop.']);
    });

    it('keeps the open tab in the address, and starts the next page on its first tab', () => {
        open('/clinical?workflow=flow&tab=relations');
        expect(container.querySelector('.wr-tab[aria-selected=true]')!.textContent).toBe('Relations1');
        press('.wr-tag', 'Repair');
        expect(container.querySelector('.wr-tab[aria-selected=true]')!.textContent).toBe('Overview');
    });

    it('shows only its own level: the steps have no view of the system or its functions', () => {
        open('/clinical?workflow=flow');
        press('.library-cover', 'Planned repair');
        expect([...container.querySelectorAll('.fe-segmented button')].map(item => item.textContent)).toEqual(['Diagram', 'Tiles', 'Tree']);
    });
});
