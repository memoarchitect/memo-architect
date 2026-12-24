import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { compilerConfigured, withExample } from '@memoarchitect/tools/testing';
import { exportSpectraCommand, importSpectraCommand } from '../spectra.js';

const MODEL = `package station {
    private import memo::*;
    item def Reading :> LogicalExchangeItem;
    part station : System { part logger : SoftwareComponent { port up { out item reading : Reading; } } }
    part server : System { port up { in item reading : Reading; } }
    interface uplink : Interface connect station.logger.up to server.up;
    part scope : SecurityAssessmentScope { ref :>> assessedSystem = station; ref :>> assessedUnit = station.logger; ref :>> outsideElement = server; }
}
`;
const CSV: Record<string, string> = {
    Units: 'SPECTRA Units for system Pump house,,,\r\nName,Purpose,isInternal,Replication\r\nPump controller,"Starts, and\r\nstops",true,2\r\nControl room,,false,\r\nlogger,,true,\r\n',
    Datatypes: 'SPECTRA Datatypes for system Pump house,,,\r\nName,Category,Confidentiality,Color\r\nStart order,Information,High,red\r\nHeat,Resource,,\r\n',
    Channels: 'SPECTRA Channels for system Pump house,,,\r\nName,Units,isBoundary,Category\r\nField line,Pump controller; Control room,false,Link\r\nLog line,Pump controller; logger,,Link\r\n',
    Exchanges: 'SPECTRA Exchanges for system Pump house,,,\r\nFrom,To,Datatype,Channel,isEncrypted\r\nControl room,Pump controller,Start order,Field line,true\r\nPump controller,logger,Start order,Log line,\r\n',
};
const said = () => { const out: string[] = []; vi.spyOn(console, 'log').mockImplementation((...args) => { out.push(args.join(' ')); }); return out; };
const project = <T>(use: (root: string) => Promise<T>) => withExample({ 'model/catalog/station.sysml': MODEL }, (_, root) => use(root));

describe.runIf(compilerConfigured)('memo-architect export spectra, import spectra', () => {
    afterEach(() => { vi.restoreAllMocks(); });

    it('exports the one scope in each format, and says what is not stated', () => project(async dir => {
        const out = said();
        for (const [format, name] of [['csv', 'a.zip'], ['json', 'a.json'], ['sysml', 'a.sysml']]) await exportSpectraCommand({ dir, format, output: join(dir, name) });
        expect(JSON.parse(readFileSync(join(dir, 'a.json'), 'utf8')).tables.Exchanges).toEqual([expect.objectContaining({ From: 'logger', To: 'server', Datatype: 'Reading' })]);
        expect(readFileSync(join(dir, 'a.sysml'), 'utf8')).toContain('It does not claim conformance.');
        expect(out.join('\n')).toContain('1 exchange does not say whether it is encrypted');
        await expect(exportSpectraCommand({ dir, output: join(dir, 'a.zip') })).rejects.toThrow('already there');
        await expect(exportSpectraCommand({ dir, format: 'xml' })).rejects.toThrow('Use csv, json, sysml');
    }), 240_000);

    it('imports a folder of CSV files as one new file, and reports the rest', () => project(async dir => {
        const out = said(), before = readFileSync(join(dir, 'model/catalog/station.sysml'), 'utf8');
        mkdirSync(join(dir, 'tables'));
        for (const [name, text] of Object.entries(CSV)) writeFileSync(join(dir, 'tables', `${name}.csv`), text);
        const output = join(dir, 'model/catalog/pumps.sysml');
        await importSpectraCommand(join(dir, 'tables'), { dir, output, dryRun: true });
        expect(existsSync(output)).toBe(false);
        out.length = 0;
        await importSpectraCommand(join(dir, 'tables'), { dir, output });
        const sysml = readFileSync(output, 'utf8'), report = out.join('\n');
        expect(sysml).toContain('part pumpController : LogicalComponent {');
        expect(sysml).toContain('@MemoIdentity { :>> label = "Pump controller"; }');
        expect(sysml).toMatch(/doc \/\* Starts, and\s+\* stops \*\//);
        expect(sysml).toMatch(/flow : LogicalTransfer from controlRoom\.fieldLine\.startOrder to pumpHouse\.pumpController\.fieldLine\.startOrder \{ @SpectraFlowAssertion \{ :>> encryptedInTransit = true; \} \}/);
        expect(sysml).toContain('attribute :>> confidentialityNeed = SecurityNeedKind::high;');
        expect(sysml).not.toMatch(/part logger/);
        // Nothing is dropped in silence.
        expect(report).toContain('What the file says about these is neither compared nor imported');
        expect(report).toContain('Units: logger (station::station::logger)');
        expect(report).toContain('Channels: 1 link reaches a unit the model already has');
        expect(report).toContain('Exchanges: 1 exchange has no link of the file to run over');
        expect(report).toContain('Units: 1 value in Replication not used.');
        expect(report).toContain('"Resource" in Category fits no MEMO kind, or several (1 row)');
        expect(report).toContain('Datatypes.Color: not a column of this format');
        expect(report).toContain('Channels: The file contradicts itself: isBoundary: "Field line" should be true');
        expect(readFileSync(join(dir, 'model/catalog/station.sysml'), 'utf8')).toBe(before);
        await expect(importSpectraCommand(join(dir, 'tables'), { dir, output })).rejects.toThrow('already there');
    }), 240_000);

    it('says what it cannot read', () => project(async dir => {
        writeFileSync(join(dir, 'other.json'), '{"units": []}');
        await expect(importSpectraCommand(join(dir, 'other.json'), { dir })).rejects.toThrow('Only a JSON file that MEMO wrote can be read');
        await expect(importSpectraCommand(join(dir, 'model'), { dir })).rejects.toThrow('No SPECTRA table found');
    }), 240_000);
});
