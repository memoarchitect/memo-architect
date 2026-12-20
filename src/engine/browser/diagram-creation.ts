import {
    CONTEXT_VIEW, DiagramKind, DIAGRAM_NOTATIONS, contextRelationTypes, diagramContractError, diagramRelationshipError,
    type DiagramDTO, type MemoModelDTO,
} from '@memoarchitect/tools/browser';

type Draft = Omit<DiagramDTO, 'id' | 'auto'> & { id?: string };

/** Resolve both editor and server drafts against the project's declared view types. */
export function prepareDiagramCreation(model: MemoModelDTO, draft: Draft):
    { success: true; diagram: Draft } | { success: false; reason: string } {
    const choices = model.registries?.diagramNotations ?? DIAGRAM_NOTATIONS;
    const notation = choices.find(entry => draft.viewDefinition
        ? entry.definition === draft.viewDefinition : entry.diagramType === draft.diagramType);
    if (!notation) return { success: false, reason: 'Choose a registered view definition.' };
    if (draft.diagramKind && draft.diagramKind !== notation.diagramKind)
        return { success: false, reason: 'The diagram kind must match the view definition.' };
    const diagram = { ...draft, viewDefinition: notation.definition, diagramKind: notation.diagramKind,
        viewKind: draft.viewKind ?? notation.viewKind };
    const types = contextRelationTypes(model.registries?.relationships);
    if (notation.diagramKind === DiagramKind.Context) {
        const root = draft.properties?.subjectElement ?? draft.elementIds?.[0];
        let subject = root;
        if (root && model.elements[root]?.isDefinition) {
            const usages = Object.entries(model.workspaceMembership?.definitionOf ?? {})
                .filter(([id, def]) => def === root && model.elements[id]?.construct === 'part');
            if (usages.length !== 1) return { success: false, reason: 'Choose one part usage for the system of interest.' };
            subject = usages[0][0];
        }
        if (!subject) return { success: false, reason: 'Choose a system of interest.' };
        const ids = new Set([subject, ...(draft.elementIds ?? []).filter(id => id !== root)]);
        if (ids.size === 1 && !draft.properties?.subjectElement) {
            for (const edge of model.relationships) {
                if (edge.targetId === subject && types.has(edge.type.split('::').pop()!.toLowerCase())) ids.add(edge.sourceId);
            }
        }
        diagram.elementIds = [...ids];
        diagram.properties = { ...draft.properties, subjectElement: subject, autoPopulate: 'false' };
        diagram.relationshipTypes ??= [CONTEXT_VIEW.relation];
        if (draft.viewpointId.startsWith('__')) diagram.viewpointId = `memo_viewpoints_context_context_viewpoint::${CONTEXT_VIEW.viewpoint}`;
    }
    const reason = diagramContractError(diagram, id => model.elements[id], model.relationships, types, notation)
        ?? diagramRelationshipError(notation, diagram.relationshipTypes ?? [], model.registries?.relationships);
    return reason ? { success: false, reason } : { success: true, diagram };
}
