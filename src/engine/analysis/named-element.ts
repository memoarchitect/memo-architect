// ─── The element an authored name refers to ──────────────────────────────────
//
// A reference attribute (`ref :>> topic = cameraTopic`, `ref :>> holder = (controller.store, logger)`) reaches the
// app as the text the source holds. This reads that text back to elements. Nothing here names an ontology kind.
// ─────────────────────────────────────────────────────────────────────────────

import type { MemoElement, MemoModelDTO } from '@memoarchitect/tools';
import { portReader } from './interfaces-between.js';

const names = new WeakMap<MemoModelDTO, Map<string, MemoElement[]>>();
/** Declared name → the elements declaring it, built once per model. */
function byDeclaredName(model: MemoModelDTO) {
    let index = names.get(model);
    if (!index) {
        index = new Map();
        for (const el of Object.values(model.elements)) {
            const name = el.shortName ?? el.id.split('::').pop()!;
            const list = index.get(name);
            if (list) list.push(el); else index.set(name, [el]);
        }
        names.set(model, index);
    }
    return index;
}

const commonPrefix = (a: string, b: string) => {
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    return i;
};

/**
 * The element an authored name refers to, seen from `from`: the one with that qualified id, else the one whose
 * declared name it is. Of several declared with that name, the one declared nearest `from` (the longest shared
 * qualified prefix), which is how SysML resolves a name against the enclosing namespaces.
 */
export function resolveName(model: MemoModelDTO, name: string | undefined, from: string, accept: (el: MemoElement) => boolean): MemoElement | undefined {
    if (!name) return undefined;
    const exact = model.elements[name];
    if (exact && accept(exact)) return exact;
    const last = name.split('::').pop()!;
    const suffix = `::${name}`;
    let best: MemoElement | undefined;
    let bestScore = -1;
    let tied = false;
    for (const el of byDeclaredName(model).get(last) ?? []) {
        if (name !== last && !el.id.endsWith(suffix)) continue;
        if (!accept(el)) continue;
        const score = commonPrefix(el.id, from);
        if (score > bestScore) { best = el; bestScore = score; tied = false; }
        else if (score === bestScore) tied = true;
    }
    // Two declarations equally near: the name does not say which, so it resolves to neither.
    return tied ? undefined : best;
}

/**
 * The elements a reference attribute names, one entry per name written: a name, or a chain of features from it
 * (`controller.servicePort`). `element` is undefined for a name the model does not hold, or that fits two alike.
 * An element does not refer to itself, and a chain starts at an element that has the features it goes through.
 */
export function resolveReferences(model: MemoModelDTO, value: string | undefined, from: string): { name: string; element?: MemoElement }[] {
    const read = portReader(model);
    return (value ?? '').split(',').map(name => name.trim()).filter(Boolean).map(name => {
        const [first, ...rest] = name.split('.');
        const end = (el: MemoElement) => rest.length ? read(el.id, rest.join('.')) : el.id;
        const start = resolveName(model, first, from, el => el.id !== from && end(el) !== undefined);
        const id = start && end(start);
        return { name, element: id ? model.elements[id] : undefined };
    });
}
