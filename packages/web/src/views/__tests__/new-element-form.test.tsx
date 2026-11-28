// @vitest-environment jsdom
//
// ─── The New element form (P3.6) ─────────────────────────────────────────────
//
// Name and a derived SysML name (editable, unique where it goes), the kind's construct from the ontology, the system
// it goes inside, the attributes the kind requires, and "What will be written" (the create request with `preview`)
// before Create is offered. The form names an owner and a SysML name, never an id of its own.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import type { MemoModelDTO } from '@memoarchitect/tools/browser';

const sendElementCreate = vi.fn();
vi.mock('../../store/ws-client', () => ({ sendElementCreate: (...args: unknown[]) => sendElementCreate(...args) }));

import { NewElementForm } from '../NewElementForm';

const kinds = [
    { name: 'Risk', label: 'Risk', layer: 'risk', construct: 'part def', attributes: [
        { name: 'severityEstimate', type: 'memo_core_enumerations::SeverityKind', valueKind: 'enum', multiplicity: { lower: 1, upper: 1 } },
        { name: 'note', type: 'ScalarValues::String', valueKind: 'string', multiplicity: { lower: 0, upper: 1 } },
    ] },
    { name: 'Need', label: 'Need', layer: 'requirements', construct: 'requirement def' },
];
const system = { id: 'p::Pump', name: 'Pump', kind: 'System', construct: 'part', isDefinition: true, file: 'model/p.sysml', package: 'p', attributes: {} };
const taken = { id: 'p::Pump::overdoseRisk', name: 'Overdose risk', kind: 'Risk', construct: 'part', file: 'model/p.sysml', package: 'p', attributes: {} };
const model = {
    elements: { [system.id]: system, [taken.id]: taken }, relationships: [],
    sourceHashes: { 'model/p.sysml': 'h1' },
    enumerations: [{ name: 'SeverityKind', literals: ['minor', 'critical'] }],
    registries: { kinds, relationships: [] },
} as unknown as MemoModelDTO;

let root: Root;
let container: HTMLElement;
beforeEach(() => {
    vi.useFakeTimers();
    container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
    sendElementCreate.mockReset();
});
afterEach(() => { act(() => root.unmount()); container.remove(); vi.useRealTimers(); });

const type = (input: HTMLInputElement, value: string) => act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
});
const inputOf = (label: string) => [...container.querySelectorAll('label')].find(item => item.textContent?.startsWith(label))!.querySelector('input,select') as HTMLInputElement;

describe('the New element form', () => {
    it('derives a unique SysML name, places it inside the system, and previews before Create', async () => {
        sendElementCreate.mockResolvedValue({ success: true, preview: { accepted: true, files: [{ file: 'model/p.sysml', diff: '+    part collisionRisk : Risk {' }] } });
        act(() => root.render(<NewElementForm model={model} kinds={['Risk']} inside="p::Pump" initiallyOpen addLabel="New risk" onCreated={() => {}} />));
        expect(inputOf('Inside').value).toBe('def:p::Pump');
        expect(container.textContent).toContain('severityEstimate');
        expect(container.textContent).not.toContain('note');
        // A derived name steps around one that is taken; a name typed by hand is checked.
        type(inputOf('Name'), 'Overdose risk');
        expect(inputOf('SysML name').value).not.toBe('overdoseRisk');
        type(inputOf('SysML name'), 'overdoseRisk');
        expect(container.textContent).toContain('overdoseRisk is taken');
        type(inputOf('SysML name'), 'collisionRisk');
        type(inputOf('Name'), 'Collision risk');
        expect(inputOf('SysML name').value).toBe('collisionRisk');
        const create = () => [...container.querySelectorAll('button')].find(button => button.textContent === 'Create')!;
        expect(create().disabled).toBe(true);
        await act(async () => { vi.advanceTimersByTime(600); await Promise.resolve(); });
        expect(sendElementCreate).toHaveBeenCalledWith(expect.objectContaining({
            preview: true, id: 'p::Pump::collisionRisk', shortName: 'collisionRisk', kind: 'Risk', construct: 'part def', package: 'p::Pump', file: 'model/p.sysml', attributes: {},
        }));
        expect(container.textContent).toContain('What will be written');
        expect(create().disabled).toBe(false);
    });

    it('takes its construct from the kind, so a requirement kind writes a requirement', async () => {
        sendElementCreate.mockResolvedValue({ success: false, error: 'The updated source was not accepted (x)' });
        act(() => root.render(<NewElementForm model={model} kinds={['Need']} inside="p::Pump" initiallyOpen addLabel="New need" onCreated={() => {}} />));
        type(inputOf('Name'), 'Safe handling');
        await act(async () => { vi.advanceTimersByTime(600); await Promise.resolve(); });
        expect(sendElementCreate.mock.calls[0][0]).toMatchObject({ construct: 'requirement def', kind: 'Need' });
        expect(container.textContent).toContain('Not accepted');
    });
});
