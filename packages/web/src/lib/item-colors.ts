// ─── The colour of an item of the app ────────────────────────────────────────
//
// One place answers "what colour is this page, tool, book, view or document?". The colour shows the group: every item
// of a group has the group's one colour, and its icon tells it apart. The groups of architecture are neighbours on the
// cool side of the colour wheel, those of assurance on the warm side. What displays information from the model, the
// tools and the app itself have one colour each. A white icon is readable on every colour (at least 3:1).
//
// An element's colour is not here: a kind and a layer have the ontology's (lib/element-colors.ts).
// ─────────────────────────────────────────────────────────────────────────────

import type { CSSProperties } from 'react';

interface ItemGroupColor {
    color: string;
    /** The items of the group. An id is the launcher's; the navigation's own id follows it where the two differ. */
    items: readonly string[];
}

const GROUPS = {
    behavioral: { color: '#2A74F7', items: [
        'layer:layerContext', 'clinical-explorer', 'clinical', 'operational-explorer', 'operational', 'use-cases', 'scenario',
        'functional-explorer', 'functional', 'functions',
    ] },
    structural: { color: '#0C9FCD', items: ['explore-home', 'explore', 'layer:layerLogical', 'interfaces'] },
    software: { color: '#6542ED', items: ['ui-screens', 'soup', 'cybersecurity', 'sbom', 'layer:layerImplementation'] },
    hardware: { color: '#188D7C', items: ['bom', 'layer:layerRealization'] },

    // Each layer of assurance is a group of its own.
    requirements: { color: '#E96405', items: ['layer:disciplineRequirements'] },
    risk: { color: '#DF2225', items: ['risk-analysis'] },
    humanFactors: { color: '#B78E01', items: ['layer:disciplineHumanFactors'] },
    verification: { color: '#E73D7D', items: ['layer:disciplineVerification'] },

    information: { color: '#3B9B20', items: ['viewpoints', 'diagram', 'view-explorer', 'model-tree', 'tables', 'dhf', 'dashboards'] },
    tools: { color: '#AB4ADC', items: [
        'method', 'guide', 'traceability', 'releases', 'review', 'review-dashboard', 'dsm', 'variability', 'rules', 'suspect',
        'suspect-links', 'ai', 'analysis', 'projects', 'change', 'diff', 'model-diff', 'statistics', 'import',
    ] },
    app: { color: '#6F7C8C', items: ['home', 'dashboard', 'launcher', 'ontology', 'settings'] },
} satisfies Record<string, ItemGroupColor>;

export type ItemGroup = keyof typeof GROUPS;

const GROUP_OF = new Map(Object.entries(GROUPS).flatMap(([group, { items }]) =>
    [group, ...items].map(id => [id, group as ItemGroup] as const)));

/** The colour of an item, or of a group, by its id. One that is not listed, such as a layer a project adds, has the colour of `otherwise`. */
export function itemColor(item: string | undefined, otherwise: ItemGroup = 'information'): string {
    return GROUPS[GROUP_OF.get(item ?? '') ?? otherwise].color;
}

/** The CSS variable that the tiles, covers and pictures of a page or a section are coloured with. */
export function itemStyle(item: string | undefined, otherwise?: ItemGroup): CSSProperties {
    return { '--item': itemColor(item, otherwise) } as CSSProperties;
}
