// ─── The colour of an item of the app ────────────────────────────────────────
//
// One place answers "what colour is this page, tool, book, view or document?". The colour shows the group: the items of
// a group take slight variations of its colour, and their icon tells them apart. Architecture runs from blue to purple
// (behavioral, structural, software, hardware), assurance from red to orange, a layer at a time. What displays
// information from the model is yellow-green, the tools are teal, and the app itself is grey. A white icon is readable
// on every colour (at least 3:1).
//
// An element's colour is not here: a kind and a layer have the ontology's (lib/element-colors.ts).
// ─────────────────────────────────────────────────────────────────────────────

import type { CSSProperties } from 'react';
import { getLayerColorOverride } from './color-overrides';

interface ItemGroupColors {
    /** The group's colour, then its variations. The items take them in turn. */
    colors: readonly string[];
    /** The items in the order the menu lists them. An id is the launcher's; the navigation's own id follows it where the two differ. */
    items: readonly (readonly string[])[];
}

const GROUPS = {
    behavioral: { colors: ['#1565C0', '#1976D2', '#0D54A8', '#1E72CE'], items: [
        ['context', 'layer:layerContext'], ['clinical-explorer', 'clinical'], ['operational-explorer', 'operational', 'use-cases', 'scenario'],
        ['functional-explorer', 'functional'], ['functions'], ['capabilities', 'capabilities-features'], ['features'],
    ] },
    structural: { colors: ['#00796B', '#00897B', '#00695C', '#048578'], items: [['explore-home', 'explore'], ['logical', 'layer:layerLogical'], ['interfaces']] },
    software: { colors: ['#5E35B1', '#6A42C2', '#512DA8', '#7047C4'], items: [
        ['software', 'layer:layerImplementation'], ['ui-screens'], ['soup'], ['cybersecurity'], ['sbom'],
    ] },
    hardware: { colors: ['#1E4068', '#264F7D', '#173457', '#234A75'], items: [['hardware', 'layer:layerRealization'], ['bom']] },
    assurance: { colors: ['#E54D1F', '#DC3335', '#DF6712', '#D47B0C'], items: [
        ['layer:disciplineRequirements', 'requirements'], ['risk-analysis', 'risk', 'layer:disciplineSafetyRisk'], ['layer:disciplineHumanFactors', 'human-factors'],
        ['layer:disciplineVerification', 'verification'],
    ] },
    information: { colors: ['#689600', '#7EA008', '#548504', '#559E22'], items: [
        ['viewpoints', 'diagram'], ['view-explorer'], ['model-tree'], ['dhf'], ['tables'], ['dashboards'],
    ] },
    tools: { colors: ['#8E3B7A', '#9E4789', '#7D306A', '#994384'], items: [
        ['method', 'guide'], ['traceability'], ['releases'], ['review', 'review-dashboard'], ['dsm'], ['variability'], ['rules'],
        ['suspect', 'suspect-links'], ['ai'], ['analysis'], ['projects', 'change'], ['diff', 'model-diff'], ['statistics'], ['import'],
    ] },
    app: { colors: ['#6B7888', '#798799', '#5C6878', '#768196'], items: [['home', 'dashboard'], ['launcher'], ['ontology'], ['settings']] },
} satisfies Record<string, ItemGroupColors>;

export type ItemGroup = keyof typeof GROUPS;

/** The colours of a group, its own first: for a list that tells its rows apart within the group. */
export const groupColors = (group: ItemGroup): readonly string[] => GROUPS[group].colors;

const COLOR_OF = new Map(Object.values(GROUPS).flatMap(({ colors, items }) =>
    items.flatMap((ids, at) => ids.map(id => [id, colors[at % colors.length]] as const))));

const ITEM_LAYER_ALIAS: Record<string, string> = {
    operational: 'operational', 'operational-explorer': 'operational', clinical: 'operational', 'clinical-explorer': 'operational',
    functional: 'functional', 'functional-explorer': 'functional', functions: 'functional',
    logical: 'logical', 'explore-home': 'logical', explore: 'logical', interfaces: 'logical',
    software: 'software', soup: 'software', sbom: 'software', 'ui-screens': 'software',
    hardware: 'hardware', bom: 'hardware',
    requirements: 'requirements', risk: 'safety-risk', 'risk-analysis': 'safety-risk',
    cybersecurity: 'cybersecurity', 'human-factors': 'human-factors', verification: 'verification-validation',
    dhf: 'artifacts', viewpoints: 'artifacts', diagram: 'artifacts', 'view-explorer': 'artifacts',
};

/** The colour of an item, or of a group, by its id. One that is not listed, such as a layer a project adds, has the colour of `otherwise`. */
export function itemColor(item: string | undefined, otherwise: ItemGroup = 'information'): string {
    if (item) {
        const layerKey = ITEM_LAYER_ALIAS[item];
        const override = layerKey ? getLayerColorOverride(layerKey) : undefined;
        if (override) return override;
    }
    if (item && COLOR_OF.has(item)) return COLOR_OF.get(item)!;
    return GROUPS[item && Object.hasOwn(GROUPS, item) ? item as ItemGroup : otherwise].colors[0];
}

/** The CSS variable that the tiles, covers and pictures of a page or a section are coloured with. */
export function itemStyle(item: string | undefined, otherwise?: ItemGroup): CSSProperties {
    return { '--item': itemColor(item, otherwise) } as CSSProperties;
}
