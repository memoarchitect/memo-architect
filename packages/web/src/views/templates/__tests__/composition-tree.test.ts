// ─── Composition tree tests (KK-2/KK-3 template structure logic) ────────────

import { describe, it, expect, vi, afterEach } from 'vitest';
import type { MemoElement, MemoRelationship } from '@engine/browser';
import {
    buildCompositionTree, collectTreeIds, containersBelowDepth, pickCompartmentEntries,
    COMPOSITION_REL_TYPES, validateSingleTree, isPortUsage, portCompartmentEntries,
    definitionIndex, definitionLevelElements, definitionLevelComposition, resolveDefinition,
    buildOwnershipTest, warnIfMixedKindFamilies,
    declaredSubject, subtreeOf, dominantRoot, mixedKindsIssue, decompositionLayout,

} from '../composition-tree';
import { generalViewFilter, hierarchyTypesFor, resolveGeneralMode } from '../general-view';

function el(id: string, overrides: Partial<MemoElement> = {}): MemoElement {
    return {
        id,
        name: id,
        kind: 'LogicalComponent',
        construct: 'part',
        layer: 'logical',
        file: 'test.sysml',
        attributes: {},
        ...overrides,
    };
}

function rel(type: string, sourceId: string, targetId: string): MemoRelationship {
    return {
        id: `r-${type}-${sourceId}-${targetId}`,
        type, sourceId, targetId,
        sourceEnd: '', targetEnd: '', file: 'test.sysml',
    };
}

describe('buildCompositionTree', () => {
    it('derives hierarchy from composes relationships among the given elements', () => {
        const elements = [el('device'), el('sensors'), el('airSensor'), el('sw')];
        const rels = [
            rel('composes', 'device', 'sensors'),
            rel('composes', 'sensors', 'airSensor'),
            rel('composes', 'device', 'sw'),
        ];
        const tree = buildCompositionTree(elements, rels);
        expect(tree.roots).toEqual(['device']);
        expect(tree.childrenMap.get('device')).toEqual(['sensors', 'sw']);
        expect(tree.childrenMap.get('sensors')).toEqual(['airSensor']);
    });

    it('supports every composition relationship type', () => {
        expect([...COMPOSITION_REL_TYPES].sort()).toEqual(
            ['aggregation', 'composedOf', 'composes', 'decomposedBy'].sort()
        );
        for (const type of COMPOSITION_REL_TYPES) {
            const tree = buildCompositionTree([el('a'), el('b')], [rel(type, 'a', 'b')]);
            expect(tree.roots).toEqual(['a']);
            expect(tree.childrenMap.get('a')).toEqual(['b']);
        }
    });

    it('accepts an authored hierarchy relation when a BDD declares one', () => {
        const tree = buildCompositionTree(
            [el('operate'), el('monitor')],
            [rel('includes', 'operate', 'monitor')],
            new Set(['includes']),
        );
        expect(tree.roots).toEqual(['operate']);
        expect(tree.childrenMap.get('operate')).toEqual(['monitor']);
    });

    it('ignores edges whose endpoints are outside the element set', () => {
        const tree = buildCompositionTree(
            [el('a'), el('b')],
            [rel('composes', 'a', 'zzz'), rel('composes', 'zzz', 'b')],
        );
        expect(tree.roots.sort()).toEqual(['a', 'b']);
        expect(tree.childrenMap.size).toBe(0);
    });

    it('keeps a single parent per element and tolerates self-references', () => {
        const tree = buildCompositionTree(
            [el('p1'), el('p2'), el('c')],
            [
                rel('composes', 'c', 'c'),
                rel('composes', 'p1', 'c'),
                rel('composedOf', 'p2', 'c'),
            ],
        );
        expect(tree.childrenMap.get('p1')).toEqual(['c']);
        expect(tree.childrenMap.get('p2')).toBeUndefined();
        expect(tree.roots.sort()).toEqual(['p1', 'p2']);
    });

    it('leaves unconnected elements as isolated roots', () => {
        const tree = buildCompositionTree([el('lonely')], []);
        expect(tree.roots).toEqual(['lonely']);
    });
});

