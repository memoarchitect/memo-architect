// ─── Standalone Assurance & Functions pages ──────────────────────────────────
//
// Dedicated pages decoupled from Guided Pathways (/method):
//   - /risk           (RiskPage — ISO 14971 Risk Analysis)
//   - /human-factors  (HumanFactorsPage — IEC 62366-1 Human Factors & Use Errors)
//   - /cybersecurity  (CybersecurityPage — the cybersecurity layer, STRIDE categories and the attack surface)
//   - /verification   (VerificationPage — Verification & Validation cases, runs, evidence)
//   - /functions      (FunctionsPage — System Function tree & allocation)
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { functionalStructure, indexKinds, kindConformsTo, relationshipsOfType, type MemoElement } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { Table, TableLink, TileList, ViewSwitch, type TileItem } from '../components/TileViews';
import { SearchField, Segmented } from '../components/ui/Controls';
import { SystemSelect } from '../components/ui/SystemSelect';
import { DecompositionTree, type DecompositionNode } from '../components/ui/DecompositionTree';
import { GLYPHS } from '../components/ui/Cards';
import { PageEmpty, PageFrame, PageSection } from '../components/ui/PageFrame';
import { NewElementForm } from './NewElementForm';
import { RiskAnalysis } from './RiskAnalysis';
import { AttackSurfaceView, ThreatCategoriesView } from './CybersecurityViews';
import { AttackTechniquesView, TriageView, VulnerabilitiesView, WeaknessesView } from './VulnerabilityViews';
import { useNavigation } from '../navigation/use-navigation';
import { FunctionalWorkbench } from './FunctionalWorkbench';
import { ontologyLabel } from '../lib/ontology-labels';
import { elementUrl } from '../router';
import { COLOR, FONT } from '../styles/tokens';

const RISK_KINDS = ['Hazard', 'HazardousSituation', 'Harm', 'RiskControl', 'FailureMode', 'Cause', 'SequenceOfEvents', 'RiskAnalysisRecord'];
const HF_KINDS = ['UseError', 'UseRelatedHazard', 'UseScenario', 'UIElement', 'UserInterface'];
const CYBER_KINDS = ['CybersecurityAsset', 'Threat', 'Vulnerability', 'CyberMitigation', 'SecurityRequirement'];
const VV_KINDS = ['VerificationCase', 'ValidationCase', 'TestRun', 'TestStep', 'ClinicalEvaluation', 'TestEvidence', 'VerificationEvidence'];

function firstLine(text?: string): string {
    if (!text) return '';
    const line = text.trim().split(/\r?\n/)[0]?.trim() ?? '';
    return line.length > 140 ? `${line.slice(0, 137)}…` : line;
}

function useRealSystems() {
    const model = useModelStore(s => s.model);
    const headerWorkspace = useModelStore(s => s.workspace);
    const [selectedSystem, setSelectedSystem] = useState<string>('');
    const realSystems = useMemo(() => {
        const ws = model?.workspaceMembership?.workspaces ?? [];
        return ws
            .filter(w => w.scope !== 'virtual' && Boolean(model?.elements[w.root]))
            .sort((x, y) => Number(y.scope === 'sos') - Number(x.scope === 'sos') || x.name.localeCompare(y.name, undefined, { numeric: true }));
    }, [model]);
    const activeSystemId = selectedSystem || (headerWorkspace && realSystems.some(w => w.root === headerWorkspace) ? headerWorkspace : '');
    const activeSystem = realSystems.find(w => w.root === activeSystemId);
    return { realSystems, activeSystemId, activeSystem, selectedSystem, setSelectedSystem };
}

function useOpenElementProfile() {
    const navigate = useNavigate();
    return (el: MemoElement | undefined) => {
        if (!el) return;
        useModelStore.getState().selectElement(el.id);
        useModelStore.getState().setActiveMode('catalog');
        useModelStore.getState().setActiveView({ type: 'element-detail', elementId: el.id });
        navigate(elementUrl(el));
    };
}

