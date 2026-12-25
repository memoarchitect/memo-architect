// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MemoElement, MemoModelDTO } from '@memoarchitect/tools';
import { useModelStore } from '../../store/model-store';
import {
    computeTestCoverageRows,
    TestWorkflowsView,
    FunctionTestCoverageView,
} from '../TestWorkflowsView';

function el(id: string, name: string, kind: string, extra: Partial<MemoElement> = {}): MemoElement {
    return {
        id,
        name,
        shortName: id,
        kind,
        layer: 'verification',
        file: 'model/test.sysml',
        attributes: {},
        ...extra,
    } as MemoElement;
}

function sampleModel(): MemoModelDTO {
    const wf = el('wf1', 'Infusion Bench Test Workflow', 'TestWorkflow', { attributes: { testCategory: 'TestCategoryKind::software', testLevel: 'TestLevelKind::unit' } });
    const sc = el('sc1', 'Bolus Delivery Nominal Scenario', 'TestScenario', { attributes: { testCategory: 'TestCategoryKind::hardware', testLevel: 'TestLevelKind::system' } });
    const fn1 = el('fn1', 'Deliver Bolus Dose', 'SystemFunction', { layer: 'functional' });
    const fn2 = el('fn2', 'Detect Occlusion Alarm', 'SystemFunction', { layer: 'functional' });
    const req1 = el('req1', 'REQ-BOLUS-01', 'Requirement', { layer: 'requirements' });
    return {
        elements: { wf1: wf, sc1: sc, fn1, fn2, req1 },
        relationships: [
            { id: 'r0', type: 'contains', sourceId: 'wf1', targetId: 'sc1' },
            { id: 'r1', type: 'ExercisesFunction', sourceId: 'sc1', targetId: 'fn1' },
            { id: 'r2', type: 'SatisfiedBy', sourceId: 'req1', targetId: 'fn1' },
        ],
    } as unknown as MemoModelDTO;
}

describe('TestWorkflowsView and FunctionTestCoverageView', () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        const model = sampleModel();
        useModelStore.setState({
            model,
            connected: true,
            pinned: false,
            createRelationship: vi.fn().mockResolvedValue({ success: true }),
            deleteRelationship: vi.fn().mockResolvedValue({ success: true }),
        } as never);
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    it('resolves linked functions and transitive requirements (Test -> Function -> Requirement)', () => {
        const model = sampleModel();
        const rows = computeTestCoverageRows(Object.values(model.elements), model);
        const scRow = rows.find(r => r.element.id === 'sc1');
        expect(scRow).toBeDefined();
        expect(scRow?.parentWorkflowId).toBe('wf1');
        expect(scRow?.linkedFunctions.map(f => f.fn.id)).toEqual(['fn1']);
        expect(scRow?.transitiveRequirements.map(r => r.req.id)).toEqual(['req1']);
    });

    it('links a test workflow to a function via TestsFunction', async () => {
        const model = sampleModel();
        const createRel = vi.fn().mockResolvedValue({ success: true });
        useModelStore.setState({ createRelationship: createRel } as never);

        await act(async () => {
            root.render(
                <TestWorkflowsView
                    items={Object.values(model.elements)}
                    systemId=""
                    term=""
                    onOpen={() => {}}
                />,
            );
        });

        expect(container.textContent).toContain('Infusion Bench Test Workflow');
        expect(container.textContent).toContain('Bolus Delivery Nominal Scenario');
        expect(container.textContent).toContain('REQ-BOLUS-01');

        const linkFnBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent === '+ Link function')!;
        await act(async () => { linkFnBtn.click(); });

        const select = container.querySelector('select[aria-label="Select function to link"]') as HTMLSelectElement;
        await act(async () => {
            Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select, 'fn2');
            select.dispatchEvent(new Event('change', { bubbles: true }));
        });

        const confirmBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent === 'Link')!;
        await act(async () => { confirmBtn.click(); });

        expect(createRel).toHaveBeenCalledWith(expect.objectContaining({
            type: 'ExercisesFunction',
            sourceId: 'wf1',
            targetId: 'fn2',
            direction: 'outgoing',
        }));
    });

    it('highlights untested functions and links a test via FunctionTestCoverageView', async () => {
        const model = sampleModel();
        const createRel = vi.fn().mockResolvedValue({ success: true });
        useModelStore.setState({ createRelationship: createRel } as never);

        await act(async () => {
            root.render(
                <FunctionTestCoverageView
                    items={Object.values(model.elements)}
                    systemId=""
                    term=""
                    onOpen={() => {}}
                />,
            );
        });

        expect(container.textContent).toContain('Detect Occlusion Alarm');
        expect(container.textContent).toContain('Untested');

        const linkTestBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent === '+ Link test')!;
        await act(async () => { linkTestBtn.click(); });

        const select = container.querySelector('select[aria-label="Select test to link"]') as HTMLSelectElement;
        await act(async () => {
            Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select, 'sc1');
            select.dispatchEvent(new Event('change', { bubbles: true }));
        });

        const confirmBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent === 'Link')!;
        await act(async () => { confirmBtn.click(); });

        expect(createRel).toHaveBeenCalledWith(expect.objectContaining({
            type: 'ExercisesFunction',
            sourceId: 'sc1',
            targetId: 'fn2',
            direction: 'outgoing',
        }));
    });
});
