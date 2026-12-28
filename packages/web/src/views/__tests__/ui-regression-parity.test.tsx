// @vitest-environment jsdom
// What the pages do today, held still while their insides move onto the shared widgets
// UI widget consolidation parity tests (WS 0). Assertions read what a person meets: roles,
// accessible names, text, what is folded, and what a control writes. Never a class name or how the page is nested.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MemoElement, MemoModelDTO } from '@engine/browser';
import { stubCanvasBrowserApis } from '../../test-support/canvas-browser-apis';

vi.mock('../../store/ws-client', async original => ({ ...await original<object>(), sendElementCreate: vi.fn() }));

import { ElementRelationships } from '../../components/element-profile/ElementRelationships';
import { screenChapters } from '../../lib/ui-screen-book';
import { useModelStore } from '../../store/model-store';
import { CybersecurityPage } from '../DisciplinePages';
import { ElementDetailView } from '../ElementDetailView';
import { NestedSystemExplorerPage } from '../NestedSystemExplorerPage';
import { RequirementsPage } from '../RequirementsPage';
import { RiskOperationsPage } from '../RiskOperationsPage';
import { UiScreensBook } from '../UiScreensBook';

// ─── A small neutral model ───────────────────────────────────────────────────

type Extra = Partial<Omit<MemoElement, 'attributes'>> & { attributes?: Record<string, string> };
const element = (id: string, kind: string, name: string, extra: Extra = {}): MemoElement => ({
    id, name, kind, construct: 'part', layer: '', file: 'model/system.sysml', package: 'demo', shortId: id.toUpperCase(),
    displayId: id.toUpperCase(), attributes: {}, ...extra,
}) as MemoElement;
const link = (type: string, sourceId: string, targetId: string) =>
    ({ id: `${type}:${sourceId}:${targetId}`, type, sourceId, targetId, sourceEnd: 'source', targetEnd: 'target', file: 'model/system.sysml' });

const definition = { isDefinition: true };
const requirement = (id: string, name: string, type: string, extra: Extra = {}) => element(id, 'Requirement', name, {
    construct: 'requirement', layer: 'requirements', ...extra, attributes: { requirementType: `RequirementTypeKind::${type}`, ...extra.attributes },
});

const elements = [
    element('Fleet', 'SystemOfSystems', 'Clinic fleet', definition),
    element('Pump', 'System', 'Infusion pump', definition),
    element('Monitor', 'System', 'Patient monitor', definition),

    // Requirements
    element('need-1', 'Need', 'Deliver fluid safely', { construct: 'requirement' }),
    requirement('req-1', 'Limit flow rate', 'system', { package: 'demo::delivery', doc: 'The pump shall limit the flow rate.', attributes: { rationale: 'Over-infusion harms the patient.' } }),
    requirement('req-2', 'Check rate in software', 'software', { package: 'demo::delivery' }),
    requirement('req-3', 'Hold the reservoir', 'hardware', { package: 'demo::housing' }),
    requirement('soup-1', 'Timer library accuracy', 'soup'),
    requirement('soup-9', 'Display library licence', 'soup'),
    requirement('fleet-1', 'Fleet naming', 'system'),
    requirement('mon-1', 'Show heart rate', 'system'),
    requirement('sec-1', 'Sign updates', 'security', { package: 'demo::delivery' }),
    element('test-1', 'VerificationCase', 'Flow limit test'),

    // Structure
    element('ctrl', 'LogicalComponent', 'Flow controller', { layer: 'logical', owner: 'Pump' }),
    element('pump-hw', 'HardwareSystem', 'Pump electronics', { layer: 'hardware' }),
    element('board', 'HardwareComponent', 'Motor board', { layer: 'hardware', owner: 'pump-hw' }),
    element('driver', 'HardwareComponent', 'Motor driver', { layer: 'hardware', owner: 'board', doc: 'Drives the motor.' }),
    element('pump-sw', 'SoftwareSystem', 'Pump software', { layer: 'software' }),
    element('rate-mod', 'SoftwareComponent', 'Rate module', { layer: 'software', owner: 'pump-sw' }),
    element('mon-part', 'LogicalComponent', 'Display unit', { layer: 'logical', owner: 'Monitor' }),

    // Risk
    element('haz-1', 'Hazard', 'Uncontrolled flow', { layer: 'safety' }),
    element('harm-1', 'Harm', 'Over-infusion', { layer: 'safety', attributes: { severity: 'SeverityKind::critical' } }),
    element('risk-1', 'Risk', 'Free flow to patient', { layer: 'safety', attributes: { severityEstimate: 'SeverityKind::critical', probabilityEstimate: 'ProbabilityKind::remote', acceptability: 'AcceptabilityKind::alarp' } }),
    element('risk-9', 'Risk', 'Alarm not heard', { layer: 'safety' }),
    element('ctl-1', 'RiskControlMeasure', 'Free-flow clamp', { layer: 'safety' }),
    element('ctl-2', 'RiskControlMeasure', 'Shared hazard control', { layer: 'safety' }),
    element('fm-hw', 'FailureMode', 'Driver shorts', { layer: 'safety', attributes: { fmeaKind: 'FmeaKind::hardware', effect: 'Motor runs on' } }),
    element('fm-sw', 'FailureMode', 'Rate overflows', { layer: 'safety', attributes: { fmeaKind: 'FmeaKind::software' } }),
    element('fm-pr', 'FailureMode', 'Seal misplaced', { layer: 'safety', attributes: { fmeaKind: 'FmeaKind::process' } }),
    element('use-1', 'UseError', 'Wrong rate entered', { layer: 'safety' }),

    // Screens
    element('scr-main', 'UIElement', 'Main screen', { attributes: { shortDescription: 'Where delivery is watched.' } }),
    element('reg-rate', 'UIElement', 'Rate panel'),
    element('reg-key', 'UIElement', 'Rate keypad'),
    element('reg-digit', 'UIElement', 'Digit row'),
    element('scr-alarm', 'UIElement', 'Alarm screen'),
    element('scr-mon', 'UIElement', 'Monitor home'),

    // Security
    element('vuln-new', 'Vulnerability', 'Unsigned update accepted'),
    element('vuln-old', 'Vulnerability', 'Weak session token'),
    element('assess-1', 'VulnerabilityAssessment', 'First look', { attributes: { exploitabilityStatus: 'ExploitabilityStatusKind::underInvestigation' } }),
];

