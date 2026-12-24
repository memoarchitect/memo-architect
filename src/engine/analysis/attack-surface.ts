// ─── The attack surface, read from the architecture ──────────────────────────
//
// Where could someone or something outside a system reach into it? The architecture already says: its ports, what
// they are joined to, and who takes part in its context. This reads that, for a system or for a
// `SecurityAssessmentScope`, and writes nothing: a computed entry point is a finding to look at. An
// `AttackSurface` element is what the team has confirmed, and it says which entry point it is with `exposedElement`.
// An `AttackSurfaceExclusion` is what the team dismissed, with its reason; a confirmation outweighs it.
//
// The boundary:
//   - inside is what the model's workspace membership gives the system: its logical parts, its hardware and its
//     software. For an assembly or a part, it is the part and what is nested in it. A scope takes the elements it
//     names in `outsideElement` out again.
//   - an element no system holds is on neither side. A link to one is reported apart, never counted as a crossing.
//
// The entry points, one per port:
//   - `connected`: something joins the port to a part outside.
//   - `open`: nothing in the model is joined to the port, and it is on an outermost part (or an assessed unit). It
//     may be a service connector or a cable end, or a link still to be modeled.
//   - `participant`: a person or system takes part in the context, and no interface with it is modeled.
//
// No port type is left out: whether a power inlet matters is the team's call. A flow between functions is not an
// entry point: it says what is exchanged, not where it can be reached.
// ─────────────────────────────────────────────────────────────────────────────

import type { MemoElement, MemoModelDTO } from '@memoarchitect/tools';
import { contextRelationTypes, indexKinds, kindConformsTo, relationshipsOfType } from '@memoarchitect/tools/browser';
import { interfaceParts, portFamily } from './interface-parts.js';
import { interfacesAcross, nearestPart, portReader, type InterfaceBetween } from './interfaces-between.js';
import { resolveReferences } from './named-element.js';

export type EntryPointGroup = 'connected' | 'open' | 'participant';

export interface EntryPoint {
    group: EntryPointGroup;
    /** The port, or the participant when no port is modeled for it. */
    id: string;
    /** The part inside the boundary the port is on; the system itself for a participant. */
    partId: string;
    /** The assessed unit the part is in, when the scope names units. */
    unitId?: string;
    layer: string;
    /** The port type, and the family it belongs to. Absent for a participant. */
    portType?: string;
    portFamily?: string;
    /** The parts outside it is joined to, and what crosses. */
    outside: string[];
    carries: string[];
    interfaces: InterfaceBetween[];
    /** The `AttackSurface` elements that say they are this entry point. */
    confirmedBy: string[];
    /** The `AttackSurfaceExclusion` elements that dismiss it. */
    dismissedBy: string[];
}

export interface AttackSurfaceResult {
    /** The systems or parts the boundary is drawn around. */
    systems: string[];
    entryPoints: EntryPoint[];
    /** Links from inside to an element no system holds: which side it is on is not in the model. */
    unknownSide: InterfaceBetween[];
    /** References of the scope or of an attack surface the model has no element for. */
    unresolved: { elementId: string; attribute: string; name: string }[];
}

type Side = 'inside' | 'outside' | 'unknown';

