// ─── Making a connection precise ─────────────────────────────────────────────
//
// A rough connection between two parts becomes an interface between two ports
// (L-A5): an `out` port on the source part, an `in` port on the target (a
// conjugated port where the interface's end is conjugated, with no keyword), the
// interface written in the part that holds both, and, where the reader picks a
// part inside either side, a port on that part and a `bind` in the side's body
// (connections go through the parent). The ports can be typed by a project port
// def and the interface by a project interface def, either chosen or written
// here first, its ends narrowing the ontology interface's ends to the port def.
// Each write waits for the rebuilt model, since the next one names what the last
// declared. There is no transaction: a failure stops, and the answer says what
// was written and what was not; a retry takes up the unconnected ports it left. Once the interface is written, the rough
// connection it replaces is deleted.
// ─────────────────────────────────────────────────────────────────────────────

import { useModelStore } from '../../store/model-store';
import { awaitModelAfter } from '../../store/await-element';
import type { InterfaceOption, PortChoice } from '../../lib/layer-read-view';
import { declareInPart } from './declare-in-part';
import { declaredNameFor } from './table-authoring';
import { awaitSavedElement } from '../../store/await-element';
import { definitionNameFor, relationshipsOfType, type MemoElement, type MemoModelDTO } from '@engine/browser';

/** A project definition to type by: one the model has, by id, or a new one named here. */
export type DefinitionChoice = { id: string } | { newLabel: string };

export interface MakePreciseRequest {
    sourceId: string;
    targetId: string;
    option: InterfaceOption;
    /** The interface as the reader names it; the declared name and the ports' names come from it. */
    label: string;
    /** A part inside the source or target the interface reaches through a `bind`. */
    innerSourceId?: string;
    innerTargetId?: string;
    /** The port def both ports are typed by (the target's conjugated where the interface's end is); absent, the ontology's kind. */
    portDefinition?: DefinitionChoice;
    /** A new interface def, specializing the chosen interface, to type the interface by; absent, the chosen one. */
    interfaceDefinition?: DefinitionChoice;
    /** Where a new definition is declared: a package, and the file it is in. */
    definitionScope?: { package: string; file: string };
    /** The rough connection the interface replaces, deleted once it is written. */
    roughId?: string;
}

export interface MakePreciseOutcome {
    /** What was written, in order, as a reader would say it. */
    written: string[];
    error?: string;
}

/**
 * The port a refused Make precise left on `partId` for this connection: declared with the name this one would get,
 * of the same type and side, and connected to nothing. Undefined when there is none, so a new one is declared.
 */
export function reusablePort(model: MemoModelDTO, partId: string, label: string, direction: 'in' | 'out', choice: PortChoice): string | undefined {
    const shortName = declaredNameFor(label, () => false);
    const port = shortName ? model.elements[`${partId}::${shortName}`] : undefined;
    if (!port || port.construct !== 'port') return undefined;
    const typeName = (port.portSpec?.type ?? '').split('::').pop();
    if (typeName !== choice.kind.name.split('::').pop()) return undefined;
    if (Boolean(port.portSpec?.isConjugated) !== Boolean(choice.conjugated)) return undefined;
    if (!choice.conjugated && port.portSpec?.direction && port.portSpec.direction !== direction) return undefined;
    // Ownership is not a connection: a port is the target of its part's `composes`.
    const owning = new Set(relationshipsOfType(model, 'composes'));
    return model.relationships.some(rel => !owning.has(rel) && (rel.sourceId === port.id || rel.targetId === port.id)) ? undefined : port.id;
}

