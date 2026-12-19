import { describe, expect, it } from 'vitest';
import type { MemoElement, MemoModelDTO, ValidationResult } from '@engine/browser';
import { addableKinds, changeMarks, connectionKindsBetween, connectionsAcrossLevels, innerParts, interfaceOptions, partFilters, proposedConnections, roughConnections, shownOnly, crossLayerBadges, layerOpenItems, layerTree, layerTrees, layerZooms, placementForest, placementTarget, placementTree, type PlacementNode } from '../layer-read-view';
import { bundleMembers, connectorLabelText, foldedAtDepth, shownBoxOf, summarizeConnectors } from '../../views/templates/interconnection-view';

const kinds = [
    { name: 'MemoPart', label: 'Part', layer: 'core', construct: 'part def' },
    { name: 'LogicalComponent', label: 'Logical component', layer: 'logical', construct: 'part def', superType: 'MemoPart' },
    { name: 'System', label: 'System', layer: 'logical', construct: 'part def', superType: 'LogicalComponent' },
    { name: 'PhysicalElement', label: 'Physical element', layer: 'implementation', construct: 'part def', superType: 'MemoPart' },
    { name: 'HardwareComponent', label: 'Hardware component', layer: 'implementation', construct: 'part def', superType: 'PhysicalElement' },
    { name: 'SoftwareElement', label: 'Software element', layer: 'implementation', construct: 'part def', superType: 'MemoPart' },
];
const element = (id: string, kind: string, extra: Partial<MemoElement> = {}): MemoElement =>
    ({ id, name: id.split('::').pop()!, kind, construct: 'part', layer: 'logical', file: 'm.sysml', package: 'p', attributes: {}, ...extra });
const composes = (parent: string, child: string) => ({ id: `c:${child}`, type: 'composes', sourceId: parent, targetId: child });

/** A system usage typed by a definition that owns the parts, as a model declares it. */
function model(): MemoModelDTO {
    const elements = [
        element('p::PumpSystem', 'System', { isDefinition: true }),
        element('p::pump', 'System', { attributes: { usageType: 'PumpSystem' } }),
        element('p::PumpSystem::safety', 'LogicalComponent', { owner: 'p::PumpSystem' }),
        element('p::PumpSystem::safety::arbiter', 'LogicalComponent', { owner: 'p::PumpSystem::safety' }),
        element('p::PumpSystem::safety::port', 'DataPort', { construct: 'port', owner: 'p::PumpSystem::safety' }),
        element('p::PumpSystem::delivery', 'LogicalComponent', { owner: 'p::PumpSystem' }),
        element('p::PumpSystem::board', 'HardwareComponent', { owner: 'p::PumpSystem' }),
        element('p::loose', 'LogicalComponent'),
    ];
    return {
        elements: Object.fromEntries(elements.map(item => [item.id, item])),
        relationships: [
            composes('p::PumpSystem', 'p::PumpSystem::safety'), composes('p::PumpSystem::safety', 'p::PumpSystem::safety::arbiter'),
            composes('p::PumpSystem', 'p::PumpSystem::delivery'), composes('p::PumpSystem', 'p::PumpSystem::board'),
        ],
        registries: { kinds, relationships: [{ name: 'composes' }] },
        workspaceMembership: {
            workspaces: [{ root: 'p::pump', scope: 'system' }], definitionOf: { 'p::pump': 'p::PumpSystem' },
            membership: Object.fromEntries(elements.filter(item => item.id !== 'p::loose').map(item => [item.id, ['p::pump']])), unassigned: [],
        },
    } as unknown as MemoModelDTO;
}

describe('a layer read view', () => {
    it('draws the system inside its definition, nests by ownership, and never nests another layer', () => {
        const tree = layerTree(model(), 'p::pump', ['LogicalComponent'])!;
        expect(tree.frameId).toBe('p::PumpSystem');
        expect(tree.parts.map(part => part.name)).toEqual(['PumpSystem', 'safety', 'arbiter', 'delivery']);
        // The hardware board is owned by the system but is another layer's: allocation, not nesting.
        expect(tree.elementIds).not.toContain('p::PumpSystem::board');
        // Ports come along so connectors to them land on their owner's box.
        expect(tree.elementIds).toContain('p::PumpSystem::safety::port');
    });

    it('lists a loose component on every system page, with its rule status from the whole model, and offers its placement', () => {
        const violation = (elementId: string, ruleId = 'R-PLACE') => ({ ruleId, description: 'Place it. More detail.', severity: 'error' as const, elementId, elementKind: 'LogicalComponent', elementName: elementId, layer: 'logical' });
        const validation = {
            violations: [violation('p::loose')], rulesEvaluated: 1, rulesPassed: 0, rulesVacuous: 0, timestamp: 0,
            ruleResults: { 'R-PLACE': { subjects: 4, failed: 1 } },
            byWorkspace: { 'p::pump': { violations: [violation('p::PumpSystem::delivery', 'R-LINK')], rulesEvaluated: 1, rulesPassed: 0, rulesVacuous: 0, timestamp: 0, ruleResults: { 'R-PLACE': { subjects: 3, failed: 0 } } } },
        } as ValidationResult;
        const rules = layerOpenItems(model(), validation, 'p::pump', ['LogicalComponent']);
        expect(rules.map(rule => rule.ruleId)).toEqual(['R-LINK', 'R-PLACE']);
        const place = rules.find(rule => rule.ruleId === 'R-PLACE')!;
        expect(place.status).toBe('partly');
        expect(place.items.map(item => [item.violation.elementId, item.unplaced])).toEqual([['p::loose', true]]);
        // A placed element is fixed some other way.
        expect(rules.find(rule => rule.ruleId === 'R-LINK')!.items[0].unplaced).toBe(false);
    });

    it('places under the definition when the system usage holds no parts of its own', () => {
        const source = model();
        expect(placementTarget(source, source.elements['p::pump'])).toBe('p::PumpSystem');
        expect(placementTarget(source, source.elements['p::PumpSystem::safety'])).toBe('p::PumpSystem::safety');
    });
});

