// ─── Renaming a part or a port ───────────────────────────────────────────────
//
// One field: the label a reader types is the element's name, and its declared
// name follows from it through the one naming function. Where the declared name
// changes, the write is a rename: the compiler rewrites every reference to it,
// and the answer is the element's new id once the rebuilt model holds it.
// ─────────────────────────────────────────────────────────────────────────────

import { useModelStore } from '../../store/model-store';
import { awaitModelAfter, awaitSavedElement } from '../../store/await-element';
import { sendElementUpdate } from '../../store/ws-client';
import { elementWithPatch, type ElementPatch } from '../../lib/write-preview';
import { declaredNameFor } from './table-authoring';

/** The declared name a label gives an element, among its siblings; undefined when the label has nothing to name from. */
export function renamedId(elements: Record<string, unknown>, id: string, label: string): string | undefined {
    const cut = id.lastIndexOf('::');
    const prefix = cut >= 0 ? id.slice(0, cut + 2) : '';
    const shortName = declaredNameFor(label, name => `${prefix}${name}` !== id && Boolean(elements[`${prefix}${name}`]));
    return shortName ? `${prefix}${shortName}` : undefined;
}

export async function renameElement(elementId: string, label: string): Promise<{ id: string; warning?: string } | { error: string }> {
    const before = useModelStore.getState().model;
    const element = before?.elements[elementId];
    if (!before || !element) return { error: 'The element is no longer in the model.' };
    const id = renamedId(before.elements, elementId, label);
    if (!id) return { error: `"${label}" has no letters or digits to name it from.` };
    const shortName = id.slice(id.lastIndexOf('::') + 2);
    try {
        // The label goes in the edit's attributes too: the element's own may still hold the old one.
        const result = await sendElementUpdate({ ...element, id, shortName, name: label, attributes: { ...element.attributes, label },
            ...(id !== elementId ? { renamedFrom: elementId } : {}) }, element);
        if (!result.success) return { error: result.error ?? 'The name could not be written.' };
        const warning = (result as { warning?: { message?: string } }).warning?.message;
        if (id === elementId) { await awaitModelAfter(before); return { id, warning }; }
        return { id: await awaitSavedElement(id, undefined), warning };
    } catch (error) {
        return { error: error instanceof Error ? error.message : String(error) };
    }
}

/** Write one change of an element and wait for the model that has it. An attribute set to '' is removed. */
async function patchElement(elementId: string, patch: ElementPatch, refused: string): Promise<{ error?: string }> {
    const before = useModelStore.getState().model;
    const element = before?.elements[elementId];
    if (!before || !element) return { error: 'The element is no longer in the model.' };
    try {
        const result = await sendElementUpdate(elementWithPatch(element, patch), element);
        if (!result.success) return { error: result.error ?? refused };
        await awaitModelAfter(before);
        return {};
    } catch (error) {
        return { error: error instanceof Error ? error.message : String(error) };
    }
}

/** Change what a reader sees an element called, and keep its declared name, so nothing that refers to it is rewritten. */
export const relabelElement = (elementId: string, label: string) =>
    patchElement(elementId, { name: label, attributes: { label } }, 'The name could not be written.');

/** Change one attribute of an element, written as SysML writes it (`30 [min]`, `DemandLevelKind::high`). */
export const saveAttribute = (elementId: string, key: string, value: string) =>
    patchElement(elementId, { attributes: { [key]: value } }, 'The value could not be written.');
