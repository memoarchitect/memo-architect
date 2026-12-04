import { describe, expect, it } from 'vitest';
import type { MemoElement, MemoModelDTO } from '@memoarchitect/tools/browser';
import { changesWhatUsagesInherit, definitionUseSummary, definitionUsers } from '../definition-change';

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
            // An interface def whose two ends are typed by the port def: one user, with its ends.
            MotorLink: el('MotorLink', { name: 'Motor link', construct: 'interface', isDefinition: true }),
            'MotorLink::from': el('MotorLink::from', { name: 'from', construct: 'port', owner: 'MotorLink', portSpec: { type: 'MotorDrive', isConjugated: false } }),
            'MotorLink::to': el('MotorLink::to', { name: 'to', construct: 'port', owner: 'MotorLink', portSpec: { type: 'MotorDrive', isConjugated: true } }),
        },
        relationships: [{ id: 'i', type: 'interface', sourceId: 'a', targetId: 'b', sourceEnd: 'p', targetEnd: 'q', kind: 'MotorDrive', file: 'a.sysml' }],
        registries: { relationships: [], kinds: [{ name: 'K', label: 'K', attributes: [{ name: 'portKind', type: 'String', multiplicity: { lower: 0, upper: 1 } }] }] },
    } as unknown as MemoModelDTO);

    it('lists each user, a port with the part it is on, and an interface def once with its ends, each a link', () => {
        expect(definitionUsers(model(), 'MotorDrive').map(user => [user.label, user.note, user.href])).toEqual([
            ['a › a::p', 'port', '/catalog/_/a::p'],
            ['b › b::q', 'port', '/catalog/_/b::q'],
            ['Motor link', 'ends from, to', '/catalog/_/MotorLink'],
            ['a → b', 'interface', '/catalog/_/a'],
        ]);
        expect(definitionUseSummary(model(), 'MotorDrive')).toBe('Motor drive is used by these 4, in 2 files.');
    });

    it('asks only for an attribute the kind declares: metadata and doc are not inherited', () => {
        expect(changesWhatUsagesInherit(model(), 'MotorDrive', ['portKind'])).toBe(true);
        expect(changesWhatUsagesInherit(model(), 'MotorDrive', ['label'])).toBe(false);
        expect(changesWhatUsagesInherit(model(), 'MotorDrive', ['shortDescription'])).toBe(false);
        expect(changesWhatUsagesInherit(model(), 'a', ['portKind'])).toBe(false);
    });

    it('says nothing for a definition nothing uses, or for a usage', () => {
        expect(definitionUseSummary(model(), 'Unused')).toBeUndefined();
        expect(definitionUseSummary(model(), 'a')).toBeUndefined();
    });
});