describe('collectTreeIds', () => {
    it('collects every element reachable from the roots', () => {
        const tree = buildCompositionTree(
            [el('a'), el('b'), el('c'), el('d')],
            [rel('composes', 'a', 'b'), rel('composes', 'b', 'c')],
        );
        expect([...collectTreeIds(tree)].sort()).toEqual(['a', 'b', 'c', 'd']);
    });
});

describe('validateSingleTree', () => {
    it('rejects forests and floating BDD elements', () => {
        const tree = buildCompositionTree(
            [el('root'), el('child'), el('floating')],
            [rel('composes', 'root', 'child')],
        );
        expect(validateSingleTree(tree)).toEqual({
            rootIds: ['root', 'floating'],
            disconnectedIds: ['floating'],
        });
    });

    it('accepts one connected hierarchy', () => {
        const tree = buildCompositionTree(
            [el('root'), el('child'), el('leaf')],
            [rel('composes', 'root', 'child'), rel('composes', 'child', 'leaf')],
        );
        expect(validateSingleTree(tree)).toBeNull();
    });
});

describe('pickCompartmentEntries', () => {
    it('prefers the short id and short attribute values', () => {
        const entries = pickCompartmentEntries(el('pump', {
            shortId: 'LOG-4711',
            attributes: {
                description: 'A very long prose description that never belongs in a box',
                riskClass: 'ClassC',
                interfaceKind: 'InterfaceKind::digitalSignal',
            },
        }));
        expect(entries[0]).toEqual({ key: 'id', value: 'LOG-4711' });
        expect(entries).toContainEqual({ key: 'riskClass', value: 'ClassC' });
        // Enum references are shown unqualified
        expect(entries).toContainEqual({ key: 'interfaceKind', value: 'digitalSignal' });
    });

    it('skips prose, nested query attributes, and over-long values, and caps the row count', () => {
        const entries = pickCompartmentEntries(el('x', {
            attributes: {
                'selectionQuery.includeLayers': 'a,b',
                longDescription: 'prose',
                tooLong: 'x'.repeat(40),
                a1: 'v1', a2: 'v2', a3: 'v3', a4: 'v4', a5: 'v5',
            },
        }));
        expect(entries.map(e => e.key)).toEqual(['a1', 'a2', 'a3', 'a4']);
    });
});

describe('containersBelowDepth', () => {
    /**
     * The GPCA device interconnect shape: a device frame owning assemblies,
     * each of which owns leaves. The assemblies fold in the overview, leaving
     * the device frame and its immediate parts readable.
     */
    const gpcaTree = () => buildCompositionTree(
        ['device', 'sensors', 'airSensor', 'doorSensor', 'sw', 'tlm', 'alarm', 'board']
            .map(id => el(id)),
        [
            rel('composes', 'device', 'sensors'),
            rel('composes', 'device', 'sw'),
            rel('composes', 'device', 'board'),
            rel('composes', 'sensors', 'airSensor'),
            rel('composes', 'sensors', 'doorSensor'),
            rel('composes', 'sw', 'tlm'),
            rel('composes', 'sw', 'alarm'),
        ],
    );

    it('folds the immediate child containers while leaving the frame open', () => {
        expect(containersBelowDepth(gpcaTree(), 1).sort()).toEqual(['sensors', 'sw']);
    });

    it('folds the containers at and below the given depth, never the leaves', () => {
        // Depth 2 is the leaves below the assemblies, which own nothing.
        expect(containersBelowDepth(gpcaTree(), 2)).toEqual([]);
    });

    it('folds every container including the root at depth 0', () => {
        expect(containersBelowDepth(gpcaTree(), 0).sort()).toEqual(['device', 'sensors', 'sw']);
    });

    it('can fold a deeper container while leaving the overview open', () => {
        // device > sw > subsystem > module: `subsystem` sits at depth 2.
        const tree = buildCompositionTree(
            ['device', 'sw', 'subsystem', 'module'].map(id => el(id)),
            [
                rel('composes', 'device', 'sw'),
                rel('composes', 'sw', 'subsystem'),
                rel('composes', 'subsystem', 'module'),
            ],
        );
        expect(containersBelowDepth(tree, 2)).toEqual(['subsystem']);
    });

    it('terminates on a composition cycle', () => {
        const tree = buildCompositionTree(
            ['a', 'b'].map(id => el(id)),
            [rel('composes', 'a', 'b'), rel('composes', 'b', 'a')],
        );
        expect(() => containersBelowDepth(tree, 2)).not.toThrow();
    });
});

