// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MemoElement } from '@engine/browser';
import { useModelStore } from '../../../store/model-store';
import { renderer, type Rendered } from '../../../test-support/render';
import { stubCanvasBrowserApis } from '../../../test-support/canvas-browser-apis';
import { ibdGraph } from '../../../diagram/adapters';
import { structureTree } from '../../../lib/structure-tree';
import { sheetCsv } from '../../ui-core';
import {
    assignToComponent, ElementInspector, FilterWorkbenchBar, filtered, linkOpensScreen, MATRIX_MAX_CELLS, ModelDrillDownCanvas, ModelExplorerList, ModelMatrixWidget, ModelSheetTable,
    riskGrid, sheetColumns, type ElementFilter, type ModelColumn,
} from '..';
import { fleet, of } from './fleet-model';

let page: Rendered, address = '';
const createRelationship = vi.fn();
const Address = () => { address = useLocation().pathname; return null; };
const show = (node: ReactNode) => page.show(<MemoryRouter><Address />{node}</MemoryRouter>);
const all = (selector: string, within: ParentNode = page.container) => [...within.querySelectorAll<HTMLElement>(selector)].map(at => page.text(at));

beforeEach(() => {
    page = renderer();
    stubCanvasBrowserApis();
    Element.prototype.scrollIntoView ??= () => undefined;
    createRelationship.mockReset().mockResolvedValue({ success: true });
    useModelStore.setState(useModelStore.getInitialState(), true);
    useModelStore.setState({ model: fleet, connected: true, pinned: null, createRelationship } as never);
});
afterEach(() => { page.close(); useModelStore.setState(useModelStore.getInitialState(), true); vi.unstubAllGlobals(); });

describe('ModelExplorerList', () => {
    const rows = () => all('[role=treeitem]');
    const list = (props: Partial<Parameters<typeof ModelExplorerList>[0]> = {}) =>
        show(<ModelExplorerList label="Requirements" elements={of('r-2', 'r-10', 'soup-shared')} onSelect={() => undefined} {...props} />);

    it('starts as a plain list in the order given, each element by its id', async () => {
        const onSelect = vi.fn();
        list({ onSelect, selectedId: 'r-10' });
        expect(rows()).toEqual(['[R-2]Cut to a set height', '[R-10]Stop at an edge', '[SOUP-SHARED]Clock library accuracy']);
        expect(all('[role=treeitem][aria-selected=true]')).toEqual(['[R-10]Stop at an edge']);
        await act(async () => { page.container.querySelectorAll<HTMLElement>('[role=treeitem]')[0].click(); });
        expect(onSelect).toHaveBeenCalledWith(fleet.elements['r-2']);
    });

    it('puts them in their packages and source folders, folded, on the yellow folder button', async () => {
        list({ systemId: 'mower' });
        await page.press('Show packages as folders');
        expect(page.named('Show packages as folders').getAttribute('aria-pressed')).toBe('true');
        expect(rows()).toEqual(['fleet3']);
        for (const folder of ['fleet', 'driving', 'Drive', 'Safety']) await page.press(`Expand ${folder}`);
        expect(rows()).toEqual(['fleet3', '[SOUP-SHARED]Clock library accuracy', 'cutting1', 'driving1', 'Drive1', 'Safety1', '[R-10]Stop at an edge']);
    });

    it('puts the system’s own packages before those it shares', async () => {
        const shared = { ...fleet.elements['soup-shared'], package: 'catalog' };
        list({ elements: [shared, ...of('r-2')], systemId: 'mower', startFolders: true });
        expect(rows()).toEqual(['fleet1', 'catalog1']);
        list({ elements: [shared, ...of('r-2')], startFolders: true });
        expect(rows()).toEqual(['catalog1', 'fleet1']);
    });

    it('finds an element by its id, its name or its text', async () => {
        list();
        for (const [term, found] of [['r-10', 'R-10'], ['height', 'R-2'], ['shall stop', 'R-10']]) {
            await page.type('Find by ID, name, or text…', term);
            expect(rows()).toEqual([expect.stringContaining(`[${found}]`)]);
        }
    });

    it('shows what the page adds to a row, and says when there is nothing', () => {
        list({ trailing: element => element.id === 'r-2' && <em>untested</em> });
        expect(rows()[0]).toBe('[R-2]Cut to a set heightuntested');
        list({ elements: [], empty: 'No requirements yet.' });
        expect(page.text()).toContain('No requirements yet.');
    });
});

