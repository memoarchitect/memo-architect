// ─── Legends ─────────────────────────────────────────────────────────────────
//
// A legend gives colour a meaning that lives in the model rather than in a
// diagram. Colour otherwise says something no one can look up: it is chosen per
// view, reproducible in no other view, and reviewable by nobody.
//
// Each legend is tied to ONE attribute or enumeration — that is what makes it a
// legend and not a palette. Every entry is a value of that same thing, so the
// key states "this attribute, these values, these colours", and a reader can
// check a colour against the model. A view picks at most one, because colour is
// a single channel and two legends competing for it leave both unreadable.
// ─────────────────────────────────────────────────────────────────────────────

import type { MemoElement, MemoModelDTO, MemoRelationship } from '@engine/browser';
import { COMPOSITION_REL_TYPES } from './composition-tree';

export interface LegendSwatch {
    /** The value of the legend's attribute or enumeration this entry is for. */
    value: string;
    /** Shown in the key; falls back to the value. */
    label: string;
    color: string;
    /** Optional description explaining what this colour/entry means. */
    description?: string;
    /** Optional connector stroke style when colouring relationships. */
    lineStyle?: 'solid' | 'dashed' | 'dotted';
}

export interface ResolvedLegend {
    id: string;
    name: string;
    /** Optional legend-level description. */
    description?: string;
    /** True for built-in preset legends rather than model-declared MemoLegend elements. */
    isPreset?: boolean;
    /** The attribute each entry names a value of. */
    attributeName?: string;
    /** The `enum def` each entry names a value of, when keyed on one. */
    enumerationName?: string;
    /** A value the model derives rather than stores. */
    derivedFrom?: 'hierarchyDepth' | 'elementKind' | 'layer';
    /** Constructs this legend colours; empty means every construct it matches. */
    appliesTo: ReadonlySet<string>;
    swatches: readonly LegendSwatch[];
    /**
     * The colour for an element, or undefined when the legend says nothing.
     *
     * `context.depth` is the element's depth in the hierarchy being drawn, which
     * only the layout knows — the root is 0.
     */
    colorFor(element: MemoElement, context?: { depth?: number }): string | undefined;
    /** The entry a connector is drawn by, or undefined when the legend says nothing. */
    swatchForRelationship(relationship: MemoRelationship): LegendSwatch | undefined;
}

/** An enum value is written `EnumName::value`; a plain value has no prefix. */
const unqualified = (value: string): string => value.split('::').pop()!.trim();

