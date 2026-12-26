// ─── Safety & Risk Operations Workbench (/risk) ──────────────────────────────
//
// Dedicated ISO 14971 / ISO TR 24971 risk management workbench composed over
// Layer 2 widgets (useSystemScopedElements, FilterWorkbenchBar, KpiStrip,
// ModelExplorerList, ModelSheetTable, ModelMatrixWidget, assignToComponent):
//   - System Hazard Analysis (SHA): Hazard → Situation → Harm → Risk → Controls
//   - HW dFMEA, SW dFMEA, pFMEA: Segregated design & process failure modes
//   - Use-Related Risk (uFMEA / UEIP) & Clinical Risk / Harms
//   - Shared Libraries (Hazards, Hazardous Situations, Harms, Risk Controls, Items/Units)
//   - Live ISO 14971 Severity × Probability Risk Matrix
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { indexKinds, kindConformsTo, type MemoElement } from '@engine/browser';
import { useModelStore, getRegistries, getRelationshipsForElement } from '../store/model-store';
import { useSystemScopedElements } from '../hooks/useSystemScopedElements';
import { FilterWorkbenchBar, filtered, type ElementFilter } from '../components/widgets/FilterWorkbenchBar';
import { ModelExplorerList } from '../components/widgets/ModelExplorerList';
import { assignToComponent } from '../components/widgets/ElementInspector';
import { ModelSheetTable, type ModelColumn } from '../components/widgets/ModelSheetTable';
import { ModelMatrixWidget, type RiskStage } from '../components/widgets/ModelMatrixWidget';
import { KpiStrip, type Kpi } from '../components/ui-core';
import { PageEmpty, PageFrame, PageSection } from '../components/ui/PageFrame';
import { Segmented } from '../components/ui/Controls';
import { TableLink } from '../components/TileViews';
import { ElementRelationships } from '../components/element-profile/ElementRelationships';
import { ElementAttributes } from './ElementAttributes';
import { NewElementForm } from './NewElementForm';
import { SystemDocuments } from './SystemDocuments';
import { useNavigation } from '../navigation/use-navigation';
import { elementColor } from '../lib/element-colors';
import { ontologyKindOf } from '../lib/element-presentation';
import { ontologyLabel } from '../lib/ontology-labels';
import { inSystem } from '../lib/system-scope';
import { elementUrl } from '../router';
import { COLOR, FONT } from '../styles/tokens';

const RISK_TABS = ['sha', 'hw-dfmea', 'sw-dfmea', 'pfmea', 'ufmea', 'clinical', 'libraries', 'matrix', 'documents'] as const;
type RiskTab = typeof RISK_TABS[number];
type LibrarySubTab = 'hazards' | 'situations' | 'harms' | 'controls' | 'items-units';
type RiskLayout = 'explorer' | 'table';
type InspectorTab = 'chain' | 'properties' | 'relations';

const RISK_ROOT_KINDS = [
    'Risk', 'Hazard', 'Harm', 'HazardousSituation', 'SequenceOfEvents', 'RiskControlMeasure',
    'RiskMatrix', 'ResidualRisk', 'OverallResidualRiskEvaluation', 'Benefit',
    'FailureMode', 'FailureCause', 'FailureEffect', 'FaultTreeNode',
    'UseError', 'ReasonablyForeseeableMisuse', 'SafetyRelatedCharacteristic',
    'PostMarketSurveillance', 'RiskAnalysisAdverseEvent', 'RiskAnalysisClinicalStudyHazard',
] as const;

function cleanEnum(val: unknown): string {
    if (val === undefined || val === null) return '';
    return String(val).split('::').pop()?.trim() ?? '';
}

function niceEnum(val: unknown): string {
    const raw = cleanEnum(val);
    if (!raw) return '—';
    return raw.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase()).trim();
}

function acceptabilityTone(val: unknown): { label: string; bg: string; fg: string; border: string } {
    const raw = cleanEnum(val).toLowerCase();
    if (raw.includes('unacceptable') || raw.includes('intolerable') || raw.includes('high')) {
        return { label: 'Unacceptable', bg: '#FEF2F2', fg: '#B42318', border: '#FECACA' };
    }
    if (raw.includes('alarp') || raw.includes('medium') || raw.includes('moderate') || raw.includes('conditional')) {
        return { label: 'ALARP', bg: '#FFFBEB', fg: '#B45309', border: '#FDE68A' };
    }
    if (raw.includes('acceptable') || raw.includes('low')) {
        return { label: 'Acceptable', bg: '#ECFDF5', fg: '#047857', border: '#A7F3D0' };
    }
    return { label: raw ? niceEnum(raw) : 'Unscored', bg: '#F1F5F9', fg: '#475569', border: '#CBD5E1' };
}

function classifyFailureMode(el: MemoElement, linkedElements: MemoElement[]): 'hw-dfmea' | 'sw-dfmea' | 'pfmea' | 'ufmea' {
    const explicit = cleanEnum(el.attributes?.fmeaKind ?? el.attributes?.fmeaType ?? el.attributes?.analysisType).toLowerCase();
    if (explicit.includes('process') || explicit === 'pfmea') return 'pfmea';
    if (explicit.includes('use') || explicit.includes('usability') || explicit === 'ufmea') return 'ufmea';
    if (explicit.includes('software') || explicit.includes('soup') || explicit === 'sfmea' || explicit === 'swdfmea') return 'sw-dfmea';
    if (explicit.includes('hardware') || explicit === 'dfmea' || explicit === 'hwdfmea') return 'hw-dfmea';

    const text = `${el.package ?? ''} ${el.file ?? ''} ${el.attributes?.sourceReference ?? ''} ${el.name}`.toLowerCase();
    if (text.includes('pfmea') || text.includes('process_fmea') || text.includes('manufacturing')) return 'pfmea';
    if (text.includes('ufmea') || text.includes('use_error') || text.includes('usability') || text.includes('ueip')) return 'ufmea';
    if (text.includes('soup') || text.includes('sw_fmea') || text.includes('sw_dfmea') || text.includes('software_fmea') || text.includes('firmware')) return 'sw-dfmea';

    const hasSwLink = linkedElements.some(x =>
        (x.layer ?? '').toLowerCase() === 'software' || /Software|Soup|Firmware|Module|Process|Node/i.test(x.kind),
    );
    const hasHwLink = linkedElements.some(x =>
        (x.layer ?? '').toLowerCase() === 'hardware' || /Hardware|Physical|Board|Assembly|Cable|Connector|Electrical/i.test(x.kind),
    );
    if (hasSwLink && !hasHwLink) return 'sw-dfmea';
    return 'hw-dfmea';
}

