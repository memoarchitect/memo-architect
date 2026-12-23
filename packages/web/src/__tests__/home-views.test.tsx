// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { forgetTileViews } from '../lib/tile-view';
import type { MemoModelDTO } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { ExploreLandingPage } from '../views/ExploreLandingPage';

const el = (id: string, kind: string, name: string) => ({ id, kind, name, construct: 'part', attributes: {} });
const link = (type: string, sourceId: string, targetId: string) => ({ id: `${type}:${sourceId}:${targetId}`, type, sourceId, targetId });
const elements = [
    el('all', 'ClinicalUseCase', 'Repair'), el('left', 'ClinicalUseCase', 'Repair on the left'), el('right', 'ClinicalUseCase', 'Repair on the right'), el('lower', 'ClinicalUseCase', 'Lower left'),
    el('work', 'ClinicalWorkflow', 'Repair work'), el('first', 'Treatment', 'Open repair'), el('second', 'Treatment', 'Closed repair'),
];
const model = {
    elements: Object.fromEntries(elements.map(item => [item.id, item])),
    relationships: [link('specialization', 'left', 'all'), link('specialization', 'right', 'all'), link('specialization', 'lower', 'left'), link('realizesUseCase', 'work', 'lower'),
        link('hasWorkflow', 'first', 'work'), link('hasWorkflow', 'second', 'work')],
    diagrams: [],
    registries: {
        kinds: [{ name: 'ClinicalUseCase', superType: 'UseCase' }, { name: 'ClinicalWorkflow', superType: 'Workflow' },
            { name: 'Treatment', items: [{ name: 'how', isReference: true, type: 'ClinicalWorkflow' }] }],
        relationships: [{ name: 'hasWorkflow', targetEnd: { type: 'ClinicalWorkflow' } }],
    },
} as unknown as MemoModelDTO;

const original = useModelStore.getState();
let root: Root, host: HTMLDivElement;
beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); }, removeItem: (key: string) => { kept.delete(key); } });
    useModelStore.setState({ model, dashboards: [] });
    host = document.createElement('div'); document.body.append(host);
});
afterEach(() => { forgetTileViews(); act(() => root.unmount()); host.remove(); useModelStore.setState(original, true); vi.unstubAllGlobals(); });
const open = () => { root = createRoot(host); act(() => root.render(<MemoryRouter><ExploreLandingPage /></MemoryRouter>)); };

it('counts the procedures of a use case, those of its kinds included, and each once', () => {
    open();
    expect(host.textContent).toContain('2 procedures');
    expect(host.textContent).not.toMatch(/\d+ use cases?\b/);
});

it('shows its lists as tiles, a table or the explorer, and keeps the choice until the app is loaded again', () => {
    open();
    const views = () => [...host.querySelectorAll<HTMLButtonElement>('.el-view-bar button')];
    expect(views().map(item => item.getAttribute('aria-label'))).toEqual(['Tiles', 'Table', 'Explorer']);
    expect(host.querySelector('.ui-table')).toBeNull();
    act(() => views()[1].click());
    expect(host.querySelector('.ui-table')).not.toBeNull();
    act(() => root.unmount());
    open();
    expect(host.querySelector('.ui-table')).not.toBeNull();
    act(() => root.unmount());
    forgetTileViews();
    open();
    expect(host.querySelector('.ui-table')).toBeNull();
});