describe('a selected box', () => {
    const connected = (): MemoModelDTO => {
        const source = model();
        source.relationships.push(...[
            { id: 'r1', type: 'logicalConnector', sourceId: 'p::PumpSystem::safety::arbiter', targetId: 'p::PumpSystem::delivery' },
            { id: 'r2', type: 'logicalConnector', sourceId: 'p::PumpSystem::delivery', targetId: 'p::PumpSystem::safety::port' },
        ] as unknown as MemoModelDTO['relationships']);
        return source;
    };

    it('shows what it connects to across levels, each inside what holds it, and nothing else', () => {
        const source = connected();
        const tree = layerTree(source, 'p::pump', ['LogicalComponent'])!;
        const arbiter = connectionsAcrossLevels(source, tree, 'p::PumpSystem::safety::arbiter');
        expect(arbiter.neighbours).toEqual(['p::PumpSystem::delivery']);
        expect(arbiter.elementIds).toEqual(['p::PumpSystem', 'p::PumpSystem::safety', 'p::PumpSystem::safety::arbiter',
            'p::PumpSystem::delivery', 'p::PumpSystem::safety::port']);
        // A connection at a box's port is the box's: delivery reaches safety through its port, and the arbiter inside it.
        expect(connectionsAcrossLevels(source, tree, 'p::PumpSystem::delivery').neighbours.sort())
            .toEqual(['p::PumpSystem::safety', 'p::PumpSystem::safety::arbiter']);
    });

    it('follows a boundary port\'s bind to the part inside that the connection reaches', () => {
        const source = model();
        const inner = element('p::PumpSystem::safety::arbiter::in', 'DataPort', { construct: 'port', owner: 'p::PumpSystem::safety::arbiter' });
        source.elements[inner.id] = inner;
        // As the registry and the builder spell it: the language-native entry `bind`, and relationships of type `bind`.
        source.registries!.relationships.push({ name: 'bind', nativeKeyword: 'bind', sysmlName: 'BindingConnector' } as never);
        source.relationships.push(...[
            { id: 'r2', type: 'logicalConnector', sourceId: 'p::PumpSystem::delivery', targetId: 'p::PumpSystem::safety::port' },
            { id: 'b1', type: 'bind', sourceId: 'p::PumpSystem::safety::port', targetId: inner.id },
        ] as unknown as MemoModelDTO['relationships']);
        const tree = layerTree(source, 'p::pump', ['LogicalComponent'])!;
        const delivery = connectionsAcrossLevels(source, tree, 'p::PumpSystem::delivery');
        expect(delivery.neighbours).toEqual(['p::PumpSystem::safety::arbiter']);
        // What holds the inner part is drawn around it.
        expect(delivery.elementIds).toContain('p::PumpSystem::safety');
    });

    it('shows only itself and what holds it when nothing connects to it', () => {
        const source = model();
        const tree = layerTree(source, 'p::pump', ['LogicalComponent'])!;
        expect(connectionsAcrossLevels(source, tree, 'p::PumpSystem::delivery'))
            .toEqual({ elementIds: ['p::PumpSystem', 'p::PumpSystem::delivery'], neighbours: [] });
    });

    it('is offered parts of the layer\'s kinds only, never another layer\'s', () => {
        const source = model();
        const offered = addableKinds(source, source.elements['p::PumpSystem::safety'], ['LogicalComponent']).map(kind => kind.name);
        expect(offered).toContain('LogicalComponent');
        expect(offered).not.toContain('HardwareComponent');
        expect(offered).not.toContain('SoftwareElement');
    });
});

