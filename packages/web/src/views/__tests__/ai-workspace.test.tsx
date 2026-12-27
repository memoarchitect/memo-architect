// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FloatingAiChat, OPEN_AI_CHAT } from '../../components/FloatingAiChat';
import { useModelStore } from '../../store/model-store';
import * as client from '../../store/ws-client';
import { AiWorkspace } from '../AiWorkspace';

// Changes an AI coding tool proposed can only be applied or discarded on this page.

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('../ChatPanel', async original => ({ ...await original<object>(), ChatPanel: () => <p>chat</p> }));

const proposal = (id: string) => ({ id, kind: 'create-element', elementKind: 'Hazard', elementId: id, name: id, summary: `Add ${id}`, proposedAt: '2026-12-26T10:00:00Z', client: 'Cursor' });
let host: HTMLElement;
let root: Root;
const button = (text: string) => [...host.querySelectorAll('button')].find(b => b.textContent?.includes(text))!;

beforeEach(() => {
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
    useModelStore.setState({ aiProposals: [proposal('hzA'), proposal('hzB')] as never, activeView: { type: 'ask' } });
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.restoreAllMocks(); });

describe('AI Tools', () => {
    it('lists what waits under Pending changes, and applies and discards only what is selected', () => {
        const send = vi.spyOn(client, 'sendAiProposals').mockImplementation(() => {});
        act(() => root.render(<AiWorkspace />));
        expect(host.textContent).toContain('chat');
        expect(button('Pending changes').textContent).toBe('Pending changes2');
        act(() => button('Pending changes').click());
        expect(host.textContent).toContain('Proposed by Cursor');
        act(() => host.querySelectorAll<HTMLInputElement>('input[type=checkbox]')[0].click());
        act(() => button('Apply 1 selected').click());
        expect(send).toHaveBeenCalledWith(expect.any(String), 'apply', ['hzB']);
    });

    it('is reached from the assistant that every page opens', async () => {
        await act(async () => { root.render(<FloatingAiChat />); });
        await act(async () => { window.dispatchEvent(new Event(OPEN_AI_CHAT)); });
        act(() => button('Pending changes (2)').click());
        expect(useModelStore.getState().activeView).toEqual({ type: 'ai-pending' });
    });
});
