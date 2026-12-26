// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const send = vi.hoisted(() => vi.fn());
vi.mock('../../store/ws-client', async original => ({ ...await original<object>(), sendCsvImport: send }));
import { BulkImportModal } from '../BulkImportModal';
import { useModelStore } from '../../store/model-store';

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    useModelStore.setState({ bulkImportOpen: true, model: { elements: {}, relationships: [], registries: { kinds: [{ name: 'Requirement' }], relationships: [] } } as never });
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
    act(() => root.render(<BulkImportModal />));
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

const press = (name: string) => act(() => [...document.querySelectorAll('button')].find(b => b.textContent!.includes(name))!.click());

it('reads a pasted table to the end, commas in quotes included, and names an unknown kind', () => {
    const area = document.querySelector('textarea')!;
    act(() => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(area, 'ID,Title,Kind\nREQ-1,"One, two",Requirement\nREQ-2,Three,Requirment\n');
        area.dispatchEvent(new Event('input', { bubbles: true }));
    });
    press('Next');
    press('Preview');
    expect(document.body.textContent).toContain('One, two');
    expect(document.body.textContent).toContain("unknown kind 'Requirment'");
    press('Import 2');
    expect(send.mock.calls[0][0].elementsCsv).toContain('req1,"One, two",Requirement,REQ-1');
});
