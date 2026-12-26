// @vitest-environment jsdom
//
// ─── The Design History page ─────────────────────────────────────────────────

import { describe, it, expect, afterEach, vi, beforeEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { createElement } from 'react';
import { act } from 'react-dom/test-utils';
import { MemoryRouter } from 'react-router-dom';
import { Releases } from '../views/Releases';
import { useModelStore } from '../store/model-store';
import { useShownSystem } from '../components/ShownSystem';

const diffs: Array<[string, string]> = [];
const created: Array<Record<string, unknown>> = [];
const opened: Array<{ release?: string }> = [];
const updated: Array<{ id: string; attributes: Record<string, string> }> = [];
let diffAnswer: Record<string, unknown> = {};
let createAnswer: Record<string, unknown> = { success: true };
const added: Array<Record<string, unknown>> = [];
let addAnswer: Record<string, unknown> = { success: true };
let history: Record<string, unknown> | undefined;
vi.mock('../store/ws-client', () => ({
    readReleaseDhf: async (_release: string, document?: string) => document
        ? { requestId: 'd', success: true, content: `# ${document}\n\n<script>alert(1)</script>\n` } : { requestId: 'd', success: true, dhf: history },
    requestReleaseDhf: async () => {
        history = { release: 'relPumpB', commit: '', draft: true, generated: '2026-01-01T00:00:00Z', failed: [{ id: 'DOC-9', reason: 'no such template' }], notes: [],
            documents: [{ id: 'DOC-2', title: 'Architecture', group: 'plan', path: 'relPumpB/plan/DOC-2.md', definition: 'docArch', warnings: 0 }] };
        return { requestId: 'b', success: true, dhf: history };
    },
    sendDhfTemplatesList: () => undefined,
    requestDocumentAdd: async (request: Record<string, unknown>) => { added.push(request); return { requestId: 'a', ...addAnswer }; },
    requestReleaseDiff: async (release: string, against: string) => { diffs.push([release, against]); return { requestId: 'r', ...diffAnswer }; },
    requestReleaseCreate: async (request: Record<string, unknown>) => { created.push(request); return { requestId: 'c', ...createAnswer }; },
    sendElementUpdate: async (element: { id: string; attributes: Record<string, string> }) => { updated.push(element); return { requestId: 'u', elementId: element.id, success: true }; },
    sendVersionOpen: (selection: { release?: string }) => { opened.push(selection); },
    sendUserPreferencesSave: () => undefined,
}));

const el = (id: string, kind: string, extra: Record<string, unknown> = {}, attributes: Record<string, string> = {}) =>
    ({ id, name: id, kind, construct: 'part', layer: 'logical', file: 'model/m.sysml', attributes, ...extra });
const record = (id: string, status: string, revision: string, commit: string) =>
    el(id, 'ReleaseRecord', { file: 'model/sos/releases.sysml' }, { status: `ElementStatusKind::${status}`, partNumber: `PN-${id}`, revision, modelCommit: commit });
const edge = (type: string, sourceId: string, targetId: string) => ({ id: `${type}:${sourceId}:${targetId}`, type, sourceId, targetId, sourceEnd: '', targetEnd: '', file: 'm.sysml' });

const model = {
    elements: Object.fromEntries([
        el('Pump', 'System', { isDefinition: true, file: 'model/systems/pump/pump.sysml' }), el('Lab', 'SystemOfSystems', { isDefinition: true }), el('featA', 'ProductFeature'), el('vc', 'VerificationCase'),
        record('relPumpA', 'released', 'A', 'aaaaaaa1111'), record('relPumpB', 'draft', 'B', 'bbbbbbb2222'), record('relLab', 'released', '1', 'ccccccc3333'),
    ].map(e => [e.id, e])),
    relationships: [
        edge('releaseOf', 'relPumpA', 'Pump'), edge('releaseOf', 'relPumpB', 'Pump'), edge('releaseOf', 'relLab', 'Lab'),
        edge('contains', 'relLab', 'relPumpA'), edge('verifiedByCase', 'relLab', 'vc'), edge('selectsFeature', 'relPumpA', 'featA'),
    ],
    errors: [], viewpoints: [],
    enumerations: [{ name: 'ElementStatusKind', literals: ['draft', 'approved', 'released'] }],
    registries: { relationships: [], kinds: ['MemoPart', 'ReleaseRecord', 'System', 'SystemOfSystems', 'ProductFeature', 'VerificationCase'].map(name => ({ name, superType: name === 'MemoPart' ? undefined : 'MemoPart' })) },
};

let root: Root | null = null;
let container: HTMLElement | null = null;
function render(): HTMLElement {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => { root!.render(createElement(MemoryRouter, null, createElement(Releases))); });
    return container;
}
const click = (element: Element | null) => act(() => { (element as HTMLElement).click(); });
const settle = () => act(async () => { await new Promise(done => setTimeout(done, 0)); });
const change = (element: Element | null, value: string) => act(() => {
    const proto = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(element, value);
    element!.dispatchEvent(new Event(element instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
});

beforeEach(() => {
    diffs.length = 0; created.length = 0; opened.length = 0; updated.length = 0; diffAnswer = {}; createAnswer = { success: true }; added.length = 0; addAnswer = { success: true }; history = undefined;
    useModelStore.setState({ model: model as never, validation: null, pinned: null, workspace: null, role: null, connected: true });
});
afterEach(() => { act(() => root?.unmount()); container?.remove(); root = null; container = null; });

/** Chooses a system, the stage and a release, as a person does. */
const choose = (view: HTMLElement, system: string, stage: 'Released' | 'In preparation' = 'Released', release?: string) => {
    click(view.querySelector('button[aria-label="System"]'));
    click(document.querySelector(`[role="option"][data-value="${system}"]`));
    click([...view.querySelectorAll('[role="radio"]')].find(b => b.textContent === stage)!);
    if (release) change(view.querySelector('[data-testid="choose-release"]'), release);
};
const chooseForRelease = (view: HTMLElement, system: string) => {
    click(view.querySelector('button[aria-label="System of the release"]'));
    click(document.querySelector(`[role="option"][data-value="${system}"]`));
};
const offered = (view: HTMLElement) => [...view.querySelectorAll('[data-testid="choose-release"] option')].map(o => o.textContent);

describe('the Design History page', () => {
    it('offers the released versions of a system, and those in preparation apart', () => {
        const view = render();
        choose(view, 'Pump');
        expect(offered(view)).toEqual(['relPumpA · revision A']);
        expect(view.querySelector('[data-testid="release-facts"]')!.textContent).toBe('Pump · PN-relPumpA · revision A · released · commit aaaaaaa');
        choose(view, 'Pump', 'In preparation');
        expect(offered(view)).toEqual(['relPumpB · revision B · draft']);
    });

    it('tells the top bar which system is chosen, until the page closes', () => {
        useModelStore.setState({ workspace: 'Lab' });
        const view = render();
        expect(useShownSystem.getState().id).toBe('Lab');
        choose(view, 'Pump');
        expect(useShownSystem.getState().id).toBe('Pump');
        expect(useModelStore.getState().workspace).toBe('Lab');
        act(() => root!.unmount()); root = null;
        expect(useShownSystem.getState().id).toBeUndefined();
    });

    it('lists every system of the model, nested as the model holds them, on the page and in Create a release', () => {
        const withSystems = {
            ...model,
            elements: { ...model.elements, Monitor: el('Monitor', 'System', { isDefinition: true }), LabVersion: el('LabVersion', 'ReleaseRecord', { isDefinition: true }) },
            workspaceMembership: { membership: {}, workspaces: [
                { root: 'Lab', name: 'Lab', scope: 'sos' }, { root: 'Pump', name: 'Pump', scope: 'system', parents: ['Lab'] }, { root: 'Monitor', name: 'Monitor', scope: 'system', parents: ['Lab', 'Group'] }, { root: 'Group', name: 'Group', scope: 'virtual' },
            ] },
        };
        useModelStore.setState({ model: withSystems as never, workspace: 'Monitor' });
        const view = render();
        const listed = () => [...document.querySelectorAll('[role="option"]')].map(o => o.getAttribute('data-value'));
        // A system with no release is listed, and opens saying so; a type of record is no release, and a group has none.
        expect(view.querySelector('[data-testid="no-release"]')!.textContent).toBe('Monitor has no released version yet.');
        expect(view.querySelector('[data-testid="unnamed-releases"]')).toBeNull();
        click(view.querySelector('button[aria-label="System"]'));
        expect(listed()).toEqual(['Lab', 'Monitor', 'Pump']);
        click(document.querySelector('[role="option"][data-value="Monitor"]'));
        click(view.querySelector('[data-testid="create-release"]'));
        expect(view.querySelector('button[aria-label="System of the release"]')!.textContent).toContain('Monitor');
        click(view.querySelector('button[aria-label="System of the release"]'));
        expect(listed()).toEqual(['Lab', 'Monitor', 'Pump']);
    });

    it('names a release that says no system, and does not list it as one', () => {
        useModelStore.setState({ model: { ...model, elements: { ...model.elements, relLost: record('relLost', 'draft', 'A', '') } } as never });
        const view = render();
        expect(view.querySelector('[data-testid="unnamed-releases"]')!.textContent).toBe('One release does not say which system it is of, so no system lists it: relLost.');
        click(view.querySelector('button[aria-label="System"]'));
        expect([...document.querySelectorAll('[role="option"]')].map(o => o.getAttribute('data-value'))).toEqual(['Lab', 'Pump']);
    });

    it('opens on the system worked on, and on a system with no released version says what is in preparation', () => {
        const unreleased = { ...model, elements: { ...model.elements, relPumpA: record('relPumpA', 'approved', 'A', 'aaaaaaa1111') } };
        useModelStore.setState({ model: unreleased as never, workspace: 'Pump' });
        const view = render();
        expect(view.querySelector('[data-testid="no-release"]')!.textContent).toBe('Pump has no released version yet. 2 are in preparation.');
        expect(view.querySelector('[data-testid="document-row"]')).toBeNull();
        click(view.querySelector('[data-testid="no-release"] button'));
        expect(offered(view)).toEqual(['relPumpB · revision B · draft', 'relPumpA · revision A · approved']);
    });

    it('says what a release is made of and what verified it only when it names any, and shows its features', () => {
        const view = render();
        choose(view, 'Lab');
        expect([...view.querySelectorAll('[data-testid="release-fact"]')].map(f => f.textContent)).toEqual(['Made of: relPumpA rev A @ aaaaaaa', 'Verified by: vc']);
        expect(view.querySelector('[data-testid="feature-matrix"]')).toBeNull();
        choose(view, 'Pump');
        expect([...view.querySelectorAll('[data-testid="feature-matrix"] td')].map(c => c.textContent)).toEqual(['featA', '✓']);
    });

    it('marks a release in preparation as released, and only one that names its commit', async () => {
        const planned = { ...model, elements: { ...model.elements, relPumpC: record('relPumpC', 'draft', 'C', '') }, relationships: [...model.relationships, edge('releaseOf', 'relPumpC', 'Pump')] };
        useModelStore.setState({ model: planned as never });
        const view = render();
        choose(view, 'Pump', 'In preparation', 'relPumpC');
        expect((view.querySelector('[data-testid="mark-released"]') as HTMLButtonElement).disabled).toBe(true);
        expect(view.querySelector('[data-testid="open-release"]')).toBeNull();
        choose(view, 'Pump', 'In preparation', 'relPumpB');
        click(view.querySelector('[data-testid="mark-released"]'));
        await settle();
        expect(updated).toHaveLength(1);
        expect(updated[0]).toMatchObject({ id: 'relPumpB', attributes: { status: 'ElementStatusKind::released', revision: 'B' } });
        expect(view.querySelector('[role="status"]')!.textContent).toContain('relPumpB is written');
        choose(view, 'Pump');
        expect(view.querySelector('[data-testid="mark-released"]')).toBeNull();
    });

    it('shows which features each market has, from the devices that cover the releases that select them', () => {
        const withDevices = {
            ...model,
            elements: { ...model.elements, devEu: el('devEu', 'RegulatedDevice', {}, { jurisdiction: 'RegulatoryRegimeKind::MDR' }) },
            relationships: [...model.relationships, edge('covers', 'devEu', 'relPumpA')],
            registries: { ...model.registries, kinds: [...model.registries.kinds, { name: 'RegulatedDevice', superType: 'MemoPart' }] },
        };
        useModelStore.setState({ model: withDevices as never });
        const matrix = render().querySelector('[data-testid="market-matrix"]')!;
        expect([...matrix.querySelectorAll('thead th')].map(c => c.textContent)).toEqual(['Feature', 'MDR']);
        expect([...matrix.querySelectorAll('tbody tr')].map(r => r.textContent)).toEqual(['featA✓']);
    });

    it('asks for the changes since the previous release and shows them for the chosen role', async () => {
        diffAnswer = {
            before: { label: 'relPumpA', commit: 'a' }, after: { label: 'relPumpB', commit: 'b' }, previous: true,
            diff: { added: [], removed: [], changed: [{ id: 'Pump', name: 'Pump', kind: 'System', changes: ['attributes changed'] }], addedRels: [], removedRels: [], changedRels: [], summary: {} },
        };
        const view = render();
        choose(view, 'Pump', 'In preparation');
        click(view.querySelector('[data-testid="release-changes"]'));
        await settle();
        expect(diffs).toEqual([['relPumpB', 'previous']]);
        const text = view.querySelector('[data-testid="release-diff"]')!.textContent!;
        expect(text).toContain('relPumpB since relPumpA (the previous release)');
        expect(text).toContain('Pump (System): attributes changed');
    });

    it('says why there is no previous release instead of guessing', async () => {
        diffAnswer = { error: 'This release has no previous release: no earlier record of the same item is an ancestor of it.' };
        const view = render();
        choose(view, 'Pump');
        click(view.querySelector('[data-testid="release-changes"]'));
        await settle();
        expect(view.querySelector('[data-testid="release-diff-error"]')!.textContent).toContain('no previous release');
    });

    it('opens a release as a pinned view', () => {
        const view = render();
        choose(view, 'Pump');
        click(view.querySelector('[data-testid="open-release"]'));
        expect(opened).toEqual([{ release: 'relPumpA' }]);
    });

    it('creates a release in the file that holds records, with every statement in one request', async () => {
        const view = render();
        click(view.querySelector('[data-testid="create-release"]'));
        chooseForRelease(view, 'Pump');
        change(view.querySelector('[data-testid="release-name"]'), 'relPumpC');
        change(view.querySelector('[data-testid="release-pn"]'), 'PN-9');
        change(view.querySelector('[data-testid="release-revision"]'), 'C');
        click([...view.querySelectorAll('[data-testid="create-release-form"] label')].find(l => l.textContent!.includes('featA'))!.querySelector('input'));
        click(view.querySelector('[data-testid="release-submit"]'));
        await settle();
        expect(created).toHaveLength(1);
        expect(created[0]).toMatchObject({ name: 'relPumpC', itemId: 'Pump', partNumber: 'PN-9', revision: 'C', status: 'draft', features: ['featA'], file: 'model/sos/releases.sysml' });
        // Its documents are next: the page is on the releases in preparation, and waits for the model.
        expect(view.querySelector('[role="radio"][aria-checked="true"]')!.textContent).toBe('In preparation');
        expect(view.querySelector('[role="status"]')!.textContent).toContain('relPumpC is written');
        act(() => useModelStore.setState({ model: { ...model, elements: { ...model.elements, 'r::relPumpC': el('r::relPumpC', 'ReleaseRecord', { name: 'relPumpC' }, { status: 'draft', revision: 'C' }) }, relationships: [...model.relationships, edge('releaseOf', 'r::relPumpC', 'Pump')] } as never }));
        expect((view.querySelector('[data-testid="choose-release"]') as HTMLSelectElement).value).toBe('r::relPumpC');
    });

    it('shows the server\'s refusal when the write is refused', async () => {
        createAnswer = { success: false, error: 'There are uncommitted changes in model/systems/pump' };
        const view = render();
        click(view.querySelector('[data-testid="create-release"]'));
        chooseForRelease(view, 'Pump');
        change(view.querySelector('[data-testid="release-name"]'), 'relPumpC');
        change(view.querySelector('[data-testid="release-pn"]'), 'PN-9');
        change(view.querySelector('[data-testid="release-revision"]'), 'C');
        click(view.querySelector('[data-testid="release-submit"]'));
        await settle();
        expect(view.querySelector('[data-testid="release-create-error"]')!.textContent).toContain('uncommitted changes');
    });

    it('offers neither Create, Open nor Changes in a pinned view', () => {
        useModelStore.setState({ pinned: { kind: 'release', label: 'relLab' } });
        const view = render();
        expect(view.querySelector('[data-testid="create-release"]')).toBeNull();
        for (const id of ['open-release', 'release-changes', 'mark-released']) expect(view.querySelector(`[data-testid="${id}"]`)).toBeNull();
    });

    const withList = () => ({
        ...model,
        elements: {
            ...model.elements,
            docPlan: el('docPlan', 'DocumentDefinition', { name: 'Development plan', shortName: 'docPlan', file: 'model/sos/history.sysml' }, { documentNumber: 'DOC-1', documentKind: 'ArtifactKind::Plan' }),
            docArch: el('docArch', 'DocumentDefinition', { name: 'Architecture', shortName: 'docArch', file: 'model/sos/history.sysml' }, { documentNumber: 'DOC-2', templateId: 'iec-62304/sas' }),
            docRisk: el('docRisk', 'DocumentDefinition', { name: 'Risk file', shortName: 'docRisk', file: 'model/sos/history.sysml' }, { documentNumber: 'DOC-10' }),
            planA: el('planA', 'DocumentRevision', { file: 'model/sos/history.sysml' }, { revision: 'A', status: 'ElementStatusKind::released', uri: 'https://plm.example/1' }),
        },
        relationships: [...model.relationships, ...['docPlan', 'docArch', 'docRisk'].map(d => edge('inDesignHistoryOf', d, 'Pump')),
            edge('releaseOf', 'planA', 'docPlan'), edge('contains', 'relPumpB', 'planA')],
        registries: { ...model.registries, kinds: [...model.registries.kinds, { name: 'DocumentDefinition', superType: 'MemoPart' }, { name: 'DocumentRevision', superType: 'ReleaseRecord' }] },
    });
    const rowsOf = (view: HTMLElement) => [...view.querySelectorAll('[data-testid="document-row"]')].map(r => [r.querySelector('td')!.textContent, r.getAttribute('data-state')]);

    it('lists the documents of a release: recorded, to build, missing; a revision is no release of its own', async () => {
        useModelStore.setState({ model: withList() as never });
        const view = render();
        choose(view, 'Pump', 'In preparation');
        await settle();
        expect(rowsOf(view)).toEqual([['DOC-1', 'recorded'], ['DOC-2', 'buildable'], ['DOC-10', 'missing']]);
        expect(view.querySelector('[data-testid="document-row"] a')!.getAttribute('href')).toBe('https://plm.example/1');
        expect(offered(view).some(o => o!.includes('planA'))).toBe(false);
        // The same list for the other release, which has no revision of the plan and is only read.
        choose(view, 'Pump');
        await settle();
        expect(rowsOf(view)).toEqual([['DOC-1', 'missing'], ['DOC-2', 'buildable'], ['DOC-10', 'missing']]);
        for (const id of ['add-document', 'record-docRisk']) expect(view.querySelector(`[data-testid="${id}"]`)).toBeNull();
    });

    it('builds the documents, says what was not built, and shows one without running what is in it', async () => {
        useModelStore.setState({ model: withList() as never });
        const view = render();
        choose(view, 'Pump', 'In preparation');
        click(view.querySelector('[data-testid="build-documents"]'));
        await settle();
        expect(rowsOf(view)[1]).toEqual(['DOC-2', 'built']);
        expect(view.querySelector('[data-testid="built-from"]')!.textContent).toContain('as a draft');
        expect(view.querySelector('[data-testid="documents-failed"]')!.textContent).toContain('no such template');
        click(view.querySelector('[data-testid="read-docArch"]'));
        await settle();
        const reader = view.querySelector('[data-testid="document-reader"]')!;
        expect(reader.textContent).toContain('DOC-2');
        expect(reader.querySelector('script')).toBeNull();
    });

    it('adds a document with its revision, and records a revision of one on the list', async () => {
        useModelStore.setState({ model: withList() as never });
        const view = render();
        choose(view, 'Pump', 'In preparation');
        click(view.querySelector('[data-testid="add-document"]'));
        change(view.querySelector('[data-testid="document-title"]'), 'Usability report');
        change(view.querySelector('[data-testid="document-number"]'), 'DOC-11');
        click(view.querySelector('[data-testid="document-submit"]'));
        await settle();
        expect(added[0]).toEqual({ systemId: 'Pump', file: 'model/sos/history.sysml', document: { name: 'docUsabilityReport', title: 'Usability report', number: 'DOC-11', kind: undefined, templateId: undefined } });
        click(view.querySelector('[data-testid="record-docRisk"]'));
        change(view.querySelector('[data-testid="document-revision"]'), 'C');
        change(view.querySelector('[data-testid="document-uri"]'), 'https://plm.example/10');
        click(view.querySelector('[data-testid="document-submit"]'));
        await settle();
        expect(added[1]).toEqual({ systemId: 'Pump', file: 'model/sos/history.sysml', document: { existing: 'docRisk', listed: true }, revision: { releaseId: 'relPumpB', revision: 'C', status: 'released', uri: 'https://plm.example/10' } });
    });

    it('shows why a document was not written, and offers no writing in a pinned view', async () => {
        useModelStore.setState({ model: withList() as never });
        addAnswer = { success: false, error: 'the model would not build' };
        const view = render();
        choose(view, 'Pump', 'In preparation');
        click(view.querySelector('[data-testid="add-document"]'));
        change(view.querySelector('[data-testid="document-title"]'), 'X');
        click(view.querySelector('[data-testid="document-submit"]'));
        await settle();
        expect(view.querySelector('[data-testid="document-add-error"]')!.textContent).toBe('the model would not build');
        act(() => useModelStore.setState({ pinned: { kind: 'release', label: 'relLab' } as never }));
        for (const id of ['add-document', 'build-documents', 'record-docRisk']) expect(view.querySelector(`[data-testid="${id}"]`)).toBeNull();
    });
});
