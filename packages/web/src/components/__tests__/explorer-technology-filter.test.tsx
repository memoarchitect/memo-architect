// @vitest-environment jsdom
import { act } from 'react-dom/test-utils';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useModelStore } from '../../store/model-store';
import { modelExtensions } from '../../store/model-extensions';
import { ExplorerTechnologyFilter } from '../ExplorerTechnologyFilter';

const ros = { name: 'ros', label: 'ROS 2' };
const kinds = [
    { name: 'RosNode', label: 'ROS node', layer: 'implementation', construct: 'part def', extension: ros },
    // A project's own subtype: the registry gives it its supertype's extension.
    { name: 'PumpEdgePublisher', label: 'Boundary publisher', layer: 'logical', construct: 'port def', extension: ros },
    { name: 'CloudService', label: 'Cloud service', layer: 'realization', construct: 'part def', extension: { name: 'cloud', label: 'Cloud' } },
    { name: 'SoftwareComponent', label: 'Software component', layer: 'implementation', construct: 'part def' },
];
const element = (id: string, kind: string) => ({ id, kind, name: id, construct: 'part', package: 'p', file: 'p.sysml', layer: 'implementation', attributes: {} });
const model = () => ({
    elements: { a: element('a', 'RosNode'), b: element('b', 'PumpEdgePublisher'), c: element('c', 'PumpEdgePublisher'), d: element('d', 'SoftwareComponent') },
    relationships: [], registries: { kinds, relationships: [] },
}) as never;

let container: HTMLElement;
beforeEach(() => { useModelStore.setState({ model: model(), workspace: null, explorerKinds: [] } as never); });
afterEach(() => { container?.remove(); act(() => useModelStore.setState({ model: null })); });

describe('the technology filter', () => {
    it('counts an extension\'s kinds and the project\'s subtypes of them, and leaves out an extension with nothing in the model', () => {
        expect(modelExtensions(model())).toEqual([{ name: 'ros', label: 'ROS 2', kinds: ['RosNode', 'PumpEdgePublisher'], count: 3 }]);
    });

    it('narrows the explorer to a technology\'s kinds and back', () => {
        container = document.createElement('div'); document.body.append(container);
        const root = createRoot(container);
        act(() => root.render(<ExplorerTechnologyFilter />));
        const box = () => container.querySelector('input[type="checkbox"]') as HTMLInputElement;
        expect(container.textContent).toContain('ROS 2');
        expect(container.textContent).not.toContain('Cloud');
        act(() => box().click());
        expect(useModelStore.getState().explorerKinds).toEqual(['RosNode', 'PumpEdgePublisher']);
        expect(box().checked).toBe(true);
        act(() => box().click());
        expect(useModelStore.getState().explorerKinds).toEqual([]);
        act(() => root.unmount());
    });
});
