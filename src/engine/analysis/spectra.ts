// ─── What an assessment starts from, as SPECTRA CSV tables ───────────────────
//
// A draft based on SPECTRA 1.0 beta 1, Volume 4 (OMG ptc/25-07-01). It is not a conforming file, and says so.
// What is exported is read from the model for a system or a `SecurityAssessmentScope`: the units it treats as
// whole, what joins them, the information that moves and is stored, who takes part, and the controls.
//
//   - The tables and columns, and what states each one, come from the ontology (`ExchangeField`), and so do the literals
//     of a column (`ExchangeTerm`); none is listed here. A row with a field the mapping leaves blank is an error.
//   - A value the model does not state is left blank, and what is missing is listed in `gaps`. In this format a blank
//     yes/no column reads as "no", so a row whose value is not known says so in its Notes.
//   - The flags the format uses to check itself (`isBoundary`, `isInput`, `isStored`, …) are worked out from the rows.
//   - The document leaves some things open or prints them wrong. The choices made: a list is separated by `;`, and the
//     Subsystems table is identified as "Subsystems" (the document repeats "Sections", which would merge the two).
//
// The tables on missions, tasks and threads have only their headers: that viewpoint is optional.
// ─────────────────────────────────────────────────────────────────────────────

import type { KindDefinitionDTO, MemoElement, MemoModelDTO } from '@memoarchitect/tools';
import { contextRelationTypes, indexKinds, relationshipsOfType } from '@memoarchitect/tools/browser';
import { assessmentBoundary } from './attack-surface.js';
import { interfacesAmong, portBindings, type InterfaceBetween } from './interfaces-between.js';
import { resolveName, resolveReferences } from './named-element.js';
import { referenceFeatures, securityItems } from './security-items.js';
import { vulnerabilityFacts, vulnerabilityTriage } from './vulnerability-triage.js';

const FORMAT = 'SPECTRA CSV 1.0 beta 1';

/** One field of the format, and what in MEMO states it: an `ExchangeField` of the ontology. */
export type SpectraField = NonNullable<KindDefinitionDTO['exchangeFields']>[number];
/** The mapping between MEMO and this format, in the order the format has its tables and columns. */
export const spectraMapping = (kinds: readonly KindDefinitionDTO[]): SpectraField[] =>
    (kinds.find(kind => kind.name === 'ExchangeField')?.exchangeFields ?? []).filter(field => field.format === FORMAT);
/** The words of one column, by the kind that has them. */
export const spectraTerms = (kind: KindDefinitionDTO, column: string) => (kind.exchangeTerms ?? []).filter(term => term.format === FORMAT && term.column === column);

export type SpectraTableName = string;

export interface SpectraTable {
    name: SpectraTableName;
    title: string;
    columns: string[];
    rows: Record<string, string>[];
    /** Not one of the format's own tables: only a file that says so carries it. */
    added?: boolean;
}

/** One item one unit sends another over a link, with what the model states about how it is protected on the way. */
export interface SpectraExchange {
    /** The flow's name, or the item and the link where no flow is drawn. */
    name: string;
    /** The flows that carry it. Empty where the ports of the link say what moves. */
    flowIds: string[];
    linkId: string;
    linkName: string;
    fromId: string;
    toId: string;
    itemId: string;
    itemName: string;
    protocol?: string;
    crossesBoundary: boolean;
    /** Unset where the model does not say. */
    encrypted?: boolean;
    authenticated?: boolean;
    classification?: string;
}
/** A cybersecurity asset, with what the rest of the model says about it. */
export interface AssetFacts {
    element: MemoElement;
    /** The kinds of the elements that hold the asset and of the information it is. */
    kinds: string[];
    holderIds: string[];
    itemIds: string[];
    /** The trust boundaries that enclose a holder, or something the holder is part of. */
    boundaryIds: string[];
}

export interface SpectraExport {
    /** The name of the system the tables are about. */
    system: string;
    tables: SpectraTable[];
    /** The same exchanges and assets as in the tables, by element, for a page that links to them. */
    exchanges: SpectraExchange[];
    assets: AssetFacts[];
    /** The fields the mapping leaves blank, with the reason. */
    blank: SpectraField[];
    /** What the model does not state, or states in a way the format cannot take. */
    gaps: { table: SpectraTableName; text: string }[];
}

const yes = (value: boolean) => value ? 'true' : 'false';
const list = (values: Iterable<string>) => [...new Set(values)].join('; ');
const truth = (value: string | undefined) => value === 'true' ? true : value === 'false' ? false : undefined;