describe('proposed connections', () => {
    const action = (id: string) => element(id, 'SystemFunction', { construct: 'action', layer: 'functional' });
    /** fnSense on the arbiter (inside safety) flows to fnDeliver on delivery; a step of fnSense is allocated nowhere. */
    const flowing = (extra: object[] = []): MemoModelDTO => {
        const source = model();
        for (const fn of [action('p::fnSense'), action('p::fnDeliver'), action('p::chain::sense')]) source.elements[fn.id] = fn;
        source.relationships.push(...[
            { id: 'a1', type: 'allocatedTo', sourceId: 'p::fnSense', targetId: 'p::PumpSystem::safety::arbiter' },
            { id: 'a2', type: 'allocatedTo', sourceId: 'p::fnDeliver', targetId: 'p::PumpSystem::delivery' },
            { id: 'f1', type: 'flow', sourceId: 'p::fnSense', sourceEnd: 'out', targetId: 'p::fnDeliver', targetEnd: 'in' },
            ...extra,
        ] as unknown as MemoModelDTO['relationships']);
        source.registries = { ...source.registries!, relationships: [
            { name: 'composes' }, { name: 'allocatedTo', nativeKeyword: 'allocate' }, { name: 'flow' }, { name: 'subsets' }, { name: 'logicalConnector' },
        ] } as unknown as MemoModelDTO['registries'];
        return source;
    };
    const proposed = (source: MemoModelDTO) =>
        proposedConnections(source, layerTree(source, 'p::pump', ['LogicalComponent'])!).map(p => [p.sourceId, p.targetId, p.ownerId, p.flows.map(f => f.id)]);

    it('connect the siblings that hold the two functions, in their common owner', () => {
        expect(proposed(flowing())).toEqual([['p::PumpSystem::safety', 'p::PumpSystem::delivery', 'p::PumpSystem', ['f1']]]);
    });

    it('are not proposed once any connection joins the two siblings, at any depth', () => {
        expect(proposed(flowing([{ id: 'c1', type: 'logicalConnector', sourceId: 'p::PumpSystem::safety::arbiter', targetId: 'p::PumpSystem::delivery' }]))).toEqual([]);
    });

    it('read a step as the function it subsets', () => {
        const source = flowing();
        source.relationships = source.relationships.filter(r => r.id !== 'f1');
        source.relationships.push(...[
            { id: 's1', type: 'subsets', sourceId: 'p::chain::sense', targetId: 'p::fnSense' },
            { id: 'f2', type: 'flow', sourceId: 'p::chain::sense', sourceEnd: 'out', targetId: 'p::fnDeliver', targetEnd: 'in' },
        ] as unknown as MemoModelDTO['relationships']);
        expect(proposed(source)).toEqual([['p::PumpSystem::safety', 'p::PumpSystem::delivery', 'p::PumpSystem', ['f2']]]);
    });

    it('say what passes, from the item type of the parameters a functional exchange joins', () => {
        const source = flowing();
        source.elements['p::fnSense'].parameters = [{ name: 'out', direction: 'out', type: 'FlowRate' }] as never;
        const [proposal] = proposedConnections(source, layerTree(source, 'p::pump', ['LogicalComponent'])!);
        expect([proposal.items, proposal.orderOnly]).toEqual([['FlowRate'], false]);
    });

    it('propose two steps that only follow one another as order only, and an exchange between them once only', () => {
        const source = flowing();
        source.relationships = source.relationships.filter(r => r.id !== 'f1');
        source.registries!.kinds.push({ name: 'FunctionalFlow', label: 'Functional flow', layer: 'functional', construct: 'action def' } as never);
        source.elements['p::chain'] = element('p::chain', 'FunctionalFlow', { construct: 'action', layer: 'functional' });
        source.elements['p::chain::deliver'] = { ...action('p::chain::deliver'), parentAction: 'p::chain', owner: 'p::chain' };
        source.elements['p::chain::sense'] = { ...source.elements['p::chain::sense'], parentAction: 'p::chain', owner: 'p::chain' };
        source.relationships.push(...[
            { id: 's1', type: 'subsets', sourceId: 'p::chain::sense', targetId: 'p::fnSense' },
            { id: 's2', type: 'subsets', sourceId: 'p::chain::deliver', targetId: 'p::fnDeliver' },
            { id: 'q1', type: 'succession', sourceId: 'p::chain::sense', targetId: 'p::chain::deliver' },
        ] as unknown as MemoModelDTO['relationships']);
        const tree = layerTree(source, 'p::pump', ['LogicalComponent'])!;
        expect(proposedConnections(source, tree).map(p => [p.flows.map(f => f.id), p.orderOnly])).toEqual([[['q1'], true]]);
        source.relationships.push({ id: 'x1', type: 'flow', sourceId: 'p::chain::sense', sourceEnd: 'out', targetId: 'p::chain::deliver', targetEnd: 'in' } as never);
        expect(proposedConnections(source, tree).map(p => [p.flows.map(f => f.id), p.orderOnly])).toEqual([[['x1'], false]]);
    });

    it('propose nothing between a part and what holds it', () => {
        const source = flowing();
        source.relationships = source.relationships.map(r => r.id === 'a2' ? { ...r, targetId: 'p::pump' } : r);
        expect(proposed(source)).toEqual([]);
    });

    it('are written as the connectors the ontology allows between the two parts, never a relation that is not one, an allocation or an interface', () => {
        const source = model();
        source.registries = { ...source.registries!, relationships: [
            { name: 'logicalConnector', sysmlName: 'LogicalConnector', label: 'Logical connector', layer: 'logical', isConnector: true,
                sourceEnd: { name: 'a', type: 'LogicalComponent' }, targetEnd: { name: 'b', type: 'LogicalComponent' } },
            { name: 'independentOf', sysmlName: 'IndependentOf', label: 'Independent of', layer: 'logical',
                sourceEnd: { name: 'a', type: 'LogicalComponent' }, targetEnd: { name: 'b', type: 'LogicalComponent' } },
            { name: 'hardwareLink', sysmlName: 'HardwareLink', label: 'Hardware link', layer: 'implementation', isConnector: true,
                sourceEnd: { name: 'a', type: 'HardwareComponent' }, targetEnd: { name: 'b', type: 'HardwareComponent' } },
            { name: 'componentExchange', sysmlName: 'ComponentExchange', label: 'Component exchange', layer: 'logical', sysmlConstruct: 'interface def', isConnector: true,
                sourceEnd: { name: 'a', type: 'LogicalComponent' }, targetEnd: { name: 'b', type: 'LogicalComponent' } },
            { name: 'allocatedTo', sysmlName: 'Allocate', label: 'Allocated to', layer: 'core', nativeKeyword: 'allocate', sourceEnd: { name: 's' }, targetEnd: { name: 't' } },
        ] } as unknown as MemoModelDTO['registries'];
        expect(connectionKindsBetween(source, 'p::PumpSystem::safety', 'p::PumpSystem::delivery').map(kind => kind.name)).toEqual(['logicalConnector']);
    });
});

