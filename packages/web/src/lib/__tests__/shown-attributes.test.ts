import { describe, expect, it } from 'vitest';
import { shownAttributes } from '../shown-attributes';

describe('the attributes a page lists', () => {
    it('writes a conjugated port\'s type with its ~, as the declaration does', () => {
        const port = { attributes: { usageType: 'LogicalPort', note: 'x' }, portSpec: { type: 'LogicalPort', isConjugated: true } };
        expect(shownAttributes(port as never)).toEqual([['usageType', '~LogicalPort'], ['note', 'x']]);
    });

    it('leaves any other element\'s type as it is', () => {
        const port = { attributes: { usageType: 'LogicalPort' }, portSpec: { type: 'LogicalPort', isConjugated: false } };
        expect(shownAttributes(port as never)).toEqual([['usageType', 'LogicalPort']]);
        expect(shownAttributes({ attributes: { usageType: 'Pump' } } as never)).toEqual([['usageType', 'Pump']]);
    });
});
