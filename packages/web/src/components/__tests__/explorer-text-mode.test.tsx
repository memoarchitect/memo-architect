// @vitest-environment jsdom
import { act } from 'react-dom/test-utils';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { ExplorerTextModeButton, explorerTextClass, useExplorerTextMode } from '../ExplorerTextMode';

const saved = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => { saved.set(key, value); } });

function Panel() {
    const [mode, next] = useExplorerTextMode();
    return <div data-testid="panel" className={explorerTextClass(mode)}><ExplorerTextModeButton mode={mode} onNext={next} /></div>;
}

describe('how an explorer shows long names', () => {
    it('clips by default, then wraps, then fits, then clips again, and is kept', () => {
        const container = document.createElement('div'); document.body.append(container);
        const root = createRoot(container);
        act(() => root.render(<Panel />));
        const panel = () => container.querySelector('[data-testid="panel"]')!.className;
        const click = () => act(() => (container.querySelector('button') as HTMLButtonElement).click());
        expect(panel()).toBe('ex-text--clip');
        click(); expect(panel()).toBe('ex-text--wrap');
        click(); expect(panel()).toBe('ex-text--fit');
        expect(saved.get('memo:explorer-text')).toBe('fit');
        click(); expect(panel()).toBe('ex-text--clip');
        act(() => root.unmount()); container.remove();
    });
});
