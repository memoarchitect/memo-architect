// ─── What a page's Breakdown holds, and what can be added to it ──────────────
//
// One branch of an element's page (Logical, Hardware, Software) as a tree of parts. A system is read wherever the
// model says what it is made of: in its definition and in each usage of it. Hardware and software are never inside a
// system, they realize it (`RealizedBy`), so their top parts come from that link. Adding uses the same writers as the
// architecture layers: a part goes in the body of what holds it, and a top part of hardware or software is declared
// beside the system and linked to it.
// ─────────────────────────────────────────────────────────────────────────────

import { relationshipsOfType, type KindDefinitionDTO, type MemoElement, type MemoModelDTO } from '@engine/browser';
import type { DecompositionNode, TreeGrowth } from '../components/ui/DecompositionTree';
import { declareInPart } from '../views/templates/declare-in-part';
import { rootKinds, startTree, SYSTEM_TOP } from '../views/templates/start-tree';
import { exploreNodeInfo, type ExploreCardItem } from './hierarchy-explore';
import { addableKinds, layerMember, placementTarget } from './layer-read-view';
import { typeLabel } from './ontology-labels';
import { drillTarget } from './system-navigator';

export type BreakdownBranch = 'logical' | 'hardware' | 'software';

/** The ontology's kind each branch is made of: the Logical layer's, and the two families Implementation nests apart. */
export const BRANCH_KIND: Record<BreakdownBranch, string> = { logical: 'LogicalComponent', hardware: 'PhysicalElement', software: 'SoftwareElement' };

export interface Breakdown {
    /** The parts directly under the page's element. */
    parts: MemoElement[];
    children: (id: string) => MemoElement[];
}

/** The declarations that say what an element is made of: a usage with its definition, a definition with its usages. */
function declarationsOf(model: MemoModelDTO, id: string): string[] {
    const definition = drillTarget(model, id);
    if (definition !== id) return definition ? [id, definition] : [id];
    return [id, ...Object.entries(model.workspaceMembership?.definitionOf ?? {}).filter(([, of]) => of === id).map(([usage]) => usage)];
}

export function readBreakdown(model: MemoModelDTO, id: string, branch: BreakdownBranch): Breakdown {
    const member = layerMember(model, [BRANCH_KIND[branch]]);
    const held = new Map<string, MemoElement[]>();
    for (const { sourceId, targetId } of relationshipsOfType(model, 'composes')) {
        const part = model.elements[targetId];
        if (part?.construct === 'part' && member(part)) (held.get(sourceId) ?? held.set(sourceId, []).get(sourceId)!).push(part);
    }
    const byName = (parts: MemoElement[]) => [...new Map(parts.map(part => [part.id, part])).values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const own = new Set(declarationsOf(model, id));
    const realizing = branch === 'logical' ? [] : relationshipsOfType(model, 'realizedBy').filter(link => own.has(link.sourceId))
        .flatMap(link => { const part = model.elements[link.targetId]; return part?.construct === 'part' && member(part) ? [part] : []; });
    return {
        parts: byName([...[...own].flatMap(at => held.get(at) ?? []), ...realizing]),
        children: part => { const definition = drillTarget(model, part); return byName([...held.get(part) ?? [], ...(definition && definition !== part ? held.get(definition) ?? [] : [])]); },
    };
}

/** The tree the Breakdown draws. A definition that holds a use of itself is drawn once. */
export function breakdownNodes(breakdown: Breakdown): DecompositionNode[] {
    const node = (part: MemoElement, above: ReadonlySet<string>): DecompositionNode => {
        const path = new Set([...above, part.id]);
        return { id: part.id, label: part.name, children: breakdown.children(part.id).filter(child => !path.has(child.id)).map(child => node(child, path)) };
    };
    return breakdown.parts.map(part => node(part, new Set()));
}

/** The direct parts as the page's tiles and table list them; `known` are those the page has read already. */
export function breakdownCards(model: MemoModelDTO, breakdown: Breakdown, known: readonly ExploreCardItem[]): ExploreCardItem[] {
    const listed = new Set(known.flatMap(card => [card.id, card.targetId]));
    return [...known, ...breakdown.parts.filter(part => !listed.has(part.id) && !listed.has(drillTarget(model, part.id) ?? part.id)).flatMap(part => {
        const info = exploreNodeInfo(model, part.id);
        const childCount = breakdown.children(part.id).length;
        return info ? [{ id: part.id, targetId: info.definitionId ?? part.id, name: info.name, shortId: info.shortId, kind: part.kind, kindLabel: typeLabel(model, part.kind),
            tier: info.tier, bucket: info.bucket, doc: part.doc?.trim() ? info.summary : undefined, childCount, hasChildren: childCount > 0 }] : [];
    })];
}

const writable = (model: MemoModelDTO, id: string) => !!model.elements[id] && model.elements[id].provenance?.declaration.writable !== false;

/** What can be added under the page's element and under each part. Nothing here checks that the model can be written: the page does. */
export function breakdownGrowth(model: MemoModelDTO, id: string, branch: BreakdownBranch, breakdown: Breakdown): TreeGrowth {
    const kind = BRANCH_KIND[branch];
    const element = model.elements[id];
    // Hardware and software realize a logical element; inside their own family they are parts like any other.
    const realizes = branch !== 'logical' && layerMember(model, [BRANCH_KIND.logical])(element);
    // Beside the parts already there, whichever declaration of the element holds them.
    const holder = declarationsOf(model, id).find(at => breakdown.parts.some(part => part.owner === at)) ?? placementTarget(model, element);
    const cache = new Map<string, KindDefinitionDTO[]>();
    const kindsAt = (at: string | undefined): KindDefinitionDTO[] => {
        const key = at ?? '';
        if (!cache.has(key)) {
            const target = at ? placementTarget(model, model.elements[at]) : holder;
            // A kind several parts already have is the likeliest next one; a kind only one has is that part's own type.
            const beside = (at ? breakdown.children(at) : breakdown.parts).map(part => part.kind);
            const shared = new Set(beside.filter((name, index) => beside.indexOf(name) !== index));
            const kinds = !at && realizes ? rootKinds(model, id, kind) : writable(model, target) ? addableKinds(model, model.elements[target], [kind]) : [];
            // Then the branch's own kind (a logical part is a Logical component), then the ontology's order, general before particular. A system's top is no part of another part, unless the model has it there.
            const place = new Map((model.registries?.kinds ?? []).map((item, index) => [item.name, index]));
            const tops = new Set(at ? Object.values(SYSTEM_TOP).filter(name => !beside.includes(name)) : []);
            cache.set(key, kinds.filter(item => !tops.has(item.name)).sort((a, b) => Number(shared.has(b.name)) - Number(shared.has(a.name)) || Number(b.name === kind) - Number(a.name === kind) || place.get(a.name)! - place.get(b.name)!));
        }
        return cache.get(key)!;
    };
    return {
        one: 'part',
        kindsFor: kindsAt,
        add: async (name, at, chosen) => {
            const definition = kindsAt(at).find(candidate => candidate.name === chosen) ?? kindsAt(at)[0];
            if (!definition) throw new Error('Nothing can be added here.');
            const result = !at && realizes ? await startTree(id, name, definition)
                : await declareInPart(at ? placementTarget(model, model.elements[at]) : holder, 'part', name, definition);
            if ('error' in result) throw new Error(result.error);
            return result.id;
        },
    };
}
