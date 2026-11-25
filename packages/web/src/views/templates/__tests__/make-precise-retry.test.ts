import { describe, expect, it } from 'vitest';
import type { MemoModelDTO } from '@memoarchitect/tools/browser';
import { reusablePort } from '../make-precise';

const servo = { kind: { name: 'p::ServoDrivePort' }, conjugated: false } as never;
const servoIn = { kind: { name: 'p::ServoDrivePort' }, conjugated: true } as never;

function left(relationships: unknown[] = []): MemoModelDTO {
    const port = (id: string, isConjugated: boolean, direction?: string) =>
        ({ id, name: id, kind: 'LogicalPort', construct: 'port', owner: id.split('::').slice(0, -1).join('::'), attributes: {}, portSpec: { type: 'ServoDrivePort', isConjugated, direction } });
    const elements = [port('p::A::wristLinkOut', false, 'out'), port('p::B::wristLinkIn', true)];
    return {
        elements: Object.fromEntries(elements.map(element => [element.id, element])),
        relationships: [{ id: 'c', type: 'composes', sourceId: 'p::A', targetId: 'p::A::wristLinkOut' }, ...relationships],
        registries: { kinds: [], relationships: [{ name: 'composes' }] },
    } as unknown as MemoModelDTO;
}

describe('a retried Make precise', () => {
    it('takes up the unconnected ports a refused attempt left', () => {
        expect(reusablePort(left(), 'p::A', 'Wrist link out', 'out', servo)).toBe('p::A::wristLinkOut');
        expect(reusablePort(left(), 'p::B', 'Wrist link in', 'in', servoIn)).toBe('p::B::wristLinkIn');
    });

    it('declares a new port when the one there is connected, or of another type or side', () => {
        const connected = left([{ id: 'i', type: 'logicalInterface', sourceId: 'p::A::wristLinkOut', targetId: 'p::B::wristLinkIn' }]);
        expect(reusablePort(connected, 'p::A', 'Wrist link out', 'out', servo)).toBeUndefined();
        expect(reusablePort(left(), 'p::A', 'Wrist link out', 'out', { kind: { name: 'LogicalPort' }, conjugated: false } as never)).toBeUndefined();
        expect(reusablePort(left(), 'p::B', 'Wrist link in', 'in', servo)).toBeUndefined();
        expect(reusablePort(left(), 'p::A', 'Other out', 'out', servo)).toBeUndefined();
    });
});
