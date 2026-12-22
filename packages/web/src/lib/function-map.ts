// What the Functional pages show about a function: the part of the tree it is in, what traces to it, and the use
// cases a flow supports. Each index is built once, so a page can ask about every function of a large model.

import {
    endAllowedByRules, exchangeItemDefinitions, indexKinds, isAuthorableRelationship, kindConformsTo, legalRelationshipTypes, operationalConforms,
    type LegalRelationshipOption, type MemoModelDTO, type MemoRelationship, type RelationshipEndScopes,
} from '@engine/browser';
import type { UseCaseSummary } from './operational-steps';
import { stepsOf } from './scenario-steps';

type Element = MemoModelDTO['elements'][string];

// ─── The tree, in areas ──────────────────────────────────────────────────────

/** More functions than this are drawn one main function at a time. */
const DRAWN_WHOLE = 40;

export interface FunctionMap {
    children: (id: string) => Element[];
    /** The main functions: the parts of the top one, or the top one while it has none. */
    areas: Element[];
    /** The top function, when the tree is small enough to draw in one piece instead of an area at a time. */
    whole?: Element;
    /** The function it is a part of. */
    parentOf: (id: string) => string | undefined;
    /** The area a function is in; the top function above several areas is in none. */
    areaOf: (id: string) => string | undefined;
    /** Every function from an area or the whole tree's top down, itself first, in tree order. */
    within: (topId: string) => { element: Element; depth: number }[];
    /** From the area down to the function's parent. */
    trail: (id: string) => string;
}

export function functionMap(functions: readonly Element[], parents: ReadonlyMap<string, string | undefined>, topsAreAreas = false): FunctionMap {
    const byId = new Map(functions.map(fn => [fn.id, fn]));
    const below = new Map<string, Element[]>(); const tops: Element[] = [];
    for (const fn of functions) {
        const parent = parents.get(fn.id);
        if (parent && byId.has(parent)) below.set(parent, [...below.get(parent) ?? [], fn]); else tops.push(fn);
    }
    const children = (id: string) => below.get(id) ?? [];
    const main = tops.length === 1 && !topsAreAreas ? children(tops[0].id) : tops;
    const areas = main.length ? main : tops;
    const whole = tops.length === 1 && !topsAreAreas && main.length && functions.length <= DRAWN_WHOLE ? tops[0] : undefined;
    const walks = new Map<string, { element: Element; depth: number }[]>(); const areaIds = new Map<string, string>();
    for (const area of areas) {
        const rows: { element: Element; depth: number }[] = [];
        const walk = (element: Element, depth: number) => {
            if (areaIds.has(element.id)) return;
            areaIds.set(element.id, area.id); rows.push({ element, depth });
            for (const child of children(element.id)) walk(child, depth + 1);
        };
        walk(area, 0); walks.set(area.id, rows);
    }
    if (whole) walks.set(whole.id, [{ element: whole, depth: 0 }, ...areas.flatMap(area => walks.get(area.id)!.map(row => ({ ...row, depth: row.depth + 1 })))]);
    const trail = (id: string) => {
        const names: string[] = []; const seen = new Set([id]);
        for (let at = parents.get(id); at && byId.has(at) && !seen.has(at) && areaIds.has(at); at = parents.get(at)) { seen.add(at); names.unshift(byId.get(at)!.name); }
        return names.join(' › ');
    };
    const parentOf = (id: string) => { const parent = parents.get(id); return parent && byId.has(parent) ? parent : undefined; };
    return { children, areas, whole, parentOf, areaOf: id => areaIds.get(id), within: id => walks.get(id) ?? [], trail };
}

// ─── Traces ──────────────────────────────────────────────────────────────────

export const TRACE_GROUPS = ['requirement', 'risk', 'test'] as const;
export type TraceGroup = typeof TRACE_GROUPS[number];
const GROUP_KINDS: Record<TraceGroup, readonly string[]> = {
    requirement: ['MemoRequirementElement'], risk: ['RiskItem', 'RiskControlMeasure'], test: ['MemoVerificationCase'],
};

/**
 * What a link must say to count in a group. Another legal link between the same two, such as a derivation or a
 * usability test, says something else, so it is neither counted nor written here.
 */
const GROUP_RELATIONS: Record<TraceGroup, readonly string[]> = {
    requirement: ['satisfiedBy'], risk: ['mitigates', 'controlImplementedBy'], test: ['verifiedBy'],
};

export interface Trace {
    element: Element;
    /** The link to the function itself, which can be removed here. */
    link?: MemoRelationship;
    /** The requirement of the function this reaches it through. */
    via?: Element;
}

export interface FunctionTraces {
    requirement: Trace[]; risk: Trace[]; test: Trace[];
    /** The function's requirements that no test verifies. */
    untested: Element[];
    /** Traces of what the function is allocated to. They say nothing about the function, so they are kept apart. */
    placed: Record<TraceGroup, { element: Element; on: Element }[]>;
}