describe('making a connection precise', () => {
    const registries = (source: MemoModelDTO) => ({
        kinds: [...source.registries!.kinds,
            { name: 'MemoPort', label: 'Port', layer: 'core', construct: 'port def', isAbstract: true },
            { name: 'LogicalPort', label: 'Logical port', layer: 'logical', construct: 'port def', superType: 'MemoPort' },
            { name: 'DataPort', label: 'Data port', layer: 'logical', construct: 'port def', superType: 'MemoPort' },
            { name: 'PhysicalPort', label: 'Physical port', layer: 'implementation', construct: 'port def', superType: 'MemoPort' },
        ],
        relationships: [
            { name: 'composes', sysmlName: 'Composes', label: 'Composes', layer: 'core', nativeKeyword: 'nesting', sourceEnd: { name: 'parent' }, targetEnd: { name: 'child' } },
            { name: 'logicalConnector', sysmlName: 'LogicalConnector', label: 'Logical connector', layer: 'logical', isConnector: true,
                sourceEnd: { name: 'a', type: 'LogicalComponent' }, targetEnd: { name: 'b', type: 'LogicalComponent' } },
            { name: 'componentExchange', sysmlName: 'ComponentExchange', label: 'Component exchange', layer: 'logical', sysmlConstruct: 'interface def',
                sourceEnd: { name: 'source', construct: 'port' }, targetEnd: { name: 'target', construct: 'port' } },
            { name: 'logicalInterface', sysmlName: 'LogicalInterface', label: 'Logical interface', layer: 'logical', sysmlConstruct: 'interface def',
                sourceEnd: { name: 'providerPort', type: 'LogicalPort' }, targetEnd: { name: 'consumerPort', type: 'LogicalPort', conjugated: true } },
            { name: 'bind', sysmlName: 'BindingConnector', label: 'Binding', layer: 'core', nativeKeyword: 'bind',
                sourceEnd: { name: 'outer', construct: 'port' }, targetEnd: { name: 'inner', construct: 'port' } },
        ],
    }) as unknown as MemoModelDTO['registries'];
    const connected = (extra: object[] = []): MemoModelDTO => {
        const source = model();
        source.registries = registries(source);
        source.relationships.push(...[
            { id: 'r1', type: 'logicalConnector', sourceId: 'p::PumpSystem::safety', targetId: 'p::PumpSystem::delivery' },
            ...extra,
        ] as unknown as MemoModelDTO['relationships']);
        return source;
    };
    const tree = (source: MemoModelDTO) => layerTree(source, 'p::pump', ['LogicalComponent'])!;

    it('applies to a connector between two parts that no interface joins yet', () => {
        const source = connected();
        expect(roughConnections(source, tree(source)).map(c => c.id)).toEqual(['r1']);
    });

    it('goes once an interface joins the two, at a port of a part inside either', () => {
        const source = connected([{ id: 'i1', type: 'componentExchange', sourceId: 'p::PumpSystem::safety::port', targetId: 'p::PumpSystem::delivery' }]);
        expect(roughConnections(source, tree(source))).toEqual([]);
    });

    it('offers the interfaces the ontology allows between a new port on each part, most specific first, the conjugated end conjugated', () => {
        const source = connected();
        const options = interfaceOptions(source, 'p::PumpSystem::safety', 'p::PumpSystem::delivery');
        expect(options.map(o => [o.definition.name, o.sourcePort.kind.name, o.sourcePort.conjugated, o.targetPort.kind.name, o.targetPort.conjugated]))
            .toEqual([['logicalInterface', 'LogicalPort', false, 'LogicalPort', true], ['componentExchange', 'LogicalPort', false, 'LogicalPort', false]]);
    });

    it('reaches inside a part only to a part it declares itself', () => {
        const source = connected();
        expect(innerParts(source, tree(source), 'p::PumpSystem::safety').map(part => part.id)).toEqual(['p::PumpSystem::safety::arbiter']);
        expect(innerParts(source, tree(source), 'p::PumpSystem::delivery')).toEqual([]);
    });
});

describe('showing only what matches', () => {
    const source = () => {
        const base = model();
        base.registries!.kinds.push({ name: 'Subsystem', label: 'Subsystem', layer: 'logical', construct: 'part def', superType: 'LogicalComponent' } as never);
        base.elements['p::PumpSystem::safety'] = { ...base.elements['p::PumpSystem::safety'], kind: 'Subsystem', attributes: { safetyClass: 'SafetyClassKind::C', safetyRelevant: 'true' } };
        base.elements['p::PumpSystem::safety::arbiter'] = { ...base.elements['p::PumpSystem::safety::arbiter'], attributes: { safetyClass: 'SafetyClassKind::C', note: 'free text' } };
        base.elements['p::PumpSystem::delivery'] = { ...base.elements['p::PumpSystem::delivery'], attributes: { safetyClass: 'SafetyClassKind::B' } };
        return base;
    };

    it('offers each kind drawn and each value the parts hold, never one matching all or none', () => {
        const base = source();
        const tree = layerTree(base, 'p::pump', ['LogicalComponent'])!;
        // Logical component is offered beside Subsystem although a Subsystem is a logical component.
        expect(partFilters(base, tree).map(filter => [filter.label, filter.partIds.length])).toEqual([
            ['Logical component', 2], ['Subsystem', 1],
            ['Safety class: B', 1], ['Safety class: C', 2], ['Safety relevant', 1],
        ]);
    });

    it('draws the parts that match with what holds them, up to the frame', () => {
        const base = source();
        const tree = layerTree(base, 'p::pump', ['LogicalComponent'])!;
        const classC = partFilters(base, tree).find(filter => filter.label === 'Safety class: B')!;
        expect(shownOnly(base, tree, classC.partIds).filter(id => base.elements[id]?.construct === 'part').sort())
            .toEqual(['p::PumpSystem', 'p::PumpSystem::delivery']);
        expect(shownOnly(base, tree, ['p::PumpSystem::safety::arbiter'])).toContain('p::PumpSystem::safety');
    });
});

