import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { MemoElement, MemoModelDTO } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { WorkbenchToolbar } from '../components/WorkbenchToolbar';
import { useToolMenu } from '../components/ToolsAppLauncher';
import { FlowExplorer } from '../components/ui/FlowExplorer';
import { ExploreTile } from '../components/ui/ExploreSection';
import { GLYPHS } from '../components/ui/Cards';
import { resolveElementImageUrl, useProjectAssets } from '../lib/explore-images';
import { exploreRoots } from '../lib/hierarchy-explore';
import { clinicalProcedures } from '../lib/clinical-procedures';
import './clinical-home.css';

type Catalog = ReturnType<typeof clinicalProcedures>;

const IGNORED_ATTRS = new Set(['providedId', 'label', 'shortDescription', 'sourceReference', 'useCaseKind', 'scenarioKind', 'usageType']);

/** All non-empty raw attributes for the Properties tab (clean key-value table). */
function elementProperties(el: MemoElement): { label: string; value: string }[] {
    const rows: { label: string; value: string }[] = [
        { label: 'Type', value: el.kind },
    ];
    if (el.shortId) rows.push({ label: 'ID', value: el.shortId });
    for (const [key, raw] of Object.entries(el.attributes ?? {})) {
        if (raw === undefined || raw === null || raw === '') continue;
        const value = typeof raw === 'string' ? raw : String(raw);
        if (!value.trim()) continue;
        rows.push({ label: humanizeKey(key), value: value.trim() });
    }
    return rows;
}

function humanizeKey(key: string): string {
    const known: Record<string, string> = {
        goalStatement: 'Goal',
        successOutcome: 'Endpoint',
        failureOutcome: 'Challenges / failure outcome',
        preCondition: 'Pre-condition',
        postCondition: 'Post-condition',
        trigger: 'Trigger',
        clinicalObjective: 'Clinical objective',
        anesthesiaRequirement: 'Anesthesia',
        procedureCode: 'Procedure code',
        pathSummary: 'Path summary',
    };
    return known[key] ?? key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, c => c.toUpperCase());
}

/** Ontology-driven attribute rows for any clinical element (use case, workflow, scenario). */
function elementProfileFields(el: MemoElement): { label: string; value: string }[] {
    const rows: { label: string; value: string }[] = [];
    for (const [key, raw] of Object.entries(el.attributes ?? {})) {
        if (IGNORED_ATTRS.has(key) || raw === undefined || raw === null || raw === '') continue;
        const value = typeof raw === 'string' ? raw : String(raw);
        if (!value.trim()) continue;
        rows.push({ label: humanizeKey(key), value: value.trim() });
    }
    if (el.doc && el.doc.trim()) {
        rows.push({ label: 'Description', value: el.doc.trim() });
    }
    return rows;
}

/** Shared Tiles | Table switcher matching System Explorer's view toggle. */
function TileTableToggle({ mode, onChange }: { mode: 'tiles' | 'table'; onChange: (m: 'tiles' | 'table') => void }) {
    return (
        <div className="ch-view-bar">
            <div className="ch-segmented" role="group" aria-label="Display mode">
                <button type="button" aria-pressed={mode === 'tiles'} onClick={() => onChange('tiles')}>Tiles</button>
                <button type="button" aria-pressed={mode === 'table'} onClick={() => onChange('table')}>Table</button>
            </div>
        </div>
    );
}

/** Mirrors System Explorer's `SectionTabs` — one clean tab per relation. */
function RelationTabs<K extends string>({ label, tabs, active, onSelect }: {
    label: string;
    tabs: readonly (readonly [K, string, number | undefined])[];
    active: K;
    onSelect: (key: K) => void;
}) {
    return (
        <nav className="ch-tabs" role="tablist" aria-label={label}>
            {tabs.map(([key, title, count]) => (
                <button
                    type="button"
                    role="tab"
                    key={key}
                    aria-selected={active === key}
                    className="ch-tab"
                    onClick={() => onSelect(key)}
                >
                    <span>{title}</span>
                    {count !== undefined && <span className="ch-tab-badge">{count}</span>}
                </button>
            ))}
        </nav>
    );
}

