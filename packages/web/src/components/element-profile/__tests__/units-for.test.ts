import { expect, it } from 'vitest';
import { unitsFor } from '../AttributeField';

const table = { units: {}, prefixes: { milli: 1e-3, micro: 1e-6, kilo: 1e3, mega: 1e6, giga: 1e9 }, symbols: { units: {} } };
const of = (unit: string) => unitsFor({ quantity: { unit, powers: {} } } as never, table as never);

it('offers a memory size in larger multiples and a duration in smaller ones', () => {
    expect(of('B')).toEqual(['B', 'kilo*B', 'mega*B', 'giga*B']);
    expect(of('s')).toEqual(['s', 'milli*s', 'micro*s', 'kilo*s']);
});
