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
import { exploreDirectChildren, exploreNodeInfo, type ExploreCardItem, type ExploreChildrenSection, type ExploreNodeInfo } from './hierarchy-explore';
import { isGroup, namedByGroup } from './workspace-scope';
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
    // A part can also name a part another one owns (`ref part board = unit.board;`): it is listed in both.
    for (const { owner, attributes } of Object.values(model.elements)) {
        const part = owner && attributes?.refersTo ? model.elements[String(attributes.refersTo)] : undefined;
        if (part?.construct === 'part' && member(part)) (held.get(owner!) ?? held.set(owner!, []).get(owner!)!).push(part);
    }
    const byName = (parts: MemoElement[]) => [...new Map(parts.map(part => [part.id, part])).values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const own = new Set(declarationsOf(model, id));
    const realizing = branch === 'logical' ? [] : relationshipsOfType(model, 'realizedBy').filter(link => own.has(link.sourceId))
        .flatMap(link => { const part = model.elements[link.targetId]; return part?.construct === 'part' && member(part) ? [part] : []; });
    // A group owns nothing: it stands for the systems it names, which are listed in it and not beside it.
    const refs = (at: string) => Object.values(model.elements).filter(part => part.owner === at && part.construct === 'part');
    if (branch === 'logical' && isGroup(model, id)) {
        const definition = drillTarget(model, id) ?? id;
        return { parts: byName(refs(definition).map(part => model.elements[drillTarget(model, part.id) ?? part.id])), children: part => byName([part, drillTarget(model, part)].flatMap(at => (at && held.get(at)) || [])) };
    }
    const direct = [...[...own].flatMap(at => held.get(at) ?? []), ...realizing];
    const inGroup = new Map((branch === 'logical' ? [...own].flatMap(refs).filter(part => isGroup(model, part.id)) : [])
        .map(group => [group, namedByGroup(model, group.id, direct.map(part => part.id))] as const));
    const grouped = new Set([...inGroup.values()].flat());
    const namedIn = new Map([...inGroup].map(([group, named]) => [group.id, named.map(at => model.elements[at])]));
    return {
        parts: byName([...direct.filter(part => !grouped.has(part.id)), ...inGroup.keys()]),
        children: part => { if (namedIn.has(part)) return byName(namedIn.get(part)!); const definition = drillTarget(model, part); return byName([...held.get(part) ?? [], ...(definition && definition !== part ? held.get(definition) ?? [] : [])]); },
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

/** The branch an element is itself part of; none for what is not built of parts of one family. */
export function ownBranch(info: Pick<ExploreNodeInfo, 'bucket' | 'tier'>): BreakdownBranch | undefined {
    if (info.bucket === 'hardware') return 'hardware';
    if (info.bucket === 'software-module' || info.bucket === 'software-runtime') return 'software';
    return info.bucket === 'logical' || info.tier === 'sos' || info.tier === 'system' || info.tier === 'subsystem' ? 'logical' : undefined;
}

/**
 * The branches a page's Breakdown draws: the element's own, or, for a logical element with no parts of its own that
 * hardware or software realizes, what realizes it.
 */
export function pageBranches(model: MemoModelDTO, info: Pick<ExploreNodeInfo, 'id' | 'bucket' | 'tier'>): BreakdownBranch[] {
    const own = ownBranch(info);
    const filled = (branches: readonly BreakdownBranch[]) => branches.filter(branch => readBreakdown(model, info.id, branch).parts.length > 0);
    if (!own) return filled(['logical', 'hardware', 'software']);
    if (own !== 'logical' || filled(['logical']).length > 0) return [own];
    const realizing = filled(['hardware', 'software']);
    return realizing.length > 0 ? realizing : [own];
}

const familyOf = (model: MemoModelDTO, item: ExploreCardItem, logical: boolean): string => {
    if (item.bucket === 'sos' || item.bucket === 'system' || isGroup(model, item.id)) return 'Systems';
    if (logical) return item.tier === 'subsystem' ? 'Subsystems' : 'Components';
    if (item.bucket === 'hardware') return 'Hardware';
    if (item.bucket === 'software-module' || item.bucket === 'software-runtime') return 'Software';
    return item.tier === 'subsystem' ? 'Subsystems' : 'Components';
};

/** What a page lists as the direct children of its element, the same parts its Breakdown starts with, named by what they are. */
export function pageChildren(model: MemoModelDTO, info: ExploreNodeInfo): ExploreChildrenSection {
    if (info.bucket === 'functional') return exploreDirectChildren(model, info.id);
    const known = info.level === 'sos' || isGroup(model, info.id) ? [] : exploreDirectChildren(model, info.id).items.filter(item => !model.elements[item.id]?.attributes?.refersTo);
    const branches = pageBranches(model, info);
    const items = branches.reduce((cards, branch) => breakdownCards(model, readBreakdown(model, info.id, branch), cards), known);
    const families = [...new Set(items.map(item => familyOf(model, item, branches.includes('logical'))))].sort((a, b) => FAMILIES.indexOf(a) - FAMILIES.indexOf(b));
    const none = info.level === 'sos' ? 'Systems' : info.level === 'system' ? 'Subsystems' : 'Components';
    const heading = families.length === 0 ? none : families.length > 2 ? 'Parts' : families.map((name, index) => index === 0 ? name : name.toLowerCase()).join(' and ');
    return { heading, items };
}
const FAMILIES = ['Systems', 'Subsystems', 'Components', 'Hardware', 'Software'];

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
