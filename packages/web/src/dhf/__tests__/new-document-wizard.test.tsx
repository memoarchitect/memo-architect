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
        model: {
            elements: { unit: { id: 'unit', kind: 'System', name: 'Unit' } }, relationships: [],
        } as unknown as import('@engine/browser').MemoModelDTO,
        dhfSettings: { ...useModelStore.getState().dhfSettings, systemId: 'unit', versionId: 'working' },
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
        const folderNodes = [...container.querySelectorAll('[role="treeitem"][aria-expanded]')];
        expect(folderNodes.length).toBeGreaterThan(0);
        // All category folders start collapsed by default when no initialGroupId is given.
        expect(folderNodes.every(el => el.getAttribute('aria-expanded') === 'false')).toBe(true);
        const folderLabels = folderNodes.map(el => el.getAttribute('aria-label') ?? el.textContent ?? '');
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
            systemId: 'unit', versionId: 'working', dhf: true,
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
        expect(text).toContain('Architecture & Design');
        // Categories start collapsed by default, so template leaves stay hidden until expanded.
        expect(text).not.toContain('Clinical Evaluation Plan');
        expect(text).not.toContain('System Architecture Specification');
        // Empty built-in MEMO categories and MEMO templates must not appear.
        expect(text).not.toContain('Project Management & Planning');
        expect(text).not.toContain('Software Architecture Description');

        act(() => { treeItemByText('Architecture & Design').click(); });
        expect(container.textContent).toContain('System Architecture Specification');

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

    it('forks a MEMO template via Copy to project with resolved includes and saves it to dhf/templates/', async () => {
        const repoList: Array<{ path: string; title: string; category?: string; standard?: string }> = [];
        vi.spyOn(wsClient, 'sendDhfTemplatesList').mockImplementation((requestId: string) => {
            queueMicrotask(() => {
                useModelStore.getState().resolveLlmRequest(requestId, [...repoList]);
            });
        });
        const saveSpy = vi.spyOn(wsClient, 'sendDhfTemplateSave').mockImplementation(
            (requestId: string, title: string, _content: string, category?: string, standard?: string) => {
                const path = 'dhf/templates/software-architecture-description.md';
                repoList.push({ path, title, category, standard });
                queueMicrotask(() => {
                    useModelStore.getState().resolveLlmRequest(requestId, { path });
                });
            },
        );

        useModelStore.setState({ connected: true, memoTemplates: true, projectMemoTemplates: true });

        await act(async () => {
            root.render(
                <NewDocumentWizard
                    initialGroupId="architecture-design"
                    existingDocs={[]}
                    numberingPrefix="DOC"
                    onCreate={vi.fn()}
                    onClose={vi.fn()}
                />,
            );
        });
        await act(async () => {});

        const copyBtn = container.querySelector('button[aria-label="Copy Software Architecture Description as project template"]') as HTMLButtonElement;
        expect(copyBtn).toBeTruthy();
        act(() => { copyBtn.click(); });

        const titleInput = container.querySelector('input[aria-label="Template title"]') as HTMLInputElement;
        const categoryInput = container.querySelector('input[aria-label="Template category"]') as HTMLInputElement;
        const standardInput = container.querySelector('input[aria-label="Template standard"]') as HTMLInputElement;
        const bodyArea = container.querySelector('textarea[aria-label="Template Markdown"]') as HTMLTextAreaElement;

        expect(titleInput.value).toBe('Software Architecture Description');
        expect(categoryInput.value).toBe('Architecture & Design');
        expect(standardInput.value).toContain('IEC 62304');
        expect(container.textContent).toContain('File: dhf/templates/software-architecture-description.md');
        // Frontmatter was stripped and {{include:...}} snippets were expanded inline.
        expect(bodyArea.value.startsWith('---')).toBe(false);
        expect(bodyArea.value).not.toContain('{{include:');
        expect(bodyArea.value.length).toBeGreaterThan(50);

        await act(async () => {
            buttonByText('Save Template').click();
        });
        await act(async () => {});

        expect(saveSpy).toHaveBeenCalledTimes(1);
        expect(saveSpy.mock.calls[0][1]).toBe('Software Architecture Description');
        expect(saveSpy.mock.calls[0][3]).toBe('Architecture & Design');
        expect(saveSpy.mock.calls[0][4]).toContain('IEC 62304');
        expect(container.textContent).toContain('Saved dhf/templates/software-architecture-description.md');
        expect(treeItemByText('Software Architecture Description').getAttribute('aria-selected')).toBe('true');
    });

    it('supports Also save as project template toggle on Confirm when creating from a MEMO template', async () => {
        vi.spyOn(wsClient, 'sendDhfTemplatesList').mockImplementation((requestId: string) => {
            queueMicrotask(() => {
                useModelStore.getState().resolveLlmRequest(requestId, []);
            });
        });
        const saveSpy = vi.spyOn(wsClient, 'sendDhfTemplateSave').mockImplementation((requestId: string) => {
            queueMicrotask(() => {
                useModelStore.getState().resolveLlmRequest(requestId, { path: 'dhf/templates/software-architecture-description.md' });
            });
        });

        useModelStore.setState({ connected: true, memoTemplates: true, projectMemoTemplates: true });

        const onCreate = vi.fn();
        await act(async () => {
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
        await act(async () => {});

        act(() => { treeItemByText('Software Architecture Description').click(); });
        act(() => { buttonByText('Next').click(); });

        const alsoSaveSwitch = container.querySelector('button[role="switch"][aria-label="Also save as project template"]') as HTMLButtonElement;
        expect(alsoSaveSwitch).toBeTruthy();
        expect(alsoSaveSwitch.getAttribute('aria-checked')).toBe('false');
        act(() => { alsoSaveSwitch.click(); });
        expect(alsoSaveSwitch.getAttribute('aria-checked')).toBe('true');
        expect(container.textContent).toContain('dhf/templates/software-architecture-description.md');

        await act(async () => {
            buttonByText('Create').click();
        });

        expect(saveSpy).toHaveBeenCalledTimes(1);
        expect(onCreate).toHaveBeenCalledTimes(1);
        expect(onCreate.mock.calls[0][0][0]).toMatchObject({
            title: 'Software Architecture Description',
            templateId: 'repo:dhf/templates/software-architecture-description.md',
            groupLabel: 'Architecture & Design',
        });
    });

    it('prefills New project template from the Start from MEMO template dropdown', async () => {
        vi.spyOn(wsClient, 'sendDhfTemplatesList').mockImplementation((requestId: string) => {
            queueMicrotask(() => {
                useModelStore.getState().resolveLlmRequest(requestId, []);
            });
        });
        useModelStore.setState({ connected: true, memoTemplates: true, projectMemoTemplates: true });

        await act(async () => {
            root.render(
                <NewDocumentWizard
                    existingDocs={[]}
                    numberingPrefix="DOC"
                    onCreate={vi.fn()}
                    onClose={vi.fn()}
                />,
            );
        });
        await act(async () => {});

        act(() => { buttonByText('New project template').click(); });

        const startFrom = container.querySelector('select[aria-label="Start from"]') as HTMLSelectElement;
        expect(startFrom).toBeTruthy();
        expect(startFrom.value).toBe('blank');

        await act(async () => {
            startFrom.value = 'memo:iec-62304/sad';
            startFrom.dispatchEvent(new Event('change', { bubbles: true }));
        });

        const titleInput = container.querySelector('input[aria-label="Template title"]') as HTMLInputElement;
        const bodyArea = container.querySelector('textarea[aria-label="Template Markdown"]') as HTMLTextAreaElement;
        expect(titleInput.value).toBe('Software Architecture Description');
        expect(bodyArea.value.length).toBeGreaterThan(50);
    });
});
