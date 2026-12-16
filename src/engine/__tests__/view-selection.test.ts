import { describe, expect, it } from 'vitest';
import type { DiagramDTO, MemoModel } from '@memoarchitect/tools';
import type { QueryContext } from '../dhf/query-engine.js';
import { applySelectionExpressions, selectionQueries } from '../model/view-selection.js';

const elements = [['a', 'Requirement'], ['b', 'Requirement'], ['h', 'Hazard']].map(([name, kind]) => ({ id: `pkg::${name}`, name, kind, package: 'pkg' }));
const ctx = {
    allElements: () => elements,
    elementsByKind: (kind: string) => elements.filter(e => e.kind === kind),
    elementsByKinds: (kinds: string[]) => elements.filter(e => kinds.includes(e.kind)),
} as unknown as QueryContext;
const apply = (expression: string | undefined, elementIds?: string[]) => {
    const model = { elements: new Map([['pkg::view', { attributes: expression ? { 'selectionQuery.selectionExpression': expression } : {} }]]) } as unknown as MemoModel;
    const view = { id: 'V', name: 'View', elementId: 'pkg::view', elementIds } as unknown as DiagramDTO;
    return { problems: applySelectionExpressions([view], model, ctx), ids: view.elementIds };
};

describe('the selection expression of a view', () => {
    it('adds what its queries select to what the view exposes, once each', () => {
        expect(apply('kind: Requirement', ['pkg::a']).ids).toEqual(['pkg::a', 'pkg::b']);
        expect(apply('kind: Hazard\n---\nkind: Requirement').ids).toEqual(['pkg::h', 'pkg::a', 'pkg::b']);
    });

    it('leaves a view without one, and one written as free text, as they are', () => {
        expect(apply(undefined, ['pkg::a'])).toEqual({ problems: [], ids: ['pkg::a'] });
        expect(apply("product == 'X' and concern contains therapy")).toEqual({ problems: [], ids: undefined });
        expect(selectionQueries('')).toEqual([]);
    });

    it('names the view whose query cannot run', () => {
        expect(apply('kind: Requirement\nbogus: 1').problems.join()).toMatch(/^View: .*bogus/);
    });
});
