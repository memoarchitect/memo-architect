import { indexKinds, kindConformsTo, type MemoModelDTO } from '@engine/browser';
import { elementsOfKinds } from './pathways';

/** ISO 14971:2019, clauses 5–8. The method determines which kinds can be authored. */
const groups = [
    { label: 'Hazards and harms', kinds: ['SafetyRelatedCharacteristic', 'ReasonablyForeseeableMisuse', 'Hazard', 'HazardCause', 'SequenceOfEvents', 'HazardousSituation', 'Harm'] },
    { label: 'Risk estimates', kinds: ['RiskMatrix', 'Risk'] },
    { label: 'Controls', kinds: ['RiskControlMeasure'] },
    { label: 'Residual risk', kinds: ['ResidualRisk', 'Benefit', 'OverallResidualRiskEvaluation'] },
];

export function riskAnalysis(model: MemoModelDTO, workspace: string | null, allowed: readonly string[]) {
    const registry = indexKinds(model.registries?.kinds ?? []);
    const available = new Set(model.registries?.kinds.filter(k => !k.isAbstract).map(k => k.name));
    const items = elementsOfKinds(model, allowed, workspace);
    const links = new Map<string, Set<string>>();
    for (const { sourceId, targetId } of model.relationships) {
        for (const [from, to] of [[sourceId, targetId], [targetId, sourceId]]) {
            if (!model.elements[to]) continue;
            if (!links.has(from)) links.set(from, new Set());
            links.get(from)!.add(to);
        }
    }
    const other = allowed.filter(kind => available.has(kind) && !groups.some(group => group.kinds.includes(kind)));
    const stages = other.length ? [...groups, { label: 'Other analyses', kinds: other }] : groups;
    return stages.map(({ label, kinds }) => ({
        label,
        kinds: kinds.filter(kind => allowed.includes(kind) && available.has(kind)),
        rows: items.filter(item => kinds.some(kind => kindConformsTo(item.kind, kind, registry))
            && (!kinds.includes('Risk') || !kindConformsTo(item.kind, 'ResidualRisk', registry)))
            .map(element => ({
                element,
                estimate: ['severityEstimate', 'probabilityEstimate', 'riskLevel', 'acceptability', 'verificationStatus']
                    .map(key => element.attributes?.[key]?.split('::').pop()).filter(Boolean).join(' · '),
                related: Array.from(links.get(element.id) ?? [], id => model.elements[id]),
            })),
    }));
}