const relationships = [
    link('derivesFrom', 'need-1', 'req-1'), link('realizes', 'req-2', 'req-1'),
    link('satisfiedBy', 'req-1', 'ctrl'), link('verifiedBy', 'req-1', 'test-1'),
    link('tracesRisk', 'risk-1', 'haz-1'), link('leadsToHarm', 'risk-1', 'harm-1'),
    link('mitigates', 'ctl-1', 'risk-1'), link('mitigates', 'ctl-2', 'haz-1'),
    link('hasFailureMode', 'driver', 'fm-hw'),
    link('composes', 'scr-main', 'reg-rate'), link('composes', 'reg-rate', 'reg-key'),
    link('composes', 'reg-key', 'reg-digit'), link('satisfiedBy', 'req-2', 'reg-key'), link('satisfiedBy', 'req-3', 'reg-digit'), link('navigatesTo', 'scr-alarm', 'scr-main'),
    link('assessesVulnerability', 'assess-1', 'vuln-old'),
];

const pumpOwned = elements.map(item => item.id).filter(id => !['Fleet', 'Pump', 'Monitor', 'soup-1', 'soup-9', 'fleet-1', 'mon-1', 'mon-part', 'risk-9', 'scr-mon'].includes(id));
const labels: Record<string, string> = { VerificationCase: 'Verification case', LogicalComponent: 'Logical component', HardwareComponent: 'Hardware component' };
const model = {
    elements: Object.fromEntries(elements.map(item => [item.id, item])),
    relationships,
    errors: [],
    diagrams: [],
    sourceHashes: { 'model/system.sysml': 'x' },
    registries: {
        kinds: [...new Set(elements.map(item => item.kind))].map(name => ({ name, label: labels[name] })),
        relationships: [...new Set([...relationships.map(item => item.type), 'capturesScreen', 'derivesFrom'])].map(name => ({ name, attributes: [] })),
    },
    enumerations: [],
    workspaceMembership: {
        workspaces: [
            { root: 'Fleet', scope: 'sos', name: 'Clinic fleet' },
            { root: 'Pump', scope: 'system', name: 'Infusion pump', parents: ['Fleet'] },
            { root: 'Monitor', scope: 'system', name: 'Patient monitor', parents: ['Fleet'] },
        ],
        home: {
            ...Object.fromEntries(pumpOwned.map(id => [id, 'Pump'])),
            'soup-1': 'Fleet', 'soup-9': 'Monitor', 'fleet-1': 'Fleet', 'mon-1': 'Monitor', 'mon-part': 'Monitor', 'risk-9': 'Monitor', 'scr-mon': 'Monitor',
        },
        // `mon-1`, `soup-9` and `risk-9` are reached from the pump too: owned by the monitor, they must still stay out of it.
        membership: { 'soup-1': ['Fleet', 'Pump'], 'soup-9': ['Monitor', 'Pump'], 'fleet-1': ['Fleet', 'Pump'], 'mon-1': ['Monitor', 'Pump'], 'risk-9': ['Monitor', 'Pump'] },
        shared: [], unassigned: [], definitionOf: {}, missingSystem: false,
    },
} as unknown as MemoModelDTO;