describe('ElementInspector', () => {
    const inspect = (elementId: string | undefined, props: Partial<Parameters<typeof ElementInspector>[0]> = {}) => show(<ElementInspector elementId={elementId} {...props} />);
    const choose = async (list: string, value: string) => {
        const select = page.named(list) as HTMLSelectElement;
        await act(async () => { select.value = value; select.dispatchEvent(new Event('change', { bubbles: true })); });
    };

    it('says what the element is, in short, in full and why, under what the page adds', () => {
        inspect('r-10', { header: <p>Page part</p> });
        expect(page.text(page.container.querySelector('header'))).toContain('RequirementStop at an edgeR-10');
        const body = page.text(page.container.querySelector('.uc-inspector-body'));
        expect(body).toMatch(/^Page partShort descriptionEdge stop\.Description.*The mower shall stop at an edge\.RationaleA fall damages it\.$/);
        inspect('r-2');
        expect(page.text(page.container.querySelector('.uc-inspector-body'))).toBe('DescriptionNo description recorded.');
    });

    it('has the profile’s own properties and relations, and the page’s tabs after them', async () => {
        inspect('r-10', { extraTabs: [{ id: 'history', label: 'History', content: 'Nothing changed.' }] });
        expect(all('[role=radio]')).toEqual(['Description', 'Properties', 'Relations (2)', 'History']);
        await page.press('Properties');
        expect(page.named('Attributes')).toBeTruthy();
        await page.press('Relations (2)');
        expect(page.text()).toContain('Edge test');
        await page.press('History');
        expect(page.text()).toContain('Nothing changed.');
    });

    it('assigns a failure mode from the component, and anything else to it', async () => {
        inspect('fm-1', { links: [assignToComponent(fleet, fleet.elements['fm-1'], of('board', 'chip'))] });
        await page.press('+ Assign to component');
        // The one it already has is not offered again.
        expect(all('option')).toEqual(['Assign to component…', '[CHIP] Chip']);
        await choose('Assign to component', 'chip');
        expect(createRelationship).toHaveBeenLastCalledWith({ type: 'HasFailureMode', sourceId: 'chip', targetId: 'fm-1', direction: 'incoming', selectedElementId: 'fm-1' });
        expect(page.text(page.container.querySelector('[role=status]'))).toBe('Linked.');
        expect(assignToComponent(fleet, fleet.elements['k-1'], [])).toMatchObject({ type: 'ScopedTo', direction: 'outgoing' });
    });

    it('says why a link was refused, and keeps the list open', async () => {
        createRelationship.mockResolvedValue({ success: false, error: 'Not allowed here.' });
        inspect('s-key', { links: [linkOpensScreen(of('s-home', 's-key'))] });
        await page.press('+ Link opens screen');
        expect(all('option')).toEqual(['Target screen to open…', '[S-HOME] Home screen']);
        await choose('Target screen to open', 's-home');
        expect(createRelationship).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'NavigatesTo', sourceId: 's-key', targetId: 's-home' }));
        expect(page.text(page.container.querySelector('[role=status]'))).toBe('Not allowed here.');
        expect(page.named('Target screen to open')).toBeTruthy();
    });

    it('offers no link where the model cannot be written, and still opens the profile', async () => {
        useModelStore.setState({ connected: false });
        inspect('s-key', { links: [linkOpensScreen(of('s-home'))] });
        expect(() => page.named('+ Link opens screen')).toThrow();
        await page.press('Open profile');
        expect(address).toBe('/catalog/_/S-KEY');
        expect(useModelStore.getState().activeView).toEqual({ type: 'element-detail', elementId: 's-key' });
    });

    it('says what to do when nothing is chosen, or the element is gone', () => {
        for (const id of [undefined, 'gone']) { inspect(id); expect(page.text()).toBe('Choose an element to see what is known of it.'); }
    });
});

