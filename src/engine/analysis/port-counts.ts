// ─── How many ports a part has, by type, and how fast its links run ─────────
//
// Two questions an architect asks of hardware: how many analog or digital ports does this have, and how fast is
// the transmission between two of them. Both are read from the model:
//
//   - A port's TYPE says its technology, so ports are counted by the ontology's port types: the first level under
//     the family (analog, digital, power...), then the next one down (USB, Ethernet). A port typed by the family
//     itself, or by a project type written straight under it, says no technology and is counted as not stated.
//   - Ports are counted, not links: one link joins two, and a spare port has none. A connector is one port however
//     many pins it nests, and a boundary port and the inner port it is bound to are one port, the outer one.
//   - Parts nested in the part count too, those its definition declares included; for a system, every part that
//     belongs to it.
//   - A port states the most it can carry (`maximumBitRateBps`, or the value its type gives it) and a link states
//     what it runs at (`bitRateBps`). A link runs no faster than its slower port.
//
// The family is the one whose types declare a maximum bit rate; no port type is named here.
// ─────────────────────────────────────────────────────────────────────────────

import { formatQuantity, looksLikeQuantity, parseQuantity, unitTableFromDTO, type MemoElement, type MemoModelDTO, type UnitTable } from '@memoarchitect/tools/browser';
import { nearestPart, portBindings, portReader } from './interfaces-between.js';
import { interfaceParts, portFamilyByKind, portTypesByKind } from './interface-parts.js';

/** What a port can carry at most, on the port or its type. */
const MAXIMUM_RATE = 'maximumBitRateBps';
/** What one link runs at. */
const LINK_RATE = 'bitRateBps';
/** What crosses a port, which a port can say without a type that says its technology. */
const PORT_KIND = 'portKind';

export interface PortTypeCount {
    /** The port definition, or '' for the ports whose type says no more than the level above. */
    type: string;
    label: string;
    count: number;
    /** The next level of types down, the most used first; for the ports with no type stated, what they say crosses them. */
    within: PortTypeCount[];
}

/** One port that is counted. `partId` is the part it is on. */
export interface CountedPort {
    portId: string;
    partId: string;
    /** The first-level type it is counted under; '' when its type says no technology. */
    type: string;
    /** Its type as a person reads it, or what crosses it when the type says no technology. */
    label?: string;
}

export interface PortCounts {
    total: number;
    /** By first-level type, the most used first; ports with no type stated last. */
    types: PortTypeCount[];
    /** The ports counted, each once. */
    ports: CountedPort[];
}

export interface LinkEndSpeed {
    portId: string;
    partId: string;
    /** The port's type as the ontology or project names it; absent when it says no technology. */
    typeLabel?: string;
    /** The most the port can carry, as a person writes it. */
    maximum?: string;
}

export interface LinkSpeed {
    id: string;
    name: string;
    from: LinkEndSpeed;
    to: LinkEndSpeed;
    /** False when both ports state a type and neither carries bits; undefined when a type is missing. */
    digital?: boolean;
    /** What the link runs at. */
    rate?: string;
    /** The most it can run at: the slower port's maximum. */
    limit?: string;
    /** Only one port states its maximum, so the link may be limited further by the other. */
    limitFromOneEnd?: boolean;
    /** The link states a rate above its limit. */
    tooFast?: boolean;
}

interface RegistryKind {
    name: string; label?: string; origin?: 'ontology' | 'project';
    attributes?: { name: string }[]; values?: Record<string, string>;
}

/** What the registry says of the port types, read once per model. */
interface PortTypes {
    kinds: Map<string, RegistryKind>;
    types: Map<string, string[]>;
    /** The families whose types declare a maximum rate. */
    families: Set<string>;
    familyOf: Map<string, string>;
    /** The types that declare a maximum rate. */
    rated: Set<string>;
}
const typesCache = new WeakMap<MemoModelDTO, PortTypes>();
function portTypes(model: MemoModelDTO): PortTypes {
    const cached = typesCache.get(model);
    if (cached) return cached;
    const kinds = new Map(((model.registries?.kinds ?? []) as RegistryKind[]).map(kind => [kind.name, kind]));
    const types = portTypesByKind(model);
    const familyOf = portFamilyByKind(model);
    const rated = new Set([...types.keys()].filter(name => kinds.get(name)?.attributes?.some(a => a.name === MAXIMUM_RATE)));
    const families = new Set([...rated].map(name => familyOf.get(name)).filter((f): f is string => f !== undefined));
    const found = { kinds, types, families, familyOf, rated };
    typesCache.set(model, found);
    return found;
}

