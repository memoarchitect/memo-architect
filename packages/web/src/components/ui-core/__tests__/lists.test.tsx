// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderer, type Rendered } from '../../../test-support/render';
import { DataSheet, FilterToolbar, headerGroups, KpiStrip, MatrixGrid, searchTree, sheetCsv, sortRows, TreeExplorer, type SheetColumn, type TreeNode } from '..';

let page: Rendered;
beforeEach(() => { page = renderer(); });
afterEach(() => { page.close(); vi.restoreAllMocks(); });
const items = () => [...page.container.querySelectorAll('[role=treeitem]')].map(at => page.text(at));

describe('TreeExplorer', () => {
    const nodes: TreeNode<number>[] = [
        { id: 'garden', label: 'Garden', pkg: true, children: [
            { id: 'rake', label: 'Rake', item: 1 }, { id: 'hose', label: 'Hose', item: 2, children: [{ id: 'nozzle', label: 'Nozzle', item: 3 }] },
        ] },
        { id: 'kitchen', label: 'Kitchen', children: [{ id: 'pan', label: 'Pan', item: 4, keywords: 'skillet' }] },
    ];

    it('counts what each folder holds, folds it, and gives back the item chosen', async () => {
        const onSelect = vi.fn();
        page.show(<TreeExplorer label="Tools" nodes={nodes} onSelect={onSelect} selectedId="pan" />);
        expect(items()).toEqual(['Garden3', 'Rake', 'Hose1', 'Nozzle', 'Kitchen1', 'Pan']);
        expect([...page.container.querySelectorAll('[role=treeitem][aria-selected=true]')].map(at => page.text(at))).toEqual(['Pan']);
        await page.press('Collapse Garden');
        expect(items()).toEqual(['Garden3', 'Kitchen1', 'Pan']);
        await page.press('Pan');
        expect(onSelect.mock.calls).toEqual([[4, 'pan']]);
    });

    it('lists the items without folders when asked, each once', async () => {
        page.show(<TreeExplorer label="Tools" nodes={nodes} onSelect={() => undefined} />);
        await page.press('Folders');
        expect(items()).toEqual(['Rake', 'Hose', 'Nozzle', 'Pan']);
        expect(page.named('Folders').getAttribute('aria-pressed')).toBe('false');
    });

    it('finds an item with the lines that lead to it, even in a tree that starts folded', async () => {
        page.show(<TreeExplorer label="Tools" nodes={nodes} onSelect={() => undefined} startExpanded={false} />);
        expect(items()).toEqual(['Garden3', 'Kitchen1']);
        await page.type('Search…', 'nozz');
        expect(items()).toEqual(['Garden2', 'Hose1', 'Nozzle']);
        await page.type('Search…', 'skillet');
        expect(items()).toEqual(['Kitchen1', 'Pan']);
        expect(searchTree(nodes, 'garden')[0].children).toHaveLength(2);
    });

    it('keeps the search and its text in place when nothing matches', async () => {
        page.show(<TreeExplorer label="Tools" nodes={nodes} onSelect={() => undefined} />);
        const field = page.named('Search…') as HTMLInputElement;
        await page.type('Search…', 'zzz');
        expect(page.named('Search…')).toBe(field);
        expect(field.value).toBe('zzz');
        expect(page.text(page.container.querySelector('[role=status]'))).toBe('Nothing matches “zzz”.');
        await page.type('Search…', '');
        expect(items()).toHaveLength(6);
        page.show(<TreeExplorer label="Tools" nodes={[]} onSelect={() => undefined} empty="No tools." />);
        expect(page.text()).toContain('No tools.');
    });
});

