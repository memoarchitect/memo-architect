// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { forgetTileViews } from '../lib/tile-view';
import type { MemoElement, MemoModelDTO } from '@engine/browser';
import { WorkflowReader } from '../views/WorkReader';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const el = (id: string, kind: string, name: string, extra: Partial<MemoElement> = {}) => ({ id, kind, name, construct: 'action', attributes: {}, ...extra }) as MemoElement;
const elements = [
    el('treatment', 'Treatment', 'Repair', { construct: 'part' }),
    el('flow', 'ClinicalWorkflow', 'Repair', { doc: 'How the repair is done.', attributes: { preCondition: 'The patient is ready.', postCondition: 'The site is closed.' } }),
    el('flow::main', 'ClinicalScenario', 'Planned repair', { owner: 'flow' }),
    el('flow::main::cut', 'ClinicalStep', 'Open the site', { owner: 'flow::main' }),
    el('flow::stop', 'ClinicalScenario', 'Stop early', { owner: 'flow', attributes: { scenarioKind: 'ScenarioKind::alternate', trigger: 'The team decides to stop.' } }),
    el('flow::stop::close', 'ClinicalStep', 'Close the site', { owner: 'flow::stop' }),
];
const model = {
    elements: Object.fromEntries(elements.map(item => [item.id, item])),
    relationships: [{ id: 'has', type: 'hasWorkflow', sourceId: 'treatment', targetId: 'flow' }],
    registries: {
        kinds: [
            { name: 'ClinicalUseCase', label: 'Clinical use case' }, { name: 'ClinicalWorkflow', label: 'Clinical workflow' },
            { name: 'Scenario' }, { name: 'ClinicalScenario', label: 'Clinical scenario', superType: 'Scenario' }, { name: 'OperativeScenario', label: 'Operative scenario', superType: 'Scenario' },
            { name: 'ScenarioStep' }, { name: 'ClinicalStep', label: 'Clinical step', superType: 'ScenarioStep' }, { name: 'OperativeAction', label: 'Operative step', superType: 'ScenarioStep' },
            { name: 'Treatment', label: 'Treatment', superType: 'MemoPart', items: [{ name: 'how', isReference: true, type: 'ClinicalWorkflow' }] },
        ],
        relationships: [{ name: 'hasWorkflow', label: 'has workflow', targetEnd: { type: 'ClinicalWorkflow' } }],
    },
} as unknown as MemoModelDTO;

let root: Root, container: HTMLDivElement;
const open = (address: string, shown = model) => {
    container = document.createElement('div'); document.body.append(container); root = createRoot(container);
    act(() => root.render(<MemoryRouter initialEntries={[address]}><WorkflowReader model={shown} level="clinical" picture={() => undefined} /></MemoryRouter>));
};
const press = (selector: string, text: string) => act(() => [...container.querySelectorAll<HTMLButtonElement>(selector)].find(item => item.textContent!.startsWith(text))!.click());
const tiles = () => [...container.querySelectorAll('.library-cover strong')].map(item => item.textContent);
const sections = () => [...container.querySelectorAll('.se-group')].map(item => item.textContent);
const numbers = () => [...container.querySelectorAll('.se-kpi')].map(item => item.textContent);
const related = () => [...container.querySelectorAll('.se-table tbody tr')].map(item => [...item.children].map(cell => cell.textContent).slice(0, 3).join(' | '));
const contents = () => [...container.querySelectorAll('.book-section')].map(item => item.textContent);
const current = () => container.querySelector('.book-section[aria-current]')!.textContent;
const h1 = () => container.querySelector('h1')!.textContent;
afterEach(() => { forgetTileViews(); act(() => root.unmount()); container.remove(); });

