// ─── The colour of an item of the app ────────────────────────────────────────
//
// One place answers "what colour is this page, tool, book, view or document?". The colour shows the group: the items of
// a group take slight variations of its colour, and their icon tells them apart. The groups of architecture are
// neighbours on the cool side of the colour wheel; the layers of assurance run from red to orange, about as far apart
// as those neighbours. What displays information from the model, the tools and the app itself have a colour each. A
// white icon is readable on every colour (at least 3:1).
//
// An element's colour is not here: a kind and a layer have the ontology's (lib/element-colors.ts).
// ─────────────────────────────────────────────────────────────────────────────

import type { CSSProperties } from 'react';

interface ItemGroupColors {
    /** The group's colour, then its variations. The items take them in turn. */
    colors: readonly string[];
    /** The items in the order the menu lists them. An id is the launcher's; the navigation's own id follows it where the two differ. */
    items: readonly (readonly string[])[];
}

const GROUPS = {
    behavioral: { colors: ['#7453E5', '#7666F8', '#7145D7', '#8755E6'], items: [
        ['layer:layerContext'], ['clinical-explorer', 'clinical'], ['operational-explorer', 'operational', 'use-cases', 'scenario'],
        ['functional-explorer', 'functional'], ['functions'],
    ] },
    structural: { colors: ['#237DEE', '#0B8FFC', '#286FE3', '#497EF7'], items: [['explore-home', 'explore'], ['layer:layerLogical'], ['interfaces']] },
    software: { colors: ['#0397C0', '#0DA0C3', '#078BB5', '#159BD1'], items: [
        ['software', 'layer:layerImplementation'], ['ui-screens'], ['soup'], ['cybersecurity'], ['sbom'],
    ] },
    hardware: { colors: ['#188D7C', '#359B84', '#058275', '#18938A'], items: [['hardware', 'layer:layerRealization'], ['bom']] },
    assurance: { colors: ['#E84D17', '#DB2940', '#E06E03', '#D38005'], items: [
        ['layer:disciplineRequirements', 'requirements'], ['risk-analysis', 'risk'], ['layer:disciplineHumanFactors'],
        ['layer:disciplineVerification', 'verification'],
    ] },
    information: { colors: ['#3A982A', '#59A42A', '#1D8E27', '#1CA045'], items: [
        ['viewpoints', 'diagram'], ['view-explorer'], ['model-tree'], ['dhf'], ['tables'], ['dashboards'],
    ] },
    tools: { colors: ['#AC48CF', '#B35BE6', '#A43ABF', '#BC4ACA'], items: [
        ['method', 'guide'], ['traceability'], ['releases'], ['review', 'review-dashboard'], ['dsm'], ['variability'], ['rules'],
        ['suspect', 'suspect-links'], ['ai'], ['analysis'], ['projects', 'change'], ['diff', 'model-diff'], ['statistics'], ['import'],
    ] },
    app: { colors: ['#6C7989', '#778696', '#636E7F', '#747E90'], items: [['home', 'dashboard'], ['launcher'], ['ontology'], ['settings']] },
} satisfies Record<string, ItemGroupColors>;

export type ItemGroup = keyof typeof GROUPS;

/** The colours of a group, its own first: for a list that tells its rows apart within the group. */
export const groupColors = (group: ItemGroup): readonly string[] => GROUPS[group].colors;

const COLOR_OF = new Map(Object.values(GROUPS).flatMap(({ colors, items }) =>
    items.flatMap((ids, at) => ids.map(id => [id, colors[at % colors.length]] as const))));

/** The colour of an item, or of a group, by its id. One that is not listed, such as a layer a project adds, has the colour of `otherwise`. */
export function itemColor(item: string | undefined, otherwise: ItemGroup = 'information'): string {
    if (item && COLOR_OF.has(item)) return COLOR_OF.get(item)!;
    return GROUPS[item && Object.hasOwn(GROUPS, item) ? item as ItemGroup : otherwise].colors[0];
}

/** The CSS variable that the tiles, covers and pictures of a page or a section are coloured with. */
export function itemStyle(item: string | undefined, otherwise?: ItemGroup): CSSProperties {
    return { '--item': itemColor(item, otherwise) } as CSSProperties;
}
