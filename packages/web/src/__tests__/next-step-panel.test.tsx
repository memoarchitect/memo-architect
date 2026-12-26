// @vitest-environment jsdom
import { act } from 'react-dom/test-utils';
import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MemoModelDTO, Violation } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { NextStepPanel } from '../views/NextStepPanel';
import { writeOperational } from '../lib/operational-authoring';

const saved = new Map<string, string>();
vi.stubGlobal('localStorage', {
    getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => { saved.set(key, String(value)); },
    removeItem: (key: string) => { saved.delete(key); }, clear: () => saved.clear(),
});
vi.mock('../lib/operational-authoring', () => ({ writeOperational: vi.fn(async () => 'created') }));
vi.mock('../lib/functional-authoring', () => ({ createNativeFunction: vi.fn(async () => undefined) }));
vi.mock('../views/NewElementForm', () => ({ NewElementForm: ({ kinds }: { kinds: string[] }) => createElement('div', { 'data-testid': 'new-element-form' }, kinds.join(',')) }));

const kinds = [
    { name: 'System' }, { name: 'OperationalParticipant' }, { name: 'User', superType: 'OperationalParticipant' }, { name: 'OperationalEntity', superType: 'OperationalParticipant' },
    { name: 'UseContext' }, { name: 'IntendedUse' }, { name: 'UseCase' }, { name: 'OperationalUseCase', superType: 'UseCase' }, { name: 'ClinicalUseCase', superType: 'UseCase' },
    { name: 'Workflow' }, { name: 'OperationalWorkflow', superType: 'Workflow' }, { name: 'ClinicalWorkflow', superType: 'Workflow' },
    { name: 'Scenario' }, { name: 'OperativeScenario', superType: 'Scenario' }, { name: 'ClinicalScenario', superType: 'Scenario' }, { name: 'ScenarioStep' }, { name: 'OperativeAction', superType: 'ScenarioStep' }, { name: 'ClinicalStep', superType: 'ScenarioStep' }, { name: 'RiskItem' }, { name: 'Hazard', superType: 'RiskItem', label: 'Hazard' },
];
const writable = { declaration: { writable: true } };
const element = (id: string, kind: string, name: string, extra: Record<string, unknown> = {}) =>
    ({ id, kind, name, construct: 'part', attributes: {}, package: 'p', file: 'model/p.sysml', provenance: writable, ...extra });
type Edge = { type: string; sourceId: string; targetId: string };

function model(extra: ReturnType<typeof element>[], relationships: Edge[] = [], withContext = true): MemoModelDTO {
    const context = withContext ? [element('nurse', 'User', 'Nurse'), element('ward', 'UseContext', 'Ward'), element('intended', 'IntendedUse', 'Analgesia'),
        element('team', 'OperationalEntity', 'Care team'), element('pain', 'ClinicalUseCase', 'Manage pain', { construct: 'use case' }),
        element('painWf', 'ClinicalWorkflow', 'Pain management'), element('painPath', 'ClinicalScenario', 'Nominal pain', { construct: 'action', owner: 'painWf' }),
        element('assess', 'ClinicalStep', 'Assess pain', { construct: 'action', owner: 'painPath' })] : [];
    const contextLinks: Edge[] = withContext ? [{ type: 'participatesIn', sourceId: 'nurse', targetId: 'pain' }, { type: 'realizesUseCase', sourceId: 'painWf', targetId: 'pain' },
        { type: 'performs', sourceId: 'nurse', targetId: 'assess' }] : [];
    const elements = [element('pump', 'System', 'Pump'), ...context, ...extra];
    return {
        elements: Object.fromEntries(elements.map(item => [item.id, item])),
        relationships: [...contextLinks, ...relationships].map((edge, index) => ({ id: `r${index}`, ...edge })), errors: [], revision: 1,
        registries: { kinds, relationships: [] },
        workspaceMembership: { workspaces: [{ root: 'pump', name: 'Pump', scope: 'system' }], membership: Object.fromEntries(elements.map(item => [item.id, ['pump']])), unassigned: [] },
    } as unknown as MemoModelDTO;
}

const bolus = element('bolus', 'OperationalUseCase', 'Deliver bolus', { construct: 'use case' });
const servesPain: Edge = { type: 'realizes', sourceId: 'bolus', targetId: 'pain' };

