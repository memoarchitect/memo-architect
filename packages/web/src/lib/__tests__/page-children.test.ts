// A page lists the direct children of its element: the parts its Breakdown starts with, named by what they are.

import { describe, expect, it } from 'vitest';
import type { MemoElement, MemoModelDTO } from '@engine/browser';
import { pageBranches, pageChildren, readBreakdown } from '../breakdown';
import { exploreNodeInfo } from '../hierarchy-explore';

const kinds = [
    { name: 'MemoPart' }, { name: 'LogicalComponent', superType: 'MemoPart' }, { name: 'System', superType: 'LogicalComponent' },
    { name: 'SystemOfSystems', superType: 'System' }, { name: 'VirtualSystem', superType: 'LogicalComponent' }, { name: 'Subsystem', superType: 'LogicalComponent' },
    { name: 'PhysicalElement', superType: 'MemoPart' }, { name: 'HardwareAssembly', superType: 'PhysicalElement' },
    { name: 'SoftwareElement', superType: 'MemoPart' }, { name: 'SoftwareComponent', superType: 'SoftwareElement' },
];
const part = (name: string, kind: string, owner?: string): MemoElement => ({
    id: name, name, kind, construct: 'part', layer: 'logical', file: 'a.sysml', attributes: {}, ...(owner ? { owner } : {}),
});
const link = (type: string, sourceId: string, targetId: string) => ({ id: `${type}:${sourceId}>${targetId}`, type, sourceId, targetId, attributes: {} });
const system = (root: string, scope: string, parents: string[] = []) => ({ root, name: root, scope, parents });
const model = {
    elements: Object.fromEntries([
        part('cell', 'SystemOfSystems'), part('arm', 'System', 'cell'), part('gripper', 'System', 'cell'), part('fence', 'LogicalComponent', 'cell'),
        part('tools', 'VirtualSystem', 'cell'), part('drive', 'Subsystem', 'arm'), part('drivePcb', 'HardwareAssembly'), part('driveFirmware', 'SoftwareComponent'),
        part('bootLoader', 'SoftwareComponent'), part('controls', 'HardwareAssembly'),
        { ...part('board', 'HardwareAssembly', 'controls'), attributes: { isReference: 'true', refersTo: 'drivePcb' } },
    ].map(el => [el.id, el])),
    relationships: [
        link('composes', 'cell', 'arm'), link('composes', 'cell', 'gripper'), link('composes', 'cell', 'fence'), link('composes', 'arm', 'drive'),
        link('realizedBy', 'drive', 'drivePcb'), link('realizedBy', 'drive', 'driveFirmware'), link('composes', 'driveFirmware', 'bootLoader'),
    ],
    registries: { kinds },
    errors: [],
    workspaceMembership: {
        definitionOf: {}, home: {}, membership: {},
        workspaces: [system('cell', 'sos'), system('arm', 'system', ['cell']), system('gripper', 'system', ['cell', 'tools']), system('tools', 'virtual', ['cell'])],
    },
} as unknown as MemoModelDTO;
const children = (id: string) => {
    const { heading, items } = pageChildren(model, exploreNodeInfo(model, id)!);
    return [heading, items.map(item => item.id).sort()];
};

describe('the direct children on a page', () => {
    it('are the systems and components of a system of systems, a grouped system in its group', () => {
        expect(children('cell')).toEqual(['Systems and components', ['arm', 'fence', 'tools']]);
        expect(readBreakdown(model, 'cell', 'logical').children('tools').map(({ id }) => id)).toEqual(['gripper']);
    });

    it('are the subsystems of a system', () => expect(children('arm')).toEqual(['Subsystems', ['drive']]));

    it('are what realizes a subsystem that has no parts of its own', () => expect(children('drive')).toEqual(['Hardware and software', ['driveFirmware', 'drivePcb']]));

    it('are the parts a composition gives, wherever they are declared', () => expect(children('driveFirmware')).toEqual(['Software', ['bootLoader']]));

    it('are the parts it names that another part owns', () => expect(children('controls')).toEqual(['Hardware', ['drivePcb']]));

    it('are none for a part the model gives none', () => expect(children('fence')).toEqual(['Components', []]));

    it('are the parts the Breakdown starts with', () => {
        for (const id of ['cell', 'arm', 'drive', 'driveFirmware', 'fence']) {
            const info = exploreNodeInfo(model, id)!;
            expect(pageChildren(model, info).items.map(item => item.id).sort()).toEqual(pageBranches(model, info).flatMap(branch => readBreakdown(model, id, branch).parts).map(({ id: at }) => at).sort());
        }
    });
});