/** What Make precise writes on the way is not what the reader picked: the selection, and the address, stay on the part. */
const UNSELECTED = { select: false };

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
        // A refused attempt leaves its ports; the retry takes them up instead of declaring a second pair.
        const left = reusablePort(store().model!, partId, `${request.label} ${direction}`, direction, choice);
        if (left) {
            written.push(`reused the ${choice.conjugated ? 'conjugated' : direction} port on ${nameOf(partId)}`);
            return left;
        }
        const outcome = await declareInPart(partId, 'port', `${request.label} ${direction}`, choice.kind,
            choice.conjugated ? { conjugated: true } : { direction }, UNSELECTED);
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

    // A definition is named where it is declared: by its short name in its own package, else by its qualified name.
    const scope = request.definitionScope;
    const reference = (id: string) => scope && id.startsWith(`${scope.package}::`) && !id.slice(scope.package.length + 2).includes('::')
        ? id.slice(scope.package.length + 2) : id;
    const define = async (choice: DefinitionChoice, kind: string, construct: 'port' | 'interface', what: string,
        ends?: { name: string; type: string; conjugated?: boolean }[]): Promise<string> => {
        if ('id' in choice) return choice.id;
        if (!scope) throw new Error(`There is no package to declare the new ${what} in.`);
        const current = store().model!;
        const shortName = definitionNameFor(choice.newLabel, candidate => Boolean(current.elements[`${scope.package}::${candidate}`]));
        if (!shortName) throw new Error(`"${choice.newLabel}" has no letters or digits to name the ${what} from.`);
        const id = store().createModelElement({
            id: `${scope.package}::${shortName}`, shortName, name: choice.newLabel, kind, construct, isDefinition: true, layer: '',
            doc: '', attributes: {}, file: scope.file, package: scope.package, ...(ends ? { ends } : {}),
        } as Omit<MemoElement, 'id'> & { id: string; package?: string }, UNSELECTED);
        const saved = await awaitSavedElement(id);
        written.push(`${what} ${choice.newLabel}`);
        return saved;
    };

    try {
        const option = request.option;
        const portType = request.portDefinition ? reference(await define(request.portDefinition, option.sourcePort.kind.name, 'port', 'port def')) : undefined;
        const typed = (choice: PortChoice): PortChoice => portType ? { ...choice, kind: { ...choice.kind, name: portType } } : choice;
        // A project interface def is a relationship of the model like the ontology's, once built: the interface is
        // written with it as its type, as one chosen from the kinds would be.
        let interfaceType = option.definition.name;
        if (request.interfaceDefinition) {
            const id = await define(request.interfaceDefinition, option.definition.sysmlName, 'interface', 'interface def', portType ? [
                { name: option.definition.sourceEnd.name, type: portType, ...(option.sourcePort.conjugated ? { conjugated: true } : {}) },
                { name: option.definition.targetEnd.name, type: portType, ...(option.targetPort.conjugated ? { conjugated: true } : {}) },
            ] : undefined);
            const declared = id.slice(id.lastIndexOf('::') + 2);
            const registered = store().model?.registries?.relationships.find(definition => definition.sysmlName === declared);
            if (!registered) throw new Error(`${declared} was written, but the model does not list it as an interface.`);
            interfaceType = registered.name;
        }
        const sourcePort = await port(request.sourceId, 'out', typed(option.sourcePort));
        const targetPort = await port(request.targetId, 'in', typed(option.targetPort));
        const innerSource = request.innerSourceId ? await port(request.innerSourceId, 'out', typed(option.sourcePort)) : undefined;
        const innerTarget = request.innerTargetId ? await port(request.innerTargetId, 'in', typed(option.targetPort)) : undefined;
        await relate(interfaceType, sourcePort, targetPort, `${option.definition.label.toLowerCase()} ${name}`, name);
        if (innerSource) await relate(binding!.name, sourcePort, innerSource, `bind in ${nameOf(request.sourceId)}`);
        if (innerTarget) await relate(binding!.name, targetPort, innerTarget, `bind in ${nameOf(request.targetId)}`);
        if (request.roughId) {
            const removed = await store().deleteRelationship(request.roughId);
            if (!removed.success) throw new Error(`The rough connection could not be removed: ${removed.error ?? 'refused'}`);
            written.push('removed the rough connection');
        }
        return { written };
    } catch (error) {
        return { written, error: error instanceof Error ? error.message : String(error) };
    }
}
