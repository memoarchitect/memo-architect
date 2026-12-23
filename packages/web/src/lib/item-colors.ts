// ─── The colour of an item of the app ────────────────────────────────────────
//
// One place answers "what colour is this page, tool, book, view or document?". Items come in five families, each with
// one hue: architecture, assurance, what displays information from the model, tools, and the app itself (grey). The
// items of a family take shades of its hue and are told apart by their icon. White text and icons are readable on
// every shade (at least 4.5:1).
//
// An element's colour is not here: a kind and a layer have the ontology's (lib/element-colors.ts).
// ─────────────────────────────────────────────────────────────────────────────

import type { CSSProperties } from 'react';

export type ItemFamily = 'architecture' | 'assurance' | 'information' | 'tools' | 'app';

/** Shades of one hue, light to dark. */
const SHADES: Record<ItemFamily, readonly string[]> = {
    architecture: ['#2B6DD2', '#2063C7', '#1559BD', '#0750B2', '#0247A4', '#013F93', '#013883', '#03306F'],
    assurance: ['#BF427C', '#B23571', '#A52866', '#98185C', '#8C0251'],
    information: ['#0A8377', '#01796D', '#036F64', '#04655B', '#045B52', '#055149'],
    tools: ['#8161D4', '#7757C9', '#6E4CBE', '#6542B3', '#5C38A8', '#532D9D'],
    app: ['#637080', '#546171', '#465261', '#384352', '#2C3643'],
};

/**
 * The items of each family, in the order of their shades: the items of one entry share a shade. In architecture an
 * entry is a layer. An id is the launcher's; the navigation's own id follows it where the two differ.
 */
const ITEMS: Record<ItemFamily, readonly (readonly string[])[]> = {
    architecture: [
        ['layer:layerContext'],
        ['clinical-explorer', 'clinical'],
        ['operational-explorer', 'operational', 'use-cases', 'scenario'],
        ['functional-explorer', 'functional', 'functions'],
        ['explore-home', 'explore'],
        ['layer:layerLogical', 'interfaces'],
        ['software', 'ui-screens', 'soup', 'cybersecurity', 'sbom', 'layer:layerImplementation'],
        ['hardware', 'bom', 'layer:layerRealization'],
    ],
    assurance: [
        ['layer:disciplineRequirements', 'requirements'],
        ['risk-analysis', 'risk'],
        ['layer:disciplineHumanFactors'],
        ['layer:disciplineVerification', 'verification'],
    ],
    information: [
        ['viewpoints', 'diagram'],
        ['view-explorer'],
        ['model-tree'],
        ['tables'],
        ['dhf'],
        ['dashboards'],
    ],
    tools: [
        ['method', 'guide'], ['traceability'], ['releases'], ['review', 'review-dashboard'], ['dsm'], ['variability'],
        ['rules'], ['suspect', 'suspect-links'], ['ai'], ['analysis'], ['projects', 'change'], ['diff', 'model-diff'],
        ['statistics'], ['import'],
    ],
    app: [['home', 'dashboard'], ['launcher'], ['ontology'], ['settings']],
};

const PLACES = new Map(Object.entries(ITEMS).flatMap(([family, entries]) =>
    entries.flatMap((ids, shade) => ids.map(id => [id, { family: family as ItemFamily, shade }] as const))));

const isFamily = (item: string): item is ItemFamily => Object.hasOwn(SHADES, item);

/** The `index`-th shade of a family, for a list whose rows are told apart; it starts again after the last. */
export function familyShade(family: ItemFamily, index: number): string {
    const shades = SHADES[family];
    return shades[((index % shades.length) + shades.length) % shades.length];
}

/** Where an item is: its family and shade. One that is not listed, such as a layer a project adds, is in `otherwise`. */
function placeOf(item: string | undefined, otherwise: ItemFamily) {
    if (item && isFamily(item)) return { family: item, shade: 0 };
    return PLACES.get(item ?? '') ?? { family: otherwise, shade: 0 };
}

/** The colour of an item, by its id. */
export function itemColor(item: string | undefined, otherwise: ItemFamily = 'information'): string {
    const { family, shade } = placeOf(item, otherwise);
    return familyShade(family, shade);
}

/** How many shades the tones of a page's tiles and covers take (`.ui-tone-0` to `.ui-tone-4` in cards.css). */
const TONES = 5;

/**
 * The CSS variables that the tiles, covers and pictures of a page or a section are coloured with: the item's own
 * colour first, then the other shades of its family.
 */
export function itemTones(item: string | undefined, otherwise?: ItemFamily): CSSProperties {
    const { family, shade } = placeOf(item, otherwise ?? 'information');
    return Object.fromEntries(Array.from({ length: TONES }, (_, tone) => [`--item-${tone}`, familyShade(family, shade + tone)]));
}
