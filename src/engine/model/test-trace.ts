/**
 * Transitive verification traceability: Test -> Function -> Requirement.
 *
 * Resolves both direct `verifiedBy` links and transitive chains where a
 * test element (`VerificationCase`, `TestWorkflow`, `TestScenario`, or
 * `TestStep`) exercises a `Function` (via `exercisesFunction` or native
 * `performs`, optionally through nested `composes`/`performsStep` children)
 * and that function satisfies a requirement (`satisfies` / `satisfiedBy`).
 */

export interface TraceableElement {
    id: string;
    shortId?: string;
    name: string;
    kind: string;
}

export interface TraceableRelationship {
    type: string;
    sourceId: string;
    targetId: string;
}

export interface TransitiveVerificationLink {
    testId: string;
    testName: string;
    testKind: string;
    requirementId: string;
    requirementName: string;
    viaFunctionId?: string;
    viaFunctionName?: string;
    mode: 'direct' | 'transitive';
}

export interface TransitiveVerificationResult {
    direct: TransitiveVerificationLink[];
    transitive: TransitiveVerificationLink[];
    byRequirement: Record<string, TransitiveVerificationLink[]>;
    byTest: Record<string, TransitiveVerificationLink[]>;
}

const TEST_KINDS = new Set([
    'VerificationCase',
    'ValidationCase',
    'TestWorkflow',
    'TestScenario',
    'TestStep',
]);

const FUNCTION_KINDS = new Set([
    'Function',
    'FunctionalFlow',
    'SystemFunction',
    'SoftwareFunction',
    'HardwareFunction',
    'OperationalActivity',
    'MemoFunction',
]);

const REQUIREMENT_KINDS = new Set([
    'Requirement',
    'SystemRequirement',
    'SoftwareRequirement',
    'HardwareRequirement',
    'SafetyRequirement',
    'SecurityRequirement',
    'PerformanceRequirement',
    'InterfaceRequirement',
    'UsabilityRequirement',
    'DesignInput',
    'FunctionalRequirement',
    'NonFunctionalRequirement',
    'RegulatoryRequirement',
    'Need',
]);

function normalizeType(type: string): string {
    return type.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
}

export function resolveTransitiveVerification(
    elements: readonly TraceableElement[],
    relationships: readonly TraceableRelationship[],
): TransitiveVerificationResult {
    const byId = new Map<string, TraceableElement>();
    for (const el of elements) byId.set(el.id, el);

    const childrenOf = new Map<string, string[]>();
    const exercisedBy = new Map<string, string[]>();
    const satisfiedByFunc = new Map<string, string[]>();
    const direct: TransitiveVerificationLink[] = [];
    const seen = new Set<string>();

    const push = (map: Map<string, string[]>, key: string, val: string) => {
        const list = map.get(key);
        if (list) list.push(val);
        else map.set(key, [val]);
    };

    for (const rel of relationships) {
        const t = normalizeType(rel.type);
        const src = byId.get(rel.sourceId);
        const tgt = byId.get(rel.targetId);
        if (!src || !tgt) continue;

        if (t === 'composes' || t === 'performsstep') {
            push(childrenOf, rel.sourceId, rel.targetId);
        } else if (t === 'exercisesfunction') {
            push(exercisedBy, rel.sourceId, rel.targetId);
        } else if (t === 'performs') {
            if (FUNCTION_KINDS.has(tgt.kind)) {
                push(exercisedBy, rel.sourceId, rel.targetId);
            } else if (TEST_KINDS.has(tgt.kind)) {
                push(childrenOf, rel.sourceId, rel.targetId);
            }
        } else if (t === 'satisfies') {
            // Function -> Requirement
            if (FUNCTION_KINDS.has(src.kind) && REQUIREMENT_KINDS.has(tgt.kind)) {
                push(satisfiedByFunc, rel.sourceId, rel.targetId);
            } else if (REQUIREMENT_KINDS.has(src.kind) && FUNCTION_KINDS.has(tgt.kind)) {
                push(satisfiedByFunc, rel.targetId, rel.sourceId);
            }
        } else if (t === 'satisfiedby') {
            if (REQUIREMENT_KINDS.has(src.kind) && FUNCTION_KINDS.has(tgt.kind)) {
                push(satisfiedByFunc, rel.targetId, rel.sourceId);
            }
        } else if (t === 'verifiedby' || t === 'verifies') {
            const testEl = TEST_KINDS.has(src.kind) ? src : TEST_KINDS.has(tgt.kind) ? tgt : undefined;
            const reqEl = REQUIREMENT_KINDS.has(tgt.kind) ? tgt : REQUIREMENT_KINDS.has(src.kind) ? src : undefined;
            if (testEl && reqEl) {
                const key = `direct:${testEl.id}:${reqEl.id}`;
                if (!seen.has(key)) {
                    seen.add(key);
                    direct.push({
                        testId: testEl.id,
                        testName: testEl.name,
                        testKind: testEl.kind,
                        requirementId: reqEl.id,
                        requirementName: reqEl.name,
                        mode: 'direct',
                    });
                }
            }
        }
    }

    const collectExercisedFunctions = (startId: string): string[] => {
        const visited = new Set<string>();
        const funcs = new Set<string>();
        const queue: string[] = [startId];
        while (queue.length > 0) {
            const cur = queue.shift()!;
            if (visited.has(cur)) continue;
            visited.add(cur);
            for (const fnId of exercisedBy.get(cur) ?? []) {
                funcs.add(fnId);
            }
            for (const childId of childrenOf.get(cur) ?? []) {
                if (!visited.has(childId)) queue.push(childId);
            }
        }
        return Array.from(funcs);
    };

    const transitive: TransitiveVerificationLink[] = [];
    for (const el of elements) {
        if (!TEST_KINDS.has(el.kind)) continue;
        const fnIds = collectExercisedFunctions(el.id);
        for (const fnId of fnIds) {
            const fnEl = byId.get(fnId);
            if (!fnEl) continue;
            for (const reqId of satisfiedByFunc.get(fnId) ?? []) {
                const reqEl = byId.get(reqId);
                if (!reqEl) continue;
                const key = `trans:${el.id}:${fnId}:${reqId}`;
                if (seen.has(key)) continue;
                seen.add(key);
                transitive.push({
                    testId: el.id,
                    testName: el.name,
                    testKind: el.kind,
                    requirementId: reqEl.id,
                    requirementName: reqEl.name,
                    viaFunctionId: fnEl.id,
                    viaFunctionName: fnEl.name,
                    mode: 'transitive',
                });
            }
        }
    }

    const byRequirement: Record<string, TransitiveVerificationLink[]> = {};
    const byTest: Record<string, TransitiveVerificationLink[]> = {};
    for (const link of [...direct, ...transitive]) {
        (byRequirement[link.requirementId] ??= []).push(link);
        (byTest[link.testId] ??= []).push(link);
    }

    return { direct, transitive, byRequirement, byTest };
}