export function RiskPage() {
    const model = useModelStore(s => s.model);
    const guide = useModelStore(s => s.guide);
    const connected = useModelStore(s => s.connected);
    const pinned = useModelStore(s => s.pinned);
    const { realSystems, activeSystemId, setSelectedSystem, selectedSystem } = useRealSystems();
    const openProfile = useOpenElementProfile();

    if (!model) return <p role="status" style={{ padding: 24 }}>Loading risk analysis…</p>;
    const safetyKinds = guide?.layers.find(l => l.name === 'disciplineSafetyRisk')?.elementKinds ?? RISK_KINDS;

    return (
        <div data-testid="risk-page" style={{ display: 'contents' }}>
            <PageFrame
                wide
                title="Safety & Risk"
                tone={3}
                about="ISO 14971 risk management: hazards, hazardous situations, harms, failure modes, and risk controls."
                tools={realSystems.length > 0 && (
                    <SystemSelect
                        tree
                        label="System"
                        leading={[{ value: '', label: 'Whole model' }]}
                        choices={realSystems.map(w => ({ key: w.root, value: w.root, label: w.name, depth: w.scope === 'sos' ? 0 : 1 }))}
                        value={activeSystemId}
                        onChange={setSelectedSystem}
                    />
                )}
            >
                <RiskAnalysis
                    model={model}
                    workspace={activeSystemId || null}
                    kinds={safetyKinds}
                    canWrite={connected && !pinned}
                    onOpen={id => openProfile(model.elements[id])}
                />
            </PageFrame>
        </div>
    );
}

/** Another reading of a page's elements, beside the list of them. */
interface ExtraView {
    id: string;
    label: string;
    render: (context: { items: MemoElement[]; systemId: string; term: string; onOpen: (id: string) => void }) => ReactNode;
}

