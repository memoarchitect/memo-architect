import { describe, expect, it } from 'vitest';
import { computeContextViewLayout } from '../context-view';

const element = (id: string, kind: string, name = id, attributes: Record<string, string> = {}) =>
    ({ id, kind, name, construct: 'part', layer: 'operational', file: 'test.sysml', attributes });
const model = (elements: Record<string, any>, relationships: any[]) => ({ elements, relationships, errors: [] }) as any;

describe('system context view template', () => {
    it('keeps captions outside the frame and prefers an authored usage label over its definition', () => {
        const definition = element('deviceType', 'System', 'Monitoring device', { label: 'Monitoring device' });
        const device = { ...element('device', 'System'), shortName: 'device', typedBy: definition.id };
        const actor = element('operator', 'User');
        const data = model({ device, deviceType: definition, operator: actor }, [{
            id: 'operate', type: 'interactsInContext', sourceId: actor.id, targetId: device.id,
            attributes: { interactionLabel: 'Starts acquisition', contextSide: 'actor' },
        }]);
        const draw = () => computeContextViewLayout(data, undefined, { subjectElement: device.id });
        const { nodes, edges } = draw();
        expect(nodes.find(n => n.id === device.id)?.data.label).toBe('Monitoring device');
        const frame = nodes.find(n => n.type === 'contextBoundary')!;
        const person = nodes.find(n => n.id === actor.id)!;
        const caption = edges[0].data?.labelPoint as { x: number };
        expect(caption.x - 80).toBeGreaterThan(person.position.x + Number(person.style?.width));
        expect(caption.x + 80).toBeLessThan(frame.position.x);
        device.name = 'Bedside monitor';
        expect(draw().nodes.find(n => n.id === device.id)?.data.label).toBe('Bedside monitor');
    });

    it('reads the glyph from the side, so a device named *Actor is not a person', () => {
        // `InfusionPumpSystemActor` is equipment. Deciding the
        // glyph from the kind string drew it as a stick figure; deciding it
        // from the compass side draws it as the box it is.
        const system = element('pump', 'OperationalEntity', 'Pump', { contextRole: 'systemOfInterest' });
        const physician = element('doc', 'ClinicianActor', 'Clinician');
        const recorder = element('rec', 'HospitalRecordingSystemActor', 'Recording System');
        const layout = computeContextViewLayout(model({ system, physician, recorder }, [
            { id: 'r1', type: 'interactsInContext', sourceId: 'doc', targetId: 'pump' },
            { id: 'r2', type: 'interactsInContext', sourceId: 'rec', targetId: 'pump' },
        ]), 'Pump Context');

        expect(layout.edges.find(edge => edge.id === 'r1')?.label).toBe('');
        expect(layout.nodes.find(n => n.id === 'doc')?.data).toMatchObject({ category: 'person' });
        expect(layout.nodes.find(n => n.id === 'rec')?.data).toMatchObject({ category: 'system' });
    });

    it('aligns participant cards of different name lengths in equal-size outside columns', () => {
        const host = element('host', 'System');
        const people = ['a', 'b'].map((id, index) => element(id, 'User', index ? 'A much longer participant name' : 'Operator'));
        const devices = ['c', 'd'].map((id, index) => element(id, 'System', index ? 'External recording and monitoring station' : 'Recorder'));
        const participants = [...people, ...devices];
        const elements = Object.fromEntries([host, ...participants].map(item => [item.id, item]));
        const links = participants.map(item => ({ id: item.id, type: 'interactsInContext', sourceId: item.id, targetId: host.id }));
        const sides = new Map([['a', 'left'], ['b', 'left'], ['c', 'right'], ['d', 'right']] as const);
        const { nodes } = computeContextViewLayout(model(elements, links), undefined, { subjectElement: host.id, participantSides: sides });
        const cards = nodes.filter(node => node.type === 'contextExternal');
        expect(cards).toHaveLength(4);
        expect(new Set(cards.map(node => `${node.style.width} × ${node.style.height}`)).size).toBe(1);
        expect(cards.find(node => node.id === 'a')?.position.x).toBe(cards.find(node => node.id === 'b')?.position.x);
        expect(cards.find(node => node.id === 'c')?.position.x).toBe(cards.find(node => node.id === 'd')?.position.x);
    });

    it('puts a person on the left whichever way the exchange points', () => {
        // Placement by data direction sent a clinician to the right as soon as
        // the system told them more than they told it. What something IS beats
        // which way its arrows point.
        const system = element('pump', 'OperationalEntity', 'Pump', { contextRole: 'systemOfInterest' });
        const physician = element('doc', 'ClinicianActor', 'Clinician');
        const layout = computeContextViewLayout(model({ system, physician }, [
            { id: 'r1', type: 'interactsInContext', sourceId: 'doc', targetId: 'pump' },
        ]), 'Pump Context');

        const doc = layout.nodes.find(n => n.id === 'doc')!;
        const pump = layout.nodes.find(n => n.id === 'pump')!;
        expect(doc.position.x).toBeLessThan(pump.position.x);
        expect(doc.data).toMatchObject({ category: 'person' });
    });

    it('draws each spoke as one straight segment', () => {
        // A star routed orthogonally detours every spoke around the hub it is
        // pointing at. There is nothing between an entity and the system.
        const system = element('pump', 'OperationalEntity', 'Pump', { contextRole: 'systemOfInterest' });
        const a = element('a', 'User', 'Operator');
        const b = element('b', 'OperationalEntity', 'Hospital Network');
        const layout = computeContextViewLayout(model({ system, a, b }, [
            { id: 'r1', type: 'interactsInContext', sourceId: 'a', targetId: 'pump' },
            { id: 'r2', type: 'interactsInContext', sourceId: 'b', targetId: 'pump' },
        ]), 'Pump Context');

        expect(layout.edges).toHaveLength(2);
        for (const edge of layout.edges) {
            expect(edge.data?.routing).toBe('straight');
            expect(edge.data?.points).toHaveLength(2);
        }
    });

    it('bends each spoke along the axes when asked, leaving it straight by default', () => {
        const system = element('pump', 'OperationalEntity', 'Pump', { contextRole: 'systemOfInterest' });
        const a = element('a', 'User', 'Operator');
        const relationships = [{ id: 'r1', type: 'interactsInContext', sourceId: 'a', targetId: 'pump' }];
        const bent = computeContextViewLayout(model({ system, a }, relationships), 'Pump Context', { edgeStyle: 'elbow' });
        const edge = bent.edges[0];
        expect(edge.data?.routing).toBe('elbow');
        const points = edge.data?.points as { x: number; y: number }[];
        expect(points).toHaveLength(4);
        // Every segment runs along one axis.
        for (let i = 1; i < points.length; i++) expect(points[i].x === points[i - 1].x || points[i].y === points[i - 1].y).toBe(true);
        expect(computeContextViewLayout(model({ system, a }, relationships), 'Pump Context').edges[0].data?.points).toHaveLength(2);
    });

    it('never doubles back when it bends a spoke: each segment turns a right angle or goes straight on', () => {
        const system = element('pump', 'OperationalEntity', 'Pump', { contextRole: 'systemOfInterest' });
        const people = ['p1', 'p2', 'p3', 'p4'].map(id => element(id, 'ClinicianActor', id));
        const equipment = ['e1', 'e2', 'e3', 'e4', 'e5'].map(id => element(id, 'OperationalEntity', id));
        const elements = Object.fromEntries([system, ...people, ...equipment].map(e => [e.id, e]));
        const relationships = [...people.map((p, i) => ({ id: `a${i}`, type: 'interactsInContext', sourceId: p.id, targetId: 'pump' })),
            ...equipment.map((e, i) => ({ id: `b${i}`, type: 'interactsInContext', sourceId: e.id, targetId: 'pump' }))];
        for (const edgeStyle of ['elbow', 'rounded'] as const) {
            const layout = computeContextViewLayout(model(elements, relationships), 'Pump Context', { edgeStyle });
            for (const edge of layout.edges) {
                const points = edge.data?.points as { x: number; y: number }[];
                for (let i = 2; i < points.length; i++) {
                    const before = { x: points[i - 1].x - points[i - 2].x, y: points[i - 1].y - points[i - 2].y };
                    const after = { x: points[i].x - points[i - 1].x, y: points[i].y - points[i - 1].y };
                    // A reversal would be a segment running back along the one before it.
                    expect(before.x * after.x + before.y * after.y, `${edge.id} reverses`).toBeGreaterThanOrEqual(0);
                }
            }
        }
    });

    it('draws one black-box system inside a system boundary and participants outside it', () => {
        const system = element('pump', 'OperationalEntity', 'Infusion Pump', { contextRole: 'systemOfInterest' });
        const clinician = element('clinician', 'User', 'Clinician');
        const pharmacy = element('pharmacy', 'OperationalEntity', 'Pharmacy Information System');
        const environment = element('home', 'UseContext', 'Home Care Environment');
        const layout = computeContextViewLayout(model({ system, clinician, pharmacy, environment }, [
            { id: 'interact', type: 'interactsInContext', sourceId: 'clinician', targetId: 'pump' },
            { id: 'exchange', type: 'interactsInContext', sourceId: 'pharmacy', targetId: 'pump' },
            { id: 'context', type: 'interactsInContext', sourceId: 'home', targetId: 'pump' },
        ]), 'Infusion Pump Context');

        const boundary = layout.nodes.find(node => node.id === '__context_boundary__')!;
        const systemNode = layout.nodes.find(node => node.id === 'pump')!;
        expect(boundary).toMatchObject({ type: 'contextBoundary', data: { isFrame: true } });
        expect(systemNode).toMatchObject({ type: 'contextSystem', parentId: '__context_boundary__', extent: 'parent' });
        expect(layout.nodes.filter(node => node.type === 'contextExternal')).toHaveLength(3);
        expect(layout.nodes.find(node => node.id === 'clinician')?.data).toMatchObject({ category: 'person' });
        expect(layout.nodes.find(node => node.id === 'pharmacy')?.data).toMatchObject({ category: 'system' });
        expect(layout.nodes.find(node => node.id === 'home')?.data).toMatchObject({ category: 'environment' });
        expect(layout.edges).toHaveLength(3);
        expect(layout.edges.every(edge => edge.type === 'useCaseEdge' && Boolean(edge.data?.sourceOffset))).toBe(true);
    });

    it('keeps unrelated internal details out of the context presentation', () => {
        const system = element('pump', 'OperationalEntity', 'Infusion Pump', { contextRole: 'systemOfInterest' });
        const patient = element('patient', 'User', 'Patient');
        const internal = element('motor', 'LogicalComponent', 'Motor Controller');
        const layout = computeContextViewLayout(model({ system, patient, internal }, [
            { id: 'care', type: 'interactsInContext', sourceId: 'patient', targetId: 'pump' },
        ]));
        expect(layout.nodes.map(node => node.id)).not.toContain('motor');
        expect(layout.nodes.map(node => node.id)).toEqual(expect.arrayContaining(['pump', 'patient']));
    });

    it('places InteractsInContext participants on their authored sides and uses its verb label', () => {
        const system = element('pump', 'OperationalEntity', 'Irrigation Pump', { contextRole: 'systemOfInterest' });
        const surgeon = element('surgeon', 'User', 'Surgeon');
        const mains = element('mains', 'OperationalEntity', 'Mains Power');
        const hospital = element('hospital', 'UseEnvironment', 'Hospital Facility');
        const use = element('use', 'UseContext', 'Clinical use constraints');
        const layout = computeContextViewLayout(model({ system, surgeon, mains, hospital, use }, [
            { id: 'actor', type: 'interactsInContext', sourceId: 'surgeon', targetId: 'pump', attributes: { contextSide: "ContextSideKind::'actor'", interactionLabel: 'Directs procedure' } },
            { id: 'external', type: 'interactsInContext', sourceId: 'mains', targetId: 'pump', attributes: { contextSide: 'ContextSideKind::externalSystem', interactionLabel: 'Electrical power' } },
            { id: 'environment', type: 'interactsInContext', sourceId: 'hospital', targetId: 'pump', attributes: { contextSide: 'ContextSideKind::environment', interactionLabel: 'Environmental conditions' } },
            { id: 'constraint', type: 'interactsInContext', sourceId: 'use', targetId: 'pump', attributes: { contextSide: "ContextSideKind::'constraint'", interactionLabel: 'Intended use' } },
        ]));
        const node = (id: string) => layout.nodes.find(candidate => candidate.id === id)!;
        const pump = node('pump');
        expect(node('surgeon').position.x).toBeLessThan(pump.position.x);
        expect(node('mains').position.x).toBeGreaterThan(pump.position.x);
        expect(node('hospital').position.y).toBeLessThan(pump.position.y);
        expect(node('use').position.y).toBeGreaterThan(pump.position.y);
        expect(layout.nodes.find(node => node.id === 'use')?.data).toMatchObject({ category: 'constraint' });
        expect(layout.edges.find(edge => edge.id === 'actor')?.label).toBe('Directs procedure');
    });

    it('excludes generic links, use settings and interactions targeting a different boundary', () => {
        const elements = Object.fromEntries(['host', 'other', 'device', 'user'].map(id => [id, element(id, 'System')]));
        const input = model(elements, [
            ...['connect', 'flow', 'appliesInContext'].map(type => ({ id: type, type, sourceId: 'device', targetId: 'host' })),
            { id: 'other', type: 'interactsInContext', sourceId: 'device', targetId: 'other' },
            { id: 'shown', type: 'suppliesPower', sourceId: 'user', targetId: 'host' },
        ]);
        input.registries = { relationships: [{ name: 'suppliesPower', sysmlName: 'SuppliesPower', superType: 'InteractsInContext' }] };
        const layout = computeContextViewLayout(input, 'Context', { subjectElement: 'host' });
        expect(layout.edges.map(edge => edge.id)).toEqual(['shown']);
        expect(layout.nodes.map(node => node.id)).not.toContain('device');
    });

    it('honors the view selection instead of laying out unrelated context relationships', () => {
        const pump = element('pump', 'OperationalEntity', 'Irrigation Pump', { contextRole: 'systemOfInterest' });
        const clinician = element('clinician', 'User', 'Clinician');
        const network = element('network', 'OperationalEntity', 'Hospital Network');
        const layout = computeContextViewLayout(model({ pump, clinician, network }, [
            { id: 'shown', type: 'interactsInContext', sourceId: 'clinician', targetId: 'pump' },
            { id: 'hidden', type: 'connect', sourceId: 'network', targetId: 'pump' },
        ]), 'Pump Context', {
            viewpointFilter: element => element.id !== 'network',
            relationshipTypes: ['InteractsInContext'],
        });
        expect(layout.nodes.map(node => node.id)).toEqual(expect.arrayContaining(['pump', 'clinician']));
        expect(layout.nodes.map(node => node.id)).not.toContain('network');
        expect(layout.edges.map(edge => edge.id)).toEqual(['shown']);
    });

    describe('the system of interest', () => {
        const hospital = element('hospitalEpRecordingSystem', 'OperationalEntity', 'Hospital EP Recording System');
        const product = element('mainSystem', 'OperationalEntity', 'Main System');
        const doc = element('doc', 'User', 'Physician');
        const relationships = [
            { id: 'r1', type: 'interactsInContext', sourceId: 'hospitalEpRecordingSystem', targetId: 'mainSystem' },
            { id: 'r2', type: 'interactsInContext', sourceId: 'doc', targetId: 'mainSystem' },
        ];
        const hub = (layout: ReturnType<typeof computeContextViewLayout>) => layout.nodes.find(n => n.type === 'contextSystem')?.id;

        it('is the view\'s subjectElement, whatever the ids say', () => {
            // The hospital recorder is listed first and has "system" in its name: it used to win.
            const layout = computeContextViewLayout(model({ hospital, product, doc }, relationships), 'Context',
                { subjectElement: 'mainSystem' });
            expect(hub(layout)).toBe('mainSystem');
        });

        it('is not picked because its name contains "system"', () => {
            // No subject, no flag: the most connected element, not the first with "system" in its name.
            const layout = computeContextViewLayout(model({ hospital, product, doc }, relationships), 'Context');
            expect(hub(layout)).toBe('mainSystem');
        });

        it('is the one flagged element, over a more connected one', () => {
            const flagged = element('hospitalEpRecordingSystem', 'OperationalEntity', 'Hospital', { isSystemOfInterest: 'true' });
            const layout = computeContextViewLayout(model({ flagged, product, doc }, relationships), 'Context');
            expect(hub(layout)).toBe('hospitalEpRecordingSystem');
        });
    });
});