/** What traces to each function: directly, through its requirements, and to what it is allocated to. */
export function functionTraces(model: MemoModelDTO, allocations: ReadonlyMap<string, readonly string[]>): (id: string) => FunctionTraces {
    const registry = indexKinds(model.registries?.kinds ?? []);
    const groupByKind = new Map<string, TraceGroup | undefined>();
    const groupOf = (element: Element) => {
        if (!groupByKind.has(element.kind)) groupByKind.set(element.kind, TRACE_GROUPS.find(group => GROUP_KINDS[group].some(kind => kindConformsTo(element.kind, kind, registry))));
        return groupByKind.get(element.kind);
    };
    const at = new Map<string, { group: TraceGroup; element: Element; link: MemoRelationship }[]>();
    const file = (id: string, other: string, link: MemoRelationship) => {
        const element = model.elements[other]; const group = element && groupOf(element);
        if (!group || !GROUP_RELATIONS[group].includes(link.type)) return;
        const list = at.get(id) ?? []; list.push({ group, element, link }); at.set(id, list);
    };
    for (const link of model.relationships) { file(link.sourceId, link.targetId, link); file(link.targetId, link.sourceId, link); }
    const cache = new Map<string, FunctionTraces>();
    return id => {
        const known = cache.get(id); if (known) return known;
        const found: FunctionTraces = { requirement: [], risk: [], test: [], untested: [], placed: { requirement: [], risk: [], test: [] } };
        const add = (group: TraceGroup, trace: Trace) => { if (!found[group].some(item => item.element.id === trace.element.id)) found[group].push(trace); };
        for (const { group, element, link } of at.get(id) ?? []) add(group, { element, link });
        for (const { element: requirement } of [...found.requirement]) {
            const linked = at.get(requirement.id) ?? [];
            for (const { group, element } of linked) if (group !== 'requirement') add(group, { element, via: requirement });
            if (!linked.some(item => item.group === 'test')) found.untested.push(requirement);
        }
        for (const target of allocations.get(id) ?? []) for (const { group, element } of at.get(target) ?? [])
            if (!found[group].some(item => item.element.id === element.id) && !found.placed[group].some(item => item.element.id === element.id)) found.placed[group].push({ element, on: model.elements[target] });
        cache.set(id, found);
        return found;
    };
}

/** What can be traced to a function in a group, each with the link the ontology and the rules allow. */
export function traceCandidates(model: MemoModelDTO, fn: Element, group: TraceGroup, scopes: RelationshipEndScopes | undefined): { element: Element; option: LegalRelationshipOption }[] {
    const registries = model.registries; if (!registries) return [];
    const registry = indexKinds(registries.kinds);
    const byKind = new Map<string, LegalRelationshipOption | undefined>();
    const optionFor = (element: Element) => {
        if (!byKind.has(element.kind)) byKind.set(element.kind, GROUP_KINDS[group].some(kind => kindConformsTo(element.kind, kind, registry))
            ? legalRelationshipTypes(fn, element, registries).find(({ definition, direction }) => GROUP_RELATIONS[group].includes(definition.name) && isAuthorableRelationship(definition)
                && endAllowedByRules(scopes, definition.name, direction === 'outgoing' ? 'source' : 'target', fn.kind)
                && endAllowedByRules(scopes, definition.name, direction === 'outgoing' ? 'target' : 'source', element.kind)) : undefined);
        // Legality is the kind's; the ends are this element's.
        const option = byKind.get(element.kind);
        return option && { ...option, ...(option.direction === 'outgoing' ? { sourceId: fn.id, targetId: element.id } : { sourceId: element.id, targetId: fn.id }) };
    };
    // A verification case names one subject, so one that checks something else is not offered.
    const taken = new Set(group === 'test' ? model.relationships.flatMap(link => link.type === 'verifiedBy' && model.elements[link.sourceId]?.construct !== 'requirement' ? [link.targetId] : []) : []);
    return Object.values(model.elements).flatMap(element => {
        const option = element.isDefinition || taken.has(element.id) ? undefined : optionFor(element);
        return option ? [{ element, option }] : [];
    }).sort((a, b) => a.element.name.localeCompare(b.element.name));
}

// ─── Flows ───────────────────────────────────────────────────────────────────

/** The use cases each flow supports: a flow realizes a path, one of its steps, or the use case itself. */
export function flowUseCases(model: MemoModelDTO, summaries: readonly UseCaseSummary[]): Map<string, Element[]> {
    const caseOf = new Map<string, Element[]>();
    const place = (id: string, useCase: Element) => caseOf.set(id, [...caseOf.get(id) ?? [], useCase]);
    for (const { useCase, scenarios } of summaries) {
        place(useCase.id, useCase);
        for (const scenario of scenarios) {
            place(scenario.id, useCase);
            for (const { step } of stepsOf(model, scenario.id).steps) place(step.id, useCase);
        }
    }
    const found = new Map<string, Element[]>();
    for (const edge of model.relationships) {
        if (edge.type !== 'realizes' || !operationalConforms(model, edge.sourceId, 'FunctionalFlow')) continue;
        for (const useCase of caseOf.get(edge.targetId) ?? []) if (!found.get(edge.sourceId)?.includes(useCase)) found.set(edge.sourceId, [...found.get(edge.sourceId) ?? [], useCase]);
    }
    return found;
}

/** What can pass between two functions: the item definitions the project itself declares. */
export function passableItems(model: MemoModelDTO): Element[] {
    const own = Object.values(model.elements).filter(element => element.isDefinition && element.construct === 'item'
        && element.provenance?.declaration.writable && operationalConforms(model, element.id, 'InterfaceItem'));
    return [...new Map([...exchangeItemDefinitions(model), ...own].map(item => [item.id, item])).values()].sort((a, b) => a.name.localeCompare(b.name));
}
