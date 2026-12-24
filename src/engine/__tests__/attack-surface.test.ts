import { describe, it, expect } from 'vitest';
import { attackSurface } from '../analysis/attack-surface.js';
import { portFamilyByKind } from '../analysis/interface-parts.js';
import type { MemoElement, MemoModelDTO, MemoRelationship } from '../index.js';

const element = (id: string, construct: string, kind: string, extra: Partial<MemoElement> = {}): MemoElement => ({
    id, name: id.split('::').pop()!, shortName: id.split('::').pop()!, kind, layer: 'logical', construct, doc: '', attributes: {}, file: 'a.sysml',
    ...(id.includes('::') ? { owner: id.slice(0, id.lastIndexOf('::')) } : {}), ...extra,
} as MemoElement);
const rel = (id: string, type: string, sourceId: string, targetId: string, attributes?: Record<string, string>): MemoRelationship =>
    ({ id, type, sourceId, targetId, sourceEnd: '', targetEnd: '', file: '', attributes } as MemoRelationship);

/**
 * A monitor and a server, each a system. The monitor's hardware and software are parts of their own that only
 * workspace membership ties to it. Its software hands a network port over to an inner node.
 */
function model(extra: MemoElement[] = [], links: MemoRelationship[] = []): MemoModelDTO {
    const elements = [
        element('Monitor', 'part', 'System', { isDefinition: true }), element('Server', 'part', 'System', { isDefinition: true }),
        element('monitor', 'part', 'Monitor'), element('server', 'part', 'Server'),
        element('server::api', 'port', 'NetworkPort'),
        element('box', 'part', 'Assembly'), element('box::service', 'port', 'UsbPort'), element('box::board', 'part', 'Assembly'),
        element('box::board::debug', 'port', 'UsbPort'), element('box::board::chip', 'part', 'Assembly'), element('box::board::chip::pin', 'port', 'UsbPort'),
        element('app', 'part', 'Software'), element('app::net', 'port', 'NetworkPort'),
        element('node', 'part', 'Software'), element('node::net', 'port', 'NetworkPort'), element('node::bus', 'port', 'NetworkPort'),
        element('store', 'part', 'Software'), element('store::bus', 'port', 'NetworkPort'),
        element('loose', 'part', 'Software'), element('loose::p', 'port', 'NetworkPort'),
        element('nurse', 'part', 'User'),
        ...extra,
    ];
    return {
        errors: [],
        elements: Object.fromEntries(elements.map(e => [e.id, e])),
        relationships: [
            rel('outer', 'interface', 'app::net', 'server::api'), rel('inner', 'interface', 'server::api', 'node::net'),
            rel('hand', 'handsOver', 'app::net', 'node::net'), rel('inside', 'interface', 'node::bus', 'store::bus'),
            rel('ctx', 'interactsInContext', 'nurse', 'monitor', { interactionLabel: 'Reads values' }),
            rel('odd', 'connect', 'store::bus', 'loose::p'),
            rel('pin', 'connect', 'box::board::chip::pin', 'box::board'),
            ...links,
        ],
        registries: {
            relationships: [{ name: 'composes' }],
            kinds: [
                { name: 'MemoElement', construct: 'part def' }, { name: 'MemoPort', construct: 'port def', superType: 'MemoElement' },
                { name: 'PhysicalPort', construct: 'port def', superType: 'MemoPort' }, { name: 'UsbPort', construct: 'port def', superType: 'PhysicalPort' },
                { name: 'NetworkPort', construct: 'port def', superType: 'MemoPort' },
                { name: 'AttackSurface', construct: 'part def' }, { name: 'AttackSurfaceExclusion', construct: 'part def' }, { name: 'SecurityAssessmentScope', construct: 'part def' },
            ],
        },
        workspaceMembership: {
            workspaces: [{ root: 'Monitor', scope: 'system', name: 'Monitor' }, { root: 'Server', scope: 'system', name: 'Server' }],
            membership: Object.fromEntries([...['box', 'app', 'node', 'store'].map(id => [id, ['Monitor']]), ['server', ['Server']]]),
            definitionOf: { monitor: 'Monitor', server: 'Server' }, shared: [], unassigned: [], missingSystem: false,
        },
    } as unknown as MemoModelDTO;
}
const ids = (m: MemoModelDTO, subject: string, group: string) => attackSurface(m, subject).entryPoints.filter(e => e.group === group).map(e => e.id).sort();

