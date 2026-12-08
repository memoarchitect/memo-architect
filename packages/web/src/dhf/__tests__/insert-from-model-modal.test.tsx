// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { InsertFromModelModal } from '../InsertFromModelModal';
import type { MemoModelDTO } from '@memoarchitect/tools/browser';

let root: Root;
let container: HTMLElement;

beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
});

afterEach(() => {
    act(() => root.unmount());
    container.remove();
});

const SAMPLE_MODEL = {
    elements: {
        'arch::PumpUnit': {
            id: 'arch::PumpUnit',
            name: 'PumpUnit',
            kind: 'LogicalComponent',
            construct: 'part',
            layer: 'logical',
            doc: 'Delivers fluid',
            attributes: {},
        },
        'arch::Valve': {
            id: 'arch::Valve',
            name: 'Valve',
            kind: 'LogicalComponent',
            construct: 'part',
            layer: 'logical',
            attributes: {},
        },
        'arch::Valve::fluidIn': {
            id: 'arch::Valve::fluidIn',
            name: 'fluidIn',
            kind: 'LogicalPort',
            construct: 'port',
            layer: 'logical',
            owner: 'arch::Valve',
            attributes: {},
        },
        'arch::PumpUnit::fluidOut': {
            id: 'arch::PumpUnit::fluidOut',
            name: 'fluidOut',
            kind: 'LogicalPort',
            construct: 'port',
            layer: 'logical',
            owner: 'arch::PumpUnit',
            attributes: {},
        },
    },
    relationships: [],
    registries: {
        kinds: [
            { name: 'LogicalComponent', label: 'Logical Component', construct: 'part', layer: 'logical' },
            { name: 'LogicalPort', label: 'Logical Port', construct: 'port', superType: 'Port', layer: 'logical' },
        ],
        relationships: [],
    },
    diagrams: [
        {
            id: 'view::pump-context',
            shortId: 'CTX-1',
            name: 'Pump Context View',
            diagramType: 'bdd',
            viewKind: 'general',
            viewpointId: 'VPG-OP',
            auto: false,
            description: 'Top-level context of the pump and its operators.',
            elementIds: ['arch::PumpUnit'],
        },
        {
            id: 'view::pump-ibd',
            shortId: 'INT-1',
            name: 'Pump Internal Interfaces',
            diagramType: 'ibd',
            viewKind: 'interconnection',
            viewpointId: 'VPG-LOG',
            auto: false,
            description: 'Internal connections.',
            elementIds: ['arch::PumpUnit'],
        },
    ],
} as unknown as MemoModelDTO;

/** Type into a React-controlled input. */
function typeInto(label: string, value: string) {
    const input = container.querySelector(`input[aria-label="${label}"]`) as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    act(() => {
        setter.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
    });
}

function buttonByText(text: string): HTMLButtonElement {
    const found = [...container.querySelectorAll('button')].find(b => b.textContent?.includes(text));
    if (!found) throw new Error(`Button "${text}" not found`);
    return found;
}

describe('InsertFromModelModal', () => {
    it('builds select: diagram memo-query blocks by default and toggles to inline directives', () => {
        const onInsert = vi.fn();
        act(() => {
            root.render(
                <InsertFromModelModal
                    model={SAMPLE_MODEL}
                    initialTab="diagram"
                    onInsert={onInsert}
                    onClose={vi.fn()}
                />,
            );
        });

        act(() => { buttonByText('Pump Internal Interfaces').click(); });

        const radioFor = (label: string) =>
            [...container.querySelectorAll('label')]
                .find(l => l.textContent?.includes(label))
                ?.querySelector('input[type="radio"]') as HTMLInputElement;

        // Default syntax: memo-query block
        act(() => { radioFor('Diagram only').click(); });
        expect(container.textContent).toContain('select: diagram');
        expect(container.textContent).toContain('ref: INT-1');
        expect(container.textContent).toContain('caption: false');

        act(() => { radioFor('Description only').click(); });
        expect(container.textContent).toContain('include: description');

        act(() => { radioFor('Diagram + description + elements').click(); });
        expect(container.textContent).toContain('include: full');

        // Toggle to inline {{diagram:...}}
        act(() => { buttonByText('Inline {{…}}').click(); });
        expect(container.textContent).toContain('{{diagram:INT-1 include=full}}');

        act(() => { buttonByText('Insert').click(); });
        expect(onInsert).toHaveBeenCalledWith('{{diagram:INT-1 include=full}}');
    });

    it('builds select: interfaces memo-query blocks by default and toggles to {{interfaces:...}}', () => {
        const onInsert = vi.fn();
        act(() => {
            root.render(
                <InsertFromModelModal
                    model={SAMPLE_MODEL}
                    initialTab="interface"
                    onInsert={onInsert}
                    onClose={vi.fn()}
                />,
            );
        });

        // Default: memo-query block
        expect(container.textContent).toContain('select: interfaces');
        expect(container.textContent).toContain('of: arch::PumpUnit');

        // Switch to inline -> {{interfaces:...}}
        act(() => { buttonByText('Inline {{…}}').click(); });
        expect(container.textContent).toContain('{{interfaces:arch::PumpUnit}}');

        // Narrow sections via preset -> switches back to select: interfaces memo-query block with sections
        act(() => { buttonByText('Summary & ports').click(); });
        expect(container.textContent).toContain('select: interfaces');
        expect(container.textContent).toContain('sections: overview, ports');

        act(() => { buttonByText('Insert').click(); });
        expect(onInsert).toHaveBeenCalledWith(expect.stringContaining('sections: overview, ports'));
    });

    it('inserts the diagram the filtered list shows, not one the filter hid', () => {
        const onInsert = vi.fn();
        act(() => {
            root.render(<InsertFromModelModal model={SAMPLE_MODEL} initialTab="diagram" onInsert={onInsert} onClose={vi.fn()} />);
        });
        // The first diagram by name (Pump Context View) starts selected; the filter leaves only the other.
        typeInto('Filter diagrams', 'internal');
        expect(container.textContent).not.toContain('Pump Context View');
        expect(container.textContent).toContain('ref: INT-1');
        act(() => { buttonByText('Insert').click(); });
        expect(onInsert).toHaveBeenCalledWith(expect.stringContaining('ref: INT-1'));
    });

    it('inserts the part the filtered dropdown shows, not one the filter hid', () => {
        const onInsert = vi.fn();
        act(() => {
            root.render(<InsertFromModelModal model={SAMPLE_MODEL} initialTab="interface" onInsert={onInsert} onClose={vi.fn()} />);
        });
        expect(container.textContent).toContain('of: arch::PumpUnit');
        typeInto('Filter parts', 'valve');
        expect(container.textContent).toContain('of: arch::Valve');
        act(() => { buttonByText('Insert').click(); });
        expect(onInsert).toHaveBeenCalledWith(expect.stringContaining('of: arch::Valve'));
    });
});
