// Render one component in jsdom and find things in it the way a person does: by the name a control is given.
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';

export interface Rendered {
    container: HTMLElement;
    show: (node: ReactNode) => void;
    /** The text of a part of the page, on one line. */
    text: (at?: Element | null) => string;
    /** The one control or region with this accessible name. */
    named: (name: string) => HTMLElement;
    press: (name: string) => Promise<void>;
    type: (name: string, value: string) => Promise<void>;
    /** Wait until this holds of the page: a layout finished, an answer came. */
    until: (holds: () => unknown) => Promise<void>;
    close: () => void;
}

const line = (at: Element | null | undefined) => (at?.textContent ?? '').replace(/\s+/g, ' ').trim();

export function renderer(): Rendered {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const container = document.body.appendChild(document.createElement('div'));
    const root: Root = createRoot(container);
    const named = (name: string) => {
        const labelled = [...container.querySelectorAll<HTMLElement>('[aria-label]')].find(at => at.getAttribute('aria-label') === name);
        const found = labelled ?? [...container.querySelectorAll<HTMLElement>('button')].find(at => line(at) === name);
        if (!found) throw new Error(`Nothing is named "${name}" in: ${line(container)}`);
        return found;
    };
    return {
        container, named,
        show: node => act(() => root.render(node)),
        text: at => line(at === undefined ? container : at),
        press: async name => { const at = named(name); await act(async () => { at.dispatchEvent(new MouseEvent('click', { bubbles: true })); }); },
        type: async (name, value) => {
            const input = named(name) as HTMLInputElement;
            await act(async () => {
                Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
                input.dispatchEvent(new Event('input', { bubbles: true }));
            });
        },
        until: async holds => {
            for (let tries = 0; tries < 200; tries++) {
                if (holds()) return;
                await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
            }
            throw new Error(`It never held; the page says: ${line(container)}`);
        },
        close: () => { act(() => root.unmount()); container.remove(); },
    };
}