describe('marks for a change', () => {
    const marked = (marks: ReturnType<typeof changeMarks>) => Object.fromEntries([...marks.badges].map(([id, tags]) => [id, tags.map(tag => tag.text)]));

    it('tag what changed and what was added; what a port change is on; never the frame', () => {
        const source = model();
        const tree = layerTree(source, 'p::pump', ['LogicalComponent'])!;
        const marks = changeMarks(source, tree, {
            changed: { elements: [
                { id: 'p::PumpSystem::safety::arbiter', name: 'arbiter', via: 'added' },
                { id: 'p::PumpSystem::safety::port', name: 'port', via: 'added' },
                { id: 'p::PumpSystem', name: 'PumpSystem', via: 'changed' },
            ] },
            reached: {}, changedLinks: [],
        });
        // safety has its own change (a port) and holds one (arbiter added): it says both.
        expect(marked(marks)).toEqual({
            'p::PumpSystem::safety::arbiter': ['Added'],
            'p::PumpSystem::safety': ['Changed', 'Holds a change'],
        });
    });

    it('call a part at the end of a changed link, or one the change reaches, Affected, not Changed: its text did not change', () => {
        const source = model();
        source.relationships.push({ id: 'r9', type: 'logicalConnector', sourceId: 'p::PumpSystem::delivery', targetId: 'p::PumpSystem::safety::port' } as never);
        const tree = layerTree(source, 'p::pump', ['LogicalComponent'])!;
        const marks = changeMarks(source, tree, {
            changed: { elements: [] },
            reached: { logical: [{ id: 'p::PumpSystem::safety::arbiter' }], requirements: [{ id: 'p::req' }] },
            changedLinks: [{ id: 'r9' }, { id: 'elsewhere' }],
        });
        expect(marked(marks)).toEqual({
            'p::PumpSystem::delivery': ['Affected'],
            'p::PumpSystem::safety': ['Affected'],
            'p::PumpSystem::safety::arbiter': ['Affected'],
        });
        // Only a link drawn here is counted and coloured; one elsewhere in the model is not.
        expect([...marks.links]).toEqual(['r9']);
    });

    it('call a part Affected when a definition it inherits from changes, and draw no line for containment', () => {
        const source = model();
        source.elements['p::DataPort'] = { id: 'p::DataPort', name: 'DataPort', shortName: 'DataPort', kind: 'DataPort', construct: 'port', isDefinition: true, layer: 'logical', attributes: {}, file: 'a.sysml' } as never;
        source.elements['p::PumpSystem::safety::port'] = { ...source.elements['p::PumpSystem::safety::port'], portSpec: { type: 'DataPort', isConjugated: false } } as never;
        source.relationships.push({ id: 'r-holds', type: 'composes', sourceId: 'p::PumpSystem::safety', targetId: 'p::PumpSystem::safety::arbiter' } as never);
        const tree = layerTree(source, 'p::pump', ['LogicalComponent'])!;
        const marks = changeMarks(source, tree, { changed: { elements: [{ id: 'p::DataPort', name: 'DataPort', via: 'changed' }] }, reached: {}, changedLinks: [{ id: 'r-holds' }] });
        expect(marked(marks)).toEqual({ 'p::PumpSystem::safety': ['Affected'] });
        expect([...marks.links]).toEqual([]);
    });

    it('list what was removed from this drawing, a deleted link included, and not what another layer lost', () => {
        const source = model();
        source.registries!.relationships.push({ name: 'logicalConnector', label: 'Logical connector' } as never);
        const tree = layerTree(source, 'p::pump', ['LogicalComponent'])!;
        const marks = changeMarks(source, tree, {
            changed: { elements: [
                { id: 'p::PumpSystem::safety::oldPort', name: 'oldPort', via: 'removed' },
                { id: 'p::PumpSystem::board::fuse', name: 'fuse', via: 'removed' },
            ] },
            reached: {}, changedLinks: [],
            removedLinks: [
                { id: 'gone1', type: 'logicalConnector', source: { id: 'p::PumpSystem::delivery', name: 'delivery' }, target: { id: 'p::PumpSystem::safety', name: 'safety' } },
                { id: 'gone2', type: 'connect', source: { id: 'p::PumpSystem::board', name: 'board' }, target: { id: 'p::PumpSystem::board::fuse', name: 'fuse' } },
            ],
        });
        expect(marks.removed).toEqual(['oldPort', 'delivery → safety (logical connector)']);
        // A gone port's end is named with the part it was on.
        const port = changeMarks(source, tree, { changed: { elements: [] }, reached: {}, changedLinks: [],
            removedLinks: [{ id: 'gone3', type: 'logicalConnector', source: { id: 'p::PumpSystem::safety::oldPort', name: 'Old port' }, target: { id: 'p::PumpSystem::delivery', name: 'delivery' } }] });
        expect(port.removed).toEqual(['safety › Old port → delivery (logical connector)']);
        expect(marked(marks)).toEqual({ 'p::PumpSystem::safety': ['Changed'], 'p::PumpSystem::delivery': ['Affected'] });
    });
});

