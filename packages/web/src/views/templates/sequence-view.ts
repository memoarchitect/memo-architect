// ─── Sequence View Template (KK-6) ───────────────────────────────────────────
//
// Standard renderer template for the SysML v2 `sequence` view kind:
// lifelines (the functions/parts that steps are allocated to), event
// occurrences in chronological order, and messages labeled with the
// exchanged item. Sections group the messages per functional chain, with
// the realized scenario named in the section header.
//
// Geometry is deterministic (no ELK): lifelines are columns, time flows
// top-down, one row per step occurrence.
// ─────────────────────────────────────────────────────────────────────────────

import type { NotationLayoutNode as Node, NotationLayoutEdge as Edge } from '../../diagram/notation-scene';
import type { MemoElement, MemoModelDTO } from '@engine/browser';
import { EDGE, FONT } from '../../styles/tokens';
import type { LayoutResult } from '../layout';
import { COMPOSITION_REL_TYPES } from './composition-tree';
import { relationshipsOfType } from '@engine/browser';

// ─── Structure derivation ────────────────────────────────────────────────────

/** Relationship types that bind a chain to its ordered steps. */
const STEP_MEMBERSHIP_TYPES = new Set(['includesStep', ...COMPOSITION_REL_TYPES]);

export interface SequenceLifeline {
    /** Stable key (resolved element id or the raw reference) */
    id: string;
    label: string;
}

export interface SequenceOccurrence {
    step: MemoElement;
    /** Index into the lifelines array */
    lane: number;
    /** Short label of the item this step passes on */
    item?: string;
}

export type FragmentType = 'loop' | 'alt' | 'opt' | 'break' | 'par';
const FRAGMENT_TYPES: ReadonlySet<string> = new Set(['loop', 'alt', 'opt', 'break', 'par']);

export interface SequenceFragment {
    element: MemoElement;
    type: FragmentType;
    guard?: string;
    stepIds: Set<string>;
    operands?: { guard?: string; stepIds: Set<string> }[];
}

export interface SequenceSection {
    chain?: MemoElement;
    /** Realized scenario name, when a Realizes edge exists */
    scenario?: string;
    occurrences: SequenceOccurrence[];
    fragments: SequenceFragment[];
}

export interface SequenceModel {
    lifelines: SequenceLifeline[];
    sections: SequenceSection[];
}

/** A view element that is a sequence step occurrence. */
export function isStepElement(el: MemoElement): boolean {
    return el.kind.endsWith('Step') || !!el.attributes['stepOrder'];
}

/**
 * An action nested in a chain the view shows is one of that chain's steps.
 *
 * A step is its function performed at one position — `action sense :>
 * fnAcquireSensors;` inside the flow — so it builds as an untyped
 * `ActionUsage` owned by the flow through `parentAction`, with no step kind a
 * view could select it by. `ActionUsage` is the builder's metaclass fallback
 * for an untyped action, not an ontology kind; a TYPED nested action (an
 * step inside a scenario) is its own element and is not taken as a
 * step.
 */
export function isNestedStep(el: MemoElement, shownIds: ReadonlySet<string>): boolean {
    return el.kind === 'ActionUsage' && !!el.parentAction && shownIds.has(el.parentAction);
}

/** "DD-002: BolusRequestSignal" → "BolusRequestSignal" */
export function itemShortName(raw: string | undefined): string | undefined {
    if (!raw) return undefined;
    const parts = raw.split(':');
    return (parts.length > 1 ? parts[parts.length - 1] : parts[0]).trim() || undefined;
}

/**
 * The reference without a trailing label: "FUNC-001: AcquireSensorData" →
 * "FUNC-001". Only a colon followed by a space starts a label — a qualified
 * element id (`pkg::pumpController`) is kept whole. Cutting at the first colon
 * reduced every qualified allocation to its package, so all of a chain's
 * steps shared one lifeline.
 */
export function referenceKey(ref: string): string {
    return ref.split(/:\s/)[0].trim() || ref;
}

/**
 * Resolve a step's allocatedFunction reference ("FUNC-001" or an element
 * id) to a display label, searching attribute ids and element ids.
 */
export function resolveLifelineLabel(ref: string, model: MemoModelDTO): string {
    const key = referenceKey(ref);
    const direct = model.elements[key];
    if (direct) return direct.name;
    for (const el of Object.values(model.elements)) {
        if (el.attributes['id'] === key) return el.name;
    }
    return ref;
}

