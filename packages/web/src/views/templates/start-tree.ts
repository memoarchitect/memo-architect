// ─── Starting an Implementation tree ─────────────────────────────────────────
//
// A family's tree (hardware, software) is the parts that realize the system. An
// empty one is started with its root: a part declared beside the system's
// definition (the containment rules keep a physical or software part out of a
// System), and `allocation : RealizedBy allocate <system> to <root>;` beside it,
// from where the system is used, since an allocation joins usages. Both are one
// write. The root then takes parts the way any read-view box does.
// ─────────────────────────────────────────────────────────────────────────────

import { indexKinds, kindConformsTo, relationshipsOfType, type KindDefinitionDTO, type MemoModelDTO } from '@engine/browser';
import { allocationUsage } from '../../lib/function-growth';
import { useModelStore } from '../../store/model-store';
import { awaitSavedElement } from '../../store/await-element';
import { sendElementCreate } from '../../store/ws-client';

/** The definition a system's parts are declared in: its own, when the system is a usage of one. */
export function systemDefinition(model: MemoModelDTO, systemId: string): string {
    return model.workspaceMembership?.definitionOf?.[systemId] ?? systemId;
}

/** The ontology's one top of a system's tree in each family. */
export const SYSTEM_TOP: Record<string, string> = { PhysicalElement: 'HardwareSystem', SoftwareElement: 'SoftwareSystem' };
const SYSTEM_SUBSYSTEM: Record<string, string> = { PhysicalElement: 'HardwareSubsystem', SoftwareElement: 'SoftwareSubsystem' };

/**
 * The kinds a new top part of a family can be. A system can have one Hardware system / Software system as its top,
 * as well as Hardware subsystems / Software subsystems realizing it. A part of a system is realized by any kind.
 */
export function rootKinds(model: MemoModelDTO, systemId: string, family: string): KindDefinitionDTO[] {
    const registry = indexKinds(model.registries?.kinds ?? []);
    const isA = (id: string, kind: string) => kindConformsTo(model.elements[id]?.kind ?? '', kind, registry);
    const kinds = (model.registries?.kinds ?? []).filter(kind => !kind.isAbstract && /^part\b/.test(kind.construct) && kindConformsTo(kind.name, family, registry));
    const top = kinds.find(kind => kind.name === SYSTEM_TOP[family]);
    if (!top || !isA(systemId, 'System')) return kinds;
    const subsystem = kinds.find(kind => kind.name === SYSTEM_SUBSYSTEM[family]);
    const definition = systemDefinition(model, systemId);
    const hasTop = relationshipsOfType(model, 'realizedBy').some(link => (link.sourceId === definition || systemDefinition(model, link.sourceId) === definition) && isA(link.targetId, top.name));
    return [...(hasTop ? [] : [top]), ...(subsystem ? [subsystem] : [])];
}

export async function startTree(systemId: string, label: string, kind: KindDefinitionDTO): Promise<{ id: string } | { error: string }> {
    const model = useModelStore.getState().model;
    if (!model) return { error: 'No model is loaded.' };
    const definition = model.elements[systemDefinition(model, systemId)];
    if (!definition) return { error: 'The system is no longer in the model.' };
    const realizesId = allocationUsage(model, systemId);
    if (!realizesId) return { error: `${definition.name} is defined but not used anywhere, so nothing can realize it yet. Add it to a system of systems first.` };
    // A usage inside a definition is linked there; any other is linked beside the system's definition.
    let home = model.elements[realizesId];
    while (home && !home.isDefinition) home = model.elements[home.owner ?? ''];
    home ??= definition;
    try {
        const result = await sendElementCreate({ id: '', name: label, kind: kind.name, construct: 'part', file: home.file, realizationContext: { realizesId, homeId: home.id, kind: kind.name } });
        if (!result.success || !result.elementId) return { error: result.error ?? 'The part could not be saved.' };
        return { id: await awaitSavedElement(result.elementId) };
    } catch (error) {
        return { error: error instanceof Error ? error.message : String(error) };
    }
}