describe('links between folded boxes', () => {
    const children = new Map([['frame', ['a', 'b']], ['a', ['a1', 'a2']], ['b', ['b1']]]);
    it('land on the outermost folded box, and never fold the frame away', () => {
        const shown = shownBoxOf(children, new Set(['a', 'frame']), new Set(['frame']));
        expect(shown('a1')).toBe('a');
        expect(shown('b1')).toBe('b1');
        expect(shown('a')).toBe('a');
    });
    it('bundle into one line per pair of boxes shown, with a count', () => {
        const shown = shownBoxOf(children, new Set(['a', 'b']), new Set(['frame']));
        const link = (id: string, sourceId: string, targetId: string) => ({ id, type: 'connect', sourceId, targetId, attributes: {} }) as never;
        const bundled = summarizeConnectors([link('1', 'a1', 'b1'), link('2', 'a2', 'b1')], shown);
        expect(bundled).toHaveLength(1);
        expect(bundled[0].attributes?.bundleCount).toBe('2');
        expect(bundleMembers(bundled[0])).toEqual(['1', '2']);
    });
    it('read as what they are, by the ontology\'s labels, with a bundle naming each distinct label once and its count', () => {
        const registries = { kinds: [{ name: 'LogicalExchangeItem', label: 'Logical exchange item' }], relationships: [{ name: 'logicalConnector', label: 'Logical connector' }] };
        const link = (id: string, extra: object) => ({ id, sourceId: 'a1', targetId: 'b1', attributes: {}, ...extra }) as never;
        const relationships = [link('1', { type: 'logicalConnector' }), link('2', { type: 'logicalConnector' }), link('3', { type: 'flow', flowItem: 'LogicalExchangeItem' })];
        const linked = { elements: {}, relationships, registries } as unknown as MemoModelDTO;
        expect(connectorLabelText(relationships[0], linked)).toBe('Logical connector');
        expect(connectorLabelText(relationships[2], linked)).toBe('Logical exchange item');
        const [bundle] = summarizeConnectors(relationships, () => 'same');
        expect(connectorLabelText(bundle, linked)).toBe('Logical connector, Logical exchange item · 3');
        // Without the model the labels are as written, and a declared label always wins.
        expect(connectorLabelText(relationships[0])).toBe('logicalConnector');
        expect(connectorLabelText(link('4', { type: 'logicalConnector', attributes: { label: 'Therapy link' } }), linked)).toBe('Therapy link');
    });
});

describe('a drawing opened to a depth', () => {
    const children = new Map([['frame', ['a', 'b']], ['a', ['a1']], ['a1', ['a1x']], ['b', []]]);
    it('folds every box with parts at that depth and below, never a root', () => {
        expect([...foldedAtDepth(children, ['frame'], 1)].sort()).toEqual(['a', 'a1']);
        expect([...foldedAtDepth(children, ['frame'], 2)]).toEqual(['a1']);
        expect(foldedAtDepth(children, ['frame'], 3).size).toBe(0);
        expect(foldedAtDepth(children, ['frame'], 0).has('frame')).toBe(false);
    });
    it('knows how deep the layer tree goes', () => {
        expect(layerTree(model(), 'p::pump', ['LogicalComponent'])!.depth).toBe(2);
    });
});

describe('cross-layer badges', () => {
    it('count what another layer allocates to a part, by its kind, and what the part allocates to, by the relationship', () => {
        const base = model();
        const fn = element('p::fnSafe', 'SystemFunction', { construct: 'action' });
        const sw = element('p::swSafety', 'SoftwareElement');
        const linked = {
            ...base,
            elements: { ...base.elements, [fn.id]: fn, [sw.id]: sw },
            relationships: [...base.relationships,
                { id: 'a1', type: 'allocatedTo', sourceId: fn.id, targetId: 'p::PumpSystem::safety' },
                { id: 'r1', type: 'realizedBy', sourceId: 'p::PumpSystem::safety', targetId: sw.id },
                { id: 'r2', type: 'realizedBy', sourceId: 'p::pump', targetId: sw.id },
                // Within the layer: not a cross-layer count.
                { id: 'a2', type: 'allocatedTo', sourceId: 'p::PumpSystem::delivery', targetId: 'p::PumpSystem::safety' },
                // Not an allocation: never a badge.
                { id: 's1', type: 'satisfies', sourceId: 'p::PumpSystem::safety', targetId: sw.id },
            ],
            registries: { ...base.registries, kinds: [...base.registries!.kinds, { name: 'SystemFunction', label: 'System function' }],
                relationships: [{ name: 'composes' }, { name: 'satisfies', label: 'Satisfies' },
                    { name: 'allocatedTo', label: 'Allocated to', nativeKeyword: 'allocate' },
                    { name: 'realizedBy', label: 'Realized by', sysmlConstruct: 'allocation def' }] },
        } as unknown as MemoModelDTO;
        const tree = layerTree(linked, 'p::pump', ['LogicalComponent'])!;
        const badges = crossLayerBadges(linked, tree.parts.map(part => part.id), ['LogicalComponent']);
        expect(badges.get('p::PumpSystem::safety')).toEqual([
            { text: 'Realized by 1', title: 'swSafety', targets: [sw.id] },
            { text: 'System function 1', title: 'fnSafe (Allocated to)', targets: [fn.id] },
        ]);
        // The frame is the definition; the model allocates from the usage.
        expect(badges.get('p::PumpSystem')).toEqual([{ text: 'Realized by 1', title: 'swSafety', targets: [sw.id] }]);
        expect(badges.has('p::PumpSystem::delivery')).toBe(false);
    });
});

