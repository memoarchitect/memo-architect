import { describe, it, expect } from 'vitest';
import { spectraTables, type SpectraTableName } from '../analysis/spectra.js';
import { brokenConstraints } from './spectra-constraints.js';
import type { MemoElement, MemoModelDTO, MemoRelationship } from '../index.js';

const FORMAT = 'SPECTRA CSV 1.0 beta 1';
const element = (id: string, construct: string, kind: string, attributes: Record<string, string> = {}, extra: Partial<MemoElement> = {}): MemoElement => ({
    id, name: id.split('::').pop()!, shortName: id.split('::').pop()!, kind, layer: 'logical', construct, doc: '', attributes, file: 'a.sysml',
    ...(id.includes('::') ? { owner: id.slice(0, id.lastIndexOf('::')) } : {}), ...extra,
} as MemoElement);
const rel = (id: string, type: string, sourceId: string, targetId: string, extra: Partial<MemoRelationship> = {}): MemoRelationship =>
    ({ id, type, sourceId, targetId, sourceEnd: '', targetEnd: '', file: '', ...extra } as MemoRelationship);
const kind = (name: string, construct: string, superType?: string, terms: [column: string, value: string, when?: string][] = []) =>
    ({ name, construct, superType, exchangeTerms: terms.map(([column, value, when]) => ({ format: FORMAT, column, value, when })) });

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
        element('asset', 'part', 'CybersecurityAsset', { protectedItem: 'reading', confidentialityNeed: 'SecurityNeedKind::high' }),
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
                kind('MemoElement', 'part def'), kind('System', 'part def', 'MemoElement'), kind('Software', 'part def', 'MemoElement', [['Artifacts.Category', 'Software']]),
                kind('NetPort', 'port def'), kind('Reading', 'item def', undefined, [['Datatypes.Category', 'Information']]),
                kind('User', 'part def', 'MemoElement', [['Agents.Category', 'Operator']]),
                kind('AttackSurface', 'part def'), kind('StoredInformation', 'part def'), kind('TrustBoundary', 'part def', undefined, [['Assemblies.Category', 'Group']]),
                kind('CybersecurityAsset', 'part def', undefined, [['Datatypes.ImpactLevel', 'High', 'SecurityNeedKind::high']]), kind('CyberMitigation', 'part def'),
            ],
        },
        workspaceMembership: {
            workspaces: [{ root: 'Monitor', scope: 'system', name: 'Monitor' }, { root: 'Server', scope: 'system', name: 'Server' }],
            membership: { app: ['Monitor'], store: ['Monitor'], box: ['Monitor'], odd: ['Server'], server: ['Server'] }, definitionOf: { monitor: 'Monitor', server: 'Server' }, shared: [], unassigned: [], missingSystem: false,
        },
    } as unknown as MemoModelDTO;
}
const made = (of = model()) => spectraTables(of, 'Monitor');
const rows = (name: SpectraTableName, of = made()) => of.tables.find(table => table.name === name)!.rows;

describe('spectraTables', () => {
    it('keeps the constraints the document states, and titles every table', () => {
        const result = made();
        expect(brokenConstraints(result)).toEqual([]);
        expect(result.tables).toHaveLength(19);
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

    it('tells two elements with one name apart, and keeps the list separator out of names', () => {
        const twin = made(model([
            element('box', 'part', 'Software', {}, { name: 'store' }), element('box::p', 'port', 'NetPort'), element('app::p', 'port', 'NetPort'),
            element('odd', 'part', 'Server', {}, { name: 'a; b' }), element('odd::p', 'port', 'NetPort'),
        ], [rel('x', 'interface', 'app::p', 'box::p'), rel('y', 'interface', 'app::p', 'odd::p')]));
        expect(brokenConstraints(twin)).toEqual([]);
        expect(rows('Units', twin).filter(row => row.Name.startsWith('store')).length).toBe(2);
        expect(rows('Units', twin).some(row => row.Name.includes(';'))).toBe(false);
    });
});