const inFamily = (known: PortTypes, port: MemoElement | undefined): boolean =>
    port?.construct === 'port' && known.families.has(known.familyOf.get(port.kind) ?? '');

/**
 * The types a port of this kind answers to under its family, the widest first. Empty when the first of them is not
 * the ontology's: a project type written straight under the family says no technology.
 */
function technology(known: PortTypes, kind: string): string[] {
    const chain = [...(known.types.get(kind) ?? [])].reverse().slice(1);
    return chain.length > 0 && known.kinds.get(chain[0])?.origin !== 'project' ? chain : [];
}

/** "USB port" → "USB": a type named where ports are counted. */
const shortLabel = (known: PortTypes, type: string) => (known.kinds.get(type)?.label ?? type).replace(/\s*port$/i, '');

/** The definitions a usage has its features from, nearest first. */
function definitionReader(model: MemoModelDTO): (element: MemoElement) => MemoElement[] {
    const byName = new Map<string, MemoElement | undefined>();
    for (const element of Object.values(model.elements)) {
        if (!element.isDefinition) continue;
        const name = element.shortName ?? element.name;
        byName.set(name, byName.has(name) ? undefined : element);
    }
    const definitionOf = model.workspaceMembership?.definitionOf ?? {};
    return element => {
        const chain: MemoElement[] = [];
        let next: MemoElement | undefined = model.elements[definitionOf[element.id] ?? ''] ?? byName.get(element.kind);
        while (next && next !== element && !chain.includes(next)) { chain.push(next); next = byName.get(next.kind); }
        return chain;
    };
}

/** How the parts and ports of a model nest, read once per model. */
interface Structure {
    owned: Map<string, MemoElement[]>;
    composed: Map<string, string[]>;
    definitionsOf: (element: MemoElement) => MemoElement[];
    bound: ReturnType<typeof portBindings>['bound'];
}
const structureCache = new WeakMap<MemoModelDTO, Structure>();
function structure(model: MemoModelDTO): Structure {
    const cached = structureCache.get(model);
    if (cached) return cached;
    const owned = new Map<string, MemoElement[]>();
    for (const element of Object.values(model.elements)) {
        if (!element.owner || (element.construct !== 'port' && element.construct !== 'part')) continue;
        const list = owned.get(element.owner);
        if (list) list.push(element); else owned.set(element.owner, [element]);
    }
    const composed = new Map<string, string[]>();
    for (const r of model.relationships) {
        if (r.type !== 'composes') continue;
        const list = composed.get(r.sourceId);
        if (list) list.push(r.targetId); else composed.set(r.sourceId, [r.targetId]);
    }
    const found = { owned, composed, definitionsOf: definitionReader(model), bound: portBindings(model).bound };
    structureCache.set(model, found);
    return found;
}

const simpleName = (element: MemoElement) => element.shortName ?? element.id.split('::').pop()!;

/**
 * The parts inside a part, itself first, each as often as it is used: a part a definition declares counts once for
 * every usage of that definition. `within` is every element the part sits in, itself included.
 */