function isUseRelatedRisk(el: MemoElement, registry: ReturnType<typeof indexKinds>): boolean {
    if (
        kindConformsTo(el.kind, 'UseError', registry)
        || kindConformsTo(el.kind, 'ReasonablyForeseeableMisuse', registry)
        || /UseError|UseRelated|Usability|Misuse|CriticalTask/i.test(el.kind)
    ) return true;
    const text = `${el.attributes?.sourceReference ?? ''} ${el.name} ${el.doc ?? ''}`.toLowerCase();
    return /\b(use error|usability|ueip|ufmea|misuse|operator error|user error|labeling|ifu)\b/.test(text);
}

function isClinicalItem(el: MemoElement, registry: ReturnType<typeof indexKinds>): boolean {
    return (
        kindConformsTo(el.kind, 'Harm', registry)
        || kindConformsTo(el.kind, 'RiskAnalysisAdverseEvent', registry)
        || kindConformsTo(el.kind, 'PostMarketSurveillance', registry)
        || kindConformsTo(el.kind, 'Benefit', registry)
        || kindConformsTo(el.kind, 'RiskAnalysisClinicalStudyHazard', registry)
        || kindConformsTo(el.kind, 'OverallResidualRiskEvaluation', registry)
        || /Harm|AdverseEvent|PostMarket|BenefitRisk|ClinicalBenefit|OverallResidual/i.test(el.kind)
    );
}

