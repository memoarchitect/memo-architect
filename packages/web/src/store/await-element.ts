import { useModelStore } from './model-store';

/** A write checks the whole project and then rebuilds it: minutes for a large model. A refusal is told at once, not by this limit. */
export const MODEL_ARRIVAL_TIMEOUT_MS = 300_000;

/**
 * Wait for a created element to come back in the rebuilt model.
 *
 * A create inserts an optimistic copy at once. Anything that links to the new element must wait for the server's
 * rebuild, where legality sees the new endpoint. A write recompiles the project before the model is published, so
 * the wait is long. The caller may hold a bare name, and an id is qualified (`pkg::owner::name`), so both are looked for.
 */
export async function awaitSavedElement(id: string, optimistic = useModelStore.getState().model?.elements[id]): Promise<string> {
    const deadline = Date.now() + MODEL_ARRIVAL_TIMEOUT_MS;
    while (Date.now() < deadline) {
        const failure = useModelStore.getState().failedCreates[id];
        if (failure) throw new Error(`The element was not saved: ${failure}`);
        const elements = useModelStore.getState().model?.elements ?? {};
        const qualified = Object.keys(elements).find(key => key.endsWith(`::${id}`));
        if (qualified) {
            replaceOptimistic(id, qualified);
            return qualified;
        }
        const current = elements[id];
        if (current && current !== optimistic) return id;
        await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error('The rebuilt model has not arrived yet, so the new element may still be on its way. Reload the page before adding it again.');
}

/**
 * The saved element replaces the optimistic copy. Left in place, the copy is listed twice and stays selected, and
 * an edit made to it goes to an element the server does not have: it is dropped, or written as invalid source.
 */
function replaceOptimistic(id: string, qualified: string): void {
    useModelStore.setState(state => {
        if (!state.model?.elements[id]) return {};
        const { [id]: _optimistic, ...elements } = state.model.elements;
        return {
            model: { ...state.model, elements },
            ...(state.selectedElementId === id ? { selectedElementId: qualified } : {}),
        };
    });
}

/** Wait for the server to publish a model after a write, so the next write is checked against the source it made. */
export async function awaitModelAfter(previous = useModelStore.getState().model): Promise<void> {
    const deadline = Date.now() + MODEL_ARRIVAL_TIMEOUT_MS;
    while (Date.now() < deadline) {
        if (useModelStore.getState().model !== previous) return;
        await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error('The write was made, but the rebuilt model did not arrive.');
}

/**
 * Wait for the rebuilt model after a write that also changed the model on screen at once, such as a removed link: the
 * model object is already another one, so the source revision says when the server's has arrived.
 */
export async function awaitRevisionAfter(revision: string | number | undefined): Promise<void> {
    const deadline = Date.now() + MODEL_ARRIVAL_TIMEOUT_MS;
    while (Date.now() < deadline) {
        if (useModelStore.getState().model?.revision !== revision) return;
        await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error('The write was made, but the rebuilt model did not arrive.');
}