const numericOrder = (el: MemoElement) => {
    const n = Number(el.attributes['stepOrder']);
    return Number.isFinite(n) ? n : 0;
};

/**
 * Derive lifelines + chain sections from the view's visible elements.
 * Steps bind to their chain via IncludesStep/composition edges; steps
 * without a chain form a trailing unassigned section.
 */
export function buildSequenceModel(
    model: MemoModelDTO,
    viewpointFilter?: (el: MemoElement) => boolean,
): SequenceModel {
    const all = Object.values(model.elements);
    const visible = viewpointFilter ? all.filter(viewpointFilter) : all;
    const visibleIds = new Set(visible.map(el => el.id));
    const steps = all.filter(el =>
        (visibleIds.has(el.id) && isStepElement(el)) || isNestedStep(el, visibleIds));
    const stepIds = new Set(steps.map(s => s.id));

    const membersOf = (chain: MemoElement): MemoElement[] => {
        const ids = new Set([
            ...model.relationships
                .filter(r => STEP_MEMBERSHIP_TYPES.has(r.type) && r.sourceId === chain.id && stepIds.has(r.targetId))
                .map(r => r.targetId),
            ...steps.filter(s => s.parentAction === chain.id).map(s => s.id),
        ]);
        return steps.filter(s => ids.has(s.id));
    };
    const chains = visible.filter(el => !stepIds.has(el.id) && membersOf(el).length > 0);

    // Fragment definitions: visible elements with a `fragmentType` attribute.
    // Steps reference their fragment via their own `fragment` attribute (by id or name).
    const fragmentDefsByRef = new Map<string, MemoElement>();
    for (const el of visible) {
        if (FRAGMENT_TYPES.has(el.attributes['fragmentType'] ?? '')) {
            fragmentDefsByRef.set(el.name, el);
            fragmentDefsByRef.set(el.id, el);
            // A step writes the fragment's declared name (`fragment =
            // "monitorLoop"`), which is neither its label nor, since ids were
            // qualified, its id.
            if (el.shortName) fragmentDefsByRef.set(el.shortName, el);
        }
    }

    // Lifelines: one per distinct allocation reference, in first-use order
    const lifelines: SequenceLifeline[] = [];
    const laneOf = new Map<string, number>();
    const laneFor = (ref: string): number => {
        const key = referenceKey(ref);
        if (!laneOf.has(key)) {
            laneOf.set(key, lifelines.length);
            lifelines.push({ id: key, label: resolveLifelineLabel(ref, model) });
        }
        return laneOf.get(key)!;
    };

    const toOccurrences = (chainSteps: MemoElement[]): SequenceOccurrence[] =>
        [...chainSteps]
            .sort((a, b) => numericOrder(a) - numericOrder(b))
            .map(step => ({
                step,
                // A nested step with no allocation takes the function it
                // performs as its lifeline.
                lane: laneFor(step.attributes['allocatedFunction'] ?? step.allocatedTo ?? step.attributes['subsets'] ?? step.id),
                item: itemShortName(step.attributes['exchangeItem'])
                    ?? step.parameters?.find(parameter => parameter.direction === 'out')?.type,
            }));

    const scenarioNameFor = (chain: MemoElement): string | undefined => {
        // A chain realizes its scenario by the native `#refinement dependency`, which is `realizes`.
        const rel = relationshipsOfType(model, 'realizes').find(r => r.sourceId === chain.id
            && /scenario/i.test(model.elements[r.targetId]?.kind ?? ''));
        return rel ? model.elements[rel.targetId]?.name : undefined;
    };

    // Build fragments from step-level `fragment` attributes → fragment def elements.
    const fragStepGroups = new Map<string, Set<string>>();
    for (const step of steps) {
        const ref = step.attributes['fragment'];
        if (ref) {
            if (!fragStepGroups.has(ref)) fragStepGroups.set(ref, new Set());
            fragStepGroups.get(ref)!.add(step.id);
        }
    }
    const fragmentObjects: SequenceFragment[] = [];
    for (const [ref, fragStepIds] of fragStepGroups) {
        const def = fragmentDefsByRef.get(ref);
        if (!def) continue;
        const fragType = def.attributes['fragmentType'] as FragmentType;
        const guard = def.attributes['guard'];

        let operands: SequenceFragment['operands'];
        if (fragType === 'alt') {
            const opMap = new Map<string, Set<string>>();
            for (const sid of fragStepIds) {
                const step = model.elements[sid];
                const opId = step?.attributes['fragmentOperand'] ?? '1';
                if (!opMap.has(opId)) opMap.set(opId, new Set());
                opMap.get(opId)!.add(sid);
            }
            const guards = (def.attributes['fragmentGuards'] ?? `${guard ?? ''}|[else]`)
                .split('|').map(g => g.trim()).filter(Boolean);
            operands = [...opMap.entries()]
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([, ids], i) => ({ guard: guards[i], stepIds: ids }));
        }
        fragmentObjects.push({ element: def, type: fragType, guard, stepIds: fragStepIds, operands });
    }

    const claimed = new Set<string>();
    const sections: SequenceSection[] = [];
    for (const chain of chains) {
        const members = membersOf(chain);
        for (const m of members) claimed.add(m.id);
        const sectionStepIds = new Set(members.map(m => m.id));
        sections.push({
            chain,
            scenario: scenarioNameFor(chain),
            occurrences: toOccurrences(members),
            fragments: fragmentObjects.filter(f =>
                [...f.stepIds].some(sid => sectionStepIds.has(sid))),
        });
    }
    const unclaimed = steps.filter(s => !claimed.has(s.id));
    if (unclaimed.length > 0) {
        const unclaimedIds = new Set(unclaimed.map(s => s.id));
        sections.push({
            occurrences: toOccurrences(unclaimed),
            fragments: fragmentObjects.filter(f =>
                [...f.stepIds].some(sid => unclaimedIds.has(sid))),
        });
    }

    return { lifelines, sections: sections.filter(s => s.occurrences.length > 0) };
}

