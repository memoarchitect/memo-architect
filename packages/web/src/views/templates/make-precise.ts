// ─── Making a connection precise ─────────────────────────────────────────────
//
// A rough connection between two parts becomes an interface between two ports
// (L-A5): an `out` port on the source part, an `in` port on the target (a
// conjugated port where the interface's end is conjugated, with no keyword), the
// interface written in the part that holds both, and, where the reader picks a
// part inside either side, a port on that part and a `bind` in the side's body
// (connections go through the parent). Each write waits for the rebuilt model,
// since the next one names what the last declared. There is no transaction: a
// failure stops, and the answer says what was written and what was not. The
// rough connection stays; it says what is exchanged, the interface through what.
// ─────────────────────────────────────────────────────────────────────────────

import { useModelStore } from '../../store/model-store';
import { awaitModelAfter } from '../../store/await-element';
import type { InterfaceOption, PortChoice } from '../../lib/layer-read-view';
import { declareInPart } from './declare-in-part';
import { declaredNameFor } from './table-authoring';

export interface MakePreciseRequest {
    sourceId: string;
    targetId: string;
    option: InterfaceOption;
    /** The interface as the reader names it; the declared name and the ports' names come from it. */
    label: string;
    /** A part inside the source or target the interface reaches through a `bind`. */
    innerSourceId?: string;
    innerTargetId?: string;
}

export interface MakePreciseOutcome {
    /** What was written, in order, as a reader would say it. */
    written: string[];
    error?: string;
}

/** Write the ports, the interface and the binds that make one connection precise. */
export async function makePrecise(request: MakePreciseRequest): Promise<MakePreciseOutcome> {
    const store = useModelStore.getState;
    const model = store().model;
    const written: string[] = [];
    if (!model) return { written, error: 'No model is loaded.' };
    const nameOf = (id: string) => store().model?.elements[id]?.name ?? id;
    const name = declaredNameFor(request.label, candidate => model.relationships.some(rel => (rel.shortName ?? rel.id) === candidate));
    if (!name) return { written, error: `"${request.label}" has no letters or digits to name the interface from.` };
    const binding = model.registries?.relationships.find(definition => definition.nativeKeyword === 'bind');
    if ((request.innerSourceId || request.innerTargetId) && !binding) {
        return { written, error: 'The relationship registry has no binding, so nothing inside a part can be reached.' };
    }

    // A conjugated port says which side it is by the `~` alone, as the examples write it: MEMO reads `~` as turning a
    // stated direction round (AR-EXCH-002), so `in port p : ~Sig` would read as sending.
    const port = async (partId: string, direction: 'in' | 'out', choice: PortChoice): Promise<string> => {
        const outcome = await declareInPart(partId, 'port', `${request.label} ${direction}`, choice.kind,
            choice.conjugated ? { conjugated: true } : { direction });
        if ('error' in outcome) throw new Error(outcome.error);
        written.push(`${choice.conjugated ? 'conjugated' : direction} port on ${nameOf(partId)}`);
        return outcome.id;
    };
    // The next write is checked against the file this one made, so it waits for the rebuilt model.
    const relate = async (type: string, sourceId: string, targetId: string, what: string, declared?: string) => {
        const before = store().model;
        const outcome = await store().createRelationship({ type, sourceId, targetId, direction: 'outgoing', ...(declared ? { name: declared } : {}) });
        if (!outcome.success) throw new Error(outcome.error ?? `The ${what} could not be written.`);
        written.push(what);
        await awaitModelAfter(before);
    };

    try {
        const sourcePort = await port(request.sourceId, 'out', request.option.sourcePort);
        const targetPort = await port(request.targetId, 'in', request.option.targetPort);
        const innerSource = request.innerSourceId ? await port(request.innerSourceId, 'out', request.option.sourcePort) : undefined;
        const innerTarget = request.innerTargetId ? await port(request.innerTargetId, 'in', request.option.targetPort) : undefined;
        await relate(request.option.definition.name, sourcePort, targetPort, `${request.option.definition.label.toLowerCase()} ${name}`, name);
        if (innerSource) await relate(binding!.name, sourcePort, innerSource, `bind in ${nameOf(request.sourceId)}`);
        if (innerTarget) await relate(binding!.name, targetPort, innerTarget, `bind in ${nameOf(request.targetId)}`);
        return { written };
    } catch (error) {
        return { written, error: error instanceof Error ? error.message : String(error) };
    }
}
