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

const kinds = [
    { name: 'System', label: 'System' }, { name: 'OperationalParticipant' }, { name: 'User', superType: 'OperationalParticipant', label: 'User' },
    { name: 'UseCase' }, { name: 'OperationalUseCase', superType: 'UseCase' }, { name: 'Workflow' }, { name: 'OperationalWorkflow', superType: 'Workflow' },
    { name: 'OperativeScenario' }, { name: 'OperativeAction' }, { name: 'RiskItem' }, { name: 'Hazard', superType: 'RiskItem', label: 'Hazard' },
];
const writable = { declaration: { writable: true } };
const element = (id: string, kind: string, name: string, extra: Record<string, unknown> = {}) =>
    ({ id, kind, name, construct: 'part', attributes: {}, package: 'p', file: 'model/p.sysml', provenance: writable, ...extra });

function model(extra: ReturnType<typeof element>[], relationships: { type: string; sourceId: string; targetId: string }[]): MemoModelDTO {
    const elements = [element('pump', 'System', 'Pump'), element('nurse', 'User', 'Nurse'), element('bolus', 'OperationalUseCase', 'Deliver bolus', { construct: 'use case' }), ...extra];
    return {
        elements: Object.fromEntries(elements.map(item => [item.id, item])),
        relationships: relationships.map((edge, index) => ({ id: `r${index}`, ...edge })), errors: [], revision: 1,
        registries: { kinds, relationships: [] },
        workspaceMembership: { workspaces: [{ root: 'pump', name: 'Pump', scope: 'system' }], membership: Object.fromEntries(elements.map(item => [item.id, ['pump']])), unassigned: [] },
    } as unknown as MemoModelDTO;
}

let root: Root;
let host: HTMLDivElement;
const render = () => act(() => { root.render(createElement(MemoryRouter, null, createElement(NextStepPanel))); });
const text = () => host.textContent ?? '';
const question = () => host.querySelector('[data-testid="next-step-question"]')?.textContent;
const select = (element: HTMLSelectElement, value: string) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(element, value);
    element.dispatchEvent(new Event('change', { bubbles: true }));
});
const click = (element: Element | null | undefined) => act(async () => { (element as HTMLElement).click(); });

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
        useModelStore.setState({ model: model([], []), workspace: null });
        render();
        expect(text()).toContain('Choose the system you are working on');
    });

    it('asks who takes part in a use case and writes the actor it is given', async () => {
        useModelStore.setState({ model: model([], []) });
        render();
        expect(question()).toBe('Who takes part in “Deliver bolus”? Pick a user or an external system.');
        select(host.querySelector('[data-testid="next-step-choice"]')!, 'nurse');
        await click(host.querySelector('[data-testid="next-step-save"]'));
        expect(writeOperational).toHaveBeenCalledWith({ level: 'operational', workspace: 'pump', operation: 'actor', sourceId: 'bolus', targetId: 'nurse' }, '');
    });

    it('asks for every unperformed step of a path in one form, and writes the ones answered', async () => {
        const steps = [
            element('delivery', 'OperationalWorkflow', 'Bolus delivery'),
            element('nominal', 'OperativeScenario', 'Nominal bolus', { construct: 'action', owner: 'delivery' }),
            element('program', 'OperativeAction', 'Program dose', { construct: 'action', owner: 'nominal' }),
            element('confirm', 'OperativeAction', 'Confirm dose', { construct: 'action', owner: 'nominal' }),
        ];
        useModelStore.setState({ model: model(steps, [
            { type: 'participatesIn', sourceId: 'nurse', targetId: 'bolus' }, { type: 'realizesUseCase', sourceId: 'delivery', targetId: 'bolus' },
            { type: 'succession', sourceId: 'program', targetId: 'confirm' }]) });
        render();
        expect(question()).toBe('Who performs the steps of “Nominal bolus”? Pick the user or the system for each.');
        const rows = host.querySelectorAll('[data-testid="next-step-performers"] select');
        expect(rows).toHaveLength(2);
        select(rows[0] as HTMLSelectElement, 'nurse');
        await click(host.querySelector('[data-testid="next-step-save"]'));
        expect(writeOperational).toHaveBeenCalledTimes(1);
        expect(writeOperational).toHaveBeenCalledWith({ level: 'operational', workspace: 'pump', operation: 'performer', sourceId: 'program', performerId: 'nurse' });
        expect(text()).toContain('Bolus delivery');
    });

    it('turns a rule finding into a question in its hazard\'s thread, and skips it on request', async () => {
        const hazard = element('air', 'Hazard', 'Air embolism');
        const finding = { ruleId: 'CR-MED-001', elementId: 'air', severity: 'error', description: 'ISO 14971 requires each identified hazard to have risk control measures.', elementKind: 'Hazard', elementName: 'Air embolism', layer: 'risk' } as Violation;
        const delivery = element('delivery', 'OperationalWorkflow', 'Bolus delivery');
        useModelStore.setState({
            model: model([hazard, delivery, element('nominal', 'OperativeScenario', 'Nominal bolus', { construct: 'action', owner: 'delivery' })], [
                { type: 'participatesIn', sourceId: 'nurse', targetId: 'bolus' }, { type: 'realizesUseCase', sourceId: 'delivery', targetId: 'bolus' }]),
            validation: { violations: [finding] } as never,
        });
        render();
        expect(question()).toBe('What happens first in “Nominal bolus”? Add the first step.');
        await click(host.querySelector('[data-testid="next-step-skip"]'));
        expect(question()).toBe('How is “Air embolism” controlled? Add or link a risk control that mitigates it.');
        expect(text()).toContain('Hazard: Air embolism');
        expect(text()).toContain('CR-MED-001');
        expect(host.querySelector('[data-testid="next-step-fix"]')?.textContent).toContain('Open the element');
        expect(saved.get('memo.nextStep.skipped')).toBe(JSON.stringify(['step:nominal']));
    });
});
