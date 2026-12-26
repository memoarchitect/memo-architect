// ─── Parametric structure ────────────────────────────────────────────────────
//
// What a parametric diagram draws that the model does not list as elements: a
// constraint inside the element it belongs to, a pin for each of its
// parameters, and a box for each value bound to one. The model carries all of
// it on the constraint (`constraintDefinition`), so this only lays it out as
// boxes, ports and `bind` lines for the interconnection template.
// ─────────────────────────────────────────────────────────────────────────────

import type { MemoElement, MemoModelDTO, MemoRelationship } from '@engine/browser';

/** The model and the shown elements, with the pins, values and bindings of every shown constraint added. */
export function withConstraintBindings(model: MemoModelDTO, shown: readonly MemoElement[]): { model: MemoModelDTO; shown: MemoElement[] } {
    const added = new Map<string, MemoElement>();
    const relationships: MemoRelationship[] = [];
    const drawn = new Map(shown.map(el => [el.id, el]));
    const relate = (type: string, sourceId: string, targetId: string, file: string) => relationships.push({
        id: `${type}:${sourceId}>${targetId}`, type, sourceId, targetId, sourceEnd: '', targetEnd: '', file,
    } as MemoRelationship);

    for (const constraint of shown) {
        if (constraint.construct !== 'constraint' || constraint.isDefinition) continue;
        const { constraintDefinition: typed, owner, file, layer } = constraint;
        const inOwner = owner !== undefined && drawn.has(owner);
        if (inOwner) relate('composes', owner, constraint.id, file);
        const expression = constraint.attributes.expression ?? (typed && model.elements[typed.id]?.attributes.expression);
        if (expression) drawn.set(constraint.id, { ...constraint, name: `${constraint.name} { ${expression} }` });
        for (const [parameter, input] of Object.entries(typed?.inputs ?? {})) {
            const pin = `${constraint.id}::${parameter}`;
            added.set(pin, { id: pin, shortName: parameter, name: parameter, kind: 'Parameter', construct: 'port', layer, file, attributes: {}, owner: constraint.id });
            // Two parameters bound to one value share its box.
            const value = `${owner ?? constraint.id}::${input}`;
            if (!added.has(value) && !drawn.has(value)) {
                const amount = owner ? model.elements[owner]?.attributes[input] : undefined;
                added.set(value, { id: value, shortName: input, name: amount ? `${input} = ${amount}` : input, kind: 'Value', construct: 'attribute', layer, file, attributes: {}, owner });
                if (inOwner) relate('composes', owner, value, file);
            }
            relate('bind', value, pin, file);
        }
    }
    const elements = [...drawn.values(), ...added.values()];
    return {
        model: { ...model, elements: { ...model.elements, ...Object.fromEntries(elements.map(el => [el.id, el])) }, relationships: [...model.relationships, ...relationships] },
        shown: elements,
    };
}
