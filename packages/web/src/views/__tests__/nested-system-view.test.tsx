// @vitest-environment jsdom
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DiagramDTO } from '@engine/browser';
import { fleet } from '../../components/widgets/__tests__/fleet-model';
import { DiagramEmbedContext } from '../../diagram/diagram-embed-context';
import { useModelStore } from '../../store/model-store';
import { stubCanvasBrowserApis } from '../../test-support/canvas-browser-apis';
import { renderer, type Rendered } from '../../test-support/render';
import { DiagramCanvas } from '../DiagramCanvas';

const view = (id: string, properties: Record<string, string>) =>
    ({ id, name: id, diagramType: 'nested', viewKind: 'interconnection', viewpointId: 'logical', elementIds: [], properties }) as unknown as DiagramDTO;
const diagrams = [view('all', { subjectElement: 'mower' }), view('hardware', { subjectElement: 'mower', nestedStructure: 'hardware' }), view('loose', {})];

let page: Rendered;
beforeEach(() => {
    page = renderer();
    stubCanvasBrowserApis();
    useModelStore.setState(useModelStore.getInitialState(), true);
    useModelStore.setState({ model: { ...fleet, diagrams }, connected: true, pinned: null } as never);
});
afterEach(() => { page.close(); useModelStore.setState(useModelStore.getInitialState(), true); vi.unstubAllGlobals(); });

const parts = () => [...page.container.querySelectorAll('.react-flow__node')].map(node => node.getAttribute('data-id'));

it('opens the part the view names, from the view list', async () => {
    useModelStore.setState({ selectedDiagramId: 'all' });
    page.show(<MemoryRouter><DiagramCanvas /></MemoryRouter>);
    await page.until(() => parts().length > 1);
    expect(parts()).toEqual(['mower', 'blade', 'drive', 'mower-sw']);
});

it('keeps the structure the view names, in a page that embeds it', async () => {
    useModelStore.setState({ selectedDiagramId: 'all' });
    page.show(<MemoryRouter><DiagramEmbedContext.Provider value={{ diagramId: 'hardware', readOnly: true }}><DiagramCanvas /></DiagramEmbedContext.Provider></MemoryRouter>);
    await page.until(() => parts().length > 1);
    expect(parts()).toEqual(['drive-hw', 'board']);
});

it('says so when the view names no part', () => {
    useModelStore.setState({ selectedDiagramId: 'loose' });
    page.show(<MemoryRouter><DiagramCanvas /></MemoryRouter>);
    expect(page.text()).toContain('This view names no part.');
});
