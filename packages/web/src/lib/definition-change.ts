// ─── Before a shared definition changes ──────────────────────────────────────
//
// An attribute value on a definition is what every usage of it inherits, so saving one is a change to all of them
// (C-1). Before that save, the person sees each thing that uses the definition, read by memo-tools' `whereUsed`, the
// same reading the element page shows, each a link to its page. Only an attribute the definition's kind declares is
// inherited: its `@MemoIdentity` metadata (the label, a short description) and its doc are the definition's own, so
// changing them asks nothing. A definition nothing uses, or an element that is no definition, saves as before.
// ─────────────────────────────────────────────────────────────────────────────

import { kindAttributes, whereUsed, type MemoModelDTO } from '@memoarchitect/tools/browser';
import { confirmDialog, type DialogItem } from '../components/AppDialogs';
import { elementUrl } from '../router';

const counted = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** One thing that uses a definition: what it is called, what kind of use it is, and its page when it has one. */
export interface DefinitionUser extends DialogItem { id: string }

/**
 * Everything that uses a definition, one row each. A port is named with the part it is on. A port declared inside
 * another definition (an interface def's end) is that definition's: the definition is listed once, with its ends.
 */
export function definitionUsers(model: MemoModelDTO, id: string): DefinitionUser[] {
    const definition = model.elements[id];
    if (!definition?.isDefinition) return [];
    const used = whereUsed(model, id);
    const href = (userId: string) => model.elements[userId] ? elementUrl(model.elements[userId]) : undefined;
    const rows: DefinitionUser[] = [];
    for (const usage of used.usages) rows.push({ id: usage.id, label: usage.name, note: 'typed by it', href: href(usage.id) });
    const ends = new Map<string, string[]>();
    for (const port of used.ports) {
        if (model.elements[port.owner.id]?.isDefinition) { ends.set(port.owner.id, [...(ends.get(port.owner.id) ?? []), port.name]); continue; }
        rows.push({ id: port.id, label: `${port.owner.name} › ${port.name}`, note: 'port', href: href(port.id) });
    }
    for (const [ownerId, names] of ends) {
        rows.push({ id: ownerId, label: model.elements[ownerId]?.name ?? ownerId, note: `${names.length === 1 ? 'end' : 'ends'} ${names.join(', ')}`, href: href(ownerId) });
    }
    for (const link of used.interfaces) rows.push({ id: link.id, label: `${link.source.name} → ${link.target.name}`, note: 'interface', href: href(link.source.id) });
    for (const link of used.flows) rows.push({ id: link.id, label: `${link.source.name} → ${link.target.name}`, note: 'flow', href: href(link.source.id) });
    for (const behaviour of used.behaviours) rows.push({ id: behaviour.id, label: behaviour.name, note: 'behaviour', href: href(behaviour.id) });
    return rows;
}

/** "Motor drive is used by these 3, in 2 files.", or undefined when nothing uses it. */
export function definitionUseSummary(model: MemoModelDTO, id: string): string | undefined {
    const users = definitionUsers(model, id);
    if (users.length === 0) return undefined;
    const relationshipsById = new Map(model.relationships.map(relationship => [relationship.id, relationship]));
    const files = new Set(users.map(user => model.elements[user.id]?.file ?? relationshipsById.get(user.id)?.file)
        .filter((file): file is string => Boolean(file)));
    const these = users.length === 1 ? 'this one' : `these ${users.length}`;
    return `${model.elements[id].name} is used by ${these}${files.size ? `, in ${counted(files.size, 'file')}` : ''}.`;
}

/** Whether changing these keys changes what the definition's usages inherit: an attribute its kind declares. */
export function changesWhatUsagesInherit(model: MemoModelDTO, id: string, keys: readonly string[]): boolean {
    const element = model.elements[id];
    if (!element?.isDefinition) return false;
    const declared = new Set(kindAttributes(model.registries?.kinds ?? [], element.kind).map(item => item.attribute.name));
    return keys.some(key => declared.has(key));
}

/** Ask before an inherited attribute of a used definition is saved; true when it may be saved. */
export async function confirmDefinitionChange(model: MemoModelDTO | null | undefined, id: string, keys: readonly string[]): Promise<boolean> {
    if (!model || !changesWhatUsagesInherit(model, id, keys)) return true;
    const summary = definitionUseSummary(model, id);
    if (!summary) return true;
    return confirmDialog({
        title: `Change ${model.elements[id]?.name ?? 'this definition'} for everything that uses it?`,
        message: `${summary} Each one inherits the change.`,
        items: definitionUsers(model, id),
        confirmLabel: 'Save the change',
    });
}
