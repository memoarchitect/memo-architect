// ─── Safety & Risk Operations Workbench (/risk) ──────────────────────────────
//
// Dedicated ISO 14971 / ISO TR 24971 risk management workbench segregated by
// analysis discipline:
//   - System Hazard Analysis (SHA): Hazard → Situation → Harm → Risk → Controls
//   - HW dFMEA: Hardware design failure modes, effects, S/O/RBM → RAM
//   - SW dFMEA: Software & SOUP failure modes, effects, controls
//   - Process FMEA (pFMEA): Manufacturing & process failure modes with detection
//   - Use-Related Risk (uFMEA / UEIP): Use errors, critical tasks, foreseeable misuse
//   - Clinical Risk & Benefit-Risk: Harms, adverse events, post-market, benefit-risk
//   - Risk Matrix & Controls: Live Severity × Probability matrix + controls tracker
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { indexKinds, kindConformsTo, type MemoElement, type MemoModelDTO } from '@engine/browser';
import { useModelStore, getRegistries, getRelationshipsForElement } from '../store/model-store';
import { PageEmpty, PageFrame, PageSection } from '../components/ui/PageFrame';
import { SearchField, Segmented, ToolButton } from '../components/ui/Controls';
import { SystemSelect } from '../components/ui/SystemSelect';
import { TableLink, ViewSwitch } from '../components/TileViews';
import { ExplorerFolderRow, FolderIcon } from '../components/ExplorerFolderRow';
import { ExplorerTreeRow } from '../components/ExplorerTreeRow';
import { ExplorerElementIdentity } from '../components/ExplorerElementIdentity';
import { ElementRelationships } from '../components/element-profile/ElementRelationships';
import { ElementAttributes } from './ElementAttributes';
import { NewElementForm } from './NewElementForm';
import { buildPackageForest, type ForestNode } from '../lib/explorer-package-forest';
import { elementColor } from '../lib/element-colors';
import { ontologyKindOf } from '../lib/element-presentation';
import { ontologyLabel } from '../lib/ontology-labels';
import { elementUrl } from '../router';
import { COLOR, FONT } from '../styles/tokens';

type RiskTab = 'sha' | 'hw-dfmea' | 'sw-dfmea' | 'pfmea' | 'ufmea' | 'clinical' | 'libraries' | 'matrix';
type LibrarySubTab = 'hazards' | 'situations' | 'harms' | 'controls' | 'failure-modes' | 'items-units';
type RiskLayout = 'explorer' | 'table';
type RiskStatusFilter = 'all' | 'unmitigated' | 'elevated' | 'benefit-risk';
type InspectorTab = 'chain' | 'properties' | 'relations';

interface RiskForestNode extends ForestNode {
    element?: MemoElement;
    children: RiskForestNode[];
}

function countRiskForestItems(node: RiskForestNode): number {
    if (node.type === 'element') return 1;
    return node.children.reduce((sum, child) => sum + countRiskForestItems(child), 0);
}

function buildRiskPackageForest(items: readonly MemoElement[]): RiskForestNode[] {
    const leaves: RiskForestNode[] = items.map(el => ({
        id: el.id,
        name: el.name,
        type: 'element',
        element: el,
        children: [],
    }));
    return buildPackageForest<RiskForestNode>(leaves, {
        packageFolders: true,
        packageOf: node => node.element?.package ?? node.element?.attributes?.elementPackage,
        kindOf: node => node.element?.kind ?? '',
        kindRank: () => 0,
        kindLabel: (kind, count) => `${kind} (${count})`,
        folder: (id, name, children) => ({ id, name, type: 'folder', children }),
        folderPathOf: node => {
            const raw = String(node.element?.attributes?.sourceFolder ?? node.element?.attributes?.sourceReference ?? '').trim();
            if (!raw || !raw.includes('|')) return undefined;
            const parts = raw.split(/\s*\|\s*/).map(s => s.trim()).filter(Boolean);
            return parts.length > 0 ? parts : undefined;
        },
    });
}

const RISK_ROOT_KINDS = [
    'Risk', 'Hazard', 'Harm', 'HazardousSituation', 'SequenceOfEvents', 'RiskControl',
    'RiskMatrix', 'ResidualRisk', 'OverallResidualRiskEvaluation', 'BenefitRiskAnalysis',
    'FailureMode', 'FailureCause', 'FailureEffect', 'FmeaItem', 'FaultTreeNode',
    'UseError', 'UseRelatedRisk', 'ForeseeableMisuse', 'CriticalTask', 'SafetyCharacteristic',
    'AdverseEvent', 'PostMarketSignal', 'ClinicalBenefit',
] as const;

const SEVERITY_ORDER = ['negligible', 'minor', 'serious', 'critical', 'catastrophic'] as const;
const PROBABILITY_ORDER = ['noneobserved', 'improbable', 'remote', 'occasional', 'probable', 'frequent', 'always'] as const;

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
        || kindConformsTo(el.kind, 'ForeseeableMisuse', registry)
        || kindConformsTo(el.kind, 'CriticalTask', registry)
        || /UseError|UseRelated|Usability|Misuse|CriticalTask/i.test(el.kind)
    ) return true;
    const text = `${el.attributes?.sourceReference ?? ''} ${el.name} ${el.doc ?? ''}`.toLowerCase();
    return /\b(use error|usability|ueip|ufmea|misuse|operator error|user error|labeling|ifu)\b/.test(text);
}

function isClinicalItem(el: MemoElement, registry: ReturnType<typeof indexKinds>): boolean {
    return (
        kindConformsTo(el.kind, 'Harm', registry)
        || kindConformsTo(el.kind, 'AdverseEvent', registry)
        || kindConformsTo(el.kind, 'PostMarketSignal', registry)
        || kindConformsTo(el.kind, 'ClinicalBenefit', registry)
        || kindConformsTo(el.kind, 'BenefitRiskAnalysis', registry)
        || kindConformsTo(el.kind, 'OverallResidualRiskEvaluation', registry)
        || /Harm|AdverseEvent|PostMarket|BenefitRisk|ClinicalBenefit|OverallResidual/i.test(el.kind)
    );
}

