// @vitest-environment jsdom
import { act } from 'react-dom/test-utils';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { ExplorerTextModeButton, explorerTextClass, useExplorerTextMode } from '../ExplorerTextMode';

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
});