/** Standalone top-level route `/clinical` — 4-level hierarchical explorer mirroring System Explorer's relation tabs. */
export function ClinicalExplorerPage() {
    const model = useModelStore(s => s.model);
    const setActiveMode = useModelStore(s => s.setActiveMode);
    const setActiveView = useModelStore(s => s.setActiveView);
    const navigate = useNavigate();
    const { modeling } = useToolMenu();
    const assets = useProjectAssets();

    const catalog = useMemo(() => (model ? clinicalProcedures(model) : null), [model]);
    const pictures = useMemo(() => new Map(assets.filter(a => a.folder === 'clinical')
        .map(a => [a.name.replace(/\.[^.]+$/, ''), a.url])), [assets]);

    const rootSystem = useMemo(() => {
        if (!model) return null;
        const roots = exploreRoots(model);
        return roots.find(r => r.bucket === 'sos') ?? roots[0] ?? null;
    }, [model]);

    function goHome() {
        setActiveMode('dashboard');
        setActiveView({ type: 'dashboard' });
        navigate('/');
    }

    function goSystems() {
        setActiveMode('diagram');
        if (rootSystem) {
            setActiveView({ type: 'explore', nodeId: rootSystem.targetId });
            navigate(`/explore?node=${encodeURIComponent(rootSystem.targetId)}`);
        } else {
            setActiveView({ type: 'explore' });
            navigate('/explore');
        }
    }

    const [params] = useSearchParams();
    const editClinicalTool = modeling.find(tool => tool.id === 'clinical');
    function openClinicalAuthoring() {
        const artifactId = params.get('scenario') ?? params.get('workflow') ?? params.get('goal') ?? params.get('group') ?? undefined;
        if (artifactId) {
            setActiveMode('diagram');
            setActiveView({ type: 'pathway', layer: 'operational', work: 'clinical', artifactId });
            navigate(`/method/operational?work=clinical&artifact=${encodeURIComponent(artifactId)}`);
            return;
        }
        editClinicalTool?.onLaunch();
    }
    const editClinical = editClinicalTool ? openClinicalAuthoring : undefined;

    return (
        <>
            <WorkbenchToolbar />
            <main className="el-page" data-testid="clinical-explorer-page">
                <div className="el-content">
                    <nav className="ch-topnav" aria-label="Clinical explorer navigation">
                        <button type="button" className="ch-back" onClick={goHome}>← Home</button>
                        <div className="ch-topnav-actions">
                            {rootSystem && (
                                <button type="button" className="ch-ghost" onClick={goSystems}>
                                    Explore system →
                                </button>
                            )}
                            {editClinical && (
                                <button
                                    type="button"
                                    className="ch-edit"
                                    title="Open Clinical Use Case Explorer"
                                    onClick={editClinical}
                                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                                >
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                        <rect x="3" y="3" width="7" height="5" rx="1" />
                                        <rect x="14" y="16" width="7" height="5" rx="1" />
                                        <path d="M6.5 8v10.5H14" />
                                    </svg>
                                    Clinical Use Case Explorer
                                </button>
                            )}
                        </div>
                    </nav>
                    {catalog && (catalog.goals.length > 0 || catalog.workflows.length > 0) ? (
                        <ClinicalHome model={model} catalog={catalog} pictures={pictures} />
                    ) : (
                        <section className="ch-empty">
                            <h1>Clinical</h1>
                            <p>This model does not define any clinical use cases or clinical workflows yet.</p>
                            {editClinical && (
                                <button type="button" className="ch-edit" onClick={editClinical}>
                                    Start modeling clinical use cases →
                                </button>
                            )}
                        </section>
                    )}
                </div>
            </main>
        </>
    );
}

