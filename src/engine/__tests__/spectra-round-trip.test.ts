// What an export writes, read back: the SysML compiles, and the tables made from it are the ones it was made from.

import { beforeAll, describe, expect, it } from 'vitest';
import { computeWorkspaceMembership, type KindDefinitionDTO } from '@memoarchitect/tools';
import { compilerConfigured, withExample } from '@memoarchitect/tools/testing';
import { modelToDTO, type MemoModelDTO } from '../index.js';
import { workspaceMembershipToDTO } from '@memoarchitect/tools';
import { readSpectra, spectraJson, spectraZip } from '../analysis/spectra-files.js';
import { spectraSysml } from '../analysis/spectra-sysml.js';
import { processMemoQueryBlocks } from '../dhf/query-executor.js';
import { spectraProblems } from '../analysis/spectra-check.js';
import { spectraMapping, spectraTables, type SpectraExport } from '../analysis/spectra.js';

const SAMPLE = `package sample {
    private import memo::*;
    package data {
        item reading : LogicalExchangeItem { @MemoIdentity { :>> label = "Room reading"; :>> shortDescription = "One value and its time"; } attribute :>> contentKind = FlowContentKind::measurement; }
        item def Order :> LogicalExchangeItem { doc /* What the room should be. */ }
        item secret : MemoItem;
    }
    part plant : SystemOfSystems {
        part climate : System { doc /* About climate. */
            part control : Subsystem { doc /* About control. */
                part controller : SoftwareComponent {
                    doc /* Decides, "always", what to do,
                         * line by line. */
                    port cable { out item reading :> data::reading; in item order : data::Order; }
                    port radio : WirelessPort { out item reading :> data::reading; }
                    port wire { inout item secret :> data::secret; }
                    port bus;
                    part store : CloudDataStore;
                }
            }
            part panel : LogicalComponent { attribute :>> componentRole = ComponentRoleKind::userInterface; port wire { inout item secret :> data::secret; } port bus; }
            part ring : NetworkMedium { port a; port b; }
            part keeping : OperationalCapability { doc /* About keeping. */ }
        }
    }
    part server : System { port cable { in item reading :> data::reading; out item order : data::Order; } }
    part phone : LogicalComponent { port radio : WirelessPort { in item reading :> data::reading; } }
    interface cable : MemoInterface connect plant.climate.control.controller.cable to server.cable { attribute :>> protocol = "HTTPS"; @MemoIdentity { :>> label = "Site cable"; :>> shortDescription = "To the server"; } }
    interface radio : MemoInterface connect plant.climate.control.controller.radio to phone.radio;
    interface wire : MemoInterface connect plant.climate.control.controller.wire to plant.climate.panel.wire;
    interface toRing : MemoInterface connect plant.climate.control.controller.bus to plant.climate.ring.a;
    interface fromRing : MemoInterface connect plant.climate.panel.bus to plant.climate.ring.b;
    flow sendReading : LogicalTransfer from plant.climate.control.controller.cable.reading to server.cable.reading {
        @SpectraFlowAssertion { :>> dataClassification = SpectraDataClassificationKind::confidentialData; :>> encryptedInTransit = true; :>> authenticated = false; }
    }
    flow sendOrder : LogicalTransfer from server.cable.order to plant.climate.control.controller.cable.order;
    action regulate : SystemFunction { doc /* Keeps the room as asked. */ action compare : ComponentFunction; }
    allocate regulate to plant;
    allocate regulate.compare to plant.climate.control.controller;
    part operator : User { doc /* About operator. */ }
    connection : InteractsInContext connect operator to plant;
    part archive : System;
    connection : InteractsInContext connect archive to plant;

    part scope : SecurityAssessmentScope { ref :>> assessedSystem = plant; ref :>> assessedUnit = (plant.climate.control.controller, plant.climate.panel); ref :>> outsideElement = (server, phone, archive); }
    part zone : TrustBoundary { doc /* About zone. */ attribute :>> boundaryType = "Same rack"; ref :>> enclosedElement = (plant.climate.control.controller, plant.climate.panel); }
    part inner : TrustBoundary { ref :>> enclosedElement = plant.climate.panel; }
    part record : CybersecurityAsset { doc /* About record. */
        attribute :>> assetKind = AssetKind::auditRecord; attribute :>> informationDomain = InformationDomainKind::application; ref :>> protectedItem = data::reading; ref :>> holder = plant.climate.control.controller;
        attribute :>> confidentialityNeed = SecurityNeedKind::high; attribute :>> integrityNeed = SecurityNeedKind::veryHigh; attribute :>> availabilityNeed = SecurityNeedKind::low;
    }
    part privacy : SecurityProperty { attribute :>> objectiveKind = SecurityObjectiveKind::privacy; attribute :>> impactLevel = CriticalityKind::medium; }
    part safety : SecurityProperty { attribute :>> objectiveKind = SecurityObjectiveKind::safety; attribute :>> impactLevel = CriticalityKind::high; }
    connection : HasSecurityProperty connect record to privacy;
    connection : HasSecurityProperty connect record to safety;
    part log : StoredInformation { doc /* About log. */ ref :>> storedItem = data::reading; ref :>> storedIn = plant.climate.control.controller; attribute :>> encryptedAtRest = false; }
    part copy : StoredInformation { ref :>> storedItem = data::secret; ref :>> storedIn = plant.climate.panel; }
    part billEntry : SBOMEntry { attribute :>> supplier = "Example Ltd"; attribute :>> cpe = "cpe:2.3:a:example:store:1"; ref :>> inventoriedElement = plant.climate.control.controller.store; }
    part way : AttackSurface { doc /* About way. */ attribute :>> exposureLevel = "Public"; attribute :>> wireless = false; attribute :>> encrypted = true; ref :>> reachableBy = (stranger, phone); ref :>> exposedElement = plant.climate.control.controller.cable; }
    part socket : AttackSurface { ref :>> exposedElement = plant.climate.panel; }
    part stranger : ThreatActor { doc /* About stranger. */ }
    part forged : Threat { doc /* About forged. */ attribute :>> threatCategory = (ThreatCategoryKind::spoofing, ThreatCategoryKind::tampering); }
    connection : ThreatenedBy connect record to forged;
    connection : AttributedToThreatActor connect forged to stranger;
    part signing : CyberMitigation { attribute :>> cyberControlKind = CyberControlKind::encryption; attribute :>> controlCatalog = "Catalog"; attribute :>> controlReference = ("SC-8", "SC-13"); ref :>> protectedElement = plant.climate.control.controller; }
    connection : ControlImplementedBy connect signing to plant.climate.panel;
    connection : Mitigates connect signing to forged;
    item weak : Vulnerability { doc /* About weak. */ attribute :>> cveReference = "CVE-2024-0001"; attribute :>> cweReference = ("CWE-347", "CWE-20"); attribute :>> cvssBaseScore = 7.5; attribute :>> cvssVector = "CVSS:3.1/AV:N"; ref :>> affectedElement = plant.climate.control.controller.store; }
    part judged : VulnerabilityAssessment;
    connection : AssessesVulnerability connect judged to weak;
}
`;

