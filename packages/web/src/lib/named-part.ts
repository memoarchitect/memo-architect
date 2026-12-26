import { definitionNameFor, usageNameFor, type MemoModelDTO } from '@engine/browser';
import { awaitSavedElement } from '../store/await-element';
import { useModelStore } from '../store/model-store';
import { sendElementCreate } from '../store/ws-client';

/** The package a new part goes in: the preferred file's, else the first one that can be written. */
export function writableHome(model: MemoModelDTO, preferredFile?: string) {
    const homes = Object.values(model.elements).filter(element => element.package && element.file?.endsWith('.sysml')
        && element.provenance?.declaration.writable !== false && (!model.sourceHashes || model.sourceHashes[element.file]));
    return homes.find(element => element.file === preferredFile) ?? homes[0];
}

/** Declare a part, or its definition, of `kind` from its name alone and give back its id once the rebuilt model holds it. */
export async function createNamedPart(kind: string, name: string, preferredFile?: string, isDefinition = false): Promise<string> {
    const state = useModelStore.getState();
    const { model } = state;
    if (!model || !state.connected || state.pinned) throw new Error('Connect to a writable model first.');
    const home = writableHome(model, preferredFile);
    if (!home) throw new Error('The project has no file this can be saved in.');
    const nameFor = isDefinition ? definitionNameFor : usageNameFor;
    const shortName = nameFor(name, candidate => Boolean(model.elements[`${home.package}::${candidate}`]));
    if (!shortName) throw new Error(`“${name}” has no letters or digits to name it from.`);
    const id = `${home.package}::${shortName}`;
    const result = await sendElementCreate({ id, shortName, name, kind, construct: 'part', ...(isDefinition ? { isDefinition } : {}),
        package: home.package, file: home.file, attributes: {} });
    if (!result.success) throw new Error(result.error ?? 'It could not be saved.');
    return useModelStore.getState().model?.elements[id] ? id : awaitSavedElement(id);
}

/** Declare a system to work on: its definition, which the workspaces are made from, and one use of it to link to. */
export async function createSystem(name: string, preferredFile?: string): Promise<string> {
    const definition = await createNamedPart('System', name, preferredFile, true);
    const declared = useModelStore.getState().model?.elements[definition];
    await createNamedPart(declared?.shortName ?? definition.split('::').at(-1)!, name, declared?.file);
    return definition;
}