describe('ModelSheetTable', () => {
    const columns: ModelColumn[] = [
        { field: 'id' }, { field: 'name' },
        { attribute: 'severityEstimate', label: 'Severity', group: 'Before control' }, { badge: 'probabilityEstimate', label: 'Probability', group: 'Before control' },
        { attribute: ['residualSeverityEstimate', 'severityEstimate'], label: 'Severity', group: 'After control' },
        { links: [{ type: 'mitigates', direction: 'incoming' }], label: 'Controls', none: 'No control linked' },
        { links: [{ type: 'derivesFrom', direction: 'outgoing' }] },
        { id: 'open', label: 'Open', value: element => element.attributes.residualSeverityEstimate ? 'no' : 'yes' },
    ];
    const risks = of('k-1', 'k-2', 'k-3');
    const body = () => [...page.container.querySelectorAll('tbody tr')].map(row => all('td', row));

    it('reads attributes in words, links by direction, and groups the headings', () => {
        show(<ModelSheetTable label="Risks" elements={risks} columns={columns} />);
        expect([...page.container.querySelectorAll('thead tr')].map(row => all('th', row))).toEqual([
            ['ID', 'Name', 'Before control', 'After control', 'Controls', 'Derives from', 'Open'], ['Severity', 'Probability', 'Severity'],
        ]);
        expect(body()).toEqual([
            ['K-1', 'Runs over an edge', 'Critical', 'Probable', 'Critical', 'C-1 Edge sensor', 'R-10 Stop at an edge', 'no'],
            ['K-2', 'Cuts too low', 'Minor', 'Remote', 'Minor', 'No control linked', '', 'yes'],
            ['K-3', 'Not looked at yet', '', '', '', 'No control linked', '', 'yes'],
        ]);
    });

    it('reads a link the other way round where the row is its other end', () => {
        const [verifies, breaks] = sheetColumns(fleet, [{ links: [{ type: 'verifiedBy', direction: 'outgoing' }] }, { links: [{ type: 'hasFailureMode', direction: 'incoming' }] }]);
        expect([verifies.label, verifies.value(fleet.elements['r-10']), verifies.value(fleet.elements['t-1'])]).toEqual(['Verified by', 'T-1 Edge test', undefined]);
        expect(breaks.value(fleet.elements['fm-1'])).toBe('BOARD Motor board');
    });

    it('sorts a scale in the order the ontology declares it, and keeps the unrated last', async () => {
        show(<ModelSheetTable label="Risks" elements={risks} columns={columns.slice(1, 3)} />);
        await page.press('Severity');
        expect(body().map(([, severity]) => severity)).toEqual(['Minor', 'Critical', '']);
        await page.press('Severity ↑');
        expect(body().map(([, severity]) => severity)).toEqual(['Critical', 'Minor', '']);
    });

    it('exports what the cells say, links included', () => {
        expect(sheetCsv(sheetColumns(fleet, columns), risks).replace('\uFEFF', '').split(/\r?\n/).slice(0, 2)).toEqual([
            'ID,Name,Before control: Severity,Before control: Probability,After control: Severity,Controls,Derives from,Open',
            'K-1,Runs over an edge,Critical,Probable,Critical,C-1 Edge sensor,R-10 Stop at an edge,no',
        ]);
    });

    it('opens a row, and an element a link leads to', async () => {
        const onOpen = vi.fn(), onOpenLinked = vi.fn();
        show(<ModelSheetTable label="Risks" elements={risks} columns={columns} onOpen={onOpen} onOpenLinked={onOpenLinked} exportName="risks" />);
        await page.press('K-2');
        expect(onOpen).toHaveBeenCalledWith(fleet.elements['k-2']);
        await page.press('C-1');
        expect(onOpenLinked).toHaveBeenCalledWith(fleet.elements['c-1']);
        expect(page.named('Export CSV')).toBeTruthy();
    });
});