describe('the pages of a workflow', () => {
    it('lists what has a workflow, and reads it as one book down to a scenario', () => {
        open('/clinical');
        expect(tiles()).toEqual(['Repair']);
        press('.library-cover', 'Repair');
        expect(h1()).toBe('1.1 Overview');
        expect(contents()).toEqual(['1.1Overview', '1.2Relations', '1.3Properties']);
        press('.book-chapter', '2.Clinical workflow');
        expect(h1()).toBe('2.1 Overview');
        expect(tiles()).toEqual(['Planned repair', 'Stop early']);
        press('.library-cover', 'Stop early');
        expect(h1()).toBe('2.1 Stop early');
        expect(current()).toBe('2.1Overview');
    });

    it('says what is not specified on the procedure, and not that a system is missing', () => {
        open('/clinical?subject=treatment');
        expect(numbers()).toEqual(['1Clinical step', '2Clinical scenarios']);
        expect(container.querySelector('.wr-missing')?.textContent).toBe('Not specified: people, instruments, expected duration and expected difficulty.');
    });

    it('turns from page to page, the scenarios after the page that lists them', () => {
        open('/clinical?workflow=flow');
        expect(h1()).toBe('2.1 Overview');
        press('.book-sheet > footer [data-next=true]', 'Next section');
        expect(h1()).toBe('2.1 Planned repair');
        press('.book-sheet > footer [data-next=true]', 'Next section');
        expect(h1()).toBe('2.1 Stop early');
        press('.book-sheet > footer [data-next=true]', 'Next section');
        expect(h1()).toBe('2.2 Relations');
    });

    it('leaves the steps to the page of the scenario that has them', () => {
        open('/clinical?workflow=flow');
        expect(container.textContent).toContain('Nominal · 1 step');
        expect(container.textContent).not.toContain('Open the site');
        press('.library-cover', 'Planned repair');
        press('.fe-toolbar .ui-segment', 'Tiles');
        expect(container.querySelector('.fe-tiles')!.textContent).toContain('Open the site');
        expect(container.textContent).not.toContain('Close the site');
    });

    it('says where the work begins and ends on the workflow, and what differs on an alternate', () => {
        open('/clinical?workflow=flow');
        expect(sections().slice(1)).toEqual(['PreconditionThe patient is ready.', 'PostconditionThe site is closed.']);
        press('.library-cover', 'Planned repair');
        // A step that leads to no operative workflow is complete: nothing is said about it.
        expect(sections()).toEqual([]);
        press('.wr-case', 'Stop early');
        expect(sections()[0]).toBe('TriggerThe team decides to stop.');
    });

    it('shows the pages as tiles, and opens the one that is pressed', () => {
        open('/clinical?subject=treatment&layout=tiles');
        press('.library-chapter', 'Relations');
        expect(h1()).toBe('1.2 Relations');
        expect(related()).toEqual(['Repair | has workflow | Outgoing →']);
    });

    it('shows only its own level: the steps have no view of the system or its functions', () => {
        open('/clinical?workflow=flow&scenario=flow::main');
        expect([...container.querySelectorAll('.fe-toolbar .ui-segment')].map(item => item.textContent)).toEqual(['Diagram', 'Tiles', 'Tree']);
    });
});