/** What an assessment of a system, a part or a `SecurityAssessmentScope` is about: its units, and the side of each element. */
export function assessmentBoundary(model: MemoModelDTO, subjectId: string) {
    const { elements } = model;
    const registry = indexKinds(model.registries?.kinds ?? []);
    const conforms = (element: MemoElement, kind: string) => kindConformsTo(element.kind, kind, registry);
    const unresolved: AttackSurfaceResult['unresolved'] = [];
    const references = (element: MemoElement, attribute: string): string[] =>
        resolveReferences(model, element.attributes?.[attribute], element.id).flatMap(({ name, element: found }) => {
            if (!found) unresolved.push({ elementId: element.id, attribute, name });
            return found ? [found.id] : [];
        });

    const subject = elements[subjectId];
    const scope = subject && conforms(subject, 'SecurityAssessmentScope') ? subject : undefined;
    const systems = scope ? references(scope, 'assessedSystem') : subject ? [subjectId] : [];
    const units = new Set(scope ? references(scope, 'assessedUnit') : []);
    const excluded = new Set(scope ? references(scope, 'outsideElement') : []);

    // ── Which side an element is on ──────────────────────────────────────────
    const definitionOf = model.workspaceMembership?.definitionOf ?? {};
    const membership = model.workspaceMembership?.membership ?? {};
    const workspaceRoots = new Set((model.workspaceMembership?.workspaces ?? []).map(workspace => workspace.root));
    const definitions = new Set(systems.map(id => definitionOf[id] ?? id));
    const isSubject = (id: string) => systems.includes(id) || definitions.has(definitionOf[id] ?? id);
    const roots = [...definitions].filter(id => workspaceRoots.has(id));
    const parts = interfaceParts(model).parts;
    // A port can be composed by its part instead of written in it.
    const composedBy = new Map(relationshipsOfType(model, 'composes').map(link => [link.targetId, link.sourceId]));
    const containerOf = (id: string) => (elements[id]?.owner && elements[elements[id].owner!] ? elements[id].owner : parts[id]?.parent ?? composedBy.get(id));
    const containers = (id: string): string[] => {
        const chain: string[] = [];
        for (let at: string | undefined = id; at && !chain.includes(at); at = containerOf(at)) chain.push(at);
        return chain;
    };
    const sides = new Map<string, Side>();
    const sideOf = (id: string): Side => {
        let side = sides.get(id);
        if (!side) sides.set(id, side = readSide(id));
        return side;
    };
    const readSide = (id: string): Side => {
        const chain = containers(id);
        if (chain.some(at => excluded.has(at))) return 'outside';
        if (chain.some(isSubject)) return 'inside';
        const held = chain.map(at => membership[at] ?? (definitionOf[at] && workspaceRoots.has(definitionOf[at]) ? [definitionOf[at]] : undefined))
            .find(systemsHolding => systemsHolding?.length);
        if (held) return roots.some(root => held.includes(root)) ? 'inside' : 'outside';
        // Only a system has members elsewhere. Around a part, what is not in it is outside it.
        return roots.length ? 'unknown' : 'outside';
    };
    const unitOf = (id: string) => containers(id).find(at => units.has(at));
    return { systems, units, unresolved, references, conforms, parts, isSubject, containerOf, containers, sideOf, unitOf };
}