describe('ModelMatrixWidget', () => {
    const risks = of('k-1', 'k-2', 'k-3');

    it('places risks on the scales the ontology declares, before control and after', async () => {
        const onOpen = vi.fn();
        show(<ModelMatrixWidget matrix="risk" risks={risks} onOpen={onOpen} />);
        expect(all('tbody th')).toEqual(['Catastrophic', 'Critical', 'Serious', 'Minor', 'Negligible']);
        expect(all('thead th').slice(1)).toEqual(['Incredible', 'Improbable', 'Remote', 'Occasional', 'Probable', 'Frequent']);
        await page.press('1 at Critical, Probable (score 8)');
        expect(onOpen).toHaveBeenLastCalledWith([fleet.elements['k-1']]);
        expect(page.text()).toContain('1 risk has no estimate on these scales: show.');
        await page.press('show');
        expect(onOpen).toHaveBeenLastCalledWith([fleet.elements['k-3']]);

        await page.press('Residual (post-control)');
        expect(page.named('1 at Critical, Improbable (score 5)')).toBeTruthy();
        expect(page.named('1 at Minor, Remote (score 4)')).toBeTruthy();
        expect(page.text()).toContain('1 risk has no residual estimate and stands at the initial one.');
    });

    it('counts a value the scale does not have instead of dropping the risk', () => {
        const odd = { ...fleet.elements['k-1'], attributes: { ...fleet.elements['k-1'].attributes, probabilityEstimate: 'ProbabilityKind::never' } } as MemoElement;
        expect(riskGrid(fleet, [odd], 'initial').unplaced).toEqual([odd]);
    });

    it('marks which rows are linked to which columns, and how many are not', async () => {
        const onOpen = vi.fn(), trace = { matrix: 'trace' as const, label: 'Tests of requirements', rowLabel: 'Requirements', columnLabel: 'Tests and risks', onOpen };
        show(<ModelMatrixWidget {...trace} rows={of('r-10', 'r-2')} columns={of('t-1', 'k-1')} />);
        expect(all('.uc-count')).toEqual(['1', '1']);
        expect(page.text()).toContain('1 of 2 rows have no link.');
        await page.press('1 at R-10, T-1 (Verified by)');
        expect(onOpen).toHaveBeenCalledWith(fleet.elements['r-10'], fleet.elements['t-1']);
        // The declared name and the model's spelling of a relationship are the same relationship.
        show(<ModelMatrixWidget {...trace} rows={of('r-10', 'r-2')} columns={of('t-1', 'k-1')} linkTypes={['DerivesFrom']} />);
        expect(all('.uc-count')).toEqual(['1']);
        show(<ModelMatrixWidget {...trace} rows={of('r-10', 'r-2')} columns={of('t-1', 'k-1')} linkTypes={['satisfiedBy']} />);
        expect(all('.uc-count')).toEqual([]);
    });

    it('asks for a smaller matrix rather than drawing one too large', () => {
        const many = Array.from({ length: MATRIX_MAX_CELLS + 1 }, (_, at) => ({ ...fleet.elements['r-2'], id: `x${at}` }) as MemoElement);
        show(<ModelMatrixWidget matrix="trace" label="Tests" rowLabel="Requirements" columnLabel="Tests" rows={many} columns={of('t-1')} />);
        expect(page.container.querySelector('table')).toBeNull();
        expect(page.text()).toContain('4,001 rows × 1 columns is more than the 4,000 cells this matrix draws.');
    });
});

