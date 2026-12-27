// A refused save: taken back, not sent again with the next one, and kept with what was typed and why.

import { beforeEach, expect, it, vi } from 'vitest';
import type { MemoElement, MemoModelDTO } from '@engine/browser';

const sendElementUpdate = vi.fn();
vi.mock('../ws-client', () => ({ sendElementUpdate: (...args: unknown[]) => sendElementUpdate(...args) }));
import { useModelStore } from '../model-store';

const id = 'p::pump';
const element = { id, name: 'Pump', kind: 'Subsystem', layer: 'logical', file: 'model/p.sysml', attributes: { partNumber: 'P-1' } } as unknown as MemoElement;
const model = { elements: { [id]: element }, relationships: [], sourceHashes: { 'model/p.sysml': 'one' } } as unknown as MemoModelDTO;
const store = () => useModelStore.getState();
const held = () => store().model!.elements[id];
const save = (attribute: string, value: string) => { store().updateElementAttribute(id, attribute, value); return store().applyEdit(id); };
/** A write whose answer the test gives. */
const answers: ((result: { success: boolean; error?: string }) => void)[] = [];

beforeEach(() => {
    answers.length = 0;
    sendElementUpdate.mockReset().mockImplementation(() => new Promise(done => answers.push(done)));
    useModelStore.setState({ model, pendingEdits: new Map(), refusedEdits: {}, elementSave: null });
});

it('does not send a refused edit with the next save, and keeps what was typed', async () => {
    const first = save('mass', 'heavy');
    answers[0]({ success: false, error: 'Not a mass.' });
    expect(await first).toBe(false);
    expect(held().attributes).toEqual({ partNumber: 'P-1' });
    const second = save('partNumber', 'P-2');
    expect(sendElementUpdate.mock.calls[1][0].attributes).toEqual({ partNumber: 'P-2' });
    answers[1]({ success: true });
    expect(await second).toBe(true);
    expect(store().refusedEdits[id]).toMatchObject({ edit: { attributes: { mass: 'heavy' } }, reason: 'Not a mass.' });
});

it('keeps an edit made while the refused one was on its way', async () => {
    const first = save('mass', 'heavy');
    const second = save('partNumber', 'P-2');
    // The second edit is told apart from the first by what it was made from.
    const [sent, from] = sendElementUpdate.mock.calls[1];
    expect(Object.keys(sent.attributes).filter(key => sent.attributes[key] !== from.attributes[key])).toEqual(['partNumber']);
    answers[0]({ success: false, error: 'Not a mass.' });
    await first;
    expect(held().attributes).toEqual({ partNumber: 'P-2' });
    answers[1]({ success: true });
    await second;
    expect(held().attributes).toEqual({ partNumber: 'P-2' });
    expect(store().refusedEdits[id].edit).toEqual({ attributes: { mass: 'heavy' } });
});

it('goes back to the value in the file when the same field is refused twice', async () => {
    const [first, second] = [save('partNumber', 'bad'), save('partNumber', 'worse')];
    answers[0]({ success: false, error: 'No.' });
    await first;
    expect(held().attributes.partNumber).toBe('worse');
    answers[1]({ success: false, error: 'No.' });
    await second;
    expect(held().attributes.partNumber).toBe('P-1');
});

it('leaves a model published since as it is', async () => {
    const first = save('partNumber', 'P-9');
    const published = { ...model, sourceHashes: { 'model/p.sysml': 'two' }, elements: { [id]: { ...element, attributes: { partNumber: 'P-9' } } } } as MemoModelDTO;
    useModelStore.setState({ model: published });
    answers[0]({ success: false, error: 'It changed on disk.' });
    await first;
    expect(held().attributes.partNumber).toBe('P-9');
});

it('forgets a refused value once its field is saved, sends it when tried again, and drops it when dismissed', async () => {
    const refuse = async () => { const saving = save('mass', 'heavy'); answers.at(-1)!({ success: false, error: 'Not a mass.' }); await saving; };
    await refuse();
    const again = save('mass', '2 [kg]');
    answers.at(-1)!({ success: true });
    await again;
    expect(store().refusedEdits).toEqual({});
    useModelStore.setState({ model });
    await refuse();
    const retried = store().retryRefusedEdit(id);
    expect(sendElementUpdate.mock.calls.at(-1)![0].attributes.mass).toBe('heavy');
    answers.at(-1)!({ success: false, error: 'Not a mass.' });
    await retried;
    expect(store().refusedEdits[id].reason).toBe('Not a mass.');
    store().dismissRefusedEdit(id);
    expect(store()).toMatchObject({ refusedEdits: {}, elementSave: null });
});
