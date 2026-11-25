// ─── Starting an Implementation tree ─────────────────────────────────────────
//
// A family's tree (hardware, software) is the parts that realize the system. An
// empty one is started with its root: a part declared beside the system's
// definition, in its package (the containment rules keep a physical or software
// part out of a System), and the system's `RealizedBy` of it written inside the
// definition, as `allocate self to <root>` (decision 6). The root then takes
// parts the way any read-view box does.
// ─────────────────────────────────────────────────────────────────────────────

import { indexKinds, kindConformsTo, toModelType, type KindDefinitionDTO, type MemoElement, type MemoModelDTO } from '@memoarchitect/tools/browser';
import { useModelStore } from '../../store/model-store';
import { awaitModelAfter, awaitSavedElement } from '../../store/await-element';
import { declaredNameFor } from './table-authoring';

/** The definition a system's parts are declared in: its own, when the system is a usage of one. */
export function systemDefinition(model: MemoModelDTO, systemId: string): string {
    return model.workspaceMembership?.definitionOf?.[systemId] ?? systemId;
}

/** The kinds a family's root can be, in the ontology's order: the family's part kinds that can be declared. */
export function rootKinds(model: MemoModelDTO, family: string): KindDefinitionDTO[] {
    const registry = indexKinds(model.registries?.kinds ?? []);
    return (model.registries?.kinds ?? []).filter(kind => !kind.isAbstract && /^part\b/.test(kind.construct) && kindConformsTo(kind.name, family, registry));
}

export async function startTree(systemId: string, label: string, kind: KindDefinitionDTO): Promise<{ id: string } | { error: string }> {
    const store = useModelStore.getState;
    const model = store().model;
    if (!model) return { error: 'No model is loaded.' };
    const realizedBy = model.registries?.relationships.find(definition => toModelType(definition.name) === 'realizedBy');
    if (!realizedBy) return { error: 'The relationship registry has no RealizedBy.' };
    const definition = model.elements[systemDefinition(model, systemId)];
    if (!definition) return { error: 'The system is no longer in the model.' };
    const scope = definition.package ?? definition.id.slice(0, Math.max(0, definition.id.lastIndexOf('::')));
    const qualify = (name: string) => (scope ? `${scope}::${name}` : name);
    // A root of this name already there (written by a start whose link did not arrive) is linked, not declared twice.
    const base = declaredNameFor(label);
    const existing = base ? model.elements[qualify(base)] : undefined;
    let rootId: string;
    if (existing?.construct === 'part' && !existing.isDefinition && existing.kind === kind.name) rootId = existing.id;
    else {
        const shortName = declaredNameFor(label, name => Boolean(model.elements[qualify(name)]));
        if (!shortName) return { error: `"${label}" has no letters or digits to name the root from.` };
        const created = store().createModelElement({
            id: qualify(shortName), shortName, name: label, kind: kind.name, construct: 'part', layer: kind.layer,
            doc: '', attributes: {}, file: definition.file ?? '', ...(scope ? { package: scope } : {}),
        } as Omit<MemoElement, 'id'> & { id: string; package?: string });
        try {
            rootId = await awaitSavedElement(created);
        } catch (error) {
            return { error: error instanceof Error ? error.message : String(error) };
        }
    }
    const before = store().model;
    const link = await store().createRelationship({ type: realizedBy.name, sourceId: definition.id, targetId: rootId, direction: 'outgoing' });
    if (!link.success) return { error: `${label} is there, but what it realizes could not be written: ${link.error ?? 'refused'} Start the tree again with the same name to link it.` };
    try {
        await awaitModelAfter(before);
    } catch (error) {
        return { error: error instanceof Error ? error.message : String(error) };
    }
    return { id: rootId };
}