// ─── Ports are features of a block, not boxes beside it ─────────────────────

const port = (id: string, owner: string, type: string): MemoElement =>
    el(id, { construct: 'port', kind: type, owner, portSpec: { type: `pkg::${type}`, isConjugated: false } });

describe('isPortUsage', () => {
    it('is asked of construct, not of the kind name', () => {
        expect(isPortUsage(port('p1', 'ciu', 'PhysicalPort'))).toBe(true);
        // A kind whose NAME ends in "Port" but which is a part is still a part.
        expect(isPortUsage(el('panel', { kind: 'InterfacePanelPort' }))).toBe(false);
    });

    it('admits a port DEFINITION as a node — a def is a block, a usage is a feature', () => {
        expect(isPortUsage(el('PhysicalPort', { construct: 'port', isDefinition: true }))).toBe(false);
    });
});

describe('generalViewFilter', () => {
    it('drops port usages and keeps everything else', () => {
        const elements = [el('ciu'), port('p1', 'ciu', 'PhysicalPort'), el('board')];
        expect(elements.filter(generalViewFilter()).map(e => e.id)).toEqual(['ciu', 'board']);
    });

    it('composes with the view own filter rather than replacing it', () => {
        const elements = [el('ciu'), port('p1', 'ciu', 'PhysicalPort'), el('board')];
        const onlyCiu = generalViewFilter(e => e.id === 'ciu' || e.id === 'p1');
        expect(elements.filter(onlyCiu).map(e => e.id)).toEqual(['ciu']);
    });
});

describe('portCompartmentEntries', () => {
    const model = (els: MemoElement[]) =>
        ({ elements: Object.fromEntries(els.map(e => [e.id, e])), relationships: [] }) as never;

    it('lists an owner ports as name : type rows', () => {
        const p1 = port('toPatient', 'ciu', 'PatientAppliedPort');
        const owner = el('ciu', { ownedPorts: ['toPatient'] });
        expect(portCompartmentEntries(owner, model([owner, p1])))
            .toEqual([{ key: 'toPatient', value: 'PatientAppliedPort' }]);
    });

    it('is empty for a block that declares no ports', () => {
        const owner = el('board');
        expect(portCompartmentEntries(owner, model([owner]))).toEqual([]);
    });

    it('counts the remainder instead of silently truncating', () => {
        const ports = Array.from({ length: 9 }, (_, i) => port(`p${i}`, 'ciu', 'PhysicalPort'));
        const owner = el('ciu', { ownedPorts: ports.map(p => p.id) });
        const rows = portCompartmentEntries(owner, model([owner, ...ports]), 6);
        expect(rows).toHaveLength(7);
        expect(rows[6]).toEqual({ key: '', value: '+3 more ports' });
    });
});

// ─── Only composition makes a parent ─────────────────────────────────────────

describe('hierarchyTypesFor', () => {
    it('keeps the composition types a view declares and drops the rest', () => {
        // The IMS physical decomposition view declares exactly this pair.
        expect([...hierarchyTypesFor(['composes', 'memoLink'])!]).toEqual(['composes']);
    });

    it('lets a view narrow to one composition type', () => {
        expect([...hierarchyTypesFor(['aggregation'])!]).toEqual(['aggregation']);
    });

    it('falls back to every composition type when a view declares none', () => {
        // "Draw flows" is not a statement that the view has no hierarchy.
        expect(hierarchyTypesFor(['flow', 'memoLink'])).toBeUndefined();
        expect(hierarchyTypesFor([])).toBeUndefined();
        expect(hierarchyTypesFor(undefined)).toBeUndefined();
    });

    it('never lets a declared type widen the hierarchy beyond composition', () => {
        for (const t of hierarchyTypesFor(['composes', 'flow', 'memoLink', 'satisfies'])!) {
            expect(COMPOSITION_REL_TYPES.has(t)).toBe(true);
        }
    });
});