const FUNCTIONS = { table: 'Functions', text: expect.stringContaining('allocated to the system as a whole') };

interface Compiled { dto: MemoModelDTO; made: SpectraExport; kinds: KindDefinitionDTO[] }
/** The tables of the one assessment scope in a source text. */
const compiled = (text: string) => withExample({ 'model/catalog/assessed.sysml': text }, ({ model, registries }): Compiled => {
    const kinds = registries!.kindRegistry!.toDefinitionDTOs(), relationships = registries!.relationshipRegistry!.toDefinitionDTOs();
    const dto = modelToDTO(model, { registries: { kinds, relationships }, workspaceMembership: workspaceMembershipToDTO(computeWorkspaceMembership(model, registries as never), model) } as never);
    const scope = Object.values(dto.elements).find(element => element.kind === 'SecurityAssessmentScope' && element.file.endsWith('assessed.sysml'))!;
    return { dto, made: spectraTables(dto, scope.id), kinds };
});
/** Every filled cell, one line each: what differs is then what the test prints. */
const lines = ({ tables }: Pick<SpectraExport, 'tables'>, skip: (table: string, column: string) => boolean = () => false) => tables.flatMap(({ name, rows }) =>
    rows.map(row => `${name}: ${Object.entries(row).filter(([column, value]) => value && !skip(name, column)).map(([column, value]) => `${column}=${value.split('; ').sort().join('; ')}`).sort().join(' | ')}`)).sort();