interface PartInstance { key: string; part: MemoElement; features: MemoElement[]; within: ReadonlySet<string> }
function partInstances(model: MemoModelDTO, id: string): PartInstance[] {
    const { owned, composed, definitionsOf } = structure(model);
    const found = new Map<string, PartInstance>();
    const visit = (part: MemoElement, above: PartInstance | undefined): void => {
        const declaredIn = model.elements[part.owner ?? ''];
        // A part a definition declares is one part per usage; any other is itself, however it is reached.
        const key = above && declaredIn?.isDefinition ? `${above.key}/${simpleName(part)}` : part.id;
        if (found.has(key) || above?.within.has(part.id)) return;
        const sources = [part, ...(part.isDefinition ? [] : definitionsOf(part))];
        const features = new Map<string, MemoElement>();
        for (const source of sources) for (const feature of owned.get(source.id) ?? []) {
            // A feature written again nearer the usage replaces the one it redefines.
            const name = `${feature.construct}:${simpleName(feature)}`;
            if (!features.has(name)) features.set(name, feature);
        }
        const instance: PartInstance = {
            key, part, features: [...features.values()],
            within: new Set([...(above?.within ?? []), ...sources.map(s => s.id)]),
        };
        found.set(key, instance);
        const children = new Set(instance.features.filter(f => f.construct === 'part' && !f.isDefinition).map(f => f.id));
        for (const source of sources) for (const child of composed.get(source.id) ?? []) {
            const element = model.elements[child];
            // One a definition composes and the usage writes again is already here under the usage's own.
            if (element?.construct === 'part' && !element.isDefinition && !(element.owner && sources.some(s => s.id === element.owner))) children.add(child);
        }
        for (const child of children) visit(model.elements[child], instance);
    };
    const start = model.elements[id];
    if (!start) return [];
    visit(start, undefined);
    // A system is more than what it nests: its hardware and software are parts of their own that belong to it.
    const membership = model.workspaceMembership?.membership ?? {};
    if (model.workspaceMembership?.workspaces.some(w => w.root === id)) {
        const listed = interfaceParts(model).parts;
        const members = Object.values(listed).filter(p => p.systems.includes(id) && !model.elements[model.elements[p.id].owner ?? '']?.isDefinition);
        const isMember = new Set(members.map(p => p.id));
        for (const p of members) if (!p.parent || !isMember.has(p.parent)) visit(model.elements[p.id], undefined);
    }
    return [...found.values()];
}

/** "InterfaceKind::digitalSignal" → "Digital signal": what a port says crosses it. */
function crosses(port: MemoElement): string | undefined {
    const literal = port.attributes?.[PORT_KIND]?.split('::').pop();
    const words = literal?.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
    return words && words[0].toUpperCase() + words.slice(1);
}

/** Every port of a part and the parts in it, each counted once: pins, and inner ports bound to an outer one, left out. */
export function countedPorts(model: MemoModelDTO, id: string): CountedPort[] {
    const known = portTypes(model);
    if (known.families.size === 0) return [];
    const { bound } = structure(model);
    const ports: CountedPort[] = [];
    for (const { part, features, within } of partInstances(model, id)) {
        for (const port of features) {
            if (!inFamily(known, port)) continue;
            // Bound to a port of something this part sits in: the outer port is the one counted.
            const outer = (bound.get(port.id) ?? []).some(end => {
                const owner = model.elements[end.port]?.owner;
                return owner !== undefined && owner !== port.owner && within.has(owner);
            });
            if (outer) continue;
            const types = technology(known, port.kind);
            const label = types.length > 0 ? shortLabel(known, types[types.length - 1]) : crosses(port);
            ports.push({ portId: port.id, partId: part.id, type: types[0] ?? '', ...(label ? { label } : {}) });
        }
    }
    return ports;
}

/** How many ports a part has, by type. Undefined when the ontology's ports state no rates, so says no technology. */
export function portCounts(model: MemoModelDTO, id: string): PortCounts | undefined {
    const known = portTypes(model);
    if (known.families.size === 0) return undefined;
    const ports = countedPorts(model, id);
    const groups = (list: CountedPort[], keyOf: (port: CountedPort) => string, labelOf: (key: string) => string, within: (list: CountedPort[], key: string) => PortTypeCount[]) => {
        const byKey = new Map<string, CountedPort[]>();
        for (const port of list) {
            const key = keyOf(port);
            const members = byKey.get(key);
            if (members) members.push(port); else byKey.set(key, [port]);
        }
        return [...byKey].map(([key, members]): PortTypeCount => ({ type: key, label: key ? labelOf(key) : 'Not stated', count: members.length, within: within(members, key) }))
            .sort((x, y) => Number(!x.type) - Number(!y.type) || y.count - x.count || x.label.localeCompare(y.label));
    };
    const nextType = (port: CountedPort) => technology(known, model.elements[port.portId].kind)[1] ?? '';
    const types = groups(ports, port => port.type, type => shortLabel(known, type), (members, type) => {
        const next = type
            ? groups(members, nextType, inner => shortLabel(known, inner), () => [])
            : groups(members, port => port.label ?? '', label => label, () => []);
        // Nobody says more than the level above: there is no next level.
        return next.length === 1 && !next[0].type ? [] : next;
    });
    return { total: ports.length, types, ports };
}