export function RiskOperationsPage() {
    const model = useModelStore(s => s.model);
    const storeWorkspace = useModelStore(s => s.workspace);
    const connected = useModelStore(s => s.connected);
    const pinned = useModelStore(s => s.pinned);
    const createRelationship = useModelStore(s => s.createRelationship);
    const navigate = useNavigate();

    const [selectedSystem, setSelectedSystem] = useState<string>('');
    const [activeTab, setActiveTab] = useState<RiskTab>('sha');
    const [librarySubTab, setLibrarySubTab] = useState<LibrarySubTab>('hazards');
    const [layout, setLayout] = useState<RiskLayout>('explorer');
    const [groupByFolder, setGroupByFolder] = useState(false);
    const [expandedFolders, setExpandedFolders] = useState<Set<string>>(() => new Set());
    const [statusFilter, setStatusFilter] = useState<RiskStatusFilter>('all');
    const [search, setSearch] = useState('');
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [inspectorTab, setInspectorTab] = useState<InspectorTab>('chain');
    const [matrixMode, setMatrixMode] = useState<'initial' | 'residual'>('residual');
    const [addingKind, setAddingKind] = useState<string | null>(null);
    const [assigningComponent, setAssigningComponent] = useState(false);
    const [assignBusy, setAssignBusy] = useState(false);
    const [assignStatus, setAssignStatus] = useState<string | null>(null);

    const writable = connected && !pinned;

    // Assurance / Risk is always tied to a concrete system (never System of Systems).
    const realSystems = useMemo(() => {
        const ws = model?.workspaceMembership?.workspaces ?? [];
        const systems = ws
            .filter(w => w.scope === 'system' && Boolean(model?.elements[w.root]))
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        if (systems.length > 0) return systems;
        return ws
            .filter(w => Boolean(model?.elements[w.root]))
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    }, [model]);

    const defaultSystemId = useMemo(() => {
        if (storeWorkspace && realSystems.some(w => w.root === storeWorkspace)) return storeWorkspace;
        if (!model || realSystems.length === 0) return '';
        const home = model.workspaceMembership?.home ?? {};
        const counts = new Map<string, number>();
        for (const el of Object.values(model.elements)) {
            if (el.isDefinition) continue;
            if (el.layer !== 'safety' && !/Hazard|Harm|Risk|FailureMode|UseError/i.test(el.kind)) continue;
            const h = home[el.id];
            if (h) counts.set(h, (counts.get(h) ?? 0) + 1);
        }
        const best = realSystems.reduce((top, w) => ((counts.get(w.root) ?? 0) > (counts.get(top.root) ?? 0) ? w : top), realSystems[0]);
        return best.root;
    }, [model, realSystems, storeWorkspace]);

    const activeSystemId = selectedSystem && realSystems.some(w => w.root === selectedSystem)
        ? selectedSystem
        : defaultSystemId;
    const activeSystem = realSystems.find(w => w.root === activeSystemId);

    // Scope all safety/risk elements to the selected concrete system via workspaceMembership.home.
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
                allFailureModes: [] as MemoElement[],
                analyzedItems: [] as MemoElement[],
                matrices: [] as MemoElement[],
                linkedById: new Map<string, { relType: string; dir: 'out' | 'in'; el: MemoElement }[]>(),
                mitigationsById: new Map<string, MemoElement[]>(),
                hazardsById: new Map<string, MemoElement[]>(),
                harmsById: new Map<string, MemoElement[]>(),
            };
        }
        const registry = indexKinds(model.registries?.kinds ?? []);
        const home = model.workspaceMembership?.home ?? {};
        const membership = model.workspaceMembership?.membership ?? {};
        const concreteIds = new Set(realSystems.map(w => w.root));

        const inScope = (el: MemoElement): boolean => {
            if (el.isDefinition) return false;
            const isRiskKind = el.layer === 'safety'
                || RISK_ROOT_KINDS.some(k => kindConformsTo(el.kind, k, registry))
                || /Hazard|Harm|Risk|FailureMode|FailureCause|Fmea|FaultTree|UseError|Misuse|AdverseEvent|PostMarket|BenefitRisk/i.test(el.kind);
            if (!isRiskKind) return false;
            if (!activeSystemId) return true;
            const h = home[el.id];
            if (h === activeSystemId) return true;
            if (h && concreteIds.has(h)) return false;
            return (membership[el.id] ?? []).includes(activeSystemId);
        };

        const allRiskElements = Object.values(model.elements)
            .filter(inScope)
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
                // Risk / FailureMode -> Requirement (derived safety control requirement)
                if (srcIn && (kindConformsTo(tgt.kind, 'Requirement', registry) || kindConformsTo(tgt.kind, 'RiskControl', registry))) {
                    pushUnique(mitigationsById, src.id, tgt);
                }
                if (tgtIn && (kindConformsTo(src.kind, 'Requirement', registry) || kindConformsTo(src.kind, 'RiskControl', registry))) {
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
        const allFailureModes: MemoElement[] = [];
        const analyzedItemsMap = new Map<string, MemoElement>();
        const matrices: MemoElement[] = [];

        for (const el of allRiskElements) {
            if (kindConformsTo(el.kind, 'RiskMatrix', registry)) {
                matrices.push(el);
                continue;
            }
            if (kindConformsTo(el.kind, 'Hazard', registry)) hazards.push(el);
            if (kindConformsTo(el.kind, 'HazardousSituation', registry) || kindConformsTo(el.kind, 'SequenceOfEvents', registry)) situations.push(el);
            if (kindConformsTo(el.kind, 'Harm', registry)) harms.push(el);
            if (kindConformsTo(el.kind, 'RiskControl', registry)) controls.push(el);

            if (kindConformsTo(el.kind, 'Risk', registry) || kindConformsTo(el.kind, 'HazardousSituation', registry)) {
                shaRisks.push(el);
                if (isUseRelatedRisk(el, registry)) uFmea.push(el);
                continue;
            }
            if (kindConformsTo(el.kind, 'FailureMode', registry) || /FailureMode|FmeaItem/i.test(el.kind)) {
                allFailureModes.push(el);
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
            if (isUseRelatedRisk(el, registry)) {
                uFmea.push(el);
            }
            if (isClinicalItem(el, registry)) {
                clinicalItems.push(el);
            }
        }

        const analyzedItems = [...analyzedItemsMap.values()]
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

        return {
            allRiskElements, shaRisks, hwFmea, swFmea, pFmea, uFmea, clinicalItems,
            hazards, situations, harms, controls, allFailureModes, analyzedItems, matrices, linkedById, mitigationsById, hazardsById, harmsById,
        };
    }, [model, activeSystemId, realSystems]);

    const openProfile = (el: MemoElement) => {
        useModelStore.getState().selectElement(el.id);
        useModelStore.getState().setActiveMode('catalog');
        useModelStore.getState().setActiveView({ type: 'element-detail', elementId: el.id });
        navigate(elementUrl(el));
    };

    const currentItems = useMemo(() => {
        const list =
            activeTab === 'sha' ? data.shaRisks :
            activeTab === 'hw-dfmea' ? data.hwFmea :
            activeTab === 'sw-dfmea' ? data.swFmea :
            activeTab === 'pfmea' ? data.pFmea :
            activeTab === 'ufmea' ? data.uFmea :
            activeTab === 'clinical' ? data.clinicalItems :
            data.hazards;

        const q = search.trim().toLowerCase();
        return list.filter(el => {
            if (statusFilter === 'unmitigated') {
                const directMits = data.mitigationsById.get(el.id)?.length ?? 0;
                if (directMits > 0) return false;
            }
            if (statusFilter === 'elevated') {
                const acc = cleanEnum(el.attributes?.acceptability).toLowerCase();
                const ram = Number(el.attributes?.ram ?? el.attributes?.rpn ?? 0);
                if (!acc.includes('unacceptable') && !acc.includes('alarp') && ram < 6) return false;
            }
            if (statusFilter === 'benefit-risk') {
                if (String(el.attributes?.residualBenefitRiskRequired ?? '').toLowerCase() !== 'true') return false;
            }
            if (!q) return true;
            const hay = [
                el.shortId, el.attributes?.providedId, el.name, el.kind, el.doc,
                el.attributes?.effect, el.attributes?.clinicalImpact, el.attributes?.sourceReference,
                ...(data.hazardsById.get(el.id) ?? []).map(h => h.name),
                ...(data.harmsById.get(el.id) ?? []).map(h => `${h.name} ${h.attributes?.clinicalImpact ?? ''}`),
            ].filter(Boolean).join(' ').toLowerCase();
            return hay.includes(q);
        });
    }, [activeTab, data, search, statusFilter]);

    // Build live Severity × Probability matrix counts from SHA risks.
    const matrixCounts = useMemo(() => {
        const grid = new Map<string, MemoElement[]>();
        for (const r of data.shaRisks) {
            const sev = cleanEnum(matrixMode === 'initial' ? r.attributes?.severityEstimate : (r.attributes?.residualSeverityEstimate ?? r.attributes?.severityEstimate)).toLowerCase();
            const prob = cleanEnum(matrixMode === 'initial' ? r.attributes?.probabilityEstimate : (r.attributes?.residualProbabilityEstimate ?? r.attributes?.probabilityEstimate)).toLowerCase();
            if (!sev || !prob) continue;
            const key = `${sev}|${prob}`;
            const list = grid.get(key) ?? [];
            list.push(r);
            grid.set(key, list);
        }
        return grid;
    }, [data.shaRisks, matrixMode]);

    const folderTree = useMemo(
        () => (groupByFolder ? buildRiskPackageForest(currentItems) : []),
        [groupByFolder, currentItems],
    );
    const toggleFolder = (path: string) => {
        setExpandedFolders(prev => {
            const next = new Set(prev);
            if (next.has(path)) next.delete(path); else next.add(path);
            return next;
        });
    };

    const tabBaseItems =
        activeTab === 'sha' ? data.shaRisks :
        activeTab === 'hw-dfmea' ? data.hwFmea :
        activeTab === 'sw-dfmea' ? data.swFmea :
        activeTab === 'pfmea' ? data.pFmea :
        activeTab === 'ufmea' ? data.uFmea :
        activeTab === 'clinical' ? data.clinicalItems :
        data.hazards;

    const unmitigatedCount = tabBaseItems.filter(el => (data.mitigationsById.get(el.id)?.length ?? 0) === 0).length;
    const elevatedCount = tabBaseItems.filter(el => {
        const acc = cleanEnum(el.attributes?.acceptability).toLowerCase();
        const ram = Number(el.attributes?.ram ?? el.attributes?.rpn ?? 0);
        return acc.includes('unacceptable') || acc.includes('alarp') || ram >= 6;
    }).length;
    const benefitRiskCount = tabBaseItems.filter(el => String(el.attributes?.residualBenefitRiskRequired ?? '').toLowerCase() === 'true').length;

    const assignableComponents = useMemo(() => {
        if (!model) return [] as MemoElement[];
        const home = model.workspaceMembership?.home ?? {};
        const membership = model.workspaceMembership?.membership ?? {};
        const concreteIds = new Set(realSystems.map(w => w.root));
        return Object.values(model.elements)
            .filter(el => {
                if (el.isDefinition) return false;
                if (el.construct === 'package' || el.construct === 'port' || el.construct === 'requirement') return false;
                const isComp = el.layer === 'hardware' || el.layer === 'software' || el.layer === 'logical'
                    || /(System|Subsystem|Component|Module|Assembly|Board|Node|Unit|Soup|Ots|UIElement)/i.test(el.kind);
                if (!isComp) return false;
                if (!activeSystemId) return true;
                const h = home[el.id];
                if (h === activeSystemId) return true;
                if (h && concreteIds.has(h)) return false;
                return (membership[el.id] ?? []).includes(activeSystemId);
            })
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    }, [model, activeSystemId, realSystems]);

    const handleAssignToComponent = async (riskEl: MemoElement, componentId: string) => {
        setAssignBusy(true);
        setAssignStatus(null);
        const isFm = /FailureMode|FmeaItem/i.test(riskEl.kind);
        const outcome = await createRelationship(
            isFm
                ? { type: 'HasFailureMode', sourceId: componentId, targetId: riskEl.id, direction: 'incoming', selectedElementId: riskEl.id }
                : { type: 'ScopedTo', sourceId: riskEl.id, targetId: componentId, direction: 'outgoing', selectedElementId: riskEl.id },
        );
        setAssignBusy(false);
        if (outcome.success) {
            setAssigningComponent(false);
            setAssignStatus('Assigned to component.');
        } else {
            setAssignStatus(outcome.error ?? 'Could not assign to component.');
        }
    };

    if (!model) return <p role="status" style={{ padding: 24 }}>Loading risk operations…</p>;

    const inspectedEl = currentItems.find(e => e.id === selectedId)
        ?? (selectedId ? model.elements[selectedId] : undefined)
        ?? currentItems[0]
        ?? null;

    const registries = getRegistries(model);

    const kpis = [
        { label: 'Hazards', value: data.hazards.length, tone: '#B42318' },
        { label: 'Risk estimates (SHA)', value: data.shaRisks.length, tone: '#C2410C' },
        { label: 'HW dFMEA', value: data.hwFmea.length, tone: '#B45309' },
        { label: 'SW dFMEA', value: data.swFmea.length, tone: '#0F766E' },
        { label: 'Use-related (UEIP)', value: data.uFmea.length, tone: '#6D28D9' },
        { label: 'Clinical / Harms', value: data.clinicalItems.length, tone: '#1D4ED8' },
    ];

    const addKindForTab =
        activeTab === 'sha' ? 'Risk' :
        activeTab === 'hw-dfmea' || activeTab === 'sw-dfmea' || activeTab === 'pfmea' ? 'FailureMode' :
        activeTab === 'ufmea' ? 'UseError' :
        activeTab === 'clinical' ? 'Harm' : 'Hazard';

    return (
        <div data-testid="risk-page" style={{ display: 'contents' }}>
            <PageFrame
                wide
                title="Safety & Risk Operations"
                tone={3}
                about="ISO 14971 & ISO/TR 24971 risk management workbench: segregated System Hazard Analysis, HW/SW dFMEA, pFMEA, Use-Related Risk (UEIP), Clinical & Benefit-Risk, and live Risk Matrix."
                tools={
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, width: '100%' }}>
                        {/* Row 1: Segregated Risk Analysis Tabs */}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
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
                                    { value: 'libraries' as RiskTab, label: `Libraries (${data.hazards.length + data.situations.length + data.harms.length + data.controls.length + data.allFailureModes.length})` },
                                    { value: 'matrix' as RiskTab, label: `Risk Matrix` },
                                ]}
                                value={activeTab}
                                onChange={next => { setActiveTab(next); setSelectedId(null); }}
                            />
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                                {activeTab !== 'matrix' && activeTab !== 'libraries' && (
                                    <ViewSwitch
                                        views={['explorer', 'table'] as const}
                                        labels={{ explorer: 'Explorer', table: 'Table' }}
                                        value={layout}
                                        onChange={setLayout}
                                    />
                                )}
                                {writable && (
                                    <button type="button" className="ui-pill" onClick={() => setAddingKind(addKindForTab)}>
                                        + Add {addKindForTab.replace(/([A-Z])/g, ' $1').trim().toLowerCase()}
                                    </button>
                                )}
                            </div>
                        </div>

                        {/* Row 2: Concrete System selector + Search (in Table/Matrix mode) + Risk filters */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '8px 12px', borderRadius: 10, background: COLOR.surfaceAlt, border: `1px solid ${COLOR.border}` }}>
                            <span style={{ fontSize: FONT.xs, fontWeight: 600, color: COLOR.muted, textTransform: 'uppercase', letterSpacing: '0.04em' }}>Filters</span>
                            {realSystems.length > 0 && (
                                <SystemSelect
                                    label="System"
                                    choices={realSystems.map(w => ({
                                        key: w.root,
                                        value: w.root,
                                        label: w.name,
                                        depth: 0,
                                    }))}
                                    value={activeSystemId}
                                    onChange={next => { setSelectedSystem(next); setSelectedId(null); }}
                                />
                            )}
                            {(layout !== 'explorer' || activeTab === 'matrix' || activeTab === 'libraries') && (
                                <SearchField value={search} onChange={setSearch} placeholder="Filter by ID, hazard, failure mode, harm, effect…" />
                            )}
                            <button type="button" className="op-pill" aria-pressed={statusFilter === 'unmitigated'} onClick={() => setStatusFilter(statusFilter === 'unmitigated' ? 'all' : 'unmitigated')}>
                                Unmitigated <small>{unmitigatedCount}</small>
                            </button>
                            <button type="button" className="op-pill" aria-pressed={statusFilter === 'elevated'} onClick={() => setStatusFilter(statusFilter === 'elevated' ? 'all' : 'elevated')}>
                                ALARP / Unacceptable <small>{elevatedCount}</small>
                            </button>
                            <button type="button" className="op-pill" aria-pressed={statusFilter === 'benefit-risk'} onClick={() => setStatusFilter(statusFilter === 'benefit-risk' ? 'all' : 'benefit-risk')}>
                                Benefit-Risk Req. <small>{benefitRiskCount}</small>
                            </button>
                        </div>

                        {/* KPI Summary Strip */}
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: 8 }}>
                            {kpis.map(k => (
                                <div key={k.label} style={{
                                    padding: '8px 12px', borderRadius: 10,
                                    border: `1px solid ${COLOR.borderLight}`, background: COLOR.surface,
                                    display: 'flex', flexDirection: 'column', gap: 2,
                                }}>
                                    <span style={{ fontSize: 11, color: COLOR.muted, fontWeight: 600 }}>{k.label}</span>
                                    <span style={{ fontSize: 18, fontWeight: 700, color: k.tone }}>{k.value}</span>
                                </div>
                            ))}
                        </div>
                    </div>
                }
            >
                {addingKind && (
                    <div style={{ marginBottom: 16 }}>
                        <NewElementForm
                            model={model}
                            kinds={[addingKind]}
                            addLabel={`Add ${addingKind}`}
                            initiallyOpen
                            onCreated={() => setAddingKind(null)}
                            onCancel={() => setAddingKind(null)}
                        />
                    </div>
                )}

                {activeTab === 'libraries' ? (() => {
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
                        librarySubTab === 'failure-modes' ? filterLib(data.allFailureModes) :
                        filterLib(data.analyzedItems);
                    return (
                        <PageSection
                            title="ISO 14971 Shared Risk Libraries"
                            note={`${libRows.length} items`}
                        >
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
                                            { value: 'failure-modes' as LibrarySubTab, label: `Failure Modes (${data.allFailureModes.length})` },
                                            { value: 'items-units' as LibrarySubTab, label: `Items, Units & Functions (${data.analyzedItems.length})` },
                                        ]}
                                        value={librarySubTab}
                                        onChange={setLibrarySubTab}
                                    />
                                    {writable && librarySubTab !== 'items-units' && (
                                        <button
                                            type="button"
                                            className="ui-pill"
                                            onClick={() => setAddingKind(
                                                librarySubTab === 'hazards' ? 'Hazard' :
                                                librarySubTab === 'situations' ? 'HazardousSituation' :
                                                librarySubTab === 'harms' ? 'Harm' :
                                                librarySubTab === 'failure-modes' ? 'FailureMode' : 'RiskControl',
                                            )}
                                        >
                                            + Add {librarySubTab === 'hazards' ? 'hazard' : librarySubTab === 'situations' ? 'hazardous situation' : librarySubTab === 'harms' ? 'harm' : librarySubTab === 'failure-modes' ? 'failure mode' : 'risk control'}
                                        </button>
                                    )}
                                </div>
                                {libRows.length === 0 ? (
                                    <PageEmpty title="No items in this library yet." text="Add elements or clear your search filter." />
                                ) : (
                                    <div style={{ border: `1px solid ${COLOR.border}`, borderRadius: 12, background: COLOR.surface, overflow: 'hidden' }}>
                                        <div style={{ maxHeight: '70vh', overflow: 'auto' }}>
                                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                                                <thead style={{ position: 'sticky', top: 0, zIndex: 1 }}>
                                                    <tr style={{ background: COLOR.surfaceAlt, borderBottom: `1px solid ${COLOR.border}` }}>
                                                        <th style={{ textAlign: 'left', padding: '7px 10px', fontSize: 11, fontWeight: 600, color: COLOR.muted, width: 105 }}>ID</th>
                                                        <th style={{ textAlign: 'left', padding: '7px 10px', fontSize: 11, fontWeight: 600, color: COLOR.muted }}>
                                                            {librarySubTab === 'hazards' ? 'Hazard' :
                                                             librarySubTab === 'situations' ? 'Hazardous Situation / Scenario' :
                                                             librarySubTab === 'harms' ? 'Harm' :
                                                             librarySubTab === 'failure-modes' ? 'Failure Mode' :
                                                             librarySubTab === 'items-units' ? 'Item / Unit / Functionality' : 'Risk Control'}
                                                        </th>
                                                        {librarySubTab === 'harms' && (
                                                            <>
                                                                <th style={{ textAlign: 'left', padding: '7px 10px', fontSize: 11, fontWeight: 600, color: COLOR.muted }}>Clinical Impact</th>
                                                                <th style={{ textAlign: 'center', padding: '7px 8px', fontSize: 11, fontWeight: 600, color: COLOR.muted, width: 110 }}>Severity</th>
                                                            </>
                                                        )}
                                                        {librarySubTab === 'hazards' && (
                                                            <th style={{ textAlign: 'left', padding: '7px 10px', fontSize: 11, fontWeight: 600, color: COLOR.muted, width: 150 }}>Mitigations</th>
                                                        )}
                                                        {librarySubTab === 'situations' && (
                                                            <th style={{ textAlign: 'left', padding: '7px 10px', fontSize: 11, fontWeight: 600, color: COLOR.muted }}>Linked Harms / Risks</th>
                                                        )}
                                                        {librarySubTab === 'controls' && (
                                                            <th style={{ textAlign: 'left', padding: '7px 10px', fontSize: 11, fontWeight: 600, color: COLOR.muted }}>Control Type / Description</th>
                                                        )}
                                                        {librarySubTab === 'failure-modes' && (
                                                            <>
                                                                <th style={{ textAlign: 'left', padding: '7px 10px', fontSize: 11, fontWeight: 600, color: COLOR.muted }}>Failure Effect</th>
                                                                <th style={{ textAlign: 'center', padding: '7px 8px', fontSize: 11, fontWeight: 600, color: COLOR.muted, width: 90 }}>RBM → RAM</th>
                                                            </>
                                                        )}
                                                        {librarySubTab === 'items-units' && (
                                                            <>
                                                                <th style={{ textAlign: 'left', padding: '7px 10px', fontSize: 11, fontWeight: 600, color: COLOR.muted, width: 150 }}>Type</th>
                                                                <th style={{ textAlign: 'center', padding: '7px 8px', fontSize: 11, fontWeight: 600, color: COLOR.muted, width: 110 }}>Safety Class</th>
                                                            </>
                                                        )}
                                                        <th style={{ textAlign: 'center', padding: '7px 8px', fontSize: 11, fontWeight: 600, color: COLOR.muted, width: 95 }}>Links</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {libRows.map((el, idx) => {
                                                        const idText = String(el.attributes?.providedId ?? el.shortId ?? '—');
                                                        const links = data.linkedById.get(el.id) ?? [];
                                                        const mits = data.mitigationsById.get(el.id) ?? [];
                                                        const hm = data.harmsById.get(el.id) ?? [];
                                                        const ok = ontologyKindOf(model, registries, el.kind) || el.kind;
                                                        return (
                                                            <tr key={el.id} style={{ borderTop: idx === 0 ? 0 : `1px solid ${COLOR.borderLight}`, background: idx % 2 === 0 ? COLOR.surface : '#FAFBFD' }}>
                                                                <td style={{ padding: '7px 10px', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: 11.5, color: COLOR.muted, whiteSpace: 'nowrap' }}>
                                                                    {idText}
                                                                </td>
                                                                <td style={{ padding: '7px 10px' }}>
                                                                    <TableLink onOpen={() => openProfile(el)}>{el.name}</TableLink>
                                                                </td>
                                                                {librarySubTab === 'harms' && (
                                                                    <>
                                                                        <td style={{ padding: '7px 10px', fontSize: 12, color: COLOR.secondary }}>{String(el.attributes?.clinicalImpact ?? el.doc ?? '—')}</td>
                                                                        <td style={{ padding: '7px 8px', textAlign: 'center', fontSize: 11.5, fontWeight: 600, color: COLOR.secondary }}>{niceEnum(el.attributes?.severity)}</td>
                                                                    </>
                                                                )}
                                                                {librarySubTab === 'hazards' && (
                                                                    <td style={{ padding: '7px 10px', fontSize: 12, fontWeight: 600, color: mits.length ? '#047857' : '#B42318' }}>
                                                                        {mits.length ? `${mits.length} control${mits.length === 1 ? '' : 's'}` : 'Unmitigated'}
                                                                    </td>
                                                                )}
                                                                {librarySubTab === 'situations' && (
                                                                    <td style={{ padding: '7px 10px', fontSize: 12, color: COLOR.secondary }}>
                                                                        {hm.length ? hm.map(h => String(h.attributes?.clinicalImpact ?? h.name)).join('; ') : (el.doc || '—')}
                                                                    </td>
                                                                )}
                                                                {librarySubTab === 'controls' && (
                                                                    <td style={{ padding: '7px 10px', fontSize: 12, color: COLOR.secondary }}>
                                                                        {niceEnum(el.attributes?.controlType ?? el.attributes?.controlMeasureKind)} {el.doc ? `· ${el.doc}` : ''}
                                                                    </td>
                                                                )}
                                                                {librarySubTab === 'failure-modes' && (
                                                                    <>
                                                                        <td style={{ padding: '7px 10px', fontSize: 12, color: COLOR.secondary }}>{String(el.attributes?.effect ?? el.doc ?? '—')}</td>
                                                                        <td style={{ padding: '7px 8px', textAlign: 'center', fontFamily: 'monospace', fontSize: 12, whiteSpace: 'nowrap' }}>
                                                                            {el.attributes?.rbm ? String(el.attributes.rbm) : '—'} → {el.attributes?.ram ? String(el.attributes.ram) : '—'}
                                                                        </td>
                                                                    </>
                                                                )}
                                                                {librarySubTab === 'items-units' && (
                                                                    <>
                                                                        <td style={{ padding: '7px 10px', fontSize: 12, color: COLOR.secondary }}>{ontologyLabel(model.registries, ok)}</td>
                                                                        <td style={{ padding: '7px 8px', textAlign: 'center', fontSize: 11.5, fontWeight: 600, color: COLOR.secondary }}>
                                                                            {niceEnum(el.attributes?.safetyClass ?? el.attributes?.softwareSafetyClass)}
                                                                        </td>
                                                                    </>
                                                                )}
                                                                <td style={{ padding: '7px 8px', textAlign: 'center', fontSize: 12, color: COLOR.muted }}>
                                                                    {links.length}
                                                                </td>
                                                            </tr>
                                                        );
                                                    })}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </PageSection>
                    );
                })() : activeTab === 'matrix' ? (
                    <div style={{ display: 'grid', gap: 18 }}>
                        <div style={{ border: `1px solid ${COLOR.border}`, borderRadius: 12, background: COLOR.surface, padding: 18 }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
                                <div>
                                    <h3 style={{ margin: 0, fontSize: 16, color: COLOR.primary }}>Risk Acceptability Matrix (ISO 14971)</h3>
                                    <p style={{ margin: '4px 0 0', fontSize: 12.5, color: COLOR.muted }}>
                                        {data.matrices[0]?.attributes?.acceptabilityThresholds
                                            ? String(data.matrices[0].attributes.acceptabilityThresholds)
                                            : 'Severity × Probability distribution of scored risks for the selected system.'}
                                    </p>
                                </div>
                                <Segmented
                                    label="Matrix score stage"
                                    options={[
                                        { value: 'initial' as const, label: 'Initial (Pre-control)' },
                                        { value: 'residual' as const, label: 'Residual (Post-control)' },
                                    ]}
                                    value={matrixMode}
                                    onChange={setMatrixMode}
                                />
                            </div>
                            <div style={{ overflowX: 'auto' }}>
                                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                                    <thead>
                                        <tr>
                                            <th style={{ textAlign: 'left', padding: '8px 10px', border: `1px solid ${COLOR.borderLight}`, background: COLOR.surfaceAlt, color: COLOR.muted }}>
                                                Severity ↓ / Probability →
                                            </th>
                                            {PROBABILITY_ORDER.map((p, idx) => (
                                                <th key={p} style={{ textAlign: 'center', padding: '8px 8px', border: `1px solid ${COLOR.borderLight}`, background: COLOR.surfaceAlt, color: COLOR.primary, fontWeight: 600 }}>
                                                    <div>P{idx}</div>
                                                    <div style={{ fontSize: 10.5, fontWeight: 500, color: COLOR.muted }}>{niceEnum(p)}</div>
                                                </th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {[...SEVERITY_ORDER].reverse().map((sev, revIdx) => {
                                            const sevScore = SEVERITY_ORDER.length - revIdx;
                                            return (
                                                <tr key={sev}>
                                                    <td style={{ padding: '8px 10px', border: `1px solid ${COLOR.borderLight}`, background: COLOR.surfaceAlt, fontWeight: 600, color: COLOR.primary, whiteSpace: 'nowrap' }}>
                                                        S{sevScore} · {niceEnum(sev)}
                                                    </td>
                                                    {PROBABILITY_ORDER.map((prob, probScore) => {
                                                        const items = matrixCounts.get(`${sev}|${prob}`) ?? [];
                                                        const score = sevScore + probScore;
                                                        const cellBg = score > 7 ? '#FEE2E2' : score >= 6 ? '#FEF3C7' : '#DCFCE7';
                                                        const cellFg = score > 7 ? '#991B1B' : score >= 6 ? '#92400E' : '#166534';
                                                        return (
                                                            <td key={prob} style={{
                                                                textAlign: 'center', padding: '10px 8px',
                                                                border: `1px solid ${COLOR.borderLight}`,
                                                                background: cellBg, color: cellFg,
                                                                fontWeight: items.length > 0 ? 700 : 400,
                                                            }}>
                                                                {items.length > 0 ? (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => { setActiveTab('sha'); setSelectedId(items[0].id); }}
                                                                        title={`Score ${score}: ${items.length} risk${items.length === 1 ? '' : 's'}`}
                                                                        style={{
                                                                            border: 0, background: 'rgba(255,255,255,0.75)', borderRadius: 999,
                                                                            padding: '2px 10px', fontWeight: 700, fontSize: 12.5, color: cellFg, cursor: 'pointer',
                                                                        }}
                                                                    >
                                                                        {items.length}
                                                                    </button>
                                                                ) : (
                                                                    <span style={{ opacity: 0.35 }}>0</span>
                                                                )}
                                                            </td>
                                                        );
                                                    })}
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        {/* Hazards library summary */}
                        <div style={{ border: `1px solid ${COLOR.border}`, borderRadius: 12, background: COLOR.surface, overflow: 'hidden' }}>
                            <div style={{ padding: '10px 14px', background: COLOR.surfaceAlt, borderBottom: `1px solid ${COLOR.border}`, fontWeight: 650, fontSize: 13.5, color: COLOR.primary }}>
                                Hazard Library & Mitigation Coverage ({data.hazards.length})
                            </div>
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                                <thead>
                                    <tr style={{ background: '#FAFBFD', borderBottom: `1px solid ${COLOR.borderLight}` }}>
                                        <th style={{ textAlign: 'left', padding: '6px 10px', fontSize: 11, color: COLOR.muted, width: 100 }}>ID</th>
                                        <th style={{ textAlign: 'left', padding: '6px 10px', fontSize: 11, color: COLOR.muted }}>Hazard</th>
                                        <th style={{ textAlign: 'left', padding: '6px 10px', fontSize: 11, color: COLOR.muted, width: 140 }}>Mitigations</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {data.hazards.map((h, i) => {
                                        const mits = data.mitigationsById.get(h.id) ?? [];
                                        return (
                                            <tr key={h.id} style={{ borderTop: i === 0 ? 0 : `1px solid ${COLOR.borderLight}`, background: i % 2 === 0 ? COLOR.surface : '#FAFBFD' }}>
                                                <td style={{ padding: '6px 10px', fontFamily: 'monospace', fontSize: 11.5, color: COLOR.muted }}>{String(h.attributes?.providedId ?? h.shortId ?? '—')}</td>
                                                <td style={{ padding: '6px 10px' }}>
                                                    <button type="button" onClick={() => openProfile(h)} style={{ border: 0, background: 'none', padding: 0, color: '#0F628B', cursor: 'pointer', fontWeight: 500, fontSize: 12.5 }}>
                                                        {h.name}
                                                    </button>
                                                </td>
                                                <td style={{ padding: '6px 10px', fontSize: 12, color: mits.length ? '#047857' : '#B42318', fontWeight: 600 }}>
                                                    {mits.length ? `${mits.length} control${mits.length === 1 ? '' : 's'}` : 'Unmitigated'}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                ) : tabBaseItems.length === 0 ? (
                    <PageEmpty
                        title={`No items in this analysis for ${activeSystem?.name ?? 'this system'} yet`}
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
                        note={
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                                <span>{currentItems.length === tabBaseItems.length ? String(tabBaseItems.length) : `${currentItems.length} of ${tabBaseItems.length}`}</span>
                                <ViewSwitch
                                    views={['explorer', 'table'] as const}
                                    labels={{ explorer: 'Explorer', table: 'Sheet' }}
                                    value={layout}
                                    onChange={setLayout}
                                />
                            </span>
                        }
                    >
                    {layout === 'explorer' ? (
                    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(320px, 440px) minmax(0, 1fr)', gap: 16, alignItems: 'start' }}>
                        <style>{`
                            .risk-explorer-tree .ex-row { align-items: flex-start; padding-top: 2px; padding-bottom: 2px; }
                            .risk-explorer-tree .ex-row-chevron { margin-top: 4px; }
                            .risk-explorer-tree .ex-row-main { align-items: flex-start; }
                            .risk-explorer-tree .ex-row-main > svg { margin-top: 2px; }
                            .risk-explorer-tree .ex-row-label,
                            .risk-explorer-tree .ex-row-label .truncate {
                                white-space: normal !important;
                                overflow: visible !important;
                                text-overflow: unset !important;
                                overflow-wrap: anywhere;
                                line-height: 1.35;
                            }
                        `}</style>
                        <aside
                            aria-label="Risk items explorer"
                            className="risk-explorer-tree"
                            style={{
                                border: `1px solid ${COLOR.border}`,
                                borderRadius: 12,
                                background: COLOR.surface,
                                maxHeight: '72vh',
                                overflowY: 'auto',
                                overflowX: 'hidden',
                            }}
                        >
                            <div style={{
                                position: 'sticky', top: 0, zIndex: 2,
                                display: 'flex', alignItems: 'center', gap: 6,
                                padding: '8px 10px',
                                background: COLOR.surfaceAlt,
                                borderBottom: `1px solid ${COLOR.border}`,
                            }}>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                    <SearchField value={search} onChange={setSearch} placeholder="Find by ID, hazard, mode, effect…" />
                                </div>
                                <ToolButton
                                    label="Show packages as folders"
                                    pressed={groupByFolder}
                                    onClick={() => setGroupByFolder(v => !v)}
                                    title={groupByFolder ? 'Packages are folders. Click to show a flat list.' : 'Flat list. Click to show packages as folders.'}
                                >
                                    <FolderIcon open={false} pkg color={COLOR.secondary} />
                                </ToolButton>
                            </div>
                            <div style={{ padding: '4px 8px 4px 4px' }}>
                                {currentItems.length === 0 ? (
                                    <p style={{ margin: 12, fontSize: FONT.sm, color: COLOR.muted }}>No risk items match the current filters.</p>
                                ) : groupByFolder ? (
                                    (() => {
                                        const renderNode = (node: RiskForestNode, depth: number): React.ReactNode => {
                                            if (node.type === 'folder') {
                                                const expanded = expandedFolders.has(node.id);
                                                const total = countRiskForestItems(node);
                                                return (
                                                    <div key={node.id}>
                                                        <ExplorerFolderRow
                                                            id={node.id}
                                                            pkg
                                                            heading={depth === 0}
                                                            label={<span style={{ fontSize: 15, fontWeight: depth === 0 ? 600 : 500 }}>{node.name}</span>}
                                                            ariaLabel={node.name}
                                                            count={total}
                                                            expanded={expanded}
                                                            depth={depth}
                                                            onToggle={() => toggleFolder(node.id)}
                                                        />
                                                        {expanded && node.children.map(child => renderNode(child, depth + 1))}
                                                    </div>
                                                );
                                            }
                                            const el = node.element!;
                                            const active = inspectedEl?.id === el.id;
                                            return (
                                                <ExplorerTreeRow
                                                    key={el.id}
                                                    id={el.id}
                                                    depth={depth}
                                                    hasChildren={false}
                                                    expanded={false}
                                                    selected={active}
                                                    color={elementColor(el, model)}
                                                    label={<ExplorerElementIdentity element={el} selected={active} fontSize="14px" />}
                                                    onClick={() => setSelectedId(el.id)}
                                                />
                                            );
                                        };
                                        return folderTree.map(root => renderNode(root, 0));
                                    })()
                                ) : currentItems.map(el => {
                                    const active = inspectedEl?.id === el.id;
                                    return (
                                        <ExplorerTreeRow
                                            key={el.id}
                                            id={el.id}
                                            depth={0}
                                            hasChildren={false}
                                            expanded={false}
                                            selected={active}
                                            color={elementColor(el, model)}
                                            label={<ExplorerElementIdentity element={el} selected={active} fontSize="14px" />}
                                            onClick={() => setSelectedId(el.id)}
                                        />
                                    );
                                })}
                            </div>
                        </aside>

                        {/* Right: Tabbed Risk Inspector */}
                        <aside
                            aria-label="Risk detail inspector"
                            style={{
                                border: `1px solid ${COLOR.border}`,
                                borderRadius: 12,
                                background: COLOR.surface,
                                padding: 20,
                            }}
                        >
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

                                return (
                                    <div style={{ display: 'grid', gap: 12 }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                                            <div style={{ minWidth: 0 }}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: COLOR.muted, textTransform: 'uppercase' }}>
                                                    <span style={{ width: 8, height: 8, borderRadius: 999, background: color, flexShrink: 0 }} />
                                                    <span>{kindLabel}</span>
                                                    <span>· {String(inspectedEl.attributes?.providedId ?? inspectedEl.shortId ?? '')}</span>
                                                </div>
                                                <h3 style={{ margin: '4px 0 0', fontSize: 16, color: COLOR.primary, overflowWrap: 'anywhere' }}>{inspectedEl.name}</h3>
                                            </div>
                                            <button type="button" className="ui-pill" onClick={() => openProfile(inspectedEl)}>Open profile</button>
                                        </div>

                                        <Segmented
                                            label="Risk inspector tabs"
                                            options={[
                                                { value: 'chain' as InspectorTab, label: 'Risk Chain' },
                                                { value: 'properties' as InspectorTab, label: 'Properties' },
                                                { value: 'relations' as InspectorTab, label: `Relations (${linked.length})` },
                                            ]}
                                            value={inspectorTab}
                                            onChange={setInspectorTab}
                                        />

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
                                                    {(() => {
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
                                                        return (
                                                            <div style={{ paddingTop: 8, borderTop: `1px solid ${COLOR.borderLight}` }}>
                                                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
                                                                    <div style={{ fontSize: 11, fontWeight: 600, color: COLOR.muted }}>Assigned Component / Item ({assignedComps.length})</div>
                                                                    {writable && available.length > 0 && (
                                                                        <button
                                                                            type="button"
                                                                            className="ui-pill"
                                                                            style={{ fontSize: 11, padding: '2px 8px' }}
                                                                            onClick={() => { setAssigningComponent(v => !v); setAssignStatus(null); }}
                                                                        >
                                                                            {assigningComponent ? 'Cancel' : '+ Assign to component'}
                                                                        </button>
                                                                    )}
                                                                </div>
                                                                {assigningComponent && (
                                                                    <div style={{ marginBottom: 6 }}>
                                                                        <select
                                                                            aria-label="Assign to component"
                                                                            disabled={assignBusy}
                                                                            defaultValue=""
                                                                            onChange={e => { if (e.target.value) void handleAssignToComponent(inspectedEl, e.target.value); }}
                                                                            style={{ width: '100%', fontSize: 12, padding: '5px 8px', borderRadius: 6, border: `1px solid ${COLOR.border}`, background: '#FFFFFF' }}
                                                                        >
                                                                            <option value="" disabled>Choose a HW, SW, or Logical component…</option>
                                                                            {available.map(c => (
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
                                                        );
                                                    })()}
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
                                );
                            })() : (
                                <p style={{ margin: 0, fontSize: FONT.sm, color: COLOR.muted }}>Select a risk item on the left.</p>
                            )}
                        </aside>
                    </div>
                    ) : (
                        <div style={{ border: `1px solid ${COLOR.border}`, borderRadius: 10, background: COLOR.surface, overflow: 'hidden' }}>
                            <div style={{ maxHeight: '72vh', overflow: 'auto' }}>
                                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, minWidth: activeTab === 'clinical' ? 700 : 1180 }}>
                                    <thead style={{ position: 'sticky', top: 0, zIndex: 2 }}>
                                        {(activeTab === 'hw-dfmea' || activeTab === 'sw-dfmea' || activeTab === 'pfmea') ? (
                                            <>
                                                <tr style={{ background: '#EDF2F7' }}>
                                                    <th rowSpan={2} style={{ textAlign: 'left', padding: '6px 8px', fontSize: 11, fontWeight: 700, color: COLOR.primary, border: `1px solid ${COLOR.border}`, width: 92 }}>ID</th>
                                                    <th rowSpan={2} style={{ textAlign: 'left', padding: '6px 8px', fontSize: 11, fontWeight: 700, color: COLOR.primary, border: `1px solid ${COLOR.border}`, width: 135 }}>Item / Unit</th>
                                                    <th rowSpan={2} style={{ textAlign: 'left', padding: '6px 8px', fontSize: 11, fontWeight: 700, color: COLOR.primary, border: `1px solid ${COLOR.border}`, width: 190 }}>Failure Mode</th>
                                                    <th rowSpan={2} style={{ textAlign: 'left', padding: '6px 8px', fontSize: 11, fontWeight: 700, color: COLOR.primary, border: `1px solid ${COLOR.border}`, width: 190 }}>Failure Effect</th>
                                                    <th rowSpan={2} style={{ textAlign: 'left', padding: '6px 8px', fontSize: 11, fontWeight: 700, color: COLOR.primary, border: `1px solid ${COLOR.border}`, width: 140 }}>Hazard</th>
                                                    <th colSpan={3} style={{ textAlign: 'center', padding: '4px 6px', fontSize: 11, fontWeight: 700, color: '#1E3A8A', background: '#DBEAFE', border: `1px solid ${COLOR.border}` }}>Initial</th>
                                                    <th rowSpan={2} style={{ textAlign: 'left', padding: '6px 8px', fontSize: 11, fontWeight: 700, color: COLOR.primary, border: `1px solid ${COLOR.border}`, width: 210 }}>Risk Control Measures</th>
                                                    <th colSpan={3} style={{ textAlign: 'center', padding: '4px 6px', fontSize: 11, fontWeight: 700, color: '#065F46', background: '#D1FAE5', border: `1px solid ${COLOR.border}` }}>Residual</th>
                                                    <th rowSpan={2} style={{ textAlign: 'center', padding: '6px 6px', fontSize: 11, fontWeight: 700, color: COLOR.primary, border: `1px solid ${COLOR.border}`, width: 55 }}>RPN</th>
                                                </tr>
                                                <tr style={{ background: '#F8FAFC' }}>
                                                    <th style={{ textAlign: 'center', padding: '4px 6px', fontSize: 10.5, fontWeight: 600, color: '#1E3A8A', background: '#EFF6FF', border: `1px solid ${COLOR.border}`, width: 52 }}>Sev</th>
                                                    <th style={{ textAlign: 'center', padding: '4px 6px', fontSize: 10.5, fontWeight: 600, color: '#1E3A8A', background: '#EFF6FF', border: `1px solid ${COLOR.border}`, width: 52 }}>Occ</th>
                                                    <th style={{ textAlign: 'center', padding: '4px 6px', fontSize: 10.5, fontWeight: 700, color: '#1E3A8A', background: '#DBEAFE', border: `1px solid ${COLOR.border}`, width: 48 }}>RBM</th>
                                                    <th style={{ textAlign: 'center', padding: '4px 6px', fontSize: 10.5, fontWeight: 600, color: '#065F46', background: '#ECFDF5', border: `1px solid ${COLOR.border}`, width: 52 }}>Sev</th>
                                                    <th style={{ textAlign: 'center', padding: '4px 6px', fontSize: 10.5, fontWeight: 600, color: '#065F46', background: '#ECFDF5', border: `1px solid ${COLOR.border}`, width: 52 }}>Occ</th>
                                                    <th style={{ textAlign: 'center', padding: '4px 6px', fontSize: 10.5, fontWeight: 700, color: '#065F46', background: '#D1FAE5', border: `1px solid ${COLOR.border}`, width: 48 }}>RAM</th>
                                                </tr>
                                            </>
                                        ) : activeTab === 'clinical' ? (
                                            <tr style={{ background: '#EDF2F7' }}>
                                                <th style={{ textAlign: 'left', padding: '7px 10px', fontSize: 11, fontWeight: 700, color: COLOR.primary, border: `1px solid ${COLOR.border}`, width: 100 }}>ID</th>
                                                <th style={{ textAlign: 'left', padding: '7px 10px', fontSize: 11, fontWeight: 700, color: COLOR.primary, border: `1px solid ${COLOR.border}` }}>Harm / Clinical Event</th>
                                                <th style={{ textAlign: 'left', padding: '7px 10px', fontSize: 11, fontWeight: 700, color: COLOR.primary, border: `1px solid ${COLOR.border}` }}>Clinical Impact</th>
                                                <th style={{ textAlign: 'center', padding: '7px 8px', fontSize: 11, fontWeight: 700, color: COLOR.primary, border: `1px solid ${COLOR.border}`, width: 110 }}>Severity</th>
                                            </tr>
                                        ) : (
                                            <>
                                                <tr style={{ background: '#EDF2F7' }}>
                                                    <th rowSpan={2} style={{ textAlign: 'left', padding: '6px 8px', fontSize: 11, fontWeight: 700, color: COLOR.primary, border: `1px solid ${COLOR.border}`, width: 92 }}>Risk ID</th>
                                                    <th rowSpan={2} style={{ textAlign: 'left', padding: '6px 8px', fontSize: 11, fontWeight: 700, color: COLOR.primary, border: `1px solid ${COLOR.border}`, width: 140 }}>Hazard</th>
                                                    <th rowSpan={2} style={{ textAlign: 'left', padding: '6px 8px', fontSize: 11, fontWeight: 700, color: COLOR.primary, border: `1px solid ${COLOR.border}`, width: 200 }}>Hazardous Situation / Risk</th>
                                                    <th rowSpan={2} style={{ textAlign: 'left', padding: '6px 8px', fontSize: 11, fontWeight: 700, color: COLOR.primary, border: `1px solid ${COLOR.border}`, width: 165 }}>Harm</th>
                                                    <th colSpan={3} style={{ textAlign: 'center', padding: '4px 6px', fontSize: 11, fontWeight: 700, color: '#1E3A8A', background: '#DBEAFE', border: `1px solid ${COLOR.border}` }}>Initial</th>
                                                    <th rowSpan={2} style={{ textAlign: 'left', padding: '6px 8px', fontSize: 11, fontWeight: 700, color: COLOR.primary, border: `1px solid ${COLOR.border}`, width: 215 }}>Risk Controls / Mitigations</th>
                                                    <th colSpan={3} style={{ textAlign: 'center', padding: '4px 6px', fontSize: 11, fontWeight: 700, color: '#065F46', background: '#D1FAE5', border: `1px solid ${COLOR.border}` }}>Residual</th>
                                                    <th rowSpan={2} style={{ textAlign: 'center', padding: '6px 6px', fontSize: 11, fontWeight: 700, color: COLOR.primary, border: `1px solid ${COLOR.border}`, width: 98 }}>Acceptability</th>
                                                    <th rowSpan={2} style={{ textAlign: 'left', padding: '6px 8px', fontSize: 11, fontWeight: 700, color: COLOR.primary, border: `1px solid ${COLOR.border}`, width: 200 }}>AFAP / Benefit-Risk</th>
                                                </tr>
                                                <tr style={{ background: '#F8FAFC' }}>
                                                    <th style={{ textAlign: 'center', padding: '4px 6px', fontSize: 10.5, fontWeight: 600, color: '#1E3A8A', background: '#EFF6FF', border: `1px solid ${COLOR.border}`, width: 62 }}>Sev</th>
                                                    <th style={{ textAlign: 'center', padding: '4px 6px', fontSize: 10.5, fontWeight: 600, color: '#1E3A8A', background: '#EFF6FF', border: `1px solid ${COLOR.border}`, width: 66 }}>Prob</th>
                                                    <th style={{ textAlign: 'center', padding: '4px 6px', fontSize: 10.5, fontWeight: 700, color: '#1E3A8A', background: '#DBEAFE', border: `1px solid ${COLOR.border}`, width: 46 }}>RBM</th>
                                                    <th style={{ textAlign: 'center', padding: '4px 6px', fontSize: 10.5, fontWeight: 600, color: '#065F46', background: '#ECFDF5', border: `1px solid ${COLOR.border}`, width: 62 }}>Sev</th>
                                                    <th style={{ textAlign: 'center', padding: '4px 6px', fontSize: 10.5, fontWeight: 600, color: '#065F46', background: '#ECFDF5', border: `1px solid ${COLOR.border}`, width: 66 }}>Prob</th>
                                                    <th style={{ textAlign: 'center', padding: '4px 6px', fontSize: 10.5, fontWeight: 700, color: '#065F46', background: '#D1FAE5', border: `1px solid ${COLOR.border}`, width: 46 }}>RAM</th>
                                                </tr>
                                            </>
                                        )}
                                    </thead>
                                    <tbody>
                                        {currentItems.map((el, idx) => {
                                            const idText = String(el.attributes?.providedId ?? el.shortId ?? '—');
                                            const acc = acceptabilityTone(el.attributes?.acceptability);
                                            const rbm = el.attributes?.rbm ? String(el.attributes.rbm) : '—';
                                            const ram = el.attributes?.ram ? String(el.attributes.ram) : '—';
                                            const hzList = data.hazardsById.get(el.id) ?? [];
                                            const hmList = data.harmsById.get(el.id) ?? [];
                                            const mits = data.mitigationsById.get(el.id) ?? [];
                                            const linkedItem = (data.linkedById.get(el.id) ?? [])
                                                .map(x => x.el)
                                                .find(x => /(Software|Hardware|Physical|Soup|Ots|Function|Component|Module|Unit|Assembly|Subsystem)/i.test(x.kind));
                                            const cellBorder = `1px solid ${COLOR.borderLight}`;
                                            const rowBg = idx % 2 === 0 ? COLOR.surface : '#FAFBFD';
                                            return (
                                                <tr key={el.id} style={{ background: rowBg, verticalAlign: 'top' }}>
                                                    <td style={{ padding: '6px 8px', border: cellBorder, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: 11.5, color: COLOR.muted, whiteSpace: 'nowrap' }}>
                                                        {idText}
                                                    </td>
                                                    {(activeTab === 'hw-dfmea' || activeTab === 'sw-dfmea' || activeTab === 'pfmea') ? (
                                                        <>
                                                            <td style={{ padding: '6px 8px', border: cellBorder, color: COLOR.secondary }}>
                                                                {linkedItem ? <TableLink onOpen={() => openProfile(linkedItem)}>{linkedItem.name}</TableLink> : '—'}
                                                            </td>
                                                            <td style={{ padding: '6px 8px', border: cellBorder }}>
                                                                <TableLink onOpen={() => { setSelectedId(el.id); setLayout('explorer'); }}>{el.name}</TableLink>
                                                            </td>
                                                            <td style={{ padding: '6px 8px', border: cellBorder, color: COLOR.secondary }}>
                                                                {String(el.attributes?.effect ?? el.doc ?? '—')}
                                                            </td>
                                                            <td style={{ padding: '6px 8px', border: cellBorder, color: COLOR.secondary }}>
                                                                {hzList[0]?.name ?? '—'}
                                                            </td>
                                                            <td style={{ padding: '6px 6px', border: cellBorder, textAlign: 'center', background: '#F8FAFF' }}>{niceEnum(el.attributes?.severityRating ?? el.attributes?.severityEstimate)}</td>
                                                            <td style={{ padding: '6px 6px', border: cellBorder, textAlign: 'center', background: '#F8FAFF' }}>{niceEnum(el.attributes?.occurrenceRating ?? el.attributes?.probability)}</td>
                                                            <td style={{ padding: '6px 6px', border: cellBorder, textAlign: 'center', fontFamily: 'monospace', fontWeight: 700, background: '#EFF6FF' }}>{rbm}</td>
                                                            <td style={{ padding: '6px 8px', border: cellBorder, fontSize: 11.5 }}>
                                                                {mits.length ? (
                                                                    <div style={{ display: 'grid', gap: 2 }}>
                                                                        {mits.slice(0, 4).map(m => (
                                                                            <div key={m.id}><TableLink onOpen={() => openProfile(m)}>{String(m.attributes?.providedId ?? m.shortId ?? '')} {m.name}</TableLink></div>
                                                                        ))}
                                                                        {mits.length > 4 && <span style={{ color: COLOR.muted }}>+{mits.length - 4} more</span>}
                                                                    </div>
                                                                ) : <span style={{ color: '#B42318', fontWeight: 600 }}>None</span>}
                                                            </td>
                                                            <td style={{ padding: '6px 6px', border: cellBorder, textAlign: 'center', background: '#F6FEF9' }}>{niceEnum(el.attributes?.residualSeverityRating ?? el.attributes?.residualSeverityEstimate)}</td>
                                                            <td style={{ padding: '6px 6px', border: cellBorder, textAlign: 'center', background: '#F6FEF9' }}>{niceEnum(el.attributes?.residualOccurrenceRating ?? el.attributes?.residualProbabilityEstimate)}</td>
                                                            <td style={{ padding: '6px 6px', border: cellBorder, textAlign: 'center', fontFamily: 'monospace', fontWeight: 700, background: '#ECFDF5' }}>{ram}</td>
                                                            <td style={{ padding: '6px 6px', border: cellBorder, textAlign: 'center', fontFamily: 'monospace', color: COLOR.muted }}>{el.attributes?.rpn ? String(el.attributes.rpn) : '—'}</td>
                                                        </>
                                                    ) : activeTab === 'clinical' ? (
                                                        <>
                                                            <td style={{ padding: '6px 8px', border: cellBorder }}>
                                                                <TableLink onOpen={() => { setSelectedId(el.id); setLayout('explorer'); }}>{el.name}</TableLink>
                                                            </td>
                                                            <td style={{ padding: '6px 8px', border: cellBorder, color: COLOR.secondary }}>
                                                                {String(el.attributes?.clinicalImpact ?? el.doc ?? '—')}
                                                            </td>
                                                            <td style={{ padding: '6px 8px', border: cellBorder, textAlign: 'center', fontWeight: 600, color: COLOR.secondary }}>
                                                                {niceEnum(el.attributes?.severity ?? el.attributes?.severityEstimate)}
                                                            </td>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <td style={{ padding: '6px 8px', border: cellBorder, color: COLOR.secondary }}>
                                                                {hzList[0] ? <TableLink onOpen={() => openProfile(hzList[0])}>{hzList[0].name}</TableLink> : '—'}
                                                            </td>
                                                            <td style={{ padding: '6px 8px', border: cellBorder }}>
                                                                <TableLink onOpen={() => { setSelectedId(el.id); setLayout('explorer'); }}>{el.name}</TableLink>
                                                            </td>
                                                            <td style={{ padding: '6px 8px', border: cellBorder, color: COLOR.secondary }}>
                                                                {hmList[0] ? String(hmList[0].attributes?.clinicalImpact ?? hmList[0].name) : '—'}
                                                            </td>
                                                            <td style={{ padding: '6px 6px', border: cellBorder, textAlign: 'center', background: '#F8FAFF', fontSize: 11.5 }}>{niceEnum(el.attributes?.severityEstimate)}</td>
                                                            <td style={{ padding: '6px 6px', border: cellBorder, textAlign: 'center', background: '#F8FAFF', fontSize: 11.5 }}>{niceEnum(el.attributes?.probabilityEstimate)}</td>
                                                            <td style={{ padding: '6px 6px', border: cellBorder, textAlign: 'center', fontFamily: 'monospace', fontWeight: 700, background: '#EFF6FF' }}>{rbm}</td>
                                                            <td style={{ padding: '6px 8px', border: cellBorder, fontSize: 11.5 }}>
                                                                {mits.length ? (
                                                                    <div style={{ display: 'grid', gap: 2 }}>
                                                                        {mits.slice(0, 4).map(m => (
                                                                            <div key={m.id}><TableLink onOpen={() => openProfile(m)}>{String(m.attributes?.providedId ?? m.shortId ?? '')} {m.name}</TableLink></div>
                                                                        ))}
                                                                        {mits.length > 4 && <span style={{ color: COLOR.muted }}>+{mits.length - 4} more</span>}
                                                                    </div>
                                                                ) : <span style={{ color: '#B42318', fontWeight: 600 }}>None</span>}
                                                            </td>
                                                            <td style={{ padding: '6px 6px', border: cellBorder, textAlign: 'center', background: '#F6FEF9', fontSize: 11.5 }}>{niceEnum(el.attributes?.residualSeverityEstimate)}</td>
                                                            <td style={{ padding: '6px 6px', border: cellBorder, textAlign: 'center', background: '#F6FEF9', fontSize: 11.5 }}>{niceEnum(el.attributes?.residualProbabilityEstimate)}</td>
                                                            <td style={{ padding: '6px 6px', border: cellBorder, textAlign: 'center', fontFamily: 'monospace', fontWeight: 700, background: '#ECFDF5' }}>{ram}</td>
                                                            <td style={{ padding: '6px 6px', border: cellBorder, textAlign: 'center' }}>
                                                                <span style={{
                                                                    display: 'inline-block', padding: '2px 7px', borderRadius: 999,
                                                                    fontSize: 11, fontWeight: 600,
                                                                    background: acc.bg, color: acc.fg, border: `1px solid ${acc.border}`,
                                                                }}>
                                                                    {acc.label}
                                                                </span>
                                                            </td>
                                                            <td style={{ padding: '6px 8px', border: cellBorder, fontSize: 11.5, color: COLOR.secondary }}>
                                                                {el.attributes?.estimationBasis ? String(el.attributes.estimationBasis).slice(0, 140) : '—'}
                                                            </td>
                                                        </>
                                                    )}
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                    </PageSection>
                )}
            </PageFrame>
        </div>
    );
}
