// @vitest-environment jsdom
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DiagramDTO, MemoModelDTO } from '@engine/browser';
import cart from '../../diagram/adapters/__tests__/fixtures/patrol-cart.json';
import { DiagramEmbedContext } from '../../diagram/diagram-embed-context';
import { useModelStore } from '../../store/model-store';
import { stubCanvasBrowserApis } from '../../test-support/canvas-browser-apis';
import { renderer, type Rendered } from '../../test-support/render';
import { DiagramCanvas } from '../DiagramCanvas';

const at = (path: string) => `patrol_cart::${path}`;
const view = (id: string, properties: Record<string, string>) =>
    ({ id, name: id, diagramType: 'btree', viewKind: 'general', viewpointId: 'logical', elementIds: [], properties }) as unknown as DiagramDTO;
const model = { ...structuredClone(cart), diagrams: [view('dock', { subjectElement: at('dockTree') }), view('loose', {}), view('lost', { subjectElement: at('nowhere') })] } as unknown as MemoModelDTO;
// The tree the subtree node names.
model.elements[at('helpTree')] = { ...model.elements[at('dockTree')], id: at('helpTree'), shortName: 'helpTree', name: 'Help tree', attributes: { treeId: 'Help' } };

let page: Rendered;
beforeEach(() => {
    page = renderer();
    stubCanvasBrowserApis();
    useModelStore.setState(useModelStore.getInitialState(), true);
    useModelStore.setState({ model, connected: true, pinned: null } as never);
});
afterEach(() => { page.close(); useModelStore.setState(useModelStore.getInitialState(), true); vi.unstubAllGlobals(); });

const nodes = () => [...page.container.querySelectorAll('.react-flow__node')].map(node => node.getAttribute('data-id')?.split('::').pop());
const show = (id: string) => { useModelStore.setState({ selectedDiagramId: id }); page.show(<MemoryRouter><DiagramCanvas /></MemoryRouter>); };

it('draws the tree the view names, with the functions its leaves invoke', async () => {
    show('dock');
    await page.until(() => nodes().length > 1);
    expect(nodes()).toEqual(['dockTree', 'chooseWay', 'isDocked', 'tryAgain', 'approach', 'askForHelp', 'move']);
});

it('draws it in a page that embeds it', async () => {
    page.show(<MemoryRouter><DiagramEmbedContext.Provider value={{ diagramId: 'dock', readOnly: true }}><DiagramCanvas /></DiagramEmbedContext.Provider></MemoryRouter>);
    await page.until(() => nodes().length > 1);
    expect(nodes()).toContain('chooseWay');
});

it('says so when the view names no tree, or one the model does not have', () => {
    show('loose');
    expect(page.text()).toContain('This view names no behavior tree.');
    show('lost');
    expect(page.text()).toContain('is not in the model.');
});
