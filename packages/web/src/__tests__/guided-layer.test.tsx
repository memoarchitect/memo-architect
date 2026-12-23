// @vitest-environment jsdom
import { createElement } from 'react';
import { act } from 'react-dom/test-utils';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MemoModelDTO } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { useDiagramDisplayModel } from '../diagram/display-scope';
import { GuidedLayer } from '../views/GuidedLayer';
import { AppSidebar } from '../components/AppSidebar';
import { sendElementCreate } from '../store/ws-client';
import type { GuideResult, GuideStepStatus } from '../lib/guide-view';

// The sidebar saves whether it is open in localStorage, which this test environment lacks.
const saved = new Map<string, string>();
vi.stubGlobal('localStorage', {
    getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => { saved.set(key, String(value)); },
    removeItem: (key: string) => { saved.delete(key); }, clear: () => saved.clear(),
});


let answer: GuideResult;
vi.mock('../store/ws-client', () => ({ requestGuide: async () => { useModelStore.getState().setGuide(answer); return answer; }, sendUserPreferencesSave: vi.fn(), sendElementCreate: vi.fn(async () => ({ success: true, elementId: 'canonicalComponentFunction' })) }));
vi.mock('../views/DiagramEditor', () => ({ DiagramEditor: ({ diagramId }: { diagramId: string }) => createElement('div', { 'data-testid': 'editor' }, `${diagramId}:${useModelStore.getState().selectedDiagramId}:${Object.keys(useDiagramDisplayModel()?.elements ?? {}).join(',')}`) }));
vi.mock('../components/AddRelationshipDialog', () => ({ AddRelationshipDialog: ({ element }: { element: { name: string } }) => createElement('div', { 'data-testid': 'relationship-dialog' }, element.name) }));
vi.mock('../components/AppDialogs', () => ({ askText: async () => 'A new function' }));
const step = (id: string, over: Partial<GuideStepStatus> = {}): GuideStepStatus => ({ id, name: id, label: `Work ${id}`, stage: 'work', level: 'operational', inputKinds: [], outputKinds: ['Function'], doneWhen: [], linkedWhen: [], objective: `Objective ${id}`, exitCriteria: `Criteria ${id}`, predecessors: [], methodology: 'm', state: 'open', outputs: [], rules: [], links: [], reasons: [], waiting: [], ...over });
const viewpoints = [{ id: 'catalog::vpWork', name: 'vpWork', label: 'Work architecture', viewKind: 'general' }, { id: 'library::vpExisting', name: 'vpExisting', label: 'Existing work', viewKind: 'general' }];
const baseGuide = (): GuideResult => ({ scope: 'system', workspace: 'Host', methodologies: ['m'], roleViews: [], layers: [
    { id: 'm::layerWork', name: 'layerWork', label: 'Functional', axis: 'architecture', stages: ['work'], elementKinds: ['Function', 'Chain'], viewpoints, importable: false, methodology: 'm' },
    { id: 'm::layerRisk', name: 'layerRisk', label: 'Safety and risk', axis: 'assurance', stages: ['risk'], viewpoints: [viewpoints[0]], importable: true, methodology: 'm' },
], steps: [step('one', { inputKinds: ['Scenario'], guideViewpoint: 'vpWork' }), step('two', { outputKinds: ['Chain'] }), step('three'), step('risk', { stage: 'risk', inputKinds: ['Scenario'] })] });
const element = (id: string, kind: string, name = id) => ({ id, kind, name, construct: 'action' as const, package: 'project', file: 'model/project.sysml', layer: 'work', attributes: {} });
const model = (): MemoModelDTO => ({ elements: { host: element('host', 'System', 'Host'), other: element('other', 'System', 'Other'), fn: element('fn', 'Function', 'Compute signal'), scenario: element('scenario', 'Scenario', 'Measure a sample'), foreign: element('foreign', 'Function', 'Elsewhere') }, relationships: [], errors: [], revision: 1,
    registries: { kinds: [{ name: 'Function', label: 'System function' }, { name: 'Scenario', label: 'Scenario' }, { name: 'ScenarioStep' }, { name: 'OperativeAction', superType: 'ScenarioStep' }, { name: 'Chain', label: 'Functional flow' }], relationships: [] },
    viewpoints: [{ id: 'existing', name: 'vpExisting', label: 'Work', visibleKinds: [], visibleRelationships: [], visibleLayers: [] }],
    diagrams: [{ id: 'first', name: 'Existing decomposition', viewpointId: 'existing', diagramType: 'bdd', elementIds: ['fn'], auto: false }, { id: 'second', name: 'Existing exchanges', viewpointId: 'existing', diagramType: 'afd', elementIds: ['fn'], auto: false }, { id: 'foreign-view', name: 'Other system view', viewpointId: 'existing', diagramType: 'bdd', elementIds: ['foreign'], auto: false }],
    workspaceMembership: { workspaces: [{ root: 'host', name: 'Host', scope: 'system' }, { root: 'other', name: 'Other', scope: 'system' }], membership: { host: ['host'], other: ['other'], fn: ['host'], scenario: ['host'], foreign: ['other'] }, shared: [], unassigned: [], definitionOf: {}, missingSystem: false },
} as unknown as MemoModelDTO);
let container: HTMLElement;
let root: Root;
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
function Page() { const view = useModelStore(s => s.activeView); const location = useLocation(); return <><span data-testid="location">{location.pathname}{location.search}</span><AppSidebar /><GuidedLayer layer={view.type === 'pathway' ? view.layer : 'layerWork'} /></>; }
const render = async () => { container = document.createElement('div'); document.body.append(container); root = createRoot(container); act(() => root.render(<MemoryRouter initialEntries={['/method/layerWork']}><Page /></MemoryRouter>)); await settle(); };
const buttons = (text: string) => [...container.querySelectorAll('button')].filter(button => (button.getAttribute('aria-label') ?? button.textContent?.trim()) === text);
const click = async (text: string) => { act(() => buttons(text)[0].click()); await settle(); };
/** Opens the system dialog by its button and chooses the line whose value is `value`. */
const choose = async (label: string, value: string) => {
    act(() => (container.querySelector(`button[aria-label="${label}"]`) as HTMLButtonElement).click()); await settle();
    act(() => (document.querySelector(`[role="listbox"][aria-label="${label}"] [role="option"][data-value="${value}"]`) as HTMLButtonElement).click()); await settle();
};
beforeEach(() => { answer = baseGuide(); window.__MEMO_FLAGS__ = { experimental: true }; useModelStore.setState({ model: model(), guide: answer, workspace: 'host', connected: true, preferencesLoaded: true, lastStep: null, pinned: null, activeView: { type: 'pathway', layer: 'layerWork' }, selectedDiagramId: null }); });
afterEach(() => { act(() => root?.unmount()); container?.remove(); vi.restoreAllMocks(); });
function prepareFunctionalWorkbench() {
        const next = model();
        next.registries!.kinds.push({ name: 'MemoFunction' } as never, { name: 'SystemFunction', superType: 'MemoFunction' } as never,
            { name: 'ComponentFunction', superType: 'MemoFunction' } as never, { name: 'FunctionalFlow', superType: 'MemoFunction' } as never, { name: 'LogicalComponent' } as never);
        next.elements.fn = { ...next.elements.fn, kind: 'SystemFunction', parentAction: 'root' };
        next.elements.root = element('root', 'SystemFunction', 'System purpose');
        next.elements.implementation = { ...element('implementation', 'ComponentFunction', 'Calculate signal'), parentAction: 'root' };
        next.elements.controller = { ...element('controller', 'LogicalComponent', 'Controller'), owner: 'host' };
        next.elements.flow = { ...element('flow', 'FunctionalFlow', 'Run measurement'), parentAction: 'root' };
        next.elements.step = { ...element('step', 'SystemFunction', 'Measure here'), parentAction: 'flow' };
        next.elements.hostUnit = element('hostUnit', 'System', 'Host unit');
        next.workspaceMembership!.definitionOf = { hostUnit: 'host' };
        for (const id of ['root', 'implementation', 'controller', 'flow', 'step', 'hostUnit']) next.workspaceMembership!.membership[id] = ['host'];
        next.relationships.push(...[
            { id: 'root-link', type: 'functionalRoot', sourceId: 'host', targetId: 'root' },
            { id: 'fn-child', type: 'composes', sourceId: 'root', targetId: 'fn' },
            { id: 'flow-child', type: 'composes', sourceId: 'root', targetId: 'flow' },
            { id: 'step-child', type: 'composes', sourceId: 'flow', targetId: 'step' },
            { id: 'implementation-child', type: 'composes', sourceId: 'root', targetId: 'implementation' },
            { id: 'reuse', type: 'subsets', sourceId: 'step', targetId: 'fn' },
            { id: 'realization', type: 'realizes', sourceId: 'implementation', targetId: 'fn' },
            { id: 'allocation', type: 'allocatedTo', sourceId: 'implementation', targetId: 'controller' },
        ] as never[]);
        answer.layers[0].workbench = 'functional';
        answer.layers[0].tasks = [
            { id: 'tree', kind: 'decomposition', label: 'Function tree', primary: true, subjectKind: 'SystemFunction', allocationKinds: ['System', 'LogicalComponent'], viewpoint: viewpoints[0] },
            { id: 'flows', kind: 'sequence', label: 'Function flows', primary: true, subjectKind: 'FunctionalFlow', referenceKind: 'SystemFunction', viewpoint: { id: 'catalog::vpFlow', name: 'vpFlow', label: 'Flow', viewKind: 'actionflow' } },
            { id: 'realize', kind: 'realization', label: 'Realization', primary: false, subjectKind: 'SystemFunction', implementationKind: 'ComponentFunction', allocationKinds: ['LogicalComponent'] },
        ];
        useModelStore.setState({ model: next });
}
describe('the guided layer workspace', () => {
    it('asks which system when there are several, and takes the only one without asking', async () => {
        prepareFunctionalWorkbench();
        useModelStore.setState({ workspace: null });
        await render();
        // Every Guided Pathways page is headed the same way, the chooser included: the feature, the layer, one title.
        const heading = container.querySelector('[data-testid="guided-heading"]')!;
        expect(heading.querySelector('.gh-eyebrow')!.textContent).toMatch(/^Guided Pathways/);
        expect([...container.querySelectorAll('h1')].map(node => node.textContent)).toEqual([heading.querySelector('h1')!.textContent]);
        const chooser = () => container.querySelector('[aria-label="Choose a system"]');
        expect([...chooser()!.querySelectorAll('.op-card strong')].map(node => node.textContent)).toEqual(['Host', 'Other']);
        expect(useModelStore.getState().workspace).toBeNull();
        act(() => [...chooser()!.querySelectorAll<HTMLButtonElement>('.op-card')].find(card => card.textContent?.includes('Other'))!.click()); await settle();
        expect(useModelStore.getState().workspace).toBe('other');
        expect(chooser()).toBeNull();
        // A system already chosen can be changed from the same pictures.
        await click('See all systems');
        expect(chooser()).not.toBeNull();
        await click('← Back to Other');
        expect(chooser()).toBeNull();
        const only = model();
        only.workspaceMembership!.workspaces = only.workspaceMembership!.workspaces.slice(0, 1);
        act(() => useModelStore.setState({ model: only, workspace: null })); await settle();
        expect(useModelStore.getState().workspace).toBe('host');
    });
    it('presents method-defined functional tasks and a contextual realization chain', async () => {
        prepareFunctionalWorkbench(); await render(); await click('List');
        expect(container.querySelector('[data-testid="functional-workbench"]')).not.toBeNull();
        expect(container.querySelector('[data-testid="guide-rail"]')).toBeNull();
        expect(container.querySelector('[aria-label="Functional tree"]')!.textContent).not.toContain('Measure here');
        await click('Compute signal');
        expect(container.querySelector('[aria-label="Current functional task"]')!.textContent).toContain('Calculate signal → Controller');
        await click('Function flows'); await click('Table'); await click('Run measurement');
        expect(container.querySelector('[aria-label="Current functional task"]')!.textContent).toContain('Compute signal');
        expect(useModelStore.getState().activeView).toMatchObject({ type: 'pathway', layer: 'layerWork' });
    });

    it('drops a selection from the address when the new scope does not list it', async () => {
        prepareFunctionalWorkbench(); await render();
        await click('Compute signal');
        expect((useModelStore.getState().activeView as { artifactId?: string }).artifactId).toBe('fn');
        act(() => useModelStore.getState().setWorkspace('other')); await settle();
        expect((useModelStore.getState().activeView as { artifactId?: string }).artifactId).toBeUndefined();
    });

    it('offers an existing tree or a new one, and never pulls functions under a new tree on its own', async () => {
        prepareFunctionalWorkbench();
        const next = useModelStore.getState().model!;
        useModelStore.setState({ model: { ...next, relationships: next.relationships.filter(edge => edge.type !== 'functionalRoot') } });
        await render();
        const start = container.querySelector('[aria-label="Start a new tree"]');
        expect(start?.textContent).not.toMatch(/references/);
        expect(container.querySelector('[aria-label="Use a function tree that already exists"]')).not.toBeNull();
    });

    it('records a selection made inside the workbench in the address without reopening the workbench', async () => {
        prepareFunctionalWorkbench(); await render(); await click('List');
        const filter = container.querySelector('input[aria-label="Filter functions"]') as HTMLInputElement;
        act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(filter, 'Compute'); filter.dispatchEvent(new Event('input', { bubbles: true })); }); await settle();
        await click('Compute signal');
        const view = useModelStore.getState().activeView;
        expect(view.type === 'pathway' && view.artifactId).toBe('fn');
        expect((container.querySelector('input[aria-label="Filter functions"]') as HTMLInputElement).value).toBe('Compute');
        expect(container.querySelector('[aria-label="Current functional task"] h2')?.textContent).toBe('Compute signal');
    });

    it('reopens the workbench when the address returns to where it was opened', async () => {
        prepareFunctionalWorkbench(); await render(); await click('List');
        const opened = useModelStore.getState().activeView;
        await click('Compute signal');
        expect(container.querySelector('[aria-label="Current functional task"] h2')?.textContent).toBe('Compute signal');
        act(() => useModelStore.getState().setActiveView(opened)); await settle();
        expect(container.querySelector('[aria-label="Current functional task"] h2')?.textContent).not.toBe('Compute signal');
    });

    it('keeps work linked to a function apart from work linked to one use of it in a flow', async () => {
        prepareFunctionalWorkbench();
        const before = useModelStore.getState().model!;
        useModelStore.setState({ model: { ...before,
            elements: { ...before.elements, direct: element('direct', 'Scenario', 'Check the sample'), viaStep: element('viaStep', 'Scenario', 'Report the reading'), loose: element('loose', 'OperativeAction', 'Loose activity') },
            operationalLevels: { direct: 'operational', viaStep: 'operational' },
            relationships: [...before.relationships, { id: 'direct-performs', type: 'performs', sourceId: 'direct', targetId: 'fn' }, { id: 'step-performs', type: 'performs', sourceId: 'viaStep', targetId: 'step' }, { id: 'loose-performs', type: 'performs', sourceId: 'loose', targetId: 'fn' }],
        } as never });
        await render(); await click('List'); await click('Compute signal');
        const related = container.querySelector('[aria-label="Related operational work"]')!;
        expect(related.textContent).toContain('Activities that perform this function directly');
        const occurrences = related.querySelector('[aria-label="Operational work linked to a flow step"]')!;
        expect(occurrences.textContent).toContain('Report the reading');
        expect(occurrences.textContent).toContain('Measure here');
        expect(occurrences.textContent).toContain('Run measurement');
        expect(occurrences.textContent).not.toContain('Check the sample');
        expect(related.textContent).toContain('Check the sample');
        expect(related.textContent).toContain('Loose activity · not placed in a clinical or operational workflow');
    });

    it('opens exact scoped endpoints from Functional and Logical, naming the system by short id', async () => {
        prepareFunctionalWorkbench();
        const scoped = useModelStore.getState().model!;
        useModelStore.setState({ model: { ...scoped, elements: { ...scoped.elements, host: { ...scoped.elements.host, shortId: 'SYS-1' } } } });
        answer.layers.push({ ...answer.layers[0], id: 'logical', name: 'layerLogical', label: 'Logical', workbench: undefined, tasks: [] });
        await render(); await click('List');
        await click('Compute signal');
        await click('Calculate signal');
        const logical = container.querySelector('[aria-label="Selected responsibility"]')!;
        expect(logical.textContent).toContain('Allocated to Controller');
        expect(logical.textContent).toContain('Linked');
        expect(container.querySelector('[data-testid="location"]')?.textContent).toBe('/method/layerLogical?artifact=implementation&workspace=SYS-1');
        await click('Compute signal');
        expect(container.querySelector('[aria-label="About Compute signal"]')).not.toBeNull();
        expect(container.querySelector('[data-testid="location"]')?.textContent).toBe('/method/layerWork?artifact=fn&workspace=SYS-1');
    });

    it('switches between functional trees, functional flows and the step table', async () => {
        prepareFunctionalWorkbench();
        const originalCreate = useModelStore.getState().createDiagram;
        const createDiagram = vi.fn(async ({ diagramType }: { diagramType: string }) => diagramType);
        useModelStore.setState({ createDiagram });
        try {
            await render();
            await click('Visual');
            expect(createDiagram).not.toHaveBeenCalled();
            await click('Create diagram');
            expect(createDiagram).toHaveBeenLastCalledWith(expect.objectContaining({
                diagramType: 'ftd', elementIds: ['root', 'fn'],
                properties: { autoPopulate: 'false', layoutHint: 'tree', styleHint: 'expanded:root' },
            }));
            await click('Function flows');
            expect(buttons('Visual')[0].getAttribute('aria-pressed')).toBe('true');
            expect(createDiagram).toHaveBeenCalledTimes(1);
            await click('Create diagram');
            expect(createDiagram).toHaveBeenLastCalledWith(expect.objectContaining({ diagramType: 'ffd', elementIds: ['flow', 'step'] }));
            await click('Table');
            await click('Run measurement');
            expect(container.querySelector('table')?.textContent).toContain('Compute signal');
        } finally {
            useModelStore.setState({ createDiagram: originalCreate });
        }
    });

    it('clears an existing allocation when starting a new component function', async () => {
        prepareFunctionalWorkbench(); await render(); await click('List'); await click('Compute signal');
        await click('Use existing component function');
        const implementation = container.querySelector('[aria-label="Current functional task"] select') as HTMLSelectElement;
        act(() => { implementation.value = 'implementation'; implementation.dispatchEvent(new Event('change', { bubbles: true })); }); await settle();
        expect((container.querySelectorAll('[aria-label="Current functional task"] select')[1] as HTMLSelectElement).disabled).toBe(true);
        await click('Cancel'); await click('+ Component function');
        const allocation = container.querySelector('[aria-label="Current functional task"] select') as HTMLSelectElement;
        expect(allocation.disabled).toBe(false); expect(allocation.value).toBe('');
    });

    it('ignores late save selection after switching functional tasks', async () => {
        prepareFunctionalWorkbench(); await render(); await click('List'); await click('+ Function');
        let finish!: (value: never) => void;
        vi.mocked(sendElementCreate).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
        const form = container.querySelector('[aria-label="Current functional task"] form')!;
        act(() => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); }); await settle();
        await click('Function flows'); await click('Table');
        await act(async () => { finish({ success: true, elementId: 'fn' } as never); }); await settle();
        expect(container.querySelector('[aria-label="Current functional task"]')!.textContent).not.toContain('Compute signal');
        expect(container.querySelector('[role="status"]')).toBeNull();
        expect(container.querySelector('[aria-label="Functional tasks"] [aria-pressed="true"]')?.textContent).toBe('Function flows');
    });

    it('waits for the saved realization to arrive before enabling another write', async () => {
        prepareFunctionalWorkbench(); await render(); await click('List'); await click('Compute signal'); await click('+ Component function');
        const allocation = container.querySelector('[aria-label="Current functional task"] select') as HTMLSelectElement;
        act(() => { allocation.value = 'controller'; allocation.dispatchEvent(new Event('change', { bubbles: true })); }); await settle();
        vi.mocked(sendElementCreate).mockResolvedValueOnce({ success: true, elementId: 'newImplementation' } as never);
        act(() => { container.querySelector('[aria-label="Current functional task"] form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); }); await settle();
        const waiting = buttons('+ Child function')[0].disabled;
        const previous = useModelStore.getState().model!;
        act(() => useModelStore.setState({ model: { ...previous, elements: { ...previous.elements, newImplementation: { ...previous.elements.implementation, id: 'newImplementation', name: 'Compute command' } }, relationships: [...previous.relationships,
            { id: 'new-realization', type: 'realizes', sourceId: 'newImplementation', targetId: 'fn' },
            { id: 'new-allocation', type: 'allocatedTo', sourceId: 'newImplementation', targetId: 'controller' },
        ] as never } })); await settle();
        expect(waiting).toBe(true);
        expect(buttons('+ Child function')[0].disabled).toBe(false);
        expect(container.querySelector('[role="status"]')!.textContent).toBe('Saved to the model.');
    });

    it('shows the existing breakdown beneath a parent performance reference without duplicating its original', async () => {
        const next = model();
        next.registries!.kinds.push({ name: 'MemoFunction' } as never, { name: 'SystemFunction', superType: 'MemoFunction' } as never);
        answer.layers[0].elementKinds = ['MemoFunction'];
        next.elements.fn.kind = 'SystemFunction';
        next.elements.root = element('root', 'SystemFunction', 'Host responsibility');
        next.elements.alias = element('alias', 'SystemFunction', 'Compute signal');
        next.elements.nested = element('nested', 'SystemFunction', 'Nested responsibility');
        for (const id of ['root', 'alias', 'nested']) next.workspaceMembership!.membership[id] = ['host'];
        next.relationships.push(...[
            { id: 'rRoot', type: 'functionalRoot', sourceId: 'host', targetId: 'root' },
            { id: 'rAlias', type: 'composes', sourceId: 'root', targetId: 'alias' },
            { id: 'rSubset', type: 'subsets', sourceId: 'alias', targetId: 'fn' },
            { id: 'rChild', type: 'composes', sourceId: 'fn', targetId: 'nested' },
        ] as never[]);
        useModelStore.setState({ model: next }); await render();
        const tree = container.querySelector('[aria-label="Functional breakdown"]')!;
        expect(tree.textContent).toContain('Nested responsibility');
        expect([...tree.querySelectorAll('button')].filter(button => button.textContent === 'Compute signal')).toHaveLength(1);
        expect(container.querySelector('[aria-label="Elements in this layer"]')!.textContent!.match(/Compute signal/g)).toHaveLength(1);
    });

    it('shows the functional overview with progress and next steps from the model', async () => {
        prepareFunctionalWorkbench(); await render(); await click('Overview');
        const overview = container.querySelector('[aria-label="Functional overview"]')!;
        expect(overview.textContent).toContain('Functions');
        expect(overview.textContent).toMatch(/Allocate \d+ function/);
        await click('Allocate functions');
        expect(container.querySelector('[aria-label="Allocation"]')).not.toBeNull();
    });

    it('allocates a function to a target from the matrix through the relationship write', async () => {
        prepareFunctionalWorkbench();
        const createRelationship = vi.fn(async () => ({ success: true }));
        useModelStore.setState({ createRelationship } as never);
        await render(); await click('Allocation'); await click('Matrix');
        await click('Allocate Compute signal to Host unit');
        expect(createRelationship).toHaveBeenCalledWith(expect.objectContaining({ type: 'allocatedTo', sourceId: 'fn', targetId: 'hostUnit', direction: 'outgoing' }));
    });

    it('gives a system with no tree an existing tree that no system has', async () => {
        prepareFunctionalWorkbench();
        const next = useModelStore.getState().model!;
        next.elements.loose = element('loose', 'SystemFunction', 'Dock the pump');
        next.elements.looseChild = { ...element('looseChild', 'SystemFunction', 'Charge'), parentAction: 'loose' };
        useModelStore.setState({ model: { ...next, relationships: next.relationships.filter(edge => edge.type !== 'functionalRoot') } });
        await render();
        const createRelationship = vi.fn(async () => ({ success: true }));
        useModelStore.setState({ createRelationship } as never);
        const trees = container.querySelector('[aria-label="Function trees"]')!;
        expect(trees.textContent).toContain('Dock the pump');
        const radio = [...trees.querySelectorAll('label')].find(label => label.textContent?.includes('Dock the pump'))!.querySelector('input')!;
        act(() => radio.click()); await settle();
        await click('Allocate this tree to Host');
        expect(createRelationship).toHaveBeenCalledWith(expect.objectContaining({ type: 'allocatedTo', sourceId: 'loose', targetId: 'hostUnit', direction: 'outgoing' }));
    });

    it('draws the function tree and shows a function beside it', async () => {
        prepareFunctionalWorkbench(); await render();
        expect(container.querySelector('[data-testid="functional-workbench"] h2')!.textContent).toBe('Function tree');
        await click('Compute signal');
        const panel = container.querySelector('[aria-label="About Compute signal"]')!;
        expect(panel.textContent).toContain('Run measurement');
        expect(panel.querySelector('[aria-label="Realized by"]')!.textContent).toContain('Calculate signal');
        await click('Traces');
        expect(container.querySelector('table')!.textContent).toContain('Compute signal');
    });

    it('opens a functional flow as its functions in order', async () => {
        prepareFunctionalWorkbench(); await render(); await click('Function flows');
        const card = [...container.querySelectorAll('.op-card')].find(item => item.textContent?.includes('Run measurement')) as HTMLButtonElement;
        act(() => card.click()); await settle();
        expect(container.querySelector('[aria-label="Functions in order"]')!.textContent).toContain('Compute signal');
        await click('Compute signal'); await click('Show in the tree');
        expect(container.querySelector('[aria-label="About Compute signal"]')).not.toBeNull();
    });

    it('shows a function in tabs and lists every link to it under Traceability', async () => {
        prepareFunctionalWorkbench(); await render(); await click('List'); await click('Compute signal');
        expect(container.querySelector('[aria-label="Function details"]')!.textContent).toContain('Realization (1)');
        // The tab in the function's details, not the menu's Traceability page of the same name.
        act(() => buttons('Traceability').find(button => button.closest('[aria-label="Function details"]'))!.click()); await settle();
        expect(container.querySelector(':not(button)[aria-label="Traceability"]')!.textContent).toContain('Calculate signal');
    });

    it('shows coverage of every function against what the method asks', async () => {
        prepareFunctionalWorkbench(); await render(); await click('Coverage');
        const coverage = container.querySelector('[aria-label="Coverage by function"]')!;
        expect(coverage.textContent).toContain('Compute signal');
        expect(coverage.textContent).toContain('Realized');
    });

    it('opens a layer named plainly in the address', async () => {
        prepareFunctionalWorkbench();
        container = document.createElement('div'); document.body.append(container); root = createRoot(container);
        act(() => root.render(<MemoryRouter initialEntries={['/method/work']}><GuidedLayer layer="work" /></MemoryRouter>)); await settle();
        expect(container.querySelector('[data-testid="functional-workbench"]')).not.toBeNull();
    });

    it('offers native allocated function creation on component right-click', async () => {
        const next = model();
        next.registries!.kinds.push({ name: 'LogicalComponent', label: 'Logical component' } as never);
        next.registries!.kinds.push({ name: 'MemoFunction' } as never, { name: 'Function', label: 'System function', superType: 'MemoFunction' } as never);
        next.elements.controller = { ...element('controller', 'LogicalComponent', 'Controller'), owner: 'host' };
        next.workspaceMembership!.membership.controller = ['host'];
        answer.layers[0].elementKinds = ['LogicalComponent'];
        answer.layers[0].tasks = [{ id: 'realize', kind: 'realization', label: 'Realization', primary: false, subjectKind: 'SystemFunction', implementationKind: 'ComponentFunction', allocationKinds: ['LogicalComponent'] }];
        next.relationships.push({ id: 'alloc', type: 'allocatedTo', sourceId: 'fn', targetId: 'controller' } as never);
        useModelStore.setState({ model: next });
        await render();
        expect(buttons('Controller')[0].parentElement!.textContent).toContain('Compute signal');
        act(() => buttons('Controller')[0].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 30, clientY: 30 })));
        await settle(); await click('Create component function…');
        expect(sendElementCreate).toHaveBeenCalledWith(expect.objectContaining({ id: '', construct: 'action', functionContext: { workspace: 'host', componentId: 'controller', componentKinds: ['LogicalComponent'] } }));
        expect(useModelStore.getState().activeView).toMatchObject({ type: 'pathway', layer: 'layerWork' });
    });

    it('groups scoped element types independently of step output and narrows the editor model', async () => {
        const next = model(); next.elements.component = element('component', 'ComponentFunction', 'Calculate sample');
        next.registries!.kinds.push({ name: 'ComponentFunction', label: 'Component function', superType: 'Function' } as never);
        next.workspaceMembership!.membership.component = ['host'];
        next.diagrams![0].elementIds = ['fn', 'foreign', 'component'];
        useModelStore.setState({ model: next });
        await render();
        const browser = container.querySelector('[aria-label="Elements in this layer"]')!;
        expect(browser.textContent).toContain('Component function (1)');
        expect(browser.textContent).toContain('Calculate sample');
        expect(browser.textContent).not.toContain('Elsewhere');
        expect(container.querySelector('[data-testid="editor"]')?.textContent).not.toContain('foreign');
        expect(useModelStore.getState().model!.diagrams![0].elementIds).toContain('foreign');
    });

    it('opens an existing scoped view in the editor and switches tabs without leaving the layer', async () => {
        await render();
        expect(container.querySelector('[data-testid="editor"]')?.textContent).toBe('first:first:host,fn,scenario');
        expect(container.textContent).not.toContain('Other system view');
        expect(container.textContent).not.toContain('being built');
        await click('Existing exchanges');
        expect(container.querySelector('[data-testid="editor"]')?.textContent).toBe('second:second:host,fn,scenario');
        expect(useModelStore.getState().activeView).toEqual({ type: 'pathway', layer: 'layerWork', diagramId: 'second' });
        expect(container.querySelector('[data-testid="location"]')?.textContent).toBe('/method/layerWork?view=second');
    });
    it('lists the layer\'s viewpoints with the explorer\'s own folder and rows, and opens a view from them', async () => {
        await render();
        act(() => (container.querySelector('[aria-label="Layer browser"] [role="tab"]:nth-child(2)') as HTMLButtonElement).click()); await settle();
        const list = container.querySelector('[aria-label="Viewpoints in this layer"] [role="tree"]')!;
        expect(list).not.toBeNull();
        expect(list.querySelector('.ex-row [aria-expanded="true"]')).not.toBeNull();
        const second = list.querySelector('[data-tree-id="second"]') as HTMLButtonElement;
        expect(second.getAttribute('aria-selected')).toBe('false');
        act(() => second.click()); await settle();
        expect(container.querySelector('[data-testid="editor"]')?.textContent).toBe('second:second:host,fn,scenario');
        expect((list.querySelector('[data-tree-id="second"]') as HTMLElement).getAttribute('aria-selected')).toBe('true');
    });

    it('shows objectives and exit criteria, and advances or skips without marking steps done', async () => {
        await render(); expect(container.textContent).toContain('Objective one'); expect(container.textContent).toContain('Criteria one');
        await click('Next step ›'); expect(useModelStore.getState().lastStep).toBe('two');
        await click('Skip for now'); expect(useModelStore.getState().lastStep).toBe('three');
        expect(buttons('Next step ›')[0].disabled).toBe(true);
        expect(answer.steps[0].state).toBe('open');
    });
    it('switches layers from the sidebar and offers import and existing input elements on an empty row', async () => {
        // The person has opened the method's groups during this visit.
        useModelStore.setState({ groupFolds: { 'guided-pathways': true, architecture: true, assurance: true } });
        await render();
        // The layer's guidance stands beside the page, so the menu is put away to its strip: ☰ opens it over the page.
        expect(container.querySelector('[data-testid="app-sidebar"]')).toBeNull();
        act(() => (container.querySelector('[data-testid="app-sidebar-rail"] [aria-label="Show the menu"]') as HTMLButtonElement).click());
        await click('Safety and risk');
        expect(useModelStore.getState().activeView).toEqual({ type: 'pathway', layer: 'layerRisk' });
        expect(container.textContent).toContain('Start here'); expect(container.textContent).toContain('Measure a sample');
        await click('Import…'); expect(useModelStore.getState().activeView.type).toBe('import');
    });
    it('creates a native view with method-derived palette types and retains the guided route', async () => {
        const create = vi.fn(async (_options: unknown) => { const current = useModelStore.getState().model!; useModelStore.setState({ model: { ...current, viewpoints: [...current.viewpoints!, { id: 'catalog', name: 'vpWork', label: 'Work', visibleKinds: [], visibleRelationships: [], visibleLayers: [] }], diagrams: [...current.diagrams!, { id: 'created', name: 'New view', viewpointId: 'catalog', diagramType: 'bdd', elementIds: ['host'], auto: false }] } }); return 'created'; });
        const previous = useModelStore.getState().createDiagram; useModelStore.setState({ createDiagram: create });
        try { await render(); await click('New work architecture view');
            expect(create).toHaveBeenCalledWith(expect.objectContaining({ viewpointId: 'catalog::vpWork', elementIds: ['host'], elementKinds: ['Function', 'Chain'], properties: { autoPopulate: 'false' }, activate: false }));
            expect(create.mock.calls[0][0]).not.toHaveProperty('id');
            expect(useModelStore.getState().activeView).toEqual({ type: 'pathway', layer: 'layerWork', diagramId: 'created' });
            expect(container.querySelector('[data-testid="editor"]')?.textContent).toBe('created:created:host,fn,scenario');
        } finally { useModelStore.setState({ createDiagram: previous }); }
    });
    it('opens a view made on a layer\'s Edit page on that page', async () => {
        const previous = useModelStore.getState().createDiagram;
        useModelStore.setState({ createDiagram: async () => 'created', activeView: { type: 'pathway', layer: 'layerWork', page: 'edit' } });
        try { await render(); await click('New work architecture view');
            expect(useModelStore.getState().activeView).toEqual({ type: 'pathway', layer: 'layerWork', diagramId: 'created', page: 'edit' });
        } finally { useModelStore.setState({ createDiagram: previous }); }
    });
    it('shows a creation diagnostic without replacing the open editor', async () => {
        const previous = useModelStore.getState().createDiagram;
        useModelStore.setState({ createDiagram: async options => { options.onError?.('The compiler rejected the declaration.'); return undefined; } });
        try { await render(); await click('New work architecture view'); expect(container.textContent).toContain('The compiler rejected the declaration.'); expect(container.querySelector('[data-testid="editor"]')?.textContent).toBe('first:first:host,fn,scenario'); }
        finally { useModelStore.setState({ createDiagram: previous }); }
    });
    it('requires a chosen system for a new view and lets the working scope reset', async () => {
        await render(); await choose('Working on', ''); await click('New work architecture view');
        expect(container.textContent).toContain('Choose a system above before creating a view.');
        expect(useModelStore.getState().workspace).toBeNull();
    });
    it('shows ready elements by name and waiting work by step label, and opens the relationship dialog', async () => {
        answer.steps[0].links = [{ rule: 'Allocate', known: true, subjects: 1, violations: 1, state: 'ready', unlinked: ['fn'], waitingFor: [] }, { rule: 'Trace', known: true, subjects: 0, violations: 0, state: 'waiting', unlinked: [], waitingFor: ['two'] }];
        await render(); expect(container.textContent).toContain('Compute signal'); expect(container.textContent).toContain('Waiting for Work two.');
        await click('Add link…'); expect(container.querySelector('[data-testid="relationship-dialog"]')?.textContent).toBe('Compute signal');
    });
    it('offers free modelling, existing work and the editor when local guidance is hidden', async () => {
        await render(); await click('Hide guidance');
        expect(container.querySelector('[data-testid="guide-rail"]')).toBeNull();
        expect(container.textContent).toContain('Your work'); expect(container.textContent).toContain('Compute signal');
        // One "+" on each step card that makes it, and one in the layer's create bar, which offers every kind the layer lists.
        expect(buttons('+ System function')).toHaveLength(3);
        expect(container.querySelector('[aria-label="Create in this layer"]')?.textContent).toContain('+ System function');
        expect(container.querySelector('[data-testid="editor"]')).not.toBeNull();
    });
    it('minimizes guidance and viewpoints without changing the active editor', async () => {
        await render(); await click('Hide guidance'); await click('Hide layer browser');
        expect(container.querySelector('[data-testid="guide-rail"]')).toBeNull();
        expect(container.querySelector('[aria-label="Viewpoints in this layer"]')).toBeNull();
        expect(container.querySelector('[data-testid="editor"]')?.textContent).toBe('first:first:host,fn,scenario');
    });
});
