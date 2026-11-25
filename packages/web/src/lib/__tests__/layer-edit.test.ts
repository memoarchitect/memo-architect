import { describe, expect, it } from 'vitest';
import type { MemoElement, MemoModelDTO } from '@memoarchitect/tools/browser';
import { deletionScope, layerTree, moveTargets, ownedPorts, siblingParts } from '../layer-read-view';
import { tracesItself } from '../use-trace-link-editing';
import { renamedId } from '../../views/templates/rename-element';
import { connectorLabelText } from '../../views/templates/interconnection-view';
import type { DsmAxisEntry } from '../../analysis/dsm-hierarchy';

const kinds = [
    { name: 'MemoPart', label: 'Part', layer: 'core', construct: 'part def' },
    { name: 'LogicalComponent', label: 'Logical component', layer: 'logical', construct: 'part def', superType: 'MemoPart' },
    { name: 'System', label: 'System', layer: 'logical', construct: 'part def', superType: 'LogicalComponent' },
];
const element = (id: string, kind: string, extra: Partial<MemoElement> = {}): MemoElement =>
    ({ id, name: id.split('::').pop()!, kind, construct: 'part', layer: 'logical', file: 'm.sysml', package: 'p', attributes: {}, ...extra });
const composes = (parent: string, child: string) => ({ id: `c:${child}`, type: 'composes', sourceId: parent, targetId: child });

/** A system whose definition holds a controller and an end effector that holds a drive with a port. */
function model(): MemoModelDTO {
    const elements = [
        element('p::Arm', 'System', { isDefinition: true }),
        element('p::arm', 'System'),
        element('p::Arm::controller', 'LogicalComponent', { owner: 'p::Arm' }),
        element('p::Arm::effector', 'LogicalComponent', { owner: 'p::Arm' }),
        element('p::Arm::effector::drive', 'LogicalComponent', { owner: 'p::Arm::effector' }),
        element('p::Arm::effector::drive::cmd', 'LogicalPort', { construct: 'port', owner: 'p::Arm::effector::drive' }),
    ];
    return {
        elements: Object.fromEntries(elements.map(item => [item.id, item])),
        relationships: [
            composes('p::Arm', 'p::Arm::controller'), composes('p::Arm', 'p::Arm::effector'), composes('p::Arm::effector', 'p::Arm::effector::drive'),
            { id: 'link', type: 'logicalConnector', sourceId: 'p::Arm::controller', targetId: 'p::Arm::effector::drive' },
            { id: 'other', type: 'logicalConnector', sourceId: 'p::Arm::controller', targetId: 'p::Arm' },
        ],
        registries: { kinds, relationships: [{ name: 'composes' }] },
        workspaceMembership: {
            workspaces: [{ root: 'p::arm', scope: 'system' }], definitionOf: { 'p::arm': 'p::Arm' },
            membership: Object.fromEntries(elements.map(item => [item.id, ['p::arm']])), unassigned: [],
        },
    } as unknown as MemoModelDTO;
}

describe('the Edit panel', () => {
    it('lists, before deleting a part, the parts and ports inside it and the links that name any of them, not its nesting', () => {
        const scope = deletionScope(model(), 'p::Arm::effector');
        expect(scope.parts.map(part => part.id)).toEqual(['p::Arm::effector::drive']);
        expect(scope.ports.map(port => port.id)).toEqual(['p::Arm::effector::drive::cmd']);
        expect(scope.links.map(link => link.id)).toEqual(['link']);
    });

    it('moves a part anywhere else in the tree, never into itself, what it holds, or where it already is', () => {
        const tree = layerTree(model(), 'p::arm', ['LogicalComponent'])!;
        expect(moveTargets(tree, 'p::Arm::effector').map(part => part.id)).toEqual(['p::Arm::controller']);
        expect(moveTargets(tree, 'p::Arm::effector::drive').map(part => part.id)).toEqual(['p::Arm', 'p::Arm::controller']);
        expect(siblingParts(tree, 'p::Arm::controller').map(part => part.id)).toEqual(['p::Arm::effector']);
        expect(ownedPorts(model(), 'p::Arm::effector::drive').map(port => port.id)).toEqual(['p::Arm::effector::drive::cmd']);
    });

    it('names an element from its label among its siblings, keeping its own name free to reuse', () => {
        const elements = model().elements;
        expect(renamedId(elements, 'p::Arm::effector', 'Tool end')).toBe('p::Arm::toolEnd');
        expect(renamedId(elements, 'p::Arm::effector', 'Effector')).toBe('p::Arm::effector');
        expect(renamedId(elements, 'p::Arm::effector', 'Controller')).not.toBe('p::Arm::controller');
        expect(renamedId(elements, 'p::Arm::effector', '…')).toBeUndefined();
    });
});

describe('a trace line', () => {
    const entry = (children: number, expanded: boolean, isElement = true) =>
        ({ node: { isElement, children: Array.from({ length: children }) }, expanded } as unknown as DsmAxisEntry);
    it('is traced itself when it holds nothing or is opened, and stands for what it holds when folded', () => {
        expect(tracesItself(entry(0, false))).toBe(true);
        expect(tracesItself(entry(2, true))).toBe(true);
        expect(tracesItself(entry(2, false))).toBe(false);
        expect(tracesItself(entry(0, false, false))).toBe(false);
    });
});

describe('an interface on the drawing', () => {
    it('reads by its name and its type, and a usage carrying its type\'s label is not labelled by it', () => {
        const drawn = { ...model(), registries: { kinds, relationships: [
            { name: 'interface', label: 'Interface', sysmlConstruct: 'interface def' },
            { name: 'servoDriveLink', label: 'Servo drive link', sysmlConstruct: 'interface def' },
        ] } } as unknown as MemoModelDTO;
        const rel = { id: 'r', type: 'interface', kind: 'ServoDriveLink', shortName: 'wristDriveLink', attributes: { label: 'Servo drive link' } };
        expect(connectorLabelText(rel as never, drawn)).toBe('wristDriveLink : Servo drive link');
        expect(connectorLabelText({ ...rel, attributes: { label: 'Wrist bus' } } as never, drawn)).toBe('Wrist bus');
    });
});
