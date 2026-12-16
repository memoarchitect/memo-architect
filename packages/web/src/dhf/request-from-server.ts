// A Documents request the server answers by id, as a promise.

import { useModelStore } from '../store/model-store';

export function requestFromServer<T>(send: (requestId: string) => void, timeoutMs = 10000): Promise<T> {
    const { registerLlmRequest } = useModelStore.getState();
    const requestId = `dhf-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    return new Promise<T>((resolve, reject) => {
        registerLlmRequest(requestId, resolve, reject);
        send(requestId);
        setTimeout(() => reject(new Error('Request timed out.')), timeoutMs);
    });
}
