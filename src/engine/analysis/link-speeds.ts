// ─── How fast a link runs, and how fast two points can communicate ──────────
//
// A port states the most it can carry (`maximumBitRateBps`, or the value its type gives it) and a link states what it
// runs at (`bitRateBps`). From those:
//
//   - A link's speed is the one it states, and otherwise at most the slower of its two ports.
//   - Two points communicate over a path: the links between them, one after the other, through the devices in
//     between. The slowest link on the path is the speed of the whole path.
//   - A path goes through a device only where the model says so: a flow or a binding that joins the port it arrives at
//     with the port it leaves from. Two ports are not joined because one device has both.
//   - A path with a link whose speed nobody states has no known speed. The links that are known still cap it.
// ─────────────────────────────────────────────────────────────────────────────

import { formatQuantity, looksLikeQuantity, parseQuantity, unitTableFromDTO, type MemoElement, type MemoModelDTO, type MemoRelationship, type UnitTable } from '@memoarchitect/tools/browser';
import { inFamily, MAXIMUM_RATE, memberParts, portKindOf, portTypes, shortLabel, structure, technology } from './port-counts.js';
import { isWithin, partOf, portNetwork, type Join, type Place, type PortNetwork } from './port-network.js';

/** What one link runs at. */
const LINK_RATE = 'bitRateBps';
/** Paths listed between two points, the shortest first. */
const MOST_PATHS = 20;
/** Steps tried before the search stops, for a network with loops everywhere. */
const MOST_STEPS = 50_000;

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

export interface PathLink extends LinkSpeed {
    /** The speed the path counts for this link: the stated one, or else the most its ports allow. */
    speed?: string;
    /** Where `speed` comes from; absent when nothing states one. */
    basis?: 'stated' | 'ports';
    /** The slowest of the path. */
    slowest?: boolean;
    /** The model has a flow between the two ports and no link that carries it. */
    flowOnly?: boolean;
}

export interface LinkPath {
    links: PathLink[];
    /** The devices between the two points, in order. */
    through: string[];
    /** The speed of the whole path: its slowest link's. Absent when a link's speed is not known. */
    speed?: string;
    /** Where the slowest link's speed comes from. */
    basis?: 'stated' | 'ports';
    /** With an unknown link: the path is no faster than this, by the links that are known. */
    noFasterThan?: string;
    /** The model joins the ports in one direction only: from the first point to the second, or back. */
    oneWay?: 'there' | 'back';
}

