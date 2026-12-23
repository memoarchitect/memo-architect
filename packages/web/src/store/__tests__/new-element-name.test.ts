import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MemoElement, MemoModelDTO } from '@engine/browser';

const sendElementCreate = vi.fn(() => Promise.resolve({ success: true }));

vi.mock('../ws-client', () => ({
    sendElementCreate: (...args: unknown[]) => sendElementCreate(...(args as [])),
    sendElementUpdate: vi.fn(),
    requestRelationshipCreate: vi.fn(),
    requestRelationshipDelete: vi.fn(),
    sendDiagramUpdate: vi.fn(),
    sendDiagramCreate: vi.fn(),
    sendDiagramDelete: vi.fn(),
}));

const { useModelStore, newElementName } = await import('../model-store');

const file = 'model/catalog/arm.sysml';
const existing: MemoElement = {
    id: 'Arm::controller', shortName: 'controller', name: 'Controller', kind: 'LogicalComponent', construct: 'part',
    layer: 'logical', file, package: 'Arm', attributes: {},
};
const model = { elements: { [existing.id]: existing }, relationships: [] } as unknown as MemoModelDTO;

beforeEach(() => {
    sendElementCreate.mockClear();
    useModelStore.setState({ model });
});

describe('a new element is named from its label, as every writer names one', () => {
    it('declares the Explorer\'s new element in lowerCamelCase from its label, never from its kind and a random suffix', () => {
        useModelStore.getState().addElement('LogicalComponent', 'RTOS', 'Arm');
        const sent = (sendElementCreate.mock.calls[0] as unknown[])[0] as MemoElement;
        expect(sent).toMatchObject({ id: 'Arm::rtos', shortName: 'rtos', name: 'RTOS' });
    });

    it('names an element a caller created without an id the same way, unique in its package', () => {
        const id = useModelStore.getState().createModelElement({
            name: 'Controller', kind: 'LogicalComponent', construct: 'part', layer: 'logical', file, package: 'Arm', doc: '', attributes: {},
        });
        expect(id).toBe('Arm::controller2');
        expect((sendElementCreate.mock.calls[0] as unknown[])[0]).toMatchObject({ id: 'Arm::controller2', shortName: 'controller2' });
    });

    it('takes the package from the file when the caller names none, and PascalCase for a definition', () => {
        expect(newElementName(model, { name: 'Servo drive port', kind: 'LogicalPort', isDefinition: true, file }))
            .toEqual({ id: 'Arm::ServoDrivePort', shortName: 'ServoDrivePort' });
    });

    it('leaves the selection where it is when the caller asks, as Make precise does for the ports it writes', () => {
        const port = { name: 'Link out', kind: 'LogicalPort', construct: 'port' as const, layer: 'logical', file, package: 'Arm::controller', doc: '', attributes: {} };
        useModelStore.setState({ selectedElementId: existing.id });
        useModelStore.getState().createModelElement(port, { select: false });
        expect(useModelStore.getState().selectedElementId).toBe(existing.id);
        const id = useModelStore.getState().createModelElement(port);
        expect(useModelStore.getState().selectedElementId).toBe(id);
    });
});
