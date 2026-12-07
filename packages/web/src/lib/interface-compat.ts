// ─── Which parts an interface can join ────────────────────────────────────────
//
// An interface joins two PORTS, and the ontology types ports in families: `PhysicalPort`, `SoftwarePort`
// and `LogicalPort` are each a specialization of the root `MemoPort`, and its interface definitions type
// their ends with one family (`PhysicalInterface` ends are `PhysicalPort`). So a software part and a hardware
// part have no interface between them: their ports are in different families, and what joins them is an
// allocation. memo-tools reads the families from the registry's specialization chains (analysis/interface-parts.ts);
// this only judges a pair by them. It names no kind.
//
// A part that owns no port says nothing either way, so it is never ruled out; the page says it has no ports.

import { portFamiliesByOwner, portFamily, portFamilyByKind, typedPortFamilies, type InterfaceBetween, type MemoModelDTO } from '@memoarchitect/tools/browser';

/** For each part, the port families of the ports it owns, nested parts' ports included (memo-tools reads them). */
export const portFamiliesByPart = portFamiliesByOwner;

export type Compatibility =
    | { ok: true; note?: 'no-ports' }
    | { ok: false; reason: string };

/** Whether an interface can join two parts: they share a port family, or one of them has no ports to say. */
export function interfaceCompatibility(
    model: MemoModelDTO, a: string, b: string, families = portFamiliesByPart(model),
): Compatibility {
    // Only the families the ontology types interface ends by say anything; a project port kind under the root does not.
    const typed = typedPortFamilies(model);
    const judged = (id: string) => {
        const held = [...(families.get(id) ?? [])].filter(family => typed.has(family));
        return held.length > 0 ? new Set(held) : undefined;
    };
    const ofA = judged(a);
    const ofB = judged(b);
    if (!ofA || !ofB) return { ok: true, note: 'no-ports' };
    if ([...ofA].some(family => ofB.has(family))) return { ok: true };
    const name = (id: string) => model.elements[id]?.name ?? id;
    return {
        ok: false,
        reason: `${name(a)} has ${[...ofA].join(', ')} ports and ${name(b)} has ${[...ofB].join(', ')} ports. The ontology types an interface's ends with one port family, so these two are related by allocation, not by an interface.`,
    };
}

/** Interfaces found between two parts whose end ports are in different families: the model states one the ontology does not allow. */
export function crossFamilyInterfaces(model: MemoModelDTO, found: readonly InterfaceBetween[]): InterfaceBetween[] {
    const families = portFamilyByKind(model);
    const typed = typedPortFamilies(model);
    return found.filter(f => {
        const from = portFamily(model, f.from.portId, families);
        const to = portFamily(model, f.to.portId, families);
        return from !== undefined && to !== undefined && typed.has(from) && typed.has(to) && from !== to;
    });
}