describe('a layer nested per family', () => {
    it('reads each family as its own tree, from the parts of that family that realize the system', () => {
        const base = model();
        const add = (...items: MemoElement[]) => { for (const item of items) base.elements[item.id] = item; };
        add(element('p::device', 'HardwareComponent'), element('p::device::motor', 'HardwareComponent', { owner: 'p::device' }),
            element('p::device::firmware', 'SoftwareElement', { owner: 'p::device' }), element('p::spare', 'HardwareComponent'));
        const realizedBy = (target: string) => ({ id: `r:${target}`, type: 'realizedBy', sourceId: 'p::pump', targetId: target });
        base.relationships.push(...[composes('p::device', 'p::device::motor'), composes('p::device', 'p::device::firmware'),
            realizedBy('p::device'), realizedBy('p::PumpSystem::safety')] as unknown as MemoModelDTO['relationships']);
        const layer = { label: 'Implementation', treeKinds: ['PhysicalElement', 'SoftwareElement'] };
        // A system's workspace is rooted at its definition; the realization is drawn from its usage.
        const [hardware, software] = layerTrees(base, layer, 'p::PumpSystem', ['PhysicalElement', 'SoftwareElement']);
        expect(hardware).toMatchObject({ kind: 'PhysicalElement', label: 'Physical element', roots: ['p::device'], kinds: ['PhysicalElement'] });
        // Walked within its family only: the firmware it owns is software's, and a part realizing nothing is no root.
        expect(hardware.tree!.parts.map(part => part.name)).toEqual(['device', 'motor']);
        expect(software).toMatchObject({ roots: [], tree: undefined });
    });

    it('lists the trees a system has on each nesting layer, leaving out the empty ones, for zooming in from its context', () => {
        const base = model();
        const add = (...items: MemoElement[]) => { for (const item of items) base.elements[item.id] = item; };
        add(element('p::device', 'HardwareComponent'), element('p::device::motor', 'HardwareComponent', { owner: 'p::device' }));
        base.relationships.push(...[composes('p::device', 'p::device::motor'),
            { id: 'r:device', type: 'realizedBy', sourceId: 'p::pump', targetId: 'p::device' }] as unknown as MemoModelDTO['relationships']);
        const zooms = layerZooms(base, [
            { name: 'layerLogical', label: 'Logical', kinds: ['LogicalComponent'] },
            { name: 'layerImplementation', label: 'Implementation', treeKinds: ['PhysicalElement', 'SoftwareElement'], kinds: ['PhysicalElement', 'SoftwareElement'] },
        ], 'p::PumpSystem');
        // Software realizes nothing here, so it is not offered; each entry opens on the first box its tree draws.
        expect(zooms.map(zoom => [zoom.layer, zoom.label, zoom.elementId])).toEqual([
            ['layerLogical', 'Logical', 'p::PumpSystem'],
            ['layerImplementation', 'Implementation · Physical element', 'p::device'],
        ]);
        expect(zooms[1].parts).toBe(1);
    });

    it('is one tree, the system tree, when the layer nests no family apart', () => {
        const [only] = layerTrees(model(), { label: 'Logical' }, 'p::pump', ['LogicalComponent']);
        expect(only.kind).toBeUndefined();
        expect(only).toMatchObject({ label: 'Logical', roots: ['p::pump'] });
        expect(only.tree!.frameId).toBe('p::PumpSystem');
    });
});

