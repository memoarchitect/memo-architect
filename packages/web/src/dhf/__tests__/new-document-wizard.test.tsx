// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { NewDocumentWizard } from '../NewDocumentWizard';
import { useModelStore } from '../../store/model-store';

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
    act(() => root.unmount());
    container.remove();
});

function buttonByText(text: string): HTMLButtonElement {
    const found = [...container.querySelectorAll('button')].find(btn => btn.textContent?.includes(text));
    if (!found) throw new Error(`Button "${text}" not found`);
    return found;
}

describe('NewDocumentWizard', () => {
    it('shows medical-device categories instead of top-level regulation headings', () => {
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

        const text = container.textContent ?? '';
        expect(text).toContain('Project Management & Planning');
        expect(text).toContain('Architecture & Design');
        expect(text).toContain('Risk & Safety');
        expect(text).toContain('Regulatory & Compliance');
        expect(text).not.toContain('21 CFR Part 820');
        expect(text).not.toContain('FDA Cybersecurity Guidance 2023');
    });

    it('hides built-in MEMO templates when toggled off and still allows creating a blank document', async () => {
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

        expect(container.textContent).toContain('MEMO templates');
        expect(container.textContent).toContain('Software Architecture Description');

        const toggle = [...container.querySelectorAll('label')]
            .find(label => label.textContent?.includes('MEMO templates'))
            ?.querySelector('input[type="checkbox"]') as HTMLInputElement;
        expect(toggle).toBeTruthy();

        act(() => { toggle.click(); });

        expect(useModelStore.getState().memoTemplates).toBe(false);
        expect(container.textContent).not.toContain('Software Architecture Description');
        expect(container.textContent).toContain('Built-in MEMO templates are hidden');

        const blankCheckbox = [...container.querySelectorAll('label')]
            .find(label => label.textContent?.includes('Blank document'))
            ?.querySelector('input[type="checkbox"]') as HTMLInputElement;
        act(() => { blankCheckbox.click(); });
        act(() => { buttonByText('Next').click(); });

        expect(container.textContent).toContain('DOC-UD-001');
        await act(async () => {
            buttonByText('Create (1)').click();
        });

        expect(onCreate).toHaveBeenCalledTimes(1);
        expect(onCreate.mock.calls[0][0][0]).toMatchObject({
            title: 'Untitled Document',
            templateId: 'blank',
            groupLabel: 'Architecture & Design',
        });
    });
});
