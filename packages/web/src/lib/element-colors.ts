// ─── The colour of an element, a kind and a layer ────────────────────────────
//
// One place answers "what colour is this?", and it answers from the model. A
// kind's colour is the one the ontology's `KindRendering` gives it, resolved
// through its supertypes in memo-tools (`registries.kinds[].color`), so every
// view, page and application that reads the model draws a kind the same way. A
// layer's colour is the ontology's `LayerRendering`. Words in a colour are drawn
// in its ink (`inkColor`), deep enough to read. No view keeps a table of its own. A view's authored legend still decides colour on that view; that is
// the view's statement, not a palette.
// ─────────────────────────────────────────────────────────────────────────────

import type { MemoElement, MemoModelDTO } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { getKindColorOverride, getLayerColorOverride } from './color-overrides';

export { inkColor } from './ink-color';

/** What anything with no colour of its own is drawn in. */
export const NEUTRAL_COLOR = '#9CA3AF';

type ColorSource = (Pick<MemoModelDTO, 'registries' | 'architectureLayers'> & Partial<Pick<MemoModelDTO, 'elements' | 'workspaceMembership'>>) | null | undefined;

/** The model a colour is read from: the one given (a layout computes from its own), else the one the app shows. */
const sourceOf = (model: ColorSource): ColorSource => model ?? useModelStore.getState().model;

const kindColors = new WeakMap<object, Map<string, string>>();
const layerColors = new WeakMap<object, Map<string, string>>();

function kindIndex(model: ColorSource): Map<string, string> | undefined {
    const kinds = model?.registries?.kinds;
    if (!kinds) return undefined;
    let index = kindColors.get(kinds);
    if (!index) {
        index = new Map(kinds.filter(kind => kind.color).map(kind => [kind.name, kind.color!] as const));
        kindColors.set(kinds, index);
    }
    return index;
}

/** The colour of a kind, by its declared name (honouring user overrides in Settings > Colors). */
export function kindColor(kind: string | undefined, model?: ColorSource): string {
    if (kind) {
        const override = getKindColorOverride(kind);
        if (override) return override;
    }
    return (kind && kindIndex(sourceOf(model))?.get(kind)) || NEUTRAL_COLOR;
}

/** The colour of an element: user kind override, then its kind's, else its definition's kind (for usages), else its layer's. */
export function elementColor(
    element: (Pick<MemoElement, 'kind'> & Partial<Pick<MemoElement, 'id' | 'layer'>>) | null | undefined,
    model?: ColorSource,
): string {
    if (!element) return NEUTRAL_COLOR;
    const kindOverride = getKindColorOverride(element.kind);
    if (kindOverride) return kindOverride;
    const source = sourceOf(model);
    const index = kindIndex(source);
    const direct = element.kind ? index?.get(element.kind) : undefined;
    if (direct) return direct;
    if (element.id && source?.elements) {
        const defId = source.workspaceMembership?.definitionOf?.[element.id];
        const defEl = defId ? source.elements[defId] : undefined;
        const defKindOverride = getKindColorOverride(defEl?.kind);
        if (defKindOverride) return defKindOverride;
        const fromDef = defEl?.kind ? index?.get(defEl.kind) : undefined;
        if (fromDef) return fromDef;
        if (defEl?.layer) {
            const fromDefLayer = layerColor(defEl.layer, source);
            if (fromDefLayer !== NEUTRAL_COLOR) return fromDefLayer;
        }
    }
    if (element.layer) {
        const fromLayer = layerColor(element.layer, source);
        if (fromLayer !== NEUTRAL_COLOR) return fromLayer;
    }
    return NEUTRAL_COLOR;
}

/** The colour of the element an id names. */
export function elementIdColor(id: string | undefined, model?: ColorSource & Pick<MemoModelDTO, 'elements'>): string {
    const source = (model ?? useModelStore.getState().model) as (ColorSource & Pick<MemoModelDTO, 'elements'>) | null | undefined;
    return elementColor(id ? source?.elements?.[id] : undefined, source);
}

type Ontologies = ReturnType<typeof useModelStore.getState>['availableOntologies'];
const palettes = new WeakMap<object, Map<string, string>>();

/** The colour the ontology's `LayerRendering` gives each layer, from the packages the server read. */
function layerPalette(ontologies: Ontologies): Map<string, string> {
    let index = palettes.get(ontologies);
    if (!index) {
        index = new Map();
        for (const { layerPalette: entries = [] } of ontologies) for (const { layerId, layerColor: color } of entries) {
            if (!index.has(normalize(layerId))) index.set(normalize(layerId), color);
        }
        palettes.set(ontologies, index);
    }
    return index;
}

const normalize = (layer: string) => layer.trim().toLowerCase().replace(/[\s_]+/g, '-');

/**
 * The colour of a layer: the ontology's `LayerRendering` for it, else the colour most of the layer's kinds
 * share, so a layer always reads in the colour of what it holds.
 */
export function layerColor(layer: string | undefined, given?: ColorSource): string {
    if (!layer) return NEUTRAL_COLOR;
    const override = getLayerColorOverride(layer);
    if (override) return override;
    const model = sourceOf(given);
    if (!model) return NEUTRAL_COLOR;
    const key = normalize(layer);
    const authored = layerPalette(useModelStore.getState().availableOntologies).get(key);
    if (authored) return authored;
    const source = model.registries?.kinds ?? model.architectureLayers;
    if (!source) return NEUTRAL_COLOR;
    let index = layerColors.get(source);
    if (!index) {
        index = new Map<string, string>();
        const counts = new Map<string, Map<string, number>>();
        for (const kind of model.registries?.kinds ?? []) {
            if (!kind.color) continue;
            const byColor = counts.get(normalize(kind.layer)) ?? counts.set(normalize(kind.layer), new Map()).get(normalize(kind.layer))!;
            byColor.set(kind.color, (byColor.get(kind.color) ?? 0) + 1);
        }
        for (const [id, byColor] of counts) index.set(id, [...byColor].sort((a, b) => b[1] - a[1])[0][0]);
        for (const authored of model.architectureLayers ?? []) if (authored.color) index.set(normalize(authored.id), authored.color);
        layerColors.set(source, index);
    }
    return index.get(key) ?? NEUTRAL_COLOR;
}