function DisciplineCatalogPage({
    testId,
    title,
    about,
    layerName,
    fallbackKinds,
    addButtons,
    emptyText,
    extraViews = [],
    reading = '',
    onReading = () => {},
}: {
    testId: string;
    title: string;
    about: string;
    layerName: string;
    fallbackKinds: readonly string[];
    addButtons: readonly { kind: string; label: string }[];
    emptyText: string;
    extraViews?: readonly ExtraView[];
    /** Which of `extraViews` is shown; none is the list of elements. */
    reading?: string;
    onReading?: (id: string) => void;
}) {
    const model = useModelStore(s => s.model);
    const guide = useModelStore(s => s.guide);
    const connected = useModelStore(s => s.connected);
    const pinned = useModelStore(s => s.pinned);
    const { realSystems, activeSystemId, activeSystem, setSelectedSystem } = useRealSystems();
    const openProfile = useOpenElementProfile();

    const [kindFilter, setKindFilter] = useState<string>('all');
    const [search, setSearch] = useState('');
    const [layout, setLayout] = useState<'table' | 'tiles' | 'diagram'>('table');
    const [addingKind, setAddingKind] = useState<string | null>(null);

    const extra = extraViews.find(view => view.id === reading);
    const writable = connected && !pinned;
    const baseKinds = guide?.layers.find(l => l.name === layerName)?.elementKinds ?? fallbackKinds;

    const { items, linkedMap, childrenMap, hasParent } = useMemo(() => {
        if (!model) {
            return {
                items: [] as MemoElement[],
                linkedMap: new Map<string, MemoElement[]>(),
                childrenMap: new Map<string, MemoElement[]>(),
                hasParent: new Set<string>(),
            };
        }
        const registry = indexKinds(model.registries?.kinds ?? []);
        const membership = model.workspaceMembership?.membership ?? {};
        const matched = Object.values(model.elements)
            .filter(el => {
                if (el.isDefinition) return false;
                if (!baseKinds.some(k => kindConformsTo(el.kind, k, registry))) return false;
                if (!activeSystemId) return true;
                return (membership[el.id] ?? []).includes(activeSystemId);
            })
            .sort((a, b) => (a.shortId ?? a.name).localeCompare(b.shortId ?? b.name, undefined, { numeric: true }));

        const byId = new Map(matched.map(m => [m.id, m]));
        const linked = new Map<string, MemoElement[]>();
        const kids = new Map<string, MemoElement[]>();
        const parented = new Set<string>();

        for (const rel of model.relationships) {
            if (byId.has(rel.sourceId) && model.elements[rel.targetId]) {
                const list = linked.get(rel.sourceId) ?? [];
                if (!list.some(x => x.id === rel.targetId)) list.push(model.elements[rel.targetId]);
                linked.set(rel.sourceId, list);
            }
            if (byId.has(rel.targetId) && model.elements[rel.sourceId]) {
                const list = linked.get(rel.targetId) ?? [];
                if (!list.some(x => x.id === rel.sourceId)) list.push(model.elements[rel.sourceId]);
                linked.set(rel.targetId, list);
            }
        }
        for (const rel of relationshipsOfType(model, 'composes')) {
            const p = byId.get(rel.sourceId);
            const c = byId.get(rel.targetId);
            if (p && c && p.id !== c.id) {
                const list = kids.get(p.id) ?? [];
                if (!list.some(x => x.id === c.id)) list.push(c);
                kids.set(p.id, list);
                parented.add(c.id);
            }
        }
        return { items: matched, linkedMap: linked, childrenMap: kids, hasParent: parented };
    }, [model, baseKinds, activeSystemId]);

    const kindCounts = useMemo(() => {
        const map = new Map<string, number>();
        for (const el of items) map.set(el.kind, (map.get(el.kind) ?? 0) + 1);
        return [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    }, [items]);

    const term = search.trim().toLowerCase();
    const shown = useMemo(() => items.filter(el => {
        if (kindFilter !== 'all' && el.kind !== kindFilter) return false;
        if (!term) return true;
        return [el.shortId, el.name, el.kind, el.doc].some(v => v && String(v).toLowerCase().includes(term));
    }), [items, kindFilter, term]);

    const treeBranches: DecompositionNode[] = useMemo(() => {
        if (!model || layout !== 'diagram') return [];
        const shownIds = new Set(shown.map(s => s.id));
        const toNode = (el: MemoElement, seen: Set<string>): DecompositionNode => {
            const nextSeen = new Set([...seen, el.id]);
            const kids = (childrenMap.get(el.id) ?? []).filter(c => shownIds.has(c.id) && !nextSeen.has(c.id));
            const links = linkedMap.get(el.id)?.length ?? 0;
            return {
                id: el.id,
                label: el.name,
                meta: [el.shortId, ontologyLabel(model.registries, el.kind), links ? `${links} link${links === 1 ? '' : 's'}` : undefined].filter((x): x is string => Boolean(x)),
                children: kids.map(c => toNode(c, nextSeen)),
            };
        };
        return shown.filter(el => !hasParent.has(el.id)).map(el => toNode(el, new Set()));
    }, [model, layout, shown, childrenMap, linkedMap, hasParent]);

    if (!model) return <p role="status" style={{ padding: 24 }}>Loading {title.toLowerCase()}…</p>;

    return (
        <div data-testid={testId} style={{ display: 'contents' }}>
            <PageFrame
                wide
                title={title}
                tone={3}
                about={about}
                tools={
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: '100%' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                                {realSystems.length > 0 && (
                                    <SystemSelect
                                        tree
                                        label="System"
                                        leading={[{ value: '', label: 'Whole model' }]}
                                        choices={realSystems.map(w => ({ key: w.root, value: w.root, label: w.name, depth: w.scope === 'sos' ? 0 : 1 }))}
                                        value={activeSystemId}
                                        onChange={setSelectedSystem}
                                    />
                                )}
                                <SearchField value={search} onChange={setSearch} placeholder={`Find in ${title.toLowerCase()}…`} />
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                                {extraViews.length > 0 && (
                                    <Segmented
                                        label="Read as"
                                        value={reading}
                                        onChange={onReading}
                                        wrap
                                        options={[{ value: '', label: 'Elements' }, ...extraViews.map(view => ({ value: view.id, label: view.label }))]}
                                    />
                                )}
                                {!extra && (
                                    <ViewSwitch
                                        views={['table', 'tiles', 'diagram'] as const}
                                        labels={{ table: 'Table', tiles: 'Tiles', diagram: 'Tree' }}
                                        value={layout}
                                        onChange={setLayout}
                                    />
                                )}
                                {writable && addButtons.map(btn => (
                                    <button key={btn.kind} type="button" className="ui-pill" onClick={() => setAddingKind(btn.kind)}>+ {btn.label}</button>
                                ))}
                            </div>
                        </div>
                        {!extra && kindCounts.length > 1 && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                <button type="button" className="op-pill" aria-pressed={kindFilter === 'all'} onClick={() => setKindFilter('all')}>
                                    All <small>{items.length}</small>
                                </button>
                                {kindCounts.map(([kind, count]) => (
                                    <button key={kind} type="button" className="op-pill" aria-pressed={kindFilter === kind} onClick={() => setKindFilter(kind)}>
                                        {ontologyLabel(model.registries, kind)} <small>{count}</small>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                }
            >
                {addingKind && (
                    <div style={{ marginBottom: 16 }}>
                        <NewElementForm
                            model={model}
                            kinds={[addingKind]}
                            preferredFile={activeSystemId ? model.elements[activeSystemId]?.file : undefined}
                            addLabel={`Add ${addingKind}`}
                            initiallyOpen
                            onCreated={() => setAddingKind(current => (current === addingKind ? null : current))}
                            onCancel={() => setAddingKind(null)}
                        />
                    </div>
                )}

                {extra ? extra.render({ items, systemId: activeSystemId, term, onOpen: id => openProfile(model.elements[id]) }) : items.length === 0 ? (
                    <PageEmpty title={activeSystem ? `No ${title.toLowerCase()} in ${activeSystem.name} yet` : `No ${title.toLowerCase()} yet`} text={emptyText} />
                ) : shown.length === 0 ? (
                    <PageEmpty title="Nothing matches the current filters." />
                ) : (
                    <PageSection title={title} note={shown.length === items.length ? String(items.length) : `${shown.length} of ${items.length}`}>
                        {layout === 'table' ? (
                            <Table
                                columns={['ID', 'Name', 'Kind', 'Linked elements']}
                                rows={shown.map(el => {
                                    const links = linkedMap.get(el.id) ?? [];
                                    const text = firstLine(el.doc);
                                    return {
                                        id: el.id,
                                        onOpen: () => openProfile(el),
                                        cells: [
                                            el.shortId ?? '—',
                                            <div key="n">
                                                <TableLink onOpen={() => openProfile(el)}>{el.name}</TableLink>
                                                {text && <div style={{ fontSize: FONT.xs, color: COLOR.muted, marginTop: 2 }}>{text}</div>}
                                            </div>,
                                            ontologyLabel(model.registries, el.kind),
                                            links.slice(0, 4).map(l => l.shortId ?? l.name).join(', ') + (links.length > 4 ? ` +${links.length - 4}` : '') || '—',
                                        ],
                                    };
                                })}
                            />
                        ) : layout === 'tiles' ? (
                            <TileList
                                view="tiles"
                                label={title}
                                columns={['ID', 'Name', 'Kind']}
                                glyph={GLYPHS.page}
                                items={shown.map((el): TileItem => {
                                    const links = linkedMap.get(el.id)?.length ?? 0;
                                    return {
                                        id: el.id,
                                        title: el.shortId ? `${el.shortId} · ${el.name}` : el.name,
                                        meta: [ontologyLabel(model.registries, el.kind), links ? `${links} link${links === 1 ? '' : 's'}` : undefined].filter(Boolean).join(' · '),
                                        glyph: GLYPHS.page,
                                        cells: [el.shortId ?? '—', el.name, ontologyLabel(model.registries, el.kind)],
                                        onOpen: () => openProfile(el),
                                    };
                                })}
                            />
                        ) : (
                            <DecompositionTree
                                fit
                                rootLabel={activeSystem ? `${activeSystem.name} · ${title}` : title}
                                branches={treeBranches}
                                onSelect={id => openProfile(model.elements[id])}
                            />
                        )}
                    </PageSection>
                )}
            </PageFrame>
        </div>
    );
}

export function HumanFactorsPage() {
    return (
        <DisciplineCatalogPage
            testId="human-factors-page"
            title="Human Factors"
            about="IEC 62366-1 usability engineering: use errors, use-related risks, and user interface safeguards."
            layerName="disciplineHumanFactors"
            fallbackKinds={HF_KINDS}
            addButtons={[{ kind: 'UseError', label: 'Add use error' }]}
            emptyText="Add a UseError element to start tracking human factors analysis."
        />
    );
}

export function CybersecurityPage({ view }: { view?: string }) {
    const { show } = useNavigation();
    return (
        <DisciplineCatalogPage
            testId="cybersecurity-page"
            title="Cybersecurity"
            about="What can be attacked, how, and how it is mitigated. The attack surface is worked out from the architecture."
            layerName="disciplineCybersecurity"
            fallbackKinds={CYBER_KINDS}
            addButtons={[{ kind: 'CybersecurityAsset', label: 'Add asset' }, { kind: 'Threat', label: 'Add threat' }]}
            emptyText="Add a cybersecurity asset or a threat to start the analysis."
            reading={view}
            onReading={id => show({ type: 'cybersecurity', ...(id ? { view: id } : {}) })}
            extraViews={[
                { id: 'stride', label: 'STRIDE', render: context => <ThreatCategoriesView {...context} /> },
                { id: 'attack-surface', label: 'Attack surface', render: context => <AttackSurfaceView {...context} /> },
                { id: 'triage', label: 'Triage', render: context => <TriageView {...context} /> },
                { id: 'vulnerabilities', label: 'Vulnerabilities', render: context => <VulnerabilitiesView {...context} /> },
                { id: 'weaknesses', label: 'Weaknesses', render: context => <WeaknessesView {...context} /> },
                { id: 'techniques', label: 'Attack techniques', render: context => <AttackTechniquesView {...context} /> },
            ]}
        />
    );
}

export function VerificationPage() {
    return (
        <DisciplineCatalogPage
            testId="verification-page"
            title="Verification & Validation"
            about="Verification cases, validation cases, test runs, test steps, and clinical evaluations."
            layerName="disciplineVerification"
            fallbackKinds={VV_KINDS}
            addButtons={[
                { kind: 'VerificationCase', label: 'Add verification case' },
                { kind: 'ValidationCase', label: 'Add validation case' },
            ]}
            emptyText="Add a VerificationCase or ValidationCase to track V&V coverage and evidence."
        />
    );
}

export function FunctionsPage() {
    const model = useModelStore(s => s.model);
    const guide = useModelStore(s => s.guide);
    const connected = useModelStore(s => s.connected);
    const pinned = useModelStore(s => s.pinned);
    const { realSystems, activeSystemId, setSelectedSystem, selectedSystem } = useRealSystems();
    const openProfile = useOpenElementProfile();
    const [page, setPage] = useState<string | undefined>(undefined);
    const [artifactId, setArtifactId] = useState<string | undefined>(undefined);

    const systemsOnly = useMemo(
        () => realSystems.filter(w => w.scope === 'system'),
        [realSystems],
    );
    const defaultSystem = useMemo(() => {
        if (!model) return '';
        const withTree = systemsOnly.find(w => Boolean(functionalStructure(model, w.root).root));
        if (withTree) return withTree.root;
        const anyWithTree = realSystems.find(w => Boolean(functionalStructure(model, w.root).root));
        if (anyWithTree) return anyWithTree.root;
        return systemsOnly[0]?.root ?? realSystems[0]?.root ?? '';
    }, [model, systemsOnly, realSystems]);

    if (!model) return <p role="status" style={{ padding: 24 }}>Loading functions…</p>;
    const row = guide?.layers.find(l => l.workbench === 'functional') ?? {
        id: 'layerFunctional',
        name: 'layerFunctional',
        label: 'Functions',
        axis: 'architecture',
        workbench: 'functional',
        elementKinds: ['SystemFunction', 'FunctionalFlow'],
        stages: [],
        viewpoints: [],
        importable: false,
        methodology: '',
    };
    const effectiveWorkspace = (activeSystemId && realSystems.some(w => w.root === activeSystemId) && (selectedSystem || Boolean(functionalStructure(model, activeSystemId).root)))
        ? activeSystemId
        : (defaultSystem || null);

    return (
        <main data-testid="functions-page" style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0, background: 'var(--color-bg)', overflow: 'auto' }}>
            <header style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap',
                padding: '16px 28px 12px', borderBottom: '1px solid var(--color-border, #e2e8f0)', background: 'var(--color-surface, #fff)',
            }}>
                <div>
                    <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, color: 'var(--color-text, #0b1e2d)' }}>Functions</h1>
                    <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--color-text-secondary, #64748b)' }}>
                        System function hierarchy, functional flows, and allocation to system components.
                    </p>
                </div>
                {realSystems.length > 0 && (
                    <SystemSelect
                        tree
                        label="System"
                        choices={realSystems.map(w => ({ key: w.root, value: w.root, label: w.name, depth: w.scope === 'sos' ? 0 : 1 }))}
                        value={effectiveWorkspace ?? ''}
                        onChange={id => { setSelectedSystem(id); setArtifactId(undefined); }}
                        style={{ maxWidth: 320 }}
                    />
                )}
            </header>
            <FunctionalWorkbench
                key={effectiveWorkspace ?? 'none'}
                model={model}
                row={row as never}
                workspace={effectiveWorkspace}
                canWrite={connected && !pinned}
                page={page}
                onPage={setPage}
                artifactId={artifactId}
                onSelection={id => setArtifactId(id)}
                onFunctional={id => { if (id) openProfile(model.elements[id]); }}
            />
        </main>
    );
}
