import { describe, it, expect } from 'vitest';
import { attackSurface } from '../analysis/attack-surface.js';
import { spectraTables, type SpectraTableName } from '../analysis/spectra.js';
import { exchangeFieldKind } from './spectra-fields.js';
import { spectraProblems } from '../analysis/spectra-check.js';
import type { MemoElement, MemoModelDTO, MemoRelationship } from '../index.js';

const FORMAT = 'SPECTRA CSV 1.0 beta 1';
const element = (id: string, construct: string, kind: string, attributes: Record<string, string> = {}, extra: Partial<MemoElement> = {}): MemoElement => ({
    id, name: id.split('::').pop()!, shortName: id.split('::').pop()!, kind, layer: 'logical', construct, doc: '', attributes, file: 'a.sysml',
    ...(id.includes('::') ? { owner: id.slice(0, id.lastIndexOf('::')) } : {}), ...extra,
} as MemoElement);
const rel = (id: string, type: string, sourceId: string, targetId: string, extra: Partial<MemoRelationship> = {}): MemoRelationship =>
    ({ id, type, sourceId, targetId, sourceEnd: '', targetEnd: '', file: '', ...extra } as MemoRelationship);
const kind = (name: string, construct: string, superType?: string, terms: [column: string, value: string, when?: string][] = [], references: string[] = [], namespace = references.length ? 'memo_cybersecurity' : '') =>
    ({ name, construct, superType, namespace, items: references.map(reference => ({ name: reference, isReference: true })), exchangeTerms: terms.map(([column, value, when]) => ({ format: FORMAT, column, value, when })) });

/** A monitor with an app and a store, joined to a server outside it. */
function model(extra: MemoElement[] = [], links: MemoRelationship[] = []): MemoModelDTO {
    const elements = [
        element('Monitor', 'part', 'System', {}, { isDefinition: true }), element('Server', 'part', 'System', {}, { isDefinition: true }),
        element('monitor', 'part', 'Monitor'), element('server', 'part', 'Server'), element('server::api', 'port', 'NetPort'),
        element('app', 'part', 'Software'), element('app::net', 'port', 'NetPort'), element('app::bus', 'port', 'NetPort'),
        element('store', 'part', 'Software'), element('store::bus', 'port', 'NetPort'),
        element('reading', 'item', 'Reading'), element('command', 'item', 'Reading'),
        element('nurse', 'part', 'User'),
        element('way', 'part', 'AttackSurface', { exposedElement: 'app::net', wireless: 'true', encrypted: 'false' }),
        element('kept', 'part', 'StoredInformation', { storedItem: 'reading', storedIn: 'store', encryptedAtRest: 'true' }),
        element('zone', 'part', 'TrustBoundary', { enclosedElement: 'app, store' }),
        element('asset', 'part', 'CybersecurityAsset', { protectedItem: 'reading', holder: 'store', confidentialityNeed: 'SecurityNeedKind::high' }),
        element('login', 'part', 'CyberMitigation', { protectedElement: 'app', controlCatalog: 'Catalog', controlReference: 'IA-2(1), AC-3' }),
        ...extra,
    ];
    return {
        errors: [], elements: Object.fromEntries(elements.map(item => [item.id, item])),
        relationships: [
            rel('sends', 'interface', 'app::net', 'server::api'), rel('sendsReading', 'flow', 'app::net', 'server::api', { flowItem: 'reading' }),
            rel('inner', 'interface', 'app::bus', 'store::bus'), rel('ctx', 'interactsInContext', 'nurse', 'monitor'), ...links,
        ],
        registries: {
            relationships: [],
            kinds: [
                exchangeFieldKind(),
                kind('MemoElement', 'part def'), kind('System', 'part def', 'MemoElement'), kind('Software', 'part def', 'MemoElement', [['Artifacts.Category', 'Software']]),
                kind('NetPort', 'port def'), kind('Reading', 'item def', undefined, [['Datatypes.Category', 'Information']]),
                kind('User', 'part def', 'MemoElement', [['Agents.Category', 'Operator']]),
                kind('AttackSurface', 'part def', undefined, [], ['exposedElement']), kind('StoredInformation', 'part def', undefined, [], ['storedItem', 'storedIn']), kind('TrustBoundary', 'part def', undefined, [['Assemblies.Category', 'Group']], ['enclosedElement']),
                kind('CybersecurityAsset', 'part def', undefined, [['Datatypes.ImpactLevel', 'High', 'SecurityNeedKind::high']], ['protectedItem', 'holder']), kind('CyberMitigation', 'part def', undefined, [], ['protectedElement']),
                kind('MemoFunction', 'action def'), kind('ThreatActor', 'part def', undefined, [['Attackers.Category', 'Attacker']], ['targets']), kind('OperationalCapability', 'part def'), kind('SecurityAssessmentScope', 'part def'),
                kind('TopicPort', 'port def', undefined, [], ['topic'], 'memo_middleware'),
            ],
        },
        workspaceMembership: {
            workspaces: [{ root: 'Monitor', scope: 'system', name: 'Monitor' }, { root: 'Server', scope: 'system', name: 'Server' }],
            membership: { app: ['Monitor'], store: ['Monitor'], box: ['Monitor'], odd: ['Server'], server: ['Server'] }, definitionOf: { monitor: 'Monitor', server: 'Server' }, shared: [], unassigned: [], missingSystem: false,
        },
    } as unknown as MemoModelDTO;
}
const made = (of = model(), subject = 'Monitor') => spectraTables(of, subject);
const rows = (name: SpectraTableName, of = made()) => of.tables.find(table => table.name === name)!.rows;

