import { describe, expect, it } from 'vitest';
import type { MemoElement, MemoModelDTO } from '@engine/browser';
import { threatsByCategory } from '../threat-categories';

const threat = (id: string, threatCategory?: string) => ({ id, name: id, kind: 'Threat', attributes: threatCategory ? { threatCategory } : {} }) as unknown as MemoElement;
const model = {
    elements: {}, relationships: [], registries: { kinds: [{ name: 'Threat' }, { name: 'CybersecurityAsset' }] },
    enumerations: [{ name: 'ThreatCategoryKind', literals: ['spoofing', 'tampering', 'elevationOfPrivilege'] }],
} as unknown as MemoModelDTO;

describe('threatsByCategory', () => {
    it('lists a threat under each of its categories, in the order the ontology gives them', () => {
        const items = [threat('a', 'ThreatCategoryKind::elevationOfPrivilege, ThreatCategoryKind::tampering'), threat('b', 'ThreatCategoryKind::tampering'), threat('c'),
            { id: 'x', kind: 'CybersecurityAsset' } as MemoElement];
        const { categories, uncategorized } = threatsByCategory(model, items);
        expect(categories.map(category => [category.label, category.threats.map(t => t.id)])).toEqual([
            ['Spoofing', []], ['Tampering', ['a', 'b']], ['Elevation of privilege', ['a']],
        ]);
        const edited = threatsByCategory(model, [threat('d', '(ThreatCategoryKind::spoofing, ThreatCategoryKind::tampering)')]);
        expect(edited.categories.map(category => category.threats.length)).toEqual([1, 1, 0]);
        expect(uncategorized.map(t => t.id)).toEqual(['c']);
    });
});
