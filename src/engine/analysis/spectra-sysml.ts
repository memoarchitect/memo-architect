// ─── SPECTRA tables as a MEMO model ──────────────────────────────────────────
//
// The one writer for both ways: an export writes the tables made from a model, an import the tables read from a file.
// Every row becomes MEMO's own element: a unit is a part, a link an interface between ports, and what moves over it a
// native flow. The mapping in the ontology (`ExchangeField`, `ExchangeTerm`) says which kind a table and a word stand
// for. Nothing is guessed: what cannot be written is listed in `left`, and so is every value no element takes.
//
// An import also gets the model it goes into. An element that is already there is referred to, never declared again.
// ─────────────────────────────────────────────────────────────────────────────

import type { KindDefinitionDTO, MemoElement, MemoModelDTO } from '@memoarchitect/tools';
import { indexKinds, kindConformsTo, textualName } from '@memoarchitect/tools/browser';
import { spectraProblems } from './spectra-check.js';
import { spectraMapping, spectraTerms, type SpectraTable } from './spectra.js';

export interface SpectraModelText {
    sysml: string;
    /** What the text does not hold, by table. */
    left: { table: string; text: string }[];
    /** Elements the model already has, by the name in the tables. */
    existing: { table: string; name: string; id: string }[];
    /** How many elements and links the text declares. */
    declared: number;
}

type Row = Record<string, string>;
interface Kind { name: string; values: Map<string, string> }

