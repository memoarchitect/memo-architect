import { includedUseCases, operationalChildren, type MemoModelDTO } from '@engine/browser';
import { scenarioSteps } from './scenario-steps';

/** Only the selected use case's include closure and explicitly bound actor/subject context. */
export function useCaseMembers(model: MemoModelDTO, ids: string | readonly string[]): string[] {
    const cases = new Set<string>();
    const queue = typeof ids === 'string' ? [ids] : [...ids];
    while (queue.length) { const at = queue.pop()!; if (cases.has(at)) continue; cases.add(at); queue.push(...includedUseCases(model, at).map(child => child.id)); }
    const members = new Set(cases);
    for (const edge of model.relationships) {
        if (edge.type === 'hasSubject' && cases.has(edge.sourceId)) members.add(edge.targetId);
        if (edge.type === 'participatesIn') {
            if (cases.has(edge.targetId)) members.add(edge.sourceId);
            if (cases.has(edge.sourceId)) members.add(edge.targetId);
        }
    }
    return [...members].filter(id => !!model.elements[id]);
}
/** What a diagram of an action draws: what it owns, and for a scenario the shared steps it performs with the decisions between them. */
export function actionMembers(model: MemoModelDTO, id: string): string[] {
    const members = new Set([id]); const queue = [id];
    while (queue.length) for (const child of operationalChildren(model, queue.pop()!)) if (!members.has(child.id)) { members.add(child.id); queue.push(child.id); }
    const { shared, controls } = scenarioSteps(model, id);
    if (shared.length) for (const item of [...shared, ...controls]) members.add(item.id);
    return [...members];
}

/** The action a diagram draws the inside of. A scenario that performs shared steps holds only some of its own, so its members are drawn as listed. */
export const actionDiagramSubject = (model: MemoModelDTO, id: string): string | null => scenarioSteps(model, id).shared.length ? null : id;

/** Native owned function usages, including references whose canonical function is in this scope. */
export function functionMembers(model: MemoModelDTO, id: string, canonicalIds: ReadonlySet<string>): string[] {
    const members = new Set([id]); const queue = [id];
    const aliases = new Map(model.relationships.filter(edge => edge.type === 'subsets').map(edge => [edge.sourceId, edge.targetId]));
    const canonical = (id: string) => { const seen = new Set<string>(); while (aliases.has(id) && !seen.has(id)) { seen.add(id); id = aliases.get(id)!; } return id; };
    while (queue.length) for (const child of operationalChildren(model, queue.pop()!)) if (!child.isDefinition && canonicalIds.has(canonical(child.id)) && !members.has(child.id)) { members.add(child.id); queue.push(child.id); }
    return [...members];
}
