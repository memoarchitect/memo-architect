// @vitest-environment jsdom
//
// A page can be open before its model or its first screen arrives. React throws when a later render calls
// more hooks than the first one, so each page is rendered empty and then with content.
import { act } from 'react-dom/test-utils';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { MemoModelDTO } from '@engine/browser';
import { useModelStore } from '../../store/model-store';
import { RequirementsPage } from '../RequirementsPage';
import { UiScreensBook } from '../UiScreensBook';

const screen = { id: 'p::home', displayId: 'UIE-001', name: 'Home screen', kind: 'UIElement', construct: 'part', file: 'model/p.sysml', package: 'p', layer: 'ui', attributes: {} };
const requirement = { id: 'p::alarm', displayId: 'REQ-1', name: 'Alarm limit', kind: 'Requirement', construct: 'requirement', file: 'model/p.sysml', package: 'p', layer: 'requirements', attributes: {} };
const model = {
    elements: { [screen.id]: screen, [requirement.id]: requirement }, relationships: [], diagrams: [], sourceHashes: {},
    registries: { kinds: [{ name: 'Requirement', label: 'Requirement', layer: 'requirements', construct: 'requirement def' },
        { name: 'UIElement', label: 'UI element', layer: 'ui', construct: 'part def' }], relationships: [] },
} as unknown as MemoModelDTO;

let root: Root;
let host: HTMLElement;
beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    Element.prototype.scrollIntoView = () => {};
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
});
afterEach(() => {
    act(() => root.unmount());
    host.remove();
    useModelStore.setState({ model: null });
    vi.unstubAllGlobals();
});

it('Requirements shows the model that arrives after it opened', () => {
    useModelStore.setState({ model: null });
    act(() => root.render(<MemoryRouter><RequirementsPage /></MemoryRouter>));
    expect(host.textContent).toContain('Loading requirements');
    act(() => useModelStore.setState({ model }));
    expect(host.textContent).not.toContain('Loading requirements');
});

it('UI Screens shows the first screen added after it opened', () => {
    const book = (chapters: unknown[]) => <MemoryRouter><UiScreensBook model={model}
        groups={[{ key: 'software', heading: 'Software', chapters }] as never} onRead={() => {}} onEdit={() => {}} /></MemoryRouter>;
    act(() => root.render(book([])));
    expect(host.textContent).toContain('No UI screens yet');
    act(() => root.render(book([{ number: 1, screen, sections: [], childIds: [], figure: undefined }])));
    expect(host.textContent).toContain('Home screen');
});