describe.runIf(compilerConfigured)('SPECTRA files, there and back', () => {
    let first: Compiled;
    beforeAll(async () => { first = await compiled(SAMPLE); }, 240_000);

    it('the sample fills every column the mapping says is filled', () => {
        const filled = new Set(first.made.tables.flatMap(({ name, rows }) => rows.flatMap(row => Object.keys(row).filter(column => row[column]).map(column => `${name}.${column}`))));
        const promised = spectraMapping(first.kinds).filter(field => !field.blankReason).map(field => `${field.table}.${field.column}`);
        expect(promised.filter(field => !filled.has(field))).toEqual([]);
        expect(spectraProblems(first.made.tables)).toEqual([]);
        // One of them says nothing but the element it is on.
        expect(first.made.tables.find(({ name }) => name === 'EntryPoints')!.rows.map(row => row.Name).sort()).toEqual(['socket', 'way']);
    });

    it('the SysML it writes compiles, and gives the same tables again', async () => {
        const written = spectraSysml(first.made, first.kinds);
        const again = await compiled(written.sysml);
        const nowhere = first.made.tables.map(table => table.name === 'EntryPoints' ? { ...table, rows: [{ Name: 'somewhere' }] } : table);
        expect(spectraSysml({ system: 'plant', tables: nowhere }, first.kinds).left).toContainEqual({ table: 'EntryPoints', text: expect.stringContaining('1 entry point names no unit or link') });
        // The team's decision on a vulnerability is not carried over, and that is said.
        expect(written.left).toEqual([FUNCTIONS, { table: 'Vulnerabilities', text: expect.stringContaining('decisions') }]);
        const decided = (table: string, column: string) => table === 'Vulnerabilities' && column === 'Decisions';
        expect(lines(again.made)).toEqual(lines(first.made, decided));
    }, 240_000);

    it('a JSON file holds the same', async () => {
        const read = readSpectra({ 'a.json': new TextEncoder().encode(spectraJson(first.made, '2026-01-01')) }, first.kinds);
        expect(read.unknown).toEqual([]);
        expect(lines(read)).toEqual(lines(first.made));
    });

    it('CSV files hold the format\'s own tables', async () => {
        const read = readSpectra({ 'a.zip': spectraZip(first.made) }, first.kinds);
        expect(read.unknown).toEqual([]);
        expect(lines(read)).toEqual(lines({ tables: first.made.tables.filter(table => !table.added) }));
        const written = spectraSysml(read, first.kinds), again = await compiled(written.sysml);
        expect(written.left.map(({ table }) => table).sort()).toEqual(['Attackers', 'Attackers', 'Attackers', 'Channels', 'Functions']);
        // What MEMO states only on a confirmed entry point or a threat, which this format has no table for.
        const own = (made: SpectraExport) => lines({ tables: made.tables.filter(table => !table.added && table.name !== 'Attackers') },
            (table, column) => table === 'Channels' && ['isWireless', 'Notes'].includes(column));
        expect(own(again.made)).toEqual(own(first.made));
        expect(again.made.tables.find(({ name }) => name === 'Channels')!.rows.filter(row => row.isWireless).map(row => row.Name)).toEqual(['radio']);
    }, 240_000);

    it('a document lists the same exchanges, for one boundary or for each', () => {
        const ask = (block: string) => processMemoQueryBlocks(`\`\`\`memo-query\nselect: exchanges\n${block}\`\`\``, { modelView: () => first.dto } as never);
        const other = { modelView: () => first.dto, foreign: () => true } as never;
        expect(processMemoQueryBlocks('```memo-query\nselect: exchanges\nempty: "None."\n```', other)).toBe('\n_None._\n');
        const all = ask('');
        expect(all.split('\n').filter(line => line.startsWith('| ')).length).toBe(first.made.exchanges.length + 2);
        expect(all).toContain('| controller | server | Room reading | Site cable | HTTPS | confidential data | Yes | No | Crosses it |');
        expect(all).toContain('| controller | panel | secret | wire | Not stated | Not stated | Not stated | Not stated | Inside |');
        expect(ask('limit: 1\n')).toContain('more._');
        expect(() => ask('of: nowhere\n')).toThrow('no element "nowhere"');
        expect(() => ask('columns: name\n')).toThrow('does not apply to `select: exchanges`');
    });
});
