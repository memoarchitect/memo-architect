// A made-up fleet for the widget tests: two carts that share a little, and the few links each widget reads.
import type { MemoElement, MemoModelDTO } from '@engine/browser';

type Extra = Partial<Omit<MemoElement, 'attributes'>> & { attributes?: Record<string, string> };
const element = (id: string, kind: string, name: string, extra: Extra = {}): MemoElement => ({
    id, name, kind, construct: 'part', layer: '', file: 'model/fleet.sysml', package: 'fleet', shortId: id.toUpperCase(), displayId: id.toUpperCase(), attributes: {}, ...extra,
}) as MemoElement;
const requirement = (id: string, name: string, type: string, extra: Extra = {}) =>
    element(id, 'Requirement', name, { construct: 'requirement', ...extra, attributes: { requirementType: `RequirementTypeKind::${type}`, ...extra.attributes } });
const risk = (id: string, name: string, severity?: string, probability?: string, attributes: Record<string, string> = {}) => element(id, 'Risk', name, {
    attributes: { ...(severity ? { severityEstimate: `SeverityKind::${severity}` } : {}), ...(probability ? { probabilityEstimate: `ProbabilityKind::${probability}` } : {}), ...attributes },
});
const port = (id: string, owner: string, direction: string) => element(id, 'DataPort', id.split('.').pop()!, { construct: 'port', owner, attributes: { direction } });

const elements = [
    element('fleet', 'SystemOfSystems', 'Cart fleet', { isDefinition: true }),
    element('mower', 'System', 'Mower', { isDefinition: true }),
    element('sweeper', 'System', 'Sweeper', { isDefinition: true }),
    requirement('r-10', 'Stop at an edge', 'system', { package: 'fleet::driving', doc: 'The mower shall stop at an edge.', attributes: { shortDescription: 'Edge stop.', rationale: 'A fall damages it.', sourceFolder: 'Drive | Safety' } }),
    requirement('r-2', 'Cut to a set height', 'software', { package: 'fleet::cutting' }),
    requirement('r-loose', 'Used and homed nowhere', 'system'),
    requirement('r-lost', 'In no system at all', 'system'),
    requirement('soup-shared', 'Clock library accuracy', 'soup'),
    requirement('soup-other', 'Brush library licence', 'soup'),
    requirement('r-fleet', 'Fleet colours', 'system'),
    requirement('r-sweep', 'Collect leaves', 'system'),
    element('t-1', 'VerificationCase', 'Edge test'),
    risk('k-1', 'Runs over an edge', 'critical', 'probable', { residualSeverityEstimate: 'SeverityKind::critical', residualProbabilityEstimate: 'ProbabilityKind::improbable' }),
    risk('k-2', 'Cuts too low', 'minor', 'remote'),
    risk('k-3', 'Not looked at yet'),
    element('c-1', 'RiskControlMeasure', 'Edge sensor'),
    element('fm-1', 'FailureMode', 'Sensor goes blind'),
    element('drive', 'LogicalComponent', 'Drive', { owner: 'mower' }),
    element('blade', 'LogicalComponent', 'Blade', { owner: 'mower' }),
    port('drive.out', 'drive', 'out'), port('blade.in', 'blade', 'in'), port('mower.power', 'mower', 'in'),
    element('drive-hw', 'HardwareSystem', 'Drive electronics'),
    element('board', 'HardwareComponent', 'Motor board', { owner: 'drive-hw', typedBy: 'Board' }),
    element('Board', 'HardwareComponent', 'Board', { isDefinition: true }),
    element('chip', 'HardwareComponent', 'Chip', { owner: 'Board' }),
    element('spare', 'HardwareComponent', 'Spare board', { owner: 'chip', typedBy: 'Board' }),
    element('mower-sw', 'SoftwareSystem', 'Mower software'),
    element('sweeper-sw', 'SoftwareSystem', 'Sweeper software'),
    element('s-home', 'UIElement', 'Home screen'), element('s-key', 'UIElement', 'Keypad'), element('s-brush', 'UIElement', 'Brush screen'), element('s-stray', 'UIElement', 'Stray screen'),
];