export interface LinkPaths {
    paths: LinkPath[];
    /** With no path: the devices the links go through whose ports the model does not join, on the shortest way across. */
    gaps: string[];
    /** More paths exist than are listed. */
    more?: boolean;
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

type KnownRate = Required<Rate>;
interface ReadLink { speed: LinkSpeed; stated?: Rate; limit?: KnownRate }

/** Reads a join as a link: its ends, what it states and what its ports allow. */
function linkReader(model: MemoModelDTO): (join: Join) => ReadLink | undefined {
    const known = portTypes(model);
    const readRate = rateReader(model);
    const { definitionsOf } = structure(model);
    const maximumOf = (port: MemoElement, kind: string) => {
        // On the port, else on the project's own type of it, else on the ontology's.
        for (const { attributes } of [port, ...definitionsOf(port)]) {
            const written = attributes?.[MAXIMUM_RATE];
            if (written && looksLikeQuantity(written)) return written;
        }
        for (const type of known.types.get(kind) ?? []) {
            const value = known.kinds.get(type)?.values?.[MAXIMUM_RATE];
            if (value) return value;
        }
        return undefined;
    };
    const endOf = (place: Place, kind: string) => {
        const types = technology(known, kind);
        const maximum = readRate(maximumOf(place.element, kind));
        return {
            stated: types.length > 0,
            digital: types.some(type => known.rated.has(type)),
            maximum,
            read: {
                portId: place.element.id, partId: partOf(place).element.id,
                ...(types.length > 0 ? { typeLabel: shortLabel(known, types[types.length - 1]) } : {}),
                ...(maximum ? { maximum: maximum.text } : {}),
            } satisfies LinkEndSpeed,
        };
    };
    const nameOf = (r: MemoRelationship) => r.attributes?.label ?? r.shortName ?? r.id;
    return ({ relationship: r, from: fromPlace, to: toPlace }) => {
        const [fromKind, toKind] = [portKindOf(model, fromPlace.element), portKindOf(model, toPlace.element)];
        if (!inFamily(known, fromKind) || !inFamily(known, toKind)) return undefined;
        const from = endOf(fromPlace, fromKind);
        const to = endOf(toPlace, toKind);
        const rate = readRate(r.attributes?.[LINK_RATE]);
        const maxima = [from.maximum, to.maximum].filter((m): m is KnownRate => m?.value !== undefined);
        const limit = maxima.length ? maxima.reduce((least, m) => (m.value < least.value ? m : least)) : undefined;
        return {
            ...(rate ? { stated: rate } : {}), ...(limit ? { limit } : {}),
            speed: {
                id: r.id, name: nameOf(r), from: from.read, to: to.read,
                ...(from.digital || to.digital || rate ? { digital: true } : from.stated && to.stated ? { digital: false } : {}),
                ...(rate ? { rate: rate.text } : {}),
                ...(limit ? { limit: limit.text } : {}),
                ...(maxima.length === 1 ? { limitFromOneEnd: true } : {}),
                ...(limit && rate?.value !== undefined && rate.value > limit.value ? { tooFast: true } : {}),
            },
        };
    };
}

const networkOf = (model: MemoModelDTO): PortNetwork => portNetwork(model, structure(model).definitionsOf);

/** Whether a port is on a part or on one of the parts in it; for a system, on any part that belongs to it. */
function insideOf(model: MemoModelDTO, network: PortNetwork, id: string): (place: Place) => boolean {
    const keys = [id, ...memberParts(model, id)].flatMap(part => network.placesOf(part).map(place => place.key));
    return place => keys.some(key => isWithin(place, key));
}

/**
 * The links that touch a part or the parts in it, with what each runs at and the most it can: those that carry bits
 * first, then by name. With `other`, only the links between the two.
 */
export function linkSpeeds(model: MemoModelDTO, id: string, other?: string): LinkSpeed[] {
    if (portTypes(model).families.size === 0) return [];
    const network = networkOf(model);
    const read = linkReader(model);
    const boundTo = new Map<string, Place[]>();
    for (const { from, to } of network.bindings) {
        boundTo.set(from.key, [...(boundTo.get(from.key) ?? []), to]);
        boundTo.set(to.key, [...(boundTo.get(to.key) ?? []), from]);
    }
    const scope = (of: string) => {
        const inside = insideOf(model, network, of);
        // A link drawn to an outer part's port that is bound to one in here is a link of the inner port too.
        return (place: Place) => inside(place) || (boundTo.get(place.key) ?? []).some(inside);
    };
    const here = scope(id);
    const there = other ? scope(other) : undefined;
    const found = new Map<string, LinkSpeed>();
    for (const join of network.links) {
        const { from, to, relationship } = join;
        if (found.has(relationship.id)) continue;
        if (there ? !((here(from) && there(to)) || (here(to) && there(from))) : !here(from) && !here(to)) continue;
        const link = read(join);
        if (link) found.set(relationship.id, link.speed);
    }
    const rank = (l: LinkSpeed) => (l.digital ? 0 : l.digital === undefined ? 1 : 2);
    return [...found.values()].sort((x, y) => rank(x) - rank(y) || x.name.localeCompare(y.name, undefined, { numeric: true }));
}

interface Step {
    to: Place;
    /** The link crossed; without one the step stays at the same place or inside one device. */
    link?: { join: Join; read: ReadLink; flowOnly: boolean; /** Crossed from its second end to its first. */ against: boolean };
    /** From a pin up to its connector, or down. A connector does not join its pins to each other. */
    nesting?: 'up' | 'down';
}

interface Network { places: Map<string, Place>; steps: Map<string, Step[]> }

/** The steps from each port, by its key: the digital links, and what the model joins inside a device. */
function stepsOf(model: MemoModelDTO, network: PortNetwork): Network {
    const read = linkReader(model);
    const steps = new Map<string, Step[]>();
    const places = new Map<string, Place>();
    const add = (from: Place, step: Step) => {
        places.set(from.key, from).set(step.to.key, step.to);
        const list = steps.get(from.key);
        if (list) list.push(step); else steps.set(from.key, [step]);
    };
    /** The port a pin or a bound port is another view of, to see which flows a link already carries. */
    const same = new Map<string, string>();
    const root = (key: string): string => { let at = key; while (same.has(at)) at = same.get(at)!; return at; };
    const merge = (a: Place, b: Place) => { const [x, y] = [root(a.key), root(b.key)]; if (x !== y) same.set(x, y); };

    const nested = new Set<string>();
    const nest = (place: Place) => {
        for (let pin = place; pin.above?.element.construct === 'port' && !nested.has(pin.key); pin = pin.above) {
            nested.add(pin.key);
            add(pin, { to: pin.above, nesting: 'up' });
            add(pin.above, { to: pin, nesting: 'down' });
            merge(pin, pin.above);
        }
    };
    for (const { from, to } of [...network.links, ...network.bindings, ...network.flows]) { nest(from); nest(to); }
    for (const { from, to } of network.bindings) { add(from, { to }); add(to, { to: from }); merge(from, to); }

    const linked = new Set<string>();
    const pair = (a: Place, b: Place) => [root(a.key), root(b.key)].sort().join(' ');
    for (const join of network.links) {
        const link = read(join);
        if (!link) continue;
        linked.add(pair(join.from, join.to));
        if (!link.speed.digital) continue;
        add(join.from, { to: join.to, link: { join, read: link, flowOnly: false, against: false } });
        add(join.to, { to: join.from, link: { join, read: link, flowOnly: false, against: true } });
    }
    for (const join of network.flows) {
        const [from, to] = [partOf(join.from), partOf(join.to)];
        // Inside one device, or across its own boundary: what arrives at one port goes on at the other.
        if (isWithin(from, to.key) || isWithin(to, from.key)) { add(join.from, { to: join.to }); continue; }
        // Between two devices a flow travels over a link. One that is modelled is here already.
        if (linked.has(pair(join.from, join.to))) continue;
        const link = read(join);
        if (link?.speed.digital) add(join.from, { to: join.to, link: { join, read: link, flowOnly: true, against: false } });
    }
    return { places, steps };
}

/** Every port reached from a set of ports. */
function reach(starts: readonly Place[], steps: Map<string, Step[]>): Map<string, Place> {
    const found = new Map(starts.map(place => [place.key, place]));
    const queue = [...starts];
    for (let at = queue.pop(); at; at = queue.pop()) for (const { to } of steps.get(at.key) ?? []) {
        if (!found.has(to.key)) { found.set(to.key, to); queue.push(to); }
    }
    return found;
}

/**
 * The devices that would have to pass a message on for the links to join two sides, on the way with the fewest steps.
 * Empty when the links do not reach across even then.
 */
function devicesBetween(starts: readonly Place[], isEnd: (place: Place) => boolean, { places, steps }: Network): string[] {
    const onPart = new Map<string, Place[]>();
    for (const [key, list] of steps) if (list.some(step => step.link)) {
        const place = places.get(key)!;
        const part = partOf(place).key;
        onPart.set(part, [...(onPart.get(part) ?? []), place]);
    }
    const seen = new Set(starts.map(place => place.key));
    let queue = starts.map(at => ({ at, devices: [] as string[] }));
    while (queue.length > 0) {
        const next: typeof queue = [];
        for (const { at, devices } of queue) {
            if (isEnd(at)) return devices;
            const visit = (to: Place, through: string[]) => { if (!seen.has(to.key)) { seen.add(to.key); next.push({ at: to, devices: through }); } };
            for (const { to } of steps.get(at.key) ?? []) visit(to, devices);
            const part = partOf(at);
            for (const other of onPart.get(part.key) ?? []) visit(other, [...devices, part.element.id]);
        }
        queue = next;
    }
    return [];
}

interface Route { at: Place; seen: ReadonlySet<string>; links: NonNullable<Step['link']>[]; through: string[]; fromPin: boolean }

/** The routes from one side to the other that cross at least one link, the fewest steps first. */
function routes(starts: readonly Place[], isEnd: (place: Place) => boolean, isStart: (place: Place) => boolean, steps: Map<string, Step[]>, towards: Map<string, Place>): { found: Route[]; more: boolean } {
    const found: Route[] = [];
    let queue: Route[] = starts.filter(at => towards.has(at.key)).map(at => ({ at, seen: new Set([at.key]), links: [], through: [], fromPin: false }));
    for (let tried = 0; queue.length > 0;) {
        const next: Route[] = [];
        for (const route of queue) for (const { to, link, nesting } of steps.get(route.at.key) ?? []) {
            if (++tried > MOST_STEPS || found.length > MOST_PATHS) return { found: found.slice(0, MOST_PATHS), more: true };
            if (route.seen.has(to.key) || !towards.has(to.key) || isStart(to) || (nesting === 'down' && route.fromPin)) continue;
            const part = partOf(to).element.id;
            const end = isEnd(to);
            const onward: Route = {
                at: to, seen: new Set([...route.seen, to.key]), links: link ? [...route.links, link] : route.links,
                through: end || !link ? route.through : [...route.through, part], fromPin: nesting === 'up',
            };
            if (end) { if (onward.links.length > 0) found.push(onward); } else next.push(onward);
        }
        queue = next;
    }
    return { found, more: false };
}

/** The links of a route with the speed each counts for, and the slowest as the speed of the whole. */
function readPath(route: Route): LinkPath {
    const counted = route.links.map(({ read, flowOnly, against }) => {
        const rate = read.stated?.value !== undefined ? read.stated as KnownRate : read.limit;
        const basis = rate && (rate === read.limit ? 'ports' as const : 'stated' as const);
        return { rate, link: { ...read.speed, ...(against ? { from: read.speed.to, to: read.speed.from } : {}), ...(rate ? { speed: rate.text, basis } : {}), ...(flowOnly ? { flowOnly } : {}) } as PathLink };
    });
    const values = counted.flatMap(({ rate }) => (rate ? [rate.value] : []));
    const least = Math.min(...values);
    const slowest = counted.filter(({ rate }) => rate?.value === least);
    const known = values.length === counted.length;
    if (known) for (const { link } of slowest) link.slowest = true;
    const text = slowest[0]?.rate?.text;
    return {
        links: counted.map(({ link }) => link), through: route.through,
        // Of two links equally slow, one that states its speed settles it.
        ...(known ? { speed: text, basis: slowest.some(({ link }) => link.basis === 'stated') ? 'stated' as const : 'ports' as const } : text ? { noFasterThan: text } : {}),
    };
}

/**
 * Every path between two parts over the digital links of the model, the shortest first, each with its speed. The ports
 * of the parts in them count as theirs. Undefined when the two overlap, or the ontology's ports state no rates.
 */
export function linkPaths(model: MemoModelDTO, a: string, b: string): LinkPaths | undefined {
    if (portTypes(model).families.size === 0) return undefined;
    const network = networkOf(model);
    const [inA, inB] = [insideOf(model, network, a), insideOf(model, network, b)];
    const { places, steps } = stepsOf(model, network);
    const [portsA, portsB] = [[...places.values()].filter(inA), [...places.values()].filter(inB)];
    if (portsA.some(inB)) return undefined;

    const back = new Map<string, Step[]>();
    for (const [key, list] of steps) for (const { to } of list) {
        back.set(to.key, [...(back.get(to.key) ?? []), { to: places.get(key)! }]);
    }
    const there = routes(portsA, inB, inA, steps, reach(portsB, back));
    const returning = routes(portsB, inA, inB, steps, reach(portsA, back));

    const keyOf = (route: Route) => route.links.map(({ join }) => `${join.relationship.id} ${[join.from.key, join.to.key].sort().join(' ')}`);
    const paths = new Map<string, LinkPath>();
    for (const route of there.found) {
        const key = keyOf(route).join('\n');
        if (!paths.has(key)) paths.set(key, { ...readPath(route), oneWay: 'there' });
    }
    for (const route of returning.found) {
        const turned: Route = { ...route, links: route.links.map(link => ({ ...link, against: !link.against })).reverse(), through: [...route.through].reverse() };
        const key = keyOf(turned).join('\n');
        const known = paths.get(key);
        if (known?.oneWay === 'there') delete known.oneWay;
        else if (!known) paths.set(key, { ...readPath(turned), oneWay: 'back' });
    }
    const more = there.more || returning.more;
    return {
        paths: [...paths.values()].sort((x, y) => x.links.length - y.links.length),
        gaps: paths.size > 0 ? [] : devicesBetween(portsA, inB, { places, steps }),
        ...(more ? { more: true } : {}),
    };
}
