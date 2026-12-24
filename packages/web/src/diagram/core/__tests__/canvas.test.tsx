// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderer, type Rendered } from '../../../test-support/render';
import { stubCanvasBrowserApis } from '../../../test-support/canvas-browser-apis';
import { exportDiagram } from '../../export-diagram';
import { BlockNode } from '../BlockNode';
import { CanvasShell } from '../CanvasShell';
import { EdgeLine } from '../EdgeRouter';
import { FlowNode, flowOutline } from '../FlowNode';
import type { CoreGraph, CoreNode } from '../graph';
import { LegendOverlay } from '../LegendOverlay';

vi.mock('../../export-diagram', () => ({ exportDiagram: vi.fn(async () => undefined) }));

let page: Rendered;
beforeEach(() => { stubCanvasBrowserApis(); page = renderer(); });
afterEach(() => { page.close(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

const size = { width: 200, height: 120 };
const cabinet: CoreNode = {
    id: 'cabinet', label: 'Cabinet', caption: 'Assembly', color: '#00897B', drillable: true,
    badges: [{ label: '2 open', title: 'Two open findings' }], sections: [{ title: 'parts', entries: ['door : Panel'] }],
    ports: [{ id: 'mains', label: 'mains', direction: 'in' }],
};

describe('BlockNode', () => {
    it('shows its name, tags, lists and ports, and says which was chosen', async () => {
        const onSelect = vi.fn(), onOpen = vi.fn(), onSelectPort = vi.fn();
        page.show(<BlockNode node={cabinet} box={size} onSelect={onSelect} onOpen={onOpen} onSelectPort={onSelectPort} />);
        for (const word of ['Assembly', 'Cabinet', '2 open', 'parts', 'door : Panel', 'mains']) expect(page.text()).toContain(word);
        await page.press('Cabinet');
        await page.press('Open Cabinet');
        await page.press('Port mains');
        expect(onSelect.mock.calls).toEqual([['cabinet']]);
        expect(onOpen.mock.calls).toEqual([['cabinet']]);
        expect(onSelectPort.mock.calls).toEqual([['mains', 'cabinet']]);
    });

    it('is chosen from the keyboard', () => {
        const onSelect = vi.fn();
        page.show(<BlockNode node={cabinet} box={size} onSelect={onSelect} selected />);
        const face = page.named('Cabinet');
        expect(face.getAttribute('aria-pressed')).toBe('true');
        act(() => { face.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
        expect(onSelect).toHaveBeenCalledWith('cabinet');
    });

    it('offers nothing to press when nobody listens', () => {
        page.show(<BlockNode node={cabinet} box={size} />);
        expect(page.container.querySelectorAll('button, [role=button]')).toHaveLength(0);
    });
});

describe('FlowNode', () => {
    it('writes a step\'s name in it, and a small symbol\'s beside it or in its tip', () => {
        page.show(<><FlowNode node={{ id: 's', label: 'Plan', shape: 'step' }} box={size} /><FlowNode node={{ id: 'd', label: 'Clear?', shape: 'diamond' }} box={size} />
            <FlowNode node={{ id: 'f', label: 'Fork', shape: 'bar' }} box={size} /></>);
        expect(page.text()).toBe('PlanClear?');
        expect(page.container.querySelector('[data-shape=bar]')!.getAttribute('title')).toBe('Fork');
    });
    it('has an outline only for the shapes a rounded box cannot draw', () => {
        expect([flowOutline('step', 10, 10), flowOutline('bar', 10, 10)]).toEqual([undefined, undefined]);
        expect(new Set(['diamond', 'signalIn', 'signalOut'].map(shape => flowOutline(shape as 'diamond', 60, 40))).size).toBe(3);
    });
});

describe('EdgeLine', () => {
    it('draws its path, its dash and a mark at each end that has one', () => {
        page.show(<svg><EdgeLine edge={{ id: 'e', source: 'a', target: 'b', line: 'dashed', sourceMark: 'diamond' }} points={[{ x: 0, y: 0 }, { x: 50, y: 0 }]} /></svg>);
        const line = page.container.querySelector<SVGPathElement>('.react-flow__edge-path')!;
        expect(line.getAttribute('d')).toBe('M0,0 L50,0');
        expect(line.style.strokeDasharray).toBe('7 5');
        expect(page.container.querySelectorAll('path[stroke-linejoin]')).toHaveLength(2);
    });
});

describe('LegendOverlay', () => {
    const legend = { title: 'Flows', entries: [{ value: 'data', label: 'Data', color: '#3498DB', mark: 'line' as const }, { value: 'part', label: 'Part', color: '#00897B' }] };
    it('is read, or picked from when somebody listens, and folds', async () => {
        page.show(<LegendOverlay legend={legend} />);
        expect(page.text()).toBe('FlowsDataPart');
        expect(page.container.querySelectorAll('button')).toHaveLength(1);
        const onPick = vi.fn();
        page.show(<LegendOverlay legend={legend} onPick={onPick} picked="part" />);
        await page.press('Data');
        expect(onPick).toHaveBeenCalledWith('data');
        expect([...page.container.querySelectorAll('[aria-pressed=true]')].map(at => page.text(at))).toEqual(['Part']);
        await page.press('Flows');
        expect(page.text()).toBe('Flows');
    });
    it('is not drawn when it has nothing to say', () => {
        page.show(<LegendOverlay legend={{ entries: [] }} />);
        expect(page.container.innerHTML).toBe('');
    });
});

describe('CanvasShell', () => {
    const graph: CoreGraph = {
        nodes: [{ id: 'door', label: 'Door', parentId: 'cabinet' }, cabinet, { id: 'go', label: 'Go', shape: 'step' }], edges: [{ id: 'e', source: 'go', target: 'cabinet' }],
        legend: { entries: [{ value: 'a', label: 'Assembly part', color: '#00897B' }] },
    };
    const settle = () => page.until(() => page.container.querySelector('.dc-block'));

    it('draws the graph, an outer block before what it holds, and passes on what is chosen and opened', async () => {
        const onSelect = vi.fn(), onOpen = vi.fn();
        page.show(<CanvasShell graph={graph} label="Cabinet structure" onSelect={onSelect} onOpen={onOpen} selectedId="door" />);
        expect(page.named('Cabinet structure').getAttribute('aria-busy')).toBe('true');
        await settle();
        const ids = [...page.container.querySelectorAll('.react-flow__node')].map(at => at.getAttribute('data-id'));
        expect(ids.indexOf('cabinet')).toBeLessThan(ids.indexOf('door'));
        expect(page.container.querySelectorAll('.dc-flow')).toHaveLength(1);
        expect(page.named('Door').getAttribute('aria-pressed')).toBe('true');
        await page.press('Door');
        await page.press('Open Cabinet');
        expect([onSelect.mock.calls, onOpen.mock.calls]).toEqual([[['door']], [['cabinet']]]);
        expect(page.text(page.named('Legend'))).toContain('Assembly part');
    });

    it('shows the way back up, with the present level last', async () => {
        const onCrumb = vi.fn();
        page.show(<CanvasShell graph={graph} label="x" path={[{ id: 'site', label: 'Site' }, { id: 'cabinet', label: 'Cabinet level' }]} onCrumb={onCrumb} />);
        await settle();
        expect(page.container.querySelector('[aria-current=location]')!.textContent).toBe('Cabinet level');
        await page.press('Site');
        expect(onCrumb).toHaveBeenCalledWith('site');
    });

    it('saves an image with the legend on it, and says so when it cannot', async () => {
        page.show(<CanvasShell graph={graph} label="Cabinet structure" />);
        await settle();
        await page.press('Save as an image');
        expect(vi.mocked(exportDiagram).mock.calls[0].slice(1)).toEqual(['svg', 'Cabinet structure', { title: undefined, entries: [{ label: 'Assembly part', color: '#00897B' }], notes: [] }]);
        vi.mocked(exportDiagram).mockRejectedValueOnce(new Error('no canvas'));
        await page.press('Save as an image');
        expect(page.text()).toContain('The image could not be saved.');
    });

    it('says when there is nothing to draw, and when the layout failed', async () => {
        page.show(<CanvasShell graph={{ nodes: [], edges: [] }} label="x" empty="No parts yet." />);
        await page.until(() => page.text().includes('No parts yet.'));
        page.show(<CanvasShell graph={graph} label="x" layout={{ providerId: 'no.such.provider' }} />);
        await page.until(() => page.container.querySelector('[role=alert]'));
        expect(page.text(page.container.querySelector('[role=alert]'))).toContain('could not be laid out');
    });

    it('has an overview map only on a large drawing', async () => {
        page.show(<CanvasShell graph={graph} label="x" />);
        await settle();
        expect(page.container.querySelector('.react-flow__minimap')).toBeNull();
        page.show(<CanvasShell graph={{ nodes: Array.from({ length: 21 }, (_, at) => ({ id: `n${at}`, label: `N${at}` })), edges: [] }} label="x" />);
        await page.until(() => page.container.querySelector('.react-flow__minimap'));
    });
});
