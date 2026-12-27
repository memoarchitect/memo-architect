// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { MemoModelDTO } from '@engine/browser';
import { AllocationPane } from '../views/AllocationPane';
import { functionMap } from '../lib/function-map';

type Element = MemoModelDTO['elements'][string];
const element = (id: string) => ({ id, name: id, kind: 'k', construct: 'part', attributes: {} }) as unknown as Element;
let container: HTMLDivElement; let root: ReturnType<typeof createRoot>;
beforeEach(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; container = document.body.appendChild(document.createElement('div')); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); });

it('puts several picks in one place, and offers only places that can take them all', async () => {
    const sources = ['read', 'filter', 'hold'].map(element); const targets = ['console', 'cart', 'tower'].map(element);
    const onPut = vi.fn(async () => ['filter']); const onOpen = vi.fn();
    act(() => root.render(<AllocationPane sourceTitle="Functions" source="function" sources={sources} sourceMap={functionMap(sources, new Map())} targetTitle="Components" targets={targets} targetMap={functionMap(targets, new Map())}
        where={id => id === 'read' ? 'console' : undefined} waiting={new Set(['filter', 'hold'])} holds={() => 'Empty'} has={(target, source) => target === 'console' && source === 'read'} inUse={id => id !== 'tower'}
        accepts={(_, target) => target.id !== 'cart'} writable busy={false} onPut={onPut} onOpen={onOpen} />));
    const places = () => [...container.querySelectorAll<HTMLButtonElement>('section:last-child .ar-row')];
    const names = () => places().map(row => row.querySelector('span')!.firstChild!.textContent);
    expect(names()).toEqual(['console', 'cart']);
    act(() => places()[0].click());
    expect(onOpen).toHaveBeenCalledWith('console');
    const boxes = container.querySelectorAll<HTMLInputElement>('input[type=checkbox]');
    act(() => boxes[0].click()); act(() => boxes[1].click());
    expect(names()).toEqual(['console', 'tower']);
    // What is there already is not written again.
    await act(async () => places()[0].click());
    expect(onPut).toHaveBeenCalledWith(['filter'], 'console');
    // What was refused stays picked.
    expect([...container.querySelectorAll<HTMLInputElement>('input[type=checkbox]')].map(box => box.checked)).toEqual([false, true, false]);
});