describe('spectraTables', () => {
    it('keeps the constraints the document states, and titles every table', () => {
        const result = made();
        expect(spectraProblems(result.tables)).toEqual([]);
        expect(result.tables.filter(table => !table.added)).toHaveLength(19);
        expect(result.tables[1].title).toBe('SPECTRA Subsystems for system Monitor');
    });

    it('gives the units, and says which are inside and which are on the boundary', () => {
        expect(rows('Units').map(row => [row.Name, row.isInternal, row.isBoundary])).toEqual(expect.arrayContaining([
            ['app', 'true', 'true'], ['store', 'true', 'false'], ['server', 'false', 'true'],
        ]));
    });

    it('gives what crosses the boundary, with what the attack surface states about it', () => {
        expect(rows('Channels').find(row => row.Name === 'sends')).toMatchObject({ Category: 'Link', isBoundary: 'true', isWireless: 'true', Notes: '' });
        expect(rows('Exchanges')).toEqual([expect.objectContaining({ From: 'app', To: 'server', Datatype: 'reading', Channel: 'sends', isBoundary: 'true', isInput: 'false', isEncrypted: 'false' })]);
    });

    it('says a yes/no is not stated, because blank reads as no', () => {
        const result = made();
        expect(rows('Channels', result).find(row => row.Name === 'inner')).toMatchObject({ isWireless: '', Notes: 'Wireless or not: not stated in the model.' });
        expect(result.gaps).toContainEqual({ table: 'Channels', text: '1 link does not say whether it is wireless' });
        expect(result.gaps).toContainEqual({ table: 'Exchanges', text: '1 link names no item it carries' });
    });

    it('gives stored information, its protection need, groups, controls and people, in the words the ontology states', () => {
        const result = made();
        expect(rows('Datastores', result)).toEqual([expect.objectContaining({ Unit: 'store', Datatype: 'reading', isEncrypted: 'true' })]);
        expect(rows('Datatypes', result)).toEqual([expect.objectContaining({ Name: 'reading', Category: 'Information', Confidentiality: 'High', isOutput: 'true', isStored: 'true' })]);
        expect(rows('Assemblies', result)).toEqual([expect.objectContaining({ Name: 'zone', Category: 'Group', 'Nodes unique': 'app; store' })]);
        expect(rows('Mitigations', result).map(row => row['Control Name'])).toEqual(['IA-2(1)', 'AC-3']);
        expect(rows('Agents', result)).toEqual([expect.objectContaining({ Name: 'nurse', Category: 'Operator' })]);
    });

    it('gives the functions of the system as a whole and of its units, not those of another', () => {
        const result = made(model(['measure', 'show', 'serve'].map(name => element(name, 'action', 'MemoFunction')),
            [rel('f1', 'allocatedTo', 'measure', 'monitor'), rel('f2', 'performs', 'app', 'show'), rel('f3', 'performs', 'server', 'serve')]));
        expect(rows('Functions', result).map(row => row.Name).sort()).toEqual(['measure', 'show']);
    });

    it('names the same parties as the attack surface, through a part that groups both sides', () => {
        const grouped = model([
            element('all', 'part', 'Software'), element('all::p', 'port', 'NetPort'), element('ours', 'part', 'Software'),
            element('far', 'part', 'Software'), element('far::p', 'port', 'NetPort'),
            element('scope', 'part', 'SecurityAssessmentScope', { assessedSystem: 'monitor', assessedUnit: 'store' }),
        ], [
            rel('c1', 'composes', 'all', 'ours'), rel('c2', 'composes', 'all', 'far'), rel('c3', 'composes', 'ours', 'app'), rel('c4', 'composes', 'ours', 'store'),
            rel('across', 'interface', 'app::net', 'far::p'), rel('acrossReading', 'flow', 'app::net', 'far::p', { flowItem: 'reading' }), rel('stop', 'interface', 'app::bus', 'all::p'),
        ]);
        Object.assign(grouped.workspaceMembership!.membership, { ours: ['Monitor'], far: ['Server'], all: ['Whole'] });
        const result = made(grouped, 'scope'), exported = rows('Units', result).map(row => row.Name);
        expect(spectraProblems(result.tables)).toEqual([]);
        expect(exported).toEqual(expect.arrayContaining(['app', 'store', 'far']));
        expect(exported).not.toEqual(expect.arrayContaining(['ours']));
        expect(exported).not.toEqual(expect.arrayContaining(['all']));
        // The link to the group itself is an entry point too, but no unit: the export lists it as a gap.
        const named = attackSurface(grouped, 'scope').entryPoints.filter(entry => entry.group === 'connected').flatMap(entry => entry.outside.filter(outside => outside !== 'all').map(outside => `${entry.partId} ${outside}`));
        const crossing = rows('Channels', result).filter(row => row.isBoundary === 'true').map(row => row.Units.replace(';', ''));
        expect(new Set(crossing)).toEqual(new Set(named));
        expect(result.gaps).toContainEqual({ table: 'Channels', text: '1 link stops at the system or a group of parts, not at a unit, and is left out' });
    });

    it('takes who sends from the port or the flow, not from how the link is written', () => {
        const typed = (id: string, direction: string) => element(id, 'port', 'NetPort', {}, { portSpec: { type: 'NetPort', direction }, parameters: [{ name: 'payload', type: 'command', direction }] } as never);
        const topic = element('app::t', 'port', 'TopicPort', { topic: 'command' }, { portSpec: { type: 'TopicPort', direction: 'in' } } as never);
        const result = made(model([typed('app::a', 'in'), typed('app::b', 'inout'), topic, ...['x', 'y', 'z', 'w'].map(name => element(`server::${name}`, 'port', 'NetPort')), element('app::s', 'port', 'TopicPort', { topic: 'command' })], [
            rel('receives', 'interface', 'app::a', 'server::x'), rel('both', 'interface', 'app::b', 'server::y'), rel('subscribes', 'interface', 'app::t', 'server::z'), rel('unsaid', 'interface', 'app::s', 'server::w'),
            rel('answer', 'flow', 'server::api', 'app::net', { flowItem: 'command' }),
        ]));
        const over = (channel: string) => rows('Exchanges', result).filter(row => row.Channel === channel).map(row => `${row.From} ${row.To} ${row.isInput}`);
        expect(over('receives')).toEqual(['server app true']);
        expect(over('both')).toEqual(['app server false', 'server app true']);
        expect(over('subscribes')).toEqual(['server app true']);
        expect(over('unsaid')).toEqual([]);
        expect(result.gaps).toContainEqual({ table: 'Exchanges', text: '1 item has no stated sender, and its exchange is left out' });
        expect(spectraProblems(result.tables)).toEqual([]);
    });

    it('leaves out what is about another system', () => {
        const other = model([
            element('secret', 'item', 'Reading'), element('theirs', 'part', 'CybersecurityAsset', { protectedItem: 'secret', holder: 'server' }), element('thief', 'part', 'ThreatActor', { targets: 'server' }),
            element('mine', 'part', 'ThreatActor', { targets: 'app' }), element('serving', 'part', 'OperationalCapability'), element('measuring', 'part', 'OperationalCapability'),
        ]);
        Object.assign(other.workspaceMembership!.membership, { theirs: ['Server'], thief: ['Server'], serving: ['Server'], measuring: ['Monitor'] });
        const result = made(other);
        expect(rows('Datatypes', result).map(row => row.Name)).toEqual(['reading']);
        expect(rows('Attackers', result).map(row => row.Name)).toEqual(['mine']);
        expect(rows('Capabilities', result).map(row => row.Name)).toEqual(['measuring']);
    });

    it('tells two elements with one name apart, and keeps the list separator out of names', () => {
        const twin = made(model([
            element('box', 'part', 'Software', {}, { name: 'store' }), element('box::p', 'port', 'NetPort'), element('app::p', 'port', 'NetPort'),
            element('odd', 'part', 'Server', {}, { name: 'a; b' }), element('odd::p', 'port', 'NetPort'),
        ], [rel('x', 'interface', 'app::p', 'box::p'), rel('y', 'interface', 'app::p', 'odd::p')]));
        expect(spectraProblems(twin.tables)).toEqual([]);
        expect(rows('Units', twin).filter(row => row.Name.startsWith('store')).length).toBe(2);
        expect(rows('Units', twin).some(row => row.Name.includes(';'))).toBe(false);
    });
});