describe('the list of a level', () => {
    const grouped = { ...model, elements: { ...model.elements, ...Object.fromEntries([
        el('all', 'ClinicalUseCase', 'Treat'), el('soft', 'ClinicalUseCase', 'Treat soft tissue'), el('mend', 'ClinicalUseCase', 'Mend'), el('test', 'ClinicalUseCase', 'Test'),
    ].map(item => [item.id, item])) }, relationships: [...model.relationships,
        { id: 's1', type: 'specialization', sourceId: 'soft', targetId: 'all' }, { id: 's2', type: 'specialization', sourceId: 'mend', targetId: 'soft' },
        { id: 'i1', type: 'includesStep', sourceId: 'all', targetId: 'test' }, { id: 'r1', type: 'realizesUseCase', sourceId: 'flow', targetId: 'mend' }] } as unknown as MemoModelDTO;

    it('groups by what a use case is a kind of, as rows of tiles or tables that fold', () => {
        open('/clinical?view=tiles', grouped);
        expect([...container.querySelectorAll('.ui-shelf-title')].map(item => item.textContent)).toEqual(['Treat soft tissue']);
        expect(tiles()).toEqual(['Repair']);
        press('.ui-segment[aria-label=Table]', '');
        expect(container.querySelector('.ui-table tbody tr')!.textContent).toBe('Repair2');
        press('.ui-shelf-fold', 'Treat soft tissue');
        expect(container.querySelector('.ui-shelf-body')!.hasAttribute('hidden')).toBe(true);
    });

    it('draws the use cases as a tree whose boxes open their pages, apart from what can be included', () => {
        open('/clinical', grouped);
        expect([...container.querySelectorAll('.dt-root, .dt-card')].map(item => item.textContent)).toEqual(['Treat', 'Treat soft tissue', 'Repair']);
        expect(container.querySelector('.wr-optional')!.textContent).toBe('includesStepTest');
        press('.dt-card', 'Repair');
        expect(container.querySelector('.book-sheet small')!.textContent).toBe('Treatment · Chapter 01');
        expect(tiles()).toEqual(['Planned repair', 'Stop early']);
    });

    it('lists the same groups in the explorer, down to the scenarios', () => {
        open('/clinical?view=explorer', grouped);
        const rows = () => [...container.querySelectorAll('.ui-tree .ex-row-main')].map(item => item.getAttribute('aria-label') ?? item.textContent);
        expect(rows()).toHaveLength(1);
        act(() => (container.querySelector('.ui-tree .ex-row-chevron') as HTMLElement).click());
        expect(rows()).toHaveLength(2);
    });

    it('reads a use case one procedure carries out as that procedure, with its workflow and scenarios', () => {
        const stated = { ...grouped, elements: { ...grouped.elements, mend: { ...grouped.elements.mend, doc: 'The tissue is mended.', attributes: { trigger: 'The tissue is torn.' } } } } as MemoModelDTO;
        open('/clinical?group=mend&tab=diagram', stated);
        expect(container.querySelector('.book-sheet h2')!.textContent).toBe('Repair');
        expect(tiles()).toEqual(['Planned repair', 'Stop early']);
        expect(container.querySelector('.book-sheet')!.textContent).toContain('The tissue is mended.');
        expect(sections().some(item => item!.includes('The tissue is torn.'))).toBe(true);
        expect(container.textContent).not.toContain('Mend');
    });

    it('keeps the page of a use case that groups others, with the procedures under it', () => {
        open('/clinical?group=soft', grouped);
        expect(container.querySelector('.book-sheet h2')!.textContent).toBe('Treat soft tissue');
        expect(tiles()).toEqual(['Repair']);
    });

    it('says what a procedure specializes and includes, and does not name its use case beside it', () => {
        open('/clinical?subject=treatment&tab=relations', grouped);
        expect(related()).toEqual(['Repair | has workflow | Outgoing →', 'Treat soft tissue | specialization | Outgoing →', 'Test | includesStep | Outgoing →']);
    });
});

