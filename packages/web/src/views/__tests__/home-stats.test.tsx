// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import type { HealthHistory, MemoModelDTO } from '@engine/browser';
import { useModelStore } from '../../store/model-store';
import { DASHBOARD_WIDGETS, StatRow } from '../Dashboard';

const { requestHealthHistory } = vi.hoisted(() => ({ requestHealthHistory: vi.fn(async (_record?: boolean) => {}) }));
vi.mock('../../store/ws-client', async original => ({ ...await original<object>(), requestHealthHistory }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The Home's numbers: each with its change since the last merge to the main line and its line through the merges.

const element = (id: string) => ({ id, name: id, kind: 'Part', layer: '', file: '', attributes: {} });
const model = {
    elements: Object.fromEntries(['a', 'b', 'c', 'd'].map(id => [id, element(id)])),
    relationships: [{ id: 'r', type: 'satisfy', sourceId: 'a', targetId: 'b' }],
} as unknown as MemoModelDTO;

let root: Root | undefined;
let container: HTMLDivElement | undefined;
afterEach(() => { act(() => root?.unmount()); container?.remove(); });

function show(history: HealthHistory | null, page = DASHBOARD_WIDGETS.stats({})) {
    useModelStore.setState({
        model, workspace: null, connected: false, healthHistory: history,
        validation: { violations: [1, 2] } as never, completeness: { overall: 80 } as never,
    });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root!.render(<MemoryRouter>{page}</MemoryRouter>));
    return [...container.querySelectorAll('.hd-stat')] as HTMLElement[];
}

describe('the Home\'s numbers', () => {
    it('say how each moved since the last merge to the main line the history names, good or bad, and draw the line through the merges', () => {
        const cards = show({
            branch: 'develop',
            points: [
                { commit: 'x', date: '2026-11-01T00:00:00Z', subject: 'Merge one', numbers: { '': { elements: 2, relationships: 1, completeness: 70, problems: 1 } } },
                { commit: 'y', date: '2026-11-20T00:00:00Z', subject: 'Merge two', unavailable: 'did not build' },
            ],
        });
        const chip = (card: HTMLElement) => card.querySelector('.hd-stat-change');
        expect(chip(cards[0])?.textContent).toBe('+2');
        expect(chip(cards[0])?.className).toContain('hd-stat-change--good');
        expect(chip(cards[0])?.getAttribute('title')).toBe('Since the last merge to develop: Merge one (' + new Date('2026-11-01T00:00:00Z').toLocaleDateString() + ')');
        expect(chip(cards[2])?.textContent).toBe('+10 pts');
        // More problems is worse.
        expect(chip(cards[3])?.textContent).toBe('+1');
        expect(chip(cards[3])?.className).toContain('hd-stat-change--bad');
        // One merge with numbers and now: a line of two points; the merge that did not build is not on it.
        expect(cards[0].querySelector('svg.ui-sparkline')).not.toBeNull();
        expect(cards[2].querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Completeness: 80%');
    });

    it('are read when the page opens, and saved when a person asks', async () => {
        show(null, <StatRow canRecord />);
        expect(container!.querySelector('.hd-record')).toBeNull();
        await act(async () => useModelStore.setState({ connected: true }));
        expect(requestHealthHistory).toHaveBeenLastCalledWith();
        await act(async () => container!.querySelector<HTMLButtonElement>('.hd-record button')!.click());
        expect(requestHealthHistory).toHaveBeenLastCalledWith(true);
        expect(container!.querySelector('.hd-record [role="status"]')!.textContent).toContain('memo.health.yaml');
    });

    it('show the numbers alone while no merge has numbers', () => {
        const cards = show({ branch: 'main', points: [{ commit: 'y', date: '', subject: '', unavailable: 'did not build' }] });
        expect(cards.map(card => card.querySelector('.hd-stat-value')?.textContent)).toEqual(['4', '1', '80%', '2']);
        expect(cards.some(card => card.querySelector('.hd-stat-change, svg.ui-sparkline'))).toBe(false);
    });
});
