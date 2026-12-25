// ─── Standalone Assurance & Functions pages ──────────────────────────────────
//
// Dedicated pages composed over Layer 2 widgets (useSystemScopedElements,
// FilterWorkbenchBar, ModelExplorerList, ElementInspector, ModelSheetTable):
//   - /risk           (RiskPage — ISO 14971 Risk Analysis)
//   - /human-factors  (HumanFactorsPage — IEC 62366-1 Human Factors & Use Errors)
//   - /cybersecurity  (CybersecurityPage — the cybersecurity layer, STRIDE categories and the attack surface)
//   - /verification   (VerificationPage — Verification & Validation cases, runs, evidence)
//   - /functions      (FunctionsPage — System Function tree & allocation)
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { functionalStructure, indexKinds, kindConformsTo, relationshipsOfType, type MemoElement, type MemoModelDTO } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { useSystemScopedElements } from '../hooks/useSystemScopedElements';
import { FilterWorkbenchBar, filtered, type ElementFilter } from '../components/widgets/FilterWorkbenchBar';
import { ModelExplorerList } from '../components/widgets/ModelExplorerList';
import { ElementInspector } from '../components/widgets/ElementInspector';
import { ModelSheetTable, type ModelColumn } from '../components/widgets/ModelSheetTable';
import { TileList, type TileItem } from '../components/TileViews';
import { SearchField, Segmented } from '../components/ui/Controls';
import { SystemSelect } from '../components/ui/SystemSelect';
import { DecompositionTree, type DecompositionNode } from '../components/ui/DecompositionTree';
import { GLYPHS } from '../components/ui/Cards';
import { PageEmpty, PageFrame, PageSection } from '../components/ui/PageFrame';
import { NewElementForm } from './NewElementForm';
import { RiskOperationsPage } from './RiskOperationsPage';
import { AttackSurfaceView, StorageView, ThreatCategoriesView } from './CybersecurityViews';
import { useGuideEvaluation } from '../lib/use-guide';
import { AttackTechniquesView, TriageView, VulnerabilitiesView, WeaknessesView } from './VulnerabilityViews';
import { useNavigation } from '../navigation/use-navigation';
import { FunctionalWorkbench } from './FunctionalWorkbench';
import { SpectraAssertionsView } from './SpectraAssertionsView';
import { FunctionTestCoverageView, TestWorkflowsView } from './TestWorkflowsView';
import { SystemDocuments } from './SystemDocuments';
import { ontologyLabel } from '../lib/ontology-labels';
import { securityItemsOfSystem } from '@engine/browser';
import { byShortId } from '../lib/system-scope';
import { elementUrl } from '../router';
import { COLOR, FONT } from '../styles/tokens';

const HF_KINDS = ['UseError', 'UIElement', 'UserInterface'];
const CYBER_KINDS = ['CybersecurityAsset', 'Threat', 'Vulnerability', 'CyberMitigation', 'SecurityRequirement'];
const VV_KINDS = ['TestWorkflow', 'TestScenario', 'VerificationCase', 'ValidationCase', 'TestRun', 'TestStep', 'ClinicalEvaluation'];

type CatalogLayout = 'explorer' | 'table' | 'tiles' | 'diagram';