export function spectraTables(model: MemoModelDTO, subjectId: string): SpectraExport {
    const { elements } = model;
    const { systems, units: assessed, references, conforms, parts, isSubject, containers, sideOf, unitOf } = assessmentBoundary(model, subjectId);
    const definitionOf = model.workspaceMembership?.definitionOf ?? {};
    const usages = Object.values(elements).filter(element => !element.isDefinition);
    const mapping = spectraMapping(model.registries?.kinds ?? []);
    const filled = new Set(mapping.filter(field => !field.blankReason).map(field => `${field.table}.${field.column}`));
    const rows: Record<SpectraTableName, Record<string, string>[]> = Object.fromEntries(mapping.map(field => [field.table, []]));
    const add = (table: SpectraTableName, row: Record<string, string>) => {
        const unmapped = Object.keys(row).find(column => !filled.has(`${table}.${column}`));
        if (unmapped) throw new Error(`The ontology's SPECTRA mapping does not say where ${table}.${unmapped} comes from.`);
        rows[table].push(row);
    };
    const gaps: SpectraExport['gaps'] = [];
    const gap = (table: SpectraTableName, count: number, one: string, many: string) => { if (count) gaps.push({ table, text: count === 1 ? `1 ${one}` : `${count} ${many}` }); };

    const subject = elements[systems[0]]?.name ?? '';
    if (!mapping.length) return { system: subject, gaps: [{ table: 'Units', text: 'The ontology this project uses has no SPECTRA mapping. Update it to export.' }], tables: [], exchanges: [], assets: [], blank: [] };

    // ── The format's own words, from the ontology ────────────────────────────
    const kinds = indexKinds(model.registries?.kinds ?? []);
    const terms = (element: MemoElement, column: string, attribute?: string): string[] => {
        const stated = attribute ? [element.attributes?.[attribute]] : Object.values(element.attributes ?? {});
        const found: string[] = [];
        let general: string | undefined;
        for (let kind = kinds.get(element.kind); kind; kind = kind.superType ? kinds.get(kind.superType) : undefined) {
            const own = spectraTerms(kind, column);
            found.push(...own.filter(term => term.when && stated.includes(term.when)).map(term => term.value));
            general ??= own.find(term => !term.when)?.value;
        }
        return found.length || !general ? found : [general];
    };

    // ── One name for each element, unique over the tables that name each other ─
    const names = new Map<string, string>(), taken = new Set<string>();
    const unique = (key: string, wanted: string, context?: string) => {
        const known = names.get(key);
        if (known) return known;
        const base = wanted.replace(/\s*;\s*/g, ', ').replace(/\s+/g, ' ').trim();
        const options = [base, ...(context ? [`${base} (${context})`] : [])];
        for (let n = 2; options.every(option => taken.has(option.toLowerCase())); n++) options.push(`${base} ${n}`);
        const name = options.find(option => !taken.has(option.toLowerCase()))!;
        taken.add(name.toLowerCase()); names.set(key, name);
        return name;
    };
    const nameOf = (id: string): string => unique(id, elements[id]?.name ?? id.split('::').pop()!, elements[elements[id]?.owner ?? '']?.name ?? elements[id]?.shortId);
    /** The nearest kind of the ontology: a kind the project declares means nothing in another tool. */
    const kindOf = (id: string) => {
        let kind = kinds.get(elements[id]?.kind ?? '');
        while (kind?.origin === 'project') kind = kinds.get(kind.superType ?? '');
        return kind?.name ?? '';
    };
    const purpose = (id: string) => (elements[id]?.doc ?? elements[id]?.attributes?.shortDescription ?? '').trim();

    // ── Units ────────────────────────────────────────────────────────────────
    const system = systems[0];
    const usedAs = new Map<string, string>();
    for (const [usage, definition] of Object.entries(definitionOf)) if (!usedAs.has(definition) || sideOf(usage) === 'inside') usedAs.set(definition, usage);
    /** From the element outwards, through the usage of a definition. */
    const wholes = (id: string) => {
        const chain = containers(id).map(at => elements[at]?.isDefinition ? usedAs.get(at) ?? at : at);
        return [...new Set([...chain, ...containers(chain[chain.length - 1]).slice(1)])];
    };
    const isNetwork = (id: string) => !!elements[id] && terms(elements[id], 'Channels.Category').length > 0;
    // A part that holds an assessed unit, or parts on both sides, groups units: it is not one itself, or two rows would
    // stand for the same thing.
    const groupings = new Set([...assessed].flatMap(id => wholes(id).slice(1)));
    for (const id of Object.keys(parts)) for (const at of wholes(id).slice(1)) if (sideOf(at) !== sideOf(id)) groupings.add(at);
    const undivided = !assessed.size && !Object.keys(parts).some(id => sideOf(id) === 'inside' && !isSubject(id));
    /** The unit an element belongs to: the assessed one, else the outermost part that is not a grouping or the system. */
    const unit = (id: string): string | undefined => {
        const named = unitOf(id);
        if (named) return named;
        const whole = wholes(id), apart = whole.findIndex(at => sideOf(at) !== sideOf(whole[0]));
        const chain = apart < 0 ? whole : whole.slice(0, apart);
        return chain.filter(at => !groupings.has(at) && !isSubject(at) && !chain.slice(0, chain.indexOf(at)).some(isSubject) && ['part', 'item'].includes(elements[at]?.construct ?? '')).pop()
            ?? (undivided && chain.some(isSubject) ? system : undefined);
    };
    const { bound, portOf: readPort } = portBindings(model);
    const groups = new Map<string, string | undefined>();
    /** A port of the system or of a grouping is in no unit: the search passes through it to the port bound behind it. */
    const groupOf = (id: string) => {
        if (!groups.has(id)) groups.set(id, unit(id));
        return groups.get(id);
    };
    const members = new Set<string>(assessed);
    if (!assessed.size) for (const id of Object.keys(parts)) if (sideOf(id) === 'inside') { const at = unit(id); if (at) members.add(at); }
    const inside = (id: string) => id === system || sideOf(id) === 'inside';

    // ── Channels and what moves over them ────────────────────────────────────
    const surfaces = usages.filter(element => conforms(element, 'AttackSurface'))
        .map(element => ({ element, about: new Set(references(element, 'exposedElement')), by: references(element, 'reachableBy') }));
    const stated = (link: InterfaceBetween, attribute: string) => surfaces
        .filter(({ about }) => [link.id, link.from.portId, link.to.portId, link.from.viaPortId, link.to.viaPortId].some(id => id && about.has(id)))
        .map(({ element }) => element.attributes?.[attribute]).find(value => value === 'true' || value === 'false');
    const data = new Map<string, { element?: MemoElement; name: string; input: boolean; output: boolean; stored: boolean }>();
    const datum = (id: string) => {
        const element = elements[id];
        const entry = data.get(id) ?? { element, name: element ? nameOf(id) : unique(id, id), input: false, output: false, stored: false };
        data.set(id, entry);
        return entry;
    };
    const itemNamed = (item: string, from: string) => resolveName(model, item.split('::').pop(), from, element => element.construct === 'item')?.id ?? item;
    const flows = new Map(model.relationships.filter(link => link.type === 'flow').map(link => [link.id, link]));
    /** What a port carries, and which way: what its reference features name (a topic), else its own items (a payload). */
    const portItems = (port: string): { item: string; way?: string }[] => {
        const { kind, attributes, parameters = [], portSpec } = elements[port];
        const turned = (way: string | undefined) => portSpec?.isConjugated ? ({ in: 'out', out: 'in' } as Record<string, string>)[way ?? ''] ?? way : way;
        const named = referenceFeatures(model, kind).flatMap(feature => resolveReferences(model, attributes?.[feature], port))
            .flatMap(({ element }) => element?.construct === 'item' && !element.isDefinition ? [{ item: element.id, way: portSpec?.direction }] : []);
        return named.length ? named : parameters.map(parameter => ({ item: itemNamed(parameter.type, port), way: turned(parameter.direction ?? portSpec?.direction) }));
    };
    /** The items an interface carries: by the flows over it, else by one of its ports. `ways` is empty where nothing says who sends. */
    const itemsOf = (link: InterfaceBetween): { item: string; ways: ('forward' | 'back')[]; flowId?: string }[] => {
        const ends = [link.from, link.to].map(end => [end.viaPortId, end.portId].filter((id): id is string => !!id && elements[id]?.construct === 'port'));
        const portWay = ends.flatMap((ports, end) => ports.map(port => ({ end, way: elements[port].portSpec?.direction })));
        const ways = (stated: { end: number; way?: string }[]): ('forward' | 'back')[] => {
            const known = stated.find(({ way }) => way === 'in' || way === 'out') ?? stated.find(({ way }) => way === 'inout');
            if (!known) return [];
            return known.way === 'inout' ? ['forward', 'back'] : [(known.way === 'out') === (known.end === 0) ? 'forward' : 'back'];
        };
        const flowing = link.carries.flatMap(({ flowId, item, allocated }) => {
            if (!item) return [];
            const sender = allocated ? undefined : unit(flows.get(flowId)?.sourceId ?? '');
            const way = sender === link.from.ownerId ? ['forward' as const] : sender === link.to.ownerId ? ['back' as const] : ways(portWay);
            return [{ item: itemNamed(item, link.id), ways: way, flowId }];
        });
        if (flowing.length) return flowing;
        for (const [end, ports] of ends.entries()) for (const port of ports) {
            const own = portItems(port);
            if (own.length) return own.map(({ item, way }) => ({ item, ways: ways([{ end, way }, ...portWay]) }));
        }
        return [];
    };
    const exchanges: SpectraExchange[] = [];
    let unknownSide = 0, noItem = 0, noWireless = 0, noEncryption = 0, overNetwork = 0, noSender = 0;
    const channels: { name: string; ports: string[] }[] = [];
    const boundary = new Set<string>(), networks = new Map<string, Set<string>>();
    for (const link of interfacesAmong(model, groupOf)) {
        const from = link.from.ownerId, to = link.to.ownerId;
        if (![from, to].some(inside)) continue;
        if ([from, to].some(id => sideOf(id) === 'unknown' && id !== system)) { unknownSide++; continue; }
        const medium = [from, to].find(isNetwork);
        if (medium) {
            const other = from === medium ? to : from;
            networks.set(medium, (networks.get(medium) ?? new Set()).add(other));
            members.add(other); overNetwork++;
            continue;
        }
        members.add(from).add(to);
        const crosses = inside(from) !== inside(to);
        if (crosses) boundary.add(from).add(to);
        const wireless = stated(link, 'wireless') ?? ([link.from.portId, link.to.portId, link.from.viaPortId, link.to.viaPortId].some(id => id && elements[id] && conforms(elements[id], 'WirelessPort')) ? 'true' : undefined);
        if (!wireless) noWireless++;
        const channel = unique(link.id, link.name.split('::').pop()!, `${nameOf(from)} to ${nameOf(to)}`);
        channels.push({ name: channel, ports: [link.id, link.from.portId, link.to.portId, link.from.viaPortId, link.to.viaPortId].filter(id => id !== undefined) });
        add('Channels', {
            Name: channel, Purpose: link.attributes.shortDescription ?? '', Category: 'Link', isBoundary: yes(crosses), isWireless: wireless ?? '', Units: list([nameOf(from), nameOf(to)]),
            Notes: wireless ? '' : 'Wireless or not: not stated in the model.', Protocol: link.attributes.protocol ?? '',
        });
        const items = itemsOf(link);
        if (!items.length) noItem++;
        const sent = new Map<string, SpectraExchange>();
        for (const { item, ways, flowId } of items) {
            const entry = datum(item);
            if (!ways.length) noSender++;
            // What a flow says about itself holds for what it carries; its link speaks for everything over it.
            const fact = (attribute: string) => (flowId ? flows.get(flowId)?.attributes?.[attribute] : undefined) ?? link.attributes[attribute];
            const encrypted = truth(fact('encryptedInTransit')) ?? truth(stated(link, 'encrypted')), authenticated = truth(fact('authenticated'));
            const classification = fact('dataClassification')?.split('::').pop();
            for (const way of ways) {
                const [sender, receiver] = way === 'forward' ? [from, to] : [to, from];
                const facts = [item, way, encrypted, authenticated, classification].join('|'), same = sent.get(facts);
                if (same) { if (flowId) same.flowIds.push(flowId); continue; }
                const exchange: SpectraExchange = {
                    name: entry.name, flowIds: flowId ? [flowId] : [], linkId: link.id, linkName: channel, fromId: sender, toId: receiver, itemId: item, itemName: entry.name,
                    protocol: link.attributes.protocol || undefined, crossesBoundary: crosses, encrypted, authenticated, classification,
                };
                sent.set(facts, exchange); exchanges.push(exchange);
                if (encrypted === undefined) noEncryption++;
                if (crosses) entry[inside(receiver) ? 'input' : 'output'] = true;
            }
        }
    }
    for (const exchange of exchanges) {
        const { fromId, toId, encrypted, authenticated, crossesBoundary } = exchange;
        const drawn = list(exchange.flowIds.flatMap(id => { const flow = flows.get(id); return (flow?.attributes?.label ?? flow?.shortName ?? '').replace(/;/g, ',') || []; }));
        exchange.name = drawn || `${exchange.itemName} over ${exchange.linkName}`;
        add('Exchanges', {
            From: nameOf(fromId), To: nameOf(toId), Datatype: exchange.itemName, Channel: exchange.linkName, isInternal: yes(!crossesBoundary), isBoundary: yes(crossesBoundary),
            isInput: yes(crossesBoundary && inside(toId)), isEncrypted: encrypted === undefined ? '' : yes(encrypted), Notes: encrypted === undefined ? 'Encrypted or not: not stated in the model.' : '',
            isAuthenticated: authenticated === undefined ? '' : yes(authenticated), 'Data classification': exchange.classification ?? '', Flow: drawn,
        });
    }
    /** Links that stop at the system or a grouping as a whole: nothing says which unit they reach. */
    const portOf = (id: string, end: string | undefined) => readPort(id, end) ?? id;
    const stops = model.relationships.filter(({ type, sourceId, sourceEnd, sourcePortId, targetId, targetEnd, targetPortId }) => {
        if (type !== 'interface' && type !== 'connect') return false;
        const ends = [portOf(sourcePortId ?? sourceId, sourceEnd), portOf(targetPortId ?? targetId, targetEnd)];
        return ends.some(id => sideOf(id) === 'inside') && ends.some(id => elements[id] && !groupOf(id) && !bound.has(id) && wholes(id).some(at => groupings.has(at) || isSubject(at)));
    }).length;
    for (const [medium, on] of networks) {
        const crosses = new Set([...on].map(inside)).size > 1;
        members.delete(medium);
        if (crosses) for (const id of on) boundary.add(id);
        add('Channels', {
            Name: nameOf(medium), Purpose: purpose(medium), Category: terms(elements[medium], 'Channels.Category')[0], isBoundary: yes(crosses), isWireless: '', Units: list([...on].map(nameOf)),
            Notes: 'Wireless or not: not stated in the model.', Protocol: elements[medium].attributes?.protocol ?? '',
        });
    }

    // ── The security items about this system, not another's ───────────────────
    const membership = model.workspaceMembership?.membership ?? {};
    const isInside = new Set(Object.keys(elements).filter(id => sideOf(id) === 'inside'));
    const security = securityItems(model, isInside, id => sideOf(id) === 'outside' && !!membership[id]?.length);

    // ── Who takes part, and who could attack ─────────────────────────────────
    const takesPart = contextRelationTypes(model.registries?.relationships);
    for (const relation of model.relationships) {
        const participant = elements[relation.sourceId];
        if (!participant || !takesPart.has(relation.type.split('::').pop()!.toLowerCase()) || !isSubject(relation.targetId)) continue;
        const [category] = terms(participant, 'Agents.Category');
        if (!category) { const at = unit(participant.id); if (at && at !== system) members.add(at); continue; }
        if (!rows.Agents.some(row => row.Name === nameOf(participant.id))) add('Agents', { Name: nameOf(participant.id), Purpose: purpose(participant.id), Category: category });
    }
    const sources = (type: string, target: string) => relationshipsOfType(model, type).filter(link => link.targetId === target).map(link => link.sourceId);
    const attackers = security.filter(element => terms(element, 'Attackers.Category').length);

    // ── What is stored ───────────────────────────────────────────────────────
    let otherStores = 0;
    for (const store of security.filter(element => conforms(element, 'StoredInformation'))) {
        const items = references(store, 'storedItem'), encrypted = store.attributes?.encryptedAtRest;
        const places = references(store, 'storedIn').map(unit).filter((id): id is string => !!id && inside(id));
        if (!places.length || !items.length) { otherStores++; continue; }
        for (const place of new Set(places)) for (const item of items) {
            members.add(place);
            const entry = datum(item);
            entry.stored = true;
            add('Datastores', {
                Name: unique(`${store.id} ${place} ${item}`, store.name, `${entry.name} in ${nameOf(place)}`), Purpose: purpose(store.id), Unit: nameOf(place), Datatype: entry.name,
                isInternal: 'true', isEncrypted: encrypted ?? '', Notes: encrypted ? '' : 'Encrypted or not: not stated in the model.',
            });
        }
    }

    // ── Controls: what they protect, and the units they make a mechanism of ──
    const traits = new Map<string, string[]>();
    let noTarget = 0;
    const memberOf = (id: string) => { const at = unit(id); return at && members.has(at) ? at : undefined; };
    for (const control of security.filter(element => conforms(element, 'CyberMitigation'))) {
        for (const link of relationshipsOfType(model, 'controlImplementedBy').filter(link => link.sourceId === control.id)) {
            const at = memberOf(link.targetId);
            if (at) traits.set(at, [...(traits.get(at) ?? []), ...terms(control, 'Units.Traits')]);
        }
        const covered = [...new Set(references(control, 'protectedElement').map(memberOf).filter((id): id is string => !!id))];
        if (!covered.length) { noTarget++; continue; }
        const catalog = listed(control.attributes?.controlReference);
        for (const at of covered) for (const name of catalog.length ? catalog : [control.name]) add('Mitigations', {
            MitigationOption: control.name, 'Control Name': name, Kind: 'Unit', 'Mitigated Element': nameOf(at), Notes: catalog.length ? control.attributes?.controlCatalog ?? '' : 'No catalog control stated in the model.',
        });
    }
    for (const actor of attackers) {
        const reached = surfaces.filter(({ by }) => by.includes(actor.id)).flatMap(({ about }) => [...about].map(memberOf)).filter((id): id is string => !!id);
        const threats = sources('attributedToThreatActor', actor.id);
        add('Attackers', {
            Name: nameOf(actor.id), Purpose: purpose(actor.id), Category: terms(actor, 'Attackers.Category')[0], Accesses: list(reached.map(nameOf)),
            MitigatedBy: list(threats.flatMap(threat => sources('mitigates', threat)).filter(id => elements[id]).map(id => elements[id].name.replace(/;/g, ','))),
        });
    }

    // ── The parts of the system, now that every unit is known ────────────────
    const holderOf = (id: string, kind: string) => containers(id).slice(1).find(at => elements[at] && !elements[at].isDefinition && conforms(elements[at], kind));
    const sections = new Set<string>(), subsystems = new Set<string>();
    const everything = conforms(elements[system] ?? { kind: '' } as MemoElement, 'SystemOfSystems');
    for (const id of members) {
        if (id === system && !rows.Exchanges.concat(rows.Channels).some(row => Object.values(row).some(value => value.split('; ').includes(nameOf(system))))) continue;
        const section = everything ? holderOf(id, 'System') : undefined, subsystem = holderOf(id, 'Subsystem');
        if (section) sections.add(section);
        if (subsystem) subsystems.add(subsystem);
        add('Units', {
            Name: nameOf(id), Purpose: purpose(id), Section: section ? unique(`section ${section}`, elements[section].name) : '', Subsystem: subsystem ? unique(`subsystem ${subsystem}`, elements[subsystem].name) : '',
            isInternal: yes(inside(id)), isBoundary: yes(boundary.has(id)), Traits: list([...(elements[id] ? terms(elements[id], 'Units.Traits') : []), ...(traits.get(id) ?? [])]), 'MEMO kind': kindOf(id),
        });
    }
    for (const id of sections) add('Sections', { Name: unique(`section ${id}`, elements[id].name), Purpose: purpose(id), isInternal: yes(inside(id)) });
    for (const id of subsystems) add('Subsystems', { Name: unique(`subsystem ${id}`, elements[id].name), Purpose: purpose(id), isInternal: yes(inside(id)) });
    const exported = new Set(rows.Units.map(row => row.Name));

    // ── Groups of units under the same controls ──────────────────────────────
    const enclosed = security.filter(element => conforms(element, 'TrustBoundary')).map(element => ({
        element, units: [...new Set(references(element, 'enclosedElement').map(unit).filter((id): id is string => !!id && exported.has(nameOf(id))))],
    }));
    gap('Assemblies', enclosed.filter(({ units }) => !units.length).length, 'trust boundary encloses no exported unit', 'trust boundaries enclose no exported unit');
    const shared = (id: string) => enclosed.filter(({ units }) => units.includes(id)).length > 1;
    for (const { element, units } of enclosed) if (units.length) add('Assemblies', {
        Name: nameOf(element.id), Purpose: purpose(element.id), Category: terms(element, 'Assemblies.Category')[0] ?? '', isInternal: yes(units.every(inside)),
        'Nodes unique': list(units.filter(id => !shared(id)).map(nameOf)), 'Nodes shared': list(units.filter(shared).map(nameOf)), Notes: element.attributes?.boundaryType ?? '',
    });

    // ── What the units are made of ───────────────────────────────────────────
    const inventory = new Map(usages.filter(element => conforms(element, 'SBOMEntry')).flatMap(entry => references(entry, 'inventoriedElement').map(id => [id, entry] as const)));
    const partNames = new Map<string, string>();
    const artifact = (element: MemoElement, at: string) => {
        const [category] = terms(element, 'Artifacts.Category');
        if (!category || !exported.has(nameOf(at))) return;
        const entry = inventory.get(element.id), supplier = entry?.attributes?.supplier || element.attributes?.supplier || '';
        if (supplier && !rows.Agents.some(row => row.Name === unique(`supplier ${supplier}`, supplier))) add('Agents', { Name: unique(`supplier ${supplier}`, supplier), Category: 'Supplier' });
        const key = `artifact ${element.id} ${at}`;
        if (names.has(key)) return;
        const partName = unique(key, element.name, element.id === at ? category : nameOf(at));
        partNames.set(element.id, partName);
        add('Artifacts', {
            Name: partName, Purpose: purpose(element.id), Category: category, Unit: nameOf(at),
            Supplier: supplier ? unique(`supplier ${supplier}`, supplier) : '', CPE: entry?.attributes?.cpe ?? '', 'MEMO kind': kindOf(element.id),
        });
    };
    for (const element of usages) if (element.construct === 'part' && sideOf(element.id) === 'inside') { const at = memberOf(element.id); if (at) artifact(element, at); }
    for (const link of relationshipsOfType(model, 'dependsOnSoup')) { const at = memberOf(link.sourceId), used = elements[link.targetId]; if (at && used && inside(at)) artifact(used, at); }

    // ── Functions of the system and its units, and capabilities ─────────────────────────────
    const functions = new Set<string>();
    for (const link of [...relationshipsOfType(model, 'performs'), ...relationshipsOfType(model, 'allocatedTo').map(link => ({ sourceId: link.targetId, targetId: link.sourceId }))]) {
        const performed = elements[link.targetId];
        if (isInside.has(link.sourceId) && performed && conforms(performed, 'MemoFunction')) functions.add(performed.id);
    }
    for (const id of functions) {
        const parent = containers(id)[1];
        add('Functions', { Name: nameOf(id), Purpose: purpose(id), Parent: parent && functions.has(parent) ? nameOf(parent) : '', isSystem: yes(conforms(elements[id], 'SystemFunction')), 'MEMO kind': kindOf(id) });
    }
    const capabilities = usages.filter(element => conforms(element, 'OperationalCapability'));
    for (const { id } of capabilities) if (isInside.has(id)) add('Capabilities', { Name: nameOf(id), Purpose: purpose(id) });
    gap('Capabilities', capabilities.length - rows.Capabilities.length, 'capability is not stated for this system, and is left out', 'capabilities are not stated for this system, and are left out');

    // ── Information, with how much its loss would matter ─────────────────────
    const assets = security.filter(element => conforms(element, 'CybersecurityAsset')).map(element => ({ element, items: references(element, 'protectedItem') }));
    for (const { items } of assets) for (const item of items) datum(item);
    let noNeeds = 0;
    const levels = ['Low', 'Moderate', 'High', 'VeryHigh'];
    for (const [id, { element, name, input, output, stored }] of data) {
        const about = assets.filter(({ items }) => items.includes(id) || (!!element && items.some(item => elements[item]?.isDefinition && conforms(element, elements[item].shortName ?? elements[item].name)))).map(asset => asset.element);
        /** The highest level any asset about it states. */
        const need = (attribute: string | undefined, objective: string) => {
            const found = about.flatMap(asset => [
                ...(attribute ? terms(asset, 'Datatypes.ImpactLevel', attribute) : []),
                ...relationshipsOfType(model, 'hasSecurityProperty').filter(link => link.sourceId === asset.id).map(link => elements[link.targetId])
                    .filter(property => property?.attributes?.objectiveKind?.endsWith(`::${objective}`)).flatMap(property => terms(property, 'Datatypes.ImpactLevel', 'impactLevel')),
            ]);
            return found.sort((a, b) => levels.indexOf(b) - levels.indexOf(a))[0] ?? '';
        };
        const domains = [...new Set(about.flatMap(asset => terms(asset, 'Datatypes.Domain')))];
        const row = {
            Name: name, Purpose: purpose(id), Category: element ? terms(element, 'Datatypes.Category')[0] ?? '' : '', Domain: domains.length === 1 ? domains[0] : '',
            Traits: list([...(element ? terms(element, 'Datatypes.Traits') : []), ...about.flatMap(asset => terms(asset, 'Datatypes.Traits'))]),
            Confidentiality: need('confidentialityNeed', 'confidentiality'), Integrity: need('integrityNeed', 'integrity'), Availability: need('availabilityNeed', 'availability'),
            Privacy: need(undefined, 'privacy'), Safety: need(undefined, 'safety'), isInput: yes(input), isOutput: yes(output), isStored: yes(stored), Notes: 'Whether it is processed: not stated in the export.', 'MEMO kind': kindOf(id),
        };
        if (!row.Confidentiality && !row.Integrity && !row.Availability) noNeeds++;
        add('Datatypes', row);
    }

    // ── What this format has no table for ────────────────────────────────────
    const word = (value: string | undefined) => value?.split('::').pop()?.replace(/'/g, '') ?? '';
    const nameIn = (id: string) => names.get(id) ?? elements[id]?.name.replace(/;/g, ',') ?? [];
    const known = (ids: Iterable<string>) => list([...ids].flatMap(nameIn));
    const own = new Map<string, Set<string>>();
    /** Unique within its own table: nothing else names these rows. */
    const title = (table: SpectraTableName, id: string) => {
        const used = own.get(table) ?? new Set<string>(), base = elements[id].name.replace(/\s*;\s*/g, ', ').replace(/\s+/g, ' ').trim();
        let name = base;
        for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} ${n}`;
        own.set(table, used.add(name.toLowerCase()));
        return name;
    };
    const facts: AssetFacts[] = assets.map(({ element, items: itemIds }) => {
        const holderIds = [...new Set(references(element, 'holder'))], around = holderIds.flatMap(containers);
        return {
            element, holderIds, itemIds: [...new Set(itemIds)], kinds: [...new Set([...holderIds, ...itemIds].map(kindOf).filter(Boolean))],
            boundaryIds: enclosed.filter(({ element: boundary }) => references(boundary, 'enclosedElement').some(id => around.includes(id))).map(({ element: boundary }) => boundary.id),
        };
    });
    const assetNames = new Map(facts.map(({ element: { id } }) => [id, title('Assets', id)]));
    for (const { element: { id, attributes }, holderIds, itemIds, kinds: about, boundaryIds } of facts) add('Assets', {
        Name: assetNames.get(id)!, Purpose: purpose(id), 'Asset kind': word(attributes?.assetKind), Information: known(itemIds), 'Held by': known(holderIds.map(holder => memberOf(holder) ?? holder)),
        'Component kind': list(about), 'Trust zone': known(boundaryIds), Domain: word(attributes?.informationDomain),
        Confidentiality: word(attributes?.confidentialityNeed), Integrity: word(attributes?.integrityNeed), Availability: word(attributes?.availabilityNeed),
    });
    for (const { element: { id, attributes }, about, by } of surfaces.filter(({ element }) => security.includes(element))) add('EntryPoints', {
        Name: title('EntryPoints', id), Purpose: purpose(id), Units: list([...about].flatMap(at => memberOf(at) ?? []).map(nameOf)), Channels: list(channels.filter(({ ports }) => ports.some(port => about.has(port))).map(({ name }) => name)),
        Exposure: attributes?.exposureLevel ?? '', 'Reached by': known(by), Wireless: attributes?.wireless ?? '', Encrypted: attributes?.encrypted ?? '',
    });
    for (const { id, attributes } of security.filter(element => conforms(element, 'Threat'))) add('Threats', {
        Name: title('Threats', id), Purpose: purpose(id), Categories: list(listed(attributes?.threatCategory).map(word)), Threatens: list(sources('threatenedBy', id).flatMap(asset => assetNames.get(asset) ?? [])),
        Attacker: known(relationshipsOfType(model, 'attributedToThreatActor').filter(link => link.sourceId === id).map(link => link.targetId)), 'Mitigated by': known(sources('mitigates', id)),
    });
    const decisions = vulnerabilityTriage(model);
    for (const element of security.filter(element => conforms(element, 'Vulnerability'))) {
        const { cve, cwes, score, vector } = vulnerabilityFacts(element);
        add('Vulnerabilities', {
            Name: title('Vulnerabilities', element.id), Purpose: purpose(element.id), CVE: cve ?? '', CWE: list(cwes), 'CVSS score': score === undefined ? '' : String(score), 'CVSS vector': vector ?? '',
            Affects: list(references(element, 'affectedElement').flatMap(id => partNames.get(id) ?? nameIn(memberOf(id) ?? id))),
            Decisions: list(decisions.flatMap(({ vulnerability, softwareId, current }) => vulnerability.id === element.id && current ? [`${(softwareId && elements[softwareId]?.name) ?? 'Not said for which software'}: ${current.status}`.replace(/;/g, ',')] : [])),
        });
    }

    // ── What could not be said ───────────────────────────────────────────────
    if (!assessed.size) gaps.push({ table: 'Units', text: 'The scope names no assessed units, so every outermost part is a unit, on every layer. Name them in a security assessment scope to avoid counting one thing twice.' });
    const unnamed = rows.Units.filter(row => row.isInternal === 'true').length - [...assessed].length;
    if (assessed.size) gap('Units', Math.max(0, unnamed), 'unit inside the system is linked but not named in the scope', 'units inside the system are linked but not named in the scope');
    gap('Artifacts', rows.Artifacts.filter(row => !row.CPE).length, 'artifact has no CPE', 'artifacts have no CPE');
    gap('Datatypes', noNeeds, 'datatype has no protection need', 'datatypes have no protection need');
    if (!rows.Datastores.length) gaps.push({ table: 'Datastores', text: 'No stored information is modeled for this system.' });
    gap('Datastores', otherStores, 'stored information element is not in this system, or names no item', 'stored information elements are not in this system, or name no item');
    gap('Channels', unknownSide, 'link reaches an element that no system holds, and is left out', 'links reach an element that no system holds, and are left out');
    gap('Channels', noWireless, 'link does not say whether it is wireless', 'links do not say whether they are wireless');
    gap('Exchanges', noItem, 'link names no item it carries', 'links name no item they carry');
    gap('Channels', stops, 'link stops at the system or a group of parts, not at a unit, and is left out', 'links stop at the system or a group of parts, not at a unit, and are left out');
    gap('Exchanges', noSender, 'item has no stated sender, and its exchange is left out', 'items have no stated sender, and their exchanges are left out');
    gap('Exchanges', overNetwork, 'link goes over a shared network, which does not say who sends to whom', 'links go over a shared network, which does not say who sends to whom');
    gap('Exchanges', noEncryption, 'exchange does not say whether it is encrypted', 'exchanges do not say whether they are encrypted');
    gap('Mitigations', noTarget, 'mitigation protects no exported unit', 'mitigations protect no exported unit');
    const tables: SpectraTable[] = Object.keys(rows).map(name => {
        const fields = mapping.filter(field => field.table === name);
        return { name, title: `SPECTRA ${name} for system ${subject}`, columns: fields.map(field => field.column), rows: rows[name], ...(fields.every(field => field.added) ? { added: true } : {}) };
    });
    const empty = tables.filter(({ name }) => ![...filled].some(field => field.startsWith(`${name}.`)));
    if (empty.length) gaps.push({ table: empty[0].name, text: `Not exported at all: ${empty.map(({ name }) => name).join(', ')}.` });
    return { system: subject, gaps, tables, exchanges, assets: facts, blank: mapping.filter(field => field.blankReason) };
}

/** The values of an attribute that can hold several: `(a, b)`. */
export const listed = (value: string | undefined) => (value ?? '').replace(/^\((.*)\)$/, '$1').split(',').map(item => item.trim().replace(/^"|"$/g, '')).filter(Boolean);