describe('buildCompositionTree with a non-composition type', () => {
    it('does not let memoLink invent a parent', () => {
        const elements = [el('ciu'), el('board')];
        const rels = [rel('memoLink', 'ciu', 'board')];
        const viaBoth = buildCompositionTree(elements, rels, new Set(['composes', 'memoLink']));
        expect(viaBoth.roots).toEqual(['ciu']);          // today's behaviour
        const viaComposition = buildCompositionTree(elements, rels, hierarchyTypesFor(['composes', 'memoLink']));
        expect(viaComposition.roots).toEqual(['ciu', 'board']);  // both roots: no composition edge exists
    });
});


// ─── A BDD is a diagram of definitions, and of one subject ──────────────────

const def = (id: string, name = id) => el(id, { name, isDefinition: true });
const use = (id: string, type: string) => el(id, { attributes: { usageType: type } });
const index = (els: MemoElement[]) => definitionIndex(Object.fromEntries(els.map(e => [e.id, e])));
const record = (els: MemoElement[]) => Object.fromEntries(els.map(e => [e.id, e]));

describe('definitionLevelElements', () => {
    it('maps usages to the definitions that type them, deduplicated', () => {
        const els = [use('daq1', 'Board'), use('daq2', 'Board'), def('Board')];
        expect(definitionLevelElements(els, index(els)).map(e => e.id)).toEqual(['Board']);
    });

    it('finds a labelled definition by the name its source declares', () => {
        const board = { ...def('m::Board', 'Processor board'), shortName: 'Board' };
        const labelledBoard = { ...def('m::Panel', 'Board'), shortName: 'Panel' };
        const els = [use('daq', 'm::Board'), labelledBoard, board];
        expect(definitionLevelElements(els.slice(0, 1), index(els)).map(e => e.id)).toEqual(['m::Board']);
    });

    it('drops a usage that defines no block', () => {
        // `action x : ComponentFunction` is classified by an ontology kind, not
        // defined by a block — there is nothing to draw.
        const els = [use('orphan', 'Missing')];
        expect(definitionLevelElements(els, index(els))).toEqual([]);
    });
});

describe('definitionLevelComposition', () => {
    it('reads composition declared on the usage and on the definition alike', () => {
        // controlUnit (usage) composes daqBoard (usage) : Board
        const els = [def('CIU'), use('ciu', 'CIU'), def('Board'), use('daqBoard', 'Board')];
        const rels = [rel('composes', 'ciu', 'daqBoard')];
        const out = definitionLevelComposition(rels, record(els), index(els));
        expect(out.map(r => [r.sourceId, r.targetId])).toEqual([['CIU', 'Board']]);
    });

    it('states a repeated part once — how many is multiplicity, not more edges', () => {
        const els = [def('CIU'), use('ciu', 'CIU'), def('Board'), use('b1', 'Board'), use('b2', 'Board')];
        const rels = [rel('composes', 'ciu', 'b1'), rel('composes', 'ciu', 'b2')];
        expect(definitionLevelComposition(rels, record(els), index(els))).toHaveLength(1);
    });

    it('drops an edge that becomes a self-loop once both ends resolve', () => {
        const els = [def('Board'), use('b', 'Board')];
        const rels = [rel('composes', 'Board', 'b')];
        expect(definitionLevelComposition(rels, record(els), index(els))).toEqual([]);
    });
});

describe('declaredSubject', () => {
    const els = [def('PumpControlUnit', 'PCU'), el('other')];

    it('takes the specifically exposed element, not the wildcard scope', () => {
        const subject = declaredSubject(
            { expose: 'pkg_pcu::PumpControlUnit, pkg_pump::*' }, record(els));
        expect(subject?.id).toBe('PumpControlUnit');
    });

    it('ignores a wildcard-only expose', () => {
        expect(declaredSubject({ expose: 'pkg_ims::*' }, record(els))).toBeUndefined();
    });

    it('falls back to includeElementIds, matched on providedId', () => {
        const tagged = [el('hw', { attributes: { providedId: 'HW-IMS-01' } })];
        const subject = declaredSubject(
            { 'selectionQuery.includeElementIds': 'HW-IMS-01' }, record(tagged));
        expect(subject?.id).toBe('hw');
    });
});

