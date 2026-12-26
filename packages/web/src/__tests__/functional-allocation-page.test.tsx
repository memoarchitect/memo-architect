// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { FunctionalAllocation } from '../views/FunctionalAllocation';
import { useModelStore } from '../store/model-store';

const element = (id: string, kind: string, construct = 'part') => ({ id, name: id, kind, construct, layer: 'logical', file: 'm.sysml', attributes: {} });

it('allocates every picked function in one save, and keeps a refused one picked', async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const createRelationships = vi.fn(async () => ({ created: 1, failed: [{ sourceId: 'stop', targetId: 'controller', error: 'Not allowed.' }] }));
    useModelStore.setState({ createRelationships } as never);
    const model = {
        elements: { start: element('start', 'SystemFunction', 'action'), stop: element('stop', 'SystemFunction', 'action'), controller: element('controller', 'LogicalComponent') },
        relationships: [], errors: [], registries: { kinds: [{ name: 'LogicalComponent', label: 'Logical component' }], relationships: [] },
        workspaceMembership: { workspaces: [], membership: { controller: ['Pump'] }, shared: [], unassigned: [], definitionOf: {}, missingSystem: false },
    } as never;
    const host = document.body.appendChild(document.createElement('div'));
    const root = createRoot(host);
    act(() => root.render(<FunctionalAllocation model={model} workspace="Pump" kinds={['LogicalComponent']} canWrite onOpen={() => {}}
        rows={[(model as { elements: Record<string, never> }).elements.start, (model as { elements: Record<string, never> }).elements.stop].map(item => ({ element: item, depth: 0 }))} />));
    act(() => [...host.querySelectorAll('button')].find(button => button.textContent === 'Pick all')!.click());
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Allocate to controller"]')!.click());
    expect(createRelationships).toHaveBeenCalledTimes(1);
    expect((createRelationships.mock.calls as unknown as [{ sourceId: string }[]][])[0][0].map(request => request.sourceId)).toEqual(['start', 'stop']);
    expect(host.querySelector('[role="status"]')!.textContent).toBe('Allocated start to controller. stop: Not allowed.');
    expect([...host.querySelectorAll('[aria-pressed="true"].fx-row--card')].map(button => button.textContent)).toEqual(['stop']);
    act(() => root.unmount()); host.remove();
});
