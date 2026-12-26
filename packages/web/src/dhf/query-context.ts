// ─── The app's model, as a memo-query block reads it ─────────────────────────
//
// The row selector (query-rows.ts in the engine) asks for elements by kind and links by type and end. This
// answers it from the model the app holds. The indexes are built once per model.
// ─────────────────────────────────────────────────────────────────────────────

import { indexKinds, kindConformsTo, kindsRead, type MemoElement, type MemoModelDTO, type MemoRelationship, type RowContext } from '@engine/browser';

const contexts = new WeakMap<MemoModelDTO, RowContext>();

function group<T>(rows: readonly T[], key: (row: T) => string): Map<string, T[]> {
    const groups = new Map<string, T[]>();
    for (const row of rows) {
        const list = groups.get(key(row));
        if (list) list.push(row);
        else groups.set(key(row), [row]);
    }
    return groups;
}

export function documentRows(model: MemoModelDTO): RowContext {
    const known = contexts.get(model);
    if (known) return known;
    const elements: MemoElement[] = Object.values(model.elements);
    const relationships: MemoRelationship[] = model.relationships ?? [];
    const byKind = group(elements, e => e.kind);
    const byType = group(relationships, r => r.type);
    const out = group(relationships, r => r.sourceId);
    const into = group(relationships, r => r.targetId);
    const kinds = model.registries?.kinds ? indexKinds(model.registries.kinds) : undefined;
    const context: RowContext = {
        allElements: () => elements,
        elementsByKinds: names => names.flatMap(name => byKind.get(name) ?? []),
        element: id => model.elements[id],
        elementName: id => model.elements[id]?.name || id,
        allRelationships: () => relationships,
        relationshipsByType: type => byType.get(type) ?? [],
        outgoing: id => out.get(id) ?? [],
        incoming: id => into.get(id) ?? [],
        related: (id, type, direction) => ((direction === 'outgoing' ? out : into).get(id) ?? []).filter(r => r.type === type),
        ...(kinds ? { kindConforms: (kind: string, base: string) => kindConformsTo(kind, base, kinds),
            kindsRead: (kind: string, subtypes?: boolean) => kindsRead(kind, model.registries!.kinds, subtypes) } : {}),
    };
    contexts.set(model, context);
    return context;
}
