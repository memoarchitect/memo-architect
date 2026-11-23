import { describe, expect, it } from 'vitest';
import type { MemoElement, MemoModelDTO } from '@memoarchitect/tools/browser';
import { definitionUseSummary } from '../definition-change';

const el = (id: string, fields: Partial<MemoElement> = {}): MemoElement =>
    ({ id, name: id, kind: 'K', layer: 'logical', construct: 'part', doc: '', attributes: {}, file: 'a.sysml', ...fields } as MemoElement);

describe('what a definition change reaches', () => {
    const model = (): MemoModelDTO => ({
        errors: [],
        elements: {
            MotorDrive: el('MotorDrive', { name: 'Motor drive', shortName: 'MotorDrive', construct: 'port', isDefinition: true }),
            a: el('a'), b: el('b', { file: 'b.sysml' }),
            'a::p': el('a::p', { construct: 'port', owner: 'a', portSpec: { type: 'MotorDrive', isConjugated: false } }),
            'b::q': el('b::q', { construct: 'port', owner: 'b', file: 'b.sysml', portSpec: { type: 'MotorDrive', isConjugated: true } }),
            Unused: el('Unused', { isDefinition: true }),
        },
        relationships: [{ id: 'i', type: 'interface', sourceId: 'a', targetId: 'b', sourceEnd: 'p', targetEnd: 'q', kind: 'MotorDrive', file: 'a.sysml' }],
    } as unknown as MemoModelDTO);

    it('names what uses it and in how many files', () => {
        expect(definitionUseSummary(model(), 'MotorDrive')).toBe('Motor drive is used by 2 ports and 1 interface, in 2 files.');
    });

    it('says nothing for a definition nothing uses, or for a usage', () => {
        expect(definitionUseSummary(model(), 'Unused')).toBeUndefined();
        expect(definitionUseSummary(model(), 'a')).toBeUndefined();
    });
});
