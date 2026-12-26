// ─── Edits the server refused ────────────────────────────────────────────────
//
// A refused edit is taken back out of the page's model and is not sent with the next save. What was typed is kept
// here with the reason, until it is tried again, dismissed, or replaced by a saved value for the same field.
// ─────────────────────────────────────────────────────────────────────────────

import type { MemoElement, MemoModelDTO } from '@engine/browser';
import type { ElementPatch } from '../lib/write-preview';

export interface RefusedEdit {
    edit: ElementPatch;
    /** What each of the edit's fields held before it; undefined where nothing was stated. */
    before: Record<string, string | undefined>;
    reason: string;
}

const ATTRIBUTE = '@';
type Fields = Record<string, string | undefined>;

/** An edit's fields by one key each. An attribute set to `''` is one left unstated. */
function fieldsOf(edit: ElementPatch): Fields {
    return {
        ...(edit.name !== undefined ? { name: edit.name } : {}),
        ...(edit.doc !== undefined ? { doc: edit.doc } : {}),
        ...Object.fromEntries(Object.entries(edit.attributes ?? {}).map(([key, value]) => [`${ATTRIBUTE}${key}`, value === '' ? undefined : value])),
    };
}

const valueIn = (element: MemoElement, key: string): string | undefined =>
    key.startsWith(ATTRIBUTE) ? element.attributes?.[key.slice(1)] : element[key as 'name' | 'doc'];

function withValue(element: MemoElement, key: string, value: string | undefined): MemoElement {
    if (!key.startsWith(ATTRIBUTE)) return { ...element, [key]: value };
    const attributes = { ...element.attributes };
    if (value === undefined) delete attributes[key.slice(1)]; else attributes[key.slice(1)] = value;
    return { ...element, attributes };
}

/** What a refused edit replaced. A value that was itself refused is not one to go back to. */
export function valuesBefore(element: MemoElement, edit: ElementPatch, refused: RefusedEdit | undefined): Fields {
    const earlier = refused ? fieldsOf(refused.edit) : {};
    return Object.fromEntries(Object.keys(fieldsOf(edit)).map(key => {
        const value = valueIn(element, key);
        return [key, key in earlier && earlier[key] === value ? refused!.before[key] : value];
    }));
}

/** The model without a refused edit. A field edited again since keeps the later value. */
export function withoutEdit(model: MemoModelDTO, elementId: string, edit: ElementPatch, before: Fields): MemoModelDTO {
    let element = model.elements[elementId];
    if (!element) return model;
    for (const [key, value] of Object.entries(fieldsOf(edit))) if (valueIn(element, key) === value) element = withValue(element, key, before[key]);
    return { ...model, elements: { ...model.elements, [elementId]: element } };
}

/** Two refused edits of one element as one: the later value, and what the first of them replaced. */
export const mergeRefused = (first: RefusedEdit | undefined, next: RefusedEdit): RefusedEdit => !first ? next : {
    edit: { ...first.edit, ...next.edit, ...(first.edit.attributes || next.edit.attributes ? { attributes: { ...first.edit.attributes, ...next.edit.attributes } } : {}) },
    before: { ...next.before, ...first.before },
    reason: next.reason,
};

/** What is still refused once `saved` was written: a field with a saved value no longer is. */
export function stillRefused(refused: RefusedEdit, saved: ElementPatch): RefusedEdit | undefined {
    const written = fieldsOf(saved);
    const { name, doc, attributes } = refused.edit;
    const left = Object.entries(attributes ?? {}).filter(([key]) => !(`${ATTRIBUTE}${key}` in written));
    const edit: ElementPatch = {
        ...(name !== undefined && !('name' in written) ? { name } : {}),
        ...(doc !== undefined && !('doc' in written) ? { doc } : {}),
        ...(left.length ? { attributes: Object.fromEntries(left) } : {}),
    };
    return Object.keys(edit).length ? { ...refused, edit } : undefined;
}

/** The refused fields as the page lists them. */
export const refusedValues = ({ edit }: RefusedEdit): [string, string][] => [
    ...(edit.name !== undefined ? [['name', edit.name] as [string, string]] : []),
    ...(edit.doc !== undefined ? [['description', edit.doc] as [string, string]] : []),
    ...Object.entries(edit.attributes ?? {}),
];