describe('a procedure that is itself a use case', () => {
    const kinds = [...model.registries!.kinds!.filter(kind => kind.name !== 'ClinicalUseCase' && kind.name !== 'ClinicalWorkflow'), { name: 'UseCase' }, { name: 'Workflow' },
        { name: 'ClinicalUseCase', label: 'Clinical use case', superType: 'UseCase' }, { name: 'ClinicalWorkflow', label: 'Clinical workflow', superType: 'Workflow' },
        { name: 'Procedure', label: 'Procedure', superType: 'ClinicalUseCase', items: [{ name: 'how', isReference: true, type: 'ClinicalWorkflow' }], parts: [{ name: 'results', type: 'Result' }] }, { name: 'Result', label: 'Result' }];
    const stated = { elements: { ...Object.fromEntries(elements.filter(item => item.id.startsWith('flow')).map(item => [item.id, item])), ...Object.fromEntries([
        el('all', 'Procedure', 'Treat'), el('soft', 'Procedure', 'Treat soft tissue'), el('repair', 'Procedure', 'Repair', { doc: 'The tissue is mended.', attributes: { trigger: 'The tissue is torn.' } }), el('repair::closed', 'Result', 'Closed', { owner: 'repair' }),
        el('later', 'Procedure', 'Repair later'), el('test', 'Procedure', 'Test'), el('nurse', 'User', 'Nurse'),
    ].map(item => [item.id, item])) }, relationships: [
        { id: 'h', type: 'hasWorkflow', sourceId: 'repair', targetId: 'flow' }, { id: 's1', type: 'specialization', sourceId: 'soft', targetId: 'all' }, { id: 's2', type: 'specialization', sourceId: 'repair', targetId: 'soft' },
        { id: 's3', type: 'specialization', sourceId: 'later', targetId: 'soft' }, { id: 'i1', type: 'includesStep', sourceId: 'all', targetId: 'test' }, { id: 'p', type: 'participatesIn', sourceId: 'nurse', targetId: 'repair' }],
    registries: { kinds, relationships: [{ name: 'hasWorkflow', label: 'has workflow', sourceEnd: { type: 'Procedure' }, targetEnd: { type: 'ClinicalWorkflow' } }] } } as unknown as MemoModelDTO;

    it('is listed once under its general one, and one that others can include stands apart', () => {
        open('/clinical?view=tiles', stated);
        expect([...container.querySelectorAll('.ui-shelf-title')].map(item => item.textContent)).toEqual(['Treat soft tissue', 'includesStep']);
        expect(tiles()).toEqual(['Repair', 'Repair later', 'Test']);
    });

    it('is one box of the tree, and opens its page with the workflow, goal and results', () => {
        open('/clinical?view=diagram', stated);
        expect([...container.querySelectorAll('.dt-root, .dt-card')].map(item => item.textContent)).toEqual(['Treat', 'Treat soft tissue', 'Repair', 'Repair later']);
        press('.dt-card', 'Repair');
        expect(tiles()).toEqual(['Planned repair', 'Stop early']);
        expect(container.querySelector('.book-sheet')!.textContent!.split('The tissue is mended.')).toHaveLength(2);
        expect(sections()).toEqual(expect.arrayContaining(['TriggerThe tissue is torn.', expect.stringContaining('Closed')]));
    });

    it('says each of its relations once', () => {
        open('/clinical?subject=repair&tab=relations', stated);
        expect(related().sort()).toEqual(['Nurse | participatesIn | ← Incoming', 'Repair | has workflow | Outgoing →', 'Test | includesStep | Outgoing →', 'Treat soft tissue | specialization | Outgoing →']);
    });

    it('reads a general one as the heading of the others', () => {
        open('/clinical?group=soft', stated);
        expect(container.querySelector('.book-sheet h2')!.textContent).toBe('Treat soft tissue');
        expect(tiles()).toEqual(['Repair', 'Repair later']);
    });
});

describe('a clinical step an operative workflow refines', () => {
    it('names the workflow and its scenario beside the step, and no other step', () => {
        const linked = { ...model, elements: { ...model.elements, ...Object.fromEntries([
            el('ops', 'OperationalWorkflow', 'Repair with the system'), el('ops::main', 'OperativeScenario', 'Assisted repair', { owner: 'ops' }), el('ops::main::guide', 'OperativeAction', 'Guide the cut', { owner: 'ops::main' }),
        ].map(item => [item.id, item])) }, relationships: [...model.relationships, { id: 'o1', type: 'realizes', sourceId: 'ops', targetId: 'flow::main::cut' }],
        registries: { ...model.registries, kinds: [...model.registries!.kinds!, { name: 'OperationalWorkflow', label: 'Operative workflow' }] } } as unknown as MemoModelDTO;
        open('/clinical?workflow=flow&scenario=flow::main', linked);
        expect(sections().at(-1)).toContain('Operative workflows');
        expect(container.querySelector('.ui-table tbody tr')!.textContent).toBe('Open the siteRepair with the systemAssisted repair');
    });
});