const link = (type: string, sourceId: string, targetId: string) =>
    ({ id: `${type}:${sourceId}:${targetId}`, type, sourceId, targetId, sourceEnd: 'source', targetEnd: 'target', file: 'model/fleet.sysml' });
const relationships = [
    link('verifiedBy', 'r-10', 't-1'), link('mitigates', 'c-1', 'k-1'), link('derivesFrom', 'k-1', 'r-10'), link('hasFailureMode', 'board', 'fm-1'),
    link('realizedBy', 'drive', 'drive-hw'), link('flow', 'drive.out', 'blade.in'), link('flow', 'mower.power', 'drive.out'),
    link('composes', 'mower-sw', 's-home'), link('composes', 's-home', 's-key'), link('composes', 'sweeper-sw', 's-brush'),
];

const KINDS: Record<string, string> = {
    SystemOfSystems: 'LogicalComponent', System: 'LogicalComponent', HardwareSystem: 'PhysicalElement', HardwareComponent: 'PhysicalElement', SoftwareSystem: 'SoftwareElement', UIElement: 'SoftwareElement',
};
const words = (name: string) => name.replace(/([a-z])([A-Z])/g, (_, a: string, b: string) => `${a} ${b.toLowerCase()}`).replace(/^./, first => first.toUpperCase());
const otherThanMower: Record<string, string> = {
    fleet: 'fleet', sweeper: 'sweeper', 'soup-shared': 'fleet', 'r-fleet': 'fleet', 'soup-other': 'sweeper', 'r-sweep': 'sweeper', 'sweeper-sw': 'sweeper', 's-brush': 'sweeper',
};
const nowhere = new Set(['r-loose', 'r-lost', 's-stray']);

export const fleet = {
    elements: Object.fromEntries(elements.map(item => [item.id, item])),
    relationships, errors: [], diagrams: [], sourceHashes: { 'model/fleet.sysml': 'x' },
    registries: {
        kinds: [...new Set([...elements.map(({ kind }) => kind), 'PhysicalElement', 'SoftwareElement'])].map(name => ({ name, label: words(name), superType: KINDS[name], attributes: [] })),
        relationships: [...new Set([...relationships.map(({ type }) => type), 'containsPart', 'scopedTo', 'navigatesTo'])].map(name => ({ name, label: words(name), attributes: [] })),
    },
    enumerations: [
        { name: 'SeverityKind', literals: ['negligible', 'minor', 'serious', 'critical', 'catastrophic'] },
        { name: 'ProbabilityKind', literals: ['incredible', 'improbable', 'remote', 'occasional', 'probable', 'frequent'] },
    ],
    workspaceMembership: {
        workspaces: [
            { root: 'fleet', scope: 'sos', name: 'Cart fleet' },
            { root: 'sweeper', scope: 'system', name: 'Sweeper', parents: ['fleet'] },
            { root: 'mower', scope: 'system', name: 'Mower', parents: ['fleet'] },
        ],
        home: Object.fromEntries(elements.filter(({ id }) => !nowhere.has(id)).map(({ id }) => [id, otherThanMower[id] ?? 'mower'])),
        // The mower uses what the fleet shares, and also two things of the sweeper's.
        membership: { 'soup-shared': ['fleet', 'mower'], 'r-fleet': ['fleet', 'mower'], 'soup-other': ['sweeper', 'mower'], 'r-sweep': ['sweeper', 'mower'], 'r-loose': ['mower'] },
        shared: [], unassigned: [], definitionOf: { board: 'Board', spare: 'Board' }, missingSystem: false,
    },
} as unknown as MemoModelDTO;

export const of = (...ids: string[]) => ids.map(id => fleet.elements[id]);
