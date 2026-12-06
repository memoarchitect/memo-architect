// @vitest-environment jsdom
import { act } from 'react-dom/test-utils';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { SystemSelect } from '../ui/SystemSelect';

const choices = [
    { key: 'sos', value: 'sos', label: 'Ward', depth: 0 },
    { key: 'pump', value: 'pump', label: 'Pump', depth: 1 },
    { key: 'monitor', value: 'monitor', label: 'Monitor', depth: 1, tag: 'external' },
];

describe('choosing a system', () => {
    it('names the chosen system on a button that opens a dialog of the systems, nested, the current one ticked', () => {
        const onChange = vi.fn();
        const container = document.createElement('div'); document.body.append(container);
        const root = createRoot(container);
        act(() => root.render(<SystemSelect label="Working on" choices={choices} leading={[{ value: '', label: 'Whole model' }]} value="pump" onChange={onChange} />));
        const button = container.querySelector('button[aria-label="Working on"]') as HTMLButtonElement;
        expect(button.textContent).toContain('Pump');
        expect(container.querySelector('select')).toBeNull();

        act(() => button.click());
        const dialog = document.querySelector('[role="dialog"][aria-label="Working on"]')!;
        const options = [...dialog.querySelectorAll<HTMLButtonElement>('[role="option"]')];
        expect(options.map(option => option.textContent)).toEqual(['Whole model', 'Ward', 'Pump✓', 'Monitorexternal']);
        expect(options[2].style.paddingLeft).toBe('30px');
        expect(options[2].getAttribute('aria-selected')).toBe('true');

        act(() => options[3].click());
        expect(onChange).toHaveBeenCalledWith('monitor');
        expect(document.querySelector('[role="dialog"]')).toBeNull();
        act(() => root.unmount()); container.remove();
    });
});
