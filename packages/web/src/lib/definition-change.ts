// ─── Before a shared definition changes ──────────────────────────────────────
//
// An attribute value on a definition is what every usage of it inherits, so saving one is a change to all of them
// (C-1). Before that save, the person sees what uses the definition, read by memo-tools' `whereUsed`, the same
// reading the element page shows; a definition nothing uses, or an element that is no definition, saves as before.
// ─────────────────────────────────────────────────────────────────────────────

import { whereUsed, type MemoModelDTO } from '@memoarchitect/tools/browser';
import { confirmDialog } from '../components/AppDialogs';

const counted = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** "MotorDrive is used by 2 ports and 1 interface, in 2 files.", or undefined when nothing uses it. */
export function definitionUseSummary(model: MemoModelDTO, id: string): string | undefined {
    const definition = model.elements[id];
    if (!definition?.isDefinition) return undefined;
    const used = whereUsed(model, id);
    const parts: string[] = [];
    if (used.usages.length) parts.push(counted(used.usages.length, 'usage'));
    if (used.ports.length) parts.push(counted(used.ports.length, 'port'));
    if (used.interfaces.length) parts.push(counted(used.interfaces.length, 'interface'));
    if (used.flows.length) parts.push(counted(used.flows.length, 'flow'));
    if (used.behaviours.length) parts.push(counted(used.behaviours.length, 'behaviour'));
    if (parts.length === 0) return undefined;
    const relationshipsById = new Map(model.relationships.map(relationship => [relationship.id, relationship]));
    const files = new Set([
        ...[...used.usages, ...used.ports].map(user => model.elements[user.id]?.file),
        ...[...used.interfaces, ...used.flows].map(link => relationshipsById.get(link.id)?.file),
    ].filter((file): file is string => Boolean(file)));
    const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
    return `${definition.name} is used by ${list}${files.size ? `, in ${counted(files.size, 'file')}` : ''}.`;
}

/** Ask before an attribute of a used definition is saved; true when it may be saved. */
export async function confirmDefinitionChange(model: MemoModelDTO | null | undefined, id: string): Promise<boolean> {
    const summary = model ? definitionUseSummary(model, id) : undefined;
    if (!summary) return true;
    return confirmDialog({
        title: `Change ${model!.elements[id]?.name ?? 'this definition'} for everything that uses it?`,
        message: `${summary} Every one inherits the change.`,
        confirmLabel: 'Save the change',
    });
}
