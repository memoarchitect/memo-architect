// @vitest-environment jsdom
//
// ─── The Attributes tab is generated from the ontology (P3.3) ────────────────
//
// Fields are the kind's attributes, own and inherited, required or optional by multiplicity, each entered the way
// its type says. A change is previewed (the same request with `preview: true`) and saved only once the compiler
// accepts it. A rule finding that reads an attribute is shown on that field.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import type { MemoElement, MemoModelDTO, Violation } from '@memoarchitect/tools/browser';

const sendElementUpdate = vi.fn();
vi.mock('../../store/ws-client', () => ({ sendElementUpdate: (...args: unknown[]) => sendElementUpdate(...args) }));

import { ElementAttributes } from '../ElementAttributes';

const kinds = [
    { name: 'MemoPart', label: 'Part', layer: 'core', construct: 'part def', isAbstract: true,
        attributes: [{ name: 'safetyRelevant', type: 'ScalarValues::Boolean', valueKind: 'boolean', multiplicity: { lower: 0, upper: 1 } }] },
    { name: 'Risk', label: 'Risk', layer: 'risk', construct: 'part def', superType: 'MemoPart', attributes: [
        { name: 'severityEstimate', type: 'memo_core_enumerations::SeverityKind', valueKind: 'enum', multiplicity: { lower: 1, upper: 1 }, doc: 'How bad the worst harm is.' },
        { name: 'acceptability', type: 'memo_core_enumerations::RiskAcceptabilityKind', valueKind: 'enum', multiplicity: { lower: 1, upper: 1 } },
        { name: 'responseTime', type: 'ISQBase::DurationValue', valueKind: 'quantity', multiplicity: { lower: 0, upper: 1 }, quantity: { unit: 's', powers: { s: 1 } } },
    ] },
];
const element = { id: 'p::collisionRisk', name: 'Collision risk', kind: 'Risk', construct: 'part', layer: 'risk', file: 'model/p.sysml',
    attributes: { severityEstimate: 'SeverityKind::critical' } } as unknown as MemoElement;
const model = {
    elements: { [element.id]: element }, relationships: [],
    enumerations: [{ name: 'SeverityKind', literals: ['negligible', 'critical'] }, { name: 'RiskAcceptabilityKind', literals: ['acceptable', 'unacceptable'] }],
    registries: { kinds, relationships: [], unitTable: { prefixes: { milli: 0.001 }, units: { s: { factor: 1, powers: { s: 1 } }, min: { factor: 60, powers: { s: 1 } }, m: { factor: 1, powers: { m: 1 } } }, symbols: { prefixes: {}, units: {} } } },
} as unknown as MemoModelDTO;
const finding = { ruleId: 'CR-MED-008', description: 'Says whether it is acceptable', severity: 'warning', elementId: element.id, attributes: ['acceptability'] } as unknown as Violation;

let root: Root;
let container: HTMLElement;
beforeEach(() => {
    vi.useFakeTimers();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    sendElementUpdate.mockReset();
});
afterEach(() => { act(() => root.unmount()); container.remove(); vi.useRealTimers(); });

const render = () => act(() => root.render(<ElementAttributes element={element} model={model} writable violations={[finding]} />));
const select = (label: string) => container.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!;
const change = (el: HTMLSelectElement | HTMLInputElement, value: string) => act(() => {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
});

describe('the Attributes tab', () => {
    it('offers the kind\'s own attributes, then the inherited ones, each entered the way its type says', () => {
        render();
        expect([...select('severityEstimate').options].map(option => option.value)).toEqual(['', 'SeverityKind::negligible', 'SeverityKind::critical']);
        expect(select('severityEstimate').value).toBe('SeverityKind::critical');
        expect(container.querySelector('[data-attribute="acceptability"]')!.textContent).toContain('required · not set');
        expect(container.querySelector('[data-attribute="responseTime"]')!.textContent).toContain('optional');
        expect([...container.querySelectorAll('#units-responseTime option')].map(option => (option as HTMLOptionElement).value)).toEqual(['s', 'milli*s', 'min']);
        expect(container.querySelector('details summary')!.textContent).toContain('1 inherited from Part');
        expect(container.querySelector('[data-attribute="acceptability"]')!.textContent).toContain('CR-MED-008');
        expect(container.querySelector('[data-attribute="severityEstimate"]')!.textContent).toContain('How bad the worst harm is.');
    });

    it('previews a change and offers Save only when the compiler accepts it', async () => {
        sendElementUpdate.mockResolvedValue({ success: true, preview: { accepted: true, files: [{ file: 'model/p.sysml', diff: '@@ -1,1 +1,2 @@\n part collisionRisk : Risk {\n+    attribute :>> acceptability = RiskAcceptabilityKind::acceptable;' }] } });
        render();
        change(select('acceptability'), 'RiskAcceptabilityKind::acceptable');
        await act(async () => { vi.advanceTimersByTime(500); await Promise.resolve(); });
        expect(sendElementUpdate).toHaveBeenCalledWith(expect.objectContaining({ preview: true,
            attributes: { severityEstimate: 'SeverityKind::critical', acceptability: 'RiskAcceptabilityKind::acceptable' } }));
        expect(container.textContent).toContain('Your change');
        expect(container.querySelector('pre')!.textContent).toContain('+    attribute :>> acceptability = RiskAcceptabilityKind::acceptable;');
        const save = [...container.querySelectorAll('button')].find(button => button.textContent === 'Save')!;
        expect(save.disabled).toBe(false);
    });

    it('withholds Save and says why when the compiler refuses the change', async () => {
        sendElementUpdate.mockResolvedValue({ success: false, error: 'The updated source was not accepted (bad literal)' });
        render();
        change(select('severityEstimate'), '');
        await act(async () => { vi.advanceTimersByTime(500); await Promise.resolve(); });
        expect(sendElementUpdate.mock.calls[0][0].attributes).toEqual({});
        expect(container.textContent).toContain('Not accepted: The updated source was not accepted (bad literal)');
        expect([...container.querySelectorAll('button')].find(button => button.textContent === 'Save')!.disabled).toBe(true);
    });
});