interface Tool { id: string; name: string; weight?: number; price: number }
const tools: Tool[] = [{ id: 'a', name: 'R10', weight: 2, price: 9 }, { id: 'b', name: 'R2', price: 100 }, { id: 'c', name: 'r1, "small"', weight: 10, price: 20 }];
const columns: SheetColumn<Tool>[] = [
    { id: 'name', label: 'Name', value: row => row.name },
    { id: 'weight', label: 'Weight', group: 'Size', value: row => row.weight, align: 'right' },
    { id: 'price', label: 'Price', group: 'Size', value: row => row.price, render: row => `€${row.price}`, sortable: false },
];

describe('DataSheet', () => {
    const firsts = () => [...page.container.querySelectorAll('tbody tr')].map(row => page.text(row.querySelector('td')));

    it('puts columns that belong together under one heading', () => {
        expect(headerGroups([...columns, { id: 'x', label: 'X', value: () => 1 }, { id: 'y', label: 'Y', group: 'Size', value: () => 1 }]).map(at => at.columns.length)).toEqual([1, 2, 1, 1]);
        page.show(<DataSheet label="Tools" columns={columns} rows={tools} rowId={row => row.id} />);
        const [top, sub] = [...page.container.querySelectorAll('thead tr')].map(row => [...row.children]);
        expect(top.map(at => [page.text(at), at.getAttribute('rowspan'), at.getAttribute('colspan')])).toEqual([['Name', '2', null], ['Size', null, '2']]);
        expect(sub.map(at => page.text(at))).toEqual(['Weight', 'Price']);
        page.show(<DataSheet label="Tools" columns={[columns[0]]} rows={tools} rowId={row => row.id} />);
        expect(page.container.querySelectorAll('thead tr')).toHaveLength(1);
    });

    it('sorts up, then down, then back, with rows that have no value always last', async () => {
        page.show(<DataSheet label="Tools" columns={columns} rows={tools} rowId={row => row.id} />);
        await page.press('Name');
        expect(firsts()).toEqual(['r1, "small"', 'R2', 'R10']);
        expect(page.container.querySelector('[aria-sort]')!.getAttribute('aria-sort')).toBe('ascending');
        await page.press('Weight');
        expect(firsts()).toEqual(['R10', 'r1, "small"', 'R2']);
        await page.press('Weight ↑');
        expect(firsts()).toEqual(['r1, "small"', 'R10', 'R2']);
        await page.press('Weight ↓');
        expect(firsts()).toEqual(['R10', 'R2', 'r1, "small"']);
        expect(() => page.named('Price')).toThrow();
        expect(sortRows(tools, columns, { column: 'gone', descending: true })).toEqual(tools);
    });

    it('opens a row, marks the open one, and says when there are none', async () => {
        const onOpen = vi.fn();
        page.show(<DataSheet label="Tools" columns={columns} rows={tools} rowId={row => row.id} onOpen={onOpen} selectedId="b" />);
        await page.press('R2');
        expect(onOpen).toHaveBeenCalledWith(tools[1]);
        expect(page.text(page.container.querySelector('tr[aria-selected=true]'))).toBe('R2€100');
        page.show(<DataSheet label="Tools" columns={columns} rows={[]} rowId={row => (row as Tool).id} empty="No tools." />);
        expect(page.text()).toContain('No tools.');
    });

    it('exports the values, not what the cells draw, in the order shown', async () => {
        expect(sheetCsv(columns, [tools[2], tools[1]])).toBe('\uFEFFName,Size: Weight,Size: Price\r\n"r1, ""small""",10,20\r\nR2,,100\r\n');
        const saved: Blob[] = [], names: string[] = [];
        vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (blob: Blob) => { saved.push(blob); return 'blob:x'; }, revokeObjectURL: () => undefined }));
        vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download); });
        page.show(<DataSheet label="Tools" columns={columns} rows={tools} rowId={row => row.id} exportName="tools" startSort={{ column: 'price', descending: true }} />);
        await page.press('Export CSV');
        expect(names).toEqual(['tools.csv']);
        expect((await saved[0].text()).split('\r\n').slice(1, 4).map(line => line.split(',').at(-1))).toEqual(['100', '20', '9']);
    });
});

