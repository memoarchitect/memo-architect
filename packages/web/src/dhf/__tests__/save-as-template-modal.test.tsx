// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { SaveAsTemplateModal } from '../SaveAsTemplateModal';
import { useModelStore, type DhfDoc } from '../../store/model-store';
import * as wsClient from '../../store/ws-client';

let root: Root;
let container: HTMLElement;

beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
});

afterEach(() => {
    vi.restoreAllMocks();
    act(() => root.unmount());
    container.remove();
});

const SAMPLE_DOC: DhfDoc = {
    id: 'DOC-SAD-001',
    title: 'Software Architecture Description',
    group: 'Architecture & Design',
    templateId: 'iec-62304/sad',
    content: '---\nid: DOC-SAD-001\nstandard: IEC 62304:2006+AMD1:2015\n---\n\n# Software Architecture\n\nBody\n',
    createdAt: 1700000000,
    authors: 'Jane | Lead',
    approvers: 'Bob | QA',
};

describe('SaveAsTemplateModal', () => {
    it('prefills metadata from the open document and saves a project template', async () => {
        const saveSpy = vi.spyOn(wsClient, 'sendDhfTemplateSave').mockImplementation((requestId: string) => {
            queueMicrotask(() => {
                useModelStore.getState().resolveLlmRequest(requestId, { path: 'dhf/templates/software-architecture-description.md' });
            });
        });

        const onSaved = vi.fn();
        act(() => {
            root.render(
                <SaveAsTemplateModal
                    doc={SAMPLE_DOC}
                    onSaved={onSaved}
                    onClose={vi.fn()}
                />,
            );
        });

        const titleInput = container.querySelector('input[aria-label="Template title"]') as HTMLInputElement;
        const categoryInput = container.querySelector('input[aria-label="Template category"]') as HTMLInputElement;
        const standardInput = container.querySelector('input[aria-label="Template standard"]') as HTMLInputElement;

        expect(titleInput.value).toBe('Software Architecture Description');
        expect(categoryInput.value).toBe('Architecture & Design');
        expect(standardInput.value).toBe('IEC 62304:2006+AMD1:2015');
        expect(container.textContent).toContain('File: dhf/templates/software-architecture-description.md');

        const form = container.querySelector('form')!;
        await act(async () => {
            form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        });

        expect(saveSpy).toHaveBeenCalledWith(
            expect.any(String),
            'Software Architecture Description',
            SAMPLE_DOC.content,
            'Architecture & Design',
            'IEC 62304:2006+AMD1:2015',
        );
        expect(onSaved).toHaveBeenCalledWith('dhf/templates/software-architecture-description.md');
    });
});