describe('ModelDrillDownCanvas', () => {
    const tree = structureTree(fleet);
    const held = (id: string, from = tree) => from.childrenOf(id).map(child => child.id);

    it('leads from the system of systems down through what realizes each part', () => {
        expect(held('fleet')).toEqual(['mower', 'sweeper']);
        // A software system at home in a system is that system's, though no link says so.
        expect(held('mower')).toEqual(['blade', 'drive', 'mower-sw']);
        expect(held('drive')).toEqual(['drive-hw']);
        expect(held('drive-hw')).toEqual(['board']);
        expect(held('sweeper')).toEqual(['sweeper-sw']);
    });

    it('reads a part through its definition, and ends where a definition holds a use of itself', () => {
        expect(held('board')).toEqual(['chip']);
        expect(held('chip')).toEqual(['spare']);
        expect(held('spare')).toEqual(['chip']);
        expect(ibdGraph(fleet, { focus: 'drive-hw', depth: 1, tree }).nodes.map(({ id }) => id)).toEqual(['drive-hw', 'board']);
        expect(ibdGraph(fleet, { focus: 'board', tree }).nodes.map(({ id }) => id)).toEqual(['board', 'chip', 'spare']);
    });

    it('keeps one family, and starts at the hardware or software that realizes a system', () => {
        const hardware = structureTree(fleet, 'hardware');
        expect([held('fleet', hardware), held('mower', hardware), held('drive', hardware)]).toEqual([['drive-hw'], ['drive-hw'], ['drive-hw']]);
        expect([hardware.topsOf('mower'), hardware.topsOf('board'), hardware.topsOf('sweeper'), tree.topsOf('mower')]).toEqual([['drive-hw'], ['board'], [], ['mower']]);
        expect(held('mower', structureTree(fleet, 'software'))).toEqual(['mower-sw']);
        expect(held('mower', structureTree(fleet, 'logical'))).toEqual(['blade', 'drive']);
        // A system is logical itself, so one without logical parts is still listed.
        expect(held('fleet', structureTree(fleet, 'logical'))).toEqual(['mower', 'sweeper']);
    });

    it('lists a system that a group names in the group, and not beside it', () => {
        const { workspaces, ...rest } = fleet.workspaceMembership!;
        const group = { ...fleet.elements.sweeper, id: 'cleaners', name: 'Cleaners' } as MemoElement;
        const model = { ...fleet, elements: { ...fleet.elements, cleaners: group }, workspaceMembership: { ...rest, workspaces: [
            ...workspaces.map(at => at.root === 'sweeper' ? { ...at, parents: ['fleet', 'cleaners'] } : at), { root: 'cleaners', scope: 'virtual', name: 'Cleaners', parents: ['fleet'] },
        ] } } as typeof fleet;
        expect(held('fleet', structureTree(model, 'logical'))).toEqual(['cleaners', 'mower']);
        expect(held('cleaners', structureTree(model, 'logical'))).toEqual(['sweeper']);
    });

    it('puts no logical part beside the hardware a system has of its own', () => {
        const item = (id: string, extra: Partial<MemoElement>) => ({ ...fleet.elements['drive-hw'], id, name: id, ...extra }) as MemoElement;
        const link = (type: string, sourceId: string, targetId: string) => ({ ...fleet.relationships[0], id: `${type} ${sourceId} ${targetId}`, type, sourceId, targetId });
        const model = { ...fleet, elements: { ...fleet.elements, 'mower-hw': item('mower-hw', {}), 'blade-hw': item('blade-hw', { kind: 'HardwareComponent' }) },
            relationships: [...fleet.relationships, link('realizedBy', 'mower', 'mower-hw'), link('composes', 'mower-hw', 'drive-hw'), link('realizedBy', 'blade', 'blade-hw')] };
        const hardware = structureTree(model, 'hardware');
        // The drive's electronics are in the mower's hardware; the blade's are not, so they stand beside it.
        expect(held('mower', hardware)).toEqual(['mower-hw', 'blade-hw']);
        expect(held('mower-hw', hardware)).toEqual(['drive-hw']);
    });

    it('draws a definition with its ports, its parts and what runs between them', () => {
        const graph = ibdGraph(fleet, { focus: 'mower', depth: 1, tree });
        expect(graph.nodes.map(({ id, parentId, ports }) => [id, parentId, ports?.map(port => port.id)])).toEqual([
            ['mower', undefined, ['mower.power']], ['blade', 'mower', ['blade.in']], ['drive', 'mower', ['drive.out']], ['mower-sw', 'mower', undefined],
        ]);
        expect(graph.edges.map(({ source, target }) => [source, target])).toEqual([['drive', 'blade'], ['mower', 'drive']]);
    });

    it('draws a definition’s ports on the one part made to it, and guesses between none', () => {
        const pin = { ...fleet.elements['drive.out'], id: 'Board.pin', name: 'pin', owner: 'Board' } as MemoElement;
        const withPin = { ...fleet, elements: { ...fleet.elements, 'Board.pin': pin } };
        const portsAt = (model: typeof fleet) => ibdGraph(model, { focus: 'drive-hw', depth: 1, tree: structureTree(model) }).nodes.flatMap(({ id, ports }) => (ports ?? []).map(port => `${id} ${port.id}`));
        expect(portsAt(withPin)).toEqual(['board Board.pin']);
        const twin = { ...fleet.elements.board, id: 'board2', name: 'Second board' } as MemoElement;
        const two = { ...withPin, elements: { ...withPin.elements, board2: twin }, workspaceMembership: { ...fleet.workspaceMembership!, definitionOf: { ...fleet.workspaceMembership!.definitionOf, board2: 'Board' } } };
        expect(portsAt(two)).toEqual([]);
    });

    it('draws the connections a closed part hides as one line that counts them', () => {
        const port = (id: string, owner: string) => ({ ...fleet.elements['drive.out'], id, name: id, owner }) as MemoElement;
        const inner = (id: string, owner: string) => ({ ...fleet.elements.blade, id, name: id, owner }) as MemoElement;
        const made = ['a', 'b'].map(id => ({ ...fleet.relationships[0], id: `flow ${id}`, type: 'flow', sourceId: `gear.${id}`, targetId: `edge.${id}` }));
        const model = { ...fleet, relationships: [...fleet.relationships, ...made], elements: { ...fleet.elements, gear: inner('gear', 'drive'), edge: inner('edge', 'blade'),
            ...Object.fromEntries(['gear', 'edge'].flatMap(owner => ['a', 'b'].map(id => [`${owner}.${id}`, port(`${owner}.${id}`, owner)]))) } };
        const lines = (depth: number) => ibdGraph(model, { focus: 'mower', depth, tree: structureTree(model) }).edges.filter(edge => edge.id.startsWith('flow '));
        expect(lines(1).map(({ source, target, label }) => [source, target, label])).toEqual([['drive', 'blade', '2 connections']]);
        expect(lines(2).map(({ source, sourcePort }) => [source, sourcePort])).toEqual([['gear', 'gear.a'], ['gear', 'gear.b']]);
    });

    it('goes down a level and back, and says when the root is not in the model', async () => {
        const onPath = vi.fn();
        show(<ModelDrillDownCanvas rootId="mower" path={['drive', 'drive-hw']} onPath={onPath} />);
        await page.until(() => page.text().includes('Motor board'));
        expect(page.text()).toContain('Up one level');
        await page.press('Up one level');
        expect(onPath).toHaveBeenCalledWith(['drive']);
        show(<ModelDrillDownCanvas rootId="gone" />);
        expect(page.text()).toBe('This element is not in the model.');
        show(<ModelDrillDownCanvas rootId="mower" branch="hardware" />);
        await page.until(() => page.text().includes('Motor board'));
        expect(page.text()).not.toContain('Mower');
    });
});