export function ClinicalHome({ model, catalog, pictures }: {
    model?: MemoModelDTO | null;
    catalog: Catalog;
    pictures: Map<string, string>;
}) {
    const [params, setParams] = useSearchParams();
    const select = useModelStore(s => s.selectElement);
    const [groupTab, setGroupTab] = useState<'overview' | 'workflows' | 'capabilities' | 'properties'>('overview');
    const [wfTab, setWfTab] = useState<'scenarios' | 'options' | 'relations' | 'properties'>('scenarios');
    const [listMode, setListMode] = useState<'tiles' | 'table'>('tiles');

    const roots = catalog.families.length ? catalog.families : catalog.roots;
    const root = roots.find(r => r.id === params.get('family')) ?? roots[0];
    const groups = root && catalog.children(root.id).length ? catalog.children(root.id) : roots;

    const groupParam = params.get('group');
    const goalParam = params.get('goal');
    const workflowParam = params.get('workflow');
    const scenarioParam = params.get('scenario');

    const selectedGroup = groupParam ? groups.find(g => g.id === groupParam) : undefined;
    const leaves = selectedGroup ? catalog.children(selectedGroup.id) : [];
    const activeGoal = (goalParam ? leaves.find(g => g.id === goalParam) : undefined) ?? leaves[0] ?? selectedGroup;

    const groupWorkflows = useMemo(() => {
        const list: MemoElement[] = [];
        if (selectedGroup) list.push(...catalog.links(selectedGroup.id));
        for (const leaf of leaves) list.push(...catalog.links(leaf.id));
        if (root) list.push(...catalog.links(root.id));
        const deduped = [...new Map(list.map(w => [w.id, w])).values()];
        return deduped.length > 0 ? deduped : catalog.workflows;
    }, [catalog, selectedGroup, leaves, root]);

    const selectedWorkflow = workflowParam ? catalog.workflows.find(w => w.id === workflowParam) : undefined;
    const scenarios = selectedWorkflow ? catalog.scenarios(selectedWorkflow.id) : [];
    const selectedScenario = scenarioParam ? scenarios.find(s => s.id === scenarioParam) : undefined;

    const enablingCapabilities = useMemo(() => {
        const scoped = [
            ...(activeGoal ? catalog.capabilitiesFor(activeGoal.id) : []),
            ...(selectedGroup ? catalog.capabilitiesFor(selectedGroup.id) : []),
            ...(root ? catalog.capabilitiesFor(root.id) : []),
        ];
        return [...new Map(scoped.map(c => [c.id, c])).values()];
    }, [catalog, activeGoal, selectedGroup, root]);

    const picture = (el: MemoElement): string | undefined => pictures.get(el.attributes.providedId ?? '')
        ?? pictures.get(el.shortId ?? '')
        ?? resolveElementImageUrl(model ?? null, el.id)
        ?? undefined;

    const nav = (updates: Record<string, string | null>) => {
        const next = new URLSearchParams(params);
        for (const [k, v] of Object.entries(updates)) {
            if (v === null) next.delete(k);
            else next.set(k, v);
        }
        setParams(next, { replace: false });
    };

    const open = (item: MemoElement) => (
        <button type="button" key={item.id} className="ch-link" onClick={() => select(item.id)}>
            {item.name} ↗
        </button>
    );

    // ─── LEVEL 4: Scenario Flow (reusable FlowExplorer: Diagram | Tiles | Table | Tree) ───
    if (selectedWorkflow && selectedScenario) {
        const path = catalog.path(selectedScenario.id);
        const diagrams = catalog.workflowDiagrams(selectedWorkflow.id, selectedScenario.id);
        const steps = path.steps.map(s => ({
            element: s.step,
            actors: s.actors,
            children: s.children,
            image: picture(s.step),
        }));
        return (
            <section className="ch-home" aria-label={selectedScenario.name}>
                <nav className="ch-crumb" aria-label="Clinical hierarchy">
                    <button type="button" className="ch-crumb-link" onClick={() => nav({ group: null, goal: null, workflow: null, scenario: null })}>Clinical</button>
                    {selectedGroup && (
                        <>
                            <span aria-hidden="true">/</span>
                            <button type="button" className="ch-crumb-link" onClick={() => nav({ workflow: null, scenario: null })}>{selectedGroup.name}</button>
                        </>
                    )}
                    <span aria-hidden="true">/</span>
                    <button type="button" className="ch-crumb-link" onClick={() => nav({ scenario: null })}>{selectedWorkflow.name}</button>
                    <span aria-hidden="true">/</span>
                    <span className="ch-crumb-current">{selectedScenario.name}</span>
                </nav>

                <header className="ch-heading">
                    <div>
                        <span className="ch-eyebrow">Operative scenario</span>
                        <h1>{selectedScenario.name}</h1>
                    </div>
                    <div className="ch-links">{open(selectedScenario)}</div>
                </header>

                <FlowExplorer
                    model={model ?? null}
                    flowId={selectedScenario.id}
                    diagramType="ofd"
                    title={selectedScenario.name}
                    summary={selectedScenario.attributes.pathSummary || selectedScenario.doc}
                    steps={steps}
                    ordered={path.ordered}
                    branching={path.branching}
                    diagrams={diagrams}
                    capabilities={enablingCapabilities}
                    traceabilityNote="MEMO traceability: clinical activity → performer → supporting system function → system element"
                    onSelectElement={select}
                />

                <p className="ch-note">Conceptual architecture model derived from the MEMO model; not a clinical protocol.</p>
            </section>
        );
    }

    // ─── LEVEL 3: Workflow Profile (same relation-tab pattern as System Explorer) ───
    if (selectedWorkflow) {
        const wfProps = elementProperties(selectedWorkflow);
        const shared = catalog.uses(selectedWorkflow.id);
        const operational = catalog.realization(selectedWorkflow.id);
        const optionGroups = catalog.optionGroups(selectedWorkflow.id);
        const conflicts = catalog.conflicts(selectedWorkflow.id);
        const totalOptions = optionGroups.reduce((n, g) => n + g.items.length, 0);

        const wfTabs: (readonly ['scenarios' | 'options' | 'relations' | 'properties', string, number | undefined])[] = [
            ['scenarios', 'Scenarios', scenarios.length],
            ...(totalOptions > 0 ? [['options', 'Options', totalOptions] as const] : []),
            ...(shared.length + operational.length > 0 ? [['relations', 'Relations', shared.length + operational.length] as const] : []),
            ['properties', 'Properties', wfProps.length],
        ];
        const activeWfTab = wfTabs.some(([k]) => k === wfTab) ? wfTab : 'scenarios';

        return (
            <section className="ch-home" aria-label={selectedWorkflow.name}>
                <nav className="ch-crumb" aria-label="Clinical hierarchy">
                    <button type="button" className="ch-crumb-link" onClick={() => nav({ group: null, goal: null, workflow: null, scenario: null })}>Clinical</button>
                    {selectedGroup && (
                        <>
                            <span aria-hidden="true">/</span>
                            <button type="button" className="ch-crumb-link" onClick={() => nav({ workflow: null, scenario: null })}>{selectedGroup.name}</button>
                        </>
                    )}
                    <span aria-hidden="true">/</span>
                    <span className="ch-crumb-current">{selectedWorkflow.name}</span>
                </nav>

                <header className="ch-wf-hero">
                    <div className="ch-wf-hero-top">
                        <div>
                            <span className="ch-eyebrow">Clinical workflow</span>
                            <h1>{selectedWorkflow.name}</h1>
                        </div>
                        {open(selectedWorkflow)}
                    </div>
                    {selectedWorkflow.doc && <p className="ch-lead">{selectedWorkflow.doc}</p>}
                </header>

                <RelationTabs label="Workflow sections" tabs={wfTabs} active={activeWfTab} onSelect={setWfTab} />

                {activeWfTab === 'scenarios' && (
                    <div className="ch-tab-panel">
                        <TileTableToggle mode={listMode} onChange={setListMode} />
                        {listMode === 'tiles' ? (
                            <div className="ch-scenario-grid">
                                {scenarios.map((sc, index) => {
                                    const scPath = catalog.path(sc.id);
                                    const scDiagrams = catalog.workflowDiagrams(selectedWorkflow.id, sc.id);
                                    return (
                                        <ExploreTile
                                            key={sc.id}
                                            index={index}
                                            title={sc.name}
                                            meta={`${scPath.steps.length} ${scPath.steps.length === 1 ? 'step' : 'steps'}${scDiagrams.length > 0 ? ` · ${scDiagrams.length} ${scDiagrams.length === 1 ? 'diagram' : 'diagrams'}` : ''}`}
                                            image={picture(sc)}
                                            glyph={GLYPHS.scenario}
                                            onOpen={() => nav({ scenario: sc.id })}
                                        />
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="ch-list-table">
                                <table>
                                    <thead>
                                        <tr><th>Scenario</th><th>Kind</th><th>Steps</th><th>Diagrams</th><th>Summary</th></tr>
                                    </thead>
                                    <tbody>
                                        {scenarios.map(sc => {
                                            const scPath = catalog.path(sc.id);
                                            const scDiagrams = catalog.workflowDiagrams(selectedWorkflow.id, sc.id);
                                            return (
                                                <tr key={sc.id} onClick={() => nav({ scenario: sc.id })}>
                                                    <td><strong>{sc.name}</strong></td>
                                                    <td>{String(sc.attributes.scenarioKind ?? 'nominal').split('::').pop()}</td>
                                                    <td>{scPath.steps.length}</td>
                                                    <td>{scDiagrams.length}</td>
                                                    <td>{sc.attributes.pathSummary || sc.doc || '—'}</td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                )}

                {activeWfTab === 'options' && (
                    <div className="ch-tab-panel">
                        <div className="ch-option-rows">
                            {optionGroups.map(og => (
                                <div key={og.kind} className="ch-option-row">
                                    <span className="ch-option-label">{og.label}</span>
                                    <div className="ch-option-tags">
                                        {og.items.map(({ element, selected }) => (
                                            <button
                                                type="button"
                                                key={element.id}
                                                className={`ch-option-tag${selected ? ' ch-option-tag--selected' : ''}`}
                                                title={element.attributes.applicability || element.name}
                                                onClick={() => select(element.id)}
                                            >
                                                {element.name}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            ))}
                        </div>
                        {conflicts.map(([a, b]) => (
                            <p role="alert" className="ch-conflict" key={a.id + b.id}>
                                Incompatible options selected: {a.name} and {b.name}
                            </p>
                        ))}
                    </div>
                )}

                {activeWfTab === 'relations' && (
                    <div className="ch-tab-panel">
                        {shared.length > 0 && (
                            <div className="ch-band">
                                <h3>{shared.length > 1 ? 'Shared across clinical use cases' : 'Realizes clinical use case'}</h3>
                                <div className="ch-option-tags">
                                    {shared.map(item => (
                                        <button type="button" key={item.id} className="ch-option-tag" onClick={() => select(item.id)}>
                                            {item.name} ↗
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                        {operational.length > 0 && (
                            <div className="ch-band">
                                <h3>Realized by operational workflows</h3>
                                <div className="ch-option-tags">
                                    {operational.map(item => (
                                        <button type="button" key={item.id} className="ch-option-tag" onClick={() => select(item.id)}>
                                            {item.name} ↗
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {activeWfTab === 'properties' && (
                    <div className="ch-tab-panel">
                        <dl className="ch-props-list">
                            {wfProps.map(row => (
                                <div key={row.label} className="ch-props-row">
                                    <dt>{row.label}</dt>
                                    <dd>{row.value}</dd>
                                </div>
                            ))}
                        </dl>
                    </div>
                )}

                <p className="ch-note">Conceptual architecture model derived from the MEMO model; not a clinical protocol.</p>
            </section>
        );
    }

    // ─── LEVEL 2: Procedure Profile (same relation-tab pattern as System Explorer) ───
    if (selectedGroup) {
        const profileElement = activeGoal ?? selectedGroup;
        const fields = elementProfileFields(profileElement);
        const profileProps = elementProperties(profileElement);
        const detailImage = picture(selectedGroup);

        const groupTabs: (readonly ['overview' | 'workflows' | 'capabilities' | 'properties', string, number | undefined])[] = [
            ['overview', 'Overview', leaves.length || undefined],
            ['workflows', 'Workflows', groupWorkflows.length],
            ...(enablingCapabilities.length > 0 ? [['capabilities', 'Capabilities', enablingCapabilities.length] as const] : []),
            ['properties', 'Properties', profileProps.length],
        ];
        const activeGroupTab = groupTabs.some(([k]) => k === groupTab) ? groupTab : 'overview';

        return (
            <section className="ch-home" aria-label={selectedGroup.name}>
                <nav className="ch-crumb" aria-label="Clinical hierarchy">
                    <button type="button" className="ch-crumb-link" onClick={() => nav({ group: null, goal: null, workflow: null, scenario: null })}>Clinical</button>
                    <span aria-hidden="true">/</span>
                    <span className="ch-crumb-current">{selectedGroup.name}</span>
                </nav>

                <header className="ch-detail-hero">
                    {detailImage && <img className="ch-detail-thumb" src={detailImage} alt="" />}
                    <div className="ch-detail-copy">
                        <span className="ch-eyebrow">Procedure profile</span>
                        <h1>{selectedGroup.name}</h1>
                        <div className="ch-links">{open(selectedGroup)}</div>
                    </div>
                </header>

                <RelationTabs label="Procedure relations" tabs={groupTabs} active={activeGroupTab} onSelect={setGroupTab} />

                {activeGroupTab === 'overview' && (
                    <div className="ch-tab-panel">
                        {leaves.length > 0 && (
                            <section className="ch-band" aria-label="Included clinical use cases">
                                <h3>Included clinical use cases</h3>
                                <div className="ch-indication-pills">
                                    {leaves.map(g => (
                                        <button
                                            type="button"
                                            key={g.id}
                                            className="ch-indication-pill"
                                            aria-pressed={activeGoal?.id === g.id}
                                            onClick={() => nav({ goal: g.id })}
                                        >
                                            {g.name}
                                        </button>
                                    ))}
                                </div>
                            </section>
                        )}
                        {fields.length > 0 && (
                            <div className="ch-profile-grid">
                                {fields.map(f => (
                                    <div key={f.label} className="ch-profile-card">
                                        <h3>{f.label}</h3>
                                        <p>{f.value}</p>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}

                {activeGroupTab === 'workflows' && (
                    <div className="ch-tab-panel">
                        <TileTableToggle mode={listMode} onChange={setListMode} />
                        {listMode === 'tiles' ? (
                            <div className="ch-scenario-grid">
                                {groupWorkflows.map((wf, index) => {
                                    const wfScenarios = catalog.scenarios(wf.id);
                                    const wfDiagrams = catalog.workflowDiagrams(wf.id);
                                    const wfUses = catalog.uses(wf.id);
                                    const meta = [
                                        wfUses.length > 1 ? `Shared across ${wfUses.length} use cases` : 'Clinical workflow',
                                        wfScenarios.length > 0 ? `${wfScenarios.length} ${wfScenarios.length === 1 ? 'scenario' : 'scenarios'}` : '',
                                        wfDiagrams.length > 0 ? `${wfDiagrams.length} ${wfDiagrams.length === 1 ? 'diagram' : 'diagrams'}` : '',
                                    ].filter(Boolean).join(' · ');
                                    return (
                                        <ExploreTile
                                            key={wf.id}
                                            index={index}
                                            title={wf.name}
                                            meta={meta}
                                            image={picture(wf)}
                                            glyph={GLYPHS.workflow}
                                            onOpen={() => { setWfTab('scenarios'); nav({ workflow: wf.id, scenario: null }); }}
                                        />
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="ch-list-table">
                                <table>
                                    <thead>
                                        <tr><th>Workflow</th><th>Scenarios</th><th>Diagrams</th><th>Use cases</th></tr>
                                    </thead>
                                    <tbody>
                                        {groupWorkflows.map(wf => (
                                            <tr key={wf.id} onClick={() => { setWfTab('scenarios'); nav({ workflow: wf.id, scenario: null }); }}>
                                                <td><strong>{wf.name}</strong></td>
                                                <td>{catalog.scenarios(wf.id).length}</td>
                                                <td>{catalog.workflowDiagrams(wf.id).length}</td>
                                                <td>{catalog.uses(wf.id).length}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                )}

                {activeGroupTab === 'capabilities' && (
                    <div className="ch-tab-panel">
                        <TileTableToggle mode={listMode} onChange={setListMode} />
                        {listMode === 'tiles' ? (
                            <div className="ch-scenario-grid">
                                {enablingCapabilities.map((cap, index) => (
                                    <ExploreTile
                                        key={cap.id}
                                        index={index}
                                        title={cap.name}
                                        meta={cap.doc}
                                        image={picture(cap)}
                                        glyph={GLYPHS.capability}
                                        onOpen={() => select(cap.id)}
                                    />
                                ))}
                            </div>
                        ) : (
                            <div className="ch-list-table">
                                <table>
                                    <thead>
                                        <tr><th>Capability</th><th>Description</th></tr>
                                    </thead>
                                    <tbody>
                                        {enablingCapabilities.map(cap => (
                                            <tr key={cap.id} onClick={() => select(cap.id)}>
                                                <td><strong>{cap.name}</strong></td>
                                                <td>{cap.doc || '—'}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                )}

                {activeGroupTab === 'properties' && (
                    <div className="ch-tab-panel">
                        <dl className="ch-props-list">
                            {profileProps.map(row => (
                                <div key={row.label} className="ch-props-row">
                                    <dt>{row.label}</dt>
                                    <dd>{row.value}</dd>
                                </div>
                            ))}
                        </dl>
                    </div>
                )}

                <p className="ch-note">Conceptual architecture model derived from the MEMO model; not a clinical protocol.</p>
            </section>
        );
    }

    // ─── LEVEL 1: Procedures List (clean, just like Slide 1 of the PDF) ──────
    return (
        <section className="ch-home" aria-label="Clinical procedures">
            <header className="ch-heading">
                <div>
                    <span className="ch-eyebrow">Clinical procedures</span>
                    <h1>{root && groups !== roots ? root.name : 'Clinical procedures'}</h1>
                    {root?.attributes.goalStatement && <p className="ch-lead">{root.attributes.goalStatement}</p>}
                </div>
            </header>

            {catalog.families.length > 1 && (
                <label className="ch-family-picker">
                    Procedure family
                    <select value={root.id} onChange={e => nav({ family: e.target.value, group: null, goal: null, workflow: null, scenario: null })}>
                        {roots.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                    </select>
                </label>
            )}

            <div className="ch-groups">
                {groups.map(g => {
                    const gLeaves = catalog.children(g.id);
                    const sample = gLeaves[0] ?? g;
                    return (
                        <button
                            type="button"
                            key={g.id}
                            className="ch-group-card"
                            onClick={() => { setGroupTab('overview'); nav({ group: g.id, goal: null, workflow: null, scenario: null }); }}
                        >
                            <div className="ch-group-head">
                                <strong>{g.name}</strong>
                                {gLeaves.length > 0 && <span className="ch-count">{gLeaves.length}</span>}
                            </div>
                            {picture(g) && <img src={picture(g)} alt="" />}
                            <div className="ch-group-meta">
                                {sample.attributes.goalStatement && (
                                    <div className="ch-pill"><b>Goal</b> {sample.attributes.goalStatement}</div>
                                )}
                                {sample.attributes.successOutcome && (
                                    <div className="ch-pill ch-pill--soft"><b>Endpoint</b> {sample.attributes.successOutcome}</div>
                                )}
                            </div>
                        </button>
                    );
                })}
            </div>

            <p className="ch-note">Conceptual architecture model derived from the MEMO model; not a clinical protocol.</p>
        </section>
    );
}