describe('attackSurface', () => {
    it('finds the ports joined to something outside, through the system\'s own software, once per way in', () => {
        const [entry, ...more] = attackSurface(model(), 'Monitor').entryPoints.filter(e => e.group === 'connected');
        expect(more).toEqual([]);
        expect(entry).toMatchObject({ id: 'app::net', partId: 'app', outside: ['server'], portFamily: 'NetworkPort' });
        expect(entry.interfaces.map(link => link.id).sort()).toEqual(['inner', 'outer']);
    });
    it('lists unjoined ports of the outermost parts only', () => {
        const deep = element('box::board::chip::spare', 'port', 'UsbPort');
        expect(ids(model([deep]), 'monitor', 'open')).toEqual(['box::board::debug', 'box::service']);
    });
    it('names a participant no interface is modeled for', () => {
        expect(attackSurface(model(), 'Monitor').entryPoints.find(e => e.group === 'participant')).toMatchObject({ id: 'nurse', carries: ['Reads values'] });
    });
    it('does not count a link to an element no system holds', () => {
        const result = attackSurface(model(), 'Monitor');
        expect(result.unknownSide.map(link => link.id)).toEqual(['odd']);
        expect(result.entryPoints.some(e => e.id === 'store::bus')).toBe(false);
    });
    it('marks what an attack surface confirms, and reports a reference it cannot read', () => {
        const known = element('usb', 'part', 'AttackSurface', { attributes: { exposedElement: 'box.service, box.gone' } });
        const result = attackSurface(model([known]), 'Monitor');
        expect(result.entryPoints.find(e => e.id === 'box::service')?.confirmedBy).toEqual(['usb']);
        expect(result.entryPoints.find(e => e.id === 'app::net')?.confirmedBy).toEqual([]);
        expect(result.unresolved).toEqual([{ elementId: 'usb', attribute: 'exposedElement', name: 'box.gone' }]);
    });
    it('marks what an exclusion dismisses, several ports at once', () => {
        const sealed = element('sealed', 'part', 'AttackSurfaceExclusion', { attributes: { excludedElement: 'box.service, box::board::debug' } });
        const open = attackSurface(model([sealed]), 'Monitor').entryPoints.filter(e => e.group === 'open');
        expect(open.map(e => [e.id, e.dismissedBy, e.confirmedBy])).toEqual(expect.arrayContaining([['box::service', ['sealed'], []], ['box::board::debug', ['sealed'], []]]));
    });
    it('reads a decision named like what it is about, and a part name two packages use', () => {
        const named = element('sec::nurse', 'part', 'AttackSurface', { attributes: { exposedElement: 'nurse' } });
        const cable = element('sec::cable', 'part', 'AttackSurface', { attributes: { exposedElement: 'box.service' } });
        const other = element('other::box', 'part', 'Assembly');
        const { entryPoints, unresolved } = attackSurface(model([named, cable, other]), 'Monitor');
        expect(entryPoints.find(e => e.id === 'nurse')?.confirmedBy).toEqual(['sec::nurse']);
        expect(entryPoints.find(e => e.id === 'box::service')?.confirmedBy).toEqual(['sec::cable']);
        expect(unresolved).toEqual([]);
    });
    it('lists a port its part states again once, and not as open when it is joined', () => {
        const again = [element('Lead', 'part', 'Assembly', { isDefinition: true }), element('Lead::end', 'port', 'UsbPort'), element('lead', 'part', 'Lead'), element('lead::end', 'port', 'UsbPort')];
        const joined = model(again, [rel('plug', 'interface', 'lead::end', 'box::service')]);
        joined.workspaceMembership!.membership.lead = ['Monitor'];
        joined.workspaceMembership!.definitionOf.lead = 'Lead';
        expect(attackSurface(joined, 'Monitor').entryPoints.filter(e => /ead::end$/.test(e.id))).toEqual([]);
    });
    it('follows a scope: its units, and what it puts outside', () => {
        const scope = element('scope', 'part', 'SecurityAssessmentScope', { attributes: { assessedSystem: 'monitor', assessedUnit: 'box, node', outsideElement: 'store' } });
        const result = attackSurface(model([scope]), 'scope');
        expect(result.entryPoints.find(e => e.id === 'node::bus')).toMatchObject({ group: 'connected', unitId: 'node', outside: ['store'] });
        expect(result.entryPoints.find(e => e.id === 'box::board::debug')?.unitId).toBe('box');
    });
    it('reads a port family under a root port definition that specializes an element type', () => {
        expect(portFamilyByKind(model()).get('UsbPort')).toBe('PhysicalPort');
    });
});
