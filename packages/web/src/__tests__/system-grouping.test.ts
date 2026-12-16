import { describe, expect, it } from 'vitest';
import { isSystemKind } from '../lib/system-grouping';

const parents = new Map([
    ['System', 'LogicalComponent'],
    ['SystemOfSystems', 'LogicalComponent'],
    ['InfusionSystem', 'System'],
    ['UseCase', 'MemoUseCase'],
    ['Subsystem', 'LogicalComponent'],
]);

describe('isSystemKind', () => {
    it('accepts the ontology roots', () => {
        expect(isSystemKind('System', parents)).toBe(true);
        expect(isSystemKind('SystemOfSystems', parents)).toBe(true);
    });

    it('accepts a project kind that specializes System', () => {
        expect(isSystemKind('InfusionSystem', parents)).toBe(true);
    });

    it('rejects a sibling structural kind', () => {
        expect(isSystemKind('Subsystem', parents)).toBe(false);
    });
});