describe('FilterWorkbenchBar', () => {
    const filters: ElementFilter[] = [
        { id: 'soup', label: 'SOUP', test: ({ attributes }) => attributes.requirementType.endsWith('::soup') },
        { id: 'software', label: 'Software', test: ({ attributes }) => attributes.requirementType.endsWith('::software') },
        { id: 'labels', label: 'Labels', test: () => false, hideEmpty: true },
    ];
    const elements = of('r-2', 'r-10', 'soup-shared');
    const scope = { choices: [{ key: 'mower', value: 'mower', label: 'Mower', depth: 0 }, { key: 'sweeper', value: 'sweeper', label: 'Sweeper', depth: 0 }], systemId: 'mower', setSystem: vi.fn(), elements };
    const pills = () => all('[aria-label=Filter] button');

    it('counts what each filter keeps, and leaves an empty one out when told to', async () => {
        const onFilter = vi.fn();
        show(<FilterWorkbenchBar label="Requirements" scope={scope} filters={filters} onFilter={onFilter} />);
        expect(pills()).toEqual(['SOUP 1', 'Software 1']);
        await page.press('Software 1');
        expect(onFilter).toHaveBeenCalledWith('software');
        expect(filtered(elements, filters, 'software').map(({ id }) => id)).toEqual(['r-2']);
        expect(filtered(elements, filters, undefined)).toBe(elements);
        show(<FilterWorkbenchBar label="Requirements" scope={{ ...scope, elements: of('r-2') }} filters={filters} filter="labels" onFilter={onFilter} />);
        expect(pills()).toEqual(['SOUP 0', 'Software 1', 'Labels 0']);
    });

    it('has a search of its own except over an explorer', () => {
        const search = { value: '', onChange: () => undefined, placeholder: 'Find a requirement…' };
        for (const [value, shown] of [['table', 1], ['explorer', 0]] as const) {
            show(<FilterWorkbenchBar label="Requirements" scope={scope} search={search} view={{ value, onChange: () => undefined }} />);
            expect(page.container.querySelectorAll('input[type=search]')).toHaveLength(shown);
        }
    });

    it('chooses a system', async () => {
        show(<FilterWorkbenchBar label="Requirements" scope={scope} />);
        await page.press('System');
        const option = [...document.querySelectorAll<HTMLElement>('[role=option]')].find(at => page.text(at).startsWith('Sweeper'))!;
        await act(async () => { option.click(); });
        expect(scope.setSystem).toHaveBeenCalledWith('sweeper');
    });

    it('opens the form to add something, only where the model can be written', async () => {
        const add = [{ label: '+ Requirement', kinds: ['Requirement'] }];
        show(<FilterWorkbenchBar label="Requirements" scope={scope} add={add} />);
        await page.press('+ Requirement');
        expect(page.container.querySelector('form, input')).toBeTruthy();
        act(() => useModelStore.setState({ pinned: { ref: 'v1' } } as never));
        expect(page.container.querySelector('form, input')).toBeNull();
        expect(() => page.named('+ Requirement')).toThrow();
    });
});
