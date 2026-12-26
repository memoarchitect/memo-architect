// ─── Declaring a part or port inside a part ──────────────────────────────────
//
// The one way Architect adds a member to a part: declared in the parent's body
// in the model's SysML, never at package level, with the kind the ontology lets
// the parent hold. The interconnection canvas's "Add part…" and "Add port…" and
// a read view's "+ <kind>" both go through here; the dialogs are the caller's.
// ─────────────────────────────────────────────────────────────────────────────

import type { KindDefinitionDTO, MemoElement } from '@engine/browser';
import { awaitSavedElement } from '../../store/await-element';
import { useModelStore } from '../../store/model-store';
import { childKinds, declaredNameFor } from './table-authoring';

/**
 * Declare a part or port named `label` in the body of `parentId`, of `kind` (else the likeliest), and give back its
 * id once the rebuilt model holds it. The id is the parent's with the declared name, so `parentId` must be the
 * declaration that will hold it: for a read view, where Place under writes. A port can be given a direction and be
 * typed by its kind's conjugate (`in port p : ~Sig;`). It becomes the app's selection unless `select` is false.
 */
export async function declareInPart(
    parentId: string, what: 'part' | 'port', label: string, kind?: KindDefinitionDTO,
    port: { direction?: 'in' | 'out' | 'inout'; conjugated?: boolean } = {},
    options?: { select?: boolean },
): Promise<{ id: string } | { error: string }> {
    const current = useModelStore.getState().model;
    const parent = current?.elements[parentId];
    if (!current || !parent) return { error: 'The part to add to is no longer in the model.' };
    const chosen = kind ?? childKinds(current, parent, what)[0];
    if (!chosen) return { error: `The ontology offers no ${what} kind that ${parent.name} can hold.` };
    const shortName = declaredNameFor(label, name => Boolean(current.elements[`${parentId}::${name}`]));
    if (!shortName) return { error: `"${label}" has no letters or digits to name the ${what} from.` };
    const id = useModelStore.getState().createModelElement({
        id: `${parentId}::${shortName}`, shortName, name: label, kind: chosen.name, construct: what, layer: chosen.layer,
        doc: '', attributes: {}, file: parent.file ?? '', package: parentId,
        ...(what === 'port' ? { owner: parentId, ...port } : {}),
    } as Omit<MemoElement, 'id'> & { id: string; package?: string }, options);
    try {
        return { id: await awaitSavedElement(id) };
    } catch (error) {
        return { error: error instanceof Error ? error.message : String(error) };
    }
}
