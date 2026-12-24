import { describe, expect, it } from 'vitest';
import type { MemoModelDTO } from '@engine/browser';
import { exploreSoftwareOverview } from '../hierarchy-explore';
import { securityItemsOfSystem } from '../security-items';

const element = (id: string, kind: string, attributes: Record<string, string> = {}) => ({ id, name: id, kind, construct: 'part', attributes });
const cyber = (name: string, items: string[] = [], superType?: string) => ({ name, label: name, namespace: ['assurance', 'cybersecurity'], construct: 'part def', attributes: [], items: items.map(item => ({ name: item, isReference: true })), superType });
const link = (type: string, sourceId: string, targetId: string) => ({ id: `${sourceId}${targetId}`, type, sourceId, targetId, attributes: {} });
const items = [
    element('app', 'SoftwareComponent'), element('other', 'SoftwareComponent'),
    element('images', 'CybersecurityAsset', { holder: 'app' }), element('swap', 'Threat'), element('flaw', 'NetworkFlaw', { affectedElement: 'app, other' }),
    element('elsewhere', 'Threat'), element('loose', 'Threat', { attackVector: 'app' }),
];
const model = {
    elements: Object.fromEntries(items.map(item => [item.id, item])),
    relationships: [link('threatenedBy', 'images', 'swap'), link('threatenedBy', 'images', 'elsewhere')],
    registries: { relationships: [], kinds: [{ name: 'SoftwareComponent', label: 'x', namespace: ['architecture'], attributes: [] }, cyber('CybersecurityAsset', ['holder']), cyber('Threat'), cyber('Vulnerability', ['affectedElement']), cyber('NetworkFlaw', [], 'Vulnerability')] },
    workspaceMembership: { workspaces: [{ root: 'Pump', scope: 'system' }, { root: 'Server', scope: 'system' }], membership: { app: ['Pump'], other: ['Server'] }, home: { elsewhere: 'Server' }, definitionOf: {} },
    diagrams: [],
} as unknown as MemoModelDTO;

describe('the cybersecurity elements declared beside what they are about', () => {
    it('are a system\'s by reference or relation, and never another system\'s', () => {
        expect(securityItemsOfSystem(model, 'Pump').map(item => item.id).sort()).toEqual(['flaw', 'images', 'swap']);
        expect(securityItemsOfSystem(model, 'Server').map(item => item.id).sort()).toEqual(['flaw']);
    });
    it('are counted for the software they name', () => {
        expect(exploreSoftwareOverview(model, 'other').cybersecurityItems.map(item => item.id)).toContain('flaw');
    });
});