// ─── Layout ──────────────────────────────────────────────────────────────────

const LANE_WIDTH = 240;
const HEADER_HEIGHT = 52;
const ROW_HEIGHT = 68;
/** The chain's title, and below it the name of its first step. */
const SECTION_HEADER_HEIGHT = 60;
const SECTION_GAP = 24;
const ANCHOR_SIZE = 14;
const FRAGMENT_PAD_X = 20;
/** The fragment's guard, and below it the name of its first step. */
const FRAGMENT_PAD_TOP = 54;
const FRAGMENT_PAD_BOTTOM = 28;
/** What a row moves down by when a fragment or an operand begins at it, and when a fragment ended above it. */
const FRAGMENT_OPEN_ROOM = 40;
const FRAGMENT_CLOSE_ROOM = 20;

export interface SequenceViewOptions {
    viewpointFilter?: (el: MemoElement) => boolean;
}

export function computeSequenceLayout(
    model: MemoModelDTO,
    options?: SequenceViewOptions,
): LayoutResult {
    const seq = buildSequenceModel(model, options?.viewpointFilter);
    if (seq.lifelines.length === 0) return { nodes: [], edges: [] };

    const nodes: Node[] = [];
    const edges: Edge[] = [];
    const laneCenter = (lane: number) => lane * LANE_WIDTH + LANE_WIDTH / 2;

    // Row bookkeeping: walk sections to assign a y to every occurrence
    let y = HEADER_HEIGHT + 28;
    interface PlacedOccurrence extends SequenceOccurrence { y: number }
    const placedSections: { section: SequenceSection; top: number; bottom: number; placed: PlacedOccurrence[] }[] = [];
    for (const section of seq.sections) {
        const top = y;
        y += SECTION_HEADER_HEIGHT;
        const rowOf = new Map(section.occurrences.map((o, row) => [o.step.id, row]));
        const rowsOf = (steps: ReadonlySet<string>) => [...steps].flatMap(id => rowOf.get(id) ?? []);
        const opens = new Set(section.fragments.flatMap(fragment =>
            [fragment.stepIds, ...(fragment.operands ?? []).map(operand => operand.stepIds)].map(steps => Math.min(...rowsOf(steps)))));
        const closes = new Set(section.fragments.map(fragment => Math.max(...rowsOf(fragment.stepIds))));
        const placed: PlacedOccurrence[] = section.occurrences.map((o, index) => {
            if (opens.has(index)) y += FRAGMENT_OPEN_ROOM;
            if (closes.has(index - 1)) y += FRAGMENT_CLOSE_ROOM;
            const row = { ...o, y };
            y += ROW_HEIGHT;
            return row;
        });
        placedSections.push({ section, top, bottom: y, placed });
        y += SECTION_GAP;
    }
    const totalHeight = y;
    const totalWidth = seq.lifelines.length * LANE_WIDTH;

    // ── Lifelines (header + dashed tail), one per lane ──
    seq.lifelines.forEach((lifeline, lane) => {
        nodes.push({
            id: `__lifeline_${lifeline.id}`,
            type: 'seqLifeline',
            position: { x: lane * LANE_WIDTH, y: 0 },
            data: { label: lifeline.label },
            style: { width: LANE_WIDTH, height: totalHeight },
            draggable: false,
            selectable: false,
            zIndex: -2,
        });
    });

    // ── Section bands + occurrences + messages ──
    placedSections.forEach(({ section, top, bottom, placed }, si) => {
        nodes.push({
            id: `__section_${si}`,
            type: 'seqSection',
            position: { x: -24, y: top },
            data: {
                label: section.chain?.name ?? 'Steps',
                scenario: section.scenario,
            },
            style: { width: totalWidth + 48, height: bottom - top },
            draggable: false,
            selectable: false,
            zIndex: -1,
        });

        placed.forEach((occ, oi) => {
            nodes.push({
                id: occ.step.id,
                type: 'seqOccurrence',
                position: {
                    x: laneCenter(occ.lane) - ANCHOR_SIZE / 2,
                    y: occ.y - ANCHOR_SIZE / 2,
                },
                data: { label: occ.step.name, kind: occ.step.kind },
                draggable: false,
                zIndex: 2,
            });

            if (oi < placed.length - 1) {
                const next = placed[oi + 1];
                const rightward = next.lane >= occ.lane;
                const sameLane = next.lane === occ.lane;
                edges.push({
                    id: `seq-${si}-${oi}`,
                    source: occ.step.id,
                    target: next.step.id,
                    sourceHandle: sameLane ? 'right' : rightward ? 'right' : 'left',
                    targetHandle: sameLane ? 'right' : rightward ? 'left' : 'right',
                    type: 'smoothstep',
                    label: occ.item,
                    style: { stroke: '#3498DB', strokeWidth: EDGE.flowWidth },
                    labelStyle: { fontSize: FONT.badge, fill: '#4A90D9', fontWeight: 600 },
                    labelBgPadding: EDGE.labelBgPadding,
                    labelBgBorderRadius: EDGE.labelBgRadius,
                    labelBgStyle: EDGE.labelBgStyle,
                    markerEnd: {
                        type: 'arrowclosed' as never,
                        color: '#3498DB',
                        width: EDGE.arrowSize,
                        height: EDGE.arrowSize,
                    },
                    zIndex: 1,
                });
            }
        });

        // ── Combined fragment frames ──
        section.fragments.forEach((frag, fi) => {
            const fragIndices = placed
                .map((p, i) => frag.stepIds.has(p.step.id) ? i : -1)
                .filter(i => i >= 0);
            if (fragIndices.length === 0) return;

            const firstOcc = placed[fragIndices[0]];
            const lastOcc = placed[fragIndices[fragIndices.length - 1]];
            const lanes = fragIndices.map(i => placed[i].lane);
            const minLane = Math.min(...lanes);
            const maxLane = Math.max(...lanes);

            const fragY = firstOcc.y - FRAGMENT_PAD_TOP;
            const fragH = (lastOcc.y - firstOcc.y) + FRAGMENT_PAD_TOP + FRAGMENT_PAD_BOTTOM;
            const fragX = minLane * LANE_WIDTH - FRAGMENT_PAD_X;
            const fragW = (maxLane - minLane + 1) * LANE_WIDTH + 2 * FRAGMENT_PAD_X;

            let separators: number[] | undefined;
            let opGuards: (string | undefined)[] | undefined;
            if (frag.type === 'alt' && frag.operands && frag.operands.length > 1) {
                separators = [];
                opGuards = frag.operands.map(op => op.guard);
                for (let opIdx = 0; opIdx < frag.operands.length - 1; opIdx++) {
                    const next = frag.operands[opIdx + 1].stepIds;
                    const first = fragIndices.find(i => next.has(placed[i].step.id));
                    if (first !== undefined) separators.push(placed[first].y - FRAGMENT_PAD_TOP - fragY);
                }
            }

            nodes.push({
                id: `__fragment_${si}_${fi}`,
                type: 'seqFragment',
                position: { x: fragX, y: fragY },
                data: {
                    fragmentType: frag.type,
                    guard: frag.guard,
                    operandGuards: opGuards,
                    separators,
                },
                style: { width: fragW, height: fragH },
                draggable: false,
                selectable: false,
                zIndex: 0,
            });
        });
    });

    return { nodes, edges };
}