describe('subtreeOf', () => {
    it('keeps what the subject reaches and drops the rest', () => {
        const els = [el('ciu'), el('board'), el('fpga'), el('unrelated')];
        const rels = [rel('composes', 'ciu', 'board'), rel('composes', 'board', 'fpga')];
        const sub = subtreeOf(buildCompositionTree(els, rels), 'ciu');
        expect(sub.roots).toEqual(['ciu']);
        expect([...sub.elements.keys()].sort()).toEqual(['board', 'ciu', 'fpga']);
    });

    it('returns the tree untouched when the root is not in it', () => {
        const els = [el('a')];
        const tree = buildCompositionTree(els, []);
        expect(subtreeOf(tree, 'nope')).toBe(tree);
    });
});

describe('dominantRoot', () => {
    it('picks the root that reaches the most of the diagram', () => {
        const els = [el('big'), el('c1'), el('c2'), el('lonely')];
        const rels = [rel('composes', 'big', 'c1'), rel('composes', 'big', 'c2')];
        expect(dominantRoot(buildCompositionTree(els, rels))).toBe('big');
    });
});

describe('resolveGeneralMode', () => {
    it('honours a declared tree hint when there is a hierarchy', () => {
        expect(resolveGeneralMode({ layoutHint: 'tree' }, true)).toBe('tree');
        expect(resolveGeneralMode({ layoutHint: 'containment' }, true)).toBe('containment');
    });

    it('falls back to graph when the selection composes nothing', () => {
        // An L1 function allocation: seven functions, no composition.
        expect(resolveGeneralMode({ layoutHint: 'tree' }, false)).toBe('graph');
        expect(resolveGeneralMode({ layoutHint: 'containment' }, false)).toBe('graph');
    });

    it('defaults to graph, and assumes a hierarchy when not told', () => {
        expect(resolveGeneralMode(undefined)).toBe('graph');
        expect(resolveGeneralMode({ layoutHint: 'tree' })).toBe('tree');
    });
});

describe('resolveDefinition across constructs', () => {
    const defs = (els: MemoElement[]) => definitionIndex(Object.fromEntries(els.map(e => [e.id, e])));

    it('reads the typing attribute each construct uses', () => {
        const d = el('TreatArrhythmia', { isDefinition: true, construct: 'action' });
        const u = el('sysTreat', {
            construct: 'action', kind: 'SystemFunction',
            attributes: { actionType: 'TreatArrhythmia' },
        });
        expect(resolveDefinition(u, defs([d, u]))?.id).toBe('TreatArrhythmia');
    });

    it('resolves a part usage the same way', () => {
        // Same SysML mechanism, so the same result: `part p : Board`.
        const d = el('Board', { isDefinition: true });
        const u = el('board1', { attributes: { usageType: 'pkg::Board' } });
        expect(resolveDefinition(u, defs([d, u]))?.id).toBe('Board');
    });
});


// ─── `composes` states ownership and mere relation alike ────────────────────

