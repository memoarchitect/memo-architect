import { describe, expect, it } from 'vitest';
import { parseColumn, resolveColumns } from '@engine/browser';
import { columnCell, columnLabel } from '../query-columns';

const table = {
    prefixes: { milli: 0.001 },
    units: { second: { factor: 1, powers: { s: 1 } }, s: { factor: 1, powers: { s: 1 } }, kilogram: { factor: 1000, powers: { g: 1 } } },
    symbols: { prefixes: {}, units: {} },
};

describe('preview columns', () => {
    it('reads a field and an optional unit', () => {
        expect(resolveColumns({ columns: 'name, wcetMs in milli*second' } as never).map(parseColumn)).toEqual([{ field: 'name' }, { field: 'wcetMs', unit: 'milli*second' }]);
        expect(columnLabel({ field: 'wcetMs', unit: 'milli*second' })).toBe('wcetMs (milli*second)');
    });

    it('shows each quantity in the named unit, with the shipped table', () => {
        const unit = { field: 'wcetMs', unit: 'milli*second' };
        expect(columnCell('1 [s]', unit, table)).toBe('1000');
        expect(columnCell('2.5 [milli*second]', unit, table)).toBe('2.5');
        expect(columnCell(undefined, unit, table)).toBe('—');
        expect(columnCell('fast', unit, table)).toMatch(/not a quantity/);
        expect(columnCell('2 [kilogram]', unit, table)).toMatch(/not a quantity in milli\*second/);
        expect(columnCell('Loop', { field: 'name' }, table)).toBe('Loop');
        expect(columnCell('ThreatCategoryKind::informationDisclosure', { field: 'cat' }, table)).toBe('information disclosure');
    });
});
