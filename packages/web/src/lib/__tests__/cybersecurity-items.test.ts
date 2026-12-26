import { expect, it } from 'vitest';
import type { MemoModelDTO } from '@engine/browser';
import { exploreSoftwareOverview } from '../hierarchy-explore';

const kind = (name: string, namespace: string[], superType?: string) => ({ name, label: name, namespace, superType, construct: 'part', attributes: {} });
const element = (id: string, of: string, owner?: string) => ({ id, name: id, kind: of, construct: 'part', owner, attributes: {} });

it('lists what the ontology declares under cybersecurity, and nothing for a word in a name', () => {
    const cyber = ['assurance', 'cybersecurity'];
    const elements = [
        element('pump', 'System'),
        element('pump::radio', 'AttackSurface', 'pump'),
        element('pump::spoofing', 'WirelessThreat', 'pump'),
        element('pump::cybersecurityLabel', 'LogicalComponent', 'pump'),
    ];
    const model = {
        elements: Object.fromEntries(elements.map(entry => [entry.id, entry])),
        relationships: elements.slice(1).map(entry => ({ id: `has-${entry.id}`, type: 'composes', sourceId: 'pump', targetId: entry.id, attributes: {} })),
        registries: { kinds: [
            kind('System', ['architecture']), kind('LogicalComponent', ['architecture']),
            kind('AttackSurface', cyber), kind('Threat', cyber), kind('WirelessThreat', ['project'], 'Threat'),
        ] },
        diagrams: [],
    } as unknown as MemoModelDTO;
    expect(exploreSoftwareOverview(model, 'pump').cybersecurityItems.map(item => item.id)).toEqual(['pump::radio', 'pump::spoofing']);
});