describe('buildOwnershipTest', () => {
    // The shape of the real ontology: families meet below universal roots.
    const kinds = [
        { name: 'MemoAction' }, { name: 'MemoPart' }, { name: 'MemoItem' },
        { name: 'MemoFunction', superType: 'MemoAction' },
        { name: 'SystemFunction', superType: 'MemoFunction' },
        { name: 'ComponentFunction', superType: 'MemoFunction' },
        { name: 'ActionUsage' },
        { name: 'SoftwareElement', superType: 'MemoPart' },
        { name: 'SoftwareSystem', superType: 'SoftwareElement' },
        { name: 'SoftwareComponent', superType: 'SoftwareElement' },
        { name: 'RiskDriver', superType: 'MemoPart' },
        { name: 'Risk', superType: 'RiskDriver' },
        { name: 'RiskItem', superType: 'MemoItem' },
        { name: 'Hazard', superType: 'RiskItem' },
    ];
    const owns = buildOwnershipTest(kinds);
    const of = (kind: string) => ({ ...el('x'), kind } as MemoElement);
    const pair = (a: string, b: string) => owns(of(a), of(b));

    it('owns within a family: a function decomposes into functions', () => {
        expect(pair('SystemFunction', 'ComponentFunction')).toBe(true);
        expect(pair('SoftwareSystem', 'SoftwareComponent')).toBe(true);
        expect(pair('ComponentFunction', 'ComponentFunction')).toBe(true);
    });

    it('does not own across families: an action is DONE BY, not part of', () => {
        expect(pair('ComponentFunction', 'ActionUsage')).toBe(false);
        expect(pair('ActionUsage', 'ComponentFunction')).toBe(false);
    });

    it('does not own what it merely concerns', () => {
        // Risk and Hazard root in different trees entirely.
        expect(pair('Risk', 'Hazard')).toBe(false);
    });

    it('does not let a universal root make everything a family', () => {
        // Both reach MemoPart, and neither owns the other.
        expect(pair('Risk', 'SoftwareSystem')).toBe(false);
    });

    it('nests only owned children in a tree', () => {
        const fn = el('fn', { kind: 'ComponentFunction' });
        const sub = el('sub', { kind: 'ComponentFunction' });
        const act = el('act', { kind: 'ActionUsage' });
        const rels = [rel('composes', 'fn', 'sub'), rel('composes', 'fn', 'act')];
        const tree = buildCompositionTree([fn, sub, act], rels, COMPOSITION_REL_TYPES, owns);
        expect(tree.childrenMap.get('fn')).toEqual(['sub']);
        expect(tree.roots).toContain('act');
    });

    it('nests everything when the registry is unavailable', () => {
        const permissive = buildOwnershipTest(undefined);
        expect(permissive(of('Risk'), of('Hazard'))).toBe(true);
    });
});

describe('warnIfMixedKindFamilies', () => {
    const kinds = [
        { name: 'LogicalComponent', namespace: ['logical'] },
        { name: 'FpgaBoard', namespace: ['implementation'] },
        { name: 'ComponentFunction', namespace: ['functional'] },
        { name: 'Risk', namespace: ['assurance', 'safety_risk'] },
    ];

    afterEach(() => vi.restoreAllMocks());

    it('warns when a tree mixes structural and functional kinds', () => {
        const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const tree = buildCompositionTree(
            [el('board', { kind: 'FpgaBoard' }), el('fn', { kind: 'ComponentFunction' })],
            [],
        );
        warnIfMixedKindFamilies(tree, kinds, 'GEN-3');
        expect(spy).toHaveBeenCalledTimes(1);
        expect(spy.mock.calls[0][0]).toContain('GEN-3');
        expect(spy.mock.calls[0][0]).toContain('functional');
        expect(spy.mock.calls[0][0]).toContain('structural');
    });

    it('does not warn within a single family', () => {
        const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const tree = buildCompositionTree(
            [el('board', { kind: 'FpgaBoard' }), el('sub', { kind: 'LogicalComponent' })],
            [],
        );
        warnIfMixedKindFamilies(tree, kinds, 'GEN-3');
        expect(spy).not.toHaveBeenCalled();
    });

    it('does not warn when a kind outside either family is mixed in', () => {
        const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const tree = buildCompositionTree(
            [el('board', { kind: 'FpgaBoard' }), el('risk', { kind: 'Risk' })],
            [],
        );
        warnIfMixedKindFamilies(tree, kinds, 'GEN-3');
        expect(spy).not.toHaveBeenCalled();
    });

    it('does nothing without a kind registry', () => {
        const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const tree = buildCompositionTree(
            [el('board', { kind: 'FpgaBoard' }), el('fn', { kind: 'ComponentFunction' })],
            [],
        );
        warnIfMixedKindFamilies(tree, undefined, 'GEN-3');
        expect(spy).not.toHaveBeenCalled();
    });
});