/** The attack surface of a system, a part, or what a `SecurityAssessmentScope` names. */
export function attackSurface(model: MemoModelDTO, subjectId: string): AttackSurfaceResult {
    const { elements } = model;
    const definitionOf = model.workspaceMembership?.definitionOf ?? {};
    const { systems, units, unresolved, references, conforms, parts, isSubject, containerOf, containers, sideOf, unitOf } = assessmentBoundary(model, subjectId);
    if (!elements[subjectId]) return { systems, entryPoints: [], unknownSide: [], unresolved };

    // ── What the team has confirmed ──────────────────────────────────────────
    const reviewed = (kind: string, attribute: string) => {
        const by = new Map<string, string[]>();
        for (const element of Object.values(elements)) {
            if (element.isDefinition || !conforms(element, kind)) continue;
            for (const id of references(element, attribute)) by.set(id, [...(by.get(id) ?? []), element.id]);
        }
        return by;
    };
    const confirmed = reviewed('AttackSurface', 'exposedElement'), dismissed = reviewed('AttackSurfaceExclusion', 'excludedElement');
    const review = (ids: readonly string[]) => ({
        confirmedBy: [...new Set(ids.flatMap(id => confirmed.get(id) ?? []))], dismissedBy: [...new Set(ids.flatMap(id => dismissed.get(id) ?? []))],
    });

    // ── Ports joined to something outside ────────────────────────────────────
    const read = portReader(model);
    const reached = (id: string, end: string | undefined) => {
        const at = read(id, end) ?? id;
        const owner = elements[at]?.owner;
        return owner && elements[owner]?.construct === 'port' ? owner : at;
    };
    const linked = new Set<string>();
    // Two ports related by anything but an exchange are one way in, written at two depths: a `bind`, or a relation
    // by which an outer port hands over to an inner one.
    const sameWayIn = new Map<string, string[]>();
    const handedTo = new Set<string>();
    for (const link of model.relationships) {
        const source = reached(link.sourcePortId ?? link.sourceId, link.sourceEnd);
        const target = reached(link.targetPortId ?? link.targetId, link.targetEnd);
        if (elements[source]?.construct !== 'port' && elements[target]?.construct !== 'port') continue;
        const exchange = ['interface', 'connect', 'flow'].includes(link.type);
        const bothPorts = elements[source]?.construct === 'port' && elements[target]?.construct === 'port';
        if (exchange || bothPorts) linked.add(source).add(target);
        if (exchange || !bothPorts) continue;
        if (link.type !== 'bind') handedTo.add(target);
        sameWayIn.set(source, [...(sameWayIn.get(source) ?? []), target]);
        sameWayIn.set(target, [...(sameWayIn.get(target) ?? []), source]);
    }
    const unknownSide: InterfaceBetween[] = [];
    const byPort = new Map<string, InterfaceBetween[]>();
    for (const link of interfacesAcross(model, id => sideOf(id) === 'inside')) {
        const [inner, outer] = link.reversed ? [link.to, link.from] : [link.from, link.to];
        if (sideOf(outer.portId) === 'unknown') { unknownSide.push(link); continue; }
        const port = reached(inner.portId, undefined);
        byPort.set(port, [...(byPort.get(port) ?? []), link]);
    }
    /** The outermost port of one way in stands for all of them. */
    const outermostPort = (port: string) => {
        const group = [port];
        for (const at of group) for (const next of sameWayIn.get(at) ?? []) if (byPort.has(next) && !group.includes(next)) group.push(next);
        const depth = (at: string) => containers(at).length + (handedTo.has(at) ? 0.5 : 0);
        return group.sort((x, y) => depth(x) - depth(y) || x.localeCompare(y))[0];
    };
    const connected = new Map<string, { links: InterfaceBetween[]; ports: string[] }>();
    for (const [port, links] of byPort) {
        const key = outermostPort(port);
        const entry = connected.get(key) ?? { links: [], ports: [] };
        connected.set(key, { links: [...entry.links, ...links], ports: [...entry.ports, port] });
    }

    const partOf = (port: string) => {
        const part = nearestPart(model, port);
        return elements[part]?.construct === 'port' ? containerOf(part) ?? part : part;
    };
    const outermostParts = (ids: string[]) => [...new Set(ids)].filter(id => !containers(id).slice(1).some(at => ids.includes(at)));
    const entryAtPort = (group: EntryPointGroup, id: string, partId: string, links: InterfaceBetween[], ports: string[]): EntryPoint => ({
        group, id, partId, unitId: unitOf(partId), layer: elements[id]?.layer ?? '',
        portType: elements[id]?.construct === 'port' ? elements[id].kind : undefined, portFamily: portFamily(model, id),
        outside: outermostParts(links.map(link => partOf((link.reversed ? link.from : link.to).portId))),
        carries: [...new Set(links.flatMap(link => link.carries.map(carried => carried.item).filter((item): item is string => !!item)))],
        interfaces: links,
        ...review([...ports, ...links.map(link => link.id)]),
    });
    const entryPoints = [...connected].map(([port, { links, ports }]) => entryAtPort('connected', port, partOf(port), links, ports));

    // ── Ports nothing is joined to, on an outermost part ─────────────────────
    const portsOf = new Map<string, string[]>();
    for (const element of Object.values(elements)) {
        if (element.construct === 'port' && element.owner) portsOf.set(element.owner, [...(portsOf.get(element.owner) ?? []), element.id]);
    }
    const open = new Set<string>();
    for (const part of Object.values(parts)) {
        if (sideOf(part.id) !== 'inside') continue;
        const above = containers(part.id).slice(1).filter(at => sideOf(at) === 'inside').length;
        if (above > 1 && !units.has(part.id)) continue;
        for (const holder of new Set([part.id, definitionOf[part.id] ?? part.id])) {
            for (const port of portsOf.get(holder) ?? []) {
                if (linked.has(port) || open.has(port)) continue;
                // A port the part states again is that one, not a second.
                if (holder !== part.id && elements[`${part.id}::${port.split('::').pop()}`]) continue;
                open.add(port);
                entryPoints.push(entryAtPort('open', port, part.id, [], [port]));
            }
        }
    }

    // ── People and systems in the context with no interface modeled ──────────
    const takesPart = contextRelationTypes(model.registries?.relationships);
    const met = new Set(entryPoints.flatMap(entry => entry.outside).flatMap(id => containers(id).flatMap(at => [at, definitionOf[at] ?? at])));
    const participants = new Set<string>();
    for (const relation of model.relationships) {
        if (!takesPart.has(relation.type.split('::').pop()!.toLowerCase()) || !isSubject(relation.targetId)) continue;
        const participant = elements[relation.sourceId];
        if (!participant || participants.has(participant.id) || met.has(participant.id) || met.has(definitionOf[participant.id] ?? participant.id)) continue;
        participants.add(participant.id);
        entryPoints.push({
            group: 'participant', id: participant.id, partId: relation.targetId, layer: participant.layer, outside: [participant.id],
            carries: relation.attributes?.interactionLabel ? [relation.attributes.interactionLabel] : [], interfaces: [],
            ...review([participant.id]),
        });
    }
    return { systems, entryPoints, unknownSide, unresolved };
}
