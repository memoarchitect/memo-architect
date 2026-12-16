// ─── A view that selects its elements by relation ────────────────────────────
//
// A view names its elements one by one (`expose`), or by type (`includeElementKinds`). Neither says "the
// functions allocated to a library", and a package to expose has to be added by hand for every new file.
// `ViewSelectionQuery::selectionExpression` says it: a `memo-query`, the language a matrix axis and a document
// use, so an element the model gains is in the view without an edit of the view.
//
//     part :>> selectionQuery {
//         attribute :>> selectionExpression = "kind: Library\ntraverse: incoming allocatedTo";
//     }
//
// Several queries are separated by a line `---`, and the view shows what any of them selects, beside what it
// exposes. An expression that is not a query (free text in an older model) is left alone.
// ─────────────────────────────────────────────────────────────────────────────

import type { DiagramDTO, MemoModel } from '@memoarchitect/tools';
import type { QueryContext } from '../dhf/query-engine.js';
import { runAxisQuery } from '../server/axis-query.js';

/** The queries an expression holds, or none when it is not written as queries. */
export function selectionQueries(expression: string | undefined): string[] {
    const parts = (expression ?? '').split(/^\s*---\s*$/m).map(part => part.trim()).filter(Boolean);
    return parts.every(part => /^kind\s*:/m.test(part)) ? parts : [];
}

/** Adds what each view's expression selects to the view's elements, and returns what could not be read. */
export function applySelectionExpressions(diagrams: DiagramDTO[], model: MemoModel, context: QueryContext): string[] {
    const problems: string[] = [];
    for (const diagram of diagrams) {
        const view = diagram.elementId ? model.elements.get(diagram.elementId) : undefined;
        const queries = selectionQueries(view?.attributes['selectionQuery.selectionExpression']);
        if (queries.length === 0) continue;
        const ids = new Set(diagram.elementIds ?? []);
        for (const query of queries) {
            const result = runAxisQuery(query, context, { ids: Infinity, preview: 0 });
            if (result.error) problems.push(`${diagram.name}: ${result.error}`);
            for (const id of result.ids ?? []) ids.add(id);
        }
        diagram.elementIds = [...ids];
    }
    return problems;
}