describe('mixedKindsIssue', () => {
    const tree = (kinds: string[]) => buildCompositionTree(kinds.map((kind, i) => el(`e${i}`, { kind })), []);
    it('is null for one kind', () => {
        expect(mixedKindsIssue(tree(['SystemFunction', 'SystemFunction']))).toBeNull();
    });
    it('lists each kind, most common first', () => {
        expect(mixedKindsIssue(tree(['ComponentFunction', 'SystemFunction', 'SystemFunction']))?.kinds)
            .toEqual([{ kind: 'SystemFunction', count: 2 }, { kind: 'ComponentFunction', count: 1 }]);
    });

    describe('against the kind registry', () => {
        const registry = [
            { name: 'MemoPart', isAbstract: true, origin: 'ontology' },
            { name: 'LogicalComponent', superType: 'MemoPart', origin: 'ontology' },
            { name: 'System', superType: 'LogicalComponent', origin: 'ontology' },
            { name: 'SystemOfSystems', superType: 'LogicalComponent', origin: 'ontology' },
            { name: 'PhysicalElement', superType: 'MemoPart', origin: 'ontology' },
            { name: 'MemoFunction', superType: 'MemoAction', isAbstract: true, origin: 'ontology' },
            { name: 'MemoAction', isAbstract: true, origin: 'ontology' },
            { name: 'SystemFunction', superType: 'MemoFunction', origin: 'ontology' },
            { name: 'ComponentFunction', superType: 'MemoFunction', origin: 'ontology' },
            { name: 'PumpSystem', superType: 'System', origin: 'project' },
            { name: 'ValveComponent', superType: 'LogicalComponent', origin: 'project' },
            { name: 'PumpBoard', superType: 'PhysicalElement', origin: 'project' },
        ] as const;

        it('treats project definitions as the ontology kind they derive from', () => {
            expect(mixedKindsIssue(tree(['PumpSystem', 'System', 'SystemOfSystems', 'ValveComponent']), registry)).toBeNull();
        });
        it.each(['System', 'Subsystem', 'SystemOfSystems', 'PumpSystem'])('allows hardware and software under %s', root => {
            const kinds = [
                ...registry,
                { name: 'Subsystem', superType: 'LogicalComponent' },
                { name: 'PhysicalComponent', superType: 'PhysicalElement' },
                { name: 'SensorBoard', superType: 'PhysicalComponent', origin: 'project' as const },
                { name: 'SoftwareElement', superType: 'MemoPart', isAbstract: true },
                { name: 'SoftwareComponent', superType: 'SoftwareElement' },
                { name: 'ControllerCode', superType: 'SoftwareComponent', origin: 'project' as const },
            ];
            const blocks = [root, 'SensorBoard', 'ControllerCode'].map(kind => el(kind, { kind }));
            const links = blocks.slice(1).map(child => rel('composes', root, child.id));
            const hierarchy = buildCompositionTree(blocks, links, undefined, buildOwnershipTest(kinds));
            expect(hierarchy.roots).toEqual([root]);
            expect(mixedKindsIssue(hierarchy, kinds)).toBeNull();
            expect(mixedKindsIssue(tree([root, 'SensorBoard', 'SystemFunction']), kinds)).not.toBeNull();
        });
        it('accepts a software system and its components, and physical assemblies and their parts', () => {
            expect(mixedKindsIssue(tree(['SoftwareSystem', 'SoftwareComponent']), registry)).toBeNull();
            expect(mixedKindsIssue(tree(['PhysicalAssembly', 'HardwareComponent']), registry)).toBeNull();
        });
        it('does not treat an abstract meeting point as one kind', () => {
            expect(mixedKindsIssue(tree(['SystemFunction', 'ComponentFunction']), registry)?.kinds).toHaveLength(2);
        });
        it('flags logical and physical parts, which meet only at the root', () => {
            expect(mixedKindsIssue(tree(['ValveComponent', 'PumpBoard']), registry)?.kinds)
                .toEqual([{ kind: 'LogicalComponent', count: 1 }, { kind: 'PhysicalElement', count: 1 }]);
        });
        it('flags a part beside a function', () => {
            expect(mixedKindsIssue(tree(['PumpSystem', 'SystemFunction']), registry)?.kinds)
                .toEqual([{ kind: 'System', count: 1 }, { kind: 'SystemFunction', count: 1 }]);
        });
    });
});

describe('decompositionLayout', () => {
    it('holds tree, containment and table views to a decomposition', () => {
        expect(decompositionLayout('tree')).toBe('tree');
        expect(decompositionLayout('containment')).toBe('containment');
        expect(decompositionLayout('table')).toBe('table');
    });
    it('leaves a general view of definitions free of the tree and kind checks', () => {
        expect(decompositionLayout('force')).toBeUndefined();
        expect(decompositionLayout('grid')).toBeUndefined();
        expect(decompositionLayout(undefined)).toBeUndefined();
    });
});
