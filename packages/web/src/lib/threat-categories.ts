// ─── Threats by category ─────────────────────────────────────────────────────
//
// The categories are the literals of the enumeration the ontology types `threatCategory` by, in its order: STRIDE's
// six, then MEMO's own. A threat can be in several: `Kind::a, Kind::b` from the
// compiler, `(Kind::a, Kind::b)` where it was just edited.

import { indexKinds, kindConformsTo, type MemoElement, type MemoModelDTO } from '@engine/browser';

export interface ThreatCategory { literal: string; label: string; threats: MemoElement[] }

const literalOf = (value: string) => value.split('::').pop()!.replace(/'/g, '').trim();

/** `informationDisclosure` as a reader sees it: "Information disclosure". */
export function literalLabel(literal: string): string {
    const words = literal.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
    return words.charAt(0).toUpperCase() + words.slice(1);
}

export function threatsByCategory(model: MemoModelDTO, items: readonly MemoElement[]): { categories: ThreatCategory[]; uncategorized: MemoElement[] } {
    const registry = indexKinds(model.registries?.kinds ?? []);
    const threats = items.filter(item => kindConformsTo(item.kind, 'Threat', registry));
    const categoriesOf = (threat: MemoElement) => (threat.attributes?.threatCategory ?? '').replace(/^\s*\(|\)\s*$/g, '').split(',').map(literalOf).filter(Boolean);
    const declared = model.enumerations?.find(entry => entry.name === 'ThreatCategoryKind')?.literals ?? [];
    const literals = [...new Set([...declared, ...threats.flatMap(categoriesOf)])];
    return {
        categories: literals.map(literal => ({ literal, label: literalLabel(literal), threats: threats.filter(threat => categoriesOf(threat).includes(literal)) })),
        uncategorized: threats.filter(threat => categoriesOf(threat).length === 0),
    };
}