// ─── Reading and using a page ────────────────────────────────────────────────

let root: Root;
let address = '';
const createRelationship = vi.fn();
function Address() { const at = useLocation(); address = at.pathname + at.search; return null; }
const show = (page: React.ReactNode, at = '/') => act(() => root.render(<MemoryRouter initialEntries={[at]}><Address />{page}</MemoryRouter>));

const text = (node: Element | null | undefined) => (node?.textContent ?? '').replace(/\s+/g, ' ').trim();
const nameOf = (node: Element) => node.getAttribute('aria-label') ?? text(node);
/** The one region, group or control with this accessible name. */
const named = <T extends HTMLElement = HTMLElement>(name: string, within: ParentNode = document) =>
    within.querySelector<T>(`[aria-label="${name}"]`)!;
const buttons = (name: string | RegExp, within: ParentNode = document) => [...within.querySelectorAll<HTMLButtonElement>('button')]
    .filter(node => typeof name === 'string' ? nameOf(node) === name || text(node) === name : name.test(nameOf(node)) || name.test(text(node)));
const press = async (name: string | RegExp, within: ParentNode = document) => {
    const [target] = buttons(name, within);
    if (!target) throw new Error(`No button named ${name}`);
    await act(async () => { target.click(); });
};
const options = (group: string) => [...named(group).querySelectorAll('[role="radio"]')].map(text);
const chosen = (group: string) => text(named(group).querySelector('[aria-checked="true"]'));
const rows = (within: ParentNode) => [...within.querySelectorAll('[role="treeitem"]')].map(text);
const change = async (field: HTMLInputElement | HTMLSelectElement, value: string) => {
    await act(async () => {
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, value);
        field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    });
};
const chooseSystem = async (control: string, system: string) => {
    await press(control);
    const option = [...document.querySelectorAll<HTMLElement>('[role="dialog"] [role="option"]')].find(node => text(node).startsWith(system))!;
    await act(async () => { option.click(); });
};
const headers = (table: Element) => [...table.querySelectorAll('thead tr')].map(row => [...row.querySelectorAll('th')].map(text));

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    stubCanvasBrowserApis();
    Element.prototype.scrollIntoView ??= () => undefined;
    globalThis.localStorage?.clear?.();
    createRelationship.mockReset().mockResolvedValue({ success: true });
    useModelStore.setState(useModelStore.getInitialState(), true);
    useModelStore.setState({ model, connected: true, pinned: null, workspace: null, createRelationship } as never);
    document.body.innerHTML = '<div id="root"></div>';
    root = createRoot(document.getElementById('root')!);
});
afterEach(() => {
    act(() => root.unmount());
    useModelStore.setState(useModelStore.getInitialState(), true);
    vi.unstubAllGlobals();
});

// ─── Requirements ────────────────────────────────────────────────────────────

