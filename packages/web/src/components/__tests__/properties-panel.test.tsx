// @vitest-environment jsdom
//
// The Properties panel offers an edit only where one is saved, and says it is saving without moving a field.

import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { MemoryRouter } from 'react-router-dom';
import type { MemoElement, MemoModelDTO } from '@engine/browser';
import { AnnotationPanel, UnifiedPropertiesPanel } from '../UnifiedPropertiesPanel';
import { useModelStore } from '../../store/model-store';

const element = { id: 'p::pump', name: 'Pump', kind: 'Subsystem', construct: 'part', layer: 'logical', file: 'model/p.sysml',
    attributes: { partNumber: 'P-1' } } as unknown as MemoElement;
const model = { elements: { [element.id]: element }, relationships: [], diagrams: [], enumerations: [],
    registries: { kinds: [{ name: 'Subsystem', label: 'Subsystem', layer: 'logical', construct: 'part def', attributes: [] }], relationships: [] },
} as unknown as MemoModelDTO;

let root: Root;
let container: HTMLElement;
beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    useModelStore.setState({ model, selectedElementId: element.id, propertiesPanelCollapsed: false, elementSave: null, refusedEdits: {} });
    act(() => root.render(<MemoryRouter><UnifiedPropertiesPanel /></MemoryRouter>));
    const title = [...container.querySelectorAll('span')].find(span => span.textContent === 'Attributes')!;
    act(() => title.parentElement!.click());
});
afterEach(() => { act(() => root.unmount()); container.remove(); vi.unstubAllGlobals(); });

/** The value cell of an attribute row. */
const cell = (name: string) => [...container.querySelectorAll('span')].find(span => span.textContent === name)!.nextElementSibling as HTMLElement;
const edits = (name: string) => {
    const value = [...cell(name).querySelectorAll<HTMLElement>('*')].at(-1) ?? cell(name);
    act(() => { value.click(); });
    return cell(name).querySelector('input, textarea, select') !== null;
};

it('does not offer the kind or the layer for editing, and says why', () => {
    expect(cell('kind').textContent).toContain('Subsystem');
    expect(edits('kind')).toBe(false);
    expect(edits('layer')).toBe(false);
    expect(cell('kind').innerHTML).toContain('Change it in the source file');
    expect(edits('partNumber')).toBe(true);
});

it('says it is saving without taking any height in the panel', () => {
    act(() => useModelStore.setState({ elementSave: { elementId: element.id, state: 'saving', message: 'Saving…' } }));
    const note = container.querySelector<HTMLElement>('[role="status"]')!;
    expect(note.textContent).toBe('Saving…');
    const layer = note.parentElement!;
    expect(layer.style.position).toBe('absolute');
    expect(layer.parentElement!.style.height).toBe('0px');
    // After every field, so nothing follows it that could move.
    expect(layer.parentElement!.nextElementSibling).toBeNull();
});

it('shows a refused value with the reason until it is dismissed', () => {
    act(() => useModelStore.setState({ refusedEdits: { [element.id]: { edit: { attributes: { mass: 'heavy' } }, before: {}, reason: 'Not a mass.' } } }));
    const alert = container.querySelector('[role="alert"]')!;
    expect(alert.textContent).toContain('mass: heavy');
    expect(alert.textContent).toContain('Not a mass.');
    act(() => [...alert.querySelectorAll('button')].find(button => button.textContent === 'Dismiss')!.click());
    expect(container.querySelector('[role="alert"]')).toBeNull();
});

it.each(['comment', 'note', 'rationale'])('sends a new %s with attributes that its type has', async type => {
    const createModelElement = vi.fn(() => 'p::new');
    useModelStore.setState({ createModelElement } as never);
    act(() => root.render(<AnnotationPanel subject={element} />));
    const press = (label: RegExp) => act(async () => { [...container.querySelectorAll('button')].find(button => label.test(button.title || (button.textContent ?? '')))!.click(); });
    await press(new RegExp(`^add ${type}`, 'i'));
    const body = container.querySelector('textarea')!;
    act(() => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(body, 'Text');
        body.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await press(/^save/i);
    const [{ attributes }] = createModelElement.mock.calls[0] as unknown as [{ attributes: Record<string, string> }];
    expect(attributes.body).toBe('Text');
    expect(Object.keys(attributes)).not.toContain('shortDescription');
});