/** Resolve a single MemoLegend element into a ResolvedLegend. */
export function resolveLegendElement(
    legend: MemoElement,
    model: MemoModelDTO,
): ResolvedLegend | undefined {
    // Swatches are nested parts, which reach the model as composition.
    const swatches: LegendSwatch[] = [];
    for (const relationship of model.relationships) {
        if (!COMPOSITION_REL_TYPES.has(relationship.type)) continue;
        if (relationship.sourceId !== legend.id) continue;
        const entry = model.elements[relationship.targetId];
        if (!entry) continue;
        const value = unqualified(entry.attributes.value ?? '');
        const color = (entry.attributes.color ?? '').trim();
        if (!value || !color) continue;
        const lineStyleRaw = unqualified(entry.attributes.lineStyle ?? '').toLowerCase();
        const lineStyle = lineStyleRaw === 'dashed' || lineStyleRaw === 'dotted' || lineStyleRaw === 'solid'
            ? lineStyleRaw : undefined;
        swatches.push({
            value,
            color,
            label: entry.attributes.label?.trim() || value,
            description: entry.attributes.description?.trim() || entry.doc?.trim() || undefined,
            ...(lineStyle ? { lineStyle } : {}),
        });
    }
    if (swatches.length === 0) return undefined;

    const attributeName = legend.attributes.attributeName?.trim() || undefined;
    const derivedRaw = unqualified(legend.attributes.derivedFrom ?? '');
    const derivedFrom = derivedRaw === 'hierarchyDepth' || derivedRaw === 'elementKind'
        ? derivedRaw : undefined;
    const enumerationName = legend.attributes.enumerationName?.trim() || undefined;
    // `parts`/`actions`/… are plural because SysML reserves the singular forms
    // as keywords, so an enum literal cannot be named `part`. Map each back to
    // the construct it scopes.
    const CONSTRUCT_OF_SCOPE: Record<string, string> = {
        parts: 'part', items: 'item', ports: 'port',
        actions: 'action', connections: 'connection',
    };
    const appliesTo = new Set(
        (legend.attributes.appliesTo ?? '')
            .split(',')
            .map(scope => unqualified(scope))
            .filter(Boolean)
            .map(scope => CONSTRUCT_OF_SCOPE[scope] ?? scope));
    const byValue = new Map(swatches.map(entry => [entry.value, entry.color]));
    const swatchOf = new Map(swatches.map(entry => [entry.value, entry]));

    return {
        id: legend.id,
        name: legend.attributes.label?.trim() || legend.attributes.name?.trim() || legend.name,
        description: legend.doc?.trim() || undefined,
        attributeName,
        enumerationName,
        derivedFrom,
        appliesTo,
        swatches,
        colorFor(element, context) {
            if (appliesTo.size > 0 && !appliesTo.has(element.construct)) return undefined;
            if (derivedFrom === 'hierarchyDepth') {
                return context?.depth === undefined
                    ? undefined
                    : byValue.get(String(context.depth));
            }
            if (derivedFrom === 'elementKind') {
                return byValue.get(element.kind);
            }
            if (attributeName) {
                const raw = element.attributes[attributeName];
                return raw ? byValue.get(unqualified(raw)) : undefined;
            }
            if (enumerationName) {
                const prefix = `${enumerationName}::`;
                for (const raw of Object.values(element.attributes)) {
                    if (!raw.includes(prefix)) continue;
                    const hit = byValue.get(unqualified(raw));
                    if (hit) return hit;
                }
            }
            return undefined;
        },
        swatchForRelationship(relationship) {
            if (appliesTo.size > 0 && !appliesTo.has('connection')) return undefined;
            if (derivedFrom === 'elementKind') {
                return swatchOf.get(relationship.kind ?? relationship.type) ?? swatchOf.get(relationship.type);
            }
            if (attributeName) {
                const raw = relationship.attributes?.[attributeName];
                return raw ? swatchOf.get(unqualified(raw)) : undefined;
            }
            if (enumerationName) {
                const prefix = `${enumerationName}::`;
                for (const raw of Object.values(relationship.attributes ?? {})) {
                    if (!raw.includes(prefix)) continue;
                    const hit = swatchOf.get(unqualified(raw));
                    if (hit) return hit;
                }
            }
            return undefined;
        },
    };
}

/**
 * The legend a view names, resolved against the model.
 *
 * `ref legend : MemoLegend[0..1]` reaches the builder as the referenced name,
 * the same way `viewpointDefinition` does, so this looks the legend up by id,
 * then by the name its declaration has. A label replaces `name`, not `shortName`.
 */
export function resolveLegend(
    viewElement: MemoElement | undefined,
    model: MemoModelDTO,
): ResolvedLegend | undefined {
    const reference = viewElement?.attributes.legend?.trim();
    if (!reference) return undefined;
    const wanted = unqualified(reference);
    const legend = model.elements[wanted]
        ?? Object.values(model.elements).find(element => element.shortName === wanted)
        ?? Object.values(model.elements).find(element => element.name === wanted);
    if (!legend) return undefined;
    return resolveLegendElement(legend, model);
}