describe('a layer placed by allocation', () => {
    const placing = ['hostedBy', 'deploysTo', 'buildsInto'];
    const deployment = () => {
        const base = model();
        const extra = [
            element('p::PumpSystem::swModule', 'SoftwareModule', { owner: 'p::PumpSystem' }),
            element('p::otherModule', 'SoftwareModule'),
            element('p::image', 'SoftwareDeploymentUnit'),
            element('p::strayImage', 'SoftwareDeploymentUnit'),
            element('p::mcu', 'ProcessingNode'),
            element('p::controllerBoard', 'HardwareComponent'),
        ];
        const link = (type: string, sourceId: string, targetId: string) => ({ id: `${type}:${sourceId}`, type, sourceId, targetId });
        return {
            ...base,
            elements: { ...base.elements, ...Object.fromEntries(extra.map(item => [item.id, item])) },
            relationships: [...base.relationships,
                link('buildsInto', 'p::PumpSystem::swModule', 'p::image'), link('buildsInto', 'p::otherModule', 'p::image'),
                link('deploysTo', 'p::image', 'p::mcu'), link('hostedBy', 'p::mcu', 'p::controllerBoard')],
            registries: {
                kinds: [...kinds,
                    { name: 'SoftwareModule', label: 'Software module', layer: 'implementation', construct: 'part def', superType: 'SoftwareElement' },
                    { name: 'SoftwareDeploymentUnit', label: 'Software deployment unit', layer: 'realization', construct: 'part def', superType: 'MemoPart' },
                    { name: 'ProcessingNode', label: 'Processing node', layer: 'realization', construct: 'part def', superType: 'PhysicalElement' }],
                relationships: [{ name: 'composes' },
                    { name: 'buildsInto', label: 'Builds into', sourceEnd: { type: 'SoftwareElement' }, targetEnd: { type: 'SoftwareDeploymentUnit' } },
                    { name: 'deploysTo', label: 'Deploys to', sourceEnd: { type: 'SoftwareDeploymentUnit' }, targetEnd: { type: 'ProcessingNode' } },
                    { name: 'hostedBy', label: 'Hosted by', sourceEnd: { type: 'MemoPart' }, targetEnd: { type: 'MemoPart' } }],
            },
        } as unknown as MemoModelDTO;
    };
    const outline = (node: PlacementNode): unknown => node.children.length
        ? { [`${node.relationship ?? 'root'} ${node.element.name}`]: node.children.map(outline) } : `${node.relationship} ${node.element.name}`;

    it('holds each target\'s sources, reached from the system\'s own parts, with the loose board as the root', () => {
        const forest = placementForest(deployment(), new Set(['p::pump', 'p::PumpSystem::swModule']), placing, ['SoftwareDeploymentUnit', 'ProcessingNode']);
        // What else is built into the image is in it, so it is shown; an image no part of the system reaches is not.
        expect(forest.map(outline)).toEqual([{ 'root controllerBoard': [{ 'hostedBy mcu': [{ 'deploysTo image': ['buildsInto otherModule', 'buildsInto swModule'] }] }] }]);
    });

    it('is drawn as a tree like any other layer, so Show only and the change marks work on it unchanged', () => {
        const source = deployment();
        const tree = placementTree(placementForest(source, new Set(['p::pump', 'p::PumpSystem::swModule']), placing, ['SoftwareDeploymentUnit', 'ProcessingNode']));
        expect(tree.parts.map(part => part.name)).toEqual(['controllerBoard', 'mcu', 'image', 'otherModule', 'swModule']);
        expect(Object.fromEntries(tree.parentOf)).toEqual({ 'p::mcu': 'p::controllerBoard', 'p::image': 'p::mcu', 'p::otherModule': 'p::image', 'p::PumpSystem::swModule': 'p::image' });
        expect(tree.placedBy.get('p::image')).toBe('deploysTo');
        expect(tree.frameId).toBeUndefined();
        expect(tree.depth).toBe(3);
        expect(partFilters(source, tree).map(filter => [filter.label, filter.partIds.length])).toContainEqual(['Software module', 2]);
        const marks = changeMarks(source, tree, { changed: { elements: [{ id: 'p::otherModule', name: 'otherModule', via: 'added' }] }, reached: {}, changedLinks: [] });
        expect(Object.fromEntries([...marks.badges].map(([id, tags]) => [id, tags.map(tag => tag.text)]))).toEqual({
            'p::otherModule': ['Added'], 'p::image': ['Holds a change'], 'p::mcu': ['Holds a change'], 'p::controllerBoard': ['Holds a change'],
        });
    });

    it('reaches nothing from a system none of whose parts is deployed or built', () => {
        expect(placementForest(deployment(), new Set(['p::pump']), placing, ['SoftwareDeploymentUnit', 'ProcessingNode'])).toEqual([]);
    });

    it('chains recursive deployedOn allocations from software components through stacked runtime environments to a hosted node', () => {
        const source = deployment();
        source.elements['p::linux'] = { id: 'p::linux', name: 'linux', kind: 'RuntimeEnvironment', construct: 'part', layer: 'realization', file: 'd.sysml', attributes: {} } as unknown as MemoModelDTO['elements'][string];
        source.elements['p::container'] = { id: 'p::container', name: 'container', kind: 'RuntimeEnvironment', construct: 'part', layer: 'realization', file: 'd.sysml', attributes: {} } as unknown as MemoModelDTO['elements'][string];
        source.elements['p::PumpSystem::ctrlProc'] = { id: 'p::PumpSystem::ctrlProc', name: 'ctrlProc', kind: 'SoftwareProcess', construct: 'part', layer: 'implementation', file: 'd.sysml', attributes: {} } as unknown as MemoModelDTO['elements'][string];
        source.registries!.kinds.push(
            { name: 'RuntimeEnvironment', label: 'Runtime environment', layer: 'realization', construct: 'part' },
            { name: 'SoftwareProcess', label: 'Software process', layer: 'implementation', construct: 'part' },
        );
        source.relationships.push(
            { id: 'd1', type: 'deployedOn', sourceId: 'p::linux', targetId: 'p::mcu', sourceEnd: 'boundElement', targetEnd: 'executionHost', file: 'd.sysml' },
            { id: 'd2', type: 'deployedOn', sourceId: 'p::container', targetId: 'p::linux', sourceEnd: 'boundElement', targetEnd: 'executionHost', file: 'd.sysml' },
            { id: 'd3', type: 'deployedOn', sourceId: 'p::PumpSystem::ctrlProc', targetId: 'p::container', sourceEnd: 'boundElement', targetEnd: 'executionHost', file: 'd.sysml' },
        );
        const forest = placementForest(
            source,
            new Set(['p::pump', 'p::PumpSystem::ctrlProc']),
            [...placing, 'deployedOn'],
            ['SoftwareDeploymentUnit', 'ProcessingNode', 'RuntimeEnvironment'],
        );
        expect(forest.map(outline)).toEqual([{
            'root controllerBoard': [{
                'hostedBy mcu': [
                    { 'deploysTo image': ['buildsInto otherModule', 'buildsInto swModule'] },
                    {
                        'deployedOn linux': [{
                            'deployedOn container': ['deployedOn ctrlProc'],
                        }],
                    },
                ],
            }],
        }]);
    });

    it('lists the rules its steps name, never those other layers\' steps name, and an edge whose ends are its kinds', () => {
        const source = model();
        source.relationships.push({ id: 'rel-9', type: 'connect', sourceId: 'p::PumpSystem::safety', targetId: 'p::PumpSystem::delivery' } as MemoModelDTO['relationships'][number]);
        const violation = (ruleId: string, elementId: string) => ({ ruleId, description: 'D.', severity: 'warning' as const, elementId, elementKind: 'LogicalComponent', elementName: elementId, layer: 'logical' });
        const validation = {
            violations: [violation('R-OWN', 'p::PumpSystem::board'), violation('R-ELSEWHERE', 'p::PumpSystem::delivery'), violation('R-KIND', 'p::PumpSystem::safety'), violation('R-EDGE', 'rel-9')],
            rulesEvaluated: 4, rulesPassed: 0, rulesVacuous: 0, timestamp: 0,
        } as ValidationResult;
        const placement = { own: new Set(['R-OWN']), elsewhere: new Set(['R-ELSEWHERE']) };
        // R-OWN's subject is hardware, not a logical kind: its step's layer lists it all the same.
        expect(layerOpenItems(source, validation, 'p::pump', ['LogicalComponent'], placement).map(rule => rule.ruleId)).toEqual(['R-EDGE', 'R-KIND', 'R-OWN']);
        // The hardware layer lists neither the logical edge nor another layer's rule.
        expect(layerOpenItems(source, validation, 'p::pump', ['HardwareComponent'], { own: new Set(), elsewhere: new Set(['R-OWN']) })).toEqual([]);
    });
});
