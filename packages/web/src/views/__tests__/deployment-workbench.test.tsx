// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { MemoModelDTO } from '@engine/browser';

vi.mock('../../store/ws-client', () => ({ sendElementCreate: vi.fn() }));

import { DeploymentWorkbench } from '../DeploymentWorkbench';

const part = (id: string, kind: string) => ({ id, displayId: id, name: id, kind, construct: 'part', file: 'model/p.sysml', package: 'p', layer: 'realization', attributes: {} });
const elements = [part('mcu', 'ProcessingNode'), part('board', 'HardwareAssembly'), part('image', 'SoftwareDeploymentUnit')];

function page(relationships: { type: string; sourceId: string; targetId: string }[], artifactId = 'mcu') {
    const model = {
        elements: Object.fromEntries(elements.map(element => [element.id, element])),
        relationships: relationships.map(edge => ({ id: JSON.stringify(edge), file: 'model/p.sysml', ...edge })),
        registries: {
            kinds: [{ name: 'MemoPart', isAbstract: true }, { name: 'PhysicalElement', superType: 'MemoPart' },
                { name: 'HardwareAssembly', superType: 'PhysicalElement' }, { name: 'ProcessingNode', superType: 'PhysicalElement' },
                { name: 'SoftwareDeploymentUnit', superType: 'MemoPart' }]
                .map(kind => ({ label: kind.name, layer: 'realization', construct: 'part def', ...kind })),
            relationships: [{ name: 'containsPart', sysmlName: 'ContainsPart', label: 'Contains part', layer: 'core',
                sourceEnd: { name: 'container', type: 'MemoPart' }, targetEnd: { name: 'contained', type: 'MemoPart' } }],
        },
    } as unknown as MemoModelDTO;
    const html = renderToStaticMarkup(<DeploymentWorkbench model={model} workspace={null} artifactId={artifactId} canWrite
        realizationKinds={['SoftwareDeploymentUnit', 'ProcessingNode']} onSelect={() => {}} discipline="all" />);
    return new DOMParser().parseFromString(html, 'text/html').querySelector('[aria-label="Contained by"]');
}

describe('what contains a processing node', () => {
    it('offers the boards to link while nothing contains the node', () => {
        const section = page([]);
        expect([...section!.querySelectorAll('option')].map(option => option.textContent)).toContain('board');
        expect(section!.textContent).toContain('Link board or assembly');
    });

    it('names the board a ContainsPart link names', () => {
        const section = page([{ type: 'containsPart', sourceId: 'board', targetId: 'mcu' }]);
        expect(section!.textContent).toContain('Linked');
        expect(section!.textContent).toContain('board');
    });

    it('names the board the node is nested in and offers no second container', () => {
        const section = page([{ type: 'composes', sourceId: 'board', targetId: 'mcu' }]);
        expect(section!.textContent).toBe('Contained byboard');
        expect(section!.querySelector('form')).toBeNull();
    });

    it('is not asked of a deployment unit', () => {
        expect(page([], 'image')).toBeNull();
    });
});