let root: Root;
let host: HTMLDivElement;
const render = () => act(() => { root.render(createElement(MemoryRouter, null, createElement(NextStepPanel))); });
const text = () => host.textContent ?? '';
const question = () => host.querySelector('[data-testid="next-step-question"]')?.textContent;
const select = (target: HTMLSelectElement, value: string) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(target, value);
    target.dispatchEvent(new Event('change', { bubbles: true }));
});
const click = (target: Element | null | undefined) => act(async () => { (target as HTMLElement).click(); });

beforeEach(() => {
    saved.clear();
    vi.mocked(writeOperational).mockClear();
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    useModelStore.setState({ connected: true, pinned: null, workspace: 'pump', guide: null, validation: null });
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

describe('the Next step panel', () => {
    it('asks for a system before anything else', () => {
        useModelStore.setState({ model: model([]), workspace: null });
        render();
        expect(text()).toContain('Choose the system you are working on');
    });

    it('starts an empty system with its users, and shows only that question and where the build stands', () => {
        useModelStore.setState({ model: model([], [], false) });
        render();
        expect(host.querySelector('[data-testid="next-step-progress"]')?.textContent).toBe('Context · layer 1 of 8 · 3 questions left in this layer');
        expect(question()).toBe('Who uses Pump? Name the first user group.');
        expect(host.querySelector('[data-testid="new-element-form"]')?.textContent).toBe('User');
        // One question at a time: no list of what comes next, no second panel.
        expect(text()).not.toContain('Up next');
        expect(host.querySelectorAll('h2')).toHaveLength(1);
    });

    it('asks who takes part in an operational use case and writes the actor it is given', async () => {
        useModelStore.setState({ model: model([bolus], [servesPain]) });
        render();
        expect(host.querySelector('[data-testid="next-step-progress"]')?.textContent).toContain('Operational flows · layer 3 of 8');
        expect(question()).toBe('Who takes part in “Deliver bolus”? Pick a user or an external system.');
        select(host.querySelector('[data-testid="next-step-choice"]')!, 'nurse');
        await click(host.querySelector('[data-testid="next-step-save"]'));
        expect(writeOperational).toHaveBeenCalledWith({ workspace: 'pump', level: 'operational', operation: 'actor', sourceId: 'bolus', targetId: 'nurse' }, '');
    });

    it('asks for every unperformed step of a path in one form, and writes the ones answered', async () => {
        const steps = [bolus,
            element('delivery', 'OperationalWorkflow', 'Bolus delivery'),
            element('nominal', 'OperativeScenario', 'Nominal bolus', { construct: 'action', owner: 'delivery' }),
            element('program', 'OperativeAction', 'Program dose', { construct: 'action', owner: 'nominal' }),
            element('confirm', 'OperativeAction', 'Confirm dose', { construct: 'action', owner: 'nominal' }),
        ];
        useModelStore.setState({ model: model(steps, [servesPain,
            { type: 'participatesIn', sourceId: 'nurse', targetId: 'bolus' }, { type: 'realizesUseCase', sourceId: 'delivery', targetId: 'bolus' },
            { type: 'succession', sourceId: 'program', targetId: 'confirm' }]) });
        render();
        expect(question()).toBe('Who performs the steps of “Nominal bolus”? Pick one for each.');
        const rows = host.querySelectorAll('[data-testid="next-step-assign"] select');
        expect(rows).toHaveLength(2);
        select(rows[0] as HTMLSelectElement, 'nurse');
        await click(host.querySelector('[data-testid="next-step-save"]'));
        expect(writeOperational).toHaveBeenCalledTimes(1);
        expect(writeOperational).toHaveBeenCalledWith({ workspace: 'pump', level: 'operational', operation: 'performer', sourceId: 'program', performerId: 'nurse' });
    });

    it('skips a question, remembers it, and moves to the next one', async () => {
        const hazard = element('air', 'Hazard', 'Air embolism');
        const finding = { ruleId: 'CR-MED-001', elementId: 'air', severity: 'error', description: 'ISO 14971 requires each identified hazard to have risk control measures.', elementKind: 'Hazard', elementName: 'Air embolism', layer: 'risk' } as Violation;
        useModelStore.setState({ model: model([bolus, hazard], [servesPain, { type: 'participatesIn', sourceId: 'nurse', targetId: 'bolus' }]), validation: { violations: [finding] } as never });
        render();
        expect(question()).toBe('How is “Deliver bolus” carried out? Name the workflow that realizes it.');
        await click(host.querySelector('[data-testid="next-step-skip"]'));
        expect(saved.get('memo.nextStep.skipped')).toBe(JSON.stringify(['workflow:bolus']));
        expect(question()).not.toBe('How is “Deliver bolus” carried out? Name the workflow that realizes it.');
    });
});