/** Built-in dynamic auto-color legends available on any diagram. */
export function builtInLegends(): ResolvedLegend[] {
    const makeAttrLegend = (
        id: string,
        name: string,
        description: string,
        attributeNames: readonly string[],
        swatches: readonly LegendSwatch[],
    ): ResolvedLegend => {
        const byValue = new Map(swatches.map(s => [s.value.toLowerCase(), s]));
        return {
            id,
            name,
            description,
            isPreset: true,
            attributeName: attributeNames[0],
            appliesTo: new Set(),
            swatches,
            colorFor(element) {
                for (const attr of attributeNames) {
                    const raw = element.attributes?.[attr];
                    if (!raw) continue;
                    const hit = byValue.get(unqualified(raw).toLowerCase());
                    if (hit) return hit.color;
                }
                return undefined;
            },
            swatchForRelationship(rel) {
                for (const attr of attributeNames) {
                    const raw = rel.attributes?.[attr];
                    if (!raw) continue;
                    const hit = byValue.get(unqualified(raw).toLowerCase());
                    if (hit) return hit;
                }
                return undefined;
            },
        };
    };

    const layerSwatches: LegendSwatch[] = [
        { value: 'operational', label: 'Operational / Functional', color: '#1565C0', description: 'Use context, workflows, and system functions' },
        { value: 'logical', label: 'Logical', color: '#00796B', description: 'Systems, logical components, and interfaces' },
        { value: 'software', label: 'Software', color: '#5E35B1', description: 'Software modules, runtimes, and SOUP' },
        { value: 'hardware', label: 'Hardware / Realization', color: '#1E4068', description: 'Physical assemblies, boards, and processing nodes' },
        { value: 'safety-risk', label: 'Safety & Risk', color: '#DC3335', description: 'Hazards, situations, harms, and risk controls' },
        { value: 'requirements', label: 'Requirements', color: '#E54D1F', description: 'Stakeholder needs and system requirements' },
    ];
    const layerByKey = new Map<string, string>([
        ['operational', '#1565C0'], ['behavioral', '#1565C0'], ['functional', '#2178D9'],
        ['logical', '#00796B'],
        ['software', '#5E35B1'], ['implementation', '#5E35B1'], ['cybersecurity', '#764CCF'],
        ['hardware', '#1E4068'], ['realization', '#1E4068'],
        ['safety-risk', '#DC3335'], ['safety', '#DC3335'],
        ['requirements', '#E54D1F'], ['human-factors', '#DF6712'], ['verification-validation', '#D47B0C'],
        ['artifacts', '#559E22'],
    ]);
    const layerLegend: ResolvedLegend = {
        id: 'preset:layer',
        name: 'By Architecture Layer',
        description: 'V-Model layer colouring across architecture and assurance',
        isPreset: true,
        derivedFrom: 'layer',
        appliesTo: new Set(),
        swatches: layerSwatches,
        colorFor: (element) => layerByKey.get((element.layer ?? '').toLowerCase()),
        swatchForRelationship: () => undefined,
    };

    const safetyClassLegend = makeAttrLegend(
        'preset:safetyClass',
        'By Safety Class (IEC 62304)',
        'Software safety classification (Class A / B / C)',
        ['safetyClass', 'softwareSafetyClass'],
        [
            { value: 'classC', label: 'Class C', color: '#DC3335', description: 'Death or serious injury possible' },
            { value: 'classB', label: 'Class B', color: '#DF6712', description: 'Non-serious injury possible' },
            { value: 'classA', label: 'Class A', color: '#00796B', description: 'No injury or damage to health possible' },
        ],
    );

    const statusLegend = makeAttrLegend(
        'preset:status',
        'By Lifecycle Status',
        'Review and approval maturity of elements',
        ['status'],
        [
            { value: 'approved', label: 'Approved', color: '#559E22', description: 'Reviewed and baselined' },
            { value: 'inReview', label: 'In Review', color: '#1565C0', description: 'Submitted for peer or safety review' },
            { value: 'draft', label: 'Draft', color: '#DF6712', description: 'Work in progress' },
            { value: 'retired', label: 'Retired', color: '#6B7888', description: 'Superseded or no longer active' },
        ],
    );

    const criticalityLegend = makeAttrLegend(
        'preset:criticality',
        'By Criticality',
        'Safety or operational criticality level',
        ['criticality', 'riskLevel', 'securityCriticality'],
        [
            { value: 'high', label: 'High', color: '#DC3335', description: 'High safety or security criticality' },
            { value: 'medium', label: 'Medium', color: '#DF6712', description: 'Moderate criticality' },
            { value: 'low', label: 'Low', color: '#00796B', description: 'Low criticality' },
        ],
    );

    return [layerLegend, safetyClassLegend, statusLegend, criticalityLegend];
}

/** Every legend a user can attach or activate on a diagram: model-declared MemoLegends first, then built-in presets. */
export function listAvailableLegends(model: MemoModelDTO | null | undefined): ResolvedLegend[] {
    const out: ResolvedLegend[] = [];
    if (model) {
        for (const el of Object.values(model.elements)) {
            if (el.kind !== 'MemoLegend') continue;
            const resolved = resolveLegendElement(el, model);
            if (resolved) out.push(resolved);
        }
        out.sort((a, b) => a.name.localeCompare(b.name));
    }
    out.push(...builtInLegends());
    return out;
}

export function resolveLegendById(
    legendId: string,
    model: MemoModelDTO | null | undefined,
): ResolvedLegend | undefined {
    return listAvailableLegends(model).find(l => l.id === legendId);
}
