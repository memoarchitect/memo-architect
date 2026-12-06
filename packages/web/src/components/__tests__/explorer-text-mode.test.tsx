// @vitest-environment jsdom
import { act } from 'react-dom/test-utils';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { ExplorerTextModeButton, explorerTextClass, useExplorerTextMode } from '../ExplorerTextMode';
import { ExplorerTreeRow } from '../ExplorerTreeRow';

const saved = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => { saved.set(key, value); } });

function Panel() {
    const [mode, setMode] = useExplorerTextMode();
    return <div data-testid="panel" className={explorerTextClass(mode)}><ExplorerTextModeButton mode={mode} onChange={setMode} /></div>;
}

describe('how an explorer shows long names', () => {
    it('cuts them off by default; the menu names each choice, ticks the current one, and keeps what is chosen', () => {
        const container = document.createElement('div'); document.body.append(container);
        const root = createRoot(container);
        act(() => root.render(<Panel />));
        const panel = () => container.querySelector('[data-testid="panel"]')!.className;
        expect(panel()).toBe('ex-text--clip');
        act(() => (container.querySelector('button[aria-haspopup="menu"]') as HTMLButtonElement).click());
        const items = [...container.querySelectorAll('[role="menuitemradio"]')];
        expect(items.map(item => item.textContent?.replace('✓', '').trim())).toEqual(['Cut off with …', 'Wrap onto more lines', 'Widen the panel to fit']);
        expect(items[0].getAttribute('aria-checked')).toBe('true');
        act(() => (items[1] as HTMLButtonElement).click());
        expect(panel()).toBe('ex-text--wrap');
        expect(saved.get('memo:explorer-text')).toBe('wrap');
        expect(container.querySelector('[role="menu"]')).toBeNull();
        act(() => root.unmount()); container.remove();
    });

    it('is one setting: choosing it in one list changes every other list and every tree row at once', () => {
        const container = document.createElement('div'); document.body.append(container);
        const root = createRoot(container);
        act(() => root.render(<><Panel /><Panel /><ExplorerTreeRow id="r" label="A long function name" depth={0} hasChildren={false} expanded={false} selected={false} onClick={() => undefined} /></>));
        const first = container.querySelectorAll('button[aria-haspopup="menu"]')[0] as HTMLButtonElement;
        act(() => first.click());
        act(() => ([...container.querySelectorAll('[role="menuitemradio"]')].find(item => item.textContent?.includes('Wrap')) as HTMLButtonElement).click());
        expect([...container.querySelectorAll('[data-testid="panel"]')].map(panel => panel.className)).toEqual(['ex-text--wrap', 'ex-text--wrap']);
        expect(container.querySelector('[data-tree-id="r"]')!.parentElement!.classList.contains('ex-text--wrap')).toBe(true);
        act(() => first.click());
        act(() => ([...container.querySelectorAll('[role="menuitemradio"]')].find(item => item.textContent?.includes('Cut off')) as HTMLButtonElement).click());
        act(() => root.unmount()); container.remove();
    });
});