function firstLine(text?: string): string {
    if (!text) return '';
    const line = text.trim().split(/\r?\n/)[0]?.trim() ?? '';
    return line.length > 140 ? `${line.slice(0, 137)}…` : line;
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

export function RiskPage({ view }: { view?: string }) {
    return <RiskOperationsPage view={view} />;
}

/** Another reading of a page's elements, beside the list of them. */
interface ExtraView {
    id: string;
    label: string;
    /** False where the page's own Add buttons add nothing to what is shown. */
    adds?: boolean;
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
    allowWholeModel = false,
    itemsOf,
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
    /** Allow viewing the whole model when no concrete system is chosen (used by cross-system triage views). */
    allowWholeModel?: boolean;
    /** What the discipline has of one system beyond what is at home in it. */
    itemsOf?: (model: MemoModelDTO, systemId: string) => MemoElement[];
}) {
    const model = useModelStore(s => s.model);
    const guide = useModelStore(s => s.guide);
    const storeWorkspace = useModelStore(s => s.workspace);
    const connected = useModelStore(s => s.connected);
    const pinned = useModelStore(s => s.pinned);
    // The layer's kinds come from the method, which is read once asked for.
    useGuideEvaluation();
    const openProfile = useOpenElementProfile();

    const baseKinds = guide?.layers.find(l => l.name === layerName)?.elementKinds ?? fallbackKinds;

    const [wholeModelChoice, setWholeModelChoice] = useState<string | undefined>(undefined);
    const [kindFilter, setKindFilter] = useState<string | undefined>(undefined);
    const [search, setSearch] = useState('');
    const [layout, setLayout] = useState<CatalogLayout>('table');
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [addingKind, setAddingKind] = useState<string | null>(null);

    const scoped = useSystemScopedElements({
        scope: 'concrete-system',
        kinds: baseKinds,
        defaultToMostPopulated: !allowWholeModel,
        systemId: allowWholeModel && wholeModelChoice ? wholeModelChoice : undefined,
    });

    // When `allowWholeModel` is set (e.g. Cybersecurity triage), exclude SoS roots and allow `''` (Whole model).
    const concreteChoices = useMemo(() => {
        if (!allowWholeModel) return scoped.choices;
        const sosRoots = new Set((model?.workspaceMembership?.workspaces ?? []).filter(w => w.scope === 'sos').map(w => w.root));
        return scoped.choices.filter(c => !sosRoots.has(c.value));
    }, [allowWholeModel, scoped.choices, model]);

    const activeSystemId = allowWholeModel
        ? (wholeModelChoice !== undefined
            ? wholeModelChoice
            : (storeWorkspace && concreteChoices.some(c => c.value === storeWorkspace) ? storeWorkspace : ''))
        : (scoped.systemId ?? '');
    const activeSystem = activeSystemId ? model?.elements[activeSystemId] : undefined;

    const extra = extraViews.find(view => view.id === reading);
    const writable = connected && !pinned;

    // Whole-model elements when `allowWholeModel` is active and no concrete system is chosen; otherwise `scoped.elements`.
    const items = useMemo(() => {
        if (!model) return [] as MemoElement[];
        const registry = indexKinds(model.registries?.kinds ?? []);
        const wanted = (list: MemoElement[]) => list.filter(el => !el.isDefinition && baseKinds.some(k => kindConformsTo(el.kind, k, registry)));
        if (allowWholeModel && !activeSystemId) return wanted(Object.values(model.elements)).sort(byShortId);
        if (!itemsOf || !activeSystemId) return scoped.elements;
        return [...new Map([...scoped.elements, ...wanted(itemsOf(model, activeSystemId))].map(el => [el.id, el])).values()].sort(byShortId);
    }, [model, allowWholeModel, activeSystemId, scoped.elements, baseKinds, itemsOf]);

    const { linkedMap, childrenMap, hasParent } = useMemo(() => {
        if (!model) {
            return {
                linkedMap: new Map<string, MemoElement[]>(),
                childrenMap: new Map<string, MemoElement[]>(),
                hasParent: new Set<string>(),
            };
        }
        const byId = new Map(items.map(m => [m.id, m]));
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
        return { linkedMap: linked, childrenMap: kids, hasParent: parented };
    }, [model, items]);

    const kindFilters: ElementFilter[] = useMemo(() => {
        if (!model) return [];
        const map = new Map<string, number>();
        for (const el of items) map.set(el.kind, (map.get(el.kind) ?? 0) + 1);
        const sorted = [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
        if (sorted.length <= 1) return [];
        return sorted.map(([kind]) => ({
            id: kind,
            label: ontologyLabel(model.registries, kind),
            test: (el: MemoElement) => el.kind === kind,
        }));
    }, [model, items]);

    const term = search.trim().toLowerCase();
    const shown = useMemo(() => filtered(items, kindFilters, kindFilter).filter(el => {
        if (!term) return true;
        return [el.shortId, el.name, el.kind, el.doc].some(v => v && String(v).toLowerCase().includes(term));
    }), [items, kindFilters, kindFilter, term]);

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

    const sheetColumns: ModelColumn[] = useMemo(() => [
        { field: 'id', label: 'ID', width: 100 },
        {
            id: 'name',
            label: 'Name',
            value: el => el.name,
            render: el => {
                const text = firstLine(el.doc);
                return (
                    <div>
                        <button type="button" className="uc-link" onClick={() => openProfile(el)}>{el.name}</button>
                        {text && <div style={{ fontSize: FONT.xs, color: COLOR.muted, marginTop: 2 }}>{text}</div>}
                    </div>
                );
            },
        },
        { field: 'kind', label: 'Kind' },
        {
            id: 'links',
            label: 'Linked elements',
            value: el => {
                const links = linkedMap.get(el.id) ?? [];
                return links.slice(0, 4).map(l => l.shortId ?? l.name).join(', ') + (links.length > 4 ? ` +${links.length - 4}` : '') || '—';
            },
        },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    ], [linkedMap]);

    if (!model) return <p role="status" style={{ padding: 24 }}>Loading {title.toLowerCase()}…</p>;

    const selectedEl = shown.find(el => el.id === selectedId) ?? shown[0];

    return (
        <div data-testid={testId} style={{ display: 'contents' }}>
            <PageFrame
                wide
                title={title}
                tone={3}
                about={about}
                tools={
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: '100%' }}>
                        {extraViews.length > 0 && (
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                                <Segmented
                                    label="Read as"
                                    value={reading}
                                    onChange={onReading}
                                    wrap
                                    options={[{ value: '', label: 'Elements' }, ...extraViews.map(view => ({ value: view.id, label: view.label }))]}
                                />
                            </div>
                        )}
                        {allowWholeModel || extra ? (
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                                    {concreteChoices.length > 0 && (
                                        <SystemSelect
                                            tree
                                            label="System"
                                            leading={allowWholeModel ? [{ value: '', label: 'Whole model' }] : undefined}
                                            choices={concreteChoices}
                                            value={activeSystemId}
                                            onChange={id => {
                                                if (allowWholeModel) setWholeModelChoice(id);
                                                if (id) scoped.setSystem(id);
                                                setSelectedId(null);
                                            }}
                                        />
                                    )}
                                    {(extra || layout !== 'explorer') && (
                                        <SearchField value={search} onChange={setSearch} placeholder={`Find in ${title.toLowerCase()}…`} />
                                    )}
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                                    {!extra && (
                                        <FilterWorkbenchBar
                                            label={`${title} views`}
                                            scope={{ choices: [], systemId: activeSystemId, setSystem: scoped.setSystem, elements: items }}
                                            filters={kindFilters}
                                            filter={kindFilter}
                                            onFilter={setKindFilter}
                                            view={{
                                                value: layout,
                                                onChange: v => setLayout(v as CatalogLayout),
                                                views: ['explorer', 'table', 'tiles', 'diagram'] as const,
                                                labels: { explorer: 'Explorer', table: 'Table', tiles: 'Tiles', diagram: 'Tree' },
                                            }}
                                            add={addButtons.map(btn => ({ label: `+ ${btn.label}`, kinds: [btn.kind] }))}
                                            onAdded={id => setSelectedId(id)}
                                        />
                                    )}
                                    {extra && extra.adds !== false && writable && addButtons.map(btn => (
                                        <button key={btn.kind} type="button" className="ui-pill" onClick={() => setAddingKind(btn.kind)}>+ {btn.label}</button>
                                    ))}
                                </div>
                            </div>
                        ) : (
                            <FilterWorkbenchBar
                                label={`${title} filters`}
                                scope={{
                                    ...scoped,
                                    elements: items,
                                    setSystem: id => { scoped.setSystem(id); setSelectedId(null); },
                                }}
                                search={{ value: search, onChange: setSearch, placeholder: `Find in ${title.toLowerCase()}…` }}
                                filters={kindFilters}
                                filter={kindFilter}
                                onFilter={setKindFilter}
                                view={{
                                    value: layout,
                                    onChange: v => setLayout(v as CatalogLayout),
                                    views: ['explorer', 'table', 'tiles', 'diagram'] as const,
                                    labels: { explorer: 'Explorer', table: 'Table', tiles: 'Tiles', diagram: 'Tree' },
                                }}
                                add={addButtons.map(btn => ({ label: `+ ${btn.label}`, kinds: [btn.kind] }))}
                                onAdded={id => setSelectedId(id)}
                            />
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
                ) : shown.length === 0 && layout !== 'explorer' ? (
                    <PageEmpty title="Nothing matches the current filters." />
                ) : (
                    <PageSection title={title} note={shown.length === items.length ? String(items.length) : `${shown.length} of ${items.length}`}>
                        {layout === 'explorer' ? (
                            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(320px, 440px) minmax(0, 1fr)', gap: 16, alignItems: 'start' }}>
                                <ModelExplorerList
                                    label={`${title} explorer`}
                                    elements={shown}
                                    selectedId={selectedEl?.id}
                                    onSelect={el => setSelectedId(el.id)}
                                    systemId={activeSystemId || undefined}
                                    startFolders={false}
                                    searchPlaceholder={`Find in ${title.toLowerCase()}…`}
                                    empty="Nothing matches the current filters."
                                />
                                <ElementInspector
                                    elementId={selectedEl?.id}
                                    label={`${title} detail`}
                                />
                            </div>
                        ) : layout === 'table' ? (
                            <ModelSheetTable
                                label={`${title} table`}
                                elements={shown}
                                columns={sheetColumns}
                                selectedId={selectedEl?.id}
                                onOpen={openProfile}
                                exportName={testId}
                                empty="Nothing matches the current filters."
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
            allowWholeModel
            itemsOf={securityItemsOfSystem}
            reading={view}
            onReading={id => show({ type: 'cybersecurity', ...(id ? { view: id } : {}) })}
            extraViews={[
                { id: 'spectra', label: 'SPECTRA', render: context => <SpectraAssertionsView {...context} /> },
                { id: 'stride', label: 'STRIDE', render: context => <ThreatCategoriesView {...context} /> },
                { id: 'attack-surface', label: 'Attack surface', render: context => <AttackSurfaceView {...context} /> },
                { id: 'storage', label: 'Storage and boundaries', render: context => <StorageView {...context} /> },
                { id: 'triage', label: 'Triage', render: context => <TriageView {...context} /> },
                { id: 'vulnerabilities', label: 'Vulnerabilities', render: context => <VulnerabilitiesView {...context} /> },
                { id: 'weaknesses', label: 'Weaknesses', render: context => <WeaknessesView {...context} /> },
                { id: 'techniques', label: 'Attack techniques', render: context => <AttackTechniquesView {...context} /> },
                { id: 'documents', label: 'Documents', adds: false, render: ({ systemId, term }) => <SystemDocuments discipline="disciplineCybersecurity" systemId={systemId} term={term} /> },
            ]}
        />
    );
}

export function VerificationPage({ view }: { view?: string }) {
    const { show } = useNavigation();
    return (
        <DisciplineCatalogPage
            testId="verification-page"
            title="Verification & Validation"
            about="Test workflows, test scenarios, reusable test steps, verification and validation cases, test runs, and clinical evaluations."
            layerName="disciplineVerification"
            fallbackKinds={VV_KINDS}
            addButtons={[
                { kind: 'TestWorkflow', label: 'Add test workflow' },
                { kind: 'TestScenario', label: 'Add test scenario' },
                { kind: 'VerificationCase', label: 'Add verification case' },
                { kind: 'ValidationCase', label: 'Add validation case' },
                { kind: 'TestRun', label: 'Add test run' },
            ]}
            emptyText="Add a TestWorkflow, TestScenario, VerificationCase, or ValidationCase to track V&V coverage and evidence."
            reading={view}
            onReading={id => show({ type: 'verification', ...(id ? { view: id } : {}) })}
            extraViews={[
                { id: 'workflows', label: 'Test workflows & scenarios', render: context => <TestWorkflowsView {...context} /> },
                { id: 'function-coverage', label: 'Function → Test coverage', render: context => <FunctionTestCoverageView {...context} /> },
            ]}
        />
    );
}

export function FunctionsPage() {
    const model = useModelStore(s => s.model);
    const guide = useModelStore(s => s.guide);
    const connected = useModelStore(s => s.connected);
    const pinned = useModelStore(s => s.pinned);
    const openProfile = useOpenElementProfile();
    const [pickedSystem, setPickedSystem] = useState<string | undefined>(undefined);
    const [page, setPage] = useState<string | undefined>(undefined);
    const [artifactId, setArtifactId] = useState<string | undefined>(undefined);

    const scope = useSystemScopedElements({
        scope: 'sos-and-system',
        defaultToMostPopulated: false,
        systemId: pickedSystem,
    });

    const defaultSystem = useMemo(() => {
        if (!model) return '';
        const workspaces = model.workspaceMembership?.workspaces ?? [];
        const systemsOnly = scope.choices.filter(c => workspaces.find(w => w.root === c.value)?.scope === 'system');
        const withTree = systemsOnly.find(c => Boolean(functionalStructure(model, c.value).root));
        if (withTree) return withTree.value;
        const anyWithTree = scope.choices.find(c => Boolean(functionalStructure(model, c.value).root));
        if (anyWithTree) return anyWithTree.value;
        return systemsOnly[0]?.value ?? scope.choices[0]?.value ?? '';
    }, [model, scope.choices]);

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
    const effectiveWorkspace = (scope.systemId && (pickedSystem || Boolean(functionalStructure(model, scope.systemId).root)))
        ? scope.systemId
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
                {scope.choices.length > 0 && (
                    <SystemSelect
                        tree
                        label="System"
                        choices={scope.choices}
                        value={effectiveWorkspace ?? ''}
                        onChange={id => { setPickedSystem(id); scope.setSystem(id); setArtifactId(undefined); }}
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
