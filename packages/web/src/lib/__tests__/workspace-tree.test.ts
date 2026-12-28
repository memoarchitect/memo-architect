import { describe, expect, it } from 'vitest';
import { systemChoices, workspaceTree, type WorkspaceOption } from '../workspace-scope';

// A pump family: the system of systems is made of a controller and its own pump. A group, the pump line, names that
// pump and a compatible one others build, which the family does not hold. A hospital system nothing holds stands alone.
const options: WorkspaceOption[] = [
    { root: 'Family', name: 'Pump family', scope: 'sos' },
    { root: 'Controller', name: 'Controller', scope: 'system', parents: ['Family'] },
    { root: 'OwnPump', name: 'Own pump', scope: 'system', parents: ['Family', 'Line'] },
    { root: 'Line', name: 'Pumps', scope: 'virtual' },
    { root: 'OtherPump', name: 'Compatible pump', scope: 'system', parents: ['Line'] },
    { root: 'Records', name: 'Hospital records', scope: 'system' },
];
const origin: Record<string, string> = {
    OwnPump: 'memo::SystemOriginKind::internal',
    OtherPump: 'memo::SystemOriginKind::external',
    Records: 'external',
};

describe('workspaceTree', () => {
    it('puts each workspace under every parent memo-tools names: the own pump is in the family and in the line', () => {
        const tree = workspaceTree(options, root => origin[root]);
        expect(tree.map(node => node.root)).toEqual(['Family', 'Records', 'Line']);
        expect(tree[0].children.map(node => node.root)).toEqual(['Controller', 'OwnPump']);
        expect(tree[2].children.map(node => node.root)).toEqual(['OtherPump', 'OwnPump']);
    });

    it('lists a system once, in its group, when the system of systems holds that group too', () => {
        const held = options.map(option => (option.root === 'Line' ? { ...option, parents: ['Family'] } : option));
        const [family] = workspaceTree(held, root => origin[root]);
        expect(family.children.map(node => node.root)).toEqual(['Controller', 'Line']);
        expect(family.children[1].children.map(node => node.root)).toEqual(['OtherPump', 'OwnPump']);
    });

    it('keeps who builds a system as a fact about it, not a place: both pumps are in the line', () => {
        const line = workspaceTree(options, root => origin[root])[2];
        expect(line.children.map(node => [node.name, node.origin])).toEqual([['Compatible pump', 'external'], ['Own pump', 'internal']]);
    });

    it('lists a workspace whose parent is not offered as a root', () => {
        const tree = workspaceTree([{ root: 'A', name: 'A', scope: 'system', parents: ['Gone'] }], () => undefined);
        expect(tree.map(node => node.root)).toEqual(['A']);
    });
});

describe('systemChoices', () => {
    it('gives picker lines depth first, a virtual system and an external system each with its word', () => {
        const lines = systemChoices(workspaceTree(options, root => origin[root]));
        expect(lines.map(line => [line.label, line.depth, line.tag])).toEqual([
            ['Pump family', 0, undefined],
            ['Controller', 1, undefined],
            ['Own pump', 1, undefined],
            ['Hospital records', 0, 'external'],
            ['Pumps', 0, 'virtual'],
            ['Compatible pump', 1, 'external'],
            ['Own pump', 1, undefined],
        ]);
        expect(new Set(lines.map(line => line.key)).size).toBe(lines.length);
    });

    it('puts a short id before a name when asked', () => {
        const lines = systemChoices(workspaceTree([{ root: 'A', name: 'Arm', scope: 'system' }], () => undefined), node => `SYS-1 · ${node.name}`);
        expect(lines[0].label).toBe('SYS-1 · Arm');
    });
});
