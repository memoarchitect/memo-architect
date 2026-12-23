// @vitest-environment jsdom
//
// The Systems page and the Books pages open on their tree: the system of systems with its constituent systems,
// the systems and their books. A box opens what it names; the other views list the same things.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { forgetTileViews } from '../lib/tile-view';
import type { MemoModelDTO } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { SystemsHome } from '../views/SystemsHome';
import { BookLibrary, SystemLibraries } from '../views/BookLibrary';

const el = (id: string, kind: string, name: string, doc?: string) => ({ id, kind, name, construct: 'part', attributes: {}, doc });
const model = {
    elements: Object.fromEntries([el('s::Cell', 'SystemOfSystems', 'Cell', 'The whole cell.'), el('s::Arm', 'System', 'Arm'), el('s::Eye', 'System', 'Eye'), el('s::Lab', 'System', 'Lab')].map(item => [item.id, item])),
    relationships: [], diagrams: [],
    registries: { kinds: [{ name: 'SystemOfSystems', label: 'System of systems' }, { name: 'System', label: 'System' }], relationships: [] },
    workspaceMembership: {
        workspaces: [{ root: 's::Cell', scope: 'sos', name: 'Cell' }, { root: 's::Arm', scope: 'system', name: 'Arm', parents: ['s::Cell'] },
            { root: 's::Eye', scope: 'system', name: 'Eye', parents: ['s::Cell'] }, { root: 's::Lab', scope: 'system', name: 'Lab' }],
        membership: {}, definitionOf: {}, unassigned: [],
    },
} as unknown as MemoModelDTO;

const original = useModelStore.getState();
let root: Root, host: HTMLDivElement, at = '';
function Where() { at = useLocation().pathname + useLocation().search; return null; }
beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); }, removeItem: (key: string) => { kept.delete(key); } });
    useModelStore.setState({ model, dashboards: [] });
    host = document.createElement('div'); document.body.append(host);
});
afterEach(() => { forgetTileViews(); act(() => root.unmount()); host.remove(); useModelStore.setState(original, true); vi.unstubAllGlobals(); });
const render = (page: React.ReactNode) => { root = createRoot(host); act(() => root.render(<MemoryRouter>{page}<Where /></MemoryRouter>)); };
const views = () => [...host.querySelectorAll<HTMLButtonElement>('.ui-segmented button')].map(item => item.getAttribute('aria-label'));

it('opens the systems on the tree of the system of systems, and a box opens that system', () => {
    render(<SystemsHome />);
    expect(host.querySelector('h1')!.textContent).toBe('Systems');
    expect(views()).toEqual(['Tiles', 'Table', 'Explorer', 'Tree']);
    const tree = host.querySelector('[data-testid="systems-tree"]')!;
    expect(tree.querySelector('.dt-root')!.textContent).toContain('Cell');
    expect([...tree.querySelectorAll('.dt-card--top')].map(card => card.textContent)).toEqual(['ArmSystem', 'EyeSystem']);
    expect(tree.querySelector('.dt-wrap--fit')).not.toBeNull();
    // A system no system of systems holds is listed beside the tree.
    expect(host.textContent).toContain('Other systems');
    expect(host.textContent).toContain('Lab');
    act(() => (tree.querySelectorAll('.dt-card--top')[1] as HTMLButtonElement).click());
    expect(at).toBe('/explore?node=s%3A%3AEye');
    expect(useModelStore.getState().activeView).toEqual({ type: 'explore', nodeId: 's::Eye' });
});

it('lists every system once, by scope, in the table', () => {
    render(<SystemsHome />);
    act(() => [...host.querySelectorAll<HTMLButtonElement>('.ui-segmented button')][1].click());
    const rows = [...host.querySelectorAll('.ui-table tbody tr')].map(row => row.textContent);
    expect(rows).toHaveLength(4);
    expect(rows[0]).toContain('The whole cell.');
    expect(host.querySelector('[data-testid="systems-tree"]')).toBeNull();
});

it('opens the books on their tree: each book with its viewpoints', () => {
    const opened: string[] = [];
    const books = [{ id: 'b1', title: 'Architecture', chapters: [], sections: {}, glossary: '', references: '' }];
    render(<BookLibrary scope="Cell" books={books as never} chapters={[]} onOpen={id => opened.push(id)} onNew={() => {}} />);
    expect(views()).toEqual(['Tiles', 'Table', 'Explorer', 'Tree']);
    const tree = host.querySelector('[data-testid="book-tree"]')!;
    expect(tree.querySelector('.dt-root')!.textContent).toContain('1 book');
    expect(host.querySelector('.library-lead')!.textContent).toMatch(/^Each book is associated with a system .* Select a book to open it\.$/s);
    act(() => (tree.querySelector('.dt-card--top') as HTMLButtonElement).click());
    expect(opened).toEqual(['b1']);
});

it('leads from a system to its books, with their number in the corner of its box', () => {
    const owner = (key: string, linked: { id: string; title: string }[]) => ({ key, label: key, id: key, targetId: key, scope: 'system', shelf: 'Arms', order: 0, linked, search: '', views: 0, chapters: 0 });
    render(<SystemLibraries libraries={[owner('Arm', [{ id: 'b1', title: 'Arm design' }]), owner('Eye', [])] as never} />);
    expect(host.querySelector('.library-lead')!.textContent).toContain('Select a system to see its books, then select a book to open it.');
    const cards = [...host.querySelectorAll<HTMLButtonElement>('.dt-card--top')];
    expect(cards.map(card => [card.querySelector('.dt-meta')!.textContent, card.querySelector('.dt-count')!.textContent, card.querySelector('.dt-count')!.getAttribute('aria-label')]))
        .toEqual([['Arms', '1', '1 book'], ['Arms', '0', '0 books']]);
    act(() => cards[0].click());
    expect(at).toBe('/viewpoints?bookSystem=Arm&library=system');
});
