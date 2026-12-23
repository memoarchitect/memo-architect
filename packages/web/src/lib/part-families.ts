// ─── The software and the hardware of the model ──────────────────────────────
//
// What the Software and Hardware pages show: the top parts of one family with what they are made of, as designed
// (the method's Implementation layer) and as put into service (its Realization layer, which places by allocation).
// A family starts from its own top parts, not from a system: a part the model does not yet link to a system is
// listed all the same, and one that realizes a system says which.
// ─────────────────────────────────────────────────────────────────────────────

import { relationshipsOfType, type MemoElement, type MemoModelDTO } from '@engine/browser';
import { layerMember } from './layer-read-view';
import { typeLabel } from './ontology-labels';
import { SOUP_KIND } from './soup-view';

export type PartFamily = 'logical' | 'software' | 'hardware';

/** `kinds`: the family's design. `realized`: what carries it in service. `system`: a part that is a tree whatever it holds. `elsewhere`: what has a page of its own. */
const FAMILIES: Record<PartFamily, { kinds: string[]; realized: string[]; system: [string]; elsewhere: string[] }> = {
    logical: { kinds: ['LogicalElement', 'LogicalComponent', 'Subsystem', 'System', 'SystemOfSystems', 'ComponentContainer'], realized: [], system: ['System'], elsewhere: ['SoftwareElement', 'PhysicalElement'] },
    software: { kinds: ['SoftwareElement'], realized: ['SoftwareDeploymentUnit', 'RuntimeEnvironment'], system: ['SoftwareSystem'], elsewhere: [SOUP_KIND, 'UIElement'] },
    hardware: { kinds: ['PhysicalElement'], realized: ['ProcessingNode', 'MemoryDevice'], system: ['HardwareSystem'], elsewhere: [] },
};

export interface FamilyPart {
    element: MemoElement;
    /** What the page calls it: a system of the family by the ontology's kind, also when the project types it by a definition of its own. */
    kind: string;
    /** What the model says of it besides its kind: the systems it realizes, or what it is placed on. */
    notes: string[];
    children: () => FamilyPart[];
}

export interface FamilyParts {
    /** The top parts that are made of others, and the software systems. */
    trees: FamilyPart[];
    /** The top parts that hold nothing. */
    others: FamilyPart[];
    /** What carries the family in service. */
    realization: FamilyPart[];
}

/** `placedBy`: the relationships the method's Realization layer is read by; none until the method is read. */
export function familyParts(model: MemoModelDTO, family: PartFamily, placedBy: readonly string[] = []): FamilyParts {
    const { kinds, realized, system, elsewhere } = FAMILIES[family];
    const designed = layerMember(model, kinds), carries = layerMember(model, realized);
    const isSystem = layerMember(model, system), hasOwnPage = layerMember(model, elsewhere);
    const definitionOf = model.workspaceMembership?.definitionOf ?? {};
    const used = new Set(Object.values(definitionOf));

    const held = new Map<string, MemoElement[]>(), holders = new Map<string, MemoElement[]>();
    const add = (index: Map<string, MemoElement[]>, id: string, element: MemoElement) => { (index.get(id) ?? index.set(id, []).get(id)!).push(element); };
    for (const { sourceId, targetId } of relationshipsOfType(model, 'composes')) {
        const holder = model.elements[sourceId], part = model.elements[targetId];
        if (part?.construct !== 'part' || !holder || !(designed(part) || carries(part))) continue;
        add(held, sourceId, part);
        add(holders, targetId, holder);
    }
    const placed = new Map<string, MemoElement[]>(), placedOn = new Map<string, string[]>();
    for (const type of placedBy) for (const { sourceId, targetId } of relationshipsOfType(model, type)) {
        const source = model.elements[sourceId], target = model.elements[targetId];
        if (!source || !target) continue;
        add(placed, targetId, source);
        placedOn.set(sourceId, [...placedOn.get(sourceId) ?? [], `${typeLabel(model, type)} ${target.name}`]);
    }
    const realizes = new Map<string, Set<string>>();
    for (const { sourceId, targetId } of relationshipsOfType(model, 'realizedBy')) {
        const source = model.elements[sourceId];
        if (source) (realizes.get(targetId) ?? realizes.set(targetId, new Set()).get(targetId)!).add(`Realizes ${source.name}`);
    }

    const partsOf = (id: string) => [...new Map([...held.get(id) ?? [], ...held.get(definitionOf[id]) ?? [], ...placed.get(id) ?? []].map(part => [part.id, part])).values()];
    const read = (element: MemoElement, above: ReadonlySet<string>): FamilyPart => ({
        element,
        kind: isSystem(element) ? system[0] : element.kind,
        notes: [...realizes.get(element.id) ?? [], ...placedOn.get(element.id) ?? []],
        children: () => partsOf(element.id).filter(part => !above.has(part.id)).map(part => read(part, new Set([...above, part.id]))).sort(byName),
    });
    const all = Object.values(model.elements).filter(element => element.construct === 'part' && (designed(element) || carries(element))
        // A definition is read through its usages; one that nothing uses stands for itself.
        && !(used.has(element.id) && element.isDefinition));
    const tops = all.filter(element => !holders.get(element.id)?.some(holder => designed(holder) || carries(holder)));
    const list = (elements: MemoElement[]) => elements.map(element => read(element, new Set([element.id]))).sort(byName);

    const design = list(tops.filter(element => !carries(element) && !hasOwnPage(element)));
    const isTree = (part: FamilyPart) => isSystem(part.element) || part.children().length > 0;
    return { trees: design.filter(isTree), others: design.filter(part => !isTree(part)), realization: list(tops.filter(carries)) };
}

const byName = (a: FamilyPart, b: FamilyPart) => a.element.name.localeCompare(b.element.name, undefined, { numeric: true });
