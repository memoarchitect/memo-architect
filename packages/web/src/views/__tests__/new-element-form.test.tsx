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
import type { MemoModelDTO } from '@engine/browser';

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
const taken = { id: 'p::overdoseRisk', name: 'Overdose risk', kind: 'Risk', construct: 'part', file: 'model/p.sysml', package: 'p', attributes: {} };
const pumpUsage = { id: 'p::pump', name: 'pump', kind: 'System', construct: 'part', file: 'model/p.sysml', package: 'p', attributes: {} };
const model = {
    elements: { [system.id]: system, [taken.id]: taken, [pumpUsage.id]: pumpUsage }, relationships: [],
    workspaceMembership: { definitionOf: { 'p::pump': 'p::Pump' }, membership: {}, workspaces: [] },
    sourceHashes: { 'model/p.sysml': 'h1' },
    enumerations: [{ name: 'SeverityKind', literals: ['minor', 'critical'] }],
    registries: { kinds: [...kinds, { name: 'MemoPart', label: 'Part', layer: 'core', construct: 'part def', isAbstract: true },
        { name: 'System', label: 'System', layer: 'logical', construct: 'part def', superType: 'MemoPart' },
        { name: 'LogicalComponent', label: 'Logical component', layer: 'logical', construct: 'part def', superType: 'System' }],
        relationships: [{ name: 'scopedTo', sysmlName: 'ScopedTo', label: 'Scoped to', layer: 'core', sourceEnd: { name: 'scopedItem' }, targetEnd: { name: 'scopeSystem', type: 'MemoPart' } }] },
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
    it('derives a unique SysML name, puts what is not part of the system beside it, scoped to it, and previews before Create', async () => {
        sendElementCreate.mockResolvedValue({ success: true, preview: { accepted: true, files: [{ file: 'model/p.sysml', diff: '+    part collisionRisk : Risk {' }] } });
        act(() => root.render(<NewElementForm model={model} kinds={['Risk']} inside="p::Pump" initiallyOpen addLabel="New risk" onCreated={() => {}} />));
        // A risk is not part of the system: it goes in the system's package, scoped to the system's usage.
        expect(inputOf('Inside').value).toBe('pkg:p|model/p.sysml');
        expect(container.textContent).toContain('Scoped to Pump');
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
            preview: true, id: 'p::collisionRisk', shortName: 'collisionRisk', kind: 'Risk', construct: 'part def', package: 'p', file: 'model/p.sysml', attributes: {},
        }));
        expect(container.textContent).toContain('What will be written');
        expect(create().disabled).toBe(false);
    });

    it('places a kind the system may own inside the system', () => {
        act(() => root.render(<NewElementForm model={model} kinds={['LogicalComponent']} inside="p::Pump" initiallyOpen addLabel="New component" onCreated={() => {}} />));
        expect(inputOf('Inside').value).toBe('def:p::Pump');
        expect(container.textContent).not.toContain('Scoped to');
    });

    it('takes its construct from the kind, so a requirement kind writes a requirement', async () => {
        sendElementCreate.mockResolvedValue({ success: false, error: 'The updated source was not accepted (x)' });
        act(() => root.render(<NewElementForm model={model} kinds={['Need']} inside="p::Pump" initiallyOpen addLabel="New need" onCreated={() => {}} />));
        type(inputOf('Name'), 'Safe handling');
        await act(async () => { vi.advanceTimersByTime(600); await Promise.resolve(); });
        expect(sendElementCreate.mock.calls[0][0]).toMatchObject({ construct: 'requirement def', kind: 'Need' });
        expect(container.textContent).toContain('Not accepted');
    });

    it('asks one thing at a time when stepwise: the name, each required attribute by its title, then the review', async () => {
        sendElementCreate.mockResolvedValue({ success: true, preview: { accepted: true, files: [{ file: 'model/p.sysml', diff: '+    part collisionRisk : Risk {' }] } });
        act(() => root.render(<NewElementForm model={model} kinds={['Risk']} inside="p::Pump" initiallyOpen stepwise addLabel="Add" onCreated={() => {}} />));
        const count = () => container.querySelector('[data-testid="new-element-step-count"]')!.textContent;
        const button = (text: string) => [...container.querySelectorAll('button')].find(item => item.textContent === text)!;
        expect(count()).toBe('1 of 3');
        // The SysML name and owner are folded under the declaration; no attribute is asked yet.
        expect(container.querySelector('details')!.hasAttribute('open')).toBe(false);
        expect(container.textContent).not.toContain('Severity estimate');
        expect(button('Next').disabled).toBe(true);
        type(inputOf('Name'), 'Collision risk');
        expect(container.querySelector('summary')!.textContent).toContain('collisionRisk');
        act(() => button('Next').click());
        expect(count()).toBe('2 of 3');
        expect(container.textContent).toContain('Severity estimate');
        expect(container.textContent).not.toContain('severityEstimate');
        act(() => button('Next').click());
        expect(count()).toBe('3 of 3');
        expect(container.textContent).toContain('Review');
        expect(container.textContent).toContain('Not stated');
        await act(async () => { vi.advanceTimersByTime(600); await Promise.resolve(); });
        expect(button('Create').disabled).toBe(false);
        act(() => button('Back').click());
        expect(count()).toBe('2 of 3');
    });
});