describe('RequirementsPage', () => {
    const explorer = () => named('Requirements explorer');
    const detail = () => named('Requirement detail');

    it('opens on the concrete system with the most requirements and shows only what that system owns or uses', async () => {
        show(<RequirementsPage />);
        expect(text(named('System'))).toContain('Infusion pump');
        const listed = rows(explorer()).join('|');
        for (const name of ['Deliver fluid safely', 'Limit flow rate', 'Check rate in software', 'Hold the reservoir', 'Sign updates']) expect(listed).toContain(name);
        // The system of systems' own requirement is not the pump's; the shared SOUP one it uses is.
        expect(listed).toContain('Timer library accuracy');
        expect(listed).not.toContain('Fleet naming');
        expect(listed).not.toContain('Show heart rate');
        expect(listed).not.toContain('Display library licence');
    });

    it('offers concrete systems only, and changes with the one chosen', async () => {
        show(<RequirementsPage />);
        await press('System');
        expect([...document.querySelectorAll('[role="dialog"] [role="option"]')].map(node => text(node).replace('✓', ''))).toEqual(['Infusion pump', 'Patient monitor']);
        await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
        await chooseSystem('System', 'Patient monitor');
        expect(rows(explorer())).toEqual([expect.stringContaining('Show heart rate'), expect.stringContaining('Display library licence')]);
    });

    it('starts on the workspace the app is set to when that is a concrete system', () => {
        useModelStore.setState({ workspace: 'Monitor' });
        show(<RequirementsPage />);
        expect(text(named('System'))).toContain('Patient monitor');
    });

    it('sorts requirements into buckets, and names a rarer bucket only when it holds something', async () => {
        show(<RequirementsPage />);
        expect(options('Requirement type')).toEqual(['All (6)', 'User needs (1)', 'System requirements (1)', 'Software requirements (1)', 'SOUP requirements (1)', 'Hardware requirements (1)', 'Security requirements (1)']);
        await press('Software requirements (1)');
        expect(chosen('Requirement type')).toBe('Software requirements (1)');
        expect(rows(explorer())).toEqual([expect.stringContaining('Check rate in software')]);
    });

    it('searches inside the explorer, which stays in place with nothing found', async () => {
        show(<RequirementsPage />);
        const search = () => explorer().querySelector<HTMLInputElement>('input[type="search"]')!;
        await change(search(), 'reservoir');
        expect(rows(explorer())).toEqual([expect.stringContaining('Hold the reservoir')]);
        await change(search(), 'nothing like this');
        expect(rows(explorer())).toEqual([]);
        expect(text(explorer())).toContain('No requirements match the current filters.');
        expect(search().value).toBe('nothing like this');
    });

    it('turns the flat list into package folders that count and fold', async () => {
        show(<RequirementsPage />);
        const toggle = () => named('Show packages as folders', explorer());
        expect(toggle().getAttribute('aria-pressed')).toBe('false');
        await press('Show packages as folders', explorer());
        expect(toggle().getAttribute('aria-pressed')).toBe('true');
        expect(rows(explorer()).join('|')).not.toContain('Limit flow rate');
        for (let folded = 1; folded;) {
            const closed = [...explorer().querySelectorAll<HTMLElement>('[role="treeitem"][aria-expanded="false"]')];
            folded = closed.length;
            await act(async () => { closed.forEach(node => node.click()); });
        }
        expect(rows(explorer()).join('|')).toContain('Limit flow rate');
        const delivery = [...explorer().querySelectorAll('[role="treeitem"][aria-expanded]')].find(node => /delivery/i.test(nameOf(node)))!;
        expect(text(delivery)).toMatch(/3$/);
    });

    it('reads one requirement in three tabs, its links grouped under ontology labels that fold', async () => {
        show(<RequirementsPage />);
        await act(async () => { [...explorer().querySelectorAll<HTMLElement>('[role="treeitem"]')].find(node => text(node).includes('Limit flow rate'))!.click(); });
        expect(options('Requirement profile tabs')).toEqual(['Description', expect.stringMatching(/^Properties \(\d+\)$/), 'Relations (4)']);
        expect(text(detail())).toContain('The pump shall limit the flow rate.');
        expect(text(detail())).toContain('Rationale');
        expect(text(detail())).toContain('Over-infusion harms the patient.');
        await press(/^Properties \(/, detail());
        expect(text(detail())).toContain('CategorySystem requirements');
        await press('Relations (4)', detail());
        const heads = [...detail().querySelectorAll<HTMLElement>('button[aria-expanded]')];
        expect(heads.map(node => text(node).replace(/\d+$/, ''))).toEqual(['Logical component', 'Need', 'Requirement', 'Verification case']);
        expect(heads.every(node => node.getAttribute('aria-expanded') === 'true')).toBe(true);
        const line = (name: string) => text(buttons(name, detail())[0].closest('tr'));
        expect(line('Deliver fluid safely')).toContain('Derived from');
        expect(line('Check rate in software')).toContain('Refined by');
        expect(line('Flow controller')).toContain('Satisfied by');
        expect(line('Flow limit test')).toContain('Verified by');
        await act(async () => { heads[0].click(); });
        expect(detail().querySelector('button[aria-expanded="false"]')).not.toBeNull();
        expect(buttons('Flow controller', detail())).toEqual([]);
    });

    it('says when a requirement records no rationale', async () => {
        show(<RequirementsPage />);
        await press('Hardware requirements (1)');
        expect(text(detail())).toContain('No rationale recorded.');
    });
});

// ─── Risk ────────────────────────────────────────────────────────────────────

describe('RiskOperationsPage', () => {
    const explorer = () => named('Risk items explorer');
    const inspector = () => named('Risk detail inspector');

    it('keeps another system\'s risks out, even one this system reaches', async () => {
        show(<RiskOperationsPage />);
        expect(text(named('System'))).toContain('Infusion pump');
        expect(rows(explorer())).toEqual([expect.stringContaining('Free flow to patient')]);
        await chooseSystem('System', 'Patient monitor');
        expect(rows(explorer())).toEqual([expect.stringContaining('Alarm not heard')]);
    });

    it('separates the analyses into their own tabs', async () => {
        show(<RiskOperationsPage />);
        expect(options('Risk analysis discipline')).toEqual(['Hazard Analysis (1)', 'HW dFMEA (1)', 'SW dFMEA (1)', 'pFMEA (1)', 'Use / UEIP (1)', 'Clinical / Harms (1)',
            expect.stringMatching(/^Libraries \(\d+\)$/), 'Risk Matrix', 'Documents']);
        for (const [tab, item] of [['HW dFMEA (1)', 'Driver shorts'], ['SW dFMEA (1)', 'Rate overflows'], ['pFMEA (1)', 'Seal misplaced'], ['Use / UEIP (1)', 'Wrong rate entered'], ['Clinical / Harms (1)', 'Over-infusion']]) {
            await press(tab);
            expect(rows(explorer())).toEqual([expect.stringContaining(item)]);
        }
    });

    it('switches between the explorer and a sheet whose headers are grouped, and back from a row', async () => {
        show(<RiskOperationsPage />);
        await press('Sheet');
        expect(named('Risk items explorer')).toBeNull();
        const [top, sub] = headers(document.querySelector('table')!);
        expect(top.slice(0, 4)).toEqual(['Risk ID', 'Hazard', 'Hazardous Situation / Risk', 'Harm']);
        expect(top.some(name => /^Initial/.test(name)) && top.some(name => /^Residual/.test(name))).toBe(true);
        expect(sub.length).toBeGreaterThanOrEqual(6);
        const initial = [...document.querySelectorAll('thead th')].find(node => /^Initial/.test(text(node)))!;
        expect(initial.getAttribute('colspan')).toBe('3');
        await press('HW dFMEA (1)');
        expect(headers(document.querySelector('table')!)[0].slice(0, 5)).toEqual(['ID', 'Item / Unit', 'Failure Mode', 'Failure Effect', 'Hazard']);
        await press('Driver shorts');
        expect(explorer()).not.toBeNull();
    });

    it('lists as mitigations only what is linked to the risk itself, the same items its Relations tab has', async () => {
        show(<RiskOperationsPage />);
        expect(options('Risk inspector tabs')).toEqual(['Risk Chain', 'Properties', 'Relations (3)']);
        expect(text(inspector())).toContain('Mitigations & Controls (1)');
        expect(text(inspector())).toContain('Free-flow clamp');
        // Linked to the hazard, not to this risk.
        expect(text(inspector())).not.toContain('Shared hazard control');
        await press('Relations (3)', inspector());
        expect(text(inspector())).toContain('Free-flow clamp');
        expect(text(inspector())).not.toContain('Shared hazard control');
    });

    it('lists the risk controls in the libraries', async () => {
        show(<RiskOperationsPage />);
        await press(/^Libraries/);
        await press(/^Risk Controls \(2\)$/);
        expect(text(document.querySelector('table'))).toContain('Free-flow clamp');
        expect(text(document.querySelector('table'))).toContain('Shared hazard control');
    });

    it('assigns a failure mode to a component as the component having it, and a risk as scoped to it', async () => {
        show(<RiskOperationsPage />);
        await press('+ Assign to component');
        await change(named<HTMLSelectElement>('Assign to component', inspector()), 'ctrl');
        expect(createRelationship).toHaveBeenLastCalledWith({ type: 'ScopedTo', sourceId: 'risk-1', targetId: 'ctrl', direction: 'outgoing', selectedElementId: 'risk-1' });
        expect(text(inspector())).toContain('Assigned to component.');
        await press('HW dFMEA (1)');
        expect(text(inspector())).toContain('Assigned Component / Item (1)');
        expect(text(inspector())).toContain('Motor driver');
        await press('+ Assign to component');
        const select = named<HTMLSelectElement>('Assign to component', inspector());
        // Already assigned, or another system's: not offered.
        expect([...select.options].map(option => option.value)).not.toContain('driver');
        expect([...select.options].map(option => option.value)).not.toContain('mon-part');
        await change(select, 'board');
        expect(createRelationship).toHaveBeenLastCalledWith({ type: 'HasFailureMode', sourceId: 'board', targetId: 'fm-hw', direction: 'incoming', selectedElementId: 'fm-hw' });
    });

    it('offers no assignment while the model cannot be written', () => {
        useModelStore.setState({ connected: false });
        show(<RiskOperationsPage />);
        expect(buttons('+ Assign to component')).toEqual([]);
    });
});

// ─── Element profile ─────────────────────────────────────────────────────────

describe('ElementDetailView and ElementRelationships', () => {
    const tabs = () => [...document.querySelectorAll('[role="tab"]')].map(node => text(node).replace(/ ?\d+$/, ''));
    const openTab = () => text(document.querySelector('[role="tab"][aria-selected="true"]')).replace(/ ?\d+$/, '');
    const profiled = { ...model, elements: { ...model.elements, 'req-1': { ...model.elements['req-1'], attributes: { ...model.elements['req-1'].attributes, shortDescription: 'Caps the rate.' } } } } as MemoModelDTO;

    it('describes an element in short, at length and with its rationale', () => {
        useModelStore.setState({ model: profiled });
        show(<ElementDetailView elementId="req-1" />);
        expect(tabs()).toEqual(['Description', 'Properties', 'Relations', 'Violations', 'Views', 'SysML']);
        expect(openTab()).toBe('Description');
        const page = text(document.body);
        for (const words of ['Short description', 'Caps the rate.', 'The pump shall limit the flow rate.', 'Rationale', 'Over-infusion harms the patient.']) expect(page).toContain(words);
    });

    it('leaves out the short description it does not have, and says when a rationale is missing', () => {
        show(<ElementDetailView elementId="req-3" />);
        expect(text(document.body)).not.toContain('Short description');
        expect(text(document.body)).toContain('No rationale recorded.');
    });

    it('keeps the tab in the address, and still reads the old attributes address as Properties', async () => {
        show(<ElementDetailView elementId="req-1" />, '/element/req-1?tab=attributes');
        expect(openTab()).toBe('Properties');
        await act(async () => { [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find(node => text(node).startsWith('Relations'))!.click(); });
        expect(address).toBe('/element/req-1?tab=relations');
        await act(async () => { [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find(node => text(node).startsWith('Description'))!.click(); });
        expect(address).toBe('/element/req-1');
    });

    it('files links in one card per kind, stacked in one full-width column, each of which folds', async () => {
        const at = (id: string) => relationships.filter(item => item.sourceId === id || item.targetId === id);
        show(<ElementRelationships element={model.elements['req-1']} density="page"
            outgoing={at('req-1').filter(item => item.sourceId === 'req-1') as never} incoming={at('req-1').filter(item => item.targetId === 'req-1') as never} />);
        const cards = [...document.querySelectorAll<HTMLElement>('[data-testid^="links-"]')];
        expect(cards.map(card => card.dataset.testid).sort()).toEqual(['links-LogicalComponent', 'links-Need', 'links-Requirement', 'links-VerificationCase']);
        // The one place a style is read: jsdom lays nothing out, and one column is the behaviour.
        expect(cards[0].parentElement!.style.gridTemplateColumns).toBe('1fr');
        const logical = cards.find(card => card.dataset.testid === 'links-LogicalComponent')!;
        const head = logical.querySelector<HTMLElement>('button[aria-expanded]')!;
        expect(head.getAttribute('aria-expanded')).toBe('true');
        expect(text(logical)).toContain('Flow controller');
        await act(async () => { head.click(); });
        expect(head.getAttribute('aria-expanded')).toBe('false');
        expect(text(logical)).not.toContain('Flow controller');
    });
});

// ─── UI screens ──────────────────────────────────────────────────────────────

describe('UiScreensBook', () => {
    const chaptersOf = (...ids: string[]) => screenChapters(model, ids.map(id => ({ layout: { id: `view-${id}` }, screen: model.elements[id] })));
    const groups = [
        { key: 'pump-sw', heading: 'Pump software', chapters: chaptersOf('scr-main', 'scr-alarm') },
        { key: 'mon-sw', heading: 'Monitor software', chapters: chaptersOf('scr-mon') },
    ];
    const onRead = vi.fn(), onEdit = vi.fn(), onAddScreen = vi.fn();
    const book = (chapterId?: string, sectionId?: string) => show(<UiScreensBook model={model} groups={groups} chapterId={chapterId} sectionId={sectionId}
        onRead={onRead} onEdit={onEdit} onAddScreen={onAddScreen} />);
    const contents = () => named('Screens and regions');
    beforeEach(() => { onRead.mockReset(); onEdit.mockReset(); onAddScreen.mockReset(); });

    it('lists the screens of one software system, and opens the first of another when it is chosen', async () => {
        book();
        expect(text(named('Software system'))).toContain('Pump software');
        expect(text(contents())).toContain('Main screen');
        expect(text(contents())).toContain('Rate panel');
        expect(text(contents())).not.toContain('Monitor home');
        await chooseSystem('Software system', 'Monitor software');
        expect(onRead).toHaveBeenLastCalledWith('scr-mon', undefined);
        expect(text(contents())).toContain('Monitor home');
    });

    it('adds a screen and a child region through the caller', async () => {
        book('scr-main');
        await press('+ Add screen');
        expect(onAddScreen).toHaveBeenCalledOnce();
        await press('+ Define child region');
        expect(onEdit).toHaveBeenCalledWith(groups[0].chapters[0], undefined);
    });

    it('reads a screen as a description and its relations, with those of the regions inside it', async () => {
        book('scr-main');
        // The region it composes and the screen that opens it, and one link on each of two regions further down.
        expect(options('Screen tabs')).toEqual(['Description', 'Relations (4)']);
        expect(text(document.body)).toContain('Where delivery is watched.');
        expect(text(document.body)).toContain('Regions of this screen (1)');
        await press('Relations (4)');
        const gathered = named('Aggregated child region relations');
        expect(text(gathered)).toContain('From child regions (2)');
        expect(headers(gathered.querySelector('table')!)[0]).toContain('From region');
        const row = text(buttons('Check rate in software', gathered)[0].closest('tr'));
        expect(row).toContain('Satisfied By ←');
        expect(row).toContain('1.1.1 Rate keypad');
        await press('1.1.1 Rate keypad', gathered);
        expect(onRead).toHaveBeenLastCalledWith('scr-main', 'reg-key');
    });

    it('gathers the links of every region below the region being read', async () => {
        book('scr-main', 'reg-rate');
        await press(/^Relations \(/, named('Screen tabs'));
        const gathered = named('Aggregated child region relations');
        expect(text(gathered)).toContain('From child regions (2)');
        expect(text(gathered)).toContain('1.1.1.1 Digit row');
    });

    it('links a screen to the one it opens, and shows both ends of the link', async () => {
        book('scr-main');
        const navigation = () => named('Screen navigation');
        expect(text(navigation())).toContain('Opened from:');
        expect(buttons('← Alarm screen', navigation())).toHaveLength(1);
        await press('+ Link opens screen');
        const select = named<HTMLSelectElement>('Target screen to open');
        expect([...select.options].map(option => option.value)).toEqual(['', 'scr-alarm', 'scr-mon']);
        await change(select, 'scr-alarm');
        expect(createRelationship).toHaveBeenCalledWith({ type: 'NavigatesTo', sourceId: 'scr-main', targetId: 'scr-alarm', direction: 'outgoing', selectedElementId: 'scr-main' });
        expect(text(navigation())).toContain('Linked navigation target.');
        book('scr-alarm');
        await press('Opens → Main screen');
        expect(onRead).toHaveBeenLastCalledWith('scr-main', undefined);
    });
});

// ─── Nested systems ──────────────────────────────────────────────────────────

describe('NestedSystemExplorerPage', () => {
    const tree = () => named('System hierarchy');
    const trail = () => named('Drill-down breadcrumb');
    const crumbs = () => [...trail().querySelectorAll('button')].map(text);
    const open = async (name: string) => {
        const row = [...tree().querySelectorAll<HTMLElement>('[role="treeitem"]')].find(node => text(node).includes(name));
        if (!row) throw new Error(`No row ${name} in ${rows(tree())}`);
        await act(async () => { row.click(); });
    };
    // The fleet holds its systems by composition; the systems hold their hardware and software by home.
    const nested = { ...model, relationships: [...model.relationships, link('composes', 'Fleet', 'Pump'), link('composes', 'Fleet', 'Monitor')] } as unknown as MemoModelDTO;
    beforeEach(() => useModelStore.setState({ model: nested }));

    it('opens on the logical parts, and has no setting that mixes the layers', async () => {
        show(<NestedSystemExplorerPage />);
        expect([...named('Discipline').querySelectorAll('button')].map(text)).toEqual(['Logical', 'Hardware', 'Software']);
        await open('Infusion pump');
        const listed = rows(tree()).join('|');
        expect(listed).toContain('Flow controller');
        expect(listed).not.toMatch(/Pump electronics|Pump software/);
    });

    it('drills from the system of systems to a system, its hardware and a board, and back by the trail', async () => {
        show(<NestedSystemExplorerPage />);
        await press('Hardware', named('Discipline'));
        expect(text(named('System'))).toContain('Clinic fleet');
        expect(crumbs()).toEqual(['Clinic fleet']);
        await open('Infusion pump');
        expect(crumbs()).toEqual(['Clinic fleet', 'Infusion pump']);
        await open('Pump electronics');
        await open('Motor board');
        expect(crumbs()).toEqual(['Clinic fleet', 'Infusion pump', 'Pump electronics', 'Motor board']);
        await press('↑ Level up');
        expect(crumbs()).toEqual(['Clinic fleet', 'Infusion pump', 'Pump electronics']);
        await press('Infusion pump', trail());
        expect(crumbs()).toEqual(['Clinic fleet', 'Infusion pump']);
    });

    it('goes to the place of a row in the tree, whatever was open before', async () => {
        show(<NestedSystemExplorerPage />);
        await press('Hardware', named('Discipline'));
        for (const name of ['Infusion pump', 'Pump electronics', 'Motor board']) await open(name);
        await open('Infusion pump');
        expect(crumbs()).toEqual(['Clinic fleet', 'Infusion pump']);
        await open('Pump electronics');
        expect(crumbs()).toEqual(['Clinic fleet', 'Infusion pump', 'Pump electronics']);
    });

    it('shows the properties of a part that holds nothing without drilling into it', async () => {
        show(<NestedSystemExplorerPage />);
        await press('Hardware', named('Discipline'));
        for (const name of ['Infusion pump', 'Pump electronics', 'Motor board', 'Motor driver']) await open(name);
        expect(crumbs().at(-1)).toBe('Motor board');
        const panel = named('Selected element properties');
        expect(text(panel)).toContain('Drives the motor.');
        expect(options('Inspector tabs')).toEqual(['Description', expect.stringMatching(/^Properties \(\d+\)$/), 'Relations (1)']);
    });

    it.each([
        ['Logical', ['Flow controller'], ['Pump electronics', 'Pump software']],
        ['Hardware', ['Pump electronics'], ['Flow controller', 'Pump software']],
        ['Software', ['Pump software'], ['Flow controller', 'Pump electronics']],
    ])('narrows a system to its %s parts and starts again from the top', async (discipline, kept, gone) => {
        show(<NestedSystemExplorerPage />);
        await open('Infusion pump');
        await press(discipline, named('Discipline'));
        expect(crumbs()).toEqual(['Clinic fleet']);
        await open('Infusion pump');
        const listed = rows(tree()).join('|');
        for (const name of kept) expect(listed).toContain(name);
        for (const name of gone) expect(listed).not.toContain(name);
    });
});

// ─── Triage ──────────────────────────────────────────────────────────────────

describe('VulnerabilityViews', () => {
    it.each([['Triage', 'Unsigned update accepted'], ['Update', 'Weak session token']])('opens the decision from "%s"', async (action, vulnerability) => {
        useModelStore.setState({ guide: { layers: [{ name: 'disciplineCybersecurity', elementKinds: ['Vulnerability', 'VulnerabilityAssessment'] }] } as never });
        show(<CybersecurityPage view="triage" />);
        const row = [...document.querySelectorAll('tbody tr')].find(node => text(node).includes(vulnerability))!;
        await press(action, row);
        const sheet = document.querySelector('[role="dialog"]')!;
        expect(sheet.getAttribute('aria-label')).toBe(vulnerability);
        expect(named('Decision', sheet)).not.toBeNull();
    });
});
