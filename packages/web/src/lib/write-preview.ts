// ─── What an edit would write, before it is written ─────────────────────────
//
// A preview is the same request as the edit, with `preview: true`: the server
// runs the same writer, the selected compiler judges the text, and nothing is
// written. The answer is the diff of each file and whether the compiler
// accepted it, which the page shows as "Your change" beside Save.
// ─────────────────────────────────────────────────────────────────────────────

import type { MemoElement, RelationshipCreateRequest, WritePreview } from '@memoarchitect/tools/browser';
import { requestRelationshipCreate, sendElementUpdate } from '../store/ws-client';

/** A change to an element as the page edits it: a new label, doc, or attribute values (`''` leaves one unstated). */
export interface ElementPatch {
    name?: string;
    doc?: string;
    attributes?: Record<string, string>;
}

/** The element with a patch applied. An attribute set to `''` is removed: it is not stated, rather than stated empty. */
export function elementWithPatch<T extends Pick<MemoElement, 'attributes'> & { name?: string; doc?: string }>(element: T, patch: ElementPatch): T {
    const attributes = { ...element.attributes, ...(patch.attributes ?? {}) };
    for (const [key, value] of Object.entries(patch.attributes ?? {})) if (value === '') delete attributes[key];
    return {
        ...element,
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.doc !== undefined ? { doc: patch.doc } : {}),
        attributes,
    };
}

export interface PreviewAnswer {
    success: boolean;
    error?: string;
    preview?: WritePreview;
}

/** What saving the patch would write, and the compiler's verdict on it. Writes nothing. */
export async function previewElementUpdate(element: MemoElement, patch: ElementPatch): Promise<PreviewAnswer> {
    try {
        const answer = await sendElementUpdate({ ...elementWithPatch(element, patch), preview: true });
        return { success: answer.success, error: answer.error, preview: answer.preview };
    } catch (error) {
        return { success: false, error: error instanceof Error ? error.message : String(error) };
    }
}

/** What adding the link would write, and the compiler's verdict on it. Writes nothing. */
export async function previewRelationshipCreate(request: Omit<RelationshipCreateRequest, 'requestId'>): Promise<PreviewAnswer> {
    try {
        const answer = await requestRelationshipCreate({ ...request, preview: true });
        return { success: answer.success, error: answer.error, preview: answer.preview };
    } catch (error) {
        return { success: false, error: error instanceof Error ? error.message : String(error) };
    }
}