export function spectraSysml(
    source: { system: string; tables: readonly SpectraTable[] },
    kinds: readonly KindDefinitionDTO[],
    { packageName, comments = [], model }: { packageName?: string; comments?: readonly string[]; model?: MemoModelDTO } = {},
): SpectraModelText {
    const registry = indexKinds([...kinds]), mapping = spectraMapping(kinds);
    const conforms = (kind: string, base: string) => kindConformsTo(kind, base, registry);
    const left: SpectraModelText['left'] = [], existing: SpectraModelText['existing'] = [];
    let declared = 0;

    // ── Reading: a value nobody asks for is reported, not lost ───────────────
    const asked = new Set<string>();
    const rows = (table: string) => source.tables.find(({ name }) => name === table)?.rows ?? [];
    const linked = (table: string) => rows(table).length > 0;
    const cell = (table: string, row: Row, column: string) => { asked.add(`${table}.${column}`); return (row[column] ?? '').trim(); };
    const cells = (table: string, row: Row, column: string) => [...new Set(cell(table, row, column).split(';').map(item => item.trim()).filter(Boolean))];
    const counted = new Map<string, { table: string; count: number; say: (count: number) => string }>();
    const leave = (table: string, key: string, say: (count: number) => string) => {
        const entry = counted.get(`${table} ${key}`) ?? { table, count: 0, say };
        entry.count++; counted.set(`${table} ${key}`, entry);
    };

    // ── What a word stands for ───────────────────────────────────────────────
    /** The attribute of a kind that holds values of an enumeration. */
    const attributeFor = (kind: string, value: string) => {
        const type = value.split('::')[0];
        for (let at = registry.get(kind); at; at = at.superType ? registry.get(at.superType) : undefined) {
            const found = at.attributes?.find(attribute => attribute.type?.split('::').pop() === type);
            if (found) return found.name;
        }
        return undefined;
    };
    const values = (kind: string, attribute: string) => {
        for (let at = registry.get(kind); at; at = at.superType ? registry.get(at.superType) : undefined) {
            const type = at.attributes?.find(({ name }) => name === attribute)?.type?.split('::').pop();
            if (type) return type;
        }
        return undefined;
    };
    /** The kind, and the value it needs, that a word of a column means: of `kind` when that is known. */
    const meaning = (column: string, word: string, base: string, kind?: string) => {
        const fits = kinds.filter(({ name }) => kind ? conforms(kind, name) : conforms(name, base))
            .flatMap(({ name, ...rest }) => spectraTerms({ name, ...rest }, column).filter(({ value }) => value === word).map(term => ({ kind: name, when: term.when, preferred: term.importDefault })));
        return fits.length === 1 ? fits[0] : fits.find(({ preferred }) => preferred);
    };
    const importedKind = (table: string) => mapping.find(field => field.table === table && field.importedKind)?.importedKind ?? '';
    /** The kind of a row: the one it names, else what its words say, else what the mapping makes of the table. */
    const kindOf = (table: string, row: Row, columns: readonly string[], base: string, also = ''): Kind => {
        const named = cell(table, row, 'MEMO kind'), usual = importedKind(table), result: Kind = { name: usual, values: new Map() };
        const known = named && registry.get(named) && registry.get(named)!.construct === registry.get(usual || base)?.construct ? named : undefined;
        if (named && !known) leave(table, 'kind', count => `${count} of the MEMO kinds named are not in this ontology`);
        if (known) result.name = known;
        let decided = !!known;
        for (const column of columns) for (const word of cells(table, row, column)) {
            const means = meaning(`${table}.${column}`, word, base, known) ?? (decided ? undefined : meaning(`${table}.${column}`, word, base));
            if (!means) {
                if (!also || !meaning(`${table}.${column}`, word, also)) leave(table, `${column} ${word}`, count => `"${word}" in ${column} fits no MEMO kind, or several (${count} ${count === 1 ? 'row' : 'rows'})`);
                continue;
            }
            if (!decided && conforms(means.kind, base) && !conforms(result.name, means.kind)) { result.name = means.kind; decided = true; }
            if (!means.when || !conforms(result.name, means.kind)) continue;
            const attribute = attributeFor(result.name, means.when);
            if (attribute) result.values.set(attribute, means.when);
        }
        return result;
    };

    // ── Names ────────────────────────────────────────────────────────────────
    const taken = new Set<string>();
    const tidy = (name: string) => {
        const words = name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').split(/[^A-Za-z0-9]+/).filter(Boolean);
        const joined = words.map((word, index) => index ? word[0].toUpperCase() + word.slice(1) : /^[A-Z0-9]+$/.test(word) ? word.toLowerCase() : word[0].toLowerCase() + word.slice(1)).join('');
        return /^[0-9]/.test(joined) ? `n${joined}` : joined || 'unnamed';
    };
    /** A name nothing else in the file has. One that is already a plain name stays as it is. */
    const own = (wanted: string) => {
        const base = /^[A-Za-z_]\w*$/.test(wanted) ? wanted : tidy(wanted);
        let name = base;
        for (let n = 2; taken.has(name); n++) name = `${base}${n}`;
        taken.add(name);
        return name;
    };
    const text = (value: string) => JSON.stringify(value.replace(/\s+/g, ' ').trim());
    const several = (paths: readonly string[]) => paths.length === 1 ? paths[0] : `(${paths.join(', ')})`;
    const identity = (declaredName: string, name: string, about = '') => {
        const members = [declaredName !== name && `:>> label = ${text(name)};`, about && `:>> shortDescription = ${text(about)};`].filter(Boolean);
        return members.length ? `@MemoIdentity { ${members.join(' ')} }` : '';
    };
    const doc = (purpose: string) => purpose ? `doc /* ${purpose.replace(/\*\//g, '* /').replace(/\s*\r?\n\s*/g, '\n * ')} */` : '';
    const attribute = (name: string, value: string) => value ? `attribute :>> ${name} = ${value};` : '';
    /** One of MEMO's own words, as the value of an attribute of a kind. */
    const enumValue = (kind: string, name: string, word: string) => { const type = values(kind, name); return word && type ? `${type}::${textualName(word)}` : ''; };
    const yesNo = (value: string) => /^(true|false)$/i.test(value) ? value.toLowerCase() : '';
    const reference = (name: string, paths: readonly string[]) => paths.length ? `ref :>> ${name} = ${several(paths)};` : '';

    // ── What the model already has ───────────────────────────────────────────
    const byName = new Map<string, MemoElement[]>(), definitions = new Map<string, MemoElement>();
    for (const element of Object.values(model?.elements ?? {})) if (element.isDefinition) definitions.set(element.name.toLowerCase(), element);
    else {
        for (const name of new Set([element.name, element.shortName].filter(Boolean).map(name => name!.toLowerCase()))) byName.set(name, [...(byName.get(name) ?? []), element]);
    }
    const modelKinds = indexKinds(model?.registries?.kinds ?? [...kinds]);
    /** The path of an element of the model with this name and a kind that fits. */
    const already = (table: string, name: string, base: string): string | undefined => {
        const found = (byName.get(name.toLowerCase()) ?? []).filter(element => kindConformsTo(element.kind, base, modelKinds));
        if (found.length > 1) leave(table, `twice ${name}`, () => `"${name}" fits ${found.length} elements of the model, so it is declared new`);
        if (!found.length && definitions.has(name.toLowerCase()) && kindConformsTo(definitions.get(name.toLowerCase())!.kind, base, modelKinds)) leave(table, `definition ${name}`, () => `"${name}" is only a definition in the model, so a new element is declared beside it`);
        if (found.length !== 1) return undefined;
        // Its kind is the model's own.
        asked.add(`${table}.MEMO kind`);
        existing.push({ table, name, id: found[0].id });
        return found[0].id.split('::').map(textualName).join('::');
    };

    // ── The text, block by block ─────────────────────────────────────────────
    interface Node { head: string; members: string[]; children: Node[] }
    const node = (head: string, members: readonly string[] = []): Node => { declared++; return { head, members: members.filter(Boolean), children: [] }; };
    const print = ({ head, members, children }: Node, pad: string): string[] => members.length + children.length
        ? [`${pad}${head} {`, ...members.flatMap(member => member.split('\n').map(line => `${pad}    ${line}`)), ...children.flatMap(child => print(child, `${pad}    `)), `${pad}}`] : [`${pad}${head};`];
    const imports = new Set<string>();
    /** The kind to type an element by: the nearest one of the core ontology, with the package that declares it. */
    const typedBy = (kind: string) => {
        let at = registry.get(kind);
        while (at && (at.extension || at.origin === 'project')) at = at.superType ? registry.get(at.superType) : undefined;
        if (at?.namespace?.length) imports.add(`memo_${at.namespace.join('_')}`);
        return at?.name ?? kind;
    };
    const typed = (word: string, name: string, kind: string) => `${word} ${textualName(name)}${kind ? ` : ${typedBy(kind)}` : ''}`;
    const packageTitle = own(packageName ?? `${source.system} assessment`), information = own('information');
    const top: Node[] = [], items: Node[] = [], links: string[] = [], security: Node[] = [];

    // ── What moves ───────────────────────────────────────────────────────────
    const itemPath = new Map<string, string>(), itemName = new Map<string, string>();
    for (const row of rows('Datatypes')) {
        const name = cell('Datatypes', row, 'Name');
        if (!name) continue;
        const found = already('Datatypes', name, 'MemoItem');
        const kind = kindOf('Datatypes', row, ['Category', 'Traits'], 'MemoItem', 'CybersecurityAsset');
        const id = found ? found.split('::').pop()!.replace(/'/g, '') : own(name);
        itemName.set(name, id);
        itemPath.set(name, found ?? `${information}::${textualName(id)}`);
        if (!found) items.push(node(typed('item', id, kind.name), [identity(id, name), doc(cell('Datatypes', row, 'Purpose')), ...[...kind.values].map(([key, value]) => attribute(key, value))]));
    }

    // ── The system, its groupings and its units ──────────────────────────────
    const unitRows = rows('Units'), sections = rows('Sections'), subsystems = rows('Subsystems');
    const inside = (table: string, row: Row) => yesNo(cell(table, row, 'isInternal')) !== 'false';
    const systemRow = unitRows.find(row => row.Name === source.system);
    const systemFound = already('Units', source.system, 'MemoPart');
    const systemName = systemFound ? '' : own(source.system);
    const systemPath = systemFound ?? textualName(systemName);
    const system = node(typed('part', systemName, systemRow ? kindOf('Units', systemRow, ['Traits'], 'MemoPart', 'CyberMitigation').name : sections.length ? 'SystemOfSystems' : 'System'),
        [identity(systemName, source.system), doc(systemRow ? cell('Units', systemRow, 'Purpose') : '')]);
    if (!systemFound) top.push(system); else declared--;
    const place = (parent: { node?: Node; path: string } | undefined, child: Node, id: string) => {
        if (parent?.node) { parent.node.children.push(child); return `${parent.path}.${textualName(id)}`; }
        top.push(child);
        return textualName(id);
    };
    const whole = systemFound ? undefined : { node: system, path: systemPath };
    const groups = new Map<string, { node?: Node; path: string }>();
    for (const [table, list, column] of [['Sections', sections, 'Section'], ['Subsystems', subsystems, 'Subsystem']] as const) for (const row of list) {
        const name = cell(table, row, 'Name'), within = table === 'Subsystems' ? unitRows.find(unit => unit[column] === name && unit.Section)?.Section : undefined;
        const found = already(table, name, importedKind(table));
        if (found) { groups.set(`${table} ${name}`, { path: found }); continue; }
        const id = own(name), child = node(typed('part', id, importedKind(table)), [identity(id, name), doc(cell(table, row, 'Purpose'))]);
        const parent = inside(table, row) ? groups.get(`Sections ${within}`) ?? whole : undefined;
        groups.set(`${table} ${name}`, { node: child, path: place(parent, child, id) });
    }
    interface Unit { node?: Node; path: string; inside: boolean; ports: Map<string, { kind: string; items: Map<string, Set<string>> }> }
    const units = new Map<string, Unit>();
    const mechanisms: { word: string; unit: string }[] = [];
    for (const row of unitRows) {
        const name = cell('Units', row, 'Name');
        if (!name) continue;
        const within = inside('Units', row), section = cell('Units', row, 'Section'), subsystem = cell('Units', row, 'Subsystem');
        for (const word of cells('Units', row, 'Traits')) if (!meaning('Units.Traits', word, 'MemoPart', row['MEMO kind'] || undefined) && meaning('Units.Traits', word, 'CyberMitigation')) mechanisms.push({ word, unit: name });
        if (row === systemRow) { units.set(name, { node: systemFound ? undefined : system, path: systemPath, inside: true, ports: new Map() }); continue; }
        const found = already('Units', name, 'MemoPart');
        if (found) { units.set(name, { path: found, inside: within, ports: new Map() }); continue; }
        const kind = kindOf('Units', row, ['Traits'], 'MemoPart', 'CyberMitigation'), id = own(name);
        const child = node(typed('part', id, kind.name), [identity(id, name), doc(cell('Units', row, 'Purpose')), ...[...kind.values].map(([key, value]) => attribute(key, value))]);
        const parent = groups.get(`Subsystems ${subsystem}`) ?? groups.get(`Sections ${section}`) ?? (within ? whole : undefined);
        if (within && !parent?.node) leave('Units', 'loose', count => `${count} new ${count === 1 ? 'unit is' : 'units are'} inside a system the model already has: declared beside it, to be moved into it`);
        units.set(name, { node: child, path: place(parent, child, id), inside: within, ports: new Map() });
    }

    // ── Links, and the flows over them ───────────────────────────────────────
    const channels = new Map<string, { path: string; ports: string[] }>(), loose: string[] = [];
    const existingLinks = new Set((model?.relationships ?? []).filter(({ type }) => type === 'interface').flatMap(link => [link.attributes?.label, link.shortName]).filter(Boolean).map(name => name!.toLowerCase()));
    const portOf = (unit: Unit, port: string, kind = '') => { const found = unit.ports.get(port) ?? { kind, items: new Map() }; unit.ports.set(port, found); return found; };
    const exchangeRows = rows('Exchanges');
    for (const row of rows('Channels')) {
        const name = cell('Channels', row, 'Name'), ends = cells('Channels', row, 'Units'), purpose = cell('Channels', row, 'Purpose'), protocol = cell('Channels', row, 'Protocol');
        const wireless = yesNo(cell('Channels', row, 'isWireless')), category = cell('Channels', row, 'Category'), means = category && meaning('Channels.Category', category, 'MemoPart');
        const joined = ends.flatMap(end => { const unit = units.get(end); return unit ? [{ end, unit }] : []; });
        if (wireless === 'false' && !linked('EntryPoints')) leave('Channels', 'wired', count => `${count} ${count === 1 ? 'link says it is' : 'links say they are'} not wireless: MEMO states that only on a confirmed entry point`);
        if (existingLinks.has(name.toLowerCase())) { existing.push({ table: 'Channels', name, id: name }); continue; }
        if (joined.some(({ unit }) => !unit.node)) { leave('Channels', 'existing end', count => `${count} ${count === 1 ? 'link reaches a unit' : 'links reach units'} the model already has: an import adds no port to it, so ${count === 1 ? 'it is' : 'they are'} left out with what moves over ${count === 1 ? 'it' : 'them'}`); continue; }
        if (means && conforms(means.kind, 'NetworkMedium')) {
            const id = own(name), network = node(typed('part', id, means.kind), [identity(id, name), doc(purpose), ...joined.map(({ end }) => `port ${textualName(tidy(end))};`)]);
            const path = place(joined.some(({ unit }) => unit.inside) ? whole : undefined, network, id);
            if (path === textualName(id)) loose.push(path);
            for (const { end, unit } of joined) {
                portOf(unit, id);
                links.push(`interface ${textualName(own(`${id} to ${end}`))} : MemoInterface connect ${unit.path}.${textualName(id)} to ${path}.${textualName(tidy(end))};`);
                declared++;
            }
            if (protocol) leave('Channels', 'network protocol', count => `${count} ${count === 1 ? 'network names' : 'networks name'} a protocol, which MEMO states on a link`);
            continue;
        }
        if (joined.length !== 2 || ends.length !== 2) { leave('Channels', 'ends', count => `${count} ${count === 1 ? 'link does' : 'links do'} not join exactly two units of the file, and ${count === 1 ? 'is' : 'are'} left out with what moves over ${count === 1 ? 'it' : 'them'}`); continue; }
        const first = exchangeRows.find(exchange => exchange.Channel === name);
        if (first && first.From === joined[1].end) joined.reverse();
        const id = own(name);
        for (const { unit } of joined) portOf(unit, id, wireless === 'true' ? 'WirelessPort' : '');
        const members = [identity(id, name, purpose), protocol && `attribute :>> protocol = ${text(protocol)};`].filter(Boolean);
        links.push(`interface ${textualName(id)} : MemoInterface connect ${joined.map(({ unit }) => `${unit.path}.${textualName(id)}`).join(' to ')}${members.length ? ` { ${members.join(' ')} }` : ';'}`);
        channels.set(name, { path: id, ports: joined.filter(({ unit }) => unit.inside).map(({ unit }) => `${unit.path}.${textualName(id)}`) });
        declared++;
    }
    for (const row of exchangeRows) {
        const from = units.get(cell('Exchanges', row, 'From')), to = units.get(cell('Exchanges', row, 'To')), item = cell('Exchanges', row, 'Datatype'), channel = channels.get(cell('Exchanges', row, 'Channel'))?.path;
        const encrypted = yesNo(cell('Exchanges', row, 'isEncrypted')), authenticated = yesNo(cell('Exchanges', row, 'isAuthenticated')), classification = cell('Exchanges', row, 'Data classification');
        const [name] = cells('Exchanges', row, 'Flow');
        if (!from || !to || !channel || !itemName.has(item)) { leave('Exchanges', 'link', count => `${count} ${count === 1 ? 'exchange has' : 'exchanges have'} no link of the file to run over, or no unit or datatype of that name, and ${count === 1 ? 'is' : 'are'} left out`); continue; }
        const id = itemName.get(item)!;
        for (const [unit, way] of [[from, 'out'], [to, 'in']] as const) { const port = portOf(unit, channel); port.items.set(item, (port.items.get(item) ?? new Set()).add(way)); }
        const facts = [
            classification && `:>> dataClassification = ${enumValue('SpectraFlowAssertion', 'dataClassification', classification) || `SpectraDataClassificationKind::${textualName(classification)}`};`,
            encrypted && `:>> encryptedInTransit = ${encrypted};`, authenticated && `:>> authenticated = ${authenticated};`,
        ].filter(Boolean);
        const flow = name ? own(name) : '', about = name ? identity(flow, name) : '';
        const members = [about, facts.length ? `@SpectraFlowAssertion { ${facts.join(' ')} }` : ''].filter(Boolean);
        links.push(`flow${flow ? ` ${textualName(flow)}` : ''} : LogicalTransfer from ${from.path}.${textualName(channel)}.${textualName(id)} to ${to.path}.${textualName(channel)}.${textualName(id)}${members.length ? ` { ${members.join(' ')} }` : ';'}`);
        declared++;
    }
    for (const { node: unit, ports } of units.values()) for (const [port, { kind, items: carried }] of ports) {
        if (!unit) continue;
        unit.children.push({ head: `${typed('port', port, kind)}`, children: [], members: [...carried].map(([item, ways]) => `${ways.size > 1 ? 'inout' : [...ways][0]} item ${textualName(itemName.get(item)!)} :> ${itemPath.get(item)};`) });
    }

    // A unit outside that nothing is linked to is there because it takes part in what the system does.
    for (const [name, { node: unit, path, inside: within, ports }] of units) if (unit && !within && !ports.size && !rows('Channels').some(row => row.Units?.split(';').some(end => end.trim() === name))) {
        links.push(`connection : InteractsInContext connect ${path} to ${systemPath};`);
        declared++;
    }

    // ── What the units are made of, and what the system does ─────────────────
    const suppliers = new Set<string>(), partPaths = new Map([...units].map(([name, { path }]) => [name, path]));
    for (const row of rows('Artifacts')) {
        const name = cell('Artifacts', row, 'Name'), at = units.get(cell('Artifacts', row, 'Unit')), supplier = cell('Artifacts', row, 'Supplier'), cpe = cell('Artifacts', row, 'CPE');
        const kind = kindOf('Artifacts', row, ['Category'], 'MemoPart');
        const unitRow = unitRows.find(unit => unit.Name === row.Unit);
        if (supplier) suppliers.add(supplier);
        // A unit whose own kind has a word in this column is listed as its own artifact.
        const itself = !!unitRow?.['MEMO kind'] && unitRow['MEMO kind'] === kind.name && name === `${row.Unit} (${row.Category})`;
        const found = itself ? at?.path : already('Artifacts', name, kind.name || 'MemoPart');
        if (!found && !at?.node) { leave('Artifacts', 'unit', count => `${count} ${count === 1 ? 'artifact is' : 'artifacts are'} in no new unit of the file, and ${count === 1 ? 'is' : 'are'} left out`); continue; }
        if (!found && !kind.name) { leave('Artifacts', 'kind', count => `${count} ${count === 1 ? 'artifact says' : 'artifacts say'} nothing that tells its MEMO kind, and ${count === 1 ? 'is' : 'are'} left out`); continue; }
        const id = found ? '' : own(name);
        if (!found) at!.node!.children.push(node(typed('part', id, kind.name), [identity(id, name), doc(cell('Artifacts', row, 'Purpose')), ...[...kind.values].map(([key, value]) => attribute(key, value))]));
        const path = found ?? `${at!.path}.${textualName(id)}`;
        partPaths.set(name, path);
        if (!supplier && !cpe) continue;
        if (!conforms(kind.name, 'SoftwareElement')) { leave('Artifacts', 'bill', count => `${count} ${count === 1 ? 'artifact that is' : 'artifacts that are'} not software ${count === 1 ? 'has' : 'have'} a supplier or CPE: MEMO's bill of materials entry is for software`); continue; }
        security.push(node(typed('part', own(`${name} bill entry`), 'SBOMEntry'), [`attribute :>> componentName = ${text(name)};`, supplier && `attribute :>> supplier = ${text(supplier)};`, cpe && `attribute :>> cpe = ${text(cpe)};`, reference('inventoriedElement', [path])]));
    }
    const functions = new Map<string, { node: Node; path: string }>();
    const functionRows = [...rows('Functions')];
    for (let before = -1; functionRows.length && before !== functionRows.length;) {
        before = functionRows.length;
        for (const row of [...functionRows]) {
            const name = cell('Functions', row, 'Name'), parentName = cell('Functions', row, 'Parent'), parent = functions.get(parentName);
            if (parentName && !parent && functionRows.some(other => other.Name === parentName)) continue;
            functionRows.splice(functionRows.indexOf(row), 1);
            if (already('Functions', name, 'MemoFunction')) continue;
            const named = kindOf('Functions', row, [], 'MemoFunction').name, ofSystem = yesNo(cell('Functions', row, 'isSystem')), kind = row['MEMO kind'] || ofSystem !== 'false' ? named : 'ComponentFunction';
            const id = own(name), child = node(typed('action', id, kind), [identity(id, name), doc(cell('Functions', row, 'Purpose'))]);
            const path = place(parent, child, id);
            functions.set(name, { node: child, path });
            links.push(`allocate ${path} to ${systemPath};`);
        }
    }
    if (functions.size) leave('Functions', 'unit', () => 'The format does not say which unit performs a function: each is allocated to the system as a whole');
    for (const row of rows('Capabilities')) {
        const name = cell('Capabilities', row, 'Name');
        if (already('Capabilities', name, 'OperationalCapability')) continue;
        const id = own(name);
        place(whole, node(typed('part', id, importedKind('Capabilities')), [identity(id, name), doc(cell('Capabilities', row, 'Purpose'))]), id);
    }

    // ── People, and who could attack ─────────────────────────────────────────
    const parties = new Map<string, string>();
    for (const row of rows('Agents')) {
        const name = cell('Agents', row, 'Name'), category = cell('Agents', row, 'Category');
        if (suppliers.has(name)) continue;
        const found = already('Agents', name, 'MemoPart');
        if (found) { parties.set(name, found); continue; }
        if (category && !meaning('Agents.Category', category, 'MemoPart')) { leave('Agents', category, count => `${count} ${count === 1 ? 'agent' : 'agents'} of the category "${category}" ${count === 1 ? 'is' : 'are'} left out: no MEMO kind has that word`); continue; }
        const kind = kindOf('Agents', row, ['Category'], 'MemoPart'), id = own(name);
        top.push(node(typed('part', id, kind.name), [identity(id, name), doc(cell('Agents', row, 'Purpose'))]));
        parties.set(name, textualName(id));
        links.push(`connection : InteractsInContext connect ${textualName(id)} to ${systemPath};`);
    }
    for (const row of rows('Attackers')) {
        const name = cell('Attackers', row, 'Name'), found = already('Attackers', name, 'ThreatActor');
        if (cell('Attackers', row, 'Accesses') && !linked('EntryPoints')) leave('Attackers', 'access', count => `${count} ${count === 1 ? 'attacker says' : 'attackers say'} which units it can reach: MEMO states that on a confirmed entry point, which is a decision of the team`);
        if (cell('Attackers', row, 'MitigatedBy') && !linked('Threats')) leave('Attackers', 'mitigation', count => `${count} ${count === 1 ? 'attacker names' : 'attackers name'} mitigations: MEMO links a mitigation to a threat, and the file has none`);
        if (found) { parties.set(name, found); continue; }
        const kind = kindOf('Attackers', row, ['Category'], 'MemoPart'), id = own(name);
        security.push(node(typed('part', id, kind.name), [identity(id, name), doc(cell('Attackers', row, 'Purpose'))]));
        parties.set(name, textualName(id));
        if (!linked('Threats')) leave('Attackers', 'loose', count => `${count} ${count === 1 ? 'attacker is' : 'attackers are'} not tied to the system yet: MEMO ties one through a threat`);
    }

    // ── The boundary, and what is worth protecting ───────────────────────────
    const paths = (table: string, names: readonly string[], of: ReadonlyMap<string, string>) => names.flatMap(name => {
        const path = of.get(name);
        if (!path) leave(table, `name ${name}`, () => `"${name}" is not in the file or the model`);
        return path ?? [];
    });
    const unitPaths = new Map([...units].map(([name, { path }]) => [name, path]));
    const add = (table: string, name: string, kind: string, members: readonly string[]): string => {
        const found = already(table, name, kind);
        if (found) return found;
        const id = own(name), word = registry.get(kind)?.construct?.replace(/ def$/, '') ?? 'part';
        security.push(node(typed(word, id, kind), [identity(id, name), ...members]));
        return textualName(id);
    };
    const insideUnits = [...units].filter(([name, unit]) => unit.inside && name !== source.system).map(([, { path }]) => path), outsideUnits = [...units.values()].filter(unit => !unit.inside).map(({ path }) => path);
    if (units.size) security.push(node(typed('part', own('assessment scope'), 'SecurityAssessmentScope'), [reference('assessedSystem', [systemPath]), reference('assessedUnit', insideUnits), reference('outsideElement', [...outsideUnits, ...loose])]));
    for (const row of rows('Assemblies')) {
        const name = cell('Assemblies', row, 'Name'), kind = kindOf('Assemblies', row, ['Category'], 'MemoPart').name;
        const enclosed = paths('Assemblies', [...cells('Assemblies', row, 'Nodes unique'), ...cells('Assemblies', row, 'Nodes shared')], unitPaths), type = cell('Assemblies', row, 'Notes');
        add('Assemblies', name, kind, [doc(cell('Assemblies', row, 'Purpose')), type && `attribute :>> boundaryType = ${text(type)};`, reference('enclosedElement', enclosed)]);
    }
    for (const row of rows('Datastores')) add('Datastores', cell('Datastores', row, 'Name'), importedKind('Datastores'), [
        doc(cell('Datastores', row, 'Purpose')), reference('storedItem', paths('Datastores', [cell('Datastores', row, 'Datatype')], itemPath)), reference('storedIn', paths('Datastores', [cell('Datastores', row, 'Unit')], unitPaths)),
        attribute('encryptedAtRest', yesNo(cell('Datastores', row, 'isEncrypted'))),
    ]);

    const assetPaths = new Map<string, string>(), assetOf = new Map<string, string>(), asset = importedKind('Assets') || 'CybersecurityAsset';
    for (const row of rows('Assets')) {
        const about = cells('Assets', row, 'Information'), held = cells('Assets', row, 'Held by').filter(name => units.has(name));
        const path = add('Assets', cell('Assets', row, 'Name'), asset, [
            doc(cell('Assets', row, 'Purpose')), reference('protectedItem', paths('Assets', about, itemPath)), reference('holder', paths('Assets', held, unitPaths)),
            ...([['Asset kind', 'assetKind'], ['Domain', 'informationDomain'], ['Confidentiality', 'confidentialityNeed'], ['Integrity', 'integrityNeed'], ['Availability', 'availabilityNeed']] as const)
                .map(([column, name]) => attribute(name, enumValue(asset, name, cell('Assets', row, column)))),
        ]);
        assetPaths.set(cell('Assets', row, 'Name'), path);
        for (const item of about) if (!assetOf.has(item)) assetOf.set(item, path);
    }
    for (const column of ['Component kind', 'Trust zone']) asked.add(`Assets.${column}`); // Said by the holder and the boundary.
    for (const row of rows('Datatypes')) {
        const name = cell('Datatypes', row, 'Name'), known = assetOf.has(name);
        const level = (column: string, base: string, attributeName: string) => {
            const word = cell('Datatypes', row, column);
            const means = word && kinds.filter(kind => conforms(base, kind.name)).flatMap(kind => spectraTerms(kind, 'Datatypes.ImpactLevel')).find(term => term.value === word && term.when?.startsWith(`${values(base, attributeName)}::`));
            if (word && !means) leave('Datatypes', `${column} ${word}`, count => `"${word}" in ${column} has no MEMO level (${count} ${count === 1 ? 'row' : 'rows'})`);
            return means ? means.when! : '';
        };
        const stated = new Map<string, string>();
        if (!known) {
            for (const [column, key] of [['Confidentiality', 'confidentialityNeed'], ['Integrity', 'integrityNeed'], ['Availability', 'availabilityNeed']] as const) { const value = level(column, asset, key); if (value) stated.set(key, value); }
            for (const column of ['Domain', 'Traits']) for (const word of cells('Datatypes', row, column)) {
                const kind = row['MEMO kind'] || importedKind('Datatypes');
                if (column === 'Traits' && meaning('Datatypes.Traits', word, 'MemoItem', registry.get(kind) ? kind : undefined)) continue;
                const means = meaning(`Datatypes.${column}`, word, asset), key = means?.when && attributeFor(asset, means.when);
                if (key) stated.set(key, means.when!); else if (column === 'Domain') leave('Datatypes', `Domain ${word}`, count => `"${word}" in Domain has no MEMO word (${count} ${count === 1 ? 'row' : 'rows'})`);
            }
        } else for (const column of ['Confidentiality', 'Integrity', 'Availability', 'Domain']) asked.add(`Datatypes.${column}`);
        const properties = (['Privacy', 'Safety'] as const).flatMap(column => { const value = level(column, 'SecurityProperty', 'impactLevel'); return value ? [{ objective: column.toLowerCase(), value }] : []; });
        if (!stated.size && !properties.length || !itemPath.has(name)) continue;
        // The units inside the system that send, receive or store it.
        const holders = [...new Set([...exchangeRows.filter(exchange => exchange.Datatype === name).flatMap(exchange => [exchange.From, exchange.To]), ...rows('Datastores').filter(store => store.Datatype === name).map(store => store.Unit)])]
            .flatMap(unit => units.get(unit)?.inside ? [units.get(unit)!.path] : []);
        if (!known && !holders.length) leave('Datatypes', 'loose', count => `${count} protection ${count === 1 ? 'need is' : 'needs are'} for information that no unit inside the system handles in the file, so nothing ties ${count === 1 ? 'it' : 'them'} to the system yet`);
        const path = assetOf.get(name) ?? add('Assets', `${name} protection`, asset, [reference('protectedItem', [itemPath.get(name)!]), reference('holder', holders), ...[...stated].map(([key, value]) => attribute(key, value))]);
        for (const { objective, value } of properties) {
            const property = add('Datatypes', `${name} ${objective}`, 'SecurityProperty', [attribute('objectiveKind', enumValue('SecurityProperty', 'objectiveKind', objective)), attribute('impactLevel', value)]);
            links.push(`connection : HasSecurityProperty connect ${path} to ${property};`);
        }
    }

    // ── Controls, threats and weaknesses ─────────────────────────────────────
    const mitigations = new Map<string, { controls: Set<string>; catalog: string; units: Set<string> }>();
    for (const row of rows('Mitigations')) {
        const name = cell('Mitigations', row, 'MitigationOption'), control = cell('Mitigations', row, 'Control Name'), catalog = cell('Mitigations', row, 'Notes');
        const entry = mitigations.get(name) ?? { controls: new Set(), catalog: '', units: new Set() };
        const kind = cell('Mitigations', row, 'Kind');
        if (kind && kind !== 'Unit') leave('Mitigations', kind, count => `${count} ${count === 1 ? 'row is' : 'rows are'} about a "${kind}": MEMO states a mitigation for parts, so only units are read`);
        else entry.units.add(cell('Mitigations', row, 'Mitigated Element'));
        // Without a control of a catalog, the format's row repeats the name of the mitigation.
        if (control && control !== name) { entry.controls.add(control); entry.catalog ||= catalog; }
        mitigations.set(name, entry);
    }
    const controlPath = new Map<string, string>(), mitigation = importedKind('Mitigations');
    for (const [name, { controls, catalog, units: covered }] of mitigations) controlPath.set(name, add('Mitigations', name, mitigation, [
        catalog && `attribute :>> controlCatalog = ${text(catalog)};`, controls.size > 0 && `attribute :>> controlReference = ${several([...controls].map(text))};`, reference('protectedElement', paths('Mitigations', [...covered], unitPaths)),
    ].map(member => member || '')));
    for (const { word, unit } of mechanisms) {
        const means = meaning('Units.Traits', word, 'CyberMitigation')!, key = means.when && attributeFor(means.kind, means.when);
        const path = add('Units', `${word} in ${unit}`, means.kind, [key ? attribute(key, means.when!) : '']);
        links.push(`connection : ControlImplementedBy connect ${path} to ${units.get(unit)!.path};`);
    }
    for (const row of rows('Threats')) {
        const categories = cells('Threats', row, 'Categories').map(word => enumValue('Threat', 'threatCategory', word));
        const path = add('Threats', cell('Threats', row, 'Name'), importedKind('Threats'), [doc(cell('Threats', row, 'Purpose')), categories.length ? `attribute :>> threatCategory = ${several(categories)};` : '']);
        for (const threatened of paths('Threats', cells('Threats', row, 'Threatens'), assetPaths)) links.push(`connection : ThreatenedBy connect ${threatened} to ${path};`);
        for (const actor of paths('Threats', cells('Threats', row, 'Attacker'), parties)) links.push(`connection : AttributedToThreatActor connect ${path} to ${actor};`);
        for (const control of paths('Threats', cells('Threats', row, 'Mitigated by'), controlPath)) links.push(`connection : Mitigates connect ${control} to ${path};`);
    }
    for (const row of rows('Vulnerabilities')) {
        const [cve, cwe, score, vector] = ['CVE', 'CWE', 'CVSS score', 'CVSS vector'].map(column => cell('Vulnerabilities', row, column));
        if (cell('Vulnerabilities', row, 'Decisions')) leave('Vulnerabilities', 'decisions', count => `${count} ${count === 1 ? 'vulnerability has' : 'vulnerabilities have'} decisions, which the team records itself`);
        add('Vulnerabilities', cell('Vulnerabilities', row, 'Name'), importedKind('Vulnerabilities'), [
            doc(cell('Vulnerabilities', row, 'Purpose')), cve && `attribute :>> cveReference = ${text(cve)};`, cwe && `attribute :>> cweReference = ${several(cwe.split(';').map(text))};`,
            Number.isFinite(Number(score || NaN)) ? `attribute :>> cvssBaseScore = ${Number(score)};` : '', vector && `attribute :>> cvssVector = ${text(vector)};`, reference('affectedElement', paths('Vulnerabilities', cells('Vulnerabilities', row, 'Affects'), partPaths)),
        ]);
    }
    for (const row of rows('EntryPoints')) {
        const exposure = cell('EntryPoints', row, 'Exposure'), over = cells('EntryPoints', row, 'Channels').flatMap(name => channels.get(name)?.ports ?? []), on = paths('EntryPoints', cells('EntryPoints', row, 'Units'), unitPaths);
        // The ports of its links say most. A unit without one of them is named itself.
        const about = [...over, ...on.filter(path => !over.some(port => port.startsWith(`${path}.`)))];
        if (!about.length) leave('EntryPoints', 'nowhere', count => `${count} entry ${count === 1 ? 'point names' : 'points name'} no unit or link, so nothing ties ${count === 1 ? 'it' : 'them'} to the system yet`);
        add('EntryPoints', cell('EntryPoints', row, 'Name'), importedKind('EntryPoints'), [
            doc(cell('EntryPoints', row, 'Purpose')), reference('exposedElement', about), reference('reachableBy', paths('EntryPoints', cells('EntryPoints', row, 'Reached by'), new Map([...unitPaths, ...parties]))),
            exposure && `attribute :>> exposureLevel = ${text(exposure)};`, attribute('wireless', yesNo(cell('EntryPoints', row, 'Wireless'))), attribute('encrypted', yesNo(cell('EntryPoints', row, 'Encrypted'))),
        ]);
    }

    // ── What was left, and what the file says about itself ───────────────────
    left.push(...[...counted.values()].map(({ table, count, say }) => ({ table, text: say(count) })));
    for (const table of source.tables) for (const column of table.columns) {
        if (asked.has(`${table.name}.${column}`) || column === 'Notes' || CHECKED.has(column)) continue;
        const count = table.rows.filter(row => row[column]?.trim()).length;
        const reason = mapping.find(field => field.table === table.name && field.column === column)?.blankReason;
        if (count) left.push({ table: table.name, text: `${count} ${count === 1 ? 'value' : 'values'} in ${column} not used.${reason ? ` ${reason}` : ''}` });
    }
    left.push(...spectraProblems(source.tables).map(({ table, text: problem }) => ({ table, text: `The file contradicts itself: ${problem}` })));

    const block = (nodes: readonly Node[]) => nodes.flatMap(entry => print(entry, '    '));
    // Not every package of the ontology is re-exported by `memo`.
    const opened = (pad: string) => ['memo', ...[...imports].sort()].map(name => `${pad}private import ${name}::*;`);
    const sysml = [
        ...comments.map(comment => `// ${comment.replace(/\s+/g, ' ')}`), `package ${textualName(packageTitle)} {`, ...opened('    '), '',
        ...(items.length ? [`    package ${textualName(information)} {`, ...opened('        '), ...items.flatMap(entry => print(entry, '        ')), '    }', ''] : []),
        ...block(top), '', ...links.map(link => `    ${link}`), '', ...block(security), '}', '',
    ].join('\n').replace(/\n{3,}/g, '\n\n');
    return { sysml, left, existing, declared };
}

/** Columns that follow from the others. They are compared with the rows, not stored. */
const CHECKED = new Set(['isInternal', 'isBoundary', 'isInput', 'isOutput', 'isStored']);
