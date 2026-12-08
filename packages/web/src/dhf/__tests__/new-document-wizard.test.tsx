// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { NewDocumentWizard } from '../NewDocumentWizard';
import { useModelStore } from '../../store/model-store';
import * as wsClient from '../../store/ws-client';

let root: Root;
let container: HTMLElement;

beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    useModelStore.setState({
        connected: false,
        memoTemplates: true,
        projectMemoTemplates: true,
        preferencesLoaded: true,
        model: null,
        availableOntologies: [],
    });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
});

afterEach(() => {
    vi.restoreAllMocks();
    act(() => root.unmount());
    container.remove();
});

function buttonByText(text: string): HTMLButtonElement {
    const found = [...container.querySelectorAll('button')].find(btn => btn.textContent?.includes(text));
    if (!found) throw new Error(`Button "${text}" not found`);
    return found;
}

function treeItemByText(text: string): HTMLButtonElement {
    const found = [...container.querySelectorAll('[role="treeitem"]')].find(
        el => el.textContent?.includes(text),
    ) as HTMLButtonElement | undefined;
    if (!found) throw new Error(`Treeitem "${text}" not found`);
    return found;
}

function memoToggleSwitch(): HTMLButtonElement {
    const sw = container.querySelector('button[role="switch"][aria-label="Show MEMO templates"]');
    if (!sw) throw new Error('Show MEMO templates switch not found');
    return sw as HTMLButtonElement;
}

describe('NewDocumentWizard', () => {
    it('renders a category-to-template tree and a Show MEMO templates switch', () => {
        act(() => {
            root.render(
                <NewDocumentWizard
                    existingDocs={[]}
                    numberingPrefix="DOC"
                    onCreate={vi.fn()}
                    onClose={vi.fn()}
                />,
            );
        });

        const sw = memoToggleSwitch();
        expect(sw.getAttribute('aria-checked')).toBe('true');

        const tree = container.querySelector('[role="tree"]');
        expect(tree).toBeTruthy();

        const text = container.textContent ?? '';
        expect(text).toContain('Project Management & Planning');
        expect(text).toContain('Architecture & Design');
        expect(text).toContain('Risk & Safety');
        const folderLabels = [...container.querySelectorAll('[role="treeitem"][aria-expanded]')]
            .map(el => el.getAttribute('aria-label') ?? el.textContent ?? '');
        expect(folderLabels).not.toContain('21 CFR Part 820');
        expect(folderLabels).not.toContain('FDA Cybersecurity Guidance 2023');
    });

    it('supports tree expand/collapse, single selection, and toggling MEMO templates off', async () => {
        const onCreate = vi.fn();
        act(() => {
            root.render(
                <NewDocumentWizard
                    initialGroupId="architecture-design"
                    existingDocs={[]}
                    numberingPrefix="DOC"
                    onCreate={onCreate}
                    onClose={vi.fn()}
                />,
            );
        });

        // Initial group is expanded and shows MEMO templates in that category.
        const sadItem = treeItemByText('Software Architecture Description');
        const sysItem = treeItemByText('System Architecture Description');
        expect(sadItem.getAttribute('aria-selected')).toBe('false');

        // Single selection: selecting second template replaces the first.
        act(() => { sadItem.click(); });
        expect(treeItemByText('Software Architecture Description').getAttribute('aria-selected')).toBe('true');
        act(() => { sysItem.click(); });
        expect(treeItemByText('Software Architecture Description').getAttribute('aria-selected')).toBe('false');
        expect(treeItemByText('System Architecture Description').getAttribute('aria-selected')).toBe('true');

        // Collapse and re-expand the category node.
        expect(treeItemByText('Architecture & Design').getAttribute('aria-expanded')).toBe('true');
        act(() => { treeItemByText('Architecture & Design').click(); });
        expect(treeItemByText('Architecture & Design').getAttribute('aria-expanded')).toBe('false');
        expect(container.textContent).not.toContain('System Architecture Description');
        act(() => { treeItemByText('Architecture & Design').click(); });
        expect(treeItemByText('Architecture & Design').getAttribute('aria-expanded')).toBe('true');
        expect(container.textContent).toContain('System Architecture Description');

        // Toggling MEMO templates OFF hides MEMO-only categories/templates and clears MEMO selection.
        act(() => { memoToggleSwitch().click(); });
        expect(useModelStore.getState().memoTemplates).toBe(false);
        expect(memoToggleSwitch().getAttribute('aria-checked')).toBe('false');
        expect(container.textContent).not.toContain('System Architecture Description');
        expect(container.textContent).not.toContain('Risk & Safety');
        expect(buttonByText('Next').disabled).toBe(true);

        // Blank document still works cleanly through the 2-step flow.
        act(() => { buttonByText('Blank document').click(); });
        expect(buttonByText('Next').disabled).toBe(false);
        act(() => { buttonByText('Next').click(); });

        expect(container.textContent).toContain('DOC-UD-001');
        await act(async () => {
            buttonByText('Create').click();
        });

        expect(onCreate).toHaveBeenCalledTimes(1);
        expect(onCreate.mock.calls[0][0]).toHaveLength(1);
        expect(onCreate.mock.calls[0][0][0]).toMatchObject({
            title: 'Untitled Document',
            templateId: 'blank',
            groupLabel: 'Architecture & Design',
        });
    });

    it('shows only project templates and their categories when Show MEMO templates is off', async () => {
        const repoTemplates = [
            { path: 'dhf/templates/sysas.md', title: 'System Architecture Specification', category: 'Architecture & Design', standard: 'IEC 62304' },
            { path: 'dhf/templates/clinical.md', title: 'Clinical Evaluation Plan', category: 'Clinical Operations' },
        ];

        vi.spyOn(wsClient, 'sendDhfTemplatesList').mockImplementation((requestId: string) => {
            queueMicrotask(() => {
                useModelStore.getState().resolveLlmRequest(requestId, repoTemplates);
            });
        });
        vi.spyOn(wsClient, 'sendDhfTemplateRead').mockImplementation((requestId: string) => {
            queueMicrotask(() => {
                useModelStore.getState().resolveLlmRequest(requestId, '# System Architecture Specification\n');
            });
        });

        useModelStore.setState({ connected: true, memoTemplates: false, projectMemoTemplates: false });

        const onCreate = vi.fn();
        await act(async () => {
            root.render(
                <NewDocumentWizard
                    existingDocs={[]}
                    numberingPrefix="DOC"
                    onCreate={onCreate}
                    onClose={vi.fn()}
                />,
            );
        });
        // Flush microtask for mocked template listing.
        await act(async () => {});

        const text = container.textContent ?? '';
        expect(text).toContain('Clinical Operations');
        expect(text).toContain('Clinical Evaluation Plan');
        expect(text).toContain('Architecture & Design');
        expect(text).toContain('System Architecture Specification');
        // Empty built-in MEMO categories and MEMO templates must not appear.
        expect(text).not.toContain('Project Management & Planning');
        expect(text).not.toContain('Software Architecture Description');

        act(() => { treeItemByText('System Architecture Specification').click(); });
        act(() => { buttonByText('Next').click(); });

        expect(container.textContent).toContain('DOC-SAS-001');
        await act(async () => {
            buttonByText('Create').click();
        });

        expect(onCreate).toHaveBeenCalledTimes(1);
        expect(onCreate.mock.calls[0][0]).toEqual([
            expect.objectContaining({
                title: 'System Architecture Specification',
                prefix: 'SAS',
                templateId: 'repo:dhf/templates/sysas.md',
                groupLabel: 'Architecture & Design',
                content: '# System Architecture Specification\n',
            }),
        ]);
    });
});
