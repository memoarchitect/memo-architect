// ─── User color overrides for layers and element kinds ───────────────────────
//
// Stored in localStorage so a user can tune layer and element-kind colors in
// Settings > Colors with immediate effect across diagrams, trees, tables, and
// menu tiles, and reset individual entries or everything back to defaults.
// ─────────────────────────────────────────────────────────────────────────────

import { useSyncExternalStore } from 'react';

export interface ColorOverrides {
    layers: Record<string, string>;
    kinds: Record<string, string>;
}

const STORAGE_KEY = 'memo.colorOverrides.v1';
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

const normalizeLayer = (layer: string) => layer.trim().toLowerCase().replace(/[\s_]+/g, '-');

function loadInitial(): ColorOverrides {
    try {
        if (typeof localStorage === 'undefined') return { layers: {}, kinds: {} };
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return { layers: {}, kinds: {} };
        const parsed = JSON.parse(raw) as Partial<ColorOverrides>;
        const clean = (obj: unknown): Record<string, string> => {
            if (!obj || typeof obj !== 'object') return {};
            const out: Record<string, string> = {};
            for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
                if (typeof v === 'string' && HEX_RE.test(v)) out[k] = v.toUpperCase();
            }
            return out;
        };
        return { layers: clean(parsed.layers), kinds: clean(parsed.kinds) };
    } catch {
        return { layers: {}, kinds: {} };
    }
}

let state: ColorOverrides = loadInitial();
const listeners = new Set<() => void>();

function saveAndNotify(next: ColorOverrides) {
    state = next;
    try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch { /* ignore storage quota errors */ }
    for (const listener of listeners) listener();
}

export function subscribeColorOverrides(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

export function getColorOverrides(): ColorOverrides {
    return state;
}

export function useColorOverrides(): ColorOverrides {
    return useSyncExternalStore(subscribeColorOverrides, getColorOverrides, getColorOverrides);
}

export function getLayerColorOverride(layer: string | undefined): string | undefined {
    if (!layer) return undefined;
    return state.layers[normalizeLayer(layer)];
}

export function getKindColorOverride(kind: string | undefined): string | undefined {
    if (!kind) return undefined;
    return state.kinds[kind];
}

export function setLayerColorOverride(layer: string, color: string): void {
    if (!HEX_RE.test(color)) return;
    const key = normalizeLayer(layer);
    saveAndNotify({ ...state, layers: { ...state.layers, [key]: color.toUpperCase() } });
}

export function clearLayerColorOverride(layer: string): void {
    const key = normalizeLayer(layer);
    if (!(key in state.layers)) return;
    const layers = { ...state.layers };
    delete layers[key];
    saveAndNotify({ ...state, layers });
}

export function setKindColorOverride(kind: string, color: string): void {
    if (!HEX_RE.test(color)) return;
    saveAndNotify({ ...state, kinds: { ...state.kinds, [kind]: color.toUpperCase() } });
}

export function clearKindColorOverride(kind: string): void {
    if (!(kind in state.kinds)) return;
    const kinds = { ...state.kinds };
    delete kinds[kind];
    saveAndNotify({ ...state, kinds });
}

export function resetAllColorOverrides(): void {
    saveAndNotify({ layers: {}, kinds: {} });
}
