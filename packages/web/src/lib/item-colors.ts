// ─── The colour of an item of the app ────────────────────────────────────────
//
// One place answers "what colour is this page, tool, book, view or document?". Items come in five families, each with
// one colour: architecture, assurance, what displays information from the model, tools, and the app itself (grey). The
// items of a family take shades of it, and their icon tells them apart too. A white icon is readable on every shade
// (at least 3:1), and no shade is very dark.
//
// An element's colour is not here: a kind and a layer have the ontology's (lib/element-colors.ts).
// ─────────────────────────────────────────────────────────────────────────────

import type { CSSProperties } from 'react';

export type ItemFamily = 'architecture' | 'assurance' | 'information' | 'tools' | 'app';

/** Shades of one colour. Each differs from the next in both lightness and hue, so neighbouring items are told apart. */
const SHADES: Record<ItemFamily, readonly string[]> = {
    architecture: ['#0A9DDB', '#3266E4', '#4495EA', '#1174B4', '#6E85F0', '#317DE9', '#2892CF', '#4F58E5'],
    assurance: ['#E37109', '#DA3C1C', '#C8800D', '#EE5E23', '#BF5914'],
    information: ['#038476', '#1CA866', '#069E98', '#1E8347', '#1CA686', '#228F6B'],
    tools: ['#7F4BDC', '#B56FDC', '#A83FB8', '#8C79E0', '#8A42BE', '#C462CA', '#955BE3'],
    app: ['#667383', '#8893A2', '#586474', '#76828B'],
};

/**
 * The items of each family, in the order the menu lists them; each takes the next shade, and the ids of one entry are
 * one item. An id is the launcher's; the navigation's own id follows it where the two differ.
 */
const ITEMS: Record<ItemFamily, readonly (readonly string[])[]> = {
    architecture: [
        ['layer:layerContext'],
        ['clinical-explorer', 'clinical'],
        ['operational-explorer', 'operational', 'use-cases', 'scenario'],
        ['functional-explorer', 'functional'],
        ['functions'],
        ['explore-home', 'explore'],
        ['layer:layerLogical'],
        ['interfaces'],
        ['software', 'layer:layerImplementation'],
        ['ui-screens'],
        ['soup'],
        ['cybersecurity'],
        ['sbom'],
        ['hardware', 'layer:layerRealization'],
        ['bom'],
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
