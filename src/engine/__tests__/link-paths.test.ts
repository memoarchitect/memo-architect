import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { libraryUnitTable } from '@memoarchitect/tools';
import { compilerConfigured, copyExample } from '@memoarchitect/tools/testing';
import { linkPaths, linkSpeeds } from '../analysis/link-speeds.js';
import type { MemoModelDTO } from '../index.js';
import { buildProjectSnapshot } from '../operations/project-snapshot.js';

const source = (over: { serial?: string; forward?: string; extra?: string } = {}) => `package plant_network {
    private import memo::*;
    item def Report specializes MemoItem;
    port def GigabitPort specializes EthernetPort { inout item report : Report; attribute :>> maximumBitRateBps = 1 [giga*bit/s]; }
    port def SlowLanPort specializes EthernetPort { inout item report : Report; attribute :>> maximumBitRateBps = 100 [mega*bit/s]; }
    port def LinePort specializes Rs485Port { inout item report : Report; attribute :>> maximumBitRateBps = 10 [mega*bit/s]; }
    port def OpenLinePort specializes Rs485Port { inout item report : Report; }
    part def Gateway specializes HardwareAssembly {
        port lan : GigabitPort;
        port line : ${over.serial === 'none' ? 'OpenLinePort' : 'LinePort'};
        ${over.forward ?? 'flow lanToLine : PhysicalTransfer from lan.report to line.report; flow lineToLan : PhysicalTransfer from line.report to lan.report;'}
    }
    part def Station specializes HardwareAssembly {
        port lan : GigabitPort;
        port supply : DcSupplyPort;
        part cpu : ElectronicComponent { port mac : GigabitPort; }
        bind lan = cpu.mac;
    }
    part plant : HardwareAssembly {
        part hub : Station;
        part gatewayA : Gateway;
        part gatewayB : Gateway;
        part console : Station;
        part spare : Station;
        interface lanA : PhysicalInterface connect hub.lan to gatewayA.lan;
        interface serial : PhysicalInterface connect gatewayB.line to gatewayA.line { ${over.serial && over.serial !== 'none' ? `attribute :>> bitRateBps = ${over.serial};` : ''} }
        interface lanB : PhysicalInterface connect gatewayB.lan to console.lan;
        interface power : PhysicalInterface connect hub.supply to spare.supply;
        flow readings : PhysicalTransfer from hub.lan.report to gatewayA.lan.report;
        ${over.extra ?? ''}
    }
}`;