export function RiskOperationsPage({ view }: { view?: string }) {
    const model = useModelStore(s => s.model);
    const connected = useModelStore(s => s.connected);
    const pinned = useModelStore(s => s.pinned);
    const createRelationship = useModelStore(s => s.createRelationship);
    const navigate = useNavigate();

    const scope = useSystemScopedElements({
        scope: 'concrete-system',
        kinds: RISK_ROOT_KINDS,
        includeShared: true,
        defaultToMostPopulated: true,
    });

    const { show } = useNavigation();
    const [localTab, setLocalTab] = useState<RiskTab>('sha');
    const activeTab = view !== undefined ? (RISK_TABS.find(tab => tab === view) ?? 'sha') : localTab;
    const setActiveTab = (tab: RiskTab) => {
        setLocalTab(tab);
        show({ type: 'risk', ...(tab === 'sha' ? {} : { view: tab }) });
    };
    const [librarySubTab, setLibrarySubTab] = useState<LibrarySubTab>('hazards');
    const [layout, setLayout] = useState<RiskLayout>('explorer');
    const [statusFilter, setStatusFilter] = useState<string | undefined>(undefined);
    const [search, setSearch] = useState('');
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [inspectorTab, setInspectorTab] = useState<InspectorTab>('chain');
    const [matrixMode, setMatrixMode] = useState<RiskStage>('residual');
    const [addingLibraryKind, setAddingLibraryKind] = useState<string | null>(null);
    const [assigningComponent, setAssigningComponent] = useState(false);
    const [assignBusy, setAssignBusy] = useState(false);
    const [assignStatus, setAssignStatus] = useState<string | null>(null);

    const writable = connected && !pinned;

    // Include any safety-layer elements in the active concrete system (even custom sub-kinds).
    const data = useMemo(() => {
        if (!model) {
            return {
                allRiskElements: [] as MemoElement[],
                shaRisks: [] as MemoElement[],
                hwFmea: [] as MemoElement[],
                swFmea: [] as MemoElement[],
                pFmea: [] as MemoElement[],
                uFmea: [] as MemoElement[],
                clinicalItems: [] as MemoElement[],
                hazards: [] as MemoElement[],
                situations: [] as MemoElement[],
                harms: [] as MemoElement[],
                controls: [] as MemoElement[],
                analyzedItems: [] as MemoElement[],
                linkedById: new Map<string, { relType: string; dir: 'out' | 'in'; el: MemoElement }[]>(),
                mitigationsById: new Map<string, MemoElement[]>(),
                hazardsById: new Map<string, MemoElement[]>(),
                harmsById: new Map<string, MemoElement[]>(),
            };
        }
        const registry = indexKinds(model.registries?.kinds ?? []);
        const inActive = scope.systemId ? inSystem(model, scope.systemId, { includeShared: true }) : () => true;
        const knownIds = new Set(scope.elements.map(e => e.id));
        const extras = Object.values(model.elements).filter(el =>
            !el.isDefinition
            && !knownIds.has(el.id)
            && (el.layer === 'safety' || /Hazard|Harm|Risk|FailureMode|FailureCause|Fmea|FaultTree|UseError|Misuse|AdverseEvent|PostMarket|BenefitRisk/i.test(el.kind))
            && inActive(el),
        );
        const allRiskElements = [...scope.elements, ...extras]
            .sort((a, b) => (a.shortId ?? a.name).localeCompare(b.shortId ?? b.name, undefined, { numeric: true }));
        const inScopeIds = new Set(allRiskElements.map(e => e.id));

        const linkedById = new Map<string, { relType: string; dir: 'out' | 'in'; el: MemoElement }[]>();
        const mitigationsById = new Map<string, MemoElement[]>();
        const hazardsById = new Map<string, MemoElement[]>();
        const harmsById = new Map<string, MemoElement[]>();

        const pushUnique = (map: Map<string, MemoElement[]>, key: string, target: MemoElement) => {
            const list = map.get(key) ?? [];
            if (!list.some(x => x.id === target.id)) list.push(target);
            map.set(key, list);
        };

        for (const rel of model.relationships) {
            const srcIn = inScopeIds.has(rel.sourceId);
            const tgtIn = inScopeIds.has(rel.targetId);
            if (!srcIn && !tgtIn) continue;
            const src = model.elements[rel.sourceId];
            const tgt = model.elements[rel.targetId];
            if (!src || !tgt) continue;
            if (srcIn) {
                const list = linkedById.get(src.id) ?? [];
                list.push({ relType: rel.type, dir: 'out', el: tgt });
                linkedById.set(src.id, list);
            }
            if (tgtIn) {
                const list = linkedById.get(tgt.id) ?? [];
                list.push({ relType: rel.type, dir: 'in', el: src });
                linkedById.set(tgt.id, list);
            }
            const t = rel.type.toLowerCase();
            if (t === 'mitigates' || t === 'reduces' || t === 'controls') {
                if (tgtIn) pushUnique(mitigationsById, tgt.id, src);
                if (srcIn) pushUnique(mitigationsById, src.id, tgt);
            } else if (t === 'derivesfrom') {
                if (srcIn && (kindConformsTo(tgt.kind, 'Requirement', registry) || kindConformsTo(tgt.kind, 'RiskControlMeasure', registry))) {
                    pushUnique(mitigationsById, src.id, tgt);
                }
                if (tgtIn && (kindConformsTo(src.kind, 'Requirement', registry) || kindConformsTo(src.kind, 'RiskControlMeasure', registry))) {
                    pushUnique(mitigationsById, tgt.id, src);
                }
            }
            if (t === 'estimatedfor' || t === 'leadstoharm' || t === 'tracesrisk' || t === 'causes') {
                if (srcIn && kindConformsTo(tgt.kind, 'Hazard', registry)) pushUnique(hazardsById, src.id, tgt);
                if (tgtIn && kindConformsTo(src.kind, 'Hazard', registry)) pushUnique(hazardsById, tgt.id, src);
                if (srcIn && kindConformsTo(tgt.kind, 'Harm', registry)) pushUnique(harmsById, src.id, tgt);
                if (tgtIn && kindConformsTo(src.kind, 'Harm', registry)) pushUnique(harmsById, tgt.id, src);
            }
        }

        const shaRisks: MemoElement[] = [];
        const hwFmea: MemoElement[] = [];
        const swFmea: MemoElement[] = [];
        const pFmea: MemoElement[] = [];
        const uFmea: MemoElement[] = [];
        const clinicalItems: MemoElement[] = [];
        const hazards: MemoElement[] = [];
        const situations: MemoElement[] = [];
        const harms: MemoElement[] = [];
        const controls: MemoElement[] = [];
        const analyzedItemsMap = new Map<string, MemoElement>();

        for (const el of allRiskElements) {
            if (kindConformsTo(el.kind, 'RiskMatrix', registry)) continue;
            if (kindConformsTo(el.kind, 'Hazard', registry)) hazards.push(el);
            if (kindConformsTo(el.kind, 'HazardousSituation', registry) || kindConformsTo(el.kind, 'SequenceOfEvents', registry)) situations.push(el);
            if (kindConformsTo(el.kind, 'Harm', registry)) harms.push(el);
            if (kindConformsTo(el.kind, 'RiskControlMeasure', registry)) controls.push(el);

            if (kindConformsTo(el.kind, 'Risk', registry) || kindConformsTo(el.kind, 'HazardousSituation', registry)) {
                shaRisks.push(el);
                if (isUseRelatedRisk(el, registry)) uFmea.push(el);
                continue;
            }
            if (kindConformsTo(el.kind, 'FailureMode', registry) || /FailureMode|FmeaItem/i.test(el.kind)) {
                const linked = (linkedById.get(el.id) ?? []).map(x => x.el);
                for (const target of linked) {
                    if (/(Software|Hardware|Physical|Soup|Ots|Function|Component|Module|Unit|Assembly|Subsystem)/i.test(target.kind)) {
                        analyzedItemsMap.set(target.id, target);
                    }
                }
                const bucket = classifyFailureMode(el, linked);
                if (bucket === 'hw-dfmea') hwFmea.push(el);
                else if (bucket === 'sw-dfmea') swFmea.push(el);
                else if (bucket === 'pfmea') pFmea.push(el);
                else uFmea.push(el);
                continue;
            }
            if (isUseRelatedRisk(el, registry)) uFmea.push(el);
            if (isClinicalItem(el, registry)) clinicalItems.push(el);
        }

        const analyzedItems = [...analyzedItemsMap.values()]
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

        return {
            allRiskElements, shaRisks, hwFmea, swFmea, pFmea, uFmea, clinicalItems,
            hazards, situations, harms, controls, analyzedItems, linkedById, mitigationsById, hazardsById, harmsById,
        };
    }, [model, scope.elements, scope.systemId]);

    const openProfile = (el: MemoElement) => {
        useModelStore.getState().selectElement(el.id);
        useModelStore.getState().setActiveMode('catalog');
        useModelStore.getState().setActiveView({ type: 'element-detail', elementId: el.id });
        navigate(elementUrl(el));
    };

    const tabBaseItems =
        activeTab === 'sha' ? data.shaRisks :
        activeTab === 'hw-dfmea' ? data.hwFmea :
        activeTab === 'sw-dfmea' ? data.swFmea :
        activeTab === 'pfmea' ? data.pFmea :
        activeTab === 'ufmea' ? data.uFmea :
        activeTab === 'clinical' ? data.clinicalItems :
        data.hazards;

    const statusFilters: ElementFilter[] = useMemo(() => [
        { id: 'unmitigated', label: 'Unmitigated', test: el => (data.mitigationsById.get(el.id)?.length ?? 0) === 0 },
        {
            id: 'elevated',
            label: 'ALARP / Unacceptable',
            test: el => {
                const acc = cleanEnum(el.attributes?.acceptability).toLowerCase();
                const ram = Number(el.attributes?.ram ?? el.attributes?.rpn ?? 0);
                return acc.includes('unacceptable') || acc.includes('alarp') || ram >= 6;
            },
        },
        {
            id: 'benefit-risk',
            label: 'Benefit-Risk Req.',
            test: el => String(el.attributes?.residualBenefitRiskRequired ?? '').toLowerCase() === 'true',
        },
    ], [data.mitigationsById]);

    const currentItems = useMemo(() => {
        const q = search.trim().toLowerCase();
        return filtered(tabBaseItems, statusFilters, statusFilter).filter(el => {
            if (!q) return true;
            const hay = [
                el.shortId, el.attributes?.providedId, el.name, el.kind, el.doc,
                el.attributes?.effect, el.attributes?.clinicalImpact, el.attributes?.sourceReference,
                ...(data.hazardsById.get(el.id) ?? []).map(h => h.name),
                ...(data.harmsById.get(el.id) ?? []).map(h => `${h.name} ${h.attributes?.clinicalImpact ?? ''}`),
            ].filter(Boolean).join(' ').toLowerCase();
            return hay.includes(q);
        });
    }, [tabBaseItems, statusFilters, statusFilter, search, data.hazardsById, data.harmsById]);

    const assignableComponents = useMemo(() => {
        if (!model) return [] as MemoElement[];
        const inActive = scope.systemId ? inSystem(model, scope.systemId, { includeShared: true }) : () => true;
        return Object.values(model.elements)
            .filter(el => {
                if (el.isDefinition) return false;
                if (el.construct === 'package' || el.construct === 'port' || el.construct === 'requirement') return false;
                const isComp = el.layer === 'hardware' || el.layer === 'software' || el.layer === 'logical'
                    || /(System|Subsystem|Component|Module|Assembly|Board|Node|Unit|Soup|Ots|UIElement)/i.test(el.kind);
                return isComp && inActive(el);
            })
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    }, [model, scope.systemId]);

    const handleAssignToComponent = async (riskEl: MemoElement, componentId: string) => {
        if (!model) return;
        setAssignBusy(true);
        setAssignStatus(null);
        const action = assignToComponent(model, riskEl, assignableComponents);
        const [sourceId, targetId] = action.direction === 'outgoing' ? [riskEl.id, componentId] : [componentId, riskEl.id];
        const outcome = await createRelationship({
            type: action.type,
            sourceId,
            targetId,
            direction: action.direction,
            selectedElementId: riskEl.id,
        });
        setAssignBusy(false);
        if (outcome.success) {
            setAssigningComponent(false);
            setAssignStatus('Assigned to component.');
        } else {
            setAssignStatus(outcome.error ?? 'Could not assign to component.');
        }
    };

    const renderMitigations = (el: MemoElement) => {
        const mits = data.mitigationsById.get(el.id) ?? [];
        if (mits.length === 0) return <span style={{ color: '#B42318', fontWeight: 600 }}>None</span>;
        return (
            <div style={{ display: 'grid', gap: 2 }}>
                {mits.slice(0, 4).map(m => (
                    <div key={m.id}><TableLink onOpen={() => openProfile(m)}>{String(m.attributes?.providedId ?? m.shortId ?? '')} {m.name}</TableLink></div>
                ))}
                {mits.length > 4 && <span style={{ color: COLOR.muted }}>+{mits.length - 4} more</span>}
            </div>
        );
    };

    const sheetColumns: ModelColumn[] = useMemo(() => {
        const idCol = (label: string): ModelColumn => ({
            id: 'id',
            label,
            width: 92,
            value: el => String(el.attributes?.providedId ?? el.shortId ?? '—'),
        });
        const openInExplorer = (el: MemoElement) => (
            <button type="button" className="uc-link" onClick={() => { setSelectedId(el.id); setLayout('explorer'); }}>
                {el.name}
            </button>
        );
        if (activeTab === 'hw-dfmea' || activeTab === 'sw-dfmea' || activeTab === 'pfmea') {
            return [
                idCol('ID'),
                {
                    id: 'item',
                    label: 'Item / Unit',
                    width: 135,
                    value: el => {
                        const found = (data.linkedById.get(el.id) ?? []).map(x => x.el)
                            .find(x => /(Software|Hardware|Physical|Soup|Ots|Function|Component|Module|Unit|Assembly|Subsystem)/i.test(x.kind));
                        return found?.name ?? '—';
                    },
                    render: el => {
                        const found = (data.linkedById.get(el.id) ?? []).map(x => x.el)
                            .find(x => /(Software|Hardware|Physical|Soup|Ots|Function|Component|Module|Unit|Assembly|Subsystem)/i.test(x.kind));
                        return found ? <TableLink onOpen={() => openProfile(found)}>{found.name}</TableLink> : '—';
                    },
                },
                { id: 'name', label: 'Failure Mode', width: 190, value: el => el.name, render: openInExplorer },
                { id: 'effect', label: 'Failure Effect', width: 190, value: el => String(el.attributes?.effect ?? el.doc ?? '—') },
                { id: 'hazard', label: 'Hazard', width: 140, value: el => data.hazardsById.get(el.id)?.[0]?.name ?? '—' },
                { group: 'Initial', id: 'initSev', label: 'Sev', width: 52, value: el => niceEnum(el.attributes?.severityRating ?? el.attributes?.severityEstimate) },
                { group: 'Initial', id: 'initOcc', label: 'Occ', width: 52, value: el => niceEnum(el.attributes?.occurrenceRating ?? el.attributes?.probability) },
                { group: 'Initial', id: 'rbm', label: 'RBM', width: 48, value: el => el.attributes?.rbm ? String(el.attributes.rbm) : '—' },
                { id: 'controls', label: 'Risk Control Measures', width: 210, value: el => (data.mitigationsById.get(el.id) ?? []).map(m => m.name).join('; ') || 'None', render: renderMitigations },
                { group: 'Residual', id: 'resSev', label: 'Sev', width: 52, value: el => niceEnum(el.attributes?.residualSeverityRating ?? el.attributes?.residualSeverityEstimate) },
                { group: 'Residual', id: 'resOcc', label: 'Occ', width: 52, value: el => niceEnum(el.attributes?.residualOccurrenceRating ?? el.attributes?.residualProbabilityEstimate) },
                { group: 'Residual', id: 'ram', label: 'RAM', width: 48, value: el => el.attributes?.ram ? String(el.attributes.ram) : '—' },
                { id: 'rpn', label: 'RPN', width: 55, value: el => el.attributes?.rpn ? String(el.attributes.rpn) : '—' },
            ];
        }
        if (activeTab === 'clinical') {
            return [
                idCol('ID'),
                { id: 'name', label: 'Harm / Clinical Event', value: el => el.name, render: openInExplorer },
                { id: 'impact', label: 'Clinical Impact', value: el => String(el.attributes?.clinicalImpact ?? el.doc ?? '—') },
                { id: 'severity', label: 'Severity', width: 110, value: el => niceEnum(el.attributes?.severity ?? el.attributes?.severityEstimate) },
            ];
        }
        return [
            idCol('Risk ID'),
            {
                id: 'hazard',
                label: 'Hazard',
                width: 140,
                value: el => data.hazardsById.get(el.id)?.[0]?.name ?? '—',
                render: el => {
                    const hz = data.hazardsById.get(el.id)?.[0];
                    return hz ? <TableLink onOpen={() => openProfile(hz)}>{hz.name}</TableLink> : '—';
                },
            },
            { id: 'name', label: 'Hazardous Situation / Risk', width: 200, value: el => el.name, render: openInExplorer },
            {
                id: 'harm',
                label: 'Harm',
                width: 165,
                value: el => {
                    const hm = data.harmsById.get(el.id)?.[0];
                    return hm ? String(hm.attributes?.clinicalImpact ?? hm.name) : '—';
                },
            },
            { group: 'Initial', id: 'initSev', label: 'Sev', width: 62, value: el => niceEnum(el.attributes?.severityEstimate) },
            { group: 'Initial', id: 'initProb', label: 'Prob', width: 66, value: el => niceEnum(el.attributes?.probabilityEstimate) },
            { group: 'Initial', id: 'rbm', label: 'RBM', width: 46, value: el => el.attributes?.rbm ? String(el.attributes.rbm) : '—' },
            { id: 'controls', label: 'Risk Controls / Mitigations', width: 215, value: el => (data.mitigationsById.get(el.id) ?? []).map(m => m.name).join('; ') || 'None', render: renderMitigations },
            { group: 'Residual', id: 'resSev', label: 'Sev', width: 62, value: el => niceEnum(el.attributes?.residualSeverityEstimate) },
            { group: 'Residual', id: 'resProb', label: 'Prob', width: 66, value: el => niceEnum(el.attributes?.residualProbabilityEstimate) },
            { group: 'Residual', id: 'ram', label: 'RAM', width: 46, value: el => el.attributes?.ram ? String(el.attributes.ram) : '—' },
            {
                id: 'acceptability',
                label: 'Acceptability',
                width: 98,
                value: el => acceptabilityTone(el.attributes?.acceptability).label,
                render: el => {
                    const acc = acceptabilityTone(el.attributes?.acceptability);
                    return (
                        <span style={{
                            display: 'inline-block', padding: '2px 7px', borderRadius: 999,
                            fontSize: 11, fontWeight: 600, background: acc.bg, color: acc.fg, border: `1px solid ${acc.border}`,
                        }}>
                            {acc.label}
                        </span>
                    );
                },
            },
            { id: 'basis', label: 'AFAP / Benefit-Risk', width: 200, value: el => el.attributes?.estimationBasis ? String(el.attributes.estimationBasis).slice(0, 140) : '—' },
        ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeTab, data]);

    if (!model) return <p role="status" style={{ padding: 24 }}>Loading risk operations…</p>;

    const registries = getRegistries(model);
    const documents = activeTab === 'documents';

    const inspectedEl = currentItems.find(e => e.id === selectedId)
        ?? (selectedId ? model.elements[selectedId] : undefined)
        ?? currentItems[0]
        ?? null;

    const kpis: Kpi[] = [
        { id: 'libraries', label: 'Hazards', value: data.hazards.length, tone: 'bad' },
        { id: 'sha', label: 'Risk estimates (SHA)', value: data.shaRisks.length, tone: 'warn' },
        { id: 'hw-dfmea', label: 'HW dFMEA', value: data.hwFmea.length, tone: 'warn' },
        { id: 'sw-dfmea', label: 'SW dFMEA', value: data.swFmea.length, tone: 'good' },
        { id: 'ufmea', label: 'Use-related (UEIP)', value: data.uFmea.length },
        { id: 'clinical', label: 'Clinical / Harms', value: data.clinicalItems.length },
    ];

    const addKindForTab =
        activeTab === 'sha' ? 'Risk' :
        activeTab === 'hw-dfmea' || activeTab === 'sw-dfmea' || activeTab === 'pfmea' ? 'FailureMode' :
        activeTab === 'ufmea' ? 'UseError' :
        activeTab === 'clinical' ? 'Harm' : 'Hazard';

    const libraryTotalCount = data.hazards.length + data.situations.length + data.harms.length + data.controls.length + data.analyzedItems.length;

    const libraryColumns: ModelColumn[] = (() => {
        const idCol: ModelColumn = { id: 'id', label: 'ID', width: 105, value: el => String(el.attributes?.providedId ?? el.shortId ?? '—') };
        const nameLabel =
            librarySubTab === 'hazards' ? 'Hazard' :
            librarySubTab === 'situations' ? 'Hazardous Situation / Scenario' :
            librarySubTab === 'harms' ? 'Harm' :
            librarySubTab === 'items-units' ? 'Item / Unit / Functionality' : 'Risk Control';
        const nameCol: ModelColumn = {
            id: 'name',
            label: nameLabel,
            value: el => el.name,
            render: el => <TableLink onOpen={() => openProfile(el)}>{el.name}</TableLink>,
        };
        // Count ALL relationships in model.relationships touching this element (fixes non-risk items showing 0).
        const linksCol: ModelColumn = {
            id: 'links',
            label: 'Links',
            width: 95,
            value: el => getRelationshipsForElement(model, el.id).length,
        };
        if (librarySubTab === 'harms') {
            return [
                idCol, nameCol,
                { id: 'impact', label: 'Clinical Impact', value: el => String(el.attributes?.clinicalImpact ?? el.doc ?? '—') },
                { id: 'severity', label: 'Severity', width: 110, value: el => niceEnum(el.attributes?.severity) },
                linksCol,
            ];
        }
        if (librarySubTab === 'hazards') {
            return [
                idCol, nameCol,
                {
                    id: 'mitigations',
                    label: 'Mitigations',
                    width: 150,
                    value: el => {
                        const mits = data.mitigationsById.get(el.id) ?? [];
                        return mits.length ? `${mits.length} control${mits.length === 1 ? '' : 's'}` : 'Unmitigated';
                    },
                    render: el => {
                        const mits = data.mitigationsById.get(el.id) ?? [];
                        return (
                            <span style={{ fontWeight: 600, color: mits.length ? '#047857' : '#B42318' }}>
                                {mits.length ? `${mits.length} control${mits.length === 1 ? '' : 's'}` : 'Unmitigated'}
                            </span>
                        );
                    },
                },
                linksCol,
            ];
        }
        if (librarySubTab === 'situations') {
            return [
                idCol, nameCol,
                {
                    id: 'harms',
                    label: 'Linked Harms / Risks',
                    value: el => {
                        const hm = data.harmsById.get(el.id) ?? [];
                        return hm.length ? hm.map(h => String(h.attributes?.clinicalImpact ?? h.name)).join('; ') : (el.doc || '—');
                    },
                },
                linksCol,
            ];
        }
        if (librarySubTab === 'items-units') {
            return [
                idCol, nameCol,
                {
                    id: 'type',
                    label: 'Type',
                    width: 150,
                    value: el => ontologyLabel(model.registries, ontologyKindOf(model, registries, el.kind) || el.kind),
                },
                {
                    id: 'safetyClass',
                    label: 'Safety Class',
                    width: 110,
                    value: el => niceEnum(el.attributes?.safetyClass ?? el.attributes?.softwareSafetyClass),
                },
                linksCol,
            ];
        }
        return [
            idCol, nameCol,
            {
                id: 'controlType',
                label: 'Control Type / Description',
                value: el => `${niceEnum(el.attributes?.controlType ?? el.attributes?.controlMeasureKind)}${el.doc ? ` · ${el.doc}` : ''}`,
            },
            linksCol,
        ];
    })();

    const hazardLibraryColumns: ModelColumn[] = [
        { id: 'id', label: 'ID', width: 100, value: el => String(el.attributes?.providedId ?? el.shortId ?? '—') },
        { id: 'name', label: 'Hazard', value: el => el.name, render: el => <TableLink onOpen={() => openProfile(el)}>{el.name}</TableLink> },
        {
            id: 'mitigations',
            label: 'Mitigations',
            width: 140,
            value: el => {
                const mits = data.mitigationsById.get(el.id) ?? [];
                return mits.length ? `${mits.length} control${mits.length === 1 ? '' : 's'}` : 'Unmitigated';
            },
            render: el => {
                const mits = data.mitigationsById.get(el.id) ?? [];
                return (
                    <span style={{ fontWeight: 600, color: mits.length ? '#047857' : '#B42318' }}>
                        {mits.length ? `${mits.length} control${mits.length === 1 ? '' : 's'}` : 'Unmitigated'}
                    </span>
                );
            },
        },
    ];

    return (
        <div data-testid="risk-page" style={{ display: 'contents' }}>
            <PageFrame
                wide
                title="Safety & Risk Operations"
                tone={3}
                about="ISO 14971 & ISO/TR 24971 risk management workbench: segregated System Hazard Analysis, HW/SW dFMEA, pFMEA, Use-Related Risk (UEIP), Clinical & Benefit-Risk, and live Risk Matrix."
                tools={
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, width: '100%' }}>
                        <Segmented
                            label="Risk analysis discipline"
                            wrap
                            options={[
                                { value: 'sha' as RiskTab, label: `Hazard Analysis (${data.shaRisks.length})` },
                                { value: 'hw-dfmea' as RiskTab, label: `HW dFMEA (${data.hwFmea.length})` },
                                { value: 'sw-dfmea' as RiskTab, label: `SW dFMEA (${data.swFmea.length})` },
                                { value: 'pfmea' as RiskTab, label: `pFMEA (${data.pFmea.length})` },
                                { value: 'ufmea' as RiskTab, label: `Use / UEIP (${data.uFmea.length})` },
                                { value: 'clinical' as RiskTab, label: `Clinical / Harms (${data.clinicalItems.length})` },
                                { value: 'libraries' as RiskTab, label: `Libraries (${libraryTotalCount})` },
                                { value: 'matrix' as RiskTab, label: 'Risk Matrix' },
                                { value: 'documents' as RiskTab, label: 'Documents' },
                            ]}
                            value={activeTab}
                            onChange={next => { setActiveTab(next); setSelectedId(null); }}
                        />

                        <FilterWorkbenchBar
                            label="Risk filters"
                            scope={{
                                ...scope,
                                elements: tabBaseItems,
                                setSystem: id => { scope.setSystem(id); setSelectedId(null); },
                            }}
                            search={{ value: search, onChange: setSearch, placeholder: documents ? 'Find in documents…' : 'Filter by ID, hazard, failure mode, harm, effect…' }}
                            filters={documents ? [] : statusFilters}
                            filter={statusFilter}
                            onFilter={documents ? undefined : setStatusFilter}
                            view={!documents && activeTab !== 'matrix' && activeTab !== 'libraries' ? {
                                value: layout,
                                onChange: v => setLayout(v as RiskLayout),
                                views: ['explorer', 'table'] as const,
                                labels: { explorer: 'Explorer', table: 'Sheet' },
                            } : undefined}
                            add={documents ? [] : [{
                                label: `+ Add ${addKindForTab.replace(/([A-Z])/g, ' $1').trim().toLowerCase()}`,
                                kinds: [addKindForTab],
                            }]}
                            onAdded={id => setSelectedId(id)}
                        />

                        {!documents && <KpiStrip
                            label="Risk summary"
                            items={kpis}
                            selected={activeTab}
                            onOpen={id => { setActiveTab(id as RiskTab); setSelectedId(null); }}
                        />}
                    </div>
                }
            >
                {addingLibraryKind && (
                    <div style={{ marginBottom: 16 }}>
                        <NewElementForm
                            model={model}
                            kinds={[addingLibraryKind]}
                            addLabel={`Add ${addingLibraryKind}`}
                            inside={scope.systemId}
                            initiallyOpen
                            onCreated={() => setAddingLibraryKind(null)}
                            onCancel={() => setAddingLibraryKind(null)}
                        />
                    </div>
                )}

                {documents ? (
                    <SystemDocuments discipline="disciplineSafetyRisk" systemId={scope.systemId} term={search.trim().toLowerCase()} />
                ) : activeTab === 'libraries' ? (() => {
                    const q = search.trim().toLowerCase();
                    const filterLib = (list: MemoElement[]) => !q ? list : list.filter(el =>
                        [el.shortId, el.attributes?.providedId, el.name, el.doc, el.attributes?.clinicalImpact, el.attributes?.severity]
                            .filter(Boolean).join(' ').toLowerCase().includes(q),
                    );
                    const libRows =
                        librarySubTab === 'hazards' ? filterLib(data.hazards) :
                        librarySubTab === 'situations' ? filterLib(data.situations) :
                        librarySubTab === 'harms' ? filterLib(data.harms) :
                        librarySubTab === 'controls' ? filterLib(data.controls) :
                        filterLib(data.analyzedItems);
                    return (
                        <PageSection title="ISO 14971 Shared Risk Libraries" note={`${libRows.length} items`}>
                            <div style={{ display: 'grid', gap: 14 }}>
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                                    <Segmented
                                        label="Library table"
                                        wrap
                                        options={[
                                            { value: 'hazards' as LibrarySubTab, label: `All Hazards (${data.hazards.length})` },
                                            { value: 'situations' as LibrarySubTab, label: `Hazardous Situations (${data.situations.length})` },
                                            { value: 'harms' as LibrarySubTab, label: `All Harms (${data.harms.length})` },
                                            { value: 'controls' as LibrarySubTab, label: `Risk Controls (${data.controls.length})` },
                                            { value: 'items-units' as LibrarySubTab, label: `Items, Units & Functions (${data.analyzedItems.length})` },
                                        ]}
                                        value={librarySubTab}
                                        onChange={setLibrarySubTab}
                                    />
                                    {writable && librarySubTab !== 'items-units' && (
                                        <button
                                            type="button"
                                            className="ui-pill"
                                            onClick={() => setAddingLibraryKind(
                                                librarySubTab === 'hazards' ? 'Hazard' :
                                                librarySubTab === 'situations' ? 'HazardousSituation' :
                                                librarySubTab === 'harms' ? 'Harm' : 'RiskControlMeasure',
                                            )}
                                        >
                                            + Add {librarySubTab === 'hazards' ? 'hazard' : librarySubTab === 'situations' ? 'hazardous situation' : librarySubTab === 'harms' ? 'harm' : 'risk control'}
                                        </button>
                                    )}
                                </div>
                                {libRows.length === 0 ? (
                                    <PageEmpty title="No items in this library yet." text="Add elements or clear your search filter." />
                                ) : (
                                    <ModelSheetTable
                                        label={`Risk library: ${librarySubTab}`}
                                        elements={libRows}
                                        columns={libraryColumns}
                                        onOpen={openProfile}
                                        exportName={`risk-library-${librarySubTab}`}
                                    />
                                )}
                            </div>
                        </PageSection>
                    );
                })() : activeTab === 'matrix' ? (
                    <div style={{ display: 'grid', gap: 18 }}>
                        <PageSection title="Risk Acceptability Matrix (ISO 14971)">
                            <ModelMatrixWidget
                                matrix="risk"
                                label="Risk Acceptability Matrix (ISO 14971)"
                                risks={data.shaRisks}
                                stage={matrixMode}
                                onStage={setMatrixMode}
                                onOpen={items => {
                                    if (items[0]) {
                                        setActiveTab('sha');
                                        setSelectedId(items[0].id);
                                        setLayout('explorer');
                                    }
                                }}
                            />
                        </PageSection>

                        <PageSection title="Hazard Library & Mitigation Coverage" note={String(data.hazards.length)}>
                            <ModelSheetTable
                                label="Hazard library"
                                elements={data.hazards}
                                columns={hazardLibraryColumns}
                                onOpen={openProfile}
                                exportName="hazard-library"
                                empty="No hazards recorded for this system."
                            />
                        </PageSection>
                    </div>
                ) : tabBaseItems.length === 0 ? (
                    <PageEmpty
                        title={`No items in this analysis for ${scope.system?.name ?? 'this system'} yet`}
                        text="Switch tabs above, clear filters, or add a new risk element to start populating this analysis."
                    />
                ) : currentItems.length === 0 && layout !== 'explorer' ? (
                    <PageEmpty title="No risk items match the current filters." />
                ) : (
                    <PageSection
                        title={
                            activeTab === 'sha' ? 'System Hazard Analysis (ISO 14971)' :
                            activeTab === 'hw-dfmea' ? 'Hardware Design FMEA' :
                            activeTab === 'sw-dfmea' ? 'Software & SOUP Design FMEA' :
                            activeTab === 'pfmea' ? 'Process FMEA (pFMEA)' :
                            activeTab === 'ufmea' ? 'Use-Related Risk Analysis (UEIP / uFMEA)' :
                            'Clinical Risk & Harms'
                        }
                        note={currentItems.length === tabBaseItems.length ? String(tabBaseItems.length) : `${currentItems.length} of ${tabBaseItems.length}`}
                    >
                        {layout === 'explorer' ? (
                            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(320px, 440px) minmax(0, 1fr)', gap: 16, alignItems: 'start' }}>
                                <ModelExplorerList
                                    label="Risk items explorer"
                                    elements={currentItems}
                                    selectedId={inspectedEl?.id}
                                    onSelect={el => setSelectedId(el.id)}
                                    systemId={scope.systemId}
                                    startFolders={false}
                                    searchPlaceholder="Find by ID, hazard, mode, effect…"
                                    empty="No risk items match the current filters."
                                />

                                <aside className="uc-inspector" aria-label="Risk detail inspector">
                                    {inspectedEl ? (() => {
                                        const ok = ontologyKindOf(model, registries, inspectedEl.kind) || inspectedEl.kind;
                                        const kindLabel = ontologyLabel(model.registries, ok);
                                        const color = elementColor(inspectedEl, model);
                                        const acc = acceptabilityTone(inspectedEl.attributes?.acceptability);
                                        const hz = data.hazardsById.get(inspectedEl.id) ?? [];
                                        const hm = data.harmsById.get(inspectedEl.id) ?? [];
                                        const mits = data.mitigationsById.get(inspectedEl.id) ?? [];
                                        const linked = data.linkedById.get(inspectedEl.id) ?? [];
                                        const elRels = getRelationshipsForElement(model, inspectedEl.id);
                                        const elOutgoing = elRels.filter(r => r.sourceId === inspectedEl.id);
                                        const elIncoming = elRels.filter(r => r.targetId === inspectedEl.id);

                                        const assignedComps = linked
                                            .filter(l => {
                                                const rt = l.relType.toLowerCase();
                                                return (rt === 'hasfailuremode' || rt === 'scopedto' || rt === 'allocatedto')
                                                    && (l.el.layer === 'hardware' || l.el.layer === 'software' || l.el.layer === 'logical'
                                                        || /(System|Subsystem|Component|Module|Assembly|Board|Node|Unit|Soup|Ots|UIElement)/i.test(l.el.kind));
                                            })
                                            .map(l => l.el)
                                            .filter((v, i, arr) => arr.findIndex(x => x.id === v.id) === i);
                                        const assignedIds = new Set(assignedComps.map(c => c.id));
                                        const available = assignableComponents.filter(c => !assignedIds.has(c.id));
                                        const assignAction = assignToComponent(model, inspectedEl, available);

                                        return (
                                            <>
                                                <header>
                                                    <div>
                                                        <span className="uc-badge" style={{ background: `color-mix(in srgb, ${color} 14%, transparent)`, color: COLOR.primary }}>
                                                            {kindLabel}
                                                        </span>
                                                        <h2>{inspectedEl.name}</h2>
                                                        <p>{String(inspectedEl.attributes?.providedId ?? inspectedEl.shortId ?? '')}</p>
                                                    </div>
                                                    <div className="uc-inspector-actions">
                                                        <button type="button" className="ui-pill" onClick={() => openProfile(inspectedEl)}>Open profile</button>
                                                    </div>
                                                </header>

                                                <Segmented
                                                    label="Risk inspector tabs"
                                                    wrap
                                                    options={[
                                                        { value: 'chain' as InspectorTab, label: 'Risk Chain' },
                                                        { value: 'properties' as InspectorTab, label: 'Properties' },
                                                        { value: 'relations' as InspectorTab, label: `Relations (${linked.length})` },
                                                    ]}
                                                    value={inspectorTab}
                                                    onChange={setInspectorTab}
                                                />

                                                <div className="uc-inspector-body">
                                                    {inspectorTab === 'chain' && (
                                                        <div style={{ display: 'grid', gap: 10, fontSize: 12.5 }}>
                                                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                                                <span style={{ padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 600, background: acc.bg, color: acc.fg, border: `1px solid ${acc.border}` }}>
                                                                    {acc.label}
                                                                </span>
                                                                {inspectedEl.attributes?.rbm && (
                                                                    <span style={{ padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 600, background: COLOR.surfaceAlt, color: COLOR.secondary }}>
                                                                        Initial RBM: {String(inspectedEl.attributes.rbm)}
                                                                    </span>
                                                                )}
                                                                {inspectedEl.attributes?.ram && (
                                                                    <span style={{ padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 600, background: COLOR.surfaceAlt, color: COLOR.secondary }}>
                                                                        Residual RAM: {String(inspectedEl.attributes.ram)}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            {(inspectedEl.doc || inspectedEl.attributes?.effect || inspectedEl.attributes?.clinicalImpact) && (
                                                                <p style={{ margin: 0, lineHeight: 1.55, color: COLOR.secondary }}>
                                                                    {String(inspectedEl.doc || inspectedEl.attributes?.effect || inspectedEl.attributes?.clinicalImpact)}
                                                                </p>
                                                            )}
                                                            {inspectedEl.attributes?.estimationBasis && (
                                                                <div style={{ padding: '8px 10px', borderRadius: 8, background: COLOR.surfaceAlt, border: `1px solid ${COLOR.borderLight}` }}>
                                                                    <div style={{ fontSize: 11, fontWeight: 600, color: COLOR.muted, textTransform: 'uppercase', marginBottom: 4 }}>Estimation Basis / Rationale</div>
                                                                    <div style={{ color: COLOR.secondary, lineHeight: 1.5 }}>{String(inspectedEl.attributes.estimationBasis)}</div>
                                                                </div>
                                                            )}
                                                            <div style={{ display: 'grid', gap: 8, paddingTop: 8, borderTop: `1px solid ${COLOR.borderLight}` }}>
                                                                <div>
                                                                    <div style={{ fontSize: 11, fontWeight: 600, color: COLOR.muted, marginBottom: 3 }}>Hazard ({hz.length})</div>
                                                                    {hz.length ? hz.map(h => (
                                                                        <div key={h.id}><TableLink onOpen={() => openProfile(h)}>{h.name}</TableLink></div>
                                                                    )) : <span style={{ color: COLOR.faint }}>—</span>}
                                                                </div>
                                                                <div>
                                                                    <div style={{ fontSize: 11, fontWeight: 600, color: COLOR.muted, marginBottom: 3 }}>Harm ({hm.length})</div>
                                                                    {hm.length ? hm.map(h => (
                                                                        <div key={h.id}><TableLink onOpen={() => openProfile(h)}>{String(h.attributes?.clinicalImpact ?? h.name)}</TableLink></div>
                                                                    )) : <span style={{ color: COLOR.faint }}>—</span>}
                                                                </div>
                                                                <div>
                                                                    <div style={{ fontSize: 11, fontWeight: 600, color: COLOR.muted, marginBottom: 3 }}>Mitigations & Controls ({mits.length})</div>
                                                                    {mits.length ? mits.map(m => (
                                                                        <div key={m.id}><TableLink onOpen={() => openProfile(m)}>{m.shortId ? `${m.shortId} · ${m.name}` : m.name}</TableLink></div>
                                                                    )) : <span style={{ color: '#B42318', fontWeight: 600, fontSize: 12 }}>No control linked</span>}
                                                                </div>
                                                                <div style={{ paddingTop: 8, borderTop: `1px solid ${COLOR.borderLight}` }}>
                                                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
                                                                        <div style={{ fontSize: 11, fontWeight: 600, color: COLOR.muted }}>Assigned Component / Item ({assignedComps.length})</div>
                                                                        {writable && assignAction.candidates.length > 0 && (
                                                                            <button
                                                                                type="button"
                                                                                className="ui-pill"
                                                                                style={{ fontSize: 11, padding: '2px 8px' }}
                                                                                onClick={() => { setAssigningComponent(v => !v); setAssignStatus(null); }}
                                                                            >
                                                                                {assigningComponent ? 'Cancel' : assignAction.label}
                                                                            </button>
                                                                        )}
                                                                    </div>
                                                                    {assigningComponent && (
                                                                        <div style={{ marginBottom: 6 }}>
                                                                            <select
                                                                                aria-label={assignAction.prompt}
                                                                                disabled={assignBusy}
                                                                                defaultValue=""
                                                                                onChange={e => { if (e.target.value) void handleAssignToComponent(inspectedEl, e.target.value); }}
                                                                                style={{ width: '100%', fontSize: 12, padding: '5px 8px', borderRadius: 6, border: `1px solid ${COLOR.border}`, background: '#FFFFFF' }}
                                                                            >
                                                                                <option value="" disabled>Choose a HW, SW, or Logical component…</option>
                                                                                {assignAction.candidates.map(c => (
                                                                                    <option key={c.id} value={c.id}>
                                                                                        {c.shortId ? `[${c.shortId}] ` : ''}{c.name} ({ontologyLabel(model.registries, ontologyKindOf(model, registries, c.kind) || c.kind)})
                                                                                    </option>
                                                                                ))}
                                                                            </select>
                                                                        </div>
                                                                    )}
                                                                    {assignStatus && <div style={{ fontSize: 11.5, color: COLOR.muted, marginBottom: 4 }}>{assignStatus}</div>}
                                                                    {assignedComps.length ? assignedComps.map(c => (
                                                                        <div key={c.id}><TableLink onOpen={() => openProfile(c)}>{c.shortId ? `${c.shortId} · ${c.name}` : c.name}</TableLink></div>
                                                                    )) : <span style={{ color: COLOR.faint }}>Unassigned</span>}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    )}

                                                    {inspectorTab === 'properties' && (
                                                        <ElementAttributes element={inspectedEl} model={model} writable={writable} violations={[]} />
                                                    )}

                                                    {inspectorTab === 'relations' && (
                                                        <ElementRelationships
                                                            element={inspectedEl}
                                                            outgoing={elOutgoing}
                                                            incoming={elIncoming}
                                                            density="page"
                                                        />
                                                    )}
                                                </div>
                                            </>
                                        );
                                    })() : (
                                        <p className="uc-empty">Select a risk item on the left.</p>
                                    )}
                                </aside>
                            </div>
                        ) : (
                            <ModelSheetTable
                                label={`${activeTab} sheet`}
                                elements={currentItems}
                                columns={sheetColumns}
                                selectedId={inspectedEl?.id}
                                onOpenLinked={openProfile}
                                exportName={`risk-${activeTab}`}
                                empty="No risk items match the current filters."
                            />
                        )}
                    </PageSection>
                )}
            </PageFrame>
        </div>
    );
}
