// @vitest-environment jsdom
import { act } from 'react-dom/test-utils';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { FlowPayloadLabel } from '../FlowPayloadLabel';

it('opens the logical item first, folds its fields, and resets on closing the connector', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const payload = { items: [{ id: 'a', label: 'Measurement', type: 'Reading' }],
        message: 'Envelope', fields: ['float64 value', 'string unit'] };
    const click = (button: HTMLButtonElement) => act(() => button.click());
    const row = () => document.querySelector<HTMLButtonElement>('[aria-label="Logical data items"] button');
    try {
        act(() => root.render(<FlowPayloadLabel label="/readings" payload={payload} wasDragged={() => false} />));
        const topic = host.querySelector('button')!;
        expect(row()).toBeNull();
        click(topic);
        expect(row()?.textContent).toContain('Measurement');
        expect(document.querySelector('code')).toBeNull();
        click(row()!);
        expect([...document.querySelectorAll('tbody tr')].map(row =>
            [...row.querySelectorAll('td')].map(el => el.textContent))).toEqual([['value', 'float64'], ['unit', 'string']]);
        click(row()!);
        expect(document.querySelector('code')).toBeNull();
        click(row()!);
        click(topic);
        expect(row()).toBeNull();
        click(topic);
        expect(row()?.getAttribute('aria-expanded')).toBe('false');
        act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
        expect(topic.getAttribute('aria-expanded')).toBe('false');
    } finally {
        act(() => root.unmount());
        host.remove();
    }
});

it('keeps the item meaning visible and explains the origin of a rule only on request', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const payload = {
        message: 'Envelope', fields: ['float64 value'],
        items: [{ id: 'a', label: 'Measurement', type: 'Reading', definition: {
            name: 'Reading', description: 'Measured speed.', href: '/catalog/IT/IT-1',
            constraints: [{ id: 'c', owner: 'Sample', name: 'Positive', href: '/catalog/C/C-1',
                description: 'Speed must be positive.', expression: 'x > 0', inputs: { x: 'speed' } }],
        } }],
    };
    const click = (selector: string) => act(() => document.querySelector<HTMLButtonElement>(selector)!.click());
    try {
        act(() => root.render(<FlowPayloadLabel label="/readings" payload={payload} wasDragged={() => false} />));
        act(() => host.querySelector('button')!.click());
        click('[aria-label="Measurement"]');
        const panel = document.querySelector('[aria-label="Logical data items"]')!;
        expect(panel.textContent).toContain('Measured speed.');
        expect(panel.textContent).not.toContain('Positive');
        expect(panel.querySelectorAll('a[href="/catalog/IT/IT-1"]')).toHaveLength(1);
        click('[role="radio"]:last-child');
        expect(panel.textContent).toContain('Measured speed.');
        expect(panel.textContent).toContain('Speed must be positive.');
        expect(panel.textContent).not.toContain('inherited from');
        expect(panel.querySelector('table')).toBeNull();
        click('.flow-rules button');
        expect(panel.textContent).toContain('inherited from Sample');
        expect(panel.textContent).toContain('x = speed');
        click('[role="radio"]:first-child');
        expect(panel.querySelector('table')).toBeTruthy();
    } finally {
        act(() => root.unmount());
        host.remove();
    }
});