/** The model as the app is served it, where a project's own types are kinds too. */
async function compiled(over?: Parameters<typeof source>[0]): Promise<MemoModelDTO> {
    const root = copyExample('temperature-alarm');
    try {
        writeFileSync(join(root, 'model', 'catalog', 'plant.sysml'), source(over), 'utf8');
        const { model } = await buildProjectSnapshot(root);
        return { ...model, registries: { ...model.registries!, unitTable: libraryUnitTable() } };
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
}
const at = (name: string) => `plant_network::plant::${name}`;
const between = (model: MemoModelDTO, a = 'hub', b = 'console') => linkPaths(model, at(a), at(b))!;

describe.skipIf(!compilerConfigured)('the speed between two points', () => {
    it('is the slowest link\'s on the way: Ethernet, serial, Ethernet runs at the serial line\'s', async () => {
        const { paths, gaps, more } = between(await compiled({ serial: '115200 [bit/s]' }));
        expect(paths).toHaveLength(1);
        const [path] = paths;
        expect(path.links.map(l => [l.name, l.from.partId, l.to.partId, l.speed, l.basis, l.slowest])).toEqual([
            ['lanA', at('hub'), at('gatewayA'), '1 Gbit/s', 'ports', undefined],
            ['serial', at('gatewayA'), at('gatewayB'), '115200 bit/s', 'stated', true],
            ['lanB', at('gatewayB'), at('console'), '1 Gbit/s', 'ports', undefined],
        ]);
        expect(path).toMatchObject({ through: [at('gatewayA'), at('gatewayB')], speed: '115200 bit/s', basis: 'stated' });
        expect(path.oneWay).toBeUndefined();
        expect([gaps, more]).toEqual([[], undefined]);
    });

    it('is an upper limit when the slowest link states no speed and its ports do', async () => {
        const [path] = between(await compiled()).paths;
        expect(path).toMatchObject({ speed: '10 Mbit/s', basis: 'ports' });
    });

    it('is not known when a link has neither, and says which link and what caps the rest', async () => {
        const [path] = between(await compiled({ serial: 'none' })).paths;
        expect(path.speed).toBeUndefined();
        expect(path.noFasterThan).toBe('1 Gbit/s');
        expect(path.links.filter(l => !l.speed).map(l => l.name)).toEqual(['serial']);
        expect(path.links.some(l => l.slowest)).toBe(false);
    });

    it('does not take a path through a device that does not say it passes the message on, and names the devices', async () => {
        const model = await compiled({ forward: '' });
        expect(between(model)).toEqual({ paths: [], gaps: [at('gatewayA'), at('gatewayB')] });
        expect(between(model, 'hub', 'gatewayB')).toEqual({ paths: [], gaps: [at('gatewayA')] });
    });

    it('says when a device passes messages one way only, and reads the path from the first point either way', async () => {
        const model = await compiled({ forward: 'flow lanToLine : PhysicalTransfer from lan.report to line.report;' });
        expect(between(model, 'hub', 'gatewayB').paths.map(p => p.oneWay)).toEqual(['there']);
        const [back] = between(model, 'gatewayB', 'hub').paths;
        expect([back.oneWay, back.links.map(l => l.name), back.links[0].from.partId]).toEqual(['back', ['serial', 'lanA'], at('gatewayB')]);
    });

    it('lists every path, the shortest first', async () => {
        const model = await compiled({ serial: '115200 [bit/s]' });
        expect(between(model).paths).toHaveLength(1);
        const direct = await compiled({ extra: 'part bridge : HardwareAssembly { port near : SlowLanPort; port far : SlowLanPort; bind near = far; } interface upper : PhysicalInterface connect hub.lan to bridge.near; interface lower : PhysicalInterface connect bridge.far to console.lan;' });
        expect(between(direct).paths.map(p => [p.links.map(l => l.name).join(' '), p.speed])).toEqual([
            ['upper lower', '100 Mbit/s'], ['lanA serial lanB', '10 Mbit/s'],
        ]);
    });

    it('starts from a part inside, keeps power links out, and counts a flow with no link', async () => {
        const model = await compiled({ extra: 'part logger : HardwareAssembly { port lan : SlowLanPort; } flow log : PhysicalTransfer from console.lan.report to logger.lan.report;' });
        expect(between(model, 'hub', 'spare')).toEqual({ paths: [], gaps: [] });
        expect(linkPaths(model, 'plant_network::Station::cpu', at('gatewayA'))!.paths.map(p => p.links.map(l => l.name))).toContainEqual(['lanA']);
        const [log] = between(model, 'console', 'logger').paths;
        expect(log).toMatchObject({ oneWay: 'there', speed: '100 Mbit/s', links: [{ name: 'log', flowOnly: true }] });
        expect(linkPaths(model, at('hub'), at('hub'))).toBeUndefined();
    });

    it('keeps two parts of one definition apart', async () => {
        const model = await compiled();
        expect(linkSpeeds(model, at('gatewayA')).map(l => l.name)).toEqual(['lanA', 'serial']);
        expect(linkSpeeds(model, at('gatewayB')).map(l => [l.name, l.from.partId])).toEqual([['lanB', at('gatewayB')], ['serial', at('gatewayB')]]);
    });

    it('gives a port redefined without a type the type and maximum of the one it redefines', async () => {
        const model = await compiled({ extra: 'part desk : Station { port :>> lan; } interface deskLink : PhysicalInterface connect desk.lan to console.lan;' });
        expect(between(model, 'desk', 'console').paths[0]).toMatchObject({ speed: '1 Gbit/s', links: [{ name: 'deskLink', from: { partId: at('desk') } }] });
    });
});
