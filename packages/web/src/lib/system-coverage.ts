// ─── What each system has, by layer ──────────────────────────────────────────
//
// The Home's "Coverage": how many elements the model has in each area, for the whole of it or system by system. An
// element counts once, in the area the ontology places its kind in and under the system it is at home in
// (lib/system-sections.ts). Elements, not tree rows: a tree nests most of an architecture under a few parts.
// ─────────────────────────────────────────────────────────────────────────────

import type { MemoElement, WorkspaceMembershipDTO } from '@engine/browser';
import { systemSections, type SystemSection } from './system-sections';

export const COVERAGE_AREAS = ['requirements', 'risk', 'architecture', 'verification'] as const;
export type CoverageArea = typeof COVERAGE_AREAS[number];
export type Coverage = Record<CoverageArea, number>;

/** Where the ontology places an element: its domain and the group within it. */
export type Placement = { domain: string; group: string } | undefined;

function areaOf(place: Placement): CoverageArea | undefined {
    if (place?.domain === 'architecture') return 'architecture';
    if (place?.group === 'requirements') return 'requirements';
    if (place?.group === 'safety-risk') return 'risk';
    if (place?.group === 'verification-validation') return 'verification';
    return undefined;
}

export function coverageOf(elements: readonly MemoElement[], placeOf: (element: MemoElement) => Placement): Coverage {
    const counts: Coverage = { requirements: 0, risk: 0, architecture: 0, verification: 0 };
    for (const element of elements) {
        const area = areaOf(placeOf(element));
        if (area) counts[area]++;
    }
    return counts;
}

/** The same for each system, in the explorers' order; a system with nothing in any area is left out. */
export function coverageBySystem(
    elements: readonly MemoElement[], placeOf: (element: MemoElement) => Placement, membership: WorkspaceMembershipDTO,
): (SystemSection<MemoElement> & { coverage: Coverage })[] {
    return systemSections(elements, element => membership.home?.[element.id], membership)
        .map(section => ({ ...section, coverage: coverageOf(section.items, placeOf) }))
        .filter(section => COVERAGE_AREAS.some(area => section.coverage[area] > 0));
}