/** A bit rate as a number to compare and as text to read; without the unit table the text is as the model writes it. */
interface Rate { value?: number; text: string }
function rateReader(model: MemoModelDTO): (text: string | undefined) => Rate | undefined {
    const dto = model.registries?.unitTable;
    const units: UnitTable | undefined = dto && unitTableFromDTO(dto);
    return text => {
        // An attribute with no value written holds its type's name, which is not a rate.
        if (!text || !looksLikeQuantity(text)) return undefined;
        let value: number | undefined;
        // A unit the library does not define cannot be compared; the text is still shown.
        try { value = units && parseQuantity(text, units)?.value; } catch { value = undefined; }
        return { ...(value !== undefined ? { value } : {}), text: formatQuantity(text, dto?.symbols) ?? text };
    };
}

/**
 * The links that touch a part or the parts in it, with what each runs at and the most it can: those that carry bits
 * first, then by name. With `other`, only the links between the two.
 */
export function linkSpeeds(model: MemoModelDTO, id: string, other?: string): LinkSpeed[] {
    const known = portTypes(model);
    if (known.families.size === 0) return [];
    const readRate = rateReader(model);
    const portOf = portReader(model);
    const { bound } = structure(model);
    const scope = (of: string) => {
        const inside = new Set<string>();
        for (const instance of partInstances(model, of)) for (const feature of [instance.part, ...instance.features]) inside.add(feature.id);
        // A link drawn to an outer part's port that is bound to one in here is a link of the inner port too.
        return (portId: string) => inside.has(portId) || (bound.get(portId) ?? []).some(end => inside.has(end.port));
    };
    const here = scope(id);
    const there = other ? scope(other) : undefined;
    const valueOf = (port: MemoElement) => {
        const own = port.attributes?.[MAXIMUM_RATE];
        if (own && looksLikeQuantity(own)) return own;
        for (const type of known.types.get(port.kind) ?? []) {
            const value = known.kinds.get(type)?.values?.[MAXIMUM_RATE];
            if (value) return value;
        }
        return undefined;
    };
    const end = (port: MemoElement) => {
        const types = technology(known, port.kind);
        const maximum = readRate(valueOf(port));
        return {
            stated: types.length > 0,
            digital: types.some(type => known.rated.has(type)),
            maximum,
            read: {
                portId: port.id, partId: nearestPart(model, port.id),
                ...(types.length > 0 ? { typeLabel: shortLabel(known, types[types.length - 1]) } : {}),
                ...(maximum ? { maximum: maximum.text } : {}),
            } satisfies LinkEndSpeed,
        };
    };
    const found: LinkSpeed[] = [];
    for (const r of model.relationships) {
        if (r.type !== 'interface' && r.type !== 'connect') continue;
        const [fromPort, toPort] = [
            model.elements[r.sourcePortId ?? portOf(r.sourceId, r.sourceEnd) ?? r.sourceId],
            model.elements[r.targetPortId ?? portOf(r.targetId, r.targetEnd) ?? r.targetId],
        ];
        if (!fromPort || !toPort || !inFamily(known, fromPort) || !inFamily(known, toPort)) continue;
        if (there ? !((here(fromPort.id) && there(toPort.id)) || (here(toPort.id) && there(fromPort.id))) : !here(fromPort.id) && !here(toPort.id)) continue;
        const from = end(fromPort);
        const to = end(toPort);
        const rate = readRate(r.attributes?.[LINK_RATE]);
        const maxima = [from.maximum, to.maximum].filter((m): m is { value: number; text: string } => m?.value !== undefined);
        const limit = maxima.length ? maxima.reduce((least, m) => (m.value < least.value ? m : least)) : undefined;
        found.push({
            id: r.id, name: r.attributes?.label ?? r.shortName ?? r.id, from: from.read, to: to.read,
            ...(from.digital || to.digital || rate ? { digital: true } : from.stated && to.stated ? { digital: false } : {}),
            ...(rate ? { rate: rate.text } : {}),
            ...(limit ? { limit: limit.text } : {}),
            ...(maxima.length === 1 ? { limitFromOneEnd: true } : {}),
            ...(limit && rate?.value !== undefined && rate.value > limit.value ? { tooFast: true } : {}),
        });
    }
    const rank = (l: LinkSpeed) => (l.digital ? 0 : l.digital === undefined ? 1 : 2);
    return found.sort((x, y) => rank(x) - rank(y) || x.name.localeCompare(y.name, undefined, { numeric: true }));
}