describe('MatrixGrid', () => {
    const rows = { label: 'Severity', entries: [{ id: 'hi', label: 'High' }, { id: 'lo', label: 'Low' }] };
    const cols = { label: 'Probability', entries: [{ id: 'rare', label: 'Rare' }, { id: 'often', label: 'Often' }] };
    const cell = (row: string, column: string) => row === 'hi' ? { items: column === 'often' ? ['x', 'y'] : [], color: '#FF6B6B', note: 'Not acceptable' } : undefined;

    it('counts what each cell holds and opens it', async () => {
        const onOpen = vi.fn();
        page.show(<MatrixGrid label="Risks" rows={rows} columns={cols} cell={cell} onOpen={onOpen} selected={{ row: 'hi', column: 'often' }} />);
        await page.press('2 at High, Often (Not acceptable)');
        expect(onOpen.mock.calls).toEqual([[['x', 'y'], 'hi', 'often']]);
        expect(page.container.querySelectorAll('button')).toHaveLength(1);
        expect([...page.container.querySelectorAll('td')].map(at => at.getAttribute('data-selected'))).toEqual(['false', 'true', 'false', 'false']);
        expect([...page.container.querySelectorAll('td')].filter(at => at.title === 'Not acceptable')).toHaveLength(2);
    });
    it('only shows the counts when nobody listens', () => {
        page.show(<MatrixGrid label="Risks" rows={rows} columns={cols} cell={cell} />);
        expect(page.container.querySelectorAll('button')).toHaveLength(0);
        expect(page.text(page.container.querySelector('tbody'))).toBe('High2Low');
    });
});

describe('FilterToolbar', () => {
    it('has only the parts it is given', () => {
        page.show(<FilterToolbar label="Tools" picker={<b>Shed</b>} />);
        expect(page.text()).toBe('Shed');
        expect(page.container.querySelectorAll('input, button')).toHaveLength(0);
    });
    it('searches, filters by a count and lets go of it, switches the view and adds', async () => {
        const search = vi.fn(), filter = vi.fn(), view = vi.fn(), add = vi.fn();
        const bar = (value?: string) => <FilterToolbar label="Tools" search={{ value: '', onChange: search, placeholder: 'Find a tool' }}
            pills={{ options: [{ id: 'open', label: 'Open', count: 3 }], value, onChange: filter }}
            view={{ label: 'View', options: [{ value: 'tree', label: 'Tree' }, { value: 'sheet', label: 'Sheet' }], value: 'tree', onChange: view }}
            actions={[{ label: '+ Add tool', onClick: add }, { label: 'Lend', onClick: add, disabled: true }]} />;
        page.show(bar());
        await page.type('Find a tool', 'rake');
        await page.press('Open 3');
        await page.press('Sheet');
        await page.press('+ Add tool');
        page.show(bar('open'));
        await page.press('Open 3');
        expect([search.mock.calls, filter.mock.calls, view.mock.calls, add.mock.calls.length]).toEqual([[['rake']], [['open'], [undefined]], [['sheet']], 1]);
        expect((page.named('Lend') as HTMLButtonElement).disabled).toBe(true);
    });
});

describe('KpiStrip', () => {
    it('opens the numbers that have a list behind them, and marks the one shown', async () => {
        const onOpen = vi.fn();
        page.show(<KpiStrip label="Numbers" selected="open" onOpen={onOpen} opens={id => id !== 'age'} items={[{ id: 'open', label: 'Open', value: 4, note: 'since Monday', tone: 'bad' }, { id: 'age', label: 'Days', value: 12 }]} />);
        expect(page.container.querySelectorAll('button')).toHaveLength(1);
        await page.press('4Opensince Monday');
        expect(onOpen).toHaveBeenCalledWith('open');
        expect(page.container.querySelector('button')!.getAttribute('aria-pressed')).toBe('true');
        expect(page.text()).toContain('12Days');
    });
});
